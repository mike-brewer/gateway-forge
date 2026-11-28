import React, { useRef } from "react";
import { getEraAbsDay } from "../calendar/utils/structure";
import { motion } from 'motion/react';
// ── constants ─────────────────────────────────────────────────────────────────
export const ERA_BAND_H = 24;

// Era palette — cycles when there are more eras than colours
export const ERA_PALETTE = ['#4a7fc1', '#8b60c4', '#46a87a', '#c87844', '#c05078', '#5abbb5'];

// ── era position builder ─────────────────────────────────────────────────────
// Returns an array of { era, paletteIndex, left, width } in pixel space,
// filtered to only eras that overlap the current viewport.
// Supports optional month/day precision and isStartingEra/isEndingEra flags.
export function buildEraPositions(calendar, viewStartAbs, viewEndAbs, pxPerDay) {
    const eras = Array.isArray(calendar?.data?.eras) ? calendar.data.eras : [];
    if (!eras.length) return [];
    const result = [];
    eras.forEach((era, i) => {
        let eraAbsStart = getEraAbsDay(calendar, era, 'start');
        let eraAbsEnd   = getEraAbsDay(calendar, era, 'end');

        // Clamp infinities to viewport edges with buffer
        if (eraAbsStart === -Infinity) eraAbsStart = viewStartAbs - 1;
        if (eraAbsEnd === Infinity) eraAbsEnd = viewEndAbs + 1;

        // Open-ended eras (end === 0, no isEndingEra, no month precision) → extend to view edge
        const endYear = Number(era.end) || 0;
        const startYear = Number(era.start) || 0;
        const hasEnd = era.isStartingEra || (endYear !== 0 && endYear >= startYear) || era.endMonth != null;

        if (eraAbsEnd <= eraAbsStart && !hasEnd && !era.isEndingEra) {
            eraAbsEnd = viewEndAbs + 1;
        }

        if (eraAbsEnd < viewStartAbs || eraAbsStart > viewEndAbs) return;
        const left  = (eraAbsStart - viewStartAbs) * pxPerDay;
        const width = (eraAbsEnd   - eraAbsStart)  * pxPerDay;
        result.push({ era, left, width, eraAbsStart, hasEnd, paletteIndex: i });
    });
    return result;
}

// ── greedy interval scheduling for era rows ──────────────────────────────────
// Assign each era to the lowest row whose right edge (in pixels) no longer
// overlaps this era's left edge.
function assignEraRows(eraPositions) {
    const sorted = [...eraPositions].sort((a, b) => a.left - b.left);
    const rowRights = []; // rowRights[i] = rightmost pixel used in row i so far
    const GAP = 2;        // minimum pixel gap between two eras on the same row
    return sorted.map((ep) => {
        const row = rowRights.findIndex((r) => r + GAP <= ep.left);
        const assignedRow = row === -1 ? rowRights.length : row;
        rowRights[assignedRow] = ep.left + ep.width;
        return { ...ep, row: assignedRow };
    });
}

// ── EraAxis component ─────────────────────────────────────────────────────────
// Renders a labeled band above the time axis for each visible era,
// stacking overlapping eras into separate rows.
export const EraAxis = React.memo(function EraAxis({ eraPositions, containerW, colors, onEraContextMenu, onEraClick, timelineSelectedId }) {
    if (!eraPositions.length) return null;

    const OUTER_PAD = 4; // top & bottom padding of the container
    const ROW_GAP   = 4; // gap between stacked rows

    const assigned  = assignEraRows(eraPositions);
    const rowCount  = assigned.reduce((m, e) => Math.max(m, e.row + 1), 1);
    // totalH = top pad + each row's height + gaps between rows + bottom pad
    const totalH    = OUTER_PAD + rowCount * ERA_BAND_H + (rowCount - 1) * ROW_GAP + OUTER_PAD;

    // Track era IDs present on first render so newly-added eras animate in immediately.
    const initialEraIdsRef = useRef(null);
    if (initialEraIdsRef.current === null && assigned.length > 0) {
        initialEraIdsRef.current = new Set(assigned.map(({ era }) => era.id));
    }
    const animEraIndex = (eraId, index) =>
        initialEraIdsRef.current?.has(eraId) ? index : 0;

    return (
        <div style={{
            position: 'relative', flexShrink: 0,
            height: totalH,
            background: colors?.bg,
            borderBottom: `1px solid ${colors?.bg2}`,
            overflow: 'hidden',
            userSelect: 'none'
        }}>
            {assigned.map(({ era, left, width, hasEnd, paletteIndex, row }, index) => {
                const color        = ERA_PALETTE[paletteIndex % ERA_PALETTE.length];
                const clampedLeft  = Math.max(left, 0);
                const clampedRight = Math.min(left + width, containerW);
                const clampedW     = Math.max(0, clampedRight - clampedLeft);
                if (clampedW < 2) return null;
                const showLeftBorder  = left >= 0;
                const showRightBorder = hasEnd && (left + width) <= containerW;
                const top = OUTER_PAD + row * (ERA_BAND_H + ROW_GAP);
                return (
                    <motion.div key={era.id} title={era.name}
                        onClick={onEraClick ? () => onEraClick(era) : undefined}
                        onContextMenu={onEraContextMenu ? (e) => onEraContextMenu(e, era) : undefined}
                        style={{
                        position: 'absolute',
                        top, height: ERA_BAND_H,
                        left: clampedLeft, width: clampedW,
                        background: timelineSelectedId === era.id ? color + '50' : color + '28',
                        borderLeft:  showLeftBorder  ? `2px solid ${color}` : 'none',
                        borderRight: showRightBorder ? `2px solid ${color}88` : 'none',
                        borderTop:    timelineSelectedId === era.id ? `2px solid ${color}` : 'none',
                        borderBottom: timelineSelectedId === era.id ? `2px solid ${color}` : 'none',
                        borderRadius: 0,
                        display: 'flex', alignItems: 'center',
                        paddingLeft: 0,
                        overflow: 'hidden',
                        cursor: 'pointer',
                        boxSizing: 'border-box',
                    }} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0  }} transition={{ duration: 0.3, delay: animEraIndex(era.id, index) * 0.05, }}>
                        <span style={{
                            fontSize: '0.72em', fontWeight: 700,
                            color: color, whiteSpace: 'nowrap',
                            overflow: 'hidden', textOverflow: 'ellipsis',
                            lineHeight: 1, paddingLeft: 5
                        }}>
                            {era.name}
                        </span>
                    </motion.div>
                );
            })}
        </div>
    );
});
