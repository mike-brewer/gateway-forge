import React, { memo, useMemo } from "react";
import {
    resolveEdgeEndpoints,
    resolveEdgeEndpointsStraight,
    resolveEdgeEndpointsAnchor,
    getAnchorPoints,
    EDGE_MODES,
    resolveColor,
} from "./canvasHelpers";

/**
 * SVG overlay that draws all edges (arrows / lines) plus anchor point overlays.
 * Positioned in world-space just like the cards layer.
 */
export const CanvasEdges = memo(({
    edges, cardsById, colors, canvasSettings,
    selectedEdgeId, pendingEdge,
    liveEndpoint,
    // anchor overlay props (shown during edge-draw mode and endpoint-drag)
    anchorHoverCardId, anchorSnapPoint,
}) => {
    const defaultArrowEnd   = canvasSettings?.defaultArrowEnd   ?? true;
    const defaultArrowStart = canvasSettings?.defaultArrowStart ?? false;

    // Collect anchor points for the hovered card to show during edge-draw
    const anchorPoints = useMemo(() => {
        if (!anchorHoverCardId || !cardsById[anchorHoverCardId]) return null;
        return getAnchorPoints(cardsById[anchorHoverCardId]);
    }, [anchorHoverCardId, cardsById]);

    return <svg style={{
        position: 'absolute',
        inset: 0,
        overflow: 'visible',
        pointerEvents: 'none',
    }}>
        <defs>
            {/* arrowhead at the END of the path */}
            <marker id="arrow-end" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill={colors?.text_dark || '#999'} />
            </marker>
            <marker id="arrow-end-selected" markerWidth="10" markerHeight="7" refX="10" refY="3.5" orient="auto">
                <polygon points="0 0, 10 3.5, 0 7" fill={colors?.blue || '#54a0ff'} />
            </marker>
            {/* arrowhead at the START of the path (reversed direction) */}
            <marker id="arrow-start" markerWidth="10" markerHeight="7" refX="0" refY="3.5" orient="auto-start-reverse">
                <polygon points="0 0, 10 3.5, 0 7" fill={colors?.text_dark || '#999'} />
            </marker>
            <marker id="arrow-start-selected" markerWidth="10" markerHeight="7" refX="0" refY="3.5" orient="auto-start-reverse">
                <polygon points="0 0, 10 3.5, 0 7" fill={colors?.blue || '#54a0ff'} />
            </marker>
        </defs>

        {edges.map(edge => {
            const effectiveMode = edge.mode || canvasSettings?.defaultEdgeMode || EDGE_MODES.DYNAMIC;

            let pts;
            if (effectiveMode === EDGE_MODES.STRAIGHT) {
                pts = resolveEdgeEndpointsStraight(edge, cardsById);
            } else if (effectiveMode === EDGE_MODES.ANCHOR) {
                pts = resolveEdgeEndpointsAnchor(edge, cardsById);
            } else {
                pts = resolveEdgeEndpoints(edge, cardsById);
            }

            // Override with live dragged endpoint position if applicable
            if (liveEndpoint?.edgeId === edge.id) {
                pts = liveEndpoint;
            }

            const isSelected      = edge.id === selectedEdgeId;
            const edgeColor       = resolveColor(edge.color, colors, colors?.text_dark);
            const effectiveDash   = edge.strokeDasharray === 'none' ? null : (edge.strokeDasharray || null);
            const effectiveArrowEnd   = edge.arrowEnd   ?? defaultArrowEnd;
            const effectiveArrowStart = edge.arrowStart ?? defaultArrowStart;

            return <EdgeLine
                key={edge.id}
                x1={pts.x1} y1={pts.y1}
                x2={pts.x2} y2={pts.y2}
                side1={pts.side1} side2={pts.side2}
                color={isSelected ? (colors?.blue || '#54a0ff') : edgeColor}
                label={edge.label}
                selected={isSelected}
                edgeId={edge.id}
                straight={effectiveMode === EDGE_MODES.STRAIGHT}
                strokeDasharray={effectiveDash}
                arrowEnd={effectiveArrowEnd}
                arrowStart={effectiveArrowStart}
            />;
        })}

        {/* in-progress edge being drawn */}
        {pendingEdge && <EdgeLine
            x1={pendingEdge.x1} y1={pendingEdge.y1}
            x2={pendingEdge.x2} y2={pendingEdge.y2}
            color={colors?.text_dark || '#999'}
            strokeDasharray='6 4'
            arrowEnd={true}
            arrowStart={false}
        />}

        {/* anchor points — shown when hovering a card in edge-draw or endpoint-drag mode */}
        {anchorPoints && anchorPoints.map(pt => {
            const isSnapped = anchorSnapPoint?.id === pt.id;
            return <circle
                key={pt.id}
                cx={pt.x} cy={pt.y}
                r={isSnapped ? 7 : 5}
                fill={isSnapped ? (colors?.blue || '#54a0ff') : (colors?.bg2 || '#222')}
                stroke={isSnapped ? (colors?.blue || '#54a0ff') : (colors?.text_dark || '#999')}
                strokeWidth={isSnapped ? 2.5 : 1.5}
                style={{ pointerEvents: 'none' }}
            />;
        })}

        {/* endpoint drag handles — shown on selected ANCHOR-mode edges */}
        {(() => {
            if (!selectedEdgeId) return null;
            const selEdge = edges.find(e => e.id === selectedEdgeId);
            if (!selEdge) return null;
            const effectiveMode = selEdge.mode || canvasSettings?.defaultEdgeMode || EDGE_MODES.DYNAMIC;
            if (effectiveMode !== EDGE_MODES.ANCHOR) return null;
            const pts = liveEndpoint?.edgeId === selectedEdgeId
                ? liveEndpoint
                : resolveEdgeEndpointsAnchor(selEdge, cardsById);
            return <>
                <circle cx={pts.x1} cy={pts.y1} r={6}
                    fill={colors?.blue || '#54a0ff'}
                    stroke={colors?.bg1 || '#fff'}
                    strokeWidth={2}
                    style={{ pointerEvents: 'all', cursor: 'grab' }}
                    data-endpoint="from"
                    data-edge-id={selectedEdgeId}
                />
                <circle cx={pts.x2} cy={pts.y2} r={6}
                    fill={colors?.blue || '#54a0ff'}
                    stroke={colors?.bg1 || '#fff'}
                    strokeWidth={2}
                    style={{ pointerEvents: 'all', cursor: 'grab' }}
                    data-endpoint="to"
                    data-edge-id={selectedEdgeId}
                />
            </>;
        })()}
    </svg>;
});


// Direction vectors for each side — always pointing outward from the card
const Q  = Math.SQRT1_2;             // 1/√2  ≈ 0.707  (45° corners)
const A  = 0.9239, B = 0.3827;       // cos/sin 22.5°  (intermediate points)
const SIDE_DIR = {
    // legacy names used by DYNAMIC mode
    top:    { dx:  0, dy: -1 },
    bottom: { dx:  0, dy:  1 },
    left:   { dx: -1, dy:  0 },
    right:  { dx:  1, dy:  0 },
    // cardinal
    n:    { dx:  0,  dy: -1 },
    s:    { dx:  0,  dy:  1 },
    e:    { dx:  1,  dy:  0 },
    w:    { dx: -1,  dy:  0 },
    // corners (45°)
    ne:   { dx:  Q,  dy: -Q },
    se:   { dx:  Q,  dy:  Q },
    sw:   { dx: -Q,  dy:  Q },
    nw:   { dx: -Q,  dy: -Q },
    // intermediates — top/bottom edge, angled toward corner
    nne:  { dx:  B,  dy: -A },
    nnw:  { dx: -B,  dy: -A },
    sse:  { dx:  B,  dy:  A },
    ssw:  { dx: -B,  dy:  A },
    // intermediates — left/right edge, angled toward corner
    nee:  { dx:  A,  dy: -B },
    see:  { dx:  A,  dy:  B },
    nww:  { dx: -A,  dy: -B },
    sww:  { dx: -A,  dy:  B },
};

const STRAIGHT_LEN = 50;

const EdgeLine = memo(({
    x1, y1, x2, y2, side1, side2, color, label, selected, strokeDasharray,
    edgeId, straight, arrowEnd = true, arrowStart = false,
}) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1) return null;

    let pathD;

    if (straight) {
        pathD = `M ${x1} ${y1} L ${x2} ${y2}`;
    } else {
        const extra = Math.min(len * 0.25, 100);
        let cx1, cy1, cx2, cy2;

        if (side1) {
            const d = SIDE_DIR[side1];
            cx1 = x1 + d.dx * (STRAIGHT_LEN + extra);
            cy1 = y1 + d.dy * (STRAIGHT_LEN + extra);
        } else {
            cx1 = x1 + dx * 0.3;
            cy1 = y1 + dy * 0.3;
        }

        if (side2) {
            const d = SIDE_DIR[side2];
            cx2 = x2 + d.dx * (STRAIGHT_LEN + extra);
            cy2 = y2 + d.dy * (STRAIGHT_LEN + extra);
        } else {
            cx2 = x2 - dx * 0.3;
            cy2 = y2 - dy * 0.3;
        }

        pathD = `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
    }

    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    const markerEnd   = arrowEnd
        ? (selected ? 'url(#arrow-end-selected)' : 'url(#arrow-end)')
        : undefined;
    const markerStart = arrowStart
        ? (selected ? 'url(#arrow-start-selected)' : 'url(#arrow-start)')
        : undefined;

    return <g>
        {/* invisible fat path for click target */}
        <path
            d={pathD}
            fill="none"
            stroke="transparent"
            strokeWidth={14}
            style={{ pointerEvents: edgeId ? 'stroke' : 'none', cursor: 'pointer' }}
            data-edge-id={edgeId}
        />
        {/* visible line */}
        <path
            d={pathD}
            fill="none"
            stroke={color}
            strokeWidth={selected ? 2.5 : 1.5}
            strokeDasharray={strokeDasharray || undefined}
            markerEnd={markerEnd}
            markerStart={markerStart}
            style={{ pointerEvents: 'none' }}
        />
        {/* label */}
        {label && <text
            x={midX} y={midY - 8}
            textAnchor="middle"
            fill={color}
            fontSize={11}
            fontWeight={selected ? 600 : 400}
            style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
            {label}
        </text>}
    </g>;
});
