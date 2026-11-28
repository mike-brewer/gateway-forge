import React, { useCallback, useEffect, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { useAddCycle, useDeleteCycle, useReorderCycles, useUpdateCycle } from '../utils/hooks';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useMenuStore } from '../../../stores/useMenuStore';
import { useEntitiesStore } from '../../../stores/useEntitiesStore';
import { Moon } from '../utils/MoonPhases';






function CalendarCyclesSection({ calendar, colors }) {
  


    const cycles = useMemo(() => {
        return calendar?.data?.cycles || [];
    }, [calendar?.data?.cycles]);

    
    const addCycle = useAddCycle(calendar);
    const updateCycle = useUpdateCycle(calendar);
    const deleteCycle = useDeleteCycle(calendar);
    const reorderCycles = useReorderCycles(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/cycleId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetCycleId) => {
        const sourceCycleId = e.dataTransfer.getData('text/cycleId');
        if (sourceCycleId) {
            reorderCycles(sourceCycleId, targetCycleId);
        }
    }, [reorderCycles]);


    return <ControlSectionWrapper icon='cycle' label='Cycles' colors={colors}
        options={<Row>
            <Icon value='add' onClick={addCycle} size='1.2em'  />
        </Row>}>

        <Column style={{margin: 10, borderRadius: 5, overflow: 'hidden', gap: 2, fontSize: '0.9em'}}>
            {cycles?.map((cycle, i) => <CycleItem 
                key={cycle?.id} 
                cycle={cycle} 
                colors={colors} 
                index={i} 
                updateCycle={updateCycle} 
                deleteCycle={deleteCycle}
                onDragStart={onDragStart}
                onDrop={onDrop}
                calendarId={calendar?.id}
            />)}
        </Column>
    </ControlSectionWrapper>
};





const CycleItem = ({ cycle, colors, calendarId, index, updateCycle, deleteCycle, onDragStart, onDrop }) => {
    const [hover, setHover] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);

    const entity = useEntitiesStore((s) => s.byId[cycle?.entityId]);

    useEffect(() => {
        if (entity) {
            if (cycle?.name !== entity?.name) {
                updateCycle(cycle?.id, { name: entity?.name });
            }
        }
    }, [cycle?.name, entity?.name]);


    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;


        const onCreateEntity = () => {
            closeMenu('custom-menu');
            openMenu('create-entity-menu', {
                type: 'entity-create',
                position: {
                    x: e.clientX,
                    y: e.clientY
                },
                noCalendar: true,
                onCreateEntity: (entity) => {
                    updateCycle(cycle?.id, { name: entity?.name, entityId: entity?.id });
                    //closeMenu('create-entity-menu');
                }
            });
        }




        const onLinkEntity = () => {
            closeMenu('custom-menu');
            openMenu('select-entity-menu', {
                type: 'select-entity-menu',
                position: {
                    x: e.clientX,
                    y: e.clientY
                },
                onSelectEntity: (entity) => {
                    updateCycle(cycle?.id, { name: entity?.name ?? cycle?.name, entityId: entity?.id });
                    //closeMenu('entity-selection-menu');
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
                { bottomBorder: true, options: [
                    { label: 'Create Entity', icon: 'add', action: onCreateEntity },
                    { label: 'Link Entity', icon: 'link', action: onLinkEntity }
                ]},
                { bottomBorder: true, options: [       
                    { label: 'Is Moon', icon: 'box', selected: cycle?.isMoon, action: () => {
                        updateCycle(cycle?.id, { isMoon: !cycle?.isMoon });
                        closeMenu('custom-menu');
                    }},
                    { label: 'Reverse Cycle', icon: 'box', selected: cycle?.reverse, action: () => {
                        updateCycle(cycle?.id, { reverse: !cycle?.reverse });
                        closeMenu('custom-menu');
                    }}
                ]},
                { options: [
                    { label: 'Delete Cycle', icon: 'delete', color: colors?.red, action: () => {
                        deleteCycle(cycle?.id);
                        closeMenu('custom-menu');
                    } }
                ]}
            ]
        });
    }, [cycle?.id, cycle?.reverse, updateCycle, deleteCycle, colors]);





    const openPhasesMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('calendar-phases-menu', {
            type: 'calendar-phases-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            calendarId: calendarId,
            cycleId: cycle?.id
        });
    }, [cycle?.id, calendarId]);








    return <Row style={{overflow: 'hidden', background: colors?.bg2, transition: 'background 0.2s, color 0.2s', ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} 
            onDragOver={(e) => {e.preventDefault(); setDraggingOver(true);}} onDragLeave={() => setDraggingOver(false)} onDrop={(e) => { setDraggingOver(false); onDrop(e, cycle?.id); }}>
        <div style={{width: 5, background: colors?.bg3, height: '100%', transition: 'inherit', flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{padding: 5, flexGrow: 1, alignItems: 'center', gap: 5}}>
                {!hover && cycle?.isMoon && <Icon value='moon' size='1.2em' />}
                {!hover && !cycle?.isMoon && entity && <Icon value={entity?.subtype} value2={entity?.type} size='1.2em' />}
                {hover && <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, cycle?.id)} />}
                {!entity && <Input value={cycle?.name || ''} placeholder='Cycle Name' style={{flexGrow: 1, border: 'none', background: 'inherit'}} 
                    onBlur={(newName) => updateCycle(cycle?.id, { name: newName })} />}
                {entity && <div style={{flexGrow: 1, padding: '0px 5px', color: colors?.text}}>{cycle?.name}</div>}

                <GSpacer />
                {entity && <Icon value='link' size='1.2em' color={colors?.blue} />}
                
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>

            <Row style={{padding: '0px 5px', alignItems: 'center', marginBottom: 5, gap: 5}}>
                <GSpacer />

                
                <Input type='number' placeholder='Period' value={cycle?.period || ''} style={{width: 60, textAlign: 'center', padding: 0}} 
                    onBlur={(newPeriod) => updateCycle(cycle?.id, { period: newPeriod })} />

                <Input type='number' placeholder='Offset' value={cycle?.epochAbsDay || ''} style={{width: 60, textAlign: 'center', padding: 0}}
                    onBlur={(newEpoch) => updateCycle(cycle?.id, { epochAbsDay: newEpoch })} />

                {cycle?.isMoon && <Icon label='Phases' value='down' flip={true} style={{borderRadius: 3, padding: '2px 5px'}} bg={colors?.bg1} hvBg={colors?.bg3} 
                    onClick={openPhasesMenu} />}
            </Row>

            {cycle?.isMoon && <Row style={{gap: 5, margin: '0px auto 5px auto', flexWrap: 'wrap', padding: '0px 10px', justifyContent: 'center'}}>
                {Array.from({ length: (cycle?.phaseCount ?? 4) + 1 }).map((_, i) => 
                    <Moon key={i} 
                        numerator={i} 
                        denominator={cycle?.phaseCount ?? 4} 
                        size={13}
                        light={colors?.yellow} 
                        dark={colors?.black} 
                        outline={colors?.bg3} 
                        reverse={cycle?.reverse}
                    />)}
            </Row>}


        </Column>
    </Row>
};





export default CalendarCyclesSection