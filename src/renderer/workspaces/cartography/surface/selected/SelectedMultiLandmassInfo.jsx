import { useCallback, useMemo } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { Input } from "../../../../common/input";
import { capitalize } from "../../../../utils/helpers";


export const SelectedMultiLandmassInfo = ({ selected, allLayers, setSelected, colors, updateLayer, pushHistory }) => {
    const items = selected.landmasses || [];
    const count = items.length;

    const thisLayer = useMemo(() => {
        const firstId = items[0]?.itemId ?? items[0]?.id;
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === firstId));
    }, [allLayers, items]);

    const deleteAll = useCallback(() => {
        if (!thisLayer) return;
        const ids = new Set(items.map((s) => s.itemId ?? s.id));
        const oldCollection = [...(thisLayer.collection || [])];
        const newCollection = (thisLayer.collection || []).filter((i) => !ids.has(i.id));
        updateLayer(thisLayer.id, { collection: newCollection });
        pushHistory?.({
            type: 'Delete Landmasses',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
        setSelected(null);
    }, [items, thisLayer, updateLayer, setSelected, pushHistory]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();
        openMenu('landmass-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: `Delete ${count} Landmasses`, icon: 'delete', color: colors?.red, action: () => {
                    deleteAll();
                    closeMenu('landmass-options-menu');
                }},
            ]}],
        });
    }, [count, deleteAll, colors]);

    const updateItems = useCallback((patch) => {
        if (!thisLayer) return;
        const ids = new Set(items.map((s) => s.itemId ?? s.id));
        const oldCollection = [...(thisLayer.collection || [])];
        const newCollection = oldCollection.map((i) => ids.has(i.id) ? { ...i, ...patch } : i);
        updateLayer(thisLayer.id, { collection: newCollection });
        pushHistory?.({
            type: 'Update Landmasses',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [items, thisLayer, updateLayer, pushHistory]);

    const selectGroup = useCallback((e) => {
        const groups = [...new Set((thisLayer?.collection || []).map((s) => s.group).filter(Boolean))].sort();
        if (groups.length === 0) return;
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('multi-landmass-group-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: groups.map((g) => ({ label: capitalize(g), value: g })),
            onSelect: (item) => { updateItems({ group: item.value }); closeMenu('multi-landmass-group-select'); },
            onRemove: () => { updateItems({ group: undefined }); closeMenu('multi-landmass-group-select'); },
        });
    }, [thisLayer, updateItems]);

    return (
        <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5 }}>
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
                <Icon value='landscape' value2='procedural' size='1.2em' fillOnHover selected />
                <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text }}>
                    {count} Landmasses
                </b>
                <GSpacer />
                <Icon value='options' size='1.1em' onClick={openOptions} />
                <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => setSelected(null)} color={colors?.red} />
            </Row>
            <Row style={{ padding: '5px 10px', fontSize: '0.85em', color: colors?.text2 }}>
                {count} landmasses selected
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Group</div>
                <GSpacer />
                <Input
                    value=''
                    placeholder='Group ID'
                    onBlur={(v) => updateItems({ group: v || undefined })}
                    blurOnEnter={true}
                    style={{ minWidth: 0, width: 80, background: colors?.bg2, border: 'none' }}
                />
                <Icon value='down' size='1.2em' onClick={selectGroup} />
            </Row>
            <HSpacer size={3} />
        </Column>
    );
};
