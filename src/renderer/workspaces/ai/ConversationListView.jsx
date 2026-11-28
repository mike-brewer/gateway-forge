import { useCallback } from "react";
import { Column, Icon, Row } from "../../common/dom";

const formatDate = (ts) => {
    if (!ts) return '';
    const d = new Date(ts);
    const now = new Date();
    const diffMs = now - d;
    const diffDays = Math.floor(diffMs / 86400000);
    if (diffDays === 0) return 'Today';
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

export const ConversationListView = ({ conversations = [], isLoading, error, onSelect, onCreate, onDelete, onRetry, colors }) => {

    const handleRowClick = useCallback((id) => {
        onSelect?.(id);
    }, [onSelect]);

    const handleDelete = useCallback((e, id) => {
        e.stopPropagation();
        onDelete?.(id);
    }, [onDelete]);

    return (
        <Column style={{ flexGrow: 1, overflow: 'hidden auto', padding: '20px 16px', gap: 6 }}>

            {error && (
                <Row style={{ flexShrink: 0, gap: 8, alignItems: 'center', padding: '8px 12px', borderRadius: 6, background: colors?.red + '18', marginBottom: 4 }}>
                    <Icon value='warning' size='1em' color={colors?.red} />
                    <span style={{ fontSize: '0.85em', color: colors?.red, flexGrow: 1 }}>{error}</span>
                    {onRetry && (
                        <span
                            style={{ fontSize: '0.82em', color: colors?.red, cursor: 'pointer', userSelect: 'none', textDecoration: 'underline', flexShrink: 0 }}
                            onClick={onRetry}
                        >
                            Retry
                        </span>
                    )}
                </Row>
            )}

            <Row style={{ flexShrink: 0, marginBottom: 8, gap: 10, alignItems: 'center' }}>
                <div style={{ flexGrow: 1, color: colors?.text_dark, fontSize: '0.82em', textTransform: 'uppercase', letterSpacing: '0.06em', userSelect: 'none' }}>
                    Conversations
                </div>
                <Row
                    style={{ background: colors?.bg2, borderRadius: 6, flexShrink: 0, cursor: 'pointer', padding: '6px 12px', gap: 6, alignItems: 'center', fontSize: '0.88em', userSelect: 'none' }}
                    onClick={onCreate}
                >
                    <Icon value='add' size='1em' color={colors?.text} />
                    <span style={{ color: colors?.text }}>New</span>
                </Row>
            </Row>

            {conversations.length === 0 ? (
                <Column style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', color: colors?.text_dark, fontSize: '0.9em', gap: 12, userSelect: 'none' }}>
                    {isLoading ? (
                        <>
                            <Icon value='loader_60' size='2em' color={colors?.text_dark} style={{ opacity: 0.4 }} />
                            <span>Loading conversations…</span>
                        </>
                    ) : (
                        <>
                            <Icon value='ai' size='2.5em' color={colors?.text_dark} style={{ opacity: 0.3 }} />
                            <span>No conversations yet</span>
                            <Row
                                style={{ background: colors?.bg2, borderRadius: 6, cursor: 'pointer', padding: '8px 16px', gap: 6, alignItems: 'center', fontSize: '0.88em', userSelect: 'none' }}
                                onClick={onCreate}
                            >
                                <Icon value='add' size='1em' color={colors?.text} />
                                <span style={{ color: colors?.text }}>Start a conversation</span>
                            </Row>
                        </>
                    )}
                </Column>
            ) : (
                conversations.map((convo) => (
                    <ConversationRow
                        key={convo.id}
                        convo={convo}
                        colors={colors}
                        onClick={() => handleRowClick(convo.id)}
                        onDelete={(e) => { e.stopPropagation(); onDelete?.(convo.id); }}
                    />
                ))
            )}

        </Column>
    );
};

const ConversationRow = ({ convo, colors, onClick, onDelete }) => {
    const msgCount = convo.messages?.length ?? 0;
    const lastMsg = convo.messages?.[convo.messages.length - 1];

    return (
        <Row
            style={{ padding: '10px 12px', borderRadius: 8, cursor: 'pointer', gap: 10, alignItems: 'center', flexShrink: 0, background: colors?.bg1, border: `1px solid ${colors?.bg3}` }}
            onClick={onClick}>
            <Icon value='ai' size='1.3em' color={colors?.text_dark} style={{ flexShrink: 0 }} />

            <Column style={{ flexGrow: 1, overflow: 'hidden', gap: 3 }}>
                <div style={{ fontSize: '0.92em', color: colors?.text, fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', userSelect: 'none' }}>
                    {convo.title || 'Untitled Conversation'}
                </div>
                <Row style={{ fontSize: '0.78em', color: colors?.text_dark, gap: 8, alignItems: 'center', overflow: 'hidden' }}>
                    {convo.model_id && <span style={{ userSelect: 'none' }}>{convo.model_id.split('/').pop()}</span>}
                    {convo.model_id && <span style={{ opacity: 0.4 }}>·</span>}
                    <span style={{ userSelect: 'none' }}>{msgCount} {msgCount === 1 ? 'message' : 'messages'}</span>
                    <span style={{ opacity: 0.4 }}>·</span>
                    <span style={{ userSelect: 'none', flexShrink: 0 }}>{formatDate(convo.updated_at)}</span>
                </Row>
                {lastMsg && (
                    <div style={{ fontSize: '0.78em', color: colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', userSelect: 'none', marginTop: 2 }}>
                        {lastMsg.role === 'user' ? 'You: ' : 'AI: '}
                        {String(lastMsg.content).slice(0, 90)}{String(lastMsg.content).length > 90 ? '...' : ''}
                    </div>
                )}
            </Column>

            <Icon
                value='delete'
                size='1em'
                color={colors?.text_dark}
                hvBg={colors?.bg3}
                style={{ padding: 5, borderRadius: 4, flexShrink: 0, opacity: 0.5 }}
                onClick={onDelete}
            />
        </Row>
    );
};
