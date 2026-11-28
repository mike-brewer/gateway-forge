import { useCallback, useMemo, useState } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../../stores/useEntitiesStore";
import { useStateStore } from "../../../../stores/useStateStore";
import { capitalize } from "../../../../utils/helpers";
import { ColorInput, Input, ToggleInput } from "../../../../common/input";


export const SelectedLocationInfo = ({ selected, allLayers, setSelected, colors, updateLayer, selectedLayer, pushHistory }) => {
    const entity = useEntitiesStore((s) => s.byId[selected?.location?.entityId]);
    const thisLayer = useMemo(() => {
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === selected.location.id));
    }, [allLayers, selected]);


    const updateItem = useCallback((patch) => {
        if (!thisLayer) return;
        const oldCollection = [...(thisLayer?.collection || [])];
        let newCollection = [
            ...(thisLayer?.collection || []).map((i) => i.id === selected.location.id ? { ...i, ...patch } : i),
        ]
        updateLayer(thisLayer.id, { collection: newCollection });
        setSelected(prev => ({ ...prev, location: { ...prev.location, ...patch } }));
        pushHistory?.({
            type: 'Update Location',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [selected?.location, thisLayer, updateLayer, setSelected, pushHistory]);


    const onSelectFormat = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;

        openMenu('location-format-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: [
                { label: 'Pin', value: 'pin' }, 
                { label: 'Circle', value: 'circle' },
                { label: 'Square', value: 'square' },
                { label: 'Diamond', value: 'diamond' },
            ],
            onSelect: (item) => {
                updateItem({ format: item.value });
            }
        });
    }, [selected?.location, thisLayer, updateLayer, setSelected, pushHistory]);




    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('location-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Delete', icon: 'delete', color: colors?.red, action: () => {
                        const oldCollection = [...(thisLayer?.collection || [])];
                        let newCollection = (thisLayer?.collection || []).filter((i) => i.id !== selected.location.id);
                        updateLayer(thisLayer.id, { collection: newCollection });
                        pushHistory?.({
                            type: 'Delete Location',
                            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
                            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
                        });
                        selected?.onRemove?.();
                        setSelected(null);
                        closeMenu('location-options-menu');
                    }}
                ]}
            ]
        });
    }, [allLayers, selected, updateLayer, setSelected, colors, pushHistory]);



    

    const onSelectEntity = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const pos = { x: e.clientX, y: e.clientY };
        openMenu('location-entity-prompt', {
            type: 'custom-menu',
            position: pos,
            sections: [{ options: [
                { label: 'Create New', icon: 'add', action: () => {
                    closeMenu('location-entity-prompt');
                    openMenu('location-entity-create', {
                        type: 'entity-create',
                        position: pos,
                        onCreateEntity: (created) => {
                            updateItem({ entityId: created.id });
                        },
                    });
                }},
                { label: 'Select', icon: 'search', action: () => {
                    closeMenu('location-entity-prompt');
                    openMenu('location-entity-select', {
                        type: 'select-entity-menu',
                        position: pos,
                        onSelectEntity: (ent) => {
                            updateItem({ entityId: ent.id });
                        },
                    });
                }},
            ]}],
        });
    }, [updateItem]);

    return <Column style={{position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5}}>
        <Row style={{alignItems: 'center', background: colors?.bg3, padding: 5}}>
            <Icon value={entity?.subtype} value2={entity?.type} size='1.2em' fillOnHover={true} selected={true} />
            <b style={{marginRight: 10, marginLeft: 5,fontSize: '1.1em', color: colors?.text, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'}}>{entity?.name}</b>
            <GSpacer />
            <Icon value='options' size='1.1em' onClick={openOptions} />
            <Icon value='close' size='1.1em' style={{marginRight: 5}} onClick={() => setSelected(null)} color={colors?.red} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Entity</div>
            <GSpacer />
            {entity && <Icon value='close' size='1em' color={colors?.red} onClick={() => updateItem({ entityId: undefined })} />}
            <Icon value='down' flip={true} label={entity?.name || 'None'} style={{padding: '0px 5px', borderRadius: 4}} bg={colors?.bg1} hvBg={colors?.bg3} onClick={onSelectEntity} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Format</div>
            <GSpacer />
            <Icon value='down' flip={true} label={capitalize(selected?.location?.format)} style={{padding: '0px 5px', borderRadius: 4}} bg={colors?.bg1} hvBg={colors?.bg3} onClick={onSelectFormat} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Pin Size</div>
            <GSpacer />
            <Input type='number' value={selected?.location?.size || 1} min={0.1} step='0.1' onBlur={(newSize) => updateItem({ size: newSize })} 
                style={{minWidth: 0, width: 50, background: colors?.bg2, border: 'none'}} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Icon Size</div>
            <GSpacer />
            <Input type='number' value={selected?.location?.iconSize || 1} min={0.1} step='0.1' onBlur={(newSize) => updateItem({ iconSize: newSize })} 
                style={{minWidth: 0, width: 50, background: colors?.bg2, border: 'none'}} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Bg Color</div>
            <GSpacer />
            <ColorInput value={selected?.location?.bgColor} onBlur={(newColor) => updateItem({ bgColor: newColor })} onSelect={(newColor) => updateItem({ bgColor: newColor })} 
                style={{border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30}} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Icon Color</div>
            <GSpacer />
            <ColorInput value={selected?.location?.iconColor} onBlur={(newColor) => updateItem({ iconColor: newColor })} onSelect={(newColor) => updateItem({ iconColor: newColor })} 
                style={{border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30}} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Icon Filled</div>
            <GSpacer />
            <ToggleInput value={selected?.location?.iconFilled} onToggle={() => updateItem({ iconFilled: !selected?.location?.iconFilled })} 
                colors={colors} />
        </Row>
        <Row style={{padding: '0px 10px', fontSize: '0.8em'}}>
            <div style={{marginRight: 20}}>Group</div>
            <GSpacer />
            <Input
                value={selected?.location?.group ?? ''}
                placeholder='Group ID'
                onBlur={(v) => updateItem({ group: v || undefined })}
                blurOnEnter={true}
                style={{minWidth: 0, width: 80, background: colors?.bg2, border: 'none'}}
            />
            <Icon value='down' size='1.2em' onClick={(e) => {
                const groups = [...new Set((thisLayer?.collection || []).map((s) => s.group).filter(Boolean))].sort();
                if (groups.length === 0) return;
                const openMenu = useMenuStore.getState().openRoot;
                const closeMenu = useMenuStore.getState().closeGroup;
                openMenu('location-item-group-select', {
                    type: 'selection-menu',
                    position: { x: e.clientX, y: e.clientY },
                    collection: groups.map((g) => ({ label: capitalize(g), value: g })),
                    onSelect: (item) => { updateItem({ group: item.value }); closeMenu('location-item-group-select'); },
                    onRemove: () => { updateItem({ group: undefined }); closeMenu('location-item-group-select'); },
                });
            }} />
        </Row>


        <HSpacer size={3} />
    </Column>
};
