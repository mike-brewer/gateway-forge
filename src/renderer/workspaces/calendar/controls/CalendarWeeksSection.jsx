import React, { useCallback, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { useAddWeekday, useDeleteWeekday, useReorderWeekdays, useUpdateWeekday } from '../utils/hooks';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useMenuStore } from '../../../stores/useMenuStore';
import { useEntitiesStore } from '../../../stores/useEntitiesStore';

function CalendarWeeksSection({ calendar, colors }) {
  
    const updateCalendar = useEntitiesStore.getState().update;


    const weekdays = useMemo(() => {
        return calendar?.data?.weekdays || [];
    }, [calendar?.data?.weekdays]);

    
    const addWeekday = useAddWeekday(calendar);
    const updateWeekday = useUpdateWeekday(calendar);
    const deleteWeekday = useDeleteWeekday(calendar);
    const reorderWeekdays = useReorderWeekdays(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/weekdayId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetWeekdayId) => {
        const sourceWeekdayId = e.dataTransfer.getData('text/weekdayId');
        if (sourceWeekdayId) {
            reorderWeekdays(sourceWeekdayId, targetWeekdayId);
        }
    }, [reorderWeekdays]);


    return <ControlSectionWrapper icon='week' label='Weekdays' colors={colors}
        options={<Row>
            <Icon value='add' onClick={addWeekday} size='1.2em'  />
        </Row>}>

        <Column style={{borderRadius: 5, margin: 10, gap: 5, fontSize: '0.9em'}}>
            <Row style={{paddingLeft: 5}}>
                <div>Wrap Weekdays</div>
                <GSpacer />
                <Icon value={calendar?.data?.wrapWeekdays ? 'checked' : 'unchecked'} size='1.2em' onClick={() => {
                    updateCalendar(calendar?.id, { data: { ...calendar?.data, wrapWeekdays: !calendar?.data?.wrapWeekdays } });
                }} />
            </Row>
            <Row style={{padding: '0px 5px'}}>
                <div>Offset</div>
                <GSpacer />
                <Input type='number' value={calendar?.data?.weekdayOffset || 0} onBlur={(newValue) => {
                    if (isNaN(newValue)) return;
                    updateCalendar(calendar?.id, { data: { ...calendar?.data, weekdayOffset: newValue } });
                }} style={{width: 60, textAlign: 'center', padding: 0}} min={0} />
            </Row>
        </Column>

        <Column style={{margin: 10, borderRadius: 5, gap: 2, overflow: 'hidden', fontSize: '0.9em'}}>
            {weekdays?.map((weekday, i) => <WeekdayItem 
                key={weekday?.id} 
                weekday={weekday} 
                colors={colors} 
                index={i} 
                updateWeekday={updateWeekday} 
                deleteWeekday={deleteWeekday}
                onDragStart={onDragStart}
                onDrop={onDrop}
            />)}
        </Column>
    </ControlSectionWrapper>
};





const WeekdayItem = ({ weekday, colors, index, updateWeekday, deleteWeekday, onDragStart, onDrop }) => {
    const [hover, setHover] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);



    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Delete Weekday', icon: 'delete', color: colors?.red, action: () => {
                        deleteWeekday(weekday?.id);
                        closeMenu('custom-menu');
                    } }
                ]}
            ]
        });
    }, [weekday?.id, updateWeekday, deleteWeekday]);



    return <Row style={{overflow: 'hidden', background: colors?.bg2, transition: 'background 0.2s, color 0.2s', ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} 
            onDragOver={(e) => {e.preventDefault(); setDraggingOver(true);}} onDragLeave={() => setDraggingOver(false)} onDrop={(e) => { setDraggingOver(false); onDrop(e, weekday?.id); }}>
        <div style={{width: 5, background: colors?.bg3, height: '100%', transition: 'inherit'}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{padding: 5, flexGrow: 1, alignItems: 'center', gap: 5}}>
                {!hover && <div style={{width: 10, padding: '0px 5px'}}>{index + 1}</div>}
                {hover && <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, weekday?.id)} />}
                <Input value={weekday?.name || ''} placeholder='Weekday Name' style={{flexGrow: 1, border: 'none', background: 'inherit'}} 
                    onBlur={(newName) => updateWeekday(weekday?.id, { name: newName })} />

                <GSpacer />
                
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>
        
        </Column>
    </Row>
};

export default CalendarWeeksSection