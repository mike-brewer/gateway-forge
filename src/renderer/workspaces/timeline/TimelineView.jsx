import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column } from "../../common/dom";
import { useStateStore } from "../../stores/useStateStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import {
    toAbsoluteDate,
    toDateObject,
    getDaysFromStartYear,
    monthDaysWithAdjustments,
    getEraDisplayYear,
    getEraAbsDay,
    formatYearDisplay,
    clampViewport,
    fromUniversalAbs,
    universalToLocalAbs,
    localToUniversalAbs,
} from "../calendar/utils/structure";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { EventBar } from "./EventBar";
import { EraAxis, ERA_PALETTE, buildEraPositions } from "./EraBar";
import { useMenuStore } from "../../stores/useMenuStore";
import { ID } from "../../utils/helpers";
import { useCalendarDocuments, isDocumentItem } from "../calendar/utils/useCalendarDocuments";
import { useDocumentsStore } from "../../stores/useDocumentsStore";

// ── constants ─────────────────────────────────────────────────────────────────
const EMPTY_ARRAY   = Object.freeze([]);
const ROW_HEIGHT    = 60; // fallback used outside the component
const AXIS_YEAR_H   = 22;
const AXIS_MONTH_H  = 20;
// MIN_SPAN is derived per-calendar inside the component (see minSpan below)

// ── view config ────────────────────────────────────────────────────────────────
export const VIEW_CONFIG = {
    normal:  { rowHeight: 60, showDates: true,  showName: true  },
    compact: { rowHeight: 36, showDates: false, showName: true  },
    dense:   { rowHeight: 18, showDates: false, showName: false },
};

// ── viewport helpers ──────────────────────────────────────────────────────────

function defaultViewport(calendar) {
    if (!calendar?.data) return { viewStartAbs: 0, viewEndAbs: 365 };
    const sy = calendar.data.startYear ?? 0;
    const s  = getDaysFromStartYear(calendar, sy);
    const e  = getDaysFromStartYear(calendar, sy + 3);
    return { viewStartAbs: s, viewEndAbs: Math.max(e, s + 60) };
}

// ── date + time formatting ───────────────────────────────────────────────────────

function formatEventDate(calendar, absDay, time) {
    if (absDay == null || !calendar) return null;
    const d = fromUniversalAbs(calendar, Math.floor(absDay));
    if (!d) return null;
    let segName;
    if (d.intercalaryId) {
        const ic = calendar.data?.intercalary?.find(ic => ic.id === d.intercalaryId);
        segName = ic ? `✦ ${ic.name}` : '✦???';
    } else {
        const months = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
        segName = months[d.month]?.name ?? `M${d.month + 1}`;
    }
    let str = `${d.day} ${segName.slice(0, 6)} ${formatYearDisplay(calendar, d.year)}`;
    if (time != null && (time.hour != null || time.minute != null)) {
        const h  = String(time.hour   ?? 0).padStart(2, '0');
        const m  = String(time.minute ?? 0).padStart(2, '0');
        str += ` ${h}:${m}`;
    }
    return str;
}

// ── greedy interval scheduling → assign rows ──────────────────────────────────

function assignRows(events, calendar) {
    const rowEnds = []; // rowEnds[i] = first absDay row i is free again
    return events.map((ev) => {
        const rawStart = ev.data?.start?.abs ?? 0;
        const rawEnd   = ev.data?.end?.abs   ?? rawStart;
        const startAbs = calendar ? universalToLocalAbs(calendar, rawStart) : rawStart;
        const endAbs   = calendar ? universalToLocalAbs(calendar, rawEnd)   : rawEnd;
        let row = rowEnds.findIndex((end) => end <= startAbs);
        if (row === -1) row = rowEnds.length;
        rowEnds[row] = endAbs + 1;
        return { event: ev, row, startAbs, endAbs };
    });
}

// ── year segment walker ───────────────────────────────────────────────────────
// Returns an ordered array of { absStart, days, label, isIntercalary } for a
// single year, walking months + intercalary in calendar order (same order as
// buildYearView/flushIntercalary so axis labels match the grid view exactly).
function buildYearSegments(calendar, year) {
    const months     = Array.isArray(calendar?.data?.months)      ? calendar.data.months      : [];
    const intercalary = Array.isArray(calendar?.data?.intercalary) ? calendar.data.intercalary : [];
    const result = [];
    let abs = getDaysFromStartYear(calendar, year);

    const flushIC = (afterMonthId) => {
        for (const ic of intercalary) {
            if ((ic.afterMonthId ?? null) !== afterMonthId) continue;
            const ctx = { calendar, year, month: ic, monthIndex: -1 };
            const d = monthDaysWithAdjustments(ic, ctx);
            if (d <= 0) continue;
            result.push({ absStart: abs, days: d, label: `✦${ic.name.slice(0,3)}`, isIntercalary: true });
            abs += d;
        }
    };

    flushIC('start');
    for (let mi = 0; mi < months.length; mi++) {
        const m = months[mi];
        const ctx = { calendar, year, month: m, monthIndex: mi };
        const d = monthDaysWithAdjustments(m, ctx);
        result.push({ absStart: abs, days: d, label: (m.name || '').slice(0, 3), isIntercalary: false });
        abs += d;
        flushIC(m.id);
    }
    flushIC(null);

    return result;
}

// ── axis label builder ─────────────────────────────────────────────────────────
// Returns { primary: [...], secondary: [...] }
// Each entry: { label, left, width, major }
// Levels chosen by how many pixels a "unit" gets:
//   pxPerDay < 0.01   → millennia / centuries
//   0.01–0.1          → centuries / decades
//   0.1–2             → decades / years
//   2–20              → years / months
//   20–200            → months / days
//   200–pxPerHour×4   → days / hours
//   beyond            → hours / minutes

function buildAxisLabels(calendar, startAbs, endAbs, pxPerDay, containerW) {
    if (containerW === 0 || pxPerDay === 0) return { primary: [], secondary: [] };

    const months     = Array.isArray(calendar?.data?.months) ? calendar.data.months : [];
    if (months.length === 0) return { primary: [], secondary: [] };
    const hoursInDay = calendar?.data?.hoursInDay    || 24;
    const minsInHour = calendar?.data?.minutesInHour || 60;
    const pxPerHour  = pxPerDay / hoursInDay;
    const pxPerMin   = pxPerHour / minsInHour;
    const MIN_TICK_PX = 50; // minimum pixel gap between secondary tick marks

    // ── helper: push one divider+label into an array ──────────────────────────
    function push(arr, label, leftPx, widthPx) {
        if (leftPx + widthPx < 0 || leftPx > containerW) return;
        arr.push({ label, left: leftPx, width: widthPx });
    }

    // ── decade/century/millennium grouping ────────────────────────────────────
    // isSecondary = true  → only render when naturally readable (no forced step);
    //                        disappears cleanly when too zoomed out, like months/days do
    // isSecondary = false → always render using a "nice" step so there are always
    //                        some primary labels visible regardless of zoom level
    const NICE_MULT = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000];
    function yearGroupLabels(arr, groupSize, startYear, endYear, isSecondary = false) {
        const aligned    = Math.floor(startYear / groupSize) * groupSize;
        const samplePx   = (getDaysFromStartYear(calendar, aligned + groupSize) -
                            getDaysFromStartYear(calendar, aligned)) * pxPerDay;

        if (isSecondary) {
            // Only render if each slot is naturally at least MIN_TICK_PX wide — no skipping
            if (samplePx < MIN_TICK_PX) return;
            for (let g = aligned; g <= endYear + groupSize; g += groupSize) {
                const gStart = getDaysFromStartYear(calendar, g);
                const gEnd   = getDaysFromStartYear(calendar, g + groupSize);
                push(arr, formatYearDisplay(calendar, g), (gStart - startAbs) * pxPerDay, (gEnd - gStart) * pxPerDay);
            }
        } else {
            // Pick the smallest nice multiplier that keeps labels ≥ MIN_TICK_PX apart
            const minMult  = samplePx > 0 ? MIN_TICK_PX / samplePx : 1e9;
            const mult     = NICE_MULT.find(n => n >= minMult) ?? NICE_MULT[NICE_MULT.length - 1];
            const step     = mult * groupSize;
            const first    = Math.floor(startYear / step) * step; // align to step boundary
            for (let g = first; g <= endYear + step; g += step) {
                const gStart = getDaysFromStartYear(calendar, g);
                const gEnd   = getDaysFromStartYear(calendar, g + step);
                push(arr, formatYearDisplay(calendar, g), (gStart - startAbs) * pxPerDay, (gEnd - gStart) * pxPerDay);
            }
        }
    }

    const startYear = months.length ? toDateObject(calendar, startAbs).year : 0;
    const endYear   = months.length ? toDateObject(calendar, endAbs).year   : 0;

    const primary   = [];
    const secondary = [];

    // ── decide level based on pxPerDay ────────────────────────────────────────
    if (pxPerDay < 0.02) {
        // millennia primary, centuries secondary
        yearGroupLabels(primary,   1000, startYear, endYear, false);
        yearGroupLabels(secondary, 100,  startYear, endYear, true);

    } else if (pxPerDay < 0.2) {
        // centuries / decades
        yearGroupLabels(primary,   100, startYear, endYear, false);
        yearGroupLabels(secondary, 10,  startYear, endYear, true);

    } else if (pxPerDay < 2) {
        // decades / years
        yearGroupLabels(primary, 10, startYear, endYear);
        if (months.length) {
            for (let yr = startYear - 1; yr <= endYear + 1; yr++) {
                const yS = getDaysFromStartYear(calendar, yr);
                const yE = getDaysFromStartYear(calendar, yr + 1);
                push(secondary, formatYearDisplay(calendar, yr), (yS - startAbs) * pxPerDay, (yE - yS) * pxPerDay);
            }
        }

    } else if (pxPerDay < 20) {
        // years / months+intercalary
        for (let yr = startYear - 1; yr <= endYear + 1; yr++) {
            const yS = getDaysFromStartYear(calendar, yr);
            const yE = getDaysFromStartYear(calendar, yr + 1);
            push(primary, formatYearDisplay(calendar, yr), (yS - startAbs) * pxPerDay, (yE - yS) * pxPerDay);
        }
        if (months.length) {
            for (let yr = startYear - 1; yr <= endYear + 1; yr++) {
                for (const seg of buildYearSegments(calendar, yr)) {
                    push(secondary, seg.label,
                        (seg.absStart - startAbs) * pxPerDay, seg.days * pxPerDay);
                }
            }
        }

    } else if (pxPerDay < 200) {
        // months+intercalary / days
        for (let yr = startYear - 1; yr <= endYear + 1; yr++) {
            for (const seg of buildYearSegments(calendar, yr)) {
                push(primary, seg.label,
                    (seg.absStart - startAbs) * pxPerDay, seg.days * pxPerDay);
                const dayStep = Math.max(1, Math.ceil(MIN_TICK_PX / pxPerDay));
                for (let d = 0; d < seg.days; d += dayStep) {
                    const dLeft = (seg.absStart + d - startAbs) * pxPerDay;
                    push(secondary, String(d + 1), dLeft, pxPerDay * dayStep);
                }
            }
        }

    } else if (pxPerHour < 60) {
        // days primary / hours secondary
        const firstDay = Math.floor(startAbs);
        const lastDay  = Math.ceil(endAbs);
        for (let d = firstDay - 1; d <= lastDay + 1; d++) {
            const dObj = months.length ? toDateObject(calendar, d) : null;
            const dayLabel = dObj ? `${dObj.day}` : String(d);
            push(primary, dayLabel, (d - startAbs) * pxPerDay, pxPerDay);
            const hourStep = Math.max(1, Math.ceil(MIN_TICK_PX / pxPerHour));
            for (let h = 0; h < hoursInDay; h += hourStep) {
                const hLeft = (d + h / hoursInDay - startAbs) * pxPerDay;
                push(secondary, String(h), hLeft, pxPerHour * hourStep);
            }
        }

    } else {
        // hours primary / minutes secondary
        const firstDay = Math.floor(startAbs);
        const lastDay  = Math.ceil(endAbs);
        for (let d = firstDay - 1; d <= lastDay + 1; d++) {
            for (let h = 0; h < hoursInDay; h++) {
                const hLeft = (d + h / hoursInDay - startAbs) * pxPerDay;
                push(primary, `${h}h`, hLeft, pxPerHour);
                const minStep = Math.max(1, Math.ceil(MIN_TICK_PX / pxPerMin));
                for (let min = 0; min < minsInHour; min += minStep) {
                    const mLeft = hLeft + (min / minsInHour) * pxPerHour;
                    if (mLeft + pxPerMin * minStep < 0 || mLeft > containerW) continue;
                    secondary.push({ label: String(min), left: mLeft, width: pxPerMin * minStep });
                }
            }
        }
    }

    return { primary, secondary };
}





// ── sub-components ────────────────────────────────────────────────────────────

const TimeAxis = React.memo(function TimeAxis({ axisLabels, colors }) {
    const { primary, secondary } = axisLabels;
    const hasSecondary = secondary.length > 0;
    const axisH = hasSecondary ? AXIS_YEAR_H + AXIS_MONTH_H : AXIS_YEAR_H;

    return (
        <div style={{
            position: 'relative', flexShrink: 0,
            height: axisH,
            background: colors?.bg2,
            borderBottom: `2px solid ${colors?.bg}`,
            overflow: 'hidden', 
            cursor: 'ew-resize',
            userSelect: 'none',
        }}>
            {/* primary tier */}
            {primary.map((item, i) => (
                <React.Fragment key={`p-${i}`}>
                    <div style={{
                        position: 'absolute', top: 0, left: item.left - 0.5,
                        width: 1, height: axisH,
                        background: colors?.bg3, pointerEvents: 'none',
                    }} />
                    {item.width > 10 && (
                        <div style={{
                            position: 'absolute', top: 0,
                            left: Math.max(item.left, 0) + 5,
                            height: AXIS_YEAR_H,
                            display: 'flex', alignItems: 'center',
                            fontSize: '0.78em', fontWeight: 700, color: colors?.text,
                            pointerEvents: 'none', whiteSpace: 'nowrap',
                        }}>
                            {item.label}
                        </div>
                    )}
                </React.Fragment>
            ))}

            {/* secondary tier */}
            {hasSecondary && secondary.map((item, i) => (
                <React.Fragment key={`s-${i}`}>
                    <div style={{
                        position: 'absolute', top: AXIS_YEAR_H, left: item.left - 0.5,
                        width: 1, height: AXIS_MONTH_H,
                        background: colors?.bg2, pointerEvents: 'none',
                    }} />
                    {item.label && item.width > 8 && (
                        <div style={{
                            position: 'absolute', top: AXIS_YEAR_H,
                            left: Math.max(item.left, 0) + 3,
                            height: AXIS_MONTH_H,
                            display: 'flex', alignItems: 'center',
                            fontSize: '0.68em', color: colors?.text_dark,
                            pointerEvents: 'none', whiteSpace: 'nowrap', overflow: 'hidden',
                        }}>
                            {item.label}
                        </div>
                    )}
                </React.Fragment>
            ))}
        </div>
    );
});
















// ── main view ─────────────────────────────────────────────────────────────────
export const TimelineView = ({ calendar, layoutIndex, showEras, showDocuments, colors, resizeDeps, eventView = 'normal', timelineSelectedId, timelineSelectedType, timelineActiveGroups = [] }) => {
    const { rowHeight, showDates, showName } = VIEW_CONFIG[eventView] ?? VIEW_CONFIG.normal;
    const containerRef = useRef(null);
    const [containerW, setContainerW] = useState(0);
    // tick counter — incremented to force a re-render after ref mutation
    const [, forceRender] = useState(0);

    const updateLayout = useStateStore((s) => s.updateLayout);
    const storedStart  = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.viewStartAbs ?? null);
    const storedEnd    = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.viewEndAbs   ?? null);

    // ── initialise viewport if not yet stored ─────────────────────────────────
    useEffect(() => {
        if (storedStart == null && calendar) {
            updateLayout(layoutIndex, defaultViewport(calendar));
        }
    }, [calendar, storedStart, layoutIndex, updateLayout]);

    const defaults  = useMemo(() => calendar ? defaultViewport(calendar) : { viewStartAbs: 0, viewEndAbs: 365 }, [calendar]);

    // ── single source of truth: a mutable ref for the live viewport ──────────
    // This avoids any async lag — updates are synchronous and drive renders via
    // forceRender().  On mount / when stored values arrive we sync the ref.
    const vpRef = useRef({ start: storedStart ?? defaults.viewStartAbs, end: storedEnd ?? defaults.viewEndAbs });

    // Keep ref in sync whenever the persisted values change (e.g. from minimap/controls)
    useEffect(() => {
        const s = storedStart ?? defaults.viewStartAbs;
        const e = storedEnd   ?? defaults.viewEndAbs;
        // only update if we're not mid-drag to avoid fighting the user
        if (!dragRef.current) {
            vpRef.current = { start: s, end: e };
            forceRender((n) => n + 1);
        }
    }, [storedStart, storedEnd, defaults.viewStartAbs, defaults.viewEndAbs]);

    const viewStartAbs = vpRef.current.start;
    const viewEndAbs   = vpRef.current.end;
    // derive minimum span from calendar's intraday config (= 1 second in fractional days)
    const _h       = calendar?.data?.hoursInDay      || 24;
    const _m       = calendar?.data?.minutesInHour   || 60;
    const _s       = calendar?.data?.secondsInMinute || 60;
    const minSpan  = 1 / (_h * _m * _s);
    const spanDays = Math.max(viewEndAbs - viewStartAbs, minSpan);
    const pxPerDay = containerW > 0 ? containerW / spanDays : 1;

    // ── resize observer ───────────────────────────────────────────────────────
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const ro = new ResizeObserver(([entry]) => setContainerW(entry.contentRect.width));
        ro.observe(el);
        return () => ro.disconnect();
    }, [resizeDeps]);

    // ── entities with calendar data ─────────────────────────────────────────
    const allIds = useEntitiesStore((s) => s.allIds);
    const byId   = useEntitiesStore((s) => s.byId);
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
    const updateEntity = useEntitiesStore((s) => s.update);

    // ── documents with dates ────────────────────────────────────────────────
    const calendarDocuments = useCalendarDocuments(showDocuments);

    const events       = useMemo(() => {
        if (!calendar?.id) return [];
        let filtered = (allCalendarEntities || [])
            .filter((ev) => !ev.deleted_at && ev.data?.calendarIds?.includes(calendar.id));
        if (timelineActiveGroups?.length > 0) {
            filtered = filtered.filter((ev) =>
                ev.data?.eventGroups?.some((g) => timelineActiveGroups.includes(g))
            );
        }
        // Merge in document items (filtered by active groups when applicable)
        if (calendarDocuments.length > 0) {
            let docs = calendarDocuments;
            if (timelineActiveGroups?.length > 0) {
                docs = docs.filter(doc =>
                    doc.data?.eventGroups?.some(g => timelineActiveGroups.includes(g))
                );
            }
            if (docs.length > 0) filtered = [...filtered, ...docs];
        }
        return filtered.sort((a, b) => (a.data?.start?.abs ?? 0) - (b.data?.start?.abs ?? 0));
    }, [allCalendarEntities, calendarDocuments, calendar?.id, timelineActiveGroups]);

    const assigned  = useMemo(() => assignRows(events, calendar), [events, calendar]);
    const totalRows = Math.max(
        assigned.reduce((m, { event: ev, row }) =>
            Math.max(m, (ev.data?.timelineRows?.[calendar?.id] ?? row) + 1), 1),
        1
    );

    const getEntityColor = useGetEntityColor(colors);

    // Track event IDs present at initial mount so newly-added events animate in immediately.
    const initialEventIdsRef = useRef(null);
    if (initialEventIdsRef.current === null && assigned.length > 0) {
        initialEventIdsRef.current = new Set(assigned.map(({ event }) => event.id));
    }
    const animEventIndex = (eventId, index) =>
        initialEventIdsRef.current?.has(eventId) ? index : 0;

    // ── drag (pan + event move) ───────────────────────────────────────────────
    const dragRef   = useRef(null);
    const scrollRef = useRef(null); // ref on the y-scroll container for row hit-testing
    const [isDragging, setIsDragging] = useState(false);

    // ── current-date marker ───────────────────────────────────────────────────
    const dateState  = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date);
    const currentAbs = useMemo(() => {
        if (!calendar || !dateState) return null;
        return toAbsoluteDate(calendar, {
            day:   dateState.day   ?? 1,
            ...(dateState.intercalaryId
                ? { intercalaryId: dateState.intercalaryId }
                : { month: dateState.month ?? 0 }
            ),
            year:  dateState.year  ?? 0,
        });
    }, [calendar, dateState]);

    // Optimistic override: updateLayout is async (IPC), so after commit the
    // store lags behind for one or more frames. pendingMarkerAbsRef holds the
    // committed abs value so the marker stays at the dropped position while
    // the IPC round-trip is in-flight.
    const pendingMarkerAbsRef = useRef(null);
    useEffect(() => {
        if (pendingMarkerAbsRef.current != null && currentAbs != null &&
            Math.abs(currentAbs - pendingMarkerAbsRef.current) < 0.5) {
            pendingMarkerAbsRef.current = null;
        }
    }, [currentAbs]);
    const effectiveMarkerAbs = pendingMarkerAbsRef.current ?? currentAbs;

    const markerBaseLeft = (effectiveMarkerAbs != null)
        ? (effectiveMarkerAbs - viewStartAbs) * pxPerDay
        : null;
    const markerDragDelta = (dragRef.current?.type === 'marker') ? (dragRef.current.deltaX ?? 0) : 0;
    const markerLeft = markerBaseLeft != null
        ? markerBaseLeft + markerDragDelta
        : null;
    const markerVisible = markerLeft != null && markerLeft >= -2 && markerLeft <= containerW + 2;

    // ── era positions ─────────────────────────────────────────────────────────
    const eraPositions = useMemo(() =>
        (calendar && containerW > 0)
            ? buildEraPositions(calendar, viewStartAbs, viewEndAbs, pxPerDay)
            : [],
        [calendar, viewStartAbs, viewEndAbs, pxPerDay, containerW]
    );

    // ── axis labels ───────────────────────────────────────────────────────────
    const axisLabels = useMemo(() =>
        (calendar && containerW > 0)
            ? buildAxisLabels(calendar, viewStartAbs, viewEndAbs, pxPerDay, containerW)
            : { primary: [], secondary: [] },
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [calendar, viewStartAbs, viewEndAbs, pxPerDay, containerW]
    );

    // ── grid lines — primary dividers are major, secondary are minor ─────────
    const gridLines = useMemo(() => [
        ...axisLabels.primary.map((item) => ({ left: item.left, major: true })),
        ...axisLabels.secondary.map((item) => ({ left: item.left, major: false })),
    ], [axisLabels]);

    // ── click event → jump to start date ─────────────────────────────────────
    const onClickEvent = useCallback((event) => {
        if (!calendar) return;
        const d = fromUniversalAbs(calendar, event.data?.start?.abs ?? 0);
        if (d.intercalaryId) {
            updateLayout(layoutIndex, { date: { day: d.day, intercalaryId: d.intercalaryId, year: d.year } });
        } else {
            updateLayout(layoutIndex, { date: { day: d.day, month: d.month, year: d.year } });
        }
    }, [calendar, layoutIndex, updateLayout]);

    const onMarkerMouseDown = useCallback((e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();
        dragRef.current = {
            type:        'marker',
            origAbs:     currentAbs ?? 0,
            startClientX: e.clientX,
            deltaX:       0,
        };
        setIsDragging(true);
    }, [currentAbs]);

    const onEventDragStart = useCallback((ev, e) => {
        const assignedEntry = assigned.find((a) => a.event.id === ev.id);
        const origManualRow = ev.data?.timelineRows?.[calendar?.id] ?? assignedEntry?.row ?? 0;
        dragRef.current = {
            type:         'event',
            event:        ev,
            origStartAbs: ev.data?.start?.abs ?? 0,
            origEndAbs:   ev.data?.end?.abs   ?? null,
            origManualRow,
            startClientX: e.clientX,
            startClientY: e.clientY,
            deltaX:       0,
            deltaY:       0,
            hasMoved:     false,
        };
        setIsDragging(true);
    }, [assigned, calendar?.id]);

    const onEventResizeStart = useCallback((ev, e) => {
        dragRef.current = {
            type:         'resize',
            event:        ev,
            origEndAbs:   ev.data?.end?.abs ?? (ev.data?.start?.abs ?? 0),
            startClientX: e.clientX,
            deltaX:       0,
        };
        setIsDragging(true);
    }, []);

    const handleMouseDown = useCallback((e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const h = calendar?.data?.hoursInDay      || 24;
        const m = calendar?.data?.minutesInHour   || 60;
        const s = calendar?.data?.secondsInMinute || 60;
        const w    = containerRef.current?.getBoundingClientRect().width ?? 0;
        const span = Math.max(vpRef.current.end - vpRef.current.start, 1 / (h * m * s));
        dragRef.current = {
            type:       'pan',
            startX:     e.clientX,
            origStart:  vpRef.current.start,
            origEnd:    vpRef.current.end,
            pxPerDay:   w > 0 ? w / span : 1,
        };
        setIsDragging(true);
    }, [calendar]);

    const handleMouseMove = useCallback((e) => {
        if (!dragRef.current) return;
        if (!e.button === 0) return;
        if (dragRef.current.type === 'marker') {
            dragRef.current.deltaX = e.clientX - dragRef.current.startClientX;
            forceRender((n) => n + 1);
            return;
        }
        if (dragRef.current.type === 'event') {
            const dx = e.clientX - dragRef.current.startClientX;
            const dy = e.clientY - dragRef.current.startClientY;
            dragRef.current.deltaX   = dx;
            dragRef.current.deltaY   = dy;
            dragRef.current.hasMoved = Math.abs(dx) > 3 || Math.abs(dy) > 3;
            forceRender((n) => n + 1);
            return;
        }
        if (dragRef.current.type === 'resize') {
            dragRef.current.deltaX = e.clientX - dragRef.current.startClientX;
            forceRender((n) => n + 1);
            return;
        }
        // pan
        const { startX, origStart, origEnd, pxPerDay: ppd } = dragRef.current;
        const daysDelta = -(e.clientX - startX) / ppd;
        const clamped = calendar ? clampViewport(calendar, origStart + daysDelta, origEnd + daysDelta) : { start: origStart + daysDelta, end: origEnd + daysDelta };
        vpRef.current = clamped;
        forceRender((n) => n + 1);
    }, []);

    const commitDrag = useCallback(() => {
        if (!dragRef.current) return;
        if (dragRef.current.type === 'marker') {
            const { origAbs, deltaX } = dragRef.current;
            if (Math.abs(deltaX) < 1 || !calendar) {
                dragRef.current = null;
                setIsDragging(false);
                return;
            }
            const w    = containerRef.current?.getBoundingClientRect().width ?? 0;
            const h    = calendar?.data?.hoursInDay    || 24;
            const m    = calendar?.data?.minutesInHour || 60;
            const s    = calendar?.data?.secondsInMinute || 60;
            const span = Math.max(vpRef.current.end - vpRef.current.start, 1 / (h * m * s));
            const ppd  = w > 0 ? w / span : 1;
            const rawDelta  = deltaX / ppd;
            const daysDelta = span >= 2 ? Math.round(rawDelta) : rawDelta;
            const newAbs    = origAbs + daysDelta;
            const d = fromUniversalAbs(calendar, Math.floor(newAbs));
            // Set optimistic value BEFORE clearing drag so the re-render
            // triggered by setIsDragging sees the correct position while
            // the async IPC updateLayout is still in-flight.
            pendingMarkerAbsRef.current = Math.floor(newAbs);
            dragRef.current = null;
            setIsDragging(false);
            if (d.intercalaryId) {
                updateLayout(layoutIndex, { date: { day: d.day, intercalaryId: d.intercalaryId, year: d.year } });
            } else {
                updateLayout(layoutIndex, { date: { day: d.day, month: d.month, year: d.year } });
            }
            return;
        }
        if (dragRef.current.type === 'event') {
            const { event: ev, origStartAbs, origEndAbs, origManualRow, deltaX, deltaY, hasMoved } = dragRef.current;
            if (!hasMoved) {
                dragRef.current = null;
                setIsDragging(false);
                // Toggle selection: clicking the already-selected event deselects it
                const nextId   = timelineSelectedId === ev.id ? null : ev.id;
                const nextType = nextId ? (isDocumentItem(ev) ? 'document' : 'event') : null;
                updateLayout(layoutIndex, { timelineSelectedId: nextId, timelineSelectedType: nextType });
                return;
            }
            const w    = containerRef.current?.getBoundingClientRect().width ?? 0;
            const h    = calendar?.data?.hoursInDay      || 24;
            const m    = calendar?.data?.minutesInHour   || 60;
            const s    = calendar?.data?.secondsInMinute || 60;
            const span = Math.max(vpRef.current.end - vpRef.current.start, 1 / (h * m * s));
            const ppd  = w > 0 ? w / span : 1;
            // keep fractional precision when viewing sub-day spans
            const rawDelta  = deltaX / ppd;
            const daysDelta = span >= 2 ? Math.round(rawDelta) : rawDelta;
            const newRow    = Math.max(0, Math.round((origManualRow * rowHeight + deltaY) / rowHeight));
            const isDoc = isDocumentItem(ev);
            const updater = isDoc
                ? (id, patch) => {
                    const docStore = useDocumentsStore.getState();
                    const doc = docStore.byId?.[ev._docId];
                    if (!doc) return;
                    // For documents, timelineRows lives in doc.data
                    const mergedData = { ...(doc.data || {}) };
                    if (patch.data?.timelineRows) mergedData.timelineRows = { ...(mergedData.timelineRows || {}), ...patch.data.timelineRows };
                    if (patch.data?.start) mergedData.start = patch.data.start;
                    if (patch.data?.end !== undefined) mergedData.end = patch.data.end;
                    docStore.update(ev._docId, { data: mergedData });
                }
                : (id, patch) => updateEntity(id, patch);

            // Build the complete final patch in one pass so we only call the
            // updater once. Multiple Zustand store writes in sequence each fire
            // useSyncExternalStore subscribers synchronously, producing
            // intermediate renders that cause a visible stutter on release.
            const combinedData = {
                timelineRows: { ...(ev.data?.timelineRows ?? {}), [calendar.id]: newRow },
            };

            if (Math.abs(daysDelta) > 1e-10 && calendar) {
                const hoursInDay = calendar?.data?.hoursInDay    || 24;
                const minsInHour = calendar?.data?.minutesInHour || 60;
                const secsInMin  = calendar?.data?.secondsInMinute || 60;

                // helper: split fractional abs into { abs (whole day), time }
                const splitAbs = (absF) => {
                    const wholeDays  = Math.floor(absF);
                    const frac       = absF - wholeDays;
                    const totalHours = frac * hoursInDay;
                    const hour       = Math.floor(totalHours);
                    const totalMins  = (totalHours - hour) * minsInHour;
                    const minute     = Math.floor(totalMins);
                    const second     = Math.floor((totalMins - minute) * secsInMin);
                    return { wholeDays, time: { hour, minute, second } };
                };

                const newStartAbs = origStartAbs + daysDelta;
                const newEndAbs   = origEndAbs != null ? origEndAbs + daysDelta : null;
                const { wholeDays: sd, time: startTime } = splitAbs(newStartAbs);
                const dateObj = fromUniversalAbs(calendar, sd);
                combinedData.start = {
                    ...(ev.data?.start ?? {}),
                    abs: newStartAbs,
                    day: dateObj.day,
                    year: dateObj.year,
                    time: startTime,
                    ...(dateObj.intercalaryId
                        ? { intercalaryId: dateObj.intercalaryId, month: undefined }
                        : { month: dateObj.month, intercalaryId: undefined }
                    ),
                };
                if (newEndAbs != null) {
                    const { wholeDays: ed, time: endTime } = splitAbs(newEndAbs);
                    const endDateObj = fromUniversalAbs(calendar, ed);
                    combinedData.end = {
                        ...(ev.data?.end ?? {}),
                        abs: newEndAbs,
                        day: endDateObj.day,
                        year: endDateObj.year,
                        time: endTime,
                        ...(endDateObj.intercalaryId
                            ? { intercalaryId: endDateObj.intercalaryId, month: undefined }
                            : { month: endDateObj.month, intercalaryId: undefined }
                        ),
                    };
                }
            }

            // Clear drag ref before the store write so the render triggered by
            // Zustand's synchronous subscriber sees delta = 0 and the new
            // store values simultaneously — no intermediate frame at the old
            // position or at an over-shot position.
            dragRef.current = null;
            setIsDragging(false);
            updater(ev.id, { data: combinedData });
            return;
        }
        // resize commit
        if (dragRef.current.type === 'resize') {
            const { event: ev, origEndAbs, deltaX } = dragRef.current;
            dragRef.current = null;
            setIsDragging(false);
            if (Math.abs(deltaX) < 1 || !calendar) return;
            const w    = containerRef.current?.getBoundingClientRect().width ?? 0;
            const h    = calendar?.data?.hoursInDay      || 24;
            const m    = calendar?.data?.minutesInHour   || 60;
            const s    = calendar?.data?.secondsInMinute || 60;
            const span = Math.max(vpRef.current.end - vpRef.current.start, 1 / (h * m * s));
            const ppd  = w > 0 ? w / span : 1;
            const rawDelta  = deltaX / ppd;
            const daysDelta = span >= 2 ? Math.round(rawDelta) : rawDelta;
            // Enforce minimum: end must stay at least 1 unit ahead of start
            const startAbs  = ev.data?.start?.abs ?? 0;
            const minEnd    = startAbs + (span >= 2 ? 1 : 1 / h);
            const newEndAbs = Math.max(minEnd, origEndAbs + daysDelta);
            const hoursInDay = h;
            const minsInHour = m;
            const secsInMin  = s;
            const splitAbs = (absF) => {
                const wholeDays  = Math.floor(absF);
                const frac       = absF - wholeDays;
                const totalHours = frac * hoursInDay;
                const hour       = Math.floor(totalHours);
                const totalMins  = (totalHours - hour) * minsInHour;
                const minute     = Math.floor(totalMins);
                const second     = Math.floor((totalMins - minute) * secsInMin);
                return { wholeDays, time: { hour, minute, second } };
            };
            const { wholeDays: ed, time: endTime } = splitAbs(newEndAbs);
            const endDateObj = fromUniversalAbs(calendar, ed);
            const newEnd = {
                ...(ev.data?.end ?? {}),
                abs: newEndAbs,
                day: endDateObj.day,
                year: endDateObj.year,
                time: endTime,
                ...(endDateObj.intercalaryId
                    ? { intercalaryId: endDateObj.intercalaryId, month: undefined }
                    : { month: endDateObj.month, intercalaryId: undefined }
                ),
            };
            if (isDocumentItem(ev)) {
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[ev._docId];
                if (doc) docStore.update(ev._docId, { data: { ...(doc.data || {}), end: newEnd } });
            } else {
                updateEntity(ev.id, { data: { end: newEnd } });
            }
            return;
        }

        // pan commit
        dragRef.current = null;
        setIsDragging(false);
        const cVP = calendar ? clampViewport(calendar, vpRef.current.start, vpRef.current.end) : { start: vpRef.current.start, end: vpRef.current.end };
        updateLayout(layoutIndex, { viewStartAbs: cVP.start, viewEndAbs: cVP.end, timelineSelectedId: null, timelineSelectedType: null });
    }, [calendar, layoutIndex, updateLayout, onClickEvent, updateEntity, rowHeight, timelineSelectedId]);




    const onEraClick = useCallback((era) => {
        const nextId   = timelineSelectedId === era.id ? null : era.id;
        const nextType = nextId ? 'era' : null;
        updateLayout(layoutIndex, { timelineSelectedId: nextId, timelineSelectedType: nextType });
    }, [timelineSelectedId, layoutIndex, updateLayout]);

    const onEraContextMenu = useCallback((e, era) => {
        e.preventDefault();
        e.stopPropagation();

        const clickX = e.clientX;
        const clickY = e.clientY;

        const openMenu  = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const zoomToEra = () => {
            closeMenu('timeline-era-options');
            let eraAbsStart = getEraAbsDay(calendar, era, 'start');
            let eraAbsEnd   = getEraAbsDay(calendar, era, 'end');
            // Fallback for infinities: default to a 10-year span around the finite boundary
            const startYear = Number(era.start) || 0;
            if (eraAbsStart === -Infinity) eraAbsStart = getDaysFromStartYear(calendar, (Number(era.end) || startYear) - 10);
            if (eraAbsEnd === Infinity) eraAbsEnd = getDaysFromStartYear(calendar, startYear + 10);
            // Add 5% padding on each side
            const span    = eraAbsEnd - eraAbsStart;
            const padding = span * 0.05;
            const clamped = calendar
                ? clampViewport(calendar, eraAbsStart - padding, eraAbsEnd + padding)
                : { start: eraAbsStart - padding, end: eraAbsEnd + padding };
            vpRef.current = { start: clamped.start, end: clamped.end };
            forceRender((n) => n + 1);
            updateLayout(layoutIndex, { viewStartAbs: clamped.start, viewEndAbs: clamped.end });
        };

        const deleteEra = () => {
            closeMenu('timeline-era-options');
            const eras    = calendar?.data?.eras || [];
            const newEras = eras.filter((e) => e.id !== era.id);
            useEntitiesStore.getState().update(calendar.id, {
                data: { ...(calendar.data || {}), eras: newEras }
            });
        };

        openMenu('timeline-era-options', {
            type: 'custom-menu',
            position: { x: clickX, y: clickY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Zoom to Era', icon: 'zoom_in', action: zoomToEra },
                ]},
                { options: [
                    { label: 'Delete Era', icon: 'delete', color: colors?.red, action: deleteEra },
                ]}
            ]
        });
    }, [calendar, layoutIndex, updateLayout, colors]);

    const onBgContextMenu = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();

        // Capture click position synchronously — e is a synthetic event that
        // will be nullified by the time the menu action fires.
        const clickX = e.clientX;
        const clickY = e.clientY;

        const createEvent = () => {
            const closeMenu = useMenuStore.getState().closeGroup;
            const h   = calendar?.data?.hoursInDay      || 24;
            const m   = calendar?.data?.minutesInHour   || 60;
            const s   = calendar?.data?.secondsInMinute || 60;
            const w   = containerRef.current?.getBoundingClientRect().width  ?? 0;
            const box = containerRef.current?.getBoundingClientRect();
            // Offset from container left so the abs day is correct regardless of window position
            const localX = clickX - (box?.left ?? 0);
            const span   = Math.max(vpRef.current.end - vpRef.current.start, 1 / (h * m * s));
            const ppd    = w > 0 ? w / span : 1;
            const absDay = vpRef.current.start + localX / ppd;

            // Determine which row was clicked using the scroll container
            const scrollEl  = scrollRef.current;
            const scrollTop = scrollEl?.scrollTop ?? 0;
            const scrollBoxTop = scrollEl?.getBoundingClientRect().top ?? (box?.top ?? 0);
            const localY  = clickY - scrollBoxTop + scrollTop;
            const clickedRow = Math.max(0, Math.floor(localY / rowHeight));

            const clickedDate = toDateObject(calendar, Math.floor(absDay));

            const newEvent = {
                id: ID(),
                name: 'Unknown Event',
                type: 'event',
                data: {
                    calendarIds: [calendar.id],
                    start: {
                        abs:  localToUniversalAbs(calendar, absDay),
                        day:  clickedDate.day,
                        year: clickedDate.year,
                        ...(clickedDate.intercalaryId
                            ? { intercalaryId: clickedDate.intercalaryId }
                            : { month: clickedDate.month }
                        ),
                    },
                    timelineRows: { [calendar.id]: clickedRow },
                }
            };
            useEntitiesStore.getState().create(newEvent);
            closeMenu('timeline-options');
        };

        const openMenu = useMenuStore.getState().openRoot;
        openMenu('timeline-options', {
            type: 'custom-menu',
            position: { x: clickX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Create Event', icon: 'add_event', action: createEvent }
                ]}
            ]
        });

    }, [calendar, updateEntity, rowHeight]);





    const onEventContextMenu = useCallback((e, ev) => {
        e.preventDefault();
        e.stopPropagation();

        const clickX = e.clientX;
        const clickY = e.clientY;

        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        // ── Document context menu ──
        if (isDocumentItem(ev)) {
            const openProperties = () => {
                closeMenu('timeline-event-options');
                if (ev._parentId) useStateStore.getState().update({ openedId: ev._parentId });
            };
            const onClearDates = () => {
                closeMenu('timeline-event-options');
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[ev._docId];
                if (doc) docStore.update(ev._docId, { data: { ...(doc.data || {}), start: null, end: null } });
            };
            const onAddDocToGroup = () => {
                closeMenu('timeline-event-options');
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[ev._docId];
                const currentGroups = doc?.data?.eventGroups ?? [];
                const storeAllIds = useEntitiesStore.getState().allIds || [];
                const storeById = useEntitiesStore.getState().byId || {};
                const groupSet = new Set();
                for (const id of storeAllIds) {
                    const ent = storeById[id];
                    if (!ent || ent.deleted_at) continue;
                    for (const g of (ent.data?.eventGroups ?? [])) {
                        if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                    }
                    if (ent.type === 'calendar') {
                        for (const era of (ent.data?.eras ?? [])) {
                            for (const g of (era.eventGroups ?? [])) {
                                if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                            }
                        }
                    }
                }
                // Also include groups from all documents
                const docAllIds = docStore.allIds || [];
                const docById = docStore.byId || {};
                for (const id of docAllIds) {
                    const d = docById[id];
                    if (!d || d.deleted_at) continue;
                    for (const g of (d.data?.eventGroups ?? [])) {
                        if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                    }
                }
                const allGroupNames = [...groupSet].sort();
                openMenu('timeline-doc-group-picker', {
                    type: 'timeline-group-menu',
                    position: { x: clickX, y: clickY },
                    allGroups: allGroupNames,
                    currentGroups,
                    onAssign: (groupName) => {
                        const name = groupName.trim();
                        if (!name) return;
                        const freshDoc = useDocumentsStore.getState().byId?.[ev._docId];
                        const freshGroups = freshDoc?.data?.eventGroups ?? [];
                        if (freshGroups.includes(name)) return;
                        useDocumentsStore.getState().update(ev._docId, {
                            data: { ...(freshDoc?.data || {}), eventGroups: [...freshGroups, name] }
                        });
                    },
                });
            };
            openMenu('timeline-event-options', {
                type: 'custom-menu',
                position: { x: clickX, y: clickY },
                sections: [
                    { bottomBorder: true, options: [
                        { label: 'Properties', icon: 'info', action: openProperties },
                        { label: 'Add to Group', icon: 'label', action: onAddDocToGroup },
                    ]},
                    { options: [
                        { label: 'Clear Dates', icon: 'remove', color: colors?.red, action: onClearDates },
                    ]},
                ],
            });
            return;
        }

        // ── Normal event context menu ──
        const onDelete = () => {
            closeMenu('timeline-event-options');
            openMenu('delete-event', {
                type: 'delete-entity-menu',
                position: { x: clickX, y: clickY },
                entity: ev,
                onDelete: () => {}
            })
        };

        const openProperties = () => {
            closeMenu('timeline-event-options');
            useStateStore.getState().update({ openedId: ev.id });
        };

        const onRemoveFromCalendar = () => {
            closeMenu('timeline-event-options');
            const entity = useEntitiesStore.getState().byId[ev.id];
            const existingIds = entity?.data?.calendarIds || [];
            const filteredIds = calendar?.id ? existingIds.filter(id => id !== calendar.id) : existingIds;
            useEntitiesStore.getState().update(ev.id, {
                data: {
                    ...entity?.data,
                    calendarIds: filteredIds,
                    start: null,
                    end: null,
                },
            });
        };

        const onAddToCalendar = () => {
            closeMenu('timeline-event-options');
            const entity = useEntitiesStore.getState().byId[ev.id];
            const existingIds = entity?.data?.calendarIds || [];
            const allCalendars = (useEntitiesStore.getState().byType?.['calendar'] || [])
                .filter(c => !c.deleted_at && !existingIds.includes(c.id));
            if (!allCalendars.length) return;
            openMenu('add-to-calendar-menu', {
                type: 'selection-menu',
                position: { x: clickX, y: clickY },
                collection: allCalendars.map(c => ({ label: c.name || 'Unnamed Calendar', value: c.id })),
                onSelect: (item) => {
                    const freshEntity = useEntitiesStore.getState().byId[ev.id];
                    const currentIds = freshEntity?.data?.calendarIds || [];
                    if (currentIds.includes(item.value)) return;
                    useEntitiesStore.getState().update(ev.id, {
                        data: {
                            ...(freshEntity?.data || {}),
                            calendarIds: [...currentIds, item.value]
                        }
                    });
                }
            });
        };

        const onAddToGroup = () => {
            closeMenu('timeline-event-options');
            const entity = useEntitiesStore.getState().byId[ev.id];
            const currentGroups = entity?.data?.eventGroups ?? [];
            // Collect all existing group names from all entities
            const allIds = useEntitiesStore.getState().allIds || [];
            const byId = useEntitiesStore.getState().byId || {};
            const groupSet = new Set();
            for (const id of allIds) {
                const ent = byId[id];
                if (!ent || ent.deleted_at) continue;
                for (const g of (ent.data?.eventGroups ?? [])) {
                    if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                }
                if (ent.type === 'calendar') {
                    for (const era of (ent.data?.eras ?? [])) {
                        for (const g of (era.eventGroups ?? [])) {
                            if (typeof g === 'string' && g.trim()) groupSet.add(g.trim());
                        }
                    }
                }
            }
            const allGroupNames = [...groupSet].sort();
            openMenu('timeline-event-group-picker', {
                type: 'timeline-group-menu',
                position: { x: clickX, y: clickY },
                allGroups: allGroupNames,
                currentGroups,
                onAssign: (groupName) => {
                    const name = groupName.trim();
                    if (!name) return;
                    const freshEntity = useEntitiesStore.getState().byId[ev.id];
                    const freshGroups = freshEntity?.data?.eventGroups ?? [];
                    if (freshGroups.includes(name)) return;
                    useEntitiesStore.getState().update(ev.id, {
                        data: { ...(freshEntity?.data || {}), eventGroups: [...freshGroups, name] }
                    });
                },
            });
        };

        openMenu('timeline-event-options', {
            type: 'custom-menu',
            position: { x: clickX, y: clickY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Properties', icon: 'info', action: openProperties },
                    { label: 'Add to Group', icon: 'label', action: onAddToGroup },
                    { label: 'Add to Calendar', icon: 'calendar', action: onAddToCalendar },
                ]},
                { options: [
                    { label: 'Remove from Calendar', icon: 'remove', action: onRemoveFromCalendar },
                    { label: 'Delete Event', icon: 'delete', color: colors?.red, action: onDelete },
                ]}
            ]
        });
    }, [colors, calendar]);








    // ── drag+drop: accept entities from entity sidebar ────────────────────────
    const handleExternalDragOver = useCallback((e) => {
        // Only accept drops that carry entity data from the sidebar
        if (!e.dataTransfer.types.includes('text/plain')) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
    }, []);

    const handleExternalDrop = useCallback((e) => {
        const raw = e.dataTransfer.getData('text/plain') || '';
        if (!raw.startsWith('entity:')) return;
        e.preventDefault();

        const entityId = raw.slice('entity:'.length);
        if (!entityId || !calendar) return;

        const store = useEntitiesStore.getState();
        const entity = store.byId?.[entityId];
        if (!entity) return;

        // Compute abs day from drop position
        const box = containerRef.current?.getBoundingClientRect();
        const localX = e.clientX - (box?.left ?? 0);
        const h   = calendar?.data?.hoursInDay      || 24;
        const m   = calendar?.data?.minutesInHour   || 60;
        const s   = calendar?.data?.secondsInMinute || 60;
        const w   = box?.width ?? 0;
        const span = Math.max(vpRef.current.end - vpRef.current.start, 1 / (h * m * s));
        const ppd  = w > 0 ? w / span : 1;
        const absDay = vpRef.current.start + localX / ppd;

        // Compute row from Y position
        const scrollEl  = scrollRef.current;
        const scrollTop = scrollEl?.scrollTop ?? 0;
        const scrollBoxTop = scrollEl?.getBoundingClientRect().top ?? (box?.top ?? 0);
        const localY = e.clientY - scrollBoxTop + scrollTop;
        const droppedRow = Math.max(0, Math.floor(localY / rowHeight));

        // Build date object from absolute day
        const dateObj = toDateObject(calendar, Math.floor(absDay));

        // Ensure calendarIds includes this calendar
        const existingCalendarIds = entity.data?.calendarIds || [];
        const calendarIds = existingCalendarIds.includes(calendar.id)
            ? existingCalendarIds
            : [...existingCalendarIds, calendar.id];

        store.update(entityId, {
            data: {
                ...(entity.data || {}),
                calendarIds,
                start: {
                    ...(entity.data?.start || {}),
                    abs: localToUniversalAbs(calendar, absDay),
                    day: dateObj.day,
                    year: dateObj.year,
                    ...(dateObj.intercalaryId
                        ? { intercalaryId: dateObj.intercalaryId }
                        : { month: dateObj.month }
                    ),
                },
                timelineRows: {
                    ...(entity.data?.timelineRows || {}),
                    [calendar.id]: droppedRow,
                },
            },
        });
    }, [calendar, rowHeight]);


    // ── empty state ───────────────────────────────────────────────────────────
    if (!calendar) {
        return (
            <Column style={{
                flexGrow: 1, position: 'relative', overflow: 'hidden',
                borderTop: `2px solid ${colors?.bg1}`,
                alignItems: 'center', justifyContent: 'center',
                color: colors?.text_dark, fontSize: '0.9em',
            }}>
                No calendar selected
            </Column>
        );
    }

    return (
        <Column
            ref={containerRef}
            style={{
                flexGrow: 1, position: 'relative', overflow: 'hidden',
                cursor: 'crosshair',
                userSelect: 'none',
            }}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={commitDrag}
            onMouseLeave={commitDrag}
            onContextMenu={onBgContextMenu}
            onDragOver={handleExternalDragOver}
            onDrop={handleExternalDrop}
        >
            {/* ── era axis ────────────────────────────────────────────── */}
            {showEras && <EraAxis eraPositions={eraPositions} containerW={containerW} colors={colors} onEraContextMenu={onEraContextMenu} onEraClick={onEraClick} timelineSelectedId={timelineSelectedId} />}

            {/* ── time axis ───────────────────────────────────────────── */}
            <TimeAxis axisLabels={axisLabels} colors={colors} />

            {/* ── event canvas ─────────────────────────────────────────── */}
            {/* Outer div: scroll container — no position:relative so it is NOT a containing block */}
            <div
                ref={scrollRef}
                style={{
                flexGrow: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
                scrollbarWidth: 'thin',
            }}>
                {/* Inner wrapper: IS the containing block for all absolute children.
                    height sets the scroll height; minHeight:'100%' ensures it fills the
                    visible area when there are few rows. This makes bottom:0 on grid lines
                    reach the true bottom of the scrollable content at every scroll position. */}
                <div style={{
                    position: 'relative',
                    height: Math.max(totalRows * rowHeight, 40),
                    minHeight: '100%',
                }}>

                {/* alternating row bands */}
                {Array.from({ length: totalRows }, (_, i) => (
                    <div key={`rb-${i}`} style={{
                        position: 'absolute', left: 0, right: 0,
                        top: i * rowHeight, height: rowHeight,
                        background: i % 2 === 0 ? colors?.bg1 : colors?.bg,
                        pointerEvents: 'none',
                    }} />
                ))}

                {/* era background strips — rendered after rows so tint overlays on top */}
                {eraPositions.map(({ era, left, width, hasEnd, paletteIndex }) => {
                    const color = ERA_PALETTE[paletteIndex % ERA_PALETTE.length];
                    const clampedLeft  = Math.max(left, 0);
                    const clampedRight = Math.min(left + width, containerW);
                    const clampedW     = Math.max(0, clampedRight - clampedLeft);
                    if (clampedW < 1) return null;
                    const showLeftBorder  = left >= 0;
                    const showRightBorder = hasEnd && (left + width) <= containerW;
                    return (
                        <div key={`era-bg-${era.id}`} style={{
                            position: 'absolute', top: 0, bottom: 0,
                            left: clampedLeft,
                            width: clampedW,
                            background: color + '12',
                            borderLeft: showLeftBorder ? `1px solid ${color}50` : 'none',
                            borderRight: showRightBorder ? `1px solid ${color}30` : 'none',
                            pointerEvents: 'none', zIndex: 0,
                        }} />
                    );
                })}

                {/* grid lines — bottom:0 reaches the inner wrapper's full height */}
                {gridLines.map(({ left, major }, i) => (
                    <div key={`gl-${i}`} style={{
                        position: 'absolute', top: 0, bottom: 0,
                        left: left - 0.5, width: 1,
                        background: major ? colors?.bg3 : colors?.bg2,
                        pointerEvents: 'none', zIndex: 1,
                    }} />
                ))}

                {/* current-date marker — draggable to change selected date */}
                {markerVisible && (
                    <div
                        onMouseDown={onMarkerMouseDown}
                        style={{
                            position: 'absolute', top: 0, bottom: 0,
                            left: markerLeft - 5, width: 12,
                            cursor: 'ew-resize',
                            zIndex: 6,
                        }}
                    >
                        <div style={{
                            position: 'absolute', top: 0, bottom: 0,
                            left: 5, width: 2,
                            background: colors?.red,
                            opacity: dragRef.current?.type === 'marker' ? 1 : 0.85,
                            pointerEvents: 'none',
                        }} />
                    </div>
                )}

                {/* event bars */}
                {assigned.map(({ event, row, startAbs, endAbs }, i) => {
                    const isDragged    = dragRef.current?.type === 'event' && dragRef.current?.event?.id === event.id;
                    const isResized    = dragRef.current?.type === 'resize' && dragRef.current?.event?.id === event.id;
                    const dragDeltaX   = isDragged ? (dragRef.current.deltaX ?? 0) : 0;
                    const dragDeltaY   = isDragged ? (dragRef.current.deltaY ?? 0) : 0;
                    const resizeDeltaX = isResized ? (dragRef.current.deltaX ?? 0) : 0;
                    const effectiveRow = event.data?.timelineRows?.[calendar.id] ?? row;
                    const rawLeft      = (startAbs - viewStartAbs) * pxPerDay + dragDeltaX;
                    const rawBarWidth  = (endAbs - startAbs + 1) * pxPerDay + resizeDeltaX;
                    const top          = effectiveRow * rowHeight + dragDeltaY;
                    if (!isDragged && !isResized && (rawLeft + rawBarWidth < 0 || rawLeft > containerW)) return null;
                    // Clamp rendered rect to visible area ± one screen to prevent huge DOM elements
                    const MARGIN   = Math.max(containerW, 800);
                    const left     = Math.max(rawLeft, -MARGIN);
                    const barWidth = Math.max(0, Math.min(rawLeft + rawBarWidth, containerW + MARGIN) - left);
                    const startLabel   = formatEventDate(calendar, event.data?.start?.abs, event.data?.start?.time);
                    const endLabel     = event.data?.end?.abs != null
                        ? formatEventDate(calendar, event.data.end.abs, event.data?.end?.time)
                        : null;
                    return (
                        <EventBar
                            key={event.id}
                            index={animEventIndex(event.id, i)}
                            event={event}
                            left={left}
                            top={top}
                            barWidth={barWidth}
                            color={getEntityColor(event)}
                            colors={colors}
                            startLabel={showDates ? startLabel : null}
                            endLabel={showDates ? endLabel : null}
                            showName={showName}
                            rowHeight={rowHeight}
                            onDragStart={onEventDragStart}
                            onResizeEnd={onEventResizeStart}
                            isDragged={isDragged}
                            onContextMenu={onEventContextMenu}
                            isSelected={timelineSelectedId === event.id}
                        />
                    );
                })}

                </div> {/* end inner wrapper */}
            </div>
        </Column>
    );
};
