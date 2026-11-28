import { useCallback, useMemo, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../common/dom";
import { useEntitiesStore } from "../stores/useEntitiesStore";
import { capitalize, ID } from "../utils/helpers";
import { useMenuStore } from "../stores/useMenuStore";
import { Input } from "../common/input";
import { fromDisplayYear, monthDaysWithAdjustments } from "../workspaces/calendar/utils/structure";




export const CalendarAdjustmentsMenu = ({ menu, onClose, colors }) => {
    const calendarId = menu?.calendarId;
    const monthId = menu?.monthId;
    const intercalaryId = menu?.intercalaryId;

    const calendar = useEntitiesStore((s) => s.byId[calendarId]);

    const item = useMemo(() => {
        if (intercalaryId) return calendar?.data?.intercalary?.find(ic => ic.id === intercalaryId);
        return calendar?.data?.months?.find(m => m.id === monthId);
    }, [calendar, monthId, intercalaryId]);

    const adjustments = useMemo(() => {
        return item?.adjustments || [];
    }, [item]);

    const closeSubMenu = useCallback(() => {
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('calendar-adjustment-menu-sub');
        closeMenu('condition-type-menu');
    }, []);

    const saveItem = useCallback((updatedItem) => {
        const updateCalendar = useEntitiesStore.getState().update;
        if (intercalaryId) {
            updateCalendar(calendarId, {
                data: {
                    ...calendar?.data,
                    intercalary: calendar?.data?.intercalary?.map(ic => ic.id === intercalaryId ? updatedItem : ic)
                }
            });
        } else {
            updateCalendar(calendarId, {
                data: {
                    ...calendar?.data,
                    months: calendar?.data?.months?.map(m => m.id === monthId ? updatedItem : m)
                }
            });
        }
    }, [calendarId, monthId, intercalaryId, calendar?.data]);



    const addAdjustment = useCallback(() => {
        let newAdjustment = {
            id: `adjustment-${ID()}`,
            type: '',
            composite: 'OR',
            conditions: [],
            effect: {}
        };
        saveItem({ ...item, adjustments: [...(item?.adjustments || []), newAdjustment] });
    }, [item, saveItem]);


    const updateAdjustment = useCallback((adjustmentId, patch) => {
        let newAdjustments = item?.adjustments?.map(adj => adj.id === adjustmentId ? {...adj, ...patch} : adj);
        saveItem({ ...item, adjustments: newAdjustments });
    }, [item, saveItem]);


    const deleteAdjustment = useCallback((adjustmentId) => {
        let newAdjustments = item?.adjustments?.filter(adj => adj.id !== adjustmentId);
        saveItem({ ...item, adjustments: newAdjustments });
        closeSubMenu();
    }, [item, saveItem, closeSubMenu]);


    const onMoveUp = useCallback((adjustmentId) => {
        let index = item?.adjustments?.findIndex(adj => adj.id === adjustmentId);
        if (index > 0) {
            let newAdjustments = [...item.adjustments];
            [newAdjustments[index - 1], newAdjustments[index]] = [newAdjustments[index], newAdjustments[index - 1]];
            saveItem({ ...item, adjustments: newAdjustments });
        }
        closeSubMenu();
    }, [item, saveItem, closeSubMenu]);


    const onMoveDown = useCallback((adjustmentId) => {
        let index = item?.adjustments?.findIndex(adj => adj.id === adjustmentId);
        if (index < item?.adjustments?.length - 1) {
            let newAdjustments = [...item.adjustments];
            [newAdjustments[index + 1], newAdjustments[index]] = [newAdjustments[index], newAdjustments[index + 1]];
            saveItem({ ...item, adjustments: newAdjustments });
        }
        closeSubMenu();
    }, [item, saveItem, closeSubMenu]);


    const toggleAdjustmentMode = useCallback(() => {
        let newMode;
        if (item?.applyAdjustmentsMode === 'stack') newMode = 'first';
        else if (item?.applyAdjustmentsMode === 'first') newMode = 'stack';
        else newMode = 'stack';
        saveItem({ ...item, applyAdjustmentsMode: newMode });
    }, [item, saveItem]);


    return <Column onMouseDown={closeSubMenu}>
        <Row style={{padding: '5px 10px', alignItems: 'center', background: colors?.bg2, gap: 10}}>
            <b>{item?.name} Adjustments</b>
            <GSpacer />
            <Icon label={capitalize(item?.applyAdjustmentsMode ?? 'stack')} bg={colors?.bg1} hvBg={colors?.bg3} style={{borderRadius: 3, padding: '0px 10px'}} labelMarginLeft={0} 
                onClick={toggleAdjustmentMode} color={item?.applyAdjustmentsMode === 'first' ? colors?.green : colors?.blue} />

            <Icon value='add' size='1.2em' onClick={addAdjustment} />
        </Row>

        <Column style={{padding: 10, gap: 10, fontSize: '0.9em'}}>
            {adjustments?.length > 0 && <AdjustmentPreview item={item} calendar={calendar} colors={colors} />}
            {adjustments?.map((adj, i) => <AdjustmentItem 
                key={adj.id}
                index={i}
                adjustment={adj}
                onUpdate={(patch) => updateAdjustment(adj.id, patch)}
                onDelete={() => deleteAdjustment(adj.id)}
                colors={colors}
                onMoveUp={() => onMoveUp(adj.id)}
                onMoveDown={() => onMoveDown(adj.id)}
                isFirst={i === 0}
                isLast={i === adjustments.length - 1}
             
            />)}
        </Column>
    </Column>

};



const AdjustmentPreview = ({ item, calendar, colors }) => {
    const [testYear, setTestYear] = useState('');

    const baseDays = useMemo(() => {
        return Number.isFinite(Number(item?.days)) ? Math.trunc(Number(item.days)) : 0;
    }, [item?.days]);

    const previewDays = useMemo(() => {
        if (testYear === '' || testYear == null) return null;
        const displayYear = Number(testYear);
        if (!Number.isFinite(displayYear)) return null;
        const year = fromDisplayYear(calendar, displayYear);
        if (year == null) return null;
        const ctx = { calendar, year, month: item, monthIndex: -1 };
        return monthDaysWithAdjustments(item, ctx);
    }, [item, calendar, testYear]);

    const adjusted = previewDays != null && previewDays !== baseDays;

    return <Row style={{ padding: '5px 8px', gap: 8, alignItems: 'center', background: colors?.bg2, borderRadius: 5, fontSize: '0.85em' }}>
        <span style={{ opacity: 0.7 }}>Preview</span>
        <Input type='number' placeholder='Year' value={testYear} 
            onChange={(v) => setTestYear(v)}
            colors={colors} style={{ width: 80, textAlign: 'center', padding: '2px 4px' }} />
        {previewDays != null && <span style={{ color: adjusted ? colors?.green : colors?.text_dark, fontWeight: adjusted ? 600 : 400 }}>
            {baseDays} → {previewDays} days
        </span>}
        {previewDays == null && <span style={{ opacity: 0.4 }}>Enter a year to test</span>}
    </Row>
};



const AdjustmentItem = ({ adjustment, onUpdate, onDelete, colors, isFirst, isLast, onMoveUp, onMoveDown }) => {
    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;


        const onAddCondition = () => {
            let newConditions = [...(adjustment?.conditions || [])];
            newConditions.push({
                id: `condition-${ID()}`,
                type: 'every',
                value: '',
                offset: ''
            });
            onUpdate({ conditions: newConditions });
            const closeMenu = useMenuStore.getState().closeGroup;
            closeMenu(`calendar-adjustment-menu-sub`);
        };
        
        openMenu(`calendar-adjustment-menu-sub`, {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { bottomBorder: true, options: [
                    { label: 'Add Condition', icon: 'add', action: onAddCondition }
                ]},
                { bottomBorder: true, options: [
                    !isFirst ? { label: 'Move Up', icon: 'up', action: onMoveUp } : null,
                    !isLast ? { label: 'Move Down', icon: 'down', action: onMoveDown } : null
                ]},
                { options: [
                    { label: 'Delete', icon: 'delete', action: () => {
                        onDelete();
                        const closeMenu = useMenuStore.getState().closeGroup;
                        closeMenu(`calendar-adjustment-menu-${adjustment.id}`);
                    }, color: colors?.red }
                ]}
            ]   
        })
    }, [onDelete, colors, isFirst, isLast, onMoveUp, onMoveDown, adjustment]);




    const updateCondition = useCallback((conditionId, patch) => {
        let newConditions = adjustment?.conditions?.map(cond => cond.id === conditionId ? {...cond, ...patch} : cond);
        onUpdate({ conditions: newConditions });
    }, [adjustment, onUpdate]);


    const deleteCondition = useCallback((conditionId) => {
        let newConditions = adjustment?.conditions?.filter(cond => cond.id !== conditionId);
        onUpdate({ conditions: newConditions });
    }, [adjustment, onUpdate]);



    const toggleComposite = useCallback(() => {
        let newComposite;
        if (adjustment?.composite === 'AND') newComposite = 'OR';
        else if (adjustment?.composite === 'OR') newComposite = 'AND';
        else newComposite = 'OR';
        onUpdate({ composite: newComposite });
    }, [onUpdate]);



    return <Row style={{borderRadius: 5, overflow: 'hidden', background: colors?.bg1}}>
        <div style={{width: 5, background: colors?.bg2, maxWidth: 5, flexGrow: 1}} />
        <Column style={{flexGrow: 1}}>
            
            <Column style={{padding: 5, gap: 5}}>
            
                {adjustment?.conditions?.map((cond, i) => <ConditionItem 
                    key={cond.id}
                    condition={cond}
                    onUpdate={(patch) => updateCondition(cond.id, patch)}
                    onDelete={() => deleteCondition(cond.id)}
                    colors={colors}
                />)}
            </Column>

            <Row style={{ gap: 10, padding: 5, background: colors?.bg2, alignItems: 'center'}}>
                <div style={{marginLeft: 5}}>Join</div>
                <Icon label={adjustment?.composite ?? 'OR'} bg={colors?.bg1} hvBg={colors?.bg3} style={{borderRadius: 3, padding: '0px 5px'}} labelMarginLeft={0} 
                    title="Conditions Composite Type - How To Evaluate" onClick={toggleComposite} />


                <GSpacer />
                <div style={{marginRight: 10, borderRight: `1px solid ${colors?.bg}`, height: 20}} />

                <div>Effect</div>
                <Input type='number' value={adjustment?.effect?.days ?? ''} placeholder='0' 
                    onBlur={(newValue) => onUpdate({ effect: { ...adjustment.effect, days: newValue } })} 
                    colors={colors} style={{width: 60, textAlign: 'center', padding: 0, color: adjustment?.effect?.days > 0 ? colors?.green : adjustment?.effect?.days < 0 ? colors?.red : colors?.text}} />
                
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>
        </Column>
    </Row>
};



const ConditionItem = ({ condition, onUpdate, onDelete, colors }) => {



    const selectType = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;


        const onSelect = (newType) => {
            // Reset value/offset fields when switching types to avoid stale data
            // (e.g. year_range stores {start, end} as value, which breaks numeric types)
            const resetPatch = { type: newType, value: '', offset: '' };
            if (newType === 'year_range') resetPatch.value = { start: '', end: '' };
            onUpdate(resetPatch);
            const closeMenu = useMenuStore.getState().closeGroup;
            closeMenu(`condition-type-menu`);
        };

        openMenu(`condition-type-menu`, {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'Every X Years', action: () => onSelect('every') },
                    { label: 'After Year Y', action: () => onSelect('after') },
                    { label: 'Before Year Y', action: () => onSelect('before') },
                    { label: 'Divisible', action: () => onSelect('divisible') },
                    { label: 'Year In', action: () => onSelect('year_in') },
                    { label: 'Year Not In', action: () => onSelect('year_not_in') },
                    { label: 'Year Range', action: () => onSelect('year_range') },
                    { label: 'Era In (coming soon)', disabled: true },
                    { label: 'Cycle Phase (coming soon)', disabled: true },
                    { label: 'Drift (coming soon)', disabled: true }
                ]}
            ]
        });
    }, [condition, onUpdate]);


    const type = useMemo(() => {
        return condition?.type || 'every';
    }, [condition]);



    const selectEra = useCallback((e) => {

    }, []);

    const selectCycle = useCallback((e) => {

    }, []);


    const switchOperator = useCallback(() => {
        let operator = condition?.operator ?? '>';
        let newOperator;

        // go from > to >= to < to <= and back to >
        if (operator === '>') newOperator = '<';
        else newOperator = '>';

        onUpdate({ operator: newOperator });
    }, [condition, onUpdate]);


    // every X years { type: 'every', value: 5 }
    // after year Y { type: 'after', value: 100, inclusive: true/false }
    // before year Y { type: 'before', value: 100, inclusive: true/false }

    // divisible { type: 'divisible', value: '400, -100, 4' }

    // year in { type: 'year in', value: '100, 200, 300' }
    // year not in { type: 'year not in', value: '100, 200, 300' }

    // year range { type: 'year range', value: '100, 200', inclusiveStart: true/false, inclusiveEnd: true/false }

    // era in { type: 'era in', value: [eraId, eraId] }
    // cycle phase { type: 'cycle phase', value: { cycleId, min: 0-1, max: 0-1 } }]}





    return <Row>
        <GSpacer />
        <Icon value='down' flip={true} label={capitalize(type)} bg={colors?.bg2} hvBg={colors?.bg3} style={{borderRadius: 3}} onClick={selectType} />


        {['every', 'after', 'before'].includes(type) && <>
            <Input type='number' placeholder='Value' value={condition?.value ?? ''} onBlur={(newValue) => onUpdate({ value: newValue })} 
                colors={colors} style={{width: 100, textAlign: 'center', marginLeft: 10, padding: 0}} 
            />
        </>}

        {['divisible', 'year_in', 'year_not_in'].includes(type) && <>
            <Input placeholder='Y1, Y2, ...' value={condition?.value ?? ''} onBlur={(newValue) => onUpdate({ value: newValue })} 
                colors={colors} style={{width: 140, textAlign: 'center', marginLeft: 10, padding: 0}} 
            />
        </>}

        {['divisible', 'every'].includes(type) && <>
            <Input type='number' placeholder='Offset' value={condition?.offset ?? ''} onBlur={(newValue) => onUpdate({ offset: newValue })} 
                colors={colors} style={{width: 80, textAlign: 'center', marginLeft: 10, padding: 0}} 
            />
        </>}



        {type === 'year_range' && <>
            <Input placeholder='Start Year' type='number' value={condition?.value?.start ?? ''} onBlur={(newValue) => onUpdate({ value: { ...condition.value, start: newValue } })}
                colors={colors} style={{width: 100, textAlign: 'center', marginLeft: 10}} 
            />
            <div style={{margin: '0px 5px'}}>-</div>
            <Input placeholder='End Year' type='number' value={condition?.value?.end ?? ''} onBlur={(newValue) => onUpdate({ value: { ...condition.value, end: newValue } })}
                colors={colors} style={{width: 100, textAlign: 'center'}} 
            />
        </>}


        {type === 'era_in' && <>
            <Icon value='down'  bg={colors?.bg2} hvBg={colors?.bg3} style={{borderRadius: 3, marginLeft: 5}} onClick={selectEra} />
        
        </>}

        {type === 'cycle_phase' && <>
            <Icon value='down'  bg={colors?.bg2} hvBg={colors?.bg3} style={{borderRadius: 3, marginLeft: 5}} onClick={selectCycle} />
        
        </>}

        {type === 'drift' && <>
            <Icon label={condition?.operator ?? '>'} bg={colors?.bg2} hvBg={colors?.bg3} style={{borderRadius: 3, padding: '0px 5px', marginLeft: 5}} labelMarginLeft={0} onClick={switchOperator} />
            <Input type='number' placeholder='Value' value={condition?.value ?? ''} onBlur={(newValue) => onUpdate({ value: newValue })}
                colors={colors} style={{width: 100, textAlign: 'center', marginLeft: 10}} 
            />
        </>}


        <Icon value='delete' size='1.2em' onClick={onDelete} hvColor={colors?.red} style={{marginLeft: 5}} />
    </Row>
};
