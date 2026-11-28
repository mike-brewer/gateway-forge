/**
 * useAIStore
 *
 * Manages active OpenRouter streams keyed by conversation ID.
 * Lives at module level (Zustand) so streams survive component unmounts —
 * the user can navigate away and come back to find the response completed.
 */
import { create } from 'zustand';
import { chatStream, decodeKey, fetchModels } from '../utils/plugins/openrouter/openrouter';
import { useConfigStore } from './useConfigStore';
import { useConversationsStore } from './useConversationsStore';
import { useEntitiesStore } from './useEntitiesStore';
import { useNotificationStore } from './useNotificationStore';
import { useDocumentsStore } from './useDocumentsStore';

// { [convId]: { content: string, isDone: bool, error: string|null, controller: AbortController|null } }
const EMPTY_STREAMS = {};

export const useAIStore = create((set, get) => ({
    activeStreams: EMPTY_STREAMS,

    // --- Model list (fetched once per session) ---
    models: [],
    modelsLoading: false,
    modelsError: null,

    loadModels: async () => {
        if (get().models.length > 0 || get().modelsLoading) return;
        const config = useConfigStore.getState().config;
        const orConfig = config?.plugins?.openrouter ?? {};
        const rawKey = decodeKey(orConfig.apiKey ?? '');
        if (!rawKey) return;
        set({ modelsLoading: true, modelsError: null });
        try {
            const list = await fetchModels(rawKey);
            set({ models: list, modelsLoading: false });
        } catch (e) {
            set({ modelsError: e?.message ?? 'Failed to load models', modelsLoading: false });
        }
    },

    /**
     * Send a user message and start a streaming assistant reply.
     * The stream is stored in activeStreams[convId] and survives navigation.
     *
     * @param {string} convId
     * @param {{ content: string, contextRefs?: any[] }} userPayload
     * @param {string|null} overrideModelId  -- conversation-level model override
     */
    sendMessage: async (convId, { content, contextRefs = [], contextInclusions = {} }, overrideModelId = null) => {
        if (!convId) return;

        // Prevent double-send while already streaming
        if (get().activeStreams[convId] && !get().activeStreams[convId].isDone) return;

        // --- resolve API key + model ---
        const config = useConfigStore.getState().config;
        const orConfig = config?.plugins?.openrouter ?? {};
        const rawKey = decodeKey(orConfig.apiKey ?? '');
        const model = overrideModelId || orConfig.activeModelId;

        if (!rawKey || !model) {
            set((s) => ({
                activeStreams: {
                    ...s.activeStreams,
                    [convId]: { content: '', isDone: true, error: 'OpenRouter is not configured. Enable the plugin and set an API key + model in Settings.', controller: null },
                },
            }));
            return;
        }

        // --- build user message and optimistically append to conversation ---
        const userMsg = { role: 'user', content, contextRefs, timestamp: Date.now() };
        const convStore = useConversationsStore.getState();
        const conv = convStore.getLocal(convId);
        const prevMessages = conv?.messages ?? [];
        const messagesWithUser = [...prevMessages, userMsg];

        // Persist user message immediately
        await convStore.update(convId, { messages: messagesWithUser, updated_at: Date.now() });

        // --- initialise stream slot ---
        set((s) => ({
            activeStreams: {
                ...s.activeStreams,
                [convId]: { content: '', isDone: false, error: null, controller: null },
            },
        }));

        // --- build API messages (strip internal fields) ---
        const apiMessages = messagesWithUser.map(({ role, content: c }) => ({ role, content: c }));

        // --- inject context as system message ---
        const contextParts = [];
        for (const ref of contextRefs) {
            if (ref.kind === 'entity') {
                const ent = useEntitiesStore.getState().byId?.[ref.id];
                if (!ent) continue;
                let text = '**' + ent.name + '** (' + ent.type + (ent.subtype ? '/' + ent.subtype : '') + ')';
                const inclKeys = Array.isArray(contextInclusions) ? contextInclusions.filter((k) => ent.data?.[k] != null) : [];
                if (inclKeys.length > 0 && ent.data) {
                    const dataLines = inclKeys
                        .filter((k) => ent.data[k] != null)
                        .map((k) => '  ' + k + ': ' + JSON.stringify(ent.data[k]));
                    if (dataLines.length) text += '\n' + dataLines.join('\n');
                }
                contextParts.push(text);
            } else if (ref.kind === 'document') {
                const doc = useDocumentsStore.getState().byId?.[ref.id];
                if (!doc) continue;
                const sections = Array.isArray(doc.sections) ? doc.sections
                    : (typeof doc.sections === 'string' ? JSON.parse(doc.sections) : []);
                const textSections = sections
                    .filter((s) => (s.type === 'paragraph' || s.type === 'header') && s.content?.trim())
                    .map((s) => s.content.trim());
                let text = '**Document: ' + doc.title + '**';
                if (textSections.length > 0) text += '\n\n' + textSections.join('\n\n');
                const inclKeys = Array.isArray(contextInclusions) ? contextInclusions.filter((k) => doc.data?.[k] != null) : [];
                if (inclKeys.length > 0 && doc.data) {
                    const dataLines = inclKeys
                        .filter((k) => doc.data[k] != null)
                        .map((k) => '  ' + k + ': ' + JSON.stringify(doc.data[k]));
                    if (dataLines.length) text += '\n\n**Data:**\n' + dataLines.join('\n');
                }
                contextParts.push(text);
            }
        }
        if (contextParts.length > 0) {
            apiMessages.unshift({ role: 'system', content: 'The following context has been provided:\n\n' + contextParts.join('\n\n---\n\n') });
        }

        // --- start stream ---
        const controller = chatStream(
            rawKey,
            apiMessages,
            { model },
            {
                onChunk: (delta) => {
                    set((s) => {
                        const stream = s.activeStreams[convId];
                        if (!stream) return s;
                        return {
                            activeStreams: {
                                ...s.activeStreams,
                                [convId]: { ...stream, content: stream.content + delta },
                            },
                        };
                    });
                },

                onDone: async ({ content: fullContent, model: finalModel, usage }) => {
                    const assistantMsg = { role: 'assistant', content: fullContent, timestamp: Date.now() };

                    // Grab the freshest message list (user may have sent nothing else, but be safe)
                    const latest = useConversationsStore.getState().getLocal(convId);
                    const base = latest?.messages ?? messagesWithUser;
                    // Replace any existing streaming placeholder if present, else append
                    const finalMessages = [...base, assistantMsg];

                    await useConversationsStore.getState().update(convId, {
                        messages: finalMessages,
                        updated_at: Date.now(),
                        // auto-name on first assistant reply if still default title
                        ...(latest?.title === 'New Conversation' && {
                            title: content.slice(0, 60) + (content.length > 60 ? '...' : ''),
                        }),
                    });

                    set((s) => {
                        const next = { ...s.activeStreams };
                        delete next[convId];
                        return { activeStreams: next };
                    });

                    // Token / cost notification
                    const u = usage ?? {};
                    const promptTok = u.prompt_tokens ?? 0;
                    const completionTok = u.completion_tokens ?? 0;
                    const totalTok = promptTok + completionTok;
                    const costUsd = u.cost != null ? parseFloat(u.cost) : null;
                    if (totalTok > 0 || costUsd != null) {
                        const tokStr = totalTok > 0
                            ? `↑${promptTok.toLocaleString()} ↓${completionTok.toLocaleString()} tokens`
                            : '';
                        const costStr = costUsd != null
                            ? (costUsd < 0.0001 ? '$' + costUsd.toExponential(2) : '$' + costUsd.toFixed(4))
                            : '';
                        const parts = [tokStr, costStr].filter(Boolean);
                        if (parts.length > 0) {
                            useNotificationStore.getState().notify({
                                type: 'info',
                                message: parts.join(' · '),
                                duration: 5000,
                            });
                        }
                    }
                },

                onError: (err) => {
                    set((s) => ({
                        activeStreams: {
                            ...s.activeStreams,
                            [convId]: { ...s.activeStreams[convId], isDone: true, error: err?.message ?? 'Stream error' },
                        },
                    }));
                },
            }
        );

        // Store the controller so callers can abort
        set((s) => ({
            activeStreams: {
                ...s.activeStreams,
                [convId]: { ...s.activeStreams[convId], controller },
            },
        }));
    },

    /**
     * Cancel an in-progress stream for a conversation.
     */
    cancelStream: (convId) => {
        const stream = get().activeStreams[convId];
        if (stream?.controller) {
            stream.controller.abort();
        }
        set((s) => {
            const next = { ...s.activeStreams };
            delete next[convId];
            return { activeStreams: next };
        });
    },
}));
