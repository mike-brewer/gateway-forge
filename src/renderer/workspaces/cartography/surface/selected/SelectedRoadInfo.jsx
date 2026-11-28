import { useCallback, useMemo } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../../stores/useEntitiesStore";
import { useStateStore } from "../../../../stores/useStateStore";
import { ColorInput, Input, ToggleInput } from "../../../../common/input";
import { capitalize } from "../../../../utils/helpers";


export const SelectedRoadInfo = ({ selected, allLayers, setSelected, colors, updateLayer, onEditVertices, editingRegion, onSaveVertices, onCancelVertices, pushHistory }) => {
    const entity = useEntitiesStore((s) => s.byId[selected.road?.entityId]);
    const thisLayer = useMemo(() => {
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === selected.road.id));
    }, [allLayers, selected]);

    const updateItem = useCallback((patch) => {
        if (!thisLayer) return;
        const oldCollection = [...(thisLayer?.collection || [])];
        const newCollection = (thisLayer?.collection || []).map((i) =>
            i.id === selected.road.id ? { ...i, ...patch } : i
        );
        updateLayer(thisLayer.id, { collection: newCollection });
        setSelected((prev) => ({ ...prev, road: { ...prev.road, ...patch } }));
        pushHistory?.({
            type: 'Update Road',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [selected?.road, thisLayer, updateLayer, setSelected, pushHistory]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();
        openMenu('road-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                ...(entity ? [{ label: 'Properties', icon: 'info', action: () => {
                    useStateStore.getState().update({ openedId: entity.id });
                    closeMenu('road-options-menu');
                }}] : []),
                { label: 'Delete', icon: 'delete', color: colors?.red, action: () => {
                    const oldCollection = [...(thisLayer?.collection || [])];
                    const newCollection = (thisLayer?.collection || []).filter((i) => i.id !== selected.road.id);
                    updateLayer(thisLayer.id, { collection: newCollection });
                    pushHistory?.({
                        type: 'Delete Road',
                        undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
                        redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
                    });
                    selected?.onRemove?.();
                    setSelected(null);
                    closeMenu('road-options-menu');
                }},
            ]}],
        });
    }, [allLayers, selected, updateLayer, setSelected, colors, entity, pushHistory]);

    const onSelectEntity = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const pos = { x: e.clientX, y: e.clientY };
        openMenu('road-entity-prompt', {
            type: 'custom-menu',
            position: pos,
            sections: [{ options: [
                { label: 'Create New', icon: 'add', action: () => {
                    closeMenu('road-entity-prompt');
                    openMenu('road-entity-create', {
                        type: 'entity-create',
                        position: pos,
                        onCreateEntity: (created) => {
                            updateItem({ entityId: created.id });
                        },
                    });
                }},
                { label: 'Select', icon: 'search', action: () => {
                    closeMenu('road-entity-prompt');
                    openMenu('road-entity-select', {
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

    return (
        <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5 }}>
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
                <Icon value={entity?.subtype} value2={entity?.type || 'road'} size='1.2em' fillOnHover selected />
                <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {entity?.name || 'Road'}
                </b>
                <GSpacer />
                <Icon value='options' size='1.1em' onClick={openOptions} />
                <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => setSelected(null)} color={colors?.red} />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Entity</div>
                <GSpacer />
                {entity && <Icon value='close' size='1em' color={colors?.red} onClick={() => updateItem({ entityId: undefined })} />}
                <Icon value='down' flip={true} label={entity?.name || 'None'} style={{ padding: '0px 5px', borderRadius: 4 }} bg={colors?.bg1} hvBg={colors?.bg3} onClick={onSelectEntity} />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Stroke Color</div>
                <GSpacer />
                <ColorInput
                    value={selected?.road?.color}
                    onBlur={(v) => updateItem({ color: v })}
                    onSelect={(v) => updateItem({ color: v })}
                    style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30 }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Width</div>
                <GSpacer />
                <Input
                    type='number'
                    value={selected?.road?.width ?? 3}
                    min={1} max={50} step='1'
                    onBlur={(v) => updateItem({ width: parseFloat(v) })}
                    style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Opacity</div>
                <GSpacer />
                <Input
                    type='number'
                    value={selected?.road?.opacity ?? 1}
                    min={0} max={1} step='0.05'
                    onBlur={(v) => updateItem({ opacity: parseFloat(v) })}
                    style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Dash Pattern</div>
                <GSpacer />
                <Input
                    value={selected?.road?.dashArray ?? ''}
                    placeholder='e.g. 8 4'
                    onBlur={(v) => updateItem({ dashArray: v || undefined })}
                    style={{ minWidth: 0, width: 80, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Position Lock</div>
                <GSpacer />
                <ToggleInput
                    value={selected?.road?.locked ?? false}
                    onToggle={() => updateItem({ locked: !selected?.road?.locked })}
                    colors={colors}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Group</div>
                <GSpacer />
                <Input
                    value={selected?.road?.group ?? ''}
                    placeholder='Group ID'
                    onBlur={(v) => updateItem({ group: v || undefined })}
                    blurOnEnter={true}
                    style={{ minWidth: 0, width: 80, background: colors?.bg2, border: 'none' }}
                />
                <Icon value='down' size='1.2em' onClick={(e) => {
                    const groups = [...new Set((thisLayer?.collection || []).map((s) => s.group).filter(Boolean))].sort();
                    if (groups.length === 0) return;
                    const openMenu = useMenuStore.getState().openRoot;
                    const closeMenu = useMenuStore.getState().closeGroup;
                    openMenu('road-item-group-select', {
                        type: 'selection-menu',
                        position: { x: e.clientX, y: e.clientY },
                        collection: groups.map((g) => ({ label: capitalize(g), value: g })),
                        onSelect: (item) => { updateItem({ group: item.value }); closeMenu('road-item-group-select'); },
                        onRemove: () => { updateItem({ group: undefined }); closeMenu('road-item-group-select'); },
                    });
                }} />
            </Row>
            {editingRegion?.itemId === selected.road.id ? (
                <Row style={{ padding: '0px 8px', gap: 6 }}>
                    <div
                        onClick={onCancelVertices}
                        style={{ flex: 1, textAlign: 'center', padding: '4px 0', borderRadius: 4, background: colors?.bg3, color: colors?.text, cursor: 'pointer', fontSize: '0.8em', userSelect: 'none' }}
                    >
                        Discard
                    </div>
                    <div
                        onClick={onSaveVertices}
                        style={{ flex: 1, textAlign: 'center', padding: '4px 0', borderRadius: 4, background: colors?.green || '#27ae60', color: '#fff', cursor: 'pointer', fontSize: '0.8em', userSelect: 'none' }}
                    >
                        Save
                    </div>
                </Row>
            ) : (
                <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                    <div style={{ marginRight: 20 }}>Edit Vertices</div>
                    <GSpacer />
                    <Icon value='edit' size='1.1em' onClick={() => onEditVertices?.(selected.road)} />
                </Row>
            )}
            <HSpacer size={3} />
        </Column>
    );
};
