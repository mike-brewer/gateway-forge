import { useCallback, useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { useStateStore } from "../../stores/useStateStore";
import { capitalize, ID } from "../../utils/helpers";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { monthDaysWithAdjustments, toAbsoluteDate } from "../calendar/utils/structure";
import { DateControls } from "../calendar/utils/DateControls";



const EMPTY_OBJECT = Object.freeze({
    day: 1,
    month: 0,
    year: 0
});



const VIEW_OPTIONS = [
    { label: 'Normal',  value: 'normal',  description: 'Full bars with name and dates' },
    { label: 'Compact', value: 'compact', description: 'Smaller bars, name only' },
    { label: 'Dense',   value: 'dense',   description: 'Tiny pills, no labels' },
];

export const TimelineToolbar = ({ showEras, showDocuments, calendar, timelineView, timelinePanel, eventView = 'normal', layoutIndex, colors, timelineSelectedId, timelineSelectedType, timelineActiveGroups = [] }) => {
    const updateLayout  = useStateStore((s) => s.updateLayout);
    const dateState     = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date);
    const storedStart   = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.viewStartAbs ?? null);
    const storedEnd     = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.viewEndAbs   ?? null);

    const jumpToDate = useCallback(() => {
        if (!calendar || !dateState) return;
        const currentAbs = toAbsoluteDate(calendar, {
            day:  dateState.day  ?? 1,
            ...(dateState.intercalaryId
                ? { intercalaryId: dateState.intercalaryId }
                : { month: dateState.month ?? 0 }
            ),
            year: dateState.year ?? 0,
        });
        const span = (storedStart != null && storedEnd != null) ? storedEnd - storedStart : 365;
        updateLayout(layoutIndex, {
            viewStartAbs: currentAbs - span / 2,
            viewEndAbs:   currentAbs + span / 2,
        });
    }, [calendar, dateState, storedStart, storedEnd, layoutIndex, updateLayout]);


    const createNewCalendar = useCallback(() => {
        const id = ID();
        let newEntData = {
            id,
            name: 'Unknown Calendar',
            type: 'calendar',
            data: {
                startYear: 0,
                endYear: 10000,
                useYearZero: true,
                secondsInMinute: 60,
                minutesInHour: 60,
                hoursInDay: 24,
                months: [],
                intercalary: [],
                weeks: [],
                seasons: [],
                eras: [],
                cycles: []
            }
        };

        const createEntity = useEntitiesStore.getState().create;
        createEntity(newEntData);
        updateLayout(layoutIndex, { calendarId: id, calendarPanel: 'controls' });
    }, [layoutIndex, updateLayout]);



    const selectCalendar = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        var calendars = useEntitiesStore.getState().byType['calendar'] || [];
        calendars = calendars.filter((c) => !c.deleted_at);
        openMenu('calendar-select-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            collection: calendars.map((c) => ({ label: c.name, value: c.id })),
            onSelect: (item) => {
                updateLayout(layoutIndex, { calendarId: item.value });
            }
        });
    }, [layoutIndex, updateLayout]);



    const openViewPicker = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('timeline-view-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: VIEW_OPTIONS.map((o) => ({ label: o.label, value: o.value })),
            onSelect: (item) => updateLayout(layoutIndex, { eventView: item.value }),
        });
    }, [layoutIndex, updateLayout]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'New Calendar', icon: 'add_calendar', action: () => {
                        createNewCalendar();
                        closeMenu('custom-menu');
                    }},
                ]}
            ]
        });
    }, [createNewCalendar, colors]);


    const selectView = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        // the views are "scald" or "chronology"


        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Scaled View', value: 'scaled', selected: timelineView === 'scaled', action: () => {
                        updateLayout(layoutIndex, { timelineView: 'scaled' });
                        closeMenu('custom-menu');
                    }},
                    { label: 'Chronology View', value: 'chronology', selected: timelineView === 'chronology', action: () => {
                        updateLayout(layoutIndex, { timelineView: 'chronology' });
                        closeMenu('custom-menu');
                    }},
                ]}
            ]
        });
    }, [updateLayout, layoutIndex, timelineView]);


    return <Column style={{flexShrink: 0, fontSize: '0.9em', borderBottom: `2px solid ${colors?.bg1}`}}>
        <Row style={{margin: 5, overflow: 'auto hidden', flexShrink: 0, gap: 5}}>
            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                <Icon value='options' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} onClick={openOptions} />
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                

                {!calendar && <>
                    <Icon value='down' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} 
                        onClick={selectCalendar} />
                </>}

                

                {calendar && <>

                    <Icon value='calendar' iconSize='1.4em' label={calendar?.name} style={{padding: '5px 10px 5px 5px'}} hvBg={colors?.bg3} fillOnHover={true} 
                        onClick={selectCalendar} />

                </>}
                
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                
                <Icon value='controls' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} 
                    selected={timelinePanel === 'controls'}
                    onClick={() => updateLayout(layoutIndex, { timelinePanel: timelinePanel === 'controls' ? null : 'controls' })}  />

                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                
                <Icon value='down' flip={true} style={{padding: 5}} hvBg={colors?.bg3} 
                    label={capitalize(timelineView || 'scaled')}
                    onClick={selectView}  />
            </Row>

            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                
                <Icon value='era' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} 
                    selected={showEras}
                    onClick={() => updateLayout(layoutIndex, { showTimelineEras: !showEras })}  />
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />

                <Icon value='document' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3}
                    selected={showDocuments}
                    title='Show/hide documents'
                    onClick={() => updateLayout(layoutIndex, { showDocuments: !showDocuments })}  />

            </Row>

            <GSpacer />

            {calendar && <>
                <Icon value='focus' size='1.2em' style={{padding: 5, borderRadius: 5}} bg={colors?.bg2} hvBg={colors?.bg3} title='Jump to current date'
                    onClick={jumpToDate} />
            </>}
            <DateControls 
                calendar={calendar} 
                colors={colors} 
                layoutIndex={layoutIndex}
            />
        </Row>



        

        {timelinePanel === 'controls' && <TimelineControls 
            calendar={calendar} 
            layoutIndex={layoutIndex} 
            colors={colors} 
            eventView={eventView}
            selectEventView={openViewPicker}
            activeGroups={timelineActiveGroups}
        />}

        {false && timelineSelectedId && (
            <SelectedGroups
                timelineSelectedId={timelineSelectedId}
                timelineSelectedType={timelineSelectedType}
                calendar={calendar}
                colors={colors}
                layoutIndex={layoutIndex}
            />
        )}
    </Column>
};








// ── Selected Item Group Tags ─────────────────────────────────────────────────
const SelectedGroups = ({ timelineSelectedId, timelineSelectedType, calendar, colors, layoutIndex }) => {
    const allIds            = useEntitiesStore((s) => s.allIds);
    const byId              = useEntitiesStore((s) => s.byId);
    const selectedEntityRaw = useEntitiesStore((s) => s.byId?.[timelineSelectedId]);

    const selectedEntity = timelineSelectedType === 'event' ? selectedEntityRaw : null;
    const selectedEra    = useMemo(() =>
        timelineSelectedType === 'era'
            ? (calendar?.data?.eras?.find((e) => e.id === timelineSelectedId) ?? null)
            : null,
        [timelineSelectedType, timelineSelectedId, calendar]
    );

    const currentGroups = useMemo(() => {
        if (timelineSelectedType === 'event') return selectedEntity?.data?.eventGroups ?? [];
        if (timelineSelectedType === 'era')   return selectedEra?.eventGroups ?? [];
        return [];
    }, [timelineSelectedType, selectedEntity, selectedEra]);

    // Collect all group names that exist anywhere in the project
    const allGroupNames = useMemo(() => {
        const set = new Set();
        for (const id of (allIds || [])) {
            const ent = byId?.[id];
            if (!ent || ent.deleted_at) continue;
            for (const g of (ent.data?.eventGroups ?? [])) {
                if (typeof g === 'string' && g.trim()) set.add(g.trim());
            }
            if (ent.type === 'calendar') {
                for (const era of (ent.data?.eras ?? [])) {
                    for (const g of (era.eventGroups ?? [])) {
                        if (typeof g === 'string' && g.trim()) set.add(g.trim());
                    }
                }
            }
        }
        return [...set].sort();
    }, [allIds, byId]);

    const applyGroups = useCallback((groups) => {
        if (timelineSelectedType === 'event' && selectedEntity) {
            useEntitiesStore.getState().update(timelineSelectedId, {
                data: { ...selectedEntity.data, eventGroups: groups }
            });
        } else if (timelineSelectedType === 'era' && calendar && selectedEra) {
            const eras = (calendar.data?.eras || []).map((e) =>
                e.id === timelineSelectedId ? { ...e, eventGroups: groups } : e
            );
            useEntitiesStore.getState().update(calendar.id, {
                data: { ...(calendar.data || {}), eras }
            });
        }
    }, [timelineSelectedType, timelineSelectedId, selectedEntity, selectedEra, calendar]);

    const assignGroup = useCallback((groupName) => {
        const name = groupName.trim();
        if (!name || currentGroups.includes(name)) return;
        applyGroups([...currentGroups, name]);
    }, [currentGroups, applyGroups]);

    const removeGroup = useCallback((groupName) => {
        applyGroups(currentGroups.filter((g) => g !== groupName));
    }, [currentGroups, applyGroups]);

    const selectedName = timelineSelectedType === 'event'
        ? (selectedEntity?.name ?? 'Event')
        : (selectedEra?.name ?? 'Era');

    return <Row style={{ margin: '0px 5px 5px 5px', background: colors?.bg2, borderRadius: 5, gap: 6, alignItems: 'center', flexShrink: 0, position: 'relative', flexWrap: 'wrap', overflow: 'hidden' }}>

        {/* selected item icon + name */}
        <Icon value={timelineSelectedType === 'era' ? 'era' : 'event'} size='1em' selected={true} style={{ flexShrink: 0, padding: 5 }} />
        <div style={{ fontSize: '0.82em', color: colors?.text_dark, whiteSpace: 'nowrap', flexShrink: 0, padding: '5px 5px 5px 0px' }}>
            {selectedName}
        </div>
        <div style={{ borderRight: `2px solid ${colors?.bg}`, alignSelf: 'stretch', flexShrink: 0, margin: '0 2px' }} />

        {/* current group chips */}
        {currentGroups.map((g) => (
            <Row key={g} style={{ alignItems: 'center', gap: 3, background: colors?.bg3, borderRadius: 10, padding: '1px 6px 1px 8px', flexShrink: 0 }}>
                <div style={{ fontSize: '0.8em', color: colors?.text }}>{g}</div>
                <Icon value='close' size='0.7em' hvColor={colors?.red} style={{ cursor: 'pointer', marginLeft: 2 }}
                    onClick={() => removeGroup(g)} />
            </Row>
        ))}

        {/* add group button */}
        <Icon value='add' size='1em' style={{ padding: '2px 4px', borderRadius: 4, flexShrink: 0 }}
            hvBg={colors?.bg3}
            onClick={(e) => {
                const openMenu = useMenuStore.getState().openRoot;
                openMenu('timeline-group-picker', {
                    type: 'timeline-group-menu',
                    position: { x: e.clientX, y: e.clientY },
                    allGroups: allGroupNames,
                    currentGroups,
                    onAssign: assignGroup,
                });
            }}
        />

        <GSpacer />

        {/* deselect button */}
        <Icon value='close' size='0.9em' color={colors?.red} hvColor={colors?.red} hvBg={colors?.bg3} style={{ cursor: 'pointer', flexShrink: 0, borderLeft: `2px solid ${colors?.bg}`, padding: 5 }} title='Deselect'
            onClick={() => useStateStore.getState().updateLayout(layoutIndex, { timelineSelectedId: null, timelineSelectedType: null })} />
    </Row>
};


const TimelineControls = ({ calendar, layoutIndex, colors, selectEventView, eventView, activeGroups = [] }) => {
    const allIds       = useEntitiesStore((s) => s.allIds);
    const byId         = useEntitiesStore((s) => s.byId);
    const updateLayout = useStateStore((s) => s.updateLayout);

    // Derive all group names that exist anywhere in the project
    const allGroupNames = useMemo(() => {
        const set = new Set();
        for (const id of (allIds || [])) {
            const ent = byId?.[id];
            if (!ent || ent.deleted_at) continue;
            for (const g of (ent.data?.eventGroups ?? [])) {
                if (typeof g === 'string' && g.trim()) set.add(g.trim());
            }
            if (ent.type === 'calendar') {
                for (const era of (ent.data?.eras ?? [])) {
                    for (const g of (era.eventGroups ?? [])) {
                        if (typeof g === 'string' && g.trim()) set.add(g.trim());
                    }
                }
            }
        }
        return [...set].sort();
    }, [allIds, byId]);

    const addGroupFilter = useCallback((groupName) => {
        if (activeGroups.includes(groupName)) return;
        updateLayout(layoutIndex, { timelineActiveGroups: [...activeGroups, groupName] });
    }, [activeGroups, layoutIndex, updateLayout]);

    const removeGroupFilter = useCallback((groupName) => {
        updateLayout(layoutIndex, { timelineActiveGroups: activeGroups.filter((g) => g !== groupName) });
    }, [activeGroups, layoutIndex, updateLayout]);

    const openGroupPicker = useCallback((e) => {
        const available = allGroupNames.filter((g) => !activeGroups.includes(g));
        if (!available.length) return;
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('timeline-filter-group-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: available.map((g) => ({ label: g, value: g })),
            onSelect: (item) => addGroupFilter(item.value),
        });
    }, [allGroupNames, activeGroups, addGroupFilter]);

    const available = allGroupNames.filter((g) => !activeGroups.includes(g));

    return <Row style={{ borderRadius: 5, background: colors?.bg2, margin: '0px 5px 5px 5px', overflow: 'hidden', alignItems: 'center', flexWrap: 'wrap' }}>
        {/* Event view picker */}
        <Icon value='down' flip={true} label={capitalize(eventView || 'normal')} style={{ padding: 5, borderRight: `2px solid ${colors?.bg}` }} hvBg={colors?.bg3}
            onClick={selectEventView} />


        {/* Group filter label */}
        <div style={{ fontSize: '0.78em', color: colors?.text_dark, padding: '0 6px 0 8px', whiteSpace: 'nowrap', flexShrink: 0 }}>Filter by group:</div>

        {/* Active filter chips */}
        {activeGroups.map((g) => (
            <Row key={g} style={{ alignItems: 'center', gap: 3, background: colors?.bg3, borderRadius: 10, padding: '1px 6px 1px 8px', margin: '3px 2px', flexShrink: 0 }}>
                <div style={{ fontSize: '0.8em', color: colors?.text }}>{g}</div>
                <Icon value='close' size='0.7em' hvColor={colors?.red} style={{ cursor: 'pointer', marginLeft: 2 }}
                    onClick={() => removeGroupFilter(g)} />
            </Row>
        ))}

        {/* Add filter chip button — only shown when there are unselected groups */}
        {available.length > 0 && (
            <Icon value='add' size='1em' style={{ padding: '2px 4px', borderRadius: 4, flexShrink: 0, margin: '3px 2px' }}
                hvBg={colors?.bg3}
                onClick={openGroupPicker}
            />
        )}
    </Row>
};