import React, { useCallback, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { useAddEra, useAddMonth, useDeleteEra, useDeleteMonth, useReorderEras, useReorderMonths, useUpdateEra, useUpdateMonth } from '../utils/hooks';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useMenuStore } from '../../../stores/useMenuStore';
import { toDisplayYear, fromDisplayYear } from '../utils/structure';





function CalendarErasSection({ calendar, colors }) {
  


    const eras = useMemo(() => {
        return calendar?.data?.eras || [];
    }, [calendar?.data?.eras]);

    const months = useMemo(() => {
        return calendar?.data?.months || [];
    }, [calendar?.data?.months]);

    
    const addEra = useAddEra(calendar);
    const updateEra = useUpdateEra(calendar);
    const deleteEra = useDeleteEra(calendar);
    const reorderEras = useReorderEras(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/eraId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetEraId) => {
        const sourceEraId = e.dataTransfer.getData('text/eraId');
        if (sourceEraId) {
            reorderEras(sourceEraId, targetEraId);
        }
    }, [reorderEras]);


    return <ControlSectionWrapper icon='era' label='Eras' colors={colors}
        options={<Row>
            <Icon value='add' onClick={addEra} size='1.2em'  />
        </Row>}>

        <Column style={{margin: 10, overflow: 'hidden', borderRadius: 5, gap: 2, fontSize: '0.9em'}}>
            {eras?.map((era, i) => <EraItem 
                key={era?.id} 
                era={era} 
                calendar={calendar}
                months={months}
                colors={colors} 
                index={i} 
                updateEra={updateEra} 
                deleteEra={deleteEra}
                onDragStart={onDragStart}
                onDrop={onDrop}
            />)}
        </Column>
    </ControlSectionWrapper>
};





const EraItem = ({ era, calendar, months, colors, index, updateEra, deleteEra, onDragStart, onDrop }) => {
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
                    { label: 'Delete Era', icon: 'delete', color: colors?.red, action: () => {
                        deleteEra(era?.id);
                        closeMenu('custom-menu');
                    } }
                ]}
            ]
        });
    }, [era?.id, era?.isStartingEra, era?.isEndingEra, updateEra, deleteEra, colors]);

    const openMonthPicker = useCallback((e, which) => {
        e.stopPropagation();
        if (!months?.length) return;
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const currentIdx = which === 'start' ? era?.startMonth : era?.endMonth;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: '(none)', selected: currentIdx == null, action: () => {
                    const patch = which === 'start'
                        ? { startMonth: null, startDay: null }
                        : { endMonth: null, endDay: null };
                    updateEra(era?.id, patch);
                    closeMenu('custom-menu');
                }},
                ...months.map((m, idx) => ({
                    label: m.name || `Month ${idx + 1}`,
                    selected: idx === currentIdx,
                    action: () => {
                        const patch = which === 'start' ? { startMonth: idx } : { endMonth: idx };
                        updateEra(era?.id, patch);
                        closeMenu('custom-menu');
                    }
                }))
            ]}]
        });
    }, [era?.id, era?.startMonth, era?.endMonth, months, updateEra]);

    const labelStyle = { fontSize: '0.75em', opacity: 0.6, whiteSpace: 'nowrap', userSelect: 'none' };
    const detailInputStyle = { border: 'none', background: colors?.bg1, width: 70, textAlign: 'center' };
    const monthLabelStyle = { fontSize: '0.82em', padding: '1px 6px', borderRadius: 3, background: colors?.bg1, cursor: months?.length ? 'pointer' : 'default', userSelect: 'none', whiteSpace: 'nowrap' };
    const dayInputStyle = { border: 'none', background: colors?.bg1, width: 46, textAlign: 'center' };

    const startMonthName = era?.startMonth != null && months?.[era.startMonth] ? (months[era.startMonth].name || `Month ${era.startMonth + 1}`) : null;
    const endMonthName = era?.endMonth != null && months?.[era.endMonth] ? (months[era.endMonth].name || `Month ${era.endMonth + 1}`) : null;

    const inputStyle = { border: 'none', background: 'transparent', width: 60, textAlign: 'center', padding: '1px 2px' };
    const monthBtnStyle = { fontSize: '0.82em', padding: '1px 6px', borderRadius: 3, background: colors?.bg1, cursor: months?.length ? 'pointer' : 'default', userSelect: 'none', whiteSpace: 'nowrap' };
    const dayStyle = { border: 'none', background: 'transparent', width: 40, textAlign: 'center', padding: '1px 2px' };
    const tagStyle = { fontSize: '0.9em', padding: '1px 6px', borderRadius: 3, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap' };
    const rangeRowStyle = { alignItems: 'center', gap: 4, padding: '3px 8px', background: colors?.bg1, borderRadius: 4, fontSize: '0.85em' };

    return <Row style={{overflow: 'hidden', background: colors?.bg2, transition: 'background 0.2s, color 0.2s', ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} 
            onDragOver={(e) => {e.preventDefault(); setDraggingOver(true);}} onDragLeave={() => setDraggingOver(false)} onDrop={(e) => { setDraggingOver(false); onDrop(e, era?.id); }}>
        <div style={{width: 5, background: colors?.bg3, height: '100%', transition: 'inherit', flexShrink: 0}} />
        <Column style={{flexGrow: 1, gap: 0, overflow: 'hidden'}}>

            {/* Name row */}
            <Row style={{padding: 5, alignItems: 'center', gap: 5, overflow: 'hidden'}}>
                {!hover && <div style={{width: 10, padding: '0px 5px'}}>{index + 1}</div>}
                {hover && <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, era?.id)} />}
                <Input value={era?.name || ''} placeholder='Era Name' style={{flexGrow: 1, border: 'none', background: 'inherit', minWidth: 0}} 
                    onBlur={(newName) => updateEra(era?.id, { name: newName })} />
                <GSpacer />
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>

            {/* Range rows */}
            <Column style={{padding: '0px 5px 5px', gap: 3}}>

                {/* Start */}
                <Row style={rangeRowStyle}>
                    <span style={{opacity: 0.5, fontSize: '0.85em', width: 30}}>Start</span>
                    {era?.isStartingEra
                        ? <span style={{opacity: 0.4, fontStyle: 'italic', fontSize: '0.85em', flexGrow: 1}}>Since beginning</span>
                        : <>
                            <Input type='number' value={toDisplayYear(calendar, era?.start ?? 0)} placeholder='Year'
                                style={inputStyle}
                                onBlur={(v) => {
                                    const internal = fromDisplayYear(calendar, v);
                                    if (internal === null) return toDisplayYear(calendar, era?.start ?? 0);
                                    updateEra(era?.id, { start: internal });
                                }} />
                            <div style={monthBtnStyle} onClick={(e) => openMonthPicker(e, 'start')}>
                                {startMonthName || '—'}
                            </div>
                            {era?.startMonth != null && (
                                <Input type='number' value={era?.startDay ?? 1} placeholder='D'
                                    style={dayStyle}
                                    onBlur={(v) => updateEra(era?.id, { startDay: Math.max(1, Number(v)) })} />
                            )}
                            <GSpacer />
                        </>
                    }
                    <span style={{...tagStyle, background: era?.isStartingEra ? (colors?.blue + '30') : colors?.bg2, color: era?.isStartingEra ? colors?.blue : colors?.text_dark}}
                        title={era?.isStartingEra ? 'Has a start year' : 'Extends to the beginning of time'}
                        onClick={() => updateEra(era?.id, { isStartingEra: !era?.isStartingEra, ...((!era?.isStartingEra) ? { isEndingEra: false } : {}) })}>
                        ∞
                    </span>
                </Row>

                {/* End */}
                <Row style={rangeRowStyle}>
                    <span style={{opacity: 0.5, fontSize: '0.85em', width: 30}}>End</span>
                    {era?.isEndingEra
                        ? <span style={{opacity: 0.4, fontStyle: 'italic', fontSize: '0.85em', flexGrow: 1}}>Until end</span>
                        : <>
                            <Input type='number' value={toDisplayYear(calendar, era?.end ?? 0)} placeholder='Year'
                                style={inputStyle}
                                onBlur={(v) => {
                                    const internal = fromDisplayYear(calendar, v);
                                    if (internal === null) return toDisplayYear(calendar, era?.end ?? 0);
                                    updateEra(era?.id, { end: internal });
                                }} />
                            <div style={monthBtnStyle} onClick={(e) => openMonthPicker(e, 'end')}>
                                {endMonthName || '—'}
                            </div>
                            {era?.endMonth != null && (
                                <Input type='number' value={era?.endDay ?? 1} placeholder='D'
                                    style={dayStyle}
                                    onBlur={(v) => updateEra(era?.id, { endDay: Math.max(1, Number(v)) })} />
                            )}
                            <GSpacer />
                        </>
                    }
                    <span style={{...tagStyle, background: era?.isEndingEra ? (colors?.blue + '30') : colors?.bg2, color: era?.isEndingEra ? colors?.blue : colors?.text_dark}}
                        title={era?.isEndingEra ? 'Has an end year' : 'Extends to the end of time'}
                        onClick={() => updateEra(era?.id, { isEndingEra: !era?.isEndingEra, ...((!era?.isEndingEra) ? { isStartingEra: false } : {}) })}>
                        ∞
                    </span>
                </Row>

                {/* Options strip */}
                <Row style={{alignItems: 'center', gap: 5, padding: '2px 0px', flexWrap: 'wrap'}}>
                    <GSpacer />
                    <span style={{...tagStyle, background: era?.resetYear ? (colors?.blue + '30') : colors?.bg1, color: era?.resetYear ? colors?.blue : colors?.text_dark}}
                        onClick={() => updateEra(era?.id, { resetYear: !era?.resetYear })}>
                        Reset Year
                    </span>
                    {era?.resetYear && (
                        <span style={{...tagStyle, background: era?.reverseCount ? (colors?.blue + '30') : colors?.bg1, color: era?.reverseCount ? colors?.blue : colors?.text_dark}}
                            onClick={() => updateEra(era?.id, { reverseCount: !era?.reverseCount })}>
                            Countdown
                        </span>
                    )}
                    {era?.resetYear && (
                        <Row style={{alignItems: 'center', gap: 3}}>
                            <span style={{fontSize: '0.9em', opacity: 0.5}}>1st Yr</span>
                            <Input type='number' value={era?.yearOffset ?? 1} placeholder='1'
                                style={{border: 'none', background: colors?.bg1, width: 80, textAlign: 'center', padding: '1px 2px', borderRadius: 3}}
                                onBlur={(v) => updateEra(era?.id, { yearOffset: Number(v) })} />
                        </Row>
                    )}
                </Row>

            </Column>
        
        </Column>
    </Row>
};

export default CalendarErasSection