import React, { memo, useMemo } from "react";
import { Column } from "../../common/dom";
import { CardContent } from "./CardContent";
import { CARD_TYPES, resolveColor } from "./canvasHelpers";


/** Convert hex string to "r,g,b" parts for rgba() construction. */
function hexToRgbParts(hex) {
    const h = (hex || '#888888').replace('#', '');
    const full = h.length === 3
        ? h.split('').map(c => c + c).join('')
        : h.padEnd(6, '0');
    const r = parseInt(full.slice(0, 2), 16) || 0;
    const g = parseInt(full.slice(2, 4), 16) || 0;
    const b = parseInt(full.slice(4, 6), 16) || 0;
    return `${r},${g},${b}`;
}


/** A single positioned canvas card. Absolutely positioned in world-space by the card layer. */
export const CanvasCard = memo(({ card, colors, selected, edgeHover, edgeMode, onUpdateCard, onOpenMenu }) => {

    const isGroup  = card.type === CARD_TYPES.GROUP;
    const isShape  = false;
    const isLocked = !!card.locked;

    const cs = card.cardStyle || {}; // unified style overrides

    const resolvedBorder = resolveColor(card.color, colors, colors?.bg3) ?? colors?.bg3;
    const resolvedBg     = resolveColor(card.color, colors, colors?.bg1) ?? colors?.bg1;

    // cardStyle overrides for non-shape cards
    const csBackground = cs.background ? resolveColor(cs.background, colors, resolvedBg) : null;
    const csBackgroundOpacity = cs.backgroundOpacity != null ? cs.backgroundOpacity / 100 : 1;
    const computedBg = csBackground
        ? `rgba(${hexToRgbParts(csBackground)},${csBackgroundOpacity})`
        : null;

    const csBorderWidth = cs.borderWidth ?? null;
    const csBorderStyle = cs.borderStyle || 'solid';
    const csBorderColor = cs.borderColor ? resolveColor(cs.borderColor, colors, resolvedBorder) : null;
    const csBorderRadius = cs.borderRadius ?? null;

    

    const style = useMemo(() => ({
        position: 'absolute',
        left: card.x,
        top: card.y,
        width: card.width,
        height: card.height,
        background: isShape
            ? 'transparent'
            : isGroup
                ? (resolvedBg + '80')
                : computedBg
                    ? computedBg
                    : card.color
                        ? `linear-gradient(${resolvedBg}25, ${resolvedBg}25), ${colors?.bg1}`
                        : resolvedBg,
        border: edgeHover
            ? `2px dashed ${colors?.green || colors?.blue}`
            : selected
                ? `2px solid ${colors?.blue}`
                : isShape
                    ? '1px solid transparent'
                    : csBorderWidth != null
                        ? `${csBorderWidth}px ${csBorderStyle} ${csBorderColor ?? resolvedBorder}`
                        : `${isGroup ? 2 : 1}px solid ${resolvedBorder ?? colors?.bg3}`,
        borderRadius: csBorderRadius != null
            ? csBorderRadius
            : isGroup ? 8 : (isShape ? 0 : 6),
        overflow: (isGroup || isShape) ? 'visible' : 'hidden',
        boxShadow: selected
            ? `0 0 0 1px ${colors?.blue}44`
            : edgeHover
                ? `0 0 0 2px ${(colors?.green || colors?.blue) + '44'}`
                : (isGroup || isShape ? 'none' : '0 2px 8px rgba(0,0,0,0.18)'),
        pointerEvents: isGroup ? 'none' : undefined,
        color: colors?.text,
        fontSize: 13,
        display: 'flex',
        flexDirection: 'column',
        userSelect: 'none',
        opacity: isLocked ? 0.85 : 1,
    }), [card.x, card.y, card.width, card.height, card.color, resolvedBg, isGroup, selected, edgeHover,
        colors?.blue, colors?.green, colors?.bg3, colors?.bg1, colors?.text, isLocked,
        computedBg, csBorderWidth, csBorderStyle, csBorderColor, csBorderRadius]);


    return <div style={style} data-card-id={card.id}>
        <CardContent card={card} colors={colors} onUpdateCard={onUpdateCard} onOpenMenu={onOpenMenu} />

        {/* edge-mode overlay — covers entire card so pointer events always bubble to workspace */}
        {edgeMode && <div style={{
            position: 'absolute', inset: 0, zIndex: 10,
            cursor: 'crosshair',
        }} />}

        {/* lock indicator */}
        {isLocked && <div style={{
            position: 'absolute', top: 3, right: 3, zIndex: 6,
            fontSize: 10, opacity: 0.5, pointerEvents: 'none',
            lineHeight: 1,
        }}>🔒</div>}

        {/* resize handles — hidden when locked */}
        {!isLocked && <>
            <ResizeHandle position="nw" />
            <ResizeHandle position="ne" />
            <ResizeHandle position="sw" />
            <ResizeHandle position="se" />
            <ResizeHandle position="n" />
            <ResizeHandle position="s" />
            <ResizeHandle position="e" />
            <ResizeHandle position="w" />
        </>}
    </div>;
});


const RESIZE_HANDLE_SIZE = 8;

const HANDLE_STYLES = {
    nw: { top: -2, left: -2, width: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE, cursor: 'nwse-resize' },
    ne: { top: -2, right: -2, width: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE, cursor: 'nesw-resize' },
    sw: { bottom: -2, left: -2, width: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE, cursor: 'nesw-resize' },
    se: { bottom: -2, right: -2, width: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE, cursor: 'nwse-resize' },
    n:  { top: -2, left: RESIZE_HANDLE_SIZE, right: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE / 2, cursor: 'ns-resize' },
    s:  { bottom: -2, left: RESIZE_HANDLE_SIZE, right: RESIZE_HANDLE_SIZE, height: RESIZE_HANDLE_SIZE / 2, cursor: 'ns-resize' },
    e:  { top: RESIZE_HANDLE_SIZE, right: -2, bottom: RESIZE_HANDLE_SIZE, width: RESIZE_HANDLE_SIZE / 2, cursor: 'ew-resize' },
    w:  { top: RESIZE_HANDLE_SIZE, left: -2, bottom: RESIZE_HANDLE_SIZE, width: RESIZE_HANDLE_SIZE / 2, cursor: 'ew-resize' },
};

const ResizeHandle = memo(({ position }) => {
    return <div
        data-resize={position}
        style={{ position: 'absolute', pointerEvents: 'auto', ...HANDLE_STYLES[position], zIndex: 5 }}
    />;
});
