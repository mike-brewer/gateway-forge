import { useMemo } from "react";
import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import { Column, Row, Icon } from "../../common/dom";

const md = new MarkdownIt({ linkify: true, breaks: true });

const ROLE_ICONS = { user: 'person', assistant: 'ai', system: 'settings' };

export const ChatMessage = ({ role = 'user', content = '', contextRefs = [], timestamp, colors, isStreaming = false }) => {

    const isUser = role === 'user';
    const isAssistant = role === 'assistant';

    const roleColor = isUser ? colors?.blue : (colors?.teal ?? colors?.green);

    const formattedTime = timestamp
        ? new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : null;

    const bubbleStyle = useMemo(() => ({
        maxWidth: '72%',
        padding: '8px 12px',
        borderRadius: isUser ? '16px 16px 4px 16px' : '16px 16px 16px 4px',
        background: isUser
            ? (colors?.blue + '22')
            : colors?.bg2,
        border: `1px solid ${isUser ? (colors?.blue + '44') : colors?.bg3}`,
        color: colors?.text,
        fontSize: '0.9em',
        lineHeight: 1.65,
        whiteSpace: isUser ? 'pre-wrap' : undefined,
        wordBreak: 'break-word',
    }), [colors, isUser]);

    const chipStyle = useMemo(() => ({
        display: 'inline-flex',
        alignItems: 'center',
        gap: 4,
        background: colors?.bg3,
        borderRadius: 20,
        padding: '1px 8px 1px 6px',
        fontSize: '0.75em',
        color: colors?.text_dark,
    }), [colors]);

    const outerStyle = {
        padding: '6px 14px',
        alignItems: isUser ? 'flex-end' : 'flex-start',
        gap: 3,
    };

    const metaStyle = {
        flexDirection: isUser ? 'row-reverse' : 'row',
        alignItems: 'center',
        gap: 5,
        paddingBottom: 2,
        paddingLeft: isUser ? 0 : 2,
        paddingRight: isUser ? 2 : 0,
    };

    return (
        <Column style={outerStyle}>
            {/* avatar row */}
            <Row style={metaStyle}>
                <Icon value={ROLE_ICONS[role] ?? 'ai'} iconSize='1.1em' hvColor={roleColor} style={{ flexShrink: 0 }} fillOnHover={true} selected={true} />
                {formattedTime && (
                    <span style={{ fontSize: '0.8em', color: colors?.text_dark, userSelect: 'none' }}>{formattedTime}</span>
                )}
                {isStreaming && (
                    <span style={{ fontSize: '0.8em', color: colors?.text_dark, fontStyle: 'italic', userSelect: 'none' }}>Generating…</span>
                )}
            </Row>

            {/* context chips — shown above the bubble, same side as alignment */}
            {contextRefs?.length > 0 && (
                <Row style={{ flexWrap: 'wrap', gap: 4, justifyContent: isUser ? 'flex-end' : 'flex-start', maxWidth: '72%' }}>
                    {contextRefs.map((ref) => (
                        <span key={`${ref.kind}:${ref.id}`} style={chipStyle}>
                            <Icon value={ref.kind} iconSize='0.85em' />
                            {ref.name ?? ref.id}
                        </span>
                    ))}
                </Row>
            )}

            {/* bubble */}
            {isUser ? (
                <div style={bubbleStyle}>{content}</div>
            ) : (
                <div
                    style={bubbleStyle}
                    className='ai-md'
                    dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(md.render(content || '')) }}
                />
            )}
        </Column>
    );
};
