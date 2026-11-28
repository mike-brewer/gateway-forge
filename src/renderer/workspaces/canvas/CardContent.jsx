import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { Input } from "../../common/input";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { useImage } from "../../utils/hooks/useImage";
import { ParagraphSection } from "../editor/sections/ParagraphSection";
import { parseYouTube, CARD_TYPES } from "./canvasHelpers";
import { useMentionResolver, useMentionsOnSectionsChange } from "../editor/utils/mention";



// ─── Reference card ──────────────────────────────────────────────────
export const ReferenceCardContent = memo(({ card, colors }) => {
    const entity = useEntitiesStore((s) => s.byId[card.referenceId]);
    const getEntityColor = useGetEntityColor(colors);
    const entityColor = entity ? getEntityColor(entity) : colors?.text_dark;
    const profileImagePath = entity?.data?.profileImagePath || null;
    const imgData = useImage(profileImagePath, { enabled: !!profileImagePath });

    if (!entity) {
        return <Column style={{ padding: 10, opacity: 0.5 }}>
            <div style={{ fontSize: '0.85em' }}>Missing entity reference</div>
        </Column>;
    }

    return <Column style={{ overflow: 'hidden', flexGrow: 1, gap: 4 }}>
        {/* header bar with entity color */}
        <Row style={{ padding: '6px 8px', gap: 6, alignItems: 'center', background: entityColor + '22', borderBottom: `1px solid ${entityColor}33`, flexShrink: 0, cursor: 'grab' }}
            data-card-drag={card.id}>
            <Icon value={entity.subtype} value2={entity.type || 'entity'} size='1.1em'
                color={entityColor} selected={true} fillOnHover={true} />
            <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1 }}>
                {entity.name}
            </div>
            <div style={{ fontSize: '0.75em', opacity: 0.6, textTransform: 'capitalize', flexShrink: 0 }}>
                {entity.subtype || entity.type}
            </div>
        </Row>

        {/* body */}
        <Column style={{ padding: '4px 8px', gap: 4, overflow: 'hidden', flexGrow: 1 }}>
            {imgData.src && <img src={imgData.src} alt="" style={{ width: '100%', maxHeight: 80, objectFit: 'cover', borderRadius: 4 }} />}
            {entity.data?.description && <div style={{
                fontSize: '0.8em', opacity: 0.7, overflow: 'hidden',
                display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical',
            }}>
                {stripHtml(entity.data.description)}
            </div>}
        </Column>
    </Column>;
});


// ─── Note card ───────────────────────────────────────────────────────
export const NoteCardContent = memo(({ card, colors, onUpdateCard }) => {
    const noteRef = useRef(null);
    const getEntityColor = useGetEntityColor(colors);

    const handleUpdate = useCallback((_, patch) => {
        onUpdateCard(card.id, { content: patch.content });
    }, [card.id, onUpdateCard]);



    const resolveMention = useMentionResolver(colors, getEntityColor);
    useMentionsOnSectionsChange(noteRef, card.content, resolveMention);



    return <Column ref={noteRef} style={{ flexGrow: 1, overflow: 'hidden', padding: 4, cursor: 'text' }}
        >
        <ParagraphSection
            section={{ id: card.id, content: card.content || '' }}
            updateSection={handleUpdate}
            isIsolated={true}
            padding={'4px 6px'}
            fontSize={13}
            colors={colors}
        />
    </Column>;
});


// ─── Image card ──────────────────────────────────────────────────────
export const ImageCardContent = memo(({ card, colors, onUpdateCard }) => {
    const imgData = useImage(card.srcPath, { enabled: !!card.srcPath });

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        const relFiles = e.dataTransfer.getData('application/file-path');
        const fileKind = e.dataTransfer.getData('application/file-kind');
        if (!['image', 'gif'].includes(fileKind)) return;
        if (relFiles) onUpdateCard(card.id, { srcPath: relFiles });
    }, [card.id, onUpdateCard]);

    if (!imgData.src) {
        return <Column style={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', opacity: 0.4, gap: 4 }}
            onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
            <Icon value='image' size='2em' />
            <div style={{ fontSize: '0.8em' }}>Drop an image</div>
        </Column>;
    }

    return <div style={{ flexGrow: 1, position: 'relative', overflow: 'hidden' }}
        onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
        <img src={imgData.src} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
    </div>;
});


// ─── Video card ──────────────────────────────────────────────────────
export const VideoCardContent = memo(({ card, colors, onUpdateCard }) => {
    const parsed = useMemo(() => parseYouTube(card.url || ''), [card.url]);

    const onUrlChange = useCallback((val) => {
        const p = parseYouTube(val);
        onUpdateCard(card.id, { url: val, embedUrl: p.ok ? p.embedUrl : null });
    }, [card.id, onUpdateCard]);

    if (!parsed.ok) {
        return <Column style={{ flexGrow: 1, justifyContent: 'center', padding: 10, gap: 6 }}
            onPointerDown={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '0.8em', opacity: 0.5 }}>Paste a YouTube URL</div>
            <Input value={card.url || ''} onBlur={onUrlChange} blurOnEnter
                placeholder="https://youtube.com/watch?v=..."
                style={{ fontSize: '0.85em', padding: '4px 6px', background: colors?.bg1, border: `1px solid ${colors?.bg3}`, borderRadius: 4 }} />
        </Column>;
    }

    return <Column style={{ flexGrow: 1, overflow: 'hidden', position: 'relative' }}
        onPointerDown={(e) => e.stopPropagation()}>
        <iframe src={card.embedUrl || parsed.embedUrl}
            style={{ width: '100%', height: '100%', border: 'none' }}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerPolicy="origin"
            sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-popups-to-escape-sandbox"
            allowFullScreen />
    </Column>;
});


// Only https:// URLs are allowed in web-embed iframes.
// file://, app://, gwf-tiles://, javascript: etc. are all rejected.
function isSafeEmbedUrl(url) {
    try {
        const u = new URL(url);
        return u.protocol === 'https:';
    } catch {
        return false;
    }
}

// ─── Web embed card ──────────────────────────────────────────────────
export const WebCardContent = memo(({ card, colors, onUpdateCard }) => {

    const onUrlChange = useCallback((val) => {
        // strip to https:// on save so collaborators cannot store bad URLs
        const safe = isSafeEmbedUrl(val) ? val : '';
        onUpdateCard(card.id, { url: safe });
    }, [card.id, onUpdateCard]);

    const safeUrl = isSafeEmbedUrl(card.url) ? card.url : null;

    if (!safeUrl) {
        return <Column style={{ flexGrow: 1, justifyContent: 'center', padding: 10, gap: 6 }}
            onPointerDown={(e) => e.stopPropagation()}>
            <div style={{ fontSize: '0.8em', opacity: 0.5 }}>Enter a URL to embed (https only)</div>
            <Input value={card.url && !safeUrl ? '' : (card.url || '')} onBlur={onUrlChange} blurOnEnter
                placeholder="https://example.com"
                style={{ fontSize: '0.85em', padding: '4px 6px', background: colors?.bg1, border: `1px solid ${colors?.bg3}`, borderRadius: 4 }} />
        </Column>;
    }

    return <Column style={{ flexGrow: 1, overflow: 'hidden' }}
        onPointerDown={(e) => e.stopPropagation()}>
        <Row style={{ padding: '2px 6px', fontSize: '0.75em', opacity: 0.5, flexShrink: 0, alignItems: 'center', gap: 4, background: colors?.bg1 }}>
            <Icon value='web' size='0.9em' />
            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{safeUrl}</div>
        </Row>
        {/* allow-same-origin intentionally omitted — combining it with allow-scripts
             defeats the sandbox. allow-forms kept for usability. */}
        <iframe src={safeUrl}
            style={{ width: '100%', flexGrow: 1, border: 'none' }}
            sandbox="allow-scripts allow-forms" />
    </Column>;
});


// ─── card type labels ──────────────────────────────────────────────────
const CARD_TYPE_LABELS = {
    [CARD_TYPES.REFERENCE]:     'Reference',
    [CARD_TYPES.NOTE]:          'Note',
    [CARD_TYPES.IMAGE]:         'Image',
    [CARD_TYPES.VIDEO]:         'Video',
    [CARD_TYPES.WEB]:           'Web',
    [CARD_TYPES.GROUP]:         'Group',
};


// ─── content router ──────────────────────────────────────────────────
export const CardContent = memo(({ card, colors, onUpdateCard, onOpenMenu }) => {
    const isGroup = card.type === CARD_TYPES.GROUP;
    const [renaming, setRenaming] = useState(false);

    const onLabelChange = useCallback((val) => {
        onUpdateCard(card.id, { label: val });
        setRenaming(false);
    }, [card.id, onUpdateCard, setRenaming]);

    const renderBody = () => {
        switch (card.type) {
            case CARD_TYPES.REFERENCE:     return <ReferenceCardContent card={card} colors={colors} />;
            case CARD_TYPES.NOTE:          return <NoteCardContent card={card} colors={colors} onUpdateCard={onUpdateCard} />;
            case CARD_TYPES.IMAGE:         return <ImageCardContent card={card} colors={colors} onUpdateCard={onUpdateCard} />;
            case CARD_TYPES.VIDEO:         return <VideoCardContent card={card} colors={colors} onUpdateCard={onUpdateCard} />;
            case CARD_TYPES.WEB:           return <WebCardContent card={card} colors={colors} onUpdateCard={onUpdateCard} />;
            case CARD_TYPES.GROUP:         return null;
            default: return null;
        }
    };

    return <Column style={{ flexGrow: 1, overflow: isGroup ? 'visible' : 'hidden' }}>
        {/* drag handle header — hidden for reference cards (which have their own drag handle) */}
        {card.type !== CARD_TYPES.REFERENCE && <Row data-card-drag={card.id} style={{
            padding: '2px 4px', alignItems: 'center', gap: 4,
            cursor: 'grab', flexShrink: 0,
            borderBottom: `1px solid ${colors?.bg3}33`,
            background: colors?.bg2,
            pointerEvents: 'auto',
            borderTopLeftRadius: 6, borderTopRightRadius: 6,
        }}>
            <Icon value='move' size='1em' />
            <div onPointerDown={renaming ? (e) => e.stopPropagation() : undefined} style={{ flexGrow: 1 }}>
                {renaming
                    ? <Input value={card.label || CARD_TYPE_LABELS[card.type] || ''}
                    autoFocus={true}
                    onBlur={onLabelChange} blurOnEnter={true}
                    style={{
                        border: 'none',
                        fontSize: isGroup ? '1em' : '0.7em',
                        fontWeight: isGroup ? 600 : 400,
                        opacity: 0.6, textTransform: 'uppercase',
                        letterSpacing: '0.5px', color: colors?.text,
                        padding: 0, width: '100%',
                        maxWidth: 200
                    }} />
                    : <div style={{
                        fontSize: isGroup ? '1em' : '0.7em',
                        fontWeight: isGroup ? 600 : 400,
                        opacity: 0.6, textTransform: 'uppercase',
                        letterSpacing: '0.5px', color: colors?.text,
                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                    }} onDoubleClick={(e) => { e.stopPropagation(); setRenaming(true); }}>
                        {card.label || CARD_TYPE_LABELS[card.type] || ''}
                    </div>
                }
            </div>
            <Icon value='options'
                onPointerDown={(e) => { if (e.button !== 0) return; e.stopPropagation(); onOpenMenu?.(card.id, e); }} />
        </Row>}

        {renderBody()}
    </Column>;
});


// ─── util ────────────────────────────────────────────────────────────
function stripHtml(html) {
    if (!html) return '';
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return doc.body.textContent || '';
}
