import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useStateStore } from "../../stores/useStateStore";
import { ID } from "../../utils/helpers";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { EventItem } from "./events/EventItem";
import { toUniversalAbs } from "./utils/structure";
import { Input } from "../../common/input";
import { useCreateEvent } from "./utils/hooks";
import { AnimatePresence, motion } from 'motion/react';
import { useCalendarDocuments } from "./utils/useCalendarDocuments";
import { useMenuStore } from "../../stores/useMenuStore";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";


const EMPTY_OBJECT = Object.freeze({
    day: 1,
    month: 0,
    year: 0
});

const EMPTY_ARRAY = Object.freeze([]);

const DateMarker = ({ colors }) => {
    return <Column style={{
        height: 6,
        background: colors?.red,
        flexShrink: 0
    }}>
        <div style={{height: 2, width: '100%', background: colors?.bg1, marginLeft: 5}} />
        <GSpacer />
        <div style={{height: 2, width: '100%', background: colors?.bg1, marginLeft: 5}} />
        
    </Column>;
};

export const CalendarEvents = ({ calendar, layoutIndex, colors, showDocuments, onEdit }) => {
    const [searchString, setSearchString] = useState("");
    const [showUnclaimed, setShowUnclaimed] = useState(false);
    const markerRef = useRef(null);
    const date = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date ?? EMPTY_OBJECT);
    const absDate = useMemo(() => {
        return toUniversalAbs(calendar, {
            day: date?.day ?? 1,
            ...(date?.intercalaryId
                ? { intercalaryId: date.intercalaryId }
                : { month: date?.month ?? 0 }
            ),
            year: date?.year ?? 0
        });
    }, [calendar, date]);

    const months = useMemo(() => {
        return calendar?.data?.months || [];
    }, [calendar?.data?.months]);

    // Auto-scroll to the date marker whenever the selected date changes (but not while searching)
    useEffect(() => {
        if (searchString.trim()) return;
        markerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, [absDate]);


    const createNewEvent = useCreateEvent(calendar);

    // ── documents with dates ──
    const calendarDocuments = useCalendarDocuments(showDocuments);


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


    // ── unclaimed events: events with no calendarIds ──
    const unclaimedEvents = useMemo(() => {
        if (!showUnclaimed) return EMPTY_ARRAY;
        const result = [];
        for (const id of (allIds || EMPTY_ARRAY)) {
            const entity = byId?.[id];
            if (!entity || entity.deleted_at) continue;
            if (entity.type !== 'event') continue;
            const cIds = entity.data?.calendarIds;
            if (!cIds || cIds.length === 0) {
                result.push(entity);
            }
        }
        result.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        return result;
    }, [allIds, byId, showUnclaimed]);

    const unclaimedCount = useMemo(() => {
        let count = 0;
        for (const id of (allIds || EMPTY_ARRAY)) {
            const entity = byId?.[id];
            if (!entity || entity.deleted_at) continue;
            if (entity.type !== 'event') continue;
            const cIds = entity.data?.calendarIds;
            if (!cIds || cIds.length === 0) count++;
        }
        return count;
    }, [allIds, byId]);

    const filteredUnclaimed = useMemo(() => {
        if (!showUnclaimed) return EMPTY_ARRAY;
        if (!searchString.trim()) return unclaimedEvents;
        const lower = searchString.toLowerCase();
        return unclaimedEvents.filter(ev => ev.name?.toLowerCase().includes(lower));
    }, [unclaimedEvents, searchString, showUnclaimed]);



    const processedEvents = useMemo(() => {
        let arr = allCalendarEntities?.filter(ev =>
            !ev?.deleted_at &&
            ev?.data?.calendarIds?.includes(calendar?.id)
        );

        // Ensure every event has a universal abs value; compute and persist it if missing
        arr = arr?.map((ev) => {
            if (ev?.data?.start?.abs != null) return ev;
            const start = ev.data.start;
            const abs = toUniversalAbs(calendar, {
                day: start?.day ?? 1,
                ...(start?.intercalaryId
                    ? { intercalaryId: start.intercalaryId }
                    : { month: start?.month ?? 0 }
                ),
                year: start?.year ?? 0
            });
            if (abs == null) return ev;
            useEntitiesStore.getState().update(ev.id, {
                data: { ...ev.data, start: { ...ev.data.start, abs } }
            });
            return { ...ev, data: { ...ev.data, start: { ...ev.data.start, abs } } };
        });

        arr = arr?.sort((a, b) => (a.data.start.abs ?? 0) - (b.data.start.abs ?? 0)) || [];

        // Merge in document items
        if (calendarDocuments.length > 0) {
            const merged = [...arr, ...calendarDocuments];
            merged.sort((a, b) => (a.data?.start?.abs ?? 0) - (b.data?.start?.abs ?? 0));
            arr = merged;
        }

        // Insert a date marker in sorted position
        const marker = { absDate, isMarker: true };
        let inserted = false;
        const result = [];
        for (const ev of arr) {
            if (!inserted && absDate <= ev.data.start.abs) {
                result.push(marker);
                inserted = true;
            }
            result.push(ev);
        }
        if (!inserted) result.push(marker);

        return result;
    }, [allCalendarEntities, calendarDocuments, absDate]);

    const filteredEvents = useMemo(() => {
        if (!searchString.trim()) return processedEvents;
        const lower = searchString.toLowerCase();
        // When filtering, drop the date marker and only keep matching events
        return processedEvents.filter(ev => !ev.isMarker && ev.name?.toLowerCase().includes(lower));
    }, [processedEvents, searchString]);

    // Track event IDs present at initial mount — newly added events get index 0 (no delay).
    const initialEventIdsRef = useRef(null);
    if (initialEventIdsRef.current === null) {
        const ids = filteredEvents.filter(ev => !ev.isMarker).map(ev => ev.id);
        if (ids.length > 0) initialEventIdsRef.current = new Set(ids);
    }

    // Build per-day index counters so stagger resets at each new abs day.
    const perDayIndex = useMemo(() => {
        const dayCounter = {};
        const result = {};
        for (const ev of filteredEvents) {
            if (ev.isMarker) continue;
            const dayKey = Math.floor(ev.data?.start?.abs ?? 0);
            dayCounter[dayKey] = (dayCounter[dayKey] ?? 0);
            result[ev.id] = dayCounter[dayKey]++;
        }
        return result;
    }, [filteredEvents]);
    
    
    useEffect(() => {
        if (unclaimedCount <= 0 && showUnclaimed) {
            setShowUnclaimed(false);
        }
    }, [unclaimedCount, showUnclaimed]);



    return <Column style={{width: 300, maxWidth: 300, minWidth: 300, background: colors?.bg1, flexGrow: 1, overflow: 'hidden'}}>
        <Row style={{padding: '5px 5px', borderBottom: `2px solid ${colors?.bg}`, alignItems: 'center', background: colors?.bg2, gap: 5}}>
            <Icon value='calendar' size='1.2em' fillOnHover={true} selected={true} />
            <b style={{fontSize: '1.1em', color: colors?.text}}>Events</b>
            <GSpacer />
            {unclaimedCount > 0 && <Icon value='warning' color={colors?.yellow || '#e8a838'} hvColor={colors?.yellow || '#e8a838'} style={{padding: '5px 5px', borderRadius: 5, gap: 5}} hvBg={colors?.bg3} bg={showUnclaimed ? colors?.bg3 : colors?.bg1}
                title={`Unclaimed events (${unclaimedCount})`}
                selected={showUnclaimed}
                onClick={() => setShowUnclaimed((v) => !v)} />}
            <Icon value='focus' style={{padding: '5px 5px', borderRadius: 5, gap: 5}} hvBg={colors?.bg3} bg={colors?.bg1} fillOnHover={true}
                title="Scroll to today"
                onClick={() => markerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />
            <Icon value='add_event' flip={true} style={{padding: '5px 5px', borderRadius: 5, gap: 5}} hvBg={colors?.bg3} bg={colors?.bg1} fillOnHover={true}  
                onClick={() => createNewEvent(date ?? { day: 1, month: 0, year: 0 })} />

        </Row>
        <Row style={{}}>
            <Input value={searchString} placeholder='Search...' style={{flexGrow: 1, border: 'none', background: colors?.bg, margin: 2, borderRadius: 3, padding: '5px 10px'}}
                onChange={setSearchString} />
        </Row>
        <Column style={{ position: 'relative', fontSize: '0.9em', overflow: 'hidden auto', scrollbarWidth: 'thin', flexGrow: 1, gap: 10, padding: 10}}>

            <AnimatePresence initial={true}>
            {!showUnclaimed && filteredEvents?.map((ev, i) => ev.isMarker
                ? <div key="date-marker" ref={markerRef}><DateMarker colors={colors} /></div>
                : <motion.div
                    key={ev.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{
                        duration: 0.15,
                        delay: initialEventIdsRef.current?.has(ev.id)
                            ? i * 0.04
                            : 0
                    }}
                >
                    <EventItem
                        key={ev.id}
                        event={ev}
                        colors={colors}
                        calendar={calendar}
                        onEdit={onEdit}
                    />
                </motion.div>
            )}
            </AnimatePresence>

            {showUnclaimed && filteredUnclaimed.length > 0 && (
                <Column style={{ gap: 6 }}>
                    <Row style={{ alignItems: 'center', gap: 5, padding: '4px 2px' }}>
                        <Icon value='warning' color={colors?.yellow || '#e8a838'} size='0.9em' />
                        <div style={{ fontSize: '0.78em', color: colors?.yellow || '#e8a838', whiteSpace: 'nowrap', fontWeight: 600 }}>
                            Unclaimed Events ({filteredUnclaimed.length})
                        </div>
                    </Row>
                    {filteredUnclaimed.map((ev) => (
                        <UnclaimedEventItem key={ev.id} event={ev} colors={colors} calendar={calendar} />
                    ))}
                </Column>
            )}

            {showUnclaimed && filteredUnclaimed.length === 0 && (
                <Row style={{ justifyContent: 'center', padding: '10px 0' }}>
                    <div style={{ fontSize: '0.8em', color: colors?.text_dark, opacity: 0.6 }}>No unclaimed events</div>
                </Row>
            )}

            
        </Column>
    </Column>
};



// ── Unclaimed Event Item ─────────────────────────────────────────────────────
const UnclaimedEventItem = ({ event, colors, calendar }) => {
    const getEntityColor = useGetEntityColor(colors);
    const [hover, setHover] = useState(false);

    const color = useMemo(() => getEntityColor(event), [event?.data?.color, colors?.text_dark]);

    const onAddToThisCalendar = useCallback(() => {
        if (!calendar?.id) return;
        const entity = useEntitiesStore.getState().byId[event.id];
        const currentIds = entity?.data?.calendarIds || [];
        if (currentIds.includes(calendar.id)) return;
        useEntitiesStore.getState().update(event.id, {
            data: {
                ...(entity?.data || {}),
                calendarIds: [...currentIds, calendar.id],
            },
        });
    }, [event.id, calendar?.id]);

    const onContextMenu = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onProperties = () => {
            closeMenu('unclaimed-event-menu');
            useStateStore.getState().update({ openedId: event.id });
        };

        const onAddHere = () => {
            closeMenu('unclaimed-event-menu');
            onAddToThisCalendar();
        };

        const onAddToCalendar = () => {
            closeMenu('unclaimed-event-menu');
            const entity = useEntitiesStore.getState().byId[event.id];
            const existingIds = entity?.data?.calendarIds || [];
            const allCalendars = (useEntitiesStore.getState().byType?.['calendar'] || [])
                .filter(c => !c.deleted_at && !existingIds.includes(c.id));
            if (!allCalendars.length) return;
            openMenu('add-to-calendar-menu', {
                type: 'selection-menu',
                position: { x: e.clientX, y: e.clientY },
                collection: allCalendars.map(c => ({ label: c.name || 'Unnamed Calendar', value: c.id })),
                onSelect: (item) => {
                    const freshEntity = useEntitiesStore.getState().byId[event.id];
                    const currentIds = freshEntity?.data?.calendarIds || [];
                    if (currentIds.includes(item.value)) return;
                    useEntitiesStore.getState().update(event.id, {
                        data: {
                            ...(freshEntity?.data || {}),
                            calendarIds: [...currentIds, item.value]
                        }
                    });
                }
            });
        };

        const onDelete = () => {
            closeMenu('unclaimed-event-menu');
            openMenu('delete-entity', {
                type: 'delete-entity-menu',
                position: { x: e.clientX, y: e.clientY },
                entity: event,
            });
        };

        const sections = [
            { bottomBorder: true, options: [
                { label: 'Properties', icon: 'info', action: onProperties },
                ...(calendar ? [{ label: `Add to ${calendar.name || 'This Calendar'}`, icon: 'add', action: onAddHere }] : []),
                { label: 'Add to Calendar...', icon: 'calendar', action: onAddToCalendar },
            ]},
            { options: [
                { label: 'Delete Event', icon: 'delete', color: colors?.red, action: onDelete },
            ]},
        ];

        openMenu('unclaimed-event-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections,
        });
    }, [event, calendar, colors, onAddToThisCalendar]);

    return (
        <Row
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onContextMenu={onContextMenu}
            style={{
                borderRadius: 5,
                background: colors?.bg2,
                overflow: 'hidden',
                flexShrink: 0,
                opacity: 0.75,
                border: `1px dashed ${colors?.text_dark}44`,
            }}
        >
            <div style={{ width: 5, alignSelf: 'stretch', flexShrink: 0, background: color || colors?.bg3, opacity: 0.5 }} />
            <Row
                className="transition"
                style={{
                    flexGrow: 1,
                    background: hover ? colors?.bg3 : colors?.bg2,
                    padding: '5px',
                    gap: 5,
                    alignItems: 'center',
                    color: hover ? colors?.text : colors?.text_dark,
                    cursor: 'pointer',
                }}
                onClick={() => useStateStore.getState().update({ openedId: event.id })}
            >
                <Icon value={event?.subtype || event?.type || 'event'} selected={hover} fillOnHover={true} size="1.2em" color={color} hvColor={color} />
                <div style={{
                    fontWeight: 'normal',
                    color: hover ? colors?.text : colors?.text_dark,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flexGrow: 1,
                }}>
                    {event?.name || 'Unnamed'}
                </div>
                <Icon value="add" size="1em" title={`Add to ${calendar?.name || 'calendar'}`}
                    hvBg={colors?.bg3} style={{ padding: 2, borderRadius: 3, flexShrink: 0 }}
                    onClick={(e) => { e.stopPropagation(); onAddToThisCalendar(); }} />
            </Row>
        </Row>
    );
};
