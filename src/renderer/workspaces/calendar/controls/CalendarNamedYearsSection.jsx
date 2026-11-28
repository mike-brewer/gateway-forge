

import { useCallback, useEffect, useMemo, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { useMenuStore } from "../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { capitalize } from "../../../utils/helpers";
import { Input } from "../../../common/input";
import ControlSectionWrapper from "./ControlSectionWrapper";
import { useAddNamedYear, useDeleteNamedYear, useReorderNamedYears, useUpdateNamedYear } from "../utils/hooks";




export const CalendarNamedYears = ({ calendar, colors }) => {
    const namedYears = useMemo(() => {
        return calendar?.data?.namedYears || [];
    }, [calendar?.data?.namedYears]);

    const addNamedYear = useAddNamedYear(calendar);
    const updateNamedYear = useUpdateNamedYear(calendar);
    const deleteNamedYear = useDeleteNamedYear(calendar);
    const reorderNamedYears = useReorderNamedYears(calendar);

    const onDragStart = useCallback((e, sourceId) => {
        e.dataTransfer.setData('text/namedYearId', sourceId);
    }, []);

    const onDrop = useCallback((e, targetId) => {
        const sourceId = e.dataTransfer.getData('text/namedYearId');
        if (sourceId) {
            reorderNamedYears(sourceId, targetId);
        }
    }, [reorderNamedYears]);

    const updateOffset = useCallback((newOffset) => {
        const val = parseInt(newOffset, 10);
        if (isNaN(val)) return;
        const updateEntity = useEntitiesStore.getState().update;
        updateEntity(calendar.id, {
            data: { ...(calendar.data || {}), namedYearsOffset: val }
        });
    }, [calendar]);

    return <ControlSectionWrapper icon='label' label='Named Years' colors={colors} noTransition={true}
        options={<Row style={{alignItems: 'center', gap: 5}}>
            <Input type='number' placeholder='Offset' value={calendar?.data?.namedYearsOffset || ''}
                style={{width: 60, textAlign: 'center', padding: 0, fontSize: '0.85em'}}
                title='Offset — shifts which named year aligns with the first year'
                onBlur={updateOffset} />
            <Icon value='add' onClick={addNamedYear} size='1.2em' />
        </Row>}>

        <Column style={{margin: 10, overflow: 'hidden', borderRadius: 5, gap: 2, fontSize: '0.9em'}}>
            {namedYears.map((ny, i) => <NamedYearItem
                key={ny?.id}
                namedYear={ny}
                colors={colors}
                index={i}
                updateNamedYear={updateNamedYear}
                deleteNamedYear={deleteNamedYear}
                onDragStart={onDragStart}
                onDrop={onDrop}
            />)}
        </Column>
    </ControlSectionWrapper>
};


const NamedYearItem = ({ namedYear, colors, index, updateNamedYear, deleteNamedYear, onDragStart, onDrop }) => {
    const [hover, setHover] = useState(false);
    const [draggingOver, setDraggingOver] = useState(false);

    const entity = useEntitiesStore((s) => s.byId[namedYear?.entityId]);

    useEffect(() => {
        if (entity && namedYear?.name !== entity?.name) {
            updateNamedYear(namedYear?.id, { name: entity?.name });
        }
    }, [namedYear?.name, entity?.name]);

    const accentColor = namedYear?.color ? colors?.[namedYear.color] : colors?.bg3;

    const openColorMenu = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('color-selection-menu', {
            type: 'color-selection-menu',
            position: { x: e.clientX, y: e.clientY },
            onSelectColor: (colorKey) => updateNamedYear(namedYear?.id, { color: colorKey }),
            onRemove: () => updateNamedYear(namedYear?.id, { color: null })
        });
    }, [namedYear?.id, updateNamedYear]);

    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Delete Named Year', icon: 'delete', color: colors?.red, action: () => {
                        deleteNamedYear(namedYear?.id);
                        closeMenu('custom-menu');
                    }}
                ]}
            ]
        });
    }, [namedYear?.id, namedYear?.entityId, updateNamedYear, deleteNamedYear, colors]);

    return <Row style={{
        overflow: 'hidden', background: colors?.bg2,
        transition: 'background 0.2s, color 0.2s',
        ...(draggingOver ? { outline: `2px solid ${colors?.blue}`, outlineOffset: -2 } : undefined)
    }}
        onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        onDragOver={(e) => { e.preventDefault(); setDraggingOver(true); }}
        onDragLeave={() => setDraggingOver(false)}
        onDrop={(e) => { setDraggingOver(false); onDrop(e, namedYear?.id); }}>
        <div onClick={openColorMenu} style={{width: 5, background: accentColor, height: '100%', transition: 'inherit', flexShrink: 0, cursor: 'pointer'}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{padding: 5, flexGrow: 1, alignItems: 'center', gap: 5}}>
                {hover
                    ? <Icon draggable={true} value='move' size='1.2em' style={{cursor: 'grab'}} onDragStart={(e) => onDragStart(e, namedYear?.id)} />
                    : <div style={{width: '1.2em', textAlign: 'center', fontSize: '0.8em', opacity: 0.5, flexShrink: 0}}>{index + 1}</div>
                }
                {!entity && <Input value={namedYear?.name || ''} placeholder='Year Name' style={{flexGrow: 1, border: 'none', background: 'inherit'}}
                    onBlur={(newName) => updateNamedYear(namedYear?.id, { name: newName })} />}
                {entity && <div style={{flexGrow: 1, padding: '0px 5px', color: colors?.text}}>{namedYear?.name}</div>}
                <GSpacer />
                {entity && <Icon value='link' size='1.2em' color={colors?.blue} />}
                <Icon value='options' size='1.2em' onClick={openOptions} />
            </Row>
            <Row style={{padding: '0px 5px 5px', alignItems: 'center'}}>
                <DescriptionArea value={namedYear?.description || ''} placeholder='Description...' colors={colors}
                    onBlur={(newDesc) => updateNamedYear(namedYear?.id, { description: newDesc })} />
            </Row>
        </Column>
    </Row>;
};


export default CalendarNamedYears;


const DescriptionArea = ({ value, placeholder, colors, onBlur }) => {
    const [text, setText] = useState(value);

    useEffect(() => {
        setText(value);
    }, [value]);

    const handleBlur = useCallback(() => {
        if (text !== value) onBlur?.(text);
    }, [text, value, onBlur]);

    return <textarea
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onBlur={handleBlur}
        rows={2}
        style={{
            flexGrow: 1, border: 'none', background: colors?.bg1, borderRadius: 3,
            padding: '4px 5px', fontSize: '0.85em', resize: 'vertical',
            color: 'inherit', fontFamily: 'inherit', outline: 'none',
            minHeight: 32, maxHeight: 120, scrollbarWidth: 'thin',
        }}
    />;
};



