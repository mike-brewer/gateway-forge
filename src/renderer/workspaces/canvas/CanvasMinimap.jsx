import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CARD_TYPES } from "./canvasHelpers";


const MAP_W = 180;
const MAP_H = 120;
const PAD   = 80;


/** Compute world bounding box from all cards, with padding. */
function computeBBox(cards) {
    if (!cards.length) return { x: -400, y: -300, width: 800, height: 600 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const c of cards) {
        if (minX > c.x)             minX = c.x;
        if (minY > c.y)             minY = c.y;
        if (maxX < c.x + c.width)  maxX = c.x + c.width;
        if (maxY < c.y + c.height) maxY = c.y + c.height;
    }
    return {
        x:      minX - PAD,
        y:      minY - PAD,
        width:  Math.max(1, maxX - minX + PAD * 2),
        height: Math.max(1, maxY - minY + PAD * 2),
    };
}


export const CanvasMinimap = memo(({ cards, colors, panRef, zoomRef, hostRef, applyTransform }) => {
    const [viewport, setViewport] = useState(null);
    const dragRef = useRef(null);
    const svgRef  = useRef(null);

    // ── refresh viewport rect at ~10fps ──────────────────────────────
    useEffect(() => {
        const tick = () => {
            const el = hostRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const pan  = panRef.current;
            const zoom = zoomRef.current;
            setViewport({
                x:      -pan.x / zoom,
                y:      -pan.y / zoom,
                width:  rect.width  / zoom,
                height: rect.height / zoom,
            });
        };
        const id = setInterval(tick, 100);
        tick();
        return () => clearInterval(id);
    }, [hostRef, panRef, zoomRef]);


    // ── world bbox → minimap scale ────────────────────────────────────
    const bbox  = useMemo(() => computeBBox(cards), [cards]);
    const scale = useMemo(() => {
        const sx = MAP_W / bbox.width;
        const sy = MAP_H / bbox.height;
        return Math.min(sx, sy, 1);
    }, [bbox]);

    // Coordinates: world → minimap px
    const wx = (x) => (x - bbox.x) * scale;
    const wy = (y) => (y - bbox.y) * scale;

    // ── card rects ────────────────────────────────────────────────────
    const cardRects = useMemo(() => cards.map(c => {
        const isGroup = c.type === CARD_TYPES.GROUP;
        const fill = c.color
            ? (c.color.startsWith('#') ? c.color + '99' : colors?.[c.color] + '99')
            : (isGroup ? colors?.bg3 + '55' : colors?.bg3 + 'aa');
        return {
            key: c.id,
            x:      wx(c.x),
            y:      wy(c.y),
            width:  Math.max(2, c.width  * scale),
            height: Math.max(2, c.height * scale),
            fill,
            rx: isGroup ? 3 : 2,
        };
    }), [cards, bbox, scale, colors]);  // eslint-disable-line react-hooks/exhaustive-deps


    // ── viewport rect ─────────────────────────────────────────────────
    const vpRect = viewport
        ? {
            x:      wx(viewport.x),
            y:      wy(viewport.y),
            width:  Math.max(4, viewport.width  * scale),
            height: Math.max(4, viewport.height * scale),
        } : null;

    // ── click / drag to pan ───────────────────────────────────────────
    const miniWorldPoint = useCallback((clientX, clientY) => {
        const svgEl = svgRef.current;
        if (!svgEl) return null;
        const rect = svgEl.getBoundingClientRect();
        const mx = clientX - rect.left;
        const my = clientY - rect.top;
        // minimap → world
        return {
            x: (mx / scale) + bbox.x,
            y: (my / scale) + bbox.y,
        };
    }, [scale, bbox]);

    const panToWorld = useCallback((wx, wy) => {
        const el = hostRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        // Center that world point in the container
        panRef.current = {
            x: rect.width  / 2 - wx * zoomRef.current,
            y: rect.height / 2 - wy * zoomRef.current,
        };
        applyTransform();
    }, [hostRef, panRef, zoomRef, applyTransform]);

    const onPointerDown = useCallback((e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        const pt = miniWorldPoint(e.clientX, e.clientY);
        if (!pt) return;
        panToWorld(pt.x, pt.y);
        dragRef.current = true;
        svgRef.current?.setPointerCapture(e.pointerId);
    }, [miniWorldPoint, panToWorld]);

    const onPointerMove = useCallback((e) => {
        if (!dragRef.current) return;
        const pt = miniWorldPoint(e.clientX, e.clientY);
        if (!pt) return;
        panToWorld(pt.x, pt.y);
    }, [miniWorldPoint, panToWorld]);

    const onPointerUp = useCallback(() => {
        dragRef.current = false;
    }, []);


    return (
        <div style={{
            position: 'absolute', bottom: 46, right: 8,
            zIndex: 50, borderRadius: 6,
            background: colors?.bg2,
            border: `1px solid ${colors?.bg3 || '#333'}`,
            overflow: 'hidden',
            boxShadow: '0 2px 10px rgba(0,0,0,0.3)',
            pointerEvents: 'all',
            userSelect: 'none',
        }}
            onPointerDown={(e) => e.stopPropagation()}
        >
            <svg
                ref={svgRef}
                width={MAP_W}
                height={MAP_H}
                style={{ display: 'block', cursor: 'crosshair' }}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
            >
                {/* background */}
                <rect x={0} y={0} width={MAP_W} height={MAP_H} fill={colors?.bg || '#111'} />

                {/* card rects */}
                {cardRects.map(r => (
                    <rect key={r.key}
                        x={r.x} y={r.y} width={r.width} height={r.height}
                        fill={r.fill} rx={r.rx}
                    />
                ))}

                {/* viewport rect */}
                {vpRect && <rect
                    x={vpRect.x} y={vpRect.y}
                    width={vpRect.width} height={vpRect.height}
                    fill="none"
                    stroke={colors?.blue || '#54a0ff'}
                    strokeWidth={1.5}
                    strokeDasharray="3 2"
                    rx={2}
                />}
            </svg>

            {/* label */}
            <div style={{
                fontSize: 9, opacity: 0.4, padding: '1px 4px',
                color: colors?.text, background: colors?.bg2,
                borderTop: `1px solid ${colors?.bg3}33`,
            }}>
                minimap
            </div>
        </div>
    );
});
