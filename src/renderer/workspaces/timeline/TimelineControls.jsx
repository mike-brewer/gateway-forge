import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Row } from "../../common/dom"
import { DateInput } from "../../common/input";
import { useStateStore } from "../../stores/useStateStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import {
    toAbsoluteDate,
    toDateObject,
    clampViewport,
    clampAbs,
} from "../calendar/utils/structure";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { useCalendarDocuments, isDocumentItem } from "../calendar/utils/useCalendarDocuments";


const EMPTY_ARRAY   = Object.freeze([]);
const MIN_SPAN_DAYS = 7;

// ── zoom slider helpers ───────────────────────────────────────────────────────
// Span is stored in fractional days throughout.
// The slider maps 0 (fully zoomed in) → 1 (fully zoomed out) on a log scale.
const MAX_SPAN = 365 * 5000; // ~5000 years

function getMinSpan(calendar) {
    // Smallest meaningful span: 1 hour expressed in fractional days
    const h = calendar?.data?.hoursInDay   || 24;
    return 1 / h; // one hour in fractional days
}

function sliderToSpan(v, calendar) {
    const minSpan = getMinSpan(calendar);
    const logMin  = Math.log(minSpan);
    const logMax  = Math.log(MAX_SPAN);
    return Math.exp(logMin + v * (logMax - logMin));
}

function spanToSlider(span, calendar) {
    const minSpan  = getMinSpan(calendar);
    const logMin   = Math.log(minSpan);
    const logMax   = Math.log(MAX_SPAN);
    const clamped  = Math.max(minSpan, Math.min(MAX_SPAN, span));
    return (Math.log(clamped) - logMin) / (logMax - logMin);
}

// ── main controls ─────────────────────────────────────────────────────────────
export const TimelineControls = ({ calendar, layoutIndex, colors, showDocuments }) => {
    const updateLayout = useStateStore((s) => s.updateLayout);
    const storedStart  = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.viewStartAbs ?? null);
    const storedEnd    = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.viewEndAbs   ?? null);

    // convert abs → date object for DateInput (toDateObject now returns 0-based month)
    const viewStartDate = useMemo(() => {
        if (!calendar || storedStart == null) return null;
        return toDateObject(calendar, storedStart);
    }, [calendar, storedStart]);

    const viewEndDate = useMemo(() => {
        if (!calendar || storedEnd == null) return null;
        return toDateObject(calendar, storedEnd);
    }, [calendar, storedEnd]);

    const onUpdateStart = useCallback((date) => {
        if (!calendar) return;
        const raw = toAbsoluteDate(calendar, {
            ...date,
            ...(date.intercalaryId ? {} : { month: date.month ?? 0 })
        });
        const clamped = clampAbs(calendar, raw);
        updateLayout(layoutIndex, { viewStartAbs: clamped });
    }, [calendar, layoutIndex, updateLayout]);

    const onUpdateEnd = useCallback((date) => {
        if (!calendar) return;
        const raw = toAbsoluteDate(calendar, {
            ...date,
            ...(date.intercalaryId ? {} : { month: date.month ?? 0 })
        });
        const clamped = clampAbs(calendar, raw);
        updateLayout(layoutIndex, { viewEndAbs: clamped });
    }, [calendar, layoutIndex, updateLayout]);

    // ── zoom slider ───────────────────────────────────────────────────────────
    const currentSpan = (storedEnd ?? 365) - (storedStart ?? 0);
    const sliderValue = spanToSlider(currentSpan, calendar);

    // Local state so the thumb moves instantly; debounce the expensive store write
    const [localSlider, setLocalSlider] = useState(null);
    const zoomTimerRef = useRef(null);
    // Always-fresh viewport ref so the debounced callback never closes over stale values
    const storedVPRef  = useRef({ start: storedStart, end: storedEnd });
    useEffect(() => { storedVPRef.current = { start: storedStart, end: storedEnd }; }, [storedStart, storedEnd]);
    // Clear local override once the store has caught up
    useEffect(() => { setLocalSlider(null); }, [sliderValue]);
    // Cleanup timer on unmount
    useEffect(() => () => { if (zoomTimerRef.current) clearTimeout(zoomTimerRef.current); }, []);

    const onZoomSlider = useCallback((e) => {
        if (!calendar) return;
        const v = parseFloat(e.target.value);
        // Immediately move the thumb
        setLocalSlider(v);
        // Debounce the store write so rapid drags don't queue up heavy re-renders
        if (zoomTimerRef.current) clearTimeout(zoomTimerRef.current);
        zoomTimerRef.current = setTimeout(() => {
            const { start, end } = storedVPRef.current;
            if (start == null || end == null) return;
            const newSpan = sliderToSpan(v, calendar);
            const center  = (start + end) / 2;
            const clamped = clampViewport(calendar, center - newSpan / 2, center + newSpan / 2);
            updateLayout(layoutIndex, { viewStartAbs: clamped.start, viewEndAbs: clamped.end });
        }, 120);
    }, [calendar, layoutIndex, updateLayout]);

    // Drive the displayed slider position from local state while dragging, store otherwise
    const displaySlider = localSlider ?? sliderValue;

    return <Column style={{background: colors?.bg2}} >
        <Row style={{ overflow: 'auto hidden', gap: 8, alignItems: 'center', borderBottom: `1px solid ${colors?.bg3}` }}>
            <Column style={{background: colors?.bg3, padding: 5, width: 300, minWidth: 300}}>
                <DateInput
                    calendar={calendar}
                    value={viewStartDate ?? undefined}
                    onUpdate={onUpdateStart}
                    colors={colors}
                    borderColor={colors?.bg3}
                />
            </Column>

            {/* zoom slider */}
            <input
                type="range"
                className="gf-range"
                min={0} max={1} step={0.001}
                value={1 - displaySlider}
                onChange={(e) => {
                    const synth = { target: { value: String(1 - parseFloat(e.target.value)) } };
                    onZoomSlider(synth);
                }}
                style={{
                    width: 150,
                    minWidth: 150, 
                    flexShrink: 0,
                    margin: 'auto',
                    cursor: 'pointer',
                    '--track': colors?.bg3 ?? '#333',
                    '--fill':  colors?.blue ?? '#367ace',
                    '--thumb': colors?.text ?? '#eee',
                    '--height': '6px',
                    '--val': `${(1 - displaySlider) * 100}%`,
                }}
            />


            <Column style={{background: colors?.bg3, padding: 5, width: 300, minWidth: 300}}>
            
            
                <DateInput
                    calendar={calendar}
                    value={viewEndDate ?? undefined}
                    onUpdate={onUpdateEnd}
                    colors={colors}
                    borderColor={colors?.bg3}
                />
            </Column>
        </Row>

        <Minimap
            calendar={calendar}
            layoutIndex={layoutIndex}
            colors={colors}
            storedStart={storedStart}
            storedEnd={storedEnd}
            updateLayout={updateLayout}
            showDocuments={showDocuments}
        />
    </Column>
    
};

// ── minimap ───────────────────────────────────────────────────────────────────
const Minimap = ({ calendar, layoutIndex, colors, storedStart, storedEnd, updateLayout, showDocuments }) => {
    const containerRef = useRef(null);
    const [containerW, setContainerW] = useState(0);
    const [localVP, setLocalVP] = useState(null); // { start, end } — live during drag only

    const getEntityColor = useGetEntityColor(colors);
    const allIds = useEntitiesStore((s) => s.allIds);
    const byId   = useEntitiesStore((s) => s.byId);
    const calendarDocuments = useCalendarDocuments(showDocuments);

    const allCalendarEntities = useMemo(() => {
        const result = [];
        for (const id of (allIds || EMPTY_ARRAY)) {
            const entity = byId?.[id];
            if (entity?.data?.calendarIds?.length > 0) {
                result.push(entity);
            }
        }
        return result.length > 0 ? result : EMPTY_ARRAY;
    }, [allIds, byId]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setContainerW(entry.contentRect.width));
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // ── geometry from STORED values (stays stable during drag) ───────────────
    // Event bars are drawn relative to mmStart/pxPerDay, so they don't move
    // while the user is dragging the resize handles.
    const vpStart    = storedStart ?? 0;
    const vpEnd      = storedEnd   ?? 365;
    const actualSpan = Math.max(vpEnd - vpStart, 1e-6);
    // Always show the viewport window at ~35% of the minimap width, regardless of zoom level.
    const TARGET_RATIO = 0.35;
    const mmTotal  = actualSpan / TARGET_RATIO;
    const mmStart  = (vpStart + vpEnd) / 2 - mmTotal / 2;
    const pxPerDay = containerW > 0 ? containerW / mmTotal : 0;

    // ── effective viewport: local during drag, stored otherwise ──────────────
    const effStart = localVP?.start ?? vpStart;
    const effEnd   = localVP?.end   ?? vpEnd;

    // Window position + size in pixels — driven by effStart/effEnd so it moves
    // visually during drag while event bars stay still.
    const winLeft  = pxPerDay > 0
        ? (effStart - mmStart) * pxPerDay
        : containerW * (0.5 - TARGET_RATIO / 2);

    const winWidth = pxPerDay > 0
        ? Math.max(4, (effEnd - effStart) * pxPerDay)
        : containerW * TARGET_RATIO;

    // events
    const miniEvents = useMemo(() => {
        if (!calendar?.id) return [];
        const entities = (allCalendarEntities || []).filter(
            (ev) => !ev.deleted_at
                && ev.data?.calendarIds?.includes(calendar.id)
                && ev.data?.start?.abs != null,
        );
        // Merge documents (already filtered to those with start.abs)
        return [...entities, ...calendarDocuments];
    }, [allCalendarEntities, calendar?.id, calendarDocuments]);

    // Compute display row for each event (mirrors main view greedy assignment)
    const { eventRowMap, maxRow } = useMemo(() => {
        const sorted = [...miniEvents].sort((a, b) =>
            (a.data.start.abs ?? 0) - (b.data.start.abs ?? 0));
        const rowEnds = [];
        const map = new Map();
        for (const ev of sorted) {
            const stored = ev.data?.timelineRows?.[calendar?.id];
            if (stored != null) { map.set(ev.id, stored); continue; }
            const s = ev.data.start.abs;
            const e = ev.data?.end?.abs ?? s;
            let placed = false;
            for (let r = 0; r < rowEnds.length; r++) {
                if (rowEnds[r] < s) { rowEnds[r] = e; map.set(ev.id, r); placed = true; break; }
            }
            if (!placed) { map.set(ev.id, rowEnds.length); rowEnds.push(e); }
        }
        const maxR = map.size ? Math.max(...map.values()) : 0;
        return { eventRowMap: map, maxRow: maxR };
    }, [miniEvents, calendar?.id]);

    // ── drag ──────────────────────────────────────────────────────────────────
    const dragRef    = useRef(null);
    const localVPRef = useRef(null); // mirrors localVP for use inside stopDrag

    // Keep a stable snapshot so startDrag never has stale values
    const stableRef = useRef({ pxPerDay, vpStart, vpEnd });
    useEffect(() => { stableRef.current = { pxPerDay, vpStart, vpEnd }; });

    const startDrag = useCallback((type) => (e) => {
        e.stopPropagation();
        e.preventDefault();
        const { pxPerDay: ppd, vpStart: s, vpEnd: end } = stableRef.current;
        dragRef.current = { type, startX: e.clientX, origStart: s, origEnd: end, ppd };
    }, []);

    const handleMouseMove = useCallback((e) => {
        if (!dragRef.current) return;
        const { type, startX, origStart, origEnd, ppd } = dragRef.current;
        if (!ppd) return;
        const delta = (e.clientX - startX) / ppd;

        let newStart = origStart;
        let newEnd   = origEnd;

        const minSpan = Math.max((origEnd - origStart) * 0.1, 1 / 24); // at least 10% of span or 1 hour
        if (type === 'move') {
            newStart = origStart + delta;
            newEnd   = origEnd   + delta;
        } else if (type === 'left') {
            newStart = Math.min(origStart + delta, origEnd - minSpan);
        } else if (type === 'right') {
            newEnd = Math.max(origEnd + delta, origStart + minSpan);
        }

        const clamped = calendar ? clampViewport(calendar, newStart, newEnd) : { start: newStart, end: newEnd };
        const next = { start: clamped.start, end: clamped.end };
        localVPRef.current = next;
        setLocalVP(next);
    }, []);

    const stopDrag = useCallback(() => {
        if (!dragRef.current) return;
        dragRef.current = null;
        const lv = localVPRef.current;
        localVPRef.current = null;
        setLocalVP(null);
        if (lv) {
            updateLayout(layoutIndex, {
                viewStartAbs: lv.start,
                viewEndAbs:   lv.end,
            });
        }
    }, [layoutIndex, updateLayout]);

    return (
        <Column
            ref={containerRef}
            style={{
                background: colors?.bg1,
                height: 60,
                flexShrink: 0,
                userSelect: 'none',
            }}
            onMouseMove={handleMouseMove}
            onMouseUp={stopDrag}
            onMouseLeave={stopDrag}
        >
            {/* event bars + viewport window */}
            <div style={{ flexGrow: 1, position: 'relative', overflow: 'hidden' }}>

                {/* dim overlay — outside-viewport context areas, tracks window edges */}
                <div style={{
                    position: 'absolute', top: 0, bottom: 0, left: 0, width: winLeft,
                    background: `${colors?.bg}80`, pointerEvents: 'none', zIndex: 1,
                }} />
                <div style={{
                    position: 'absolute', top: 0, bottom: 0,
                    left: winLeft + winWidth, right: 0,
                    background: `${colors?.bg}80`, pointerEvents: 'none', zIndex: 1,
                }} />

                {/* event bars — drawn from stable mmStart/pxPerDay, never shift mid-drag */}
                {pxPerDay > 0 && (() => {
                    const MINIMAP_H  = 56; // usable content height (px)
                    const IDEAL_BAR_H = 3; // preferred bar height when there's plenty of room
                    const rowCount   = maxRow + 1;
                    // Give each row as many pixels as possible, down to 1px minimum.
                    // Only start shrinking once natural row height drops below ideal bar + 1px gap.
                    const rowH  = Math.max(1, Math.floor(MINIMAP_H / rowCount));
                    const BAR_H = Math.max(1, Math.min(IDEAL_BAR_H, rowH - 1));
                    return miniEvents.map((ev) => {
                        const s       = ev.data.start.abs;
                        const end     = ev.data?.end?.abs ?? s;
                        const rawLeft = (s - mmStart) * pxPerDay;
                        const rawW    = (end - s + 1) * pxPerDay;
                        // Clamp to visible area before culling so events that span
                        // the entire minimap (rawLeft very negative, rawRight very large)
                        // aren't incorrectly discarded.
                        const clampedLeft  = Math.max(rawLeft, -1);
                        const clampedRight = Math.min(rawLeft + rawW, containerW + 1);
                        const left = clampedLeft;
                        const w    = Math.max(2, clampedRight - clampedLeft);
                        if (clampedRight < 0 || clampedLeft > containerW) return null;
                        const evRow = eventRowMap.get(ev.id) ?? 0;
                        const top   = 2 + evRow * rowH;
                        const isDoc = isDocumentItem(ev);
                        return (
                            <div key={ev.id} style={{
                                position: 'absolute',
                                left, top, width: w, height: BAR_H,
                                borderRadius: 2,
                                background: isDoc
                                    ? `repeating-linear-gradient(90deg, ${getEntityColor(ev)} 0px 3px, transparent 3px 5px)`
                                    : getEntityColor(ev),
                                opacity: isDoc ? 0.5 : 0.65,
                                pointerEvents: 'none',
                            }} />
                        );
                    });
                })()}

                {/* viewport window — moves/resizes locally during drag, commits on release */}
                <div
                    onMouseDown={startDrag('move')}
                    style={{
                        position: 'absolute', top: 0, bottom: 0,
                        left: winLeft, width: winWidth,
                        borderLeft: `2px solid ${colors?.bg3}`,
                        borderRight: `2px solid ${colors?.bg3}`,
                        cursor: 'grab',
                        boxSizing: 'border-box',
                        zIndex: 2,
                    }}
                >
                    {/* left resize handle */}
                    <div
                        onMouseDown={startDrag('left')}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            position: 'absolute', top: '50%', left: 0,
                            transform: 'translate(-5px, -50%)',
                            width: 8, height: 20, borderRadius: 4,
                            background: colors?.bg3, cursor: 'ew-resize',
                            zIndex: 3,
                        }}
                    />
                    {/* right resize handle */}
                    <div
                        onMouseDown={startDrag('right')}
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            position: 'absolute', top: '50%', right: 0,
                            transform: 'translate(5px, -50%)',
                            width: 8, height: 20, borderRadius: 4,
                            background: colors?.bg3, cursor: 'ew-resize',
                            zIndex: 3,
                        }}
                    />
                </div>
            </div>
        </Column>
    );
};



