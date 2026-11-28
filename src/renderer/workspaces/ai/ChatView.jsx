import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { ChatMessage } from "./ChatMessage";
import { ContextTray } from "./ContextTray";
import { useAIStore } from "../../stores/useAIStore";
import { useOpenRouter } from "../../utils/hooks/useOpenRouter";
import { useMenuStore } from "../../stores/useMenuStore";
import { GSpacer } from "../../common/dom";




export const ChatView = ({ conversation, isAvailable, onSend, onModelChange, onContextChange, colors }) => {
    const [draft, setDraft] = useState('');
    // Combined so restore is a single setState — prevents spurious saves before hydration
    const [context, setContext] = useState({ refs: [], inclusions: [] });
    const contextRefs = context.refs;
    const contextInclusions = context.inclusions;
    const scrollRef = useRef(null);
    const lastScrolledLen = useRef(0);

    const convId = conversation?.id;
    const messages = conversation?.messages ?? [];

    // Subscribe to this conversation's active stream (survives nav-away/back)
    const stream = useAIStore((s) => s.activeStreams[convId]);
    const cancelStream = useAIStore((s) => s.cancelStream);
    const models = useAIStore((s) => s.models);
    const modelsLoading = useAIStore((s) => s.modelsLoading);
    const modelsError = useAIStore((s) => s.modelsError);
    const loadModels = useAIStore((s) => s.loadModels);

    const isStreaming = !!stream && !stream.isDone && !stream.error;
    const streamError = stream?.error ?? null;

    const { activeModelId } = useOpenRouter();
    const hasDraft = draft.trim().length > 0;
    const canSend = hasDraft && isAvailable && !isStreaming;
    const modelId = conversation?.model_id ?? activeModelId ?? null;

    // Load model list once on mount (no-op if already loaded)
    useEffect(() => { loadModels(); }, [loadModels]);

    // Restore context from persisted conversation data when switching conversations.
    // Single setState keeps refs+inclusions in sync — no intermediate save triggers.
    useEffect(() => {
        setContext({
            refs: conversation?.data?.contextRefs ?? [],
            inclusions: conversation?.data?.contextInclusions ?? [],
        });
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [convId]);

    // Auto-scroll when messages grow or stream chunk arrives
    useEffect(() => {
        const el = scrollRef.current;
        if (!el) return;
        const totalLen = messages.length + (stream?.content?.length ?? 0);
        if (totalLen !== lastScrolledLen.current) {
            el.scrollTop = el.scrollHeight;
            lastScrolledLen.current = totalLen;
        }
    }, [messages.length, stream?.content]);

    // ---- styles ----
    const containerStyle = useMemo(() => ({ flexGrow: 1, overflow: 'hidden' }), []);
    const messageAreaStyle = useMemo(() => ({ flexGrow: 1, overflowY: 'auto', overflowX: 'hidden' }), []);

    const emptyStyle = useMemo(() => ({
        flexGrow: 1, alignItems: 'center', justifyContent: 'center',
        color: colors?.text_dark, fontSize: '0.9em', gap: 8, userSelect: 'none',
    }), [colors?.text_dark]);

    const inputBarStyle = useMemo(() => ({
        flexShrink: 0, padding: '8px', gap: 6, alignItems: 'flex-end',
    }), []);

    const textareaWrapStyle = useMemo(() => ({
        flexGrow: 1, background: colors?.bg1, 
        overflow: 'hidden', borderTop: `1px solid ${colors?.bg3}`, alignItems: 'flex-end', gap: 0,
    }), [colors]);

    const textareaStyle = useMemo(() => ({
        flexGrow: 1, background: 'transparent', color: colors?.text, border: 'none',
        padding: '8px 10px', fontSize: '0.9em', lineHeight: 1.5, resize: 'none',
        outline: 'none', minHeight: 38, maxHeight: 160, fontFamily: 'inherit', width: '100%',
        opacity: isStreaming ? 0.5 : 1,
    }), [colors, isStreaming]);

    // ---- handlers ----
    const handleSend = useCallback(() => {
        const text = draft.trim();
        if (!text || !canSend) return;
        onSend?.({ content: text, contextRefs, contextInclusions });
        setDraft('');
        // contextRefs and contextInclusions persist on the conversation — not cleared on send
    }, [draft, contextRefs, contextInclusions, onSend, canSend]);

    const handleKeyDown = useCallback((e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    }, [handleSend]);

    const removeContextRef = useCallback((ref) => {
        setContext((prev) => {
            const nextRefs = prev.refs.filter((r) => !(r.kind === ref.kind && r.id === ref.id));
            const nextInclusions = { ...prev.inclusions };
            delete nextInclusions[ref.kind + ':' + ref.id];
            onContextChange?.(nextRefs, nextInclusions);
            return { refs: nextRefs, inclusions: nextInclusions };
        });
    }, [onContextChange]);

    const addContextRef = useCallback((ref) => {
        setContext((prev) => {
            const nextRefs = [...prev.refs, ref];
            onContextChange?.(nextRefs, prev.inclusions);
            return { ...prev, refs: nextRefs };
        });
    }, [onContextChange]);

    const updateContextInclusions = useCallback((keys) => {
        setContext((prev) => {
            onContextChange?.(prev.refs, keys);
            return { ...prev, inclusions: keys };
        });
    }, [onContextChange]);

    const openModelPicker = useCallback((e) => {
        useMenuStore.getState().openRoot('ai-model-picker', {
            type: 'ai-model-picker',
            position: { x: e.clientX, y: e.clientY },
            models,
            activeModelId: modelId,
            modelsLoading,
            onSelect: (id) => onModelChange?.(id),
        });
    }, [models, modelId, modelsLoading, onModelChange]);

    const handleCancel = useCallback(() => {
        cancelStream(convId);
    }, [cancelStream, convId]);

    const showEmpty = messages.length === 0 && !isStreaming && !streamError;

    return <Column style={containerStyle}>
        {/* Message area */}
        {showEmpty ? (
            <Row style={emptyStyle}>
                <Icon value='ai' iconSize='1.4em' color={colors?.text_dark} />
                <span>
                    {isAvailable
                        ? 'Send a message to start the conversation'
                        : 'Configure OpenRouter in Settings to enable AI chat'}
                </span>
            </Row>
        ) : (
            <Column ref={scrollRef} style={messageAreaStyle}>
                {messages.map((msg, i) => (
                    <ChatMessage
                        key={`${msg.timestamp ?? i}-${msg.role}-${i}`}
                        role={msg.role}
                        content={msg.content}
                        contextRefs={msg.contextRefs}
                        timestamp={msg.timestamp}
                        colors={colors}
                    />
                ))}

                {/* Live streaming response */}
                {isStreaming && (
                    <ChatMessage
                        role='assistant'
                        content={stream.content}
                        timestamp={null}
                        isStreaming={true}
                        colors={colors}
                    />
                )}

                {/* Stream error */}
                {streamError && (
                    <Row style={{ padding: '10px 14px', fontSize: '0.85em', color: colors?.red, gap: 8, alignItems: 'center', flexShrink: 0 }}>
                        <Icon value='warning' size='1em' color={colors?.red} />
                        <span>{streamError}</span>
                    </Row>
                )}
            </Column>
        )}

        {/* Bottom panel: context tray + input */}
        <Column style={{ flexShrink: 0, background: colors?.bg1, gap: 0, position: 'relative', margin: 10, overflow: 'hidden', border: `1px solid ${colors?.bg3}`, borderRadius: 8 }}>

            <ContextTray
                contextRefs={contextRefs}
                onRemove={removeContextRef}
                onAdd={addContextRef}
                contextInclusions={contextInclusions}
                onUpdateInclusions={updateContextInclusions}
                colors={colors}
            />

            <Column style={{}}>
                <Row style={textareaWrapStyle}>
                    <textarea
                        style={textareaStyle}
                        placeholder='Message… (Enter to send, Shift+Enter for new line)'
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={handleKeyDown}
                        disabled={isStreaming}
                        rows={1}
                    />
                </Row>

                <Row style={{padding: 5}}>
                    {/* Model pill */}
                    <Row
                        style={{
                            borderRadius: 6,
                            padding: '0px 8px',
                            gap: 5,
                            alignItems: 'center',
                            flexShrink: 0,
                            cursor: 'pointer',
                            userSelect: 'none',
                            alignSelf: 'flex-end',
                        }}
                        onClick={openModelPicker}>
                        {modelsLoading
                            ? <Icon value='loader_60' size='0.9em' color={colors?.text_dark} />
                            : modelsError
                                ? <Icon value='warning' size='0.9em' color={colors?.red} title={modelsError} />
                                : <Icon value='ai' size='0.9em' color={modelId ? colors?.teal : colors?.text_dark} />}
                        <span style={{
                            fontSize: '0.82em',
                            color: modelId ? colors?.teal : colors?.text_dark,
                            fontWeight: modelId ? 600 : 400,
                            maxWidth: 160,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                        }}>
                            {models.find((m) => m.id === modelId)?.name ?? modelId?.split('/').pop() ?? 'Model'}
                        </span>
                        <Icon value='down' size='0.75em' color={colors?.text_dark} />
                    </Row>



                    <GSpacer />


                    {isStreaming ? (
                        <Icon
                            value='stop'
                            iconSize='1.3em'
                            style={{ flexShrink: 0, alignSelf: 'flex-end', borderRadius: 7 }}
                            hvBg={colors?.red}
                            color={colors?.red}
                            fillOnHover
                            title='Cancel generation'
                            onClick={handleCancel}
                        />
                    ) : (
                        <Icon
                            value='send'
                            iconSize='1.3em'
                            style={{ flexShrink: 0, alignSelf: 'flex-end', borderRadius: 7 }}
                            hvBg={canSend ? colors?.blue : colors?.bg2}
                            color={canSend ? colors?.blue : colors?.text_dark}
                            fillOnHover={canSend}
                            title={isAvailable ? 'Send (Enter)' : 'OpenRouter not configured'}
                            onClick={handleSend}
                        />
                    )}
                </Row>
            </Column>


        </Column>
    </Column>
    
};
