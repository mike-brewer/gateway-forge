import React, { useCallback, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { useAddIntercalary, useDeleteIntercalary, useReorderIntercalary, useUpdateIntercalary } from '../utils/hooks';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useMenuStore } from '../../../stores/useMenuStore';
import { ID } from '../../../utils/helpers';




function CalendarIntercalarySection({ calendar, colors }) {
  
    const intercalary = useMemo(() => {
        return calendar?.data?.intercalary || [];
    }, [calendar?.data?.intercalary]);

    
    const addIntercalary = useAddIntercalary(calendar);
    const updateIntercalary = useUpdateIntercalary(calendar);
    const deleteIntercalary = useDeleteIntercalary(calendar);
    const reorderIntercalary = useReorderIntercalary(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/intercalaryId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetIntercalaryId) => {
        const sourceIntercalaryId = e.dataTransfer.getData('text/intercalaryId');
        if (sourceIntercalaryId) {
            reorderIntercalary(sourceIntercalaryId, targetIntercalaryId);
        }
    }, [reorderIntercalary]);


    return <ControlSectionWrapper icon='day' label='Intercalary' colors={colors}
        options={<Row>
            <Icon value='add' onClick={addIntercalary} size='1.2em'  />
        </Row>}>

        <Column style={{margin: 10, overflow: 'hidden', borderRadius: 5, gap: 2, fontSize: '0.9em'}}>
            {intercalary?.map((intercalaryItem, i) => <IntercalaryItem 
                key={intercalaryItem?.id} 
                intercalary={intercalaryItem} 
                colors={colors} 
                calendar={calendar}
                index={i} 
                updateIntercalary={updateIntercalary} 
                deleteIntercalary={deleteIntercalary}
                onDragStart={onDragStart}
                onDrop={onDrop}
            />)}
        </Column>
    </ControlSectionWrapper>
};





const IntercalaryItem = ({ intercalary, calendar, colors, index, updateIntercalary, deleteIntercalary, onDragStart, onDrop }) => {
    const [hover, setHover] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);
    const [adjusting, setAdjusting] = useState(false);

    const months = useMemo(() => calendar?.data?.months || [], [calendar?.data?.months]);

    const adjustments = useMemo(() => intercalary?.adjustments || [], [intercalary?.adjustments]);

    const positionLabel = useMemo(() => {
        const afterId = intercalary?.afterMonthId;
        if (afterId === 'start') return 'Start of Year';
        if (!afterId) return 'End of Year';
        const month = months.find(m => m.id === afterId);
        return month ? `After ${month.name}` : 'After Month';
    }, [intercalary?.afterMonthId, months]);

    const openPositionMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const options = [
            { label: 'Start of Year', action: () => { updateIntercalary(intercalary?.id, { afterMonthId: 'start' }); closeMenu('intercalary-position-menu'); } },
            ...months.map(m => ({ label: `After ${m.name}`, action: () => { updateIntercalary(intercalary?.id, { afterMonthId: m.id }); closeMenu('intercalary-position-menu'); } })),
            { label: 'End of Year', action: () => { updateIntercalary(intercalary?.id, { afterMonthId: null }); closeMenu('intercalary-position-menu'); } },
        ];

        openMenu('intercalary-position-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options }]
        });
    }, [intercalary?.id, months, updateIntercalary]);

    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const onAddAdjustment = () => {
            const newAdjustment = {
                id: `adjustment-${ID()}`,
                type: '',
                composite: 'OR',
                conditions: [],
                effect: {}
            };
            updateIntercalary(intercalary?.id, { adjustments: [...(intercalary?.adjustments || []), newAdjustment] });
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
                    { label: 'Delete Intercalary', icon: 'delete', color: colors?.red, action: () => {
                        deleteIntercalary(intercalary?.id);
                        closeMenu('custom-menu');
                    } }
                ]}
            ]
        });
    }, [intercalary?.id, intercalary?.adjustments, updateIntercalary, deleteIntercalary, colors?.red]);

    const openAdjustmentsMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        setAdjusting(true);

        openMenu('calendar-adjustments-menu', {
            type: 'calendar-adjustments-menu',
            position: { x: e.clientX, y: e.clientY },
            intercalaryId: intercalary?.id,
            calendarId: calendar?.id,
            onClose: () => setAdjusting(false)
        });
    }, [intercalary?.id, calendar?.id]);


    return <Row style={{overflow: 'hidden', background: colors?.bg2, transition: 'background 0.2s, color 0.2s', border: adjusting ? `1px solid ${colors?.blue}` : 'none', ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} 
            onDragOver={(e) => {e.preventDefault(); setDraggingOver(true);}} onDragLeave={() => setDraggingOver(false)} onDrop={(e) => { setDraggingOver(false); onDrop(e, intercalary?.id); }}>
        <div style={{width: 5, background: colors?.bg3, height: '100%', transition: 'inherit'}} />
        <Column style={{flexGrow: 1, gap: 3, overflow: 'hidden', padding: 5}}>
            <Row style={{flexGrow: 1, alignItems: 'center', gap: 5}}>
                {!hover && <div style={{width: 10, padding: '0px 5px'}}>{index + 1}</div>}
                {hover && <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, intercalary?.id)} />}
                <Input value={intercalary?.name || ''} placeholder='Intercalary Name' style={{flexGrow: 1, border: 'none', background: 'inherit', minWidth: 0}} 
                    onBlur={(newName) => updateIntercalary(intercalary?.id, { name: newName })} />

                <GSpacer />
                <Input type='number' placeholder='# Days' value={intercalary?.days || ''} style={{width: 50, border: 'none', background: 'inherit', textAlign: 'center'}} 
                    onBlur={(newDays) => updateIntercalary(intercalary?.id, { days: newDays })} />
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>

            <Row style={{gap: 5}}>
                <GSpacer />

                <Icon value='down' flip={true} label={positionLabel} bg={colors?.bg1} hvBg={colors?.bg3} style={{borderRadius: 3, padding: '2px 5px'}} onClick={openPositionMenu} />
                {adjustments.length > 0 && <Icon value='down' flip={true} label={`Adjustments (${adjustments.length})`} bg={colors?.bg1} hvBg={colors?.bg3} style={{borderRadius: 3, padding: '2px 5px'}} onClick={openAdjustmentsMenu} />}
            </Row>
            <Row style={{gap: 5, alignItems: 'center'}}>
                <GSpacer />
                <div>Weekday Wrap</div>
                <Icon
                    value={!intercalary?.skipWeekdays ? 'checked' : 'unchecked'}
                    labelMarginLeft={0}
                    title={intercalary?.skipWeekdays ? 'Days do not advance the weekday cycle' : 'Days advance the weekday cycle'}
                    onClick={() => updateIntercalary(intercalary?.id, { skipWeekdays: !intercalary?.skipWeekdays })}
                />
            </Row>
        </Column>
    </Row>
};

export default CalendarIntercalarySection