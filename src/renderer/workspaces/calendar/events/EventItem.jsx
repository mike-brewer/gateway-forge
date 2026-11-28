import { useCallback, useMemo, useRef, useState } from "react";
import { useMentionResolver, useMentionsOnSectionsChange } from "../../editor/utils/mention";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { ParagraphSection } from "../../editor/sections/ParagraphSection";
import { useGetEntityColor } from "../../../utils/hooks/useColorManagement";
import { capitalize, ID } from "../../../utils/helpers";
import { ColorInput, DateInput, Input, TimeInput } from "../../../common/input";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { useSelectEntity } from "../../../utils/hooks/useSelection";
import { useRelationsStore } from "../../../stores/useRelationsStore";
import { toUniversalAbs, fromUniversalAbs } from "../utils/structure";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useDocumentsStore } from "../../../stores/useDocumentsStore";



const STATIC_ARRAY = Object.freeze([]);


export const EventItem = ({ event, colors, calendar, onEdit }) => {
    // ── Document items get a simplified renderer ──
    

    const getEntityColor = useGetEntityColor(colors);
    const [hover, setHover] = useState(false);
    const [open, setOpen] = useState(false);
    const [renaming, setRenaming] = useState(false);


    const openStartMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();


        const onClear = () => {
            closeMenu('custom-menu');

            let updateEntity = useEntitiesStore.getState().update;
            updateEntity(event.id, {
                data: {
                    ...event.data,
                    calendarIds: (event.data?.calendarIds || []).filter((id) => id !== calendar.id),
                    start: null,
                    end: null
                }
            });
        };




        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Clear Start + End', icon: 'remove', color: colors?.red, action: onClear }
                ]}
            ]
        });
    }, [event?.id, event?.data, colors]);

    const openEndMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();


        const onClear = () => {
            closeMenu('custom-menu');

            let updateEntity = useEntitiesStore.getState().update;
            updateEntity(event.id, {
                data: {
                    ...event.data,
                    end: null
                }
            });
        };




        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Clear End', icon: 'remove', color: colors?.red, action: onClear }
                ]}
            ]
        });
    }, [event?.id, event?.data, colors]);

    const addEndDate = useCallback(() => {
        let updateEntity = useEntitiesStore.getState().update;
        // Derive the calendar-local date from the start's universal abs
        const startLocal = event.data?.start?.abs != null
            ? fromUniversalAbs(calendar, event.data.start.abs)
            : { day: event.data?.start?.day ?? 1, month: event.data?.start?.month ?? 0, year: event.data?.start?.year ?? 0 };
        const endDate = {
            type: 'date',
            day: startLocal.day ?? 1,
            ...(startLocal.intercalaryId
                ? { intercalaryId: startLocal.intercalaryId }
                : { month: startLocal.month ?? 0 }
            ),
            year: startLocal.year ?? 0,
            abs: event.data?.start?.abs ?? toUniversalAbs(calendar, startLocal)
        };
        updateEntity(event.id, {
            data: {
                ...event.data,
                end: endDate
            }
        });
    }, [event?.id, event?.data, calendar]);

    const openEventOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        const onProperties = () => {
            closeMenu('event-item-menu');
            useStateStore.getState().update({ openedId: event.id });
        };

        const handleEdit = () => {
            closeMenu('event-item-menu');
            onEdit?.(event.id);
        };

        const onRemove = () => {
            closeMenu('event-item-menu');
            const entity = useEntitiesStore.getState().byId[event.id];
            const existingIds = entity?.data?.calendarIds || [];
            const filteredIds = calendar?.id ? existingIds.filter(id => id !== calendar.id) : existingIds;
            useEntitiesStore.getState().update(event.id, {
                data: {
                    ...entity?.data,
                    calendarIds: filteredIds,
                    start: null,
                    end: null,
                },
            });
        };

        const onDelete = () => {
            closeMenu('event-item-menu');
            openMenu('delete-entity', {
                type: 'delete-entity-menu',
                position: { x: e.clientX, y: e.clientY },
                entity: event,
            });
        };

        const onAddToCalendar = () => {
            closeMenu('event-item-menu');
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

        openMenu('event-item-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Edit', icon: 'edit', action: handleEdit },
                ]},
                { bottomBorder: true, options: [
                    { label: 'Properties', icon: 'info', action: onProperties },
                    { label: 'Add to Calendar', icon: 'calendar', action: onAddToCalendar },
                ]},
                { options: [
                    { label: 'Remove from Calendar', icon: 'remove', action: onRemove },
                    { label: 'Delete Event', icon: 'delete', color: colors?.red, action: onDelete },
                ]},
            ],
        });
    }, [event, calendar, colors, onEdit]);




    const onUpdateStartDate = useCallback((patch) => {
        let updateEntity = useEntitiesStore.getState().update;
        let newDate = { ...event.data?.start, ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 })
        });

        const updatedData = {
            ...event.data,
            start: {
                ...newDate,
                abs: newAbs
            }
        };

        // If start moves after end, remove end date
        if (event.data?.end && newAbs != null) {
            const endAbs = event.data.end.abs;
            if (endAbs != null && newAbs > endAbs) {
                updatedData.end = null;
            }
        }

        updateEntity(event.id, { data: updatedData });
    }, [event?.id, event?.data, calendar]);

    const onUpdateEndDate = useCallback((patch) => {
        let updateEntity = useEntitiesStore.getState().update;
        let newDate = { ...event.data?.end, ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 })
        });

        // If end moves before start, remove end date instead
        if (event.data?.start && newAbs != null) {
            const startAbs = event.data.start.abs;
            if (startAbs != null && newAbs < startAbs) {
                updateEntity(event.id, {
                    data: { ...event.data, end: null }
                });
                return;
            }
        }

        updateEntity(event.id, {    
            data: {
                ...event.data,
                end: {
                    ...newDate,
                    abs: newAbs
                }
            }
        });
    }, [event?.id, event?.data, calendar]);  
    
    
    const updateEventName = useCallback((newName) => {
        let updateEntity = useEntitiesStore.getState().update;
        updateEntity(event.id, {
            name: newName
        });
        setRenaming(false);
     }, [event?.id]);



    const updateColor = useCallback((value) => {
        const store = useEntitiesStore.getState();
        const current = store.byId?.[event.id] ?? event;
        store.update(event.id, {
            data: {
                ...(current.data || {}),
                color: value
            }
        });
    }, [event.id]);
     
     
    const color = useMemo(() => {
        return getEntityColor(event);
    }, [event?.data?.color, colors?.text_dark]);

    // Derive display values from universal abs so cross-calendar events render correctly
    const startDisplay = useMemo(() => {
        const s = event?.data?.start;
        if (!s) return null;
        if (s.abs != null) {
            const local = fromUniversalAbs(calendar, s.abs);
            return { ...s, ...local };
        }
        return s;
    }, [event?.data?.start, calendar]);

    const endDisplay = useMemo(() => {
        const e = event?.data?.end;
        if (!e) return null;
        if (e.abs != null) {
            const local = fromUniversalAbs(calendar, e.abs);
            return { ...e, ...local };
        }
        return e;
    }, [event?.data?.end, calendar]);


    if (event._sourceType === 'document') {
        return <DocumentEventItem event={event} colors={colors} calendar={calendar} />;
    }

    return <Row style={{borderRadius: 5, background: colors?.bg2, overflow: 'hidden', flexShrink: 0}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <div style={{width: 5, alignSelf: 'stretch', flexShrink: 0, background: color || colors?.bg3}} />
        <Column style={{flexGrow: 1, overflow: 'hidden'}}>
            <Row className='transition' style={{background: (hover || open) ? colors?.bg3 : colors?.bg2, padding: '5px', gap: 5, alignItems: 'center', color: (hover || open) ? colors?.text : colors?.text_dark, cursor: 'pointer'}} onClick={() => setOpen((o) => !o)}>
                <Icon value={event?.subtype || event?.type || 'event'} selected={hover || open} fillOnHover={true} size='1.2em' color={color} hvColor={color} />
                {renaming
                    ? <Input autoFocus={true} value={event?.name || ''} onBlur={updateEventName} colors={colors} style={{border: 'none', background: colors?.bg1, fontWeight: 'bold', color: (hover || open) ? colors?.text : colors?.text_dark}} 
                    blurOnEnter={true} />
                    : <div style={{fontWeight: open ? 'bold' : 'normal', color: (hover || open) ? colors?.text : colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}} onContextMenu={() => setRenaming(true)}>{event?.name || 'Unnamed'}</div>
                }
                <GSpacer />
                <ColorInput value={color || ''} onBlur={updateColor} onSelect={updateColor} style={{borderRadius: 5, border: `1px solid ${colors?.bg3}`}} width={15} height={15} />
                <Icon value='options' size='1.2em' onClick={openEventOptions} />
            </Row>
            
            {open && <>
                <Description entity={event} colors={colors} />
                <Column style={{padding: '5px', gap: 5, overflow: 'hidden'}}>
                    <Column style={{gap: 2, overflow: 'hidden'}}>
                        <Row style={{alignItems: 'center', gap: 5}}>
                            <Icon value='start' size='1.1em' selected={true} fillOnHover={true} />
                            <div style={{color: colors?.text}}>Start</div>
                            <GSpacer />

                            <div>{capitalize(event?.data?.start?.type)}</div>
                            <Icon value='options' size='1.1em' onClick={openStartMenu} />
                        </Row>
                        
                        <DateInput value={startDisplay} onUpdate={onUpdateStartDate} colors={colors} calendar={calendar} />
                        <TimeInput value={startDisplay} onUpdate={onUpdateStartDate} colors={colors} calendar={calendar} />
                    </Column>
                    <Column style={{gap: 2, overflow: 'hidden'}}>
                        <Row style={{alignItems: 'center', gap: 5}}>
                            <Icon value='end' size='1.1em' selected={true} fillOnHover={true} />
                            <div style={{color: colors?.text}}>End</div>
                            <GSpacer />


                            {!event?.data?.end && <Icon value='add' size="1.1em" onClick={addEndDate} />}

                            {event?.data?.end && <>
                                <div>{capitalize(event?.data?.end?.type)}</div>
                                <Icon value='options' size='1.1em' onClick={openEndMenu} />
                            </>}
                        </Row>
                        
                        {event?.data?.end && <>
                            <DateInput value={endDisplay} onUpdate={onUpdateEndDate} colors={colors} calendar={calendar} />
                            <TimeInput value={endDisplay} onUpdate={onUpdateEndDate} colors={colors} calendar={calendar} />
                        </>}
                        
                    </Column>
                    <EventLocations event={event} colors={colors} />
                    <EventParticipants event={event} colors={colors} />
                </Column>
            </>}
        </Column>
    </Row>
};


// ── Document item in the event sidebar ───────────────────────────────────────
const DocumentEventItem = ({ event, colors, calendar }) => {
    const getEntityColor = useGetEntityColor(colors);
    const [hover, setHover] = useState(false);
    const [open, setOpen] = useState(false);

    const color = useMemo(() => getEntityColor(event), [event?.data?.color, colors?.text_dark]);

    const startDisplay = useMemo(() => {
        const s = event?.data?.start;
        if (!s) return null;
        if (s.abs != null && calendar) {
            const local = fromUniversalAbs(calendar, s.abs);
            return { ...s, ...local };
        }
        return s;
    }, [event?.data?.start, calendar]);

    const endDisplay = useMemo(() => {
        const e = event?.data?.end;
        if (!e) return null;
        if (e.abs != null && calendar) {
            const local = fromUniversalAbs(calendar, e.abs);
            return { ...e, ...local };
        }
        return e;
    }, [event?.data?.end, calendar]);

    const onUpdateStartDate = useCallback((patch) => {
        const docStore = useDocumentsStore.getState();
        const doc = docStore.byId?.[event._docId];
        if (!doc) return;
        const newDate = { ...(doc.data?.start || {}), ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 })
        });
        const updatedData = { ...(doc.data || {}), start: { ...newDate, abs: newAbs } };
        if (doc.data?.end && newAbs != null) {
            if (doc.data.end.abs != null && newAbs > doc.data.end.abs) updatedData.end = null;
        }
        docStore.update(event._docId, { data: updatedData });
    }, [event?._docId, event?.data, calendar]);

    const onUpdateEndDate = useCallback((patch) => {
        const docStore = useDocumentsStore.getState();
        const doc = docStore.byId?.[event._docId];
        if (!doc) return;
        const newDate = { ...(doc.data?.end || {}), ...patch };
        const newAbs = toUniversalAbs(calendar, {
            ...newDate,
            ...(newDate.intercalaryId ? {} : { month: newDate.month ?? 0 })
        });
        if (doc.data?.start && newAbs != null) {
            if (doc.data.start.abs != null && newAbs < doc.data.start.abs) {
                docStore.update(event._docId, { data: { ...(doc.data || {}), end: null } });
                return;
            }
        }
        docStore.update(event._docId, { data: { ...(doc.data || {}), end: { ...newDate, abs: newAbs } } });
    }, [event?._docId, event?.data, calendar]);

    const addEndDate = useCallback(() => {
        const docStore = useDocumentsStore.getState();
        const doc = docStore.byId?.[event._docId];
        if (!doc || !calendar) return;
        const startLocal = doc.data?.start?.abs != null
            ? fromUniversalAbs(calendar, doc.data.start.abs)
            : { day: 1, month: 0, year: 0 };
        const endDate = {
            type: 'date',
            day: startLocal.day ?? 1,
            ...(startLocal.intercalaryId ? { intercalaryId: startLocal.intercalaryId } : { month: startLocal.month ?? 0 }),
            year: startLocal.year ?? 0,
            abs: doc.data?.start?.abs ?? toUniversalAbs(calendar, startLocal),
        };
        docStore.update(event._docId, { data: { ...(doc.data || {}), end: endDate } });
    }, [event?._docId, calendar]);

    const openDocOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onProperties = () => {
            closeMenu('event-item-menu');
            if (event._parentId) useStateStore.getState().update({ openedId: event._parentId });
        };
        const onClearDates = () => {
            closeMenu('event-item-menu');
            const docStore = useDocumentsStore.getState();
            const doc = docStore.byId?.[event._docId];
            if (doc) docStore.update(event._docId, { data: { ...(doc.data || {}), start: null, end: null } });
        };

        openMenu('event-item-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Properties', icon: 'info', action: onProperties },
                ]},
                { options: [
                    { label: 'Clear Dates', icon: 'remove', color: colors?.red, action: onClearDates },
                ]},
            ],
        });
    }, [event, colors]);

    const openStartMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [{ label: 'Clear Start + End', icon: 'remove', color: colors?.red, action: () => {
                closeMenu('custom-menu');
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[event._docId];
                if (doc) docStore.update(event._docId, { data: { ...(doc.data || {}), start: null, end: null } });
            }}]}],
        });
    }, [event, colors]);

    const openEndMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [{ label: 'Clear End', icon: 'remove', color: colors?.red, action: () => {
                closeMenu('custom-menu');
                const docStore = useDocumentsStore.getState();
                const doc = docStore.byId?.[event._docId];
                if (doc) docStore.update(event._docId, { data: { ...(doc.data || {}), end: null } });
            }}]}],
        });
    }, [event, colors]);

    return <Row style={{borderRadius: 5, background: colors?.bg2, overflow: 'hidden', flexShrink: 0, border: `1px dashed ${color}44`}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
        <div style={{width: 5, alignSelf: 'stretch', flexShrink: 0,
            background: color || colors?.bg3,
        }} />
        <Column style={{flexGrow: 1, overflow: 'hidden'}}>
            <Row className='transition' style={{background: (hover || open) ? colors?.bg3 : colors?.bg2, padding: '5px', gap: 5, alignItems: 'center', color: (hover || open) ? colors?.text : colors?.text_dark, cursor: 'pointer'}} onClick={() => setOpen((o) => !o)}>
                <Icon value='document' selected={hover || open} fillOnHover={true} size='1.2em' color={color} hvColor={color} />
                <Column style={{overflow: 'hidden', gap: 0}}>
                    <div style={{fontWeight: open ? 'bold' : 'normal', fontStyle: 'italic', color: (hover || open) ? colors?.text : colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                        {event.name || 'Untitled Document'}
                    </div>
                    {event._parentName && (
                        <div style={{fontSize: '0.75em', color: colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>
                            {event._parentName}
                        </div>
                    )}
                </Column>
                <GSpacer />
                <Icon value='options' size='1.2em' onClick={openDocOptions} />
            </Row>

            {open && (
                <Column style={{padding: '5px', gap: 5, overflow: 'hidden'}}>
                    <Column style={{gap: 2, overflow: 'hidden'}}>
                        <Row style={{alignItems: 'center', gap: 5}}>
                            <Icon value='start' size='1.1em' selected={true} fillOnHover={true} />
                            <div style={{color: colors?.text}}>Start</div>
                            <GSpacer />
                            <Icon value='options' size='1.1em' onClick={openStartMenu} />
                        </Row>
                        <DateInput value={startDisplay} onUpdate={onUpdateStartDate} colors={colors} calendar={calendar} />
                    </Column>
                    <Column style={{gap: 2, overflow: 'hidden'}}>
                        <Row style={{alignItems: 'center', gap: 5}}>
                            <Icon value='end' size='1.1em' selected={true} fillOnHover={true} />
                            <div style={{color: colors?.text}}>End</div>
                            <GSpacer />
                            {!event?.data?.end && <Icon value='add' size="1.1em" onClick={addEndDate} />}
                            {event?.data?.end && <Icon value='options' size='1.1em' onClick={openEndMenu} />}
                        </Row>
                        {event?.data?.end && (
                            <DateInput value={endDisplay} onUpdate={onUpdateEndDate} colors={colors} calendar={calendar} />
                        )}
                    </Column>
                </Column>
            )}
        </Column>
    </Row>
};



const Description = ({ entity, colors }) => {
    const descRef = useRef(null);
    const getEntityColor = useGetEntityColor(colors);

    const description = useMemo(() => {
        return entity.data?.description || '';
    }, [entity]);


    const handleUpdate = useCallback((_, patch) => {
        const updateEntity = useEntitiesStore.getState().update;
        updateEntity(entity.id, {
            data: {
                ...(entity.data || {}),
                description: patch.content
            }
        });
    }, [entity]);

    const resolveMention = useMentionResolver(colors, getEntityColor);
    useMentionsOnSectionsChange(descRef, description, resolveMention);

    return <Column ref={descRef} style={{background: colors?.bg, marginRight: 5, borderBottomRightRadius: 5}}>
        <ParagraphSection 
            section={{ id: 'description', content: description }}
            updateSection={handleUpdate}
            isIsolated={true}
            padding={'5px 10px'}
            fontSize={14}
            colors={colors}
        />
    </Column>
};




const EventLocations = ({ event, colors}) => {
    const locationIds = useRelationsStore((s) => s.byTypeBySource['location']?.[event.id] || STATIC_ARRAY);
    const locations = useMemo(() => {
        return locationIds?.map((relId) => {
            const rel = useRelationsStore.getState().byId[relId];
            const targetId = rel?.target;
            const entity = useEntitiesStore.getState().byId[targetId];
            return entity;
        }) || STATIC_ARRAY;
    }, [locationIds]);
    
    const selectLocation = useSelectEntity([], (ent) => {
        if (!ent) return;
        let newRelation = {
            id: ID(),
            type: 'location',
            source: event?.id,
            target: ent?.id
        };
        useRelationsStore.getState().create(newRelation);
    });

    return <Column>
        <Row style={{alignItems: 'center', gap: 5}}>
            <Icon value='location' size='1.1em' selected={true} fillOnHover={true} />
            <div style={{color: colors?.text}}>Locations</div>
            <GSpacer />
            <Icon value='add' size="1.1em" onClick={selectLocation} />
        </Row>
        <Row style={{gap: 5, flexWrap: 'wrap'}}>
            {locations.map((loc) => <EntityItem 
                key={`location-${loc?.id}`}
                entity={loc}
                colors={colors}
            />)}
        </Row>
    </Column>
};





const EventParticipants = ({ event, colors}) => {
    const participantIds = useRelationsStore((s) => s.byTypeBySource['participant']?.[event.id] || STATIC_ARRAY);
    const participants = useMemo(() => {
        return participantIds?.map((relId) => {
            const rel = useRelationsStore.getState().byId[relId];
            const targetId = rel?.target;
            const entity = useEntitiesStore.getState().byId[targetId];
            return entity;
        }) || STATIC_ARRAY;
    }, [participantIds]);

    const selectParticipant = useSelectEntity([], (ent) => {
        if (!ent) return;
        let newRelation = {
            id: ID(),
            type: 'participant',
            source: event?.id,
            target: ent?.id
        };
        useRelationsStore.getState().create(newRelation);
    });

    return <Column>
        <Row style={{alignItems: 'center', gap: 5}}>
            <Icon value='character' size='1.1em' selected={true} fillOnHover={true} />
            <div style={{color: colors?.text}}>Participants</div>
            <GSpacer />
            <Icon value='add' size="1.1em" onClick={selectParticipant} />
        </Row>

        <Row style={{gap: 5, flexWrap: 'wrap'}}>
            {participants.map((p) => <EntityItem 
                key={`participant-${p?.id}`}
                entity={p}
                colors={colors}
            />)}
        </Row>
    </Column>
};




const EntityItem = ({ entity, colors }) => {
    const getEntityColor = useGetEntityColor(colors);


    return <Row style={{fontSize: '0.9em', background: colors?.bg1, borderRadius: 3, padding: '0px 5px 0px 0px', color: getEntityColor?.(entity), alignItems: 'center'}}>
        <Icon value={entity?.subtype} value2={entity?.type} size='1.1em' fillOnHover={true} hvColor={getEntityColor?.(entity)} selected={true} />
        <div style={{marginLeft: 5}}>{entity?.name}</div>
    </Row>
};