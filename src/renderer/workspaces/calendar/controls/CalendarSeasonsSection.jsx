import React, { useCallback, useMemo, useState } from 'react'
import ControlSectionWrapper from './ControlSectionWrapper'
import { useAddSeason, useDeleteSeason, useReorderSeasons, useUpdateSeason } from '../utils/hooks';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { useMenuStore } from '../../../stores/useMenuStore';

function CalendarSeasonsSection({ calendar, colors }) {
  
    const seasons = useMemo(() => {
        return calendar?.data?.seasons || [];
    }, [calendar?.data?.seasons]);

    // Combined list of months + intercalary in calendar order, for the start/end pickers
    const segments = useMemo(() => {
        const months = calendar?.data?.months || [];
        const intercalary = calendar?.data?.intercalary || [];
        const result = [];
        for (const ic of intercalary) {
            if (ic.afterMonthId === 'start') result.push({ id: ic.id, name: ic.name, type: 'intercalary' });
        }
        for (const m of months) {
            result.push({ id: m.id, name: m.name, type: 'month' });
            for (const ic of intercalary) {
                if (ic.afterMonthId === m.id) result.push({ id: ic.id, name: ic.name, type: 'intercalary' });
            }
        }
        for (const ic of intercalary) {
            if ((ic.afterMonthId ?? null) === null) result.push({ id: ic.id, name: ic.name, type: 'intercalary' });
        }
        return result;
    }, [calendar?.data?.months, calendar?.data?.intercalary]);

    const addSeason = useAddSeason(calendar);
    const updateSeason = useUpdateSeason(calendar);
    const deleteSeason = useDeleteSeason(calendar);
    const reorderSeasons = useReorderSeasons(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/seasonId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetSeasonId) => {
        const sourceSeasonId = e.dataTransfer.getData('text/seasonId');
        if (sourceSeasonId) {
            reorderSeasons(sourceSeasonId, targetSeasonId);
        }
    }, [reorderSeasons]);


    return <ControlSectionWrapper icon='season' label='Seasons' colors={colors}
        options={<Row>
            <Icon value='add' onClick={addSeason} size='1.2em'  />
        </Row>}>

        <Column style={{margin: 10, overflow: 'hidden', borderRadius: 5, gap: 2, fontSize: '0.9em'}}>
            {seasons?.map((season, i) => <SeasonItem 
                key={season?.id} 
                season={season} 
                colors={colors} 
                segments={segments}
                index={i} 
                updateSeason={updateSeason} 
                deleteSeason={deleteSeason}
                onDragStart={onDragStart}
                onDrop={onDrop}
            />)}
        </Column>
    </ControlSectionWrapper>
};





const SeasonItem = ({ season, colors, segments, index, updateSeason, deleteSeason, onDragStart, onDrop }) => {
    const [hover, setHover] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);

    const labelStyle = { fontSize: '0.75em', opacity: 0.6, whiteSpace: 'nowrap', userSelect: 'none' };
    const segLabelStyle = { fontSize: '0.82em', padding: '1px 6px', borderRadius: 3, background: colors?.bg1, cursor: segments?.length ? 'pointer' : 'default', userSelect: 'none', whiteSpace: 'nowrap' };
    const dayInputStyle = { border: 'none', background: colors?.bg1, width: 46, textAlign: 'center' };

    const accentColor = season?.color ? colors?.[season?.color] : colors?.bg3;

    const startSeg = useMemo(() => segments?.find(s =>
        season?.startMonthId ? s.id === season.startMonthId : season?.startIntercalaryId ? s.id === season.startIntercalaryId : false
    ), [segments, season?.startMonthId, season?.startIntercalaryId]);

    const endSeg = useMemo(() => segments?.find(s =>
        season?.endMonthId ? s.id === season.endMonthId : season?.endIntercalaryId ? s.id === season.endIntercalaryId : false
    ), [segments, season?.endMonthId, season?.endIntercalaryId]);

    const openSegPicker = useCallback((e, which) => {
        e.stopPropagation();
        if (!segments?.length) return;
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const currentId = which === 'start'
            ? (season?.startMonthId || season?.startIntercalaryId)
            : (season?.endMonthId || season?.endIntercalaryId);
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: segments.map(seg => ({
                label: seg.name || '(unnamed)',
                icon: seg.type === 'intercalary' ? 'intercalary' : null,
                selected: seg.id === currentId,
                action: () => {
                    const patch = which === 'start'
                        ? { startMonthId: seg.type === 'month' ? seg.id : null, startIntercalaryId: seg.type === 'intercalary' ? seg.id : null }
                        : { endMonthId: seg.type === 'month' ? seg.id : null, endIntercalaryId: seg.type === 'intercalary' ? seg.id : null };
                    updateSeason(season?.id, patch);
                    closeMenu('custom-menu');
                }
            }))}]
        });
    }, [season?.id, season?.startMonthId, season?.startIntercalaryId, season?.endMonthId, season?.endIntercalaryId, segments, updateSeason]);

    const openColorMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('color-selection-menu', {
            type: 'color-selection-menu',
            position: { x: e.clientX, y: e.clientY },
            onSelectColor: (colorKey) => updateSeason(season?.id, { color: colorKey }),
            onRemove: () => updateSeason(season?.id, { color: null })
        });
    }, [season?.id, updateSeason]);

    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Delete Season', icon: 'delete', color: colors?.red, action: () => {
                    deleteSeason(season?.id);
                    closeMenu('custom-menu');
                }}
            ]}]
        });
    }, [season?.id, deleteSeason, colors]);


    return <Row style={{overflow: 'hidden', background: colors?.bg2, transition: 'background 0.2s, color 0.2s', ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)}} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} 
            onDragOver={(e) => {e.preventDefault(); setDraggingOver(true);}} onDragLeave={() => setDraggingOver(false)} onDrop={(e) => { setDraggingOver(false); onDrop(e, season?.id); }}>
        <div style={{width: 5, background: accentColor, height: '100%', transition: 'inherit', flexShrink: 0}} />
        <Column style={{flexGrow: 1, overflow: 'hidden'}}>

            {/* Name row */}
            <Row style={{padding: 5, flexGrow: 1, alignItems: 'center', gap: 5}}>
                {!hover && <div style={{width: 10, padding: '0px 5px'}}>{index + 1}</div>}
                {hover && <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, season?.id)} />}
                <Input value={season?.name || ''} placeholder='Season Name' style={{flexGrow: 1, border: 'none', background: 'inherit', minWidth: 0}} 
                    onBlur={(newName) => updateSeason(season?.id, { name: newName })} />
                <GSpacer />
                <div title='Set color' style={{width: 14, height: 14, borderRadius: '50%', background: accentColor, cursor: 'pointer', flexShrink: 0, border: `2px solid ${colors?.bg3}`, transition: 'inherit'}} onClick={openColorMenu} />
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>

            {/* Detail row: start + end anchors */}
            <Row style={{padding: '2px 5px 5px 5px', gap: 6, alignItems: 'center', flexWrap: 'wrap'}}>
                <GSpacer />

                {/* Start */}
                <Row style={{alignItems: 'center', gap: 3}}>
                    <span style={labelStyle}>Start</span>
                    <div style={segLabelStyle} onClick={(e) => openSegPicker(e, 'start')}>
                        {startSeg?.name || '—'}
                    </div>
                    <Input type='number' value={season?.startDay ?? 1} placeholder='1'
                        style={dayInputStyle}
                        onBlur={(v) => updateSeason(season?.id, { startDay: Math.max(1, Number(v)) })} />
                </Row>

                {/* End */}
                <Row style={{alignItems: 'center', gap: 3}}>
                    <span style={labelStyle}>End</span>
                    <div style={segLabelStyle} onClick={(e) => openSegPicker(e, 'end')}>
                        {endSeg?.name || '—'}
                    </div>
                    <Input type='number' value={season?.endDay ?? 1} placeholder='1'
                        style={dayInputStyle}
                        onBlur={(v) => updateSeason(season?.id, { endDay: Math.max(1, Number(v)) })} />
                </Row>
            </Row>

        </Column>
    </Row>
};

export default CalendarSeasonsSection