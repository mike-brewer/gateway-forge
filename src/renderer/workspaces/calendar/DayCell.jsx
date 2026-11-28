import React, { useCallback, useMemo, useRef, useState } from "react";
import { useStateStore } from "../../stores/useStateStore";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { Moon } from "./utils/MoonPhases";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { motion } from 'motion/react';
import { mixHexColors } from '../../utils/colors';




const EMPTY_ARRAY = Object.freeze([]);
const EMPTY_OBJECT = Object.freeze({});

/**
 * ✅ Memoize DayCell so it only re-renders when:
 * - its zustand boolean selector changes (active toggles)
 * - OR its props actually change identity (should be rare)
 */
export const DayCell = React.memo(function DayCell({ cell, getCellStyle, layoutIndex, colors, getEntityColor, events = EMPTY_ARRAY, seasons = EMPTY_ARRAY, onCellContextMenu, onEventDrop, onChipDragStart, onChipEndDragStart, onChipContextMenu, compact, dense, heatmapIntensity, heatmapColor }) {
    const [dragOver, setDragOver] = useState(false);

    // Track event IDs present at initial render — newly added chips animate in instantly.
    const initialChipIdsRef = useRef(null);
    if (initialChipIdsRef.current === null && events.length > 0) {
        initialChipIdsRef.current = new Set(events.map((ev) => ev.id));
    }

    // ✅ subscribe to a boolean so only the affected cells update
    const isActive = useStateStore((s) => {
        const d = s.state?.layouts?.[layoutIndex]?.date;
        if (!d || !cell?.inMonth) return false;
        if (cell.intercalaryId) {
            return d.intercalaryId === cell.intercalaryId && d.day === cell.dayOfMonth;
        }
        return !d.intercalaryId && d.day === cell.dayOfMonth && d.month === cell.monthIndex;
    });
    
    const onSelectDay = useCallback(() => {
        if (!cell?.inMonth) return;

        const { updateLayout, state } = useStateStore.getState();
        const current = state?.layouts?.[layoutIndex]?.date || EMPTY_OBJECT;

        if (cell.intercalaryId) {
            if (current.intercalaryId === cell.intercalaryId && current.day === cell.dayOfMonth) return;
            updateLayout(layoutIndex, {
                date: { year: current.year ?? 0, day: cell.dayOfMonth, intercalaryId: cell.intercalaryId },
            });
        } else {
            if (!current.intercalaryId && current.day === cell.dayOfMonth && current.month === cell.monthIndex) return;
            updateLayout(layoutIndex, {
                date: { year: current.year ?? 0, day: cell.dayOfMonth, month: cell.monthIndex },
            });
        }
    }, [cell?.inMonth, cell?.dayOfMonth, cell?.monthIndex, cell?.intercalaryId, layoutIndex]);

    // ── drag-and-drop: this cell is a drop target for events ──
    const handleDragOver = useCallback((e) => {
        if (!cell?.inMonth) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOver(true);
    }, [cell?.inMonth]);

    const handleDragLeave = useCallback(() => {
        setDragOver(false);
    }, []);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDragOver(false);
        if (!cell?.inMonth || !onEventDrop) return;
        // ── Document end-date drag ──
        const docEndId = e.dataTransfer.getData('text/calendar-doc-end-id');
        if (docEndId) {
            onEventDrop(docEndId, cell, 'end', 'document');
            return;
        }
        // ── Document start-date drag ──
        const docId = e.dataTransfer.getData('text/calendar-doc-id');
        if (docId) {
            onEventDrop(docId, cell, 'start', 'document');
            return;
        }
        const endEventId = e.dataTransfer.getData('text/calendar-event-end-id');
        if (endEventId) {
            const occStr = e.dataTransfer.getData('text/calendar-event-end-occ');
            const occurrenceAbs = occStr !== '' ? Number(occStr) : null;
            onEventDrop(endEventId, cell, 'end', null, occurrenceAbs);
            return;
        }
        const eventId = e.dataTransfer.getData('text/calendar-event-id');
        if (eventId) {
            onEventDrop(eventId, cell, 'start');
            return;
        }
        // Handle entity drop from sidebar (any entity type)
        const raw = e.dataTransfer.getData('text/plain') || '';
        if (raw.startsWith('entity:')) {
            const entityId = raw.slice('entity:'.length);
            if (entityId) onEventDrop(entityId, cell, 'start');
        }
    }, [cell, onEventDrop]);

    const seasonColors = useMemo(() => {
        if (!seasons.length) return EMPTY_ARRAY;
        return seasons.map(s => ({
            color: s.color ? colors?.[s.color] : colors?.bg3,
            name: s.name
        })).filter(s => s.color);
    }, [seasons, colors]);

    const cellTitle = useMemo(() => {
        const parts = [];
        if (events.length > 0) {
            const sorted = events.slice().sort((a, b) => (a.data?.start?.abs ?? 0) - (b.data?.start?.abs ?? 0));
            parts.push(`Events\n${sorted.map((ev) => `  · ${ev.name || 'Unnamed Event'}`).join('\n')}`);
        }
        if (cell.cycles?.length > 0) {
            parts.push(`Cycles\n${cell.cycles.map((c) => `  · ${c.name || 'Cycle'}`).join('\n')}`);
        }
        if (cell.moons?.length > 0) {
            // phase01: 0 = Full Moon, 0.5 = New Moon, 1 = Full Moon
            // 0→0.5 = waning, 0.5→1 = waxing
            // "reverse" only affects visual rendering direction, not phase names
            const phaseLabel = (p) => {
                if (p <= 0.02 || p >= 0.98) return 'Full Moon';
                if (p < 0.23) return 'Waning Gibbous';
                if (p < 0.27) return 'Last Quarter';
                if (p < 0.48) return 'Waning Crescent';
                if (p < 0.52) return 'New Moon';
                if (p < 0.73) return 'Waxing Crescent';
                if (p < 0.77) return 'First Quarter';
                return 'Waxing Gibbous';
            };
            parts.push(`Moons\n${cell.moons.map((m) => `  · ${m.name || 'Moon'} — ${phaseLabel(m.phase01)}`).join('\n')}`);
        }
        return parts.length > 0 ? parts.join('\n\n') : undefined;
    }, [events, cell.cycles, cell.moons]);

    // ── Dense rendering ──
    if (dense) {
        const entry = (cell.inMonth && cell.absDay != null && heatmapIntensity) ? (heatmapIntensity.get(cell.absDay) ?? null) : null;
        const intensity = entry?.intensity ?? 0;
        const cellColor = entry?.color || heatmapColor;
        const bgColor = (intensity > 0 && cellColor && colors?.bg1)
            ? mixHexColors(colors.bg1, cellColor, Math.round(intensity * 50))
            : undefined;

        return <td onClick={onSelectDay} onContextMenu={(e) => onCellContextMenu?.(e, cell)}
            title={cellTitle}>
            <div style={{
                ...getCellStyle(cell.inMonth, isActive),
                ...(bgColor ? { background: bgColor } : undefined),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
            }}>
                <span style={{
                    fontSize: '0.6em',
                    lineHeight: 1,
                    fontWeight: isActive ? 700 : 400,
                    color: isActive ? colors?.text : colors?.text_dark,
                }}>
                    {cell?.inMonth ? cell.dayOfMonth : ''}
                </span>
            </div>
        </td>
    }

    // ── Compact rendering ──
    if (compact) {
        // Collect up to 3 unique event colors for dot indicators
        const dotColors = [];
        if (events.length > 0) {
            const seen = new Set();
            for (const ev of events) {
                const c = getEntityColor(ev);
                if (c && !seen.has(c)) { seen.add(c); dotColors.push(c); }
                if (dotColors.length >= 3) break;
            }
        }

        return <td onClick={onSelectDay} onContextMenu={(e) => onCellContextMenu?.(e, cell)}
            onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
            title={cellTitle}>
            <Column style={{
                ...getCellStyle(cell.inMonth, isActive),
                ...(dragOver ? {outline: `2px solid ${colors?.blue}`, outlineOffset: -2} : undefined)
            }}>
                {seasonColors.length > 0 && cell.inMonth && (
                    <Row style={{flexShrink: 0, margin: 2, gap: 5}}>
                        {seasonColors.map((s, i) => (
                            <div key={i} title={s.name} style={{
                                height: 2, width: 10,background: s.color,
                                opacity: 0.75, transition: 'background 0.2s'
                            }} />
                        ))}
                    </Row>
                )}
                {/* Top row: day number + moons */}
                <Row style={{justifyContent: 'space-between', alignItems: 'flex-start', padding: 2}}>
                    <div style={{
                        fontSize: '0.75em',
                        fontWeight: isActive ? 700 : 400,
                        color: isActive ? colors?.text : colors?.text_dark,
                        lineHeight: 1,
                    }}>
                        {cell?.inMonth ? cell.dayOfMonth : ''}
                    </div>
                    {cell.moons?.length > 0 && (
                        <Row style={{gap: 1, alignItems: 'center'}}>
                            {cell.moons.map((m) => (
                                <Moon
                                    key={m.cycleId}
                                    phase={m.phase01}
                                    size={7}
                                    light={colors?.yellow}
                                    dark={colors?.black}
                                    outline={colors?.bg3}
                                    reverse={m.reverse}
                                    padding={0}
                                />
                            ))}
                        </Row>
                    )}
                </Row>
                {/* Bottom row: event dots + cycle circles */}
                {(dotColors.length > 0 || cell.cycles?.length > 0) && (
                    <Row style={{justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 'auto', padding: 2}}>
                        <Row style={{gap: 2, alignItems: 'center', flexWrap: 'wrap'}}>
                            {dotColors.map((c, i) => (
                                <div key={i} style={{
                                    width: 7, height: 7, borderRadius: '50%',
                                    background: c, flexShrink: 0
                                }} />
                            ))}
                            {events.length > dotColors.length && (
                                <div style={{
                                    width: 7, height: 7, borderRadius: '50%',
                                    background: colors?.text_dark, opacity: 0.4, flexShrink: 0
                                }} />
                            )}
                        </Row>
                        {cell.cycles?.length > 0 && (
                            <Row style={{gap: 2, alignItems: 'center'}}>
                                {cell.cycles.map((c) => (
                                    <CompactCycle key={c.cycleId} cycle={c} getEntityColor={getEntityColor} />
                                ))}
                            </Row>
                        )}
                    </Row>
                )}
            </Column>
        </td>
    }

    // ── Normal rendering ──
    return <td onClick={onSelectDay} onContextMenu={(e) => onCellContextMenu?.(e, cell)}
        onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}
        title={cellTitle}>
        <Column style={{...getCellStyle(cell.inMonth, isActive), ...(dragOver ? {outline: `2px solid ${colors?.blue}`, outlineOffset: -2} : undefined)}}>
            {seasonColors.length > 0 && cell.inMonth && (
                <Row style={{flexShrink: 0, margin: 2, gap: 5}}>
                    {seasonColors.map((s, i) => (
                        <div key={i} title={s.name} style={{
                            height: 3, width: 10, background: s.color,
                            opacity: 0.75, transition: 'background 0.2s'
                        }} />
                    ))}
                </Row>
            )}
            <Row style={{margin: '2px 5px', gap: 3}}>
                <div style={{marginRight: 20}}>{cell?.inMonth ? cell.dayOfMonth : ""}</div>
                <GSpacer />
                <Row style={{alignItems: 'center', gap: 3, justifyContent: 'end'}}>
                    {cell.cycles?.map((c) => <Cycle 
                        key={c.cycleId}
                        cycle={c}
                        getEntityColor={getEntityColor}
                    />)}
                
                    {cell.moons?.map((m) => (
                        <Moon
                            key={m.cycleId}
                            phase={m.phase01}
                            size={13}
                            light={colors?.yellow}
                            dark={colors?.black}
                            outline={colors?.bg3}
                            reverse={m.reverse}
                            padding={3}
                        />
                    ))}
                </Row>
            </Row>
            {events.length > 0 && (
                <Column style={{ padding: '0 3px 3px', gap: 1, marginTop: 'auto' }}>
                    {events.slice(0, 3).map((ev, i) => (
                        <motion.div key={ev.id}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.1, delay: initialChipIdsRef.current?.has(ev.id) ? i * 0.05 : 0 }}
                        >
                            <EventChip event={ev} getEntityColor={getEntityColor} colors={colors} isActive={isActive}
                                cellAbsDay={cell.absDay}
                                onChipDragStart={onChipDragStart} onChipEndDragStart={onChipEndDragStart} onChipContextMenu={onChipContextMenu} />
                        </motion.div>
                    ))}
                    {events.length > 3 && (
                        <div style={{ fontSize: '0.7em', color: colors?.text_dark, paddingLeft: 2, marginTop: 2 }}>
                            +{events.length - 3} more
                        </div>
                    )}
                </Column>
            )}
        </Column>
    </td>
});



const EventChip = React.memo(function EventChip({ event, getEntityColor, colors, isActive, cellAbsDay, onChipDragStart, onChipEndDragStart, onChipContextMenu }) {
    const color = getEntityColor(event);
    const [hover, setHover] = useState(false);
    const isDoc = event._sourceType === 'document';

    const handleDragStart = useCallback((e) => onChipDragStart(event, e), [event, onChipDragStart]);
    const handleEndDragStart = useCallback((e) => onChipEndDragStart(event, e, cellAbsDay), [event, onChipEndDragStart, cellAbsDay]);
    const handleContextMenu = useCallback((e) => onChipContextMenu(event, e, cellAbsDay), [event, onChipContextMenu, cellAbsDay]);

    return <Row draggable={true} onDragStart={handleDragStart} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        onContextMenu={handleContextMenu}
        style={{gap: 2, alignItems: 'center', padding: '1px 0px', borderRadius: 4, color: colors?.text,
            fontSize: '0.85em',
            background: `${getEntityColor(event)}${isDoc ? '11' : '22'}`,
            border: isDoc ? `1px dashed ${color}44` : 'none',
            cursor: 'grab', height: 20, overflow: 'hidden'}}>
        <Icon value={hover ? 'move' : (isDoc ? 'document' : event?.subtype)} value2={isDoc ? undefined : event?.type} size='1em' fillOnHover={true} hvColor={color} selected={true} style={{padding: '0px 2px 0px 4px'}} />
        <div style={{
            fontSize: '0.8em',
            borderRadius: 2,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            marginRight: 5,
            flexGrow: 1,
            fontStyle: isDoc ? 'italic' : undefined,
        }}>
            {event.name}
        </div>
        <div draggable={true} onDragStart={handleEndDragStart}
            style={{width: 5, height: '100%', background: color, cursor: 'ew-resize',
            }} />
    </Row>
});

const Cycle = ({ cycle, getEntityColor }) => {
    const entity = useEntitiesStore((s) => s.byId[cycle.entityId]);


    const icon = useMemo(() => {
        if (entity) {
            return entity?.subtype || entity?.type;
        }
        return 'cycle';
    }, [entity]);
    
    return <Icon 
        value={icon} 
        size='1em' 
        title={cycle.name} 
        fillOnHover={true} 
        selected={true} 
        hvColor={getEntityColor(entity)}
    />;
}

const CompactCycle = ({ cycle, getEntityColor }) => {
    const entity = useEntitiesStore((s) => s.byId[cycle.entityId]);
    const color = getEntityColor(entity);

    return <div title={cycle.name} style={{
        width: 7, height: 7,
        borderRadius: '50%',
        border: `1px solid ${color || 'currentColor'}`,
        flexShrink: 0,
        boxSizing: 'border-box',
    }} />;
}