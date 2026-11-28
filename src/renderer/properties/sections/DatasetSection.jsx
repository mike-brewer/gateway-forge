import { memo, useCallback, useMemo } from "react";
import { SectionWrapper } from "./SectionWrapper";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useAudioPlayer } from "../../utils/audio/AudioPlayerContext";
import { useAudio } from "../../utils/hooks/useAudio";
import { ID } from "../../utils/helpers";
import { useMenuStore } from "../../stores/useMenuStore";
import { DateInput, Input, TimeInput } from "../../common/input";
import { useEntitiesStore } from "../../stores/useEntitiesStore";




export const DatasetSection = memo(function DatasetSection({ section, colors, deleteSection, updateSection, onReorder}) {


    const addDatasetItem = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const addItem = (type, data={}) => {
            let newItem = {
                id: `item-${ID()}`,
                type,
                label: '',
                ...data
            };

            const newItems = [...(section?.items || []), newItem];
            updateSection(section?.id, { items: newItems });
            closeMenu('custom-menu');
        };


        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                { options: [
                    { label: 'String', icon: 'text', action: () => addItem('string', { value: '' }) },
                    { label: 'Number', icon: 'number', action: () => addItem('number', { value: 0 }) },
                    { label: 'Boolean', icon: 'checked', action: () => addItem('boolean', { value: [false] }) },
                    { label: 'Date', icon: 'date', action: () => addItem('date', { calendarId: '', date: {} }) },
                    { label: 'Reference', icon: 'reference', action: () => addItem('reference', { ids: [] }) },
                    { label: 'Metric', icon: 'stats', action: () => addItem('metric', { value: 10, max: 10 }) },
                ]}
            ]
        });
    }, [updateSection, section]);



    const updateItem = useCallback((itemId, newData) => {
        const newItems = (section?.items || []).map(item => item.id === itemId ? { ...item, ...newData } : item);
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);


    const deleteItem = useCallback((itemId) => {
        const newItems = (section?.items || []).filter(item => item.id !== itemId);
        updateSection(section?.id, { items: newItems });
    }, [updateSection, section]);


    const moveItem = useCallback((itemId, direction) => {
        const items = [...(section?.items || [])];
        const index = items.findIndex(i => i.id === itemId);
        if (direction === 'up' && index > 0) {
            [items[index - 1], items[index]] = [items[index], items[index - 1]];
        } else if (direction === 'down' && index < items.length - 1) {
            [items[index], items[index + 1]] = [items[index + 1], items[index]];
        }
        updateSection(section?.id, { items });
    }, [updateSection, section]);


    const openOptions = useCallback((e, item, isFirst, isLast) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        const moveOptions = [
            ...(!isFirst ? [{ label: 'Move Up', icon: 'up', action: () => { moveItem(item?.id, 'up'); closeMenu('custom-menu'); } }] : []),
            ...(!isLast  ? [{ label: 'Move Down', icon: 'down', action: () => { moveItem(item?.id, 'down'); closeMenu('custom-menu'); } }] : []),
        ];

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                ...(moveOptions.length > 0 ? [{ bottomBorder: true, options: moveOptions }] : []),
                { options: [
                    { label: 'Delete', icon: 'delete', action: () => {
                        deleteItem(item?.id);
                        closeMenu('custom-menu');
                    }, color: colors?.red }
                ]}
            ]
        });
    }, [deleteItem, moveItem, colors]);




    return <SectionWrapper section={section} colors={colors} deleteSection={deleteSection} updateSection={updateSection} onReorder={onReorder}
        options={<>
            <Icon value='add' onClick={addDatasetItem} size='1.1em' />
        </>}>
        <Column style={{margin: 10, padding: 0, borderRadius: 5, overflow: 'hidden', fontSize: '0.9em', gap: 2}}>
                {section?.items?.map((item, index) => {
                    const isFirst = index === 0;
                    const isLast = index === (section?.items?.length ?? 1) - 1;
                    
                    switch (item?.type) {
                        case 'string': return <StringItem key={`dataset-${item?.id}-${index}`} item={item} colors={colors} 
                            updateItem={updateItem} openOptions={openOptions} isFirst={isFirst} isLast={isLast} />;
                        case 'number': return <NumberItem key={`dataset-${item?.id}-${index}`} item={item} colors={colors} 
                            updateItem={updateItem} openOptions={openOptions} isFirst={isFirst} isLast={isLast} />;
                        case 'boolean': return <BooleanItem key={`dataset-${item?.id}-${index}`} item={item} colors={colors} 
                            updateItem={updateItem} openOptions={openOptions} isFirst={isFirst} isLast={isLast} />;
                        case 'date': return <DateItem key={`dataset-${item?.id}-${index}`} item={item} colors={colors} 
                            updateItem={updateItem} openOptions={openOptions} isFirst={isFirst} isLast={isLast} />;
                        case 'reference': return <ReferenceItem key={`dataset-${item?.id}-${index}`} item={item} colors={colors} 
                            updateItem={updateItem} openOptions={openOptions} isFirst={isFirst} isLast={isLast} />;
                        case 'metric': return <MetricItem key={`dataset-${item?.id}-${index}`} item={item} colors={colors} 
                            updateItem={updateItem} openOptions={openOptions} isFirst={isFirst} isLast={isLast} />;
                        default: return null;
                    }
                })}
        </Column>
    </SectionWrapper>
});







const StringItem = memo(function StringItem({ item, colors, updateItem, openOptions, isFirst, isLast }) {

    

    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{ flexGrow: 1, alignItems: 'center'}}>
                <Icon value='text' size='1.1em' style={{padding: 3}} selected={true} fillOnHover={true} />
                <Input value={item?.label || ''} placeholder='Label' onBlur={(newLabel) => updateItem(item?.id, { label: newLabel })} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1}} />
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3}  
                    onClick={(e) => openOptions(e, item, isFirst, isLast)}  />
            </Row>
            <Row>
                <Input value={item?.value || ''} placeholder='Value' onBlur={(newValue) => updateItem(item?.id, { value: newValue })} colors={colors} style={{flexGrow: 1, textAlign: 'center', margin: 2, border: 'none'}} />
            </Row>
        </Column>
    </Row>
});



const NumberItem = memo(function NumberItem({ item, colors, updateItem, openOptions, isFirst, isLast }) {


    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{ flexGrow: 1, alignItems: 'center' }}>
                <Icon value='number' size='1.1em' style={{padding: 3}} selected={true} fillOnHover={true} />
                <Input value={item?.label || ''} placeholder='Label' onBlur={(newLabel) => updateItem(item?.id, { label: newLabel })} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1}} />
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3}  
                    onClick={(e) => openOptions(e, item, isFirst, isLast)}  />
            </Row>
            <Row>
                <Input type='number' value={item?.value || ''} placeholder='Value' onBlur={(newValue) => updateItem(item?.id, { value: newValue })} colors={colors} style={{flexGrow: 1, textAlign: 'center', margin: 2, border: 'none'}} />
            </Row>
        </Column>
    </Row>
});


const BooleanItem = memo(function BooleanItem({ item, colors, updateItem, openOptions, isFirst, isLast }) {
    

    const addBox = useCallback(() => {
        const newValue = [...(item?.value || []), false];
        updateItem(item?.id, { value: newValue });
    }, [item?.id, item?.value, updateItem]);

    const removeBox = useCallback(() => {
        const newValue = (item?.value || []).slice(0, -1);
        updateItem(item?.id, { value: newValue });
    }, [item?.id, item?.value, updateItem]);


    const toggleBox = useCallback((index) => {
        const newValue = (item?.value || []).map((val, i) => 
            (i === index)
                ? (val) ? false : true
                : val );
        updateItem(item?.id, { value: newValue });
    }, [item?.id, item?.value, updateItem]);
    
    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{ flexGrow: 1, alignItems: 'center' }}>
                <Icon value='checked' size='1.1em' style={{padding: 3}} selected={true} fillOnHover={true} />
                <Input value={item?.label || ''} placeholder='Label' onBlur={(newLabel) => updateItem(item?.id, { label: newLabel })} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1}} />
                <Icon value='add' onClick={addBox} style={{padding: 3}} hvBg={colors?.bg3} />
                <Icon value='remove' onClick={removeBox} style={{padding: 3}} hvBg={colors?.bg3} />
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3}  
                    onClick={(e) => openOptions(e, item, isFirst, isLast)}  />
            </Row>
            <Row style={{padding: '2px 5px', flexWrap: 'wrap', justifyContent: 'end'}}>
                
                {item?.value?.map((val, index) => 
                    <Icon key={item?.id + '-' + index} 
                        value={'box'} 
                        fillOnHover={true}
                        selected={val}
                        onClick={() => toggleBox(index)} 
                    />)}
            </Row>
        </Column>
    </Row>
});


const DateItem = memo(function DateItem({ item, colors, updateItem, openOptions, isFirst, isLast }) {

    const calendar = useEntitiesStore((s) => s.byId[item?.calendarId]);

    const selectCalendar = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        let calendars = useEntitiesStore.getState().byType['calendar'] || [];
        calendars = calendars.filter((c) => !c.deleted_at);
        openMenu('calendar-select-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: calendars.map((c) => ({ label: c.name, value: c.id })),
            onSelect: (cal) => {
                updateItem(item?.id, { calendarId: cal.value });
            }
        });
    }, [item?.id, updateItem]);

    const onUpdateDate = useCallback((patch) => {
        const newDate = { ...item?.date, ...patch };
        updateItem(item?.id, { date: newDate });
    }, [item?.id, item?.date, updateItem]);

    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{ flexGrow: 1, alignItems: 'center'}}>
                <Icon value='date' size='1.1em' style={{padding: 3}} selected={true} fillOnHover={true} />
                <Input value={item?.label || ''} placeholder='Label' onBlur={(newLabel) => updateItem(item?.id, { label: newLabel })} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1}} />
                
                <Icon value='calendar' size='1.1em' fillOnHover={true} selected={true}  hvColor={colors?.green} style={{padding: 3}} hvBg={colors?.bg3}
                    onClick={selectCalendar} />
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3}  
                    onClick={(e) => openOptions(e, item, isFirst, isLast)}  />
            </Row>
            {calendar && <Column style={{padding: 2, gap: 2}}>
                <DateInput value={item?.date} onUpdate={onUpdateDate} colors={colors} calendar={calendar} />
                <TimeInput value={item?.date} onUpdate={onUpdateDate} colors={colors} calendar={calendar} />
            </Column>}
        </Column>
    </Row>
});


const ReferenceItem = memo(function ReferenceItem({ item, colors, updateItem, openOptions, isFirst, isLast }) {
    

    const onSelect = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('select-entity-menu', {
            type: 'select-entity-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            onSelectEntity: (entity) => {
                const newIds = [...(item?.ids || []), entity.id];
                updateItem(item?.id, { ids: newIds });
                closeMenu('select-entity-menu');
            }
        })
    }, [item?.id, item?.ids, updateItem]);

    const onRemove = useCallback((entityId) => {
        const newIds = (item?.ids || []).filter(id => id !== entityId);
        updateItem(item?.id, { ids: newIds });
    }, [item?.id, item?.ids, updateItem]);
    
    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{ flexGrow: 1, alignItems: 'center'}}>
                <Icon value='entity' size='1.1em' style={{padding: 3}} selected={true} fillOnHover={true} />
                <Input value={item?.label || ''} placeholder='Label' onBlur={(newLabel) => updateItem(item?.id, { label: newLabel })} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1}} />
                
                <Icon value='search' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3} 
                    onClick={onSelect} />
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3}  
                    onClick={(e) => openOptions(e, item, isFirst, isLast)}  />
            </Row>
            {(item?.ids?.length > 0) && <Row style={{padding: '2px', justifyContent: 'end', flexWrap: 'wrap', gap: 2}}>
                {(item?.ids || []).map((id, index) => 
                    <EntityItem key={item?.id + '-' + index} 
                        entityId={id} 
                        onRemove={onRemove} 
                        colors={colors} 
                    />
                )}
            </Row>}
        </Column>
    </Row>
});



const EntityItem = memo(function EntityItem({ entityId, onRemove, colors }) {

    const entity = useEntitiesStore((s) => s.byId[entityId]);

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
                    { label: 'Remove', icon: 'remove', action: () => {
                        onRemove(entityId);
                        closeMenu('custom-menu');
                    }, color: colors?.red }
                ]}
            ]
        });
    }, [entityId, onRemove, colors]);

    return <Row style={{padding: '0px 5px', cursor: 'pointer', backgroundColor: colors?.bg3, borderRadius: 3, alignItems: 'center', gap: 5}} onContextMenu={openOptions}>
        <Icon value={entity?.subtype} value2={entity?.type} size='1.1em' fillOnHover={true} selected={true} />
        <div>{entity?.name}</div>
    </Row>
});




const MetricItem = memo(function MetricItem({ item, colors, updateItem, openOptions, isFirst, isLast }) {

    return <Row style={{ overflow: 'hidden', backgroundColor: colors?.bg2, alignItems: 'center' }}>
        <div style={{width: 5, height: '100%', background: colors?.bg3, flexShrink: 0}} />
        <Column style={{flexGrow: 1}}>
            <Row style={{ flexGrow: 1, alignItems: 'center'}}>
                <Icon value='metric' size='1.1em' style={{padding: 3}} selected={true} fillOnHover={true} />
                <Input value={item?.label || ''} placeholder='Label' onBlur={(newLabel) => updateItem(item?.id, { label: newLabel })} colors={colors} style={{border: 'none', background: 'inherit', flexGrow: 1, minWidth: 0}} />
                
                <Icon value='options' size='1.1em' fillOnHover={true} hvColor={colors?.text} style={{padding: 3}} hvBg={colors?.bg3}  
                    onClick={(e) => openOptions(e, item, isFirst, isLast)} />
            </Row>
            <Row style={{padding: '2px 5px', justifyContent: 'end'}}>
                <Input type='number' value={item?.value || ''} placeholder='Max' min={0} max={item?.max || 10} onBlur={(newValue) => updateItem(item?.id, { value: newValue })} colors={colors} style={{width: 100, textAlign: 'center', margin: 2, border: 'none'}} />
                <Input type='number' value={item?.max || ''} placeholder='Max' min={0} onBlur={(newValue) => updateItem(item?.id, { max: newValue })} colors={colors} style={{width: 100, textAlign: 'center', margin: 2, border: 'none'}} />
            </Row>
        </Column>
    </Row>
});