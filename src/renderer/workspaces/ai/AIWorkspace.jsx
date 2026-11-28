import { useCallback, useEffect, useMemo, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { AIToolbar } from "./AIToolbar";
import { ConversationListView } from "./ConversationListView";
import { ChatView } from "./ChatView";
import { useConversationsStore } from "../../stores/useConversationsStore";
import { useAIStore } from "../../stores/useAIStore";
import { useOpenRouter } from "../../utils/hooks/useOpenRouter";
import { useStateStore, useLayoutState } from "../../stores/useStateStore";
import { useNotificationStore } from "../../stores/useNotificationStore";

export const AIWorkspace = ({ colors, layoutIndex, resizeDeps }) => {
    const [activeId, setActiveIdLocal] = useState(null);

    // --- store ---
    const allIds      = useConversationsStore((s) => s.allIds);
    const byId        = useConversationsStore((s) => s.byId);
    const isLoaded    = useConversationsStore((s) => s.isLoaded);
    const isLoading   = useConversationsStore((s) => s.isLoading);
    const storeError  = useConversationsStore((s) => s.error);
    const loadAll     = useConversationsStore((s) => s.loadAll);
    const createConvo = useConversationsStore((s) => s.create);
    const updateConvo = useConversationsStore((s) => s.update);
    const deleteConvo = useConversationsStore((s) => s.delete);

    const { isAvailable, isEnabled, apiKey, activeModelId, keyStatus, keyError } = useOpenRouter();
    const sendMessage = useAIStore((s) => s.sendMessage);
    const notify = useNotificationStore((s) => s.notify);
    const updateLayout = useStateStore((s) => s.updateLayout);
    const layoutState = useLayoutState(layoutIndex);

    const conversations = allIds.map((id) => byId[id]).filter(Boolean);

    const activeConversation = activeId ? (byId[activeId] ?? null) : null;

    // Persist active conversation ID to layout state
    const setActiveId = useCallback((id) => {
        setActiveIdLocal(id);
        updateLayout(layoutIndex, { activeConversationId: id ?? null });
    }, [updateLayout, layoutIndex]);

    // Load on mount (no-op if already loaded)
    useEffect(() => {
        loadAll();
    }, [loadAll]);

    // Restore active ID from layout state once conversations are loaded
    useEffect(() => {
        if (!isLoaded) return;
        const savedId = layoutState?.activeConversationId;
        if (savedId && byId[savedId]) setActiveIdLocal(savedId);
    // Only run once after initial load
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isLoaded]);

    // If active item was deleted externally, deselect
    useEffect(() => {
        if (activeId && !byId[activeId]) setActiveId(null);
    }, [byId, activeId]);

    // --- chat handlers ---
    const handleCreate = useCallback(async () => {
        try {
            const result = await createConvo({ title: 'New Conversation', model_id: activeModelId ?? null, messages: [] });
            if (result?.ok && result.data?.id) {
                setActiveId(result.data.id);
            } else if (!result?.ok) {
                notify({ type: 'error', message: result?.error ?? 'Failed to create conversation' });
            }
        } catch (e) {
            notify({ type: 'error', message: e?.message ?? 'Failed to create conversation' });
        }
    }, [createConvo, activeModelId, notify]);

    const handleDelete = useCallback(async (id) => {
        if (activeId === id) setActiveId(null);
        try {
            const result = await deleteConvo(id);
            if (!result?.ok) {
                notify({ type: 'error', message: result?.error ?? 'Failed to delete conversation' });
            }
        } catch (e) {
            notify({ type: 'error', message: e?.message ?? 'Failed to delete conversation' });
        }
    }, [deleteConvo, activeId, notify]);

    const handleRename = useCallback(async (id, title) => {
        if (!title?.trim()) return;
        try {
            const result = await updateConvo(id, { title: title.trim() });
            if (!result?.ok) {
                notify({ type: 'error', message: result?.error ?? 'Failed to rename conversation' });
            }
        } catch (e) {
            notify({ type: 'error', message: e?.message ?? 'Failed to rename conversation' });
        }
    }, [updateConvo, notify]);

    const handleModelChange = useCallback(async (modelId) => {
        if (!activeId) return;
        try {
            const result = await updateConvo(activeId, { model_id: modelId });
            if (!result?.ok) {
                notify({ type: 'error', message: result?.error ?? 'Failed to update model' });
            }
        } catch (e) {
            notify({ type: 'error', message: e?.message ?? 'Failed to update model' });
        }
    }, [updateConvo, activeId, notify]);

    const handleContextChange = useCallback(async (contextRefs, contextInclusions) => {
        if (!activeId) return;
        const current = byId[activeId];
        if (!current) return;
        try {
            const result = await updateConvo(activeId, {
                data: { ...(current.data ?? {}), contextRefs, contextInclusions },
            });
            if (!result?.ok) {
                notify({ type: 'error', message: result?.error ?? 'Failed to save context' });
            }
        } catch (e) {
            notify({ type: 'error', message: e?.message ?? 'Failed to save context' });
        }
    }, [updateConvo, activeId, byId, notify]);

    const handleSend = useCallback(async ({ content, contextRefs, contextInclusions }) => {
        if (!activeId) return;
        const modelId = activeConversation?.model_id ?? activeModelId ?? null;
        await sendMessage(activeId, { content, contextRefs, contextInclusions }, modelId);
    }, [activeId, activeConversation?.model_id, activeModelId, sendMessage]);

    const containerStyle = useMemo(() => ({
        flexGrow: 1,
        overflow: 'hidden',
        background: colors?.bg,
    }), [colors?.bg]);

    // --- no project open ---
    const apiAvailable = !!window?.api?.conversations;

    if (!apiAvailable) {
        return (
            <Column style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center', gap: 10, color: colors?.text_dark, fontSize: '0.9em', userSelect: 'none' }}>
                <Icon value='ai' size='2em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                <span>Open a project to use the AI workspace</span>
            </Column>
        );
    }

    // --- OpenRouter plugin not enabled ---
    if (!isEnabled) {
        return (
            <Column style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center', gap: 10, color: colors?.text_dark, fontSize: '0.9em', userSelect: 'none', padding: '0 24px', textAlign: 'center' }}>
                <Icon value='plugin' size='2em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                <span style={{ fontWeight: 600, color: colors?.text }}>OpenRouter plugin is not enabled</span>
                <span>Enable the OpenRouter plugin in the Plugins sidebar to use the AI workspace.</span>
            </Column>
        );
    }

    // --- OpenRouter enabled but key missing ---
    if (!apiKey) {
        return (
            <Column style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center', gap: 10, color: colors?.text_dark, fontSize: '0.9em', userSelect: 'none', padding: '0 24px', textAlign: 'center' }}>
                <Icon value='key' size='2em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                <span style={{ fontWeight: 600, color: colors?.text }}>No API key set</span>
                <span>Add your OpenRouter API key in the Plugins sidebar to use the AI workspace.</span>
            </Column>
        );
    }

    // --- Key validation in progress ---
    if (keyStatus === 'checking') {
        return (
            <Column style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center', gap: 10, color: colors?.text_dark, fontSize: '0.9em', userSelect: 'none' }}>
                <Icon value='ai' size='2em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                <span>Connecting to OpenRouter…</span>
            </Column>
        );
    }

    // --- Key invalid or connection error ---
    if (keyStatus === 'error') {
        return (
            <Column style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center', gap: 10, color: colors?.text_dark, fontSize: '0.9em', userSelect: 'none', padding: '0 24px', textAlign: 'center' }}>
                <Icon value='warning' size='2em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                <span style={{ fontWeight: 600, color: colors?.text }}>Could not connect to OpenRouter</span>
                <span>{keyError ?? 'The API key may be invalid or there is a network issue.'}</span>
                <span style={{ opacity: 0.7 }}>Check your API key in the Plugins sidebar.</span>
            </Column>
        );
    }

    // --- Key ok but no model selected ---
    if (!activeModelId) {
        return (
            <Column style={{ ...containerStyle, alignItems: 'center', justifyContent: 'center', gap: 10, color: colors?.text_dark, fontSize: '0.9em', userSelect: 'none', padding: '0 24px', textAlign: 'center' }}>
                <Icon value='ai' size='2em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                <span style={{ fontWeight: 600, color: colors?.text }}>No model selected</span>
                <span>Choose a default model in the OpenRouter plugin settings in the Plugins sidebar.</span>
            </Column>
        );
    }

    return (
        <Column style={containerStyle}>
            <AIToolbar
                activeConversation={activeConversation}
                conversations={conversations}
                onSelectConversation={setActiveId}
                onCreateConversation={handleCreate}
                onDeleteConversation={handleDelete}
                onRenameConversation={handleRename}
                onClose={() => setActiveId(null)}
                colors={colors}
            />

            {!activeConversation ? (
                <ConversationListView
                    conversations={conversations}
                    isLoading={isLoading && !isLoaded}
                    error={storeError}
                    onSelect={setActiveId}
                    onCreate={handleCreate}
                    onDelete={handleDelete}
                    onRetry={() => loadAll({ refresh: true })}
                    colors={colors}
                />
            ) : (
                <ChatView
                    conversation={activeConversation}
                    isAvailable={isAvailable}
                    onSend={handleSend}
                    onModelChange={handleModelChange}
                    onContextChange={handleContextChange}
                    colors={colors}
                />
            )}
        </Column>
    );
};
