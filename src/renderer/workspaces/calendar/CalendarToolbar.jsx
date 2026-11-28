import React, { useCallback, useMemo } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { useStateStore } from "../../stores/useStateStore";
import { capitalize, ID } from "../../utils/helpers";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { Input } from "../../common/input";
import { useMenuStore } from "../../stores/useMenuStore";
import { monthDaysWithAdjustments } from "./utils/structure";
import { DateControls } from "./utils/DateControls";
import { CALENDAR_TEMPLATES } from "./utils/calendarTemplates";



const EMPTY_OBJECT = Object.freeze({
    day: 1,
    month: 0,
    year: 0
});



export const CalendarToolbar = React.memo(function CalendarToolbar({ calendar, calendarPanel, calendarView, layoutIndex, colors, displayMode, showDocuments }) {
    const updateLayout = useStateStore((s) => s.updateLayout);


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



    const createFromTemplate = useCallback((template) => {
        const id = ID();
        const data = template.build();
        const createEntity = useEntitiesStore.getState().create;
        createEntity({ id, name: template.label, type: 'calendar', data });
        updateLayout(layoutIndex, { calendarId: id, calendarPanel: 'controls' });
    }, [layoutIndex, updateLayout]);


    const openTemplatesMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('calendar-templates-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [{
                options: CALENDAR_TEMPLATES.map((t) => ({
                    label: t.label,
                    icon: t.icon,
                    description: t.description,
                    action: () => {
                        createFromTemplate(t);
                        closeMenu('calendar-templates-menu');
                        closeMenu('custom-menu');
                    }
                }))
            }]
        });
    }, [createFromTemplate]);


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
                    { label: 'Templates', icon: 'calendar', icon2: 'right', action2: openTemplatesMenu },
                ]}
            ]
        });
    }, [createNewCalendar, openTemplatesMenu, colors]);



    const openViewOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        e.stopPropagation();

        const viewOptions = [
            { label: 'Month View', value: 'month' },
            { label: 'Year View', value: 'year' }
        ];

        openMenu('calendar-view-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            collection: viewOptions,
            onSelect: (item) => {
                updateLayout(layoutIndex, { calendarView: item.value });
            }
        });
    }, [layoutIndex, updateLayout]);

    const openDisplayModeOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        e.stopPropagation();

        const viewOptions = [
            { label: 'Normal', value: 'normal' },
            { label: 'Compact', value: 'compact' },
            { label: 'Dense', value: 'dense' }
        ];

        openMenu('calendar-display-mode-menu', {
            type: 'selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            collection: viewOptions,
            onSelect: (item) => {
                updateLayout(layoutIndex, { calendarDisplayMode: item.value });
            }
        });
    }, [layoutIndex, updateLayout]);


    const toggleControls = useCallback(() => {
        updateLayout(layoutIndex, { calendarPanel: calendarPanel === 'controls' ? null : 'controls' });
    }, [updateLayout, layoutIndex, calendarPanel]);

    const toggleEvents = useCallback(() => {
        updateLayout(layoutIndex, { calendarPanel: calendarPanel === 'events' ? null : 'events' });
    }, [updateLayout, layoutIndex, calendarPanel]);


    const updateCalendarName = useCallback((newName) => {
        useEntitiesStore.getState().update(calendar?.id, { name: newName });
    }, [calendar?.id]);


    return <Column style={{overflow: 'hidden', flexShrink: 0, fontSize: '0.9em', borderBottom: `2px solid ${colors?.bg1}`}}>
        <Row style={{margin: 5, overflow: 'auto hidden', flexShrink: 0, gap: 5}}>
            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                <Icon value='options' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} onClick={openOptions} />
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                
                {!calendar && <>
                    <Icon value='down' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={calendarPanel === 'down'} 
                        onClick={selectCalendar} />
                </>}

                

                {calendar && <>
                    <Icon value='calendar' label={calendar?.name} iconSize='1.4em' style={{padding: '5px 10px 5px 5px'}} hvBg={colors?.bg3} fillOnHover={true} 
                        onClick={selectCalendar} onUpdateLabel={updateCalendarName} filledIcon={true} color={colors?.green} />                    
                </>}
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                <Icon value='down' flip={true} label={capitalize(calendarView || 'month')} style={{padding: 5}} hvBg={colors?.bg3} onClick={openViewOptions} />

                {calendarView === 'year' && <>
                    <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                    <Icon value='down' flip={true} label={capitalize(displayMode || 'normal')} style={{padding: 5}} hvBg={colors?.bg3} onClick={openDisplayModeOptions} />
                </>}


            </Row>


            {calendar && <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                <Icon value='controls' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={calendarPanel === 'controls'} onClick={toggleControls} />
                <Icon value='events' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={calendarPanel === 'events'} onClick={toggleEvents} />
                <div style={{height: '100%', borderRight: `2px solid ${colors?.bg}`}} />
                <Icon value='document' size='1.2em' style={{padding: 5}} hvBg={colors?.bg3} selected={showDocuments}
                    title='Show/hide documents'
                    onClick={() => updateLayout(layoutIndex, { showDocuments: !showDocuments })} />
            </Row>}

            <GSpacer />

            <DateControls 
                calendar={calendar} 
                colors={colors} 
                layoutIndex={layoutIndex}
            />
        </Row>
    </Column>
});


