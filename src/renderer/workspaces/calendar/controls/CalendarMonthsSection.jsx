import React, { useCallback, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { useAddMonth, useDeleteMonth, useReorderMonths, useUpdateMonth } from '../utils/hooks';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useMenuStore } from '../../../stores/useMenuStore';
import { ID } from '../../../utils/helpers';

function CalendarMonthsSection({ calendar, colors }) {
  


    const months = useMemo(() => {
        return calendar?.data?.months || [];
    }, [calendar?.data?.months]);


    const addMonth = useAddMonth(calendar);
    const updateMonth = useUpdateMonth(calendar);
    const deleteMonth = useDeleteMonth(calendar);
    const reorderMonths = useReorderMonths(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/monthId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetMonthId) => {
        const sourceMonthId = e.dataTransfer.getData('text/monthId');
        if (sourceMonthId) {
            reorderMonths(sourceMonthId, targetMonthId);
        }
    }, [reorderMonths]);


    return <ControlSectionWrapper icon='month' label='Months' colors={colors} defaultOpen={months.length === 0}
        options={<Row>
            <Icon value='add' onClick={addMonth} size='1.2em'  />
        </Row>}>

        <Column style={{borderRadius: 5, margin: 10, gap: 2, fontSize: '0.9em', overflow: 'hidden' }}>
            {months?.map((month, i) => <MonthItem 
                key={month?.id} 
                month={month} 
                colors={colors} 
                calendarId={calendar?.id}
                index={i} 
                updateMonth={updateMonth} 
                deleteMonth={deleteMonth}
                onDragStart={onDragStart}
                onDrop={onDrop}
            />)}
        </Column>
    </ControlSectionWrapper>
};





const MonthItem = ({ calendarId, month, colors, index, updateMonth, deleteMonth, onDragStart, onDrop }) => {
    const [hover, setHover] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);
    const [adjusting, setAdjusting] = useState(false);


    const adjustments = useMemo(() => {
        return month?.adjustments || [];
    }, [month?.adjustments]);


    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;



        const onAddAdjustment = () => {
            let newAdjustment = {
                id: `adjustment-${ID()}`,
                type: '',
                composite: 'OR',
                conditions: [],
                effect: {}
            };
            let newAdjustments = [...(month.adjustments || []), newAdjustment];
            updateMonth(month?.id, { adjustments: newAdjustments });
            closeMenu('custom-menu');
        };



        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Add Adjustment', icon: 'add', action: onAddAdjustment }
                ]},
                { options: [
                    { label: 'Delete Month', icon: 'delete', color: colors?.red, action: () => {
                        deleteMonth(month?.id);
                        closeMenu('custom-menu');
                    } }
                ]}
            ]
        });
    }, [month?.id, updateMonth, deleteMonth]);



    const openAdjustmentsMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        setAdjusting(true);

        openMenu('calendar-adjustments-menu', {
            type: 'calendar-adjustments-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            monthId: month?.id,
            calendarId: calendarId,
            onClose: () => setAdjusting(false)
        });
    }, [month?.id, calendarId]);



    return <Row style={{overflow: 'hidden', background: colors?.bg2, transition: 'background 0.2s, color 0.2s', border: adjusting ? `1px solid ${colors?.blue}` : 'none', ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
            onDragOver={(e) => {e.preventDefault(); setDraggingOver(true);}} onDragLeave={() => setDraggingOver(false)} onDrop={(e) => { setDraggingOver(false); onDrop(e, month?.id); }}>
        <div style={{width: 5, background: colors?.bg3, height: '100%', transition: 'inherit'}} />
        <Column style={{flexGrow: 1, gap: 3, overflow: 'hidden'}}>
            <Row style={{padding: 5, flexGrow: 1, alignItems: 'center', overflow: 'hidden'}}>
                {!hover && <div style={{width: 10, padding: '0px 5px'}}>{index + 1}</div>}
                {hover && <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, month?.id)} />}
                <Input value={month?.name || ''} placeholder='Month Name' style={{flexGrow: 1, border: 'none', background: 'inherit', minWidth: 0}} 
                    onBlur={(newName) => updateMonth(month?.id, { name: newName })} />

                <GSpacer />
                <Input type='number' placeholder='# Days' value={month?.days || ''} style={{width: 50, border: 'none', background: 'inherit', textAlign: 'center'}} 
                    onBlur={(newDays) => updateMonth(month?.id, { days: newDays })} />
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>
        
            {adjustments?.length > 0 && <Row style={{margin: '0px 5px', gap: 5}}>
                <GSpacer />
                <Icon value='down' flip={true} label={`Adjustments (${adjustments.length})`} bg={colors?.bg1} hvBg={colors?.bg3} style={{borderRadius: 3, padding: '2px 5px'}} onClick={openAdjustmentsMenu} />   
            </Row>}

            {adjustments?.length > 0 && <div style={{height: 2}} />}
        </Column>
    </Row>
};



export default CalendarMonthsSection