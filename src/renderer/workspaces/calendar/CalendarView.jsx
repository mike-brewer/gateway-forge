import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useStateStore } from "../../stores/useStateStore";
import { useCalendarYearStructure, clearCalendarYearCache, toAbsoluteDate, toUniversalAbs, universalToLocalAbs, localToUniversalAbs, getActiveErasForYear, getEraDisplayYear, getActiveNamedYear, monthDaysWithAdjustments, buildCyclesForDay, getDaysFromStartYear, expandRecurringEvent } from "./utils/structure";
import { Moon } from "./utils/MoonPhases";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { mixHexColors } from "../../utils/colors";
import { IntercalaryTable, MonthTable } from "./MonthTable";
import { useCreateEvent } from "./utils/hooks";
import { EventEditPopover } from "./events/EventEditPopover";
import { useMenuStore } from "../../stores/useMenuStore";
import { useCalendarDocuments, isDocumentItem } from "./utils/useCalendarDocuments";
import { useDocumentsStore } from "../../stores/useDocumentsStore";

/**
 * Hook: subscribe to the entities store and return ONLY entities whose
 * calendarIds array includes `calendarId`.  Re-renders the consumer only
 * when the filtered set actually changes (shallow ID+updated_at check).
 */
function useCalendarEntities(calendarId) {
    const [entities, setEntities] = useState(() => {
        if (!calendarId) return null;
        const { allIds, byId } = useEntitiesStore.getState();
        return filterCalendarEntities(allIds, byId, calendarId);
    });

    const prevKeyRef = useRef('');

    useEffect(() => {
        if (!calendarId) { setEntities(null); prevKeyRef.current = ''; return; }

        // Compute initial key
        const { allIds, byId } = useEntitiesStore.getState();
        const init = filterCalendarEntities(allIds, byId, calendarId);
        prevKeyRef.current = buildCalendarEntitiesKey(init);
        setEntities(init);

        const unsub = useEntitiesStore.subscribe((state) => {
            const next = filterCalendarEntities(state.allIds, state.byId, calendarId);
            const key = buildCalendarEntitiesKey(next);
            if (key !== prevKeyRef.current) {
                prevKeyRef.current = key;
                setEntities(next);
            }
        });
        return unsub;
    }, [calendarId]);

    return entities;
}

function filterCalendarEntities(allIds, byId, calendarId) {
    const result = [];
    for (const id of (allIds || [])) {
        const entity = byId?.[id];
        if (entity?.data?.calendarIds?.includes(calendarId)) {
            result.push(entity);
        }
    }
    return result.length > 0 ? result : null;
}

function buildCalendarEntitiesKey(entities) {
    if (!entities) return '';
    // Cheap fingerprint: ids + updated_at timestamps
    return entities.map(e => `${e.id}:${e.updated_at ?? 0}`).join('|');
}

const viewStyle = { gap: 12, overflow: "hidden", flexGrow: 1 };



export const CalendarView = React.memo(function CalendarView({ layoutIndex, calendar, colors, calendarView, displayMode, showDocuments, heatmapTab, onEdit, onRepeatEndDrop }) {
    const compact = calendarView === 'year' && displayMode === 'compact';
    const dense = calendarView === 'year' && displayMode === 'dense';
    // ✅ only re-render year view when YEAR changes
    const year                      = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date?.year  ?? 0);
    const selectedMonth             = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date?.month ?? 0);
    const selectedIntercalaryId     = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date?.intercalaryId ?? null);
    const getEntityColor            = useGetEntityColor(colors);


    const activeSegRef    = useRef(null);
    const scrollContainer = useRef(null);

    // ✅ stable reference if calendar.data.weekdays reference is stable
    const weekdays = useMemo(() => calendar?.data?.weekdays || [], [calendar?.data?.weekdays]);

    const calendarCacheKey = useMemo(() => {
        if (!calendar?.id) return null;
        const updatedAt = calendar?.updated_at ?? calendar?.data?.updated_at ?? 0;
        return `${calendar.id}:${updatedAt}`;
    }, [calendar?.id, calendar?.updated_at, calendar?.data?.updated_at]);

    useEffect(() => {
        if (!calendar?.id) return;
        clearCalendarYearCache(calendar.id);
    }, [calendarCacheKey, calendar?.id]);

    useEffect(() => {
        if (calendarView !== 'year') return;
        const el = activeSegRef.current;
        const container = scrollContainer.current;
        if (!el || !container) return;
        const elTop    = el.offsetTop;
        const elHeight = el.offsetHeight;
        const ctTop    = container.scrollTop;
        const ctHeight = container.clientHeight;
        // Only scroll if the segment is not already fully visible
        if (elTop < ctTop || elTop + elHeight > ctTop + ctHeight) {
            container.scrollTo({ top: elTop - 20, behavior: 'smooth' });
        }
    }, [selectedMonth, selectedIntercalaryId, calendarView]);

    const yearView = useCalendarYearStructure(calendar, year);

    const activeEras = useMemo(() => getActiveErasForYear(calendar, year), [calendar, year]);

    const activeNamedYear = useMemo(() => getActiveNamedYear(calendar, year), [calendar, year]);

    // ✅ Only re-render when entities belonging to THIS calendar actually change
    const allCalendarEntities = useCalendarEntities(calendar?.id);

    // ── documents with dates (auto-appear on all calendars) ─────────────
    const calendarDocuments = useCalendarDocuments(showDocuments);

    const createEvent = useCreateEvent(calendar);

    // ── stable event-chip callbacks (defined once for the entire calendar view) ──
    const onChipDragStart = useCallback((ev, e) => {
        if (isDocumentItem(ev)) {
            e.dataTransfer.setData('text/calendar-doc-id', ev._docId);
        } else {
            e.dataTransfer.setData('text/calendar-event-id', ev.id);
        }
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    const onChipEndDragStart = useCallback((ev, e, occurrenceAbs) => {
        e.stopPropagation();
        if (isDocumentItem(ev)) {
            e.dataTransfer.setData('text/calendar-doc-end-id', ev._docId);
        } else {
            e.dataTransfer.setData('text/calendar-event-end-id', ev.id);
            if (occurrenceAbs != null) {
                e.dataTransfer.setData('text/calendar-event-end-occ', String(occurrenceAbs));
            }
        }
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    const onChipContextMenu = useCallback((ev, e, occurrenceAbs) => {
        e.preventDefault();
        e.stopPropagation();
        const clickX = e.clientX;
        const clickY = e.clientY;
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        // ── Document chip context menu ──
        if (isDocumentItem(ev)) {
            const onProperties = () => {
                closeMenu('event-chip-menu');
                if (ev._parentId) useStateStore.getState().update({ openedId: ev._parentId });
            };
            const onClearDates = () => {
                closeMenu('event-chip-menu');
                const doc = useDocumentsStore.getState().byId[ev._docId];
                if (doc) {
                    useDocumentsStore.getState().update(ev._docId, {
                        data: { ...(doc.data || {}), start: null, end: null }
                    });
                }
            };
            openMenu('event-chip-menu', {
                type: 'custom-menu',
                position: { x: clickX, y: clickY },
                sections: [
                    { bottomBorder: true, options: [
                        { label: 'Properties', icon: 'info', action: onProperties },
                    ]},
                    { options: [
                        { label: 'Clear Dates', icon: 'remove', color: colors?.red, action: onClearDates },
                    ]},
                ],
            });
            return;
        }

        // ── Normal event chip context menu ──

        const onRemove = () => {
            closeMenu('event-chip-menu');
            const calendarId = useStateStore.getState().state?.layouts?.[layoutIndex]?.calendarId;
            const entity = useEntitiesStore.getState().byId[ev.id];
            const existingIds = entity?.data?.calendarIds || [];
            const filteredIds = calendarId ? existingIds.filter(id => id !== calendarId) : existingIds;
            useEntitiesStore.getState().update(ev.id, {
                data: {
                    ...entity?.data,
                    calendarIds: filteredIds,
                    start: null,
                    end: null,
                },
            });
        };

        const onDelete = () => {
            closeMenu('event-chip-menu');
            openMenu('delete-entity', {
                type: 'delete-entity-menu',
                position: { x: clickX, y: clickY },
                entity: ev,
            });
        };

        const onProperties = () => {
            closeMenu('event-chip-menu');
            useStateStore.getState().update({ openedId: ev.id });
        };

        const onAddToCalendar = () => {
            closeMenu('event-chip-menu');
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

        const isRepeating = !!(useEntitiesStore.getState().byId[ev.id]?.data?.repeat?.enabled);

        const onSkipOccurrence = () => {
            closeMenu('event-chip-menu');
            if (occurrenceAbs == null) return;
            const entity = useEntitiesStore.getState().byId[ev.id];
            const existingOverrides = entity?.data?.repeat?.overrides ?? {};
            useEntitiesStore.getState().update(ev.id, {
                data: {
                    ...(entity?.data || {}),
                    repeat: {
                        ...(entity?.data?.repeat || {}),
                        overrides: { ...existingOverrides, [occurrenceAbs]: { skip: true } },
                    },
                },
            });
        };

        const repeatSection = isRepeating && occurrenceAbs != null
            ? [{ bottomBorder: true, options: [
                { label: 'Skip this Occurrence', icon: 'remove', color: colors?.orange ?? colors?.text_dark, action: onSkipOccurrence },
            ]}]
            : [];

        openMenu('event-chip-menu', {
            type: 'custom-menu',
            position: { x: clickX, y: clickY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Edit', icon: 'edit', action: () => {
                        closeMenu('event-chip-menu');
                        onEdit?.(ev.id, occurrenceAbs);
                    }},
                ]},
                ...repeatSection,
                { bottomBorder: true, options: [
                    { label: 'Properties', icon: 'info', action: onProperties },
                    { label: 'Add to Calendar', icon: 'calendar', action: onAddToCalendar },
                ]},
                { bottomBorder: true, options: [
                    { label: 'Remove from Calendar', icon: 'remove', color: colors?.red, action: onRemove },
                ]},
                { options: [
                    { label: 'Delete Event', icon: 'delete', color: colors?.red, action: onDelete },
                ]},
            ],
        });
    }, [layoutIndex, colors, onEdit]);

    const onCellContextMenu = useCallback((e, cell) => {
        // open a menu, able to create a new event
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('calendar-day-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'New Event', icon: 'add_event', action: () => {
                        createEvent({ day: cell.dayOfMonth, month: cell.monthIndex, year, intercalaryId: cell.intercalaryId });
                        closeMenu('calendar-day-menu');
                    }}
                ]}
            ]
        })

    }, [layoutIndex, createEvent, year]);

    // ── drag-and-drop: move entity start/end date to a different cell ────────
    // Works for any entity type (events, characters, etc.) — not just events.
    // Also supports document items via useDocumentsStore.
    const onEventDrop = useCallback((entityId, cell, which = 'start', sourceType = null, occurrenceAbs = null) => {
        if (!cell?.inMonth || !calendar) return;

        // Build the new date from the target cell
        const buildNewDate = (existingDate) => {
            const newDate = {
                ...(existingDate || {}),
                day: cell.dayOfMonth,
                year,
            };
            if (cell.intercalaryId) {
                newDate.intercalaryId = cell.intercalaryId;
                delete newDate.month;
            } else {
                newDate.month = cell.monthIndex;
                delete newDate.intercalaryId;
            }
            newDate.abs = toUniversalAbs(calendar, {
                day: newDate.day,
                ...(newDate.intercalaryId ? { intercalaryId: newDate.intercalaryId } : { month: newDate.month ?? 0 }),
                year: newDate.year,
            });
            return newDate;
        };

        // ── Document drop ──
        if (sourceType === 'document') {
            const docStore = useDocumentsStore.getState();
            const doc = docStore.byId?.[entityId];
            if (!doc) return;
            const existingDate = which === 'end' ? (doc.data?.end || doc.data?.start || {}) : (doc.data?.start || {});
            const newDate = buildNewDate(existingDate);
            const updatedData = { ...(doc.data || {}), [which]: newDate };
            // Validate ordering
            if (which === 'start' && doc.data?.end) {
                if (newDate.abs != null && doc.data.end.abs != null && newDate.abs > doc.data.end.abs) {
                    updatedData.end = null;
                }
            } else if (which === 'end' && doc.data?.start) {
                if (newDate.abs != null && doc.data.start.abs != null && newDate.abs < doc.data.start.abs) {
                    updatedData.end = null;
                }
            }
            docStore.update(entityId, { data: updatedData });
            return;
        }

        // ── Entity drop (events, etc.) ──
        const store = useEntitiesStore.getState();
        const entity = store.byId?.[entityId];
        if (!entity) return;

        const existingDate = which === 'end' ? (entity.data?.end || entity.data?.start || {}) : (entity.data?.start || {});
        const newDate = buildNewDate(existingDate);

        // Ensure the entity has this calendar in its calendarIds
        const existingCalendarIds = entity.data?.calendarIds || [];
        const calendarIds = existingCalendarIds.includes(calendar.id)
            ? existingCalendarIds
            : [...existingCalendarIds, calendar.id];

        const updatedData = {
            ...(entity.data || {}),
            calendarIds,
            [which]: newDate,
        };

        // Validate start/end ordering — end date must not be before start date
        if (which === 'start' && entity.data?.end) {
            const endAbs = entity.data.end.abs;
            if (newDate.abs != null && endAbs != null && newDate.abs > endAbs) {
                updatedData.end = null;
            }
        } else if (which === 'end' && entity.data?.start) {
            const startAbs = entity.data.start.abs;
            if (newDate.abs != null && startAbs != null && newDate.abs < startAbs) {
                updatedData.end = null;
            }
        }

        // Intercept end-handle drops on repeating events so the workspace
        // can show a scope picker (all / this and following).
        if (which === 'end' && !sourceType && entity.data?.repeat?.enabled && onRepeatEndDrop) {
            // newDate.abs reflects (occurrenceStart + newDuration), but the event's stored
            // end.abs must be relative to the BASE start so that durationDays is consistent
            // across all occurrences. Re-anchor: correctedEnd = baseStart + newDuration.
            const baseStartLocal  = universalToLocalAbs(calendar, entity.data.start.abs);
            const newEndLocal     = universalToLocalAbs(calendar, newDate.abs);
            const occStart        = occurrenceAbs ?? baseStartLocal;
            const newDuration     = Math.max(0, newEndLocal - occStart);
            const correctedEndAbs = localToUniversalAbs(calendar, baseStartLocal + newDuration);
            const correctedNewDate = { ...newDate, abs: correctedEndAbs };
            onRepeatEndDrop(entityId, correctedNewDate, occurrenceAbs);
            return;
        }

        store.update(entityId, { data: updatedData });
    }, [calendar, year, onRepeatEndDrop]);
    

    // Build an absDay → season map so each DayCell can show the right season color.
    const seasonsByAbsDay = useMemo(() => {
        const seasons = calendar?.data?.seasons;
        if (!seasons?.length) return new Map();
        const months = calendar?.data?.months || [];
        const map = new Map();

        // Resolve one end of a season anchor to an absolute day for a given year.
        // When no anchor is set, fall back to the start/end of the year so the
        // season covers the full year by default.
        const resolveAbs = (season, which, y) => {
            const monthId = which === 'start' ? season.startMonthId    : season.endMonthId;
            const icId    = which === 'start' ? season.startIntercalaryId : season.endIntercalaryId;
            const day     = which === 'start' ? (season.startDay ?? 1)  : (season.endDay ?? 1);
            if (monthId) {
                const mi = months.findIndex(m => m.id === monthId);
                if (mi === -1) return null;
                return toAbsoluteDate(calendar, { month: mi, day, year: y });
            } else if (icId) {
                return toAbsoluteDate(calendar, { intercalaryId: icId, day, year: y });
            }
            // No anchor configured — default to year boundaries
            if (which === 'start') {
                return toAbsoluteDate(calendar, { month: 0, day: 1, year: y });
            } else {
                const lastMi = months.length - 1;
                if (lastMi < 0) return null;
                const lastMonth = months[lastMi];
                const ctx = { calendar, year: y, month: lastMonth, monthIndex: lastMi };
                const lastDay = monthDaysWithAdjustments(lastMonth, ctx);
                return toAbsoluteDate(calendar, { month: lastMi, day: lastDay, year: y });
            }
        };

        const fillRange = (startAbs, endAbs, season) => {
            // Safety cap — never iterate more than ~2 years of days
            if (endAbs - startAbs > 3650) return;
            for (let a = startAbs; a <= endAbs; a++) {
                const arr = map.get(a);
                if (arr) { if (!arr.includes(season)) arr.push(season); }
                else map.set(a, [season]);
            }
        };

        for (const season of seasons) {
            const s = resolveAbs(season, 'start', year);
            if (s === null) continue;
            const e = resolveAbs(season, 'end', year);
            if (e === null) continue;

            if (e >= s) {
                // Normal season — start and end within the same year.
                fillRange(s, e, season);
            } else {
                // Wrapping season (e.g. winter: Nov → Feb).
                // The end falls in the *next* calendar year when viewed from this year.
                const eNext = resolveAbs(season, 'end', year + 1);
                if (eNext !== null) fillRange(s, eNext, season);

                // Also paint the TAIL that bleeds into this year from the *previous* year's
                // instance of this wrapping season (e.g. viewing Feb while winter started in Nov-1).
                const sPrev    = resolveAbs(season, 'start', year - 1);
                const ePrevRaw = resolveAbs(season, 'end',   year - 1);
                if (sPrev !== null && ePrevRaw !== null && ePrevRaw < sPrev) {
                    // Confirmed wrap from prev year — its end lands in the current year.
                    const ePrevWrapped = resolveAbs(season, 'end', year);
                    if (ePrevWrapped !== null) fillRange(sPrev, ePrevWrapped, season);
                }
            }
        }
        return map;
    }, [calendar?.data?.seasons, calendar?.data?.months, calendar, year]);

    // Build an absDay → event[] map once so each DayCell can do an O(1) lookup.
    // Events store a universal abs; convert to calendar-local abs for grid placement.
    // Scoped to the current year so the heatmap intensity is accurate and long-spanning
    // events are not truncated by a fixed-day cap.
    const eventsByAbsDay = useMemo(() => {
        if (!calendar?.id) return new Map();

        // Compute the abs-day range for the currently displayed year
        const yearStartAbs = getDaysFromStartYear(calendar, year);
        const yearEndAbs   = getDaysFromStartYear(calendar, year + 1) - 1;

        const map = new Map();
        const add = (localAbs, ev) => {
            const arr = map.get(localAbs);
            if (arr) arr.push(ev);
            else map.set(localAbs, [ev]);
        };
        // ── entity events ──
        if (allCalendarEntities?.length) {
            for (const ev of allCalendarEntities) {
                if (ev.deleted_at) continue;
                if (!ev.data?.calendarIds?.includes(calendar.id)) continue;
                const start = ev.data?.start;
                if (!start || start.abs == null) continue;

                // ── Recurring event: expand to individual occurrence abs days ──
                if (ev.data?.repeat?.enabled && yearView) {
                    const occurrences = expandRecurringEvent(ev, calendar, yearView);
                    if (occurrences?.length) {
                        const startLocal = universalToLocalAbs(calendar, start.abs);
                        const endLocal   = ev.data?.end?.abs != null
                            ? universalToLocalAbs(calendar, ev.data.end.abs)
                            : startLocal;
                        const durationDays = Math.max(0, endLocal - startLocal);
                        for (const occAbs of occurrences) {
                            const lo = Math.max(occAbs, yearStartAbs);
                            const hi = Math.min(occAbs + durationDays, yearEndAbs);
                            for (let a = lo; a <= hi; a++) add(a, ev);
                        }
                    }
                    continue; // skip the regular range-based path
                }

                const startLocal = universalToLocalAbs(calendar, start.abs);
                const endLocal   = ev.data?.end?.abs != null
                    ? universalToLocalAbs(calendar, ev.data.end.abs)
                    : startLocal;
                // Clamp to the visible year range
                const lo = Math.max(startLocal, yearStartAbs);
                const hi = Math.min(endLocal,   yearEndAbs);
                for (let a = lo; a <= hi; a++) add(a, ev);
            }
        }
        // ── document items ──
        for (const doc of calendarDocuments) {
            const start = doc.data?.start;
            if (!start || start.abs == null) continue;
            const startLocal = universalToLocalAbs(calendar, start.abs);
            const endLocal   = doc.data?.end?.abs != null
                ? universalToLocalAbs(calendar, doc.data.end.abs)
                : startLocal;
            // Clamp to the visible year range
            const lo = Math.max(startLocal, yearStartAbs);
            const hi = Math.min(endLocal,   yearEndAbs);
            for (let a = lo; a <= hi; a++) add(a, doc);
        }
        return map;
    }, [allCalendarEntities, calendarDocuments, calendar, year, yearView]);

    // ── Heatmap intensity for dense mode ────────────────────────────────
    // Each entry: { intensity: 0-1, color: '#hex' }
    const heatmapIntensity = useMemo(() => {
        if (!dense || !yearView) return null;
        const map = new Map();
        const userColor = calendar?.data?.heatmapColor || colors?.blue || '#4a9eff';

        if (heatmapTab === 'events') {
            const evColor = colors?.green || '#4caf50';
            let max = 0;
            for (const [, evts] of eventsByAbsDay) {
                if (evts.length > max) max = evts.length;
            }
            if (max > 0) {
                for (const [abs, evts] of eventsByAbsDay) {
                    map.set(abs, { intensity: evts.length / max, color: evColor });
                }
            }
        } else if (heatmapTab === 'seasons') {
            // Use the actual season color for each day
            for (const [abs, seasons] of seasonsByAbsDay) {
                // Pick the first season's color as primary
                const primary = seasons[0];
                const sColor = primary?.color ? (colors?.[primary.color] ?? userColor) : userColor;
                map.set(abs, { intensity: 1, color: sColor });
            }
        } else if (heatmapTab === 'cycles') {
            const allAbsDays = [];
            const segments = yearView.segments ?? yearView.months;
            for (const seg of segments) {
                for (const wk of (seg.weeks || [])) {
                    for (const cell of (wk.days || [])) {
                        if (cell.inMonth && cell.absDay != null) allAbsDays.push(cell.absDay);
                    }
                }
            }
            let max = 0;
            const counts = new Map();
            for (const abs of allAbsDays) {
                const { moons, cycles: cycleHits } = buildCyclesForDay(calendar, abs);
                const count = moons.length + cycleHits.length;
                counts.set(abs, count);
                if (count > max) max = count;
            }
            if (max > 0) {
                for (const [abs, count] of counts) {
                    map.set(abs, { intensity: count / max, color: userColor });
                }
            }
        }

        return map;
    }, [dense, heatmapTab, eventsByAbsDay, seasonsByAbsDay, yearView, calendar, colors]);

    const heatmapColor = calendar?.data?.heatmapColor || colors?.blue || '#4a9eff';

    const updateLayout = useStateStore((s) => s.updateLayout);

    if (!calendar?.data) return null;

    // yearView is deferred — show a centered spinner while it computes after first paint
    if (!yearView) return (
        <Column style={{ ...viewStyle, alignItems: 'center', justifyContent: 'center' }}>
            <style>{`@keyframes gwf-cal-spin{to{transform:rotate(360deg)}}`}</style>
            <div style={{
                width: 28, height: 28, borderRadius: '50%',
                border: `3px solid ${colors?.bg3 ?? '#333'}`,
                borderTopColor: colors?.blue ?? '#4f8ff7',
                animation: 'gwf-cal-spin 0.7s linear infinite',
            }} />
        </Column>
    );

    return <Column style={viewStyle}>
        {(activeEras.length > 0 || activeNamedYear) && (
            <Row style={{flexShrink: 0, gap: 6, padding: '6px 20px 4px 20px', flexWrap: 'wrap', borderBottom: `1px solid ${colors?.bg2}`}}>
                {activeNamedYear && (
                    <Row style={{
                        alignItems: 'center', gap: 6,
                        padding: '3px 10px', borderRadius: 20,
                        background: activeNamedYear.color ? (colors?.[activeNamedYear.color] ?? colors?.bg2) + '33' : colors?.bg2,
                        border: activeNamedYear.color ? `1px solid ${(colors?.[activeNamedYear.color] ?? colors?.bg3) + '66'}` : `1px solid transparent`,
                        fontSize: '0.82em',
                        flexShrink: 0
                    }}
                        title={activeNamedYear.description || undefined}>
                        <span style={{fontWeight: 600, color: activeNamedYear.color ? colors?.[activeNamedYear.color] : colors?.text}}>
                            {activeNamedYear.name}
                        </span>
                    </Row>
                )}
                {activeEras.map(era => {
                    const eraYear = getEraDisplayYear(era, year);
                    return (
                        <Row key={era.id} style={{
                            alignItems: 'center', gap: 6,
                            padding: '3px 10px', borderRadius: 20,
                            background: colors?.bg2, fontSize: '0.82em',
                            flexShrink: 0
                        }}>
                            <Icon value='era' size='1em'  />
                            <span style={{fontWeight: 600}}>{era.name}</span>
                            {eraYear !== null && (
                                <span style={{opacity: 0.55}}>&middot; Year {eraYear}</span>
                            )}
                        </Row>
                    );
                })}
            </Row>
        )}

        <Column ref={scrollContainer} style={{overflow: 'hidden auto', scrollbarWidth: 'thin', flexGrow: 1, gap: dense ? 6 : compact ? 8 : 20, padding: dense ? 8 : compact ? 8 : 20}}>
            {dense && (
                <DenseHeatmapTabs
                    heatmapTab={heatmapTab}
                    onSelect={(tab) => updateLayout(layoutIndex, { calendarHeatmapTab: tab })}
                    colors={colors}
                    heatmapColor={heatmapColor}
                />
            )}
            <div style={dense ? { display: 'flex', flexWrap: 'wrap', gap: 6 } : { display: 'contents' }}>
            {(calendarView === 'month'
                ? (selectedIntercalaryId
                    ? (yearView.segments ?? []).filter(s => s.segmentType === 'intercalary' && s.intercalaryId === selectedIntercalaryId)
                    : yearView.months.filter((m, i) => (m.monthIndex ?? i) === selectedMonth))
                : (yearView.segments ?? yearView.months)
            ).map((seg) => {
                const isActive = seg.segmentType === 'intercalary'
                    ? seg.intercalaryId === selectedIntercalaryId
                    : !selectedIntercalaryId && (seg.monthIndex ?? 0) === selectedMonth;
                return seg.segmentType === 'intercalary'
                    ? <div key={seg.intercalaryId} ref={isActive ? activeSegRef : null}>
                        <IntercalaryTable
                            segment={seg}
                            weekdays={weekdays}
                            colors={colors}
                            layoutIndex={layoutIndex}
                            getEntityColor={getEntityColor}
                            eventsByAbsDay={eventsByAbsDay}
                            seasonsByAbsDay={seasonsByAbsDay}
                            onCellContextMenu={onCellContextMenu}
                            onEventDrop={onEventDrop}
                            onChipDragStart={onChipDragStart}
                            onChipEndDragStart={onChipEndDragStart}
                            onChipContextMenu={onChipContextMenu}
                            compact={compact}
                            dense={dense}
                            heatmapIntensity={heatmapIntensity}
                            heatmapColor={heatmapColor}
                        />
                    </div>
                    : <div key={seg.monthId} ref={isActive ? activeSegRef : null}>
                        <MonthTable
                            month={seg}
                            weekdays={weekdays}
                            colors={colors}
                            layoutIndex={layoutIndex}
                            getEntityColor={getEntityColor}
                            eventsByAbsDay={eventsByAbsDay}
                            seasonsByAbsDay={seasonsByAbsDay}
                            onCellContextMenu={onCellContextMenu}
                            onEventDrop={onEventDrop}
                            onChipDragStart={onChipDragStart}
                            onChipEndDragStart={onChipEndDragStart}
                            onChipContextMenu={onChipContextMenu}
                            compact={compact}
                            dense={dense}
                            heatmapIntensity={heatmapIntensity}
                            heatmapColor={heatmapColor}
                        />
                    </div>;
            })}
            </div>
        </Column>

    </Column>
});



const HEATMAP_TABS = [
    { key: 'events', label: 'Events' },
    { key: 'seasons', label: 'Seasons' },
    { key: 'cycles', label: 'Cycles' },
];

function DenseHeatmapTabs({ heatmapTab, onSelect, colors, heatmapColor }) {
    return <Row style={{ gap: 4, flexShrink: 0, flexWrap: 'wrap' }}>
        {HEATMAP_TABS.map((tab) => {
            const selected = heatmapTab === tab.key;
            return <div
                key={tab.key}
                onClick={() => onSelect(tab.key)}
                style={{
                    padding: '3px 10px',
                    borderRadius: 12,
                    fontSize: '0.72em',
                    fontWeight: selected ? 600 : 400,
                    cursor: 'pointer',
                    userSelect: 'none',
                    background: selected ? (heatmapColor || colors?.blue || '#4a9eff') + '33' : colors?.bg2,
                    color: selected ? (heatmapColor || colors?.blue || '#4a9eff') : colors?.text_dark,
                    border: `1px solid ${selected ? (heatmapColor || colors?.blue || '#4a9eff') + '66' : 'transparent'}`,
                    transition: 'all 0.15s',
                }}
            >
                {tab.label}
            </div>;
        })}
    </Row>;
}








