import { useCallback, useMemo } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { ColorInput, Input } from "../../../../common/input";
import { capitalize } from "../../../../utils/helpers";


export const SelectedMultiTextInfo = ({ selected, allLayers, setSelected, colors, updateLayer, pushHistory }) => {
    const items = selected.texts || [];
    const count = items.length;

    const thisLayer = useMemo(() => {
        const firstId = items[0]?.id;
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === firstId));
    }, [allLayers, items]);

    const deleteAll = useCallback(() => {
        if (!thisLayer) return;
        const ids = new Set(items.map((s) => s.id));
        const oldCollection = [...(thisLayer.collection || [])];
        const newCollection = oldCollection.filter((i) => !ids.has(i.id));
        updateLayer(thisLayer.id, { collection: newCollection });
        pushHistory?.({
            type: 'Delete Texts',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
        setSelected(null);
    }, [items, thisLayer, updateLayer, setSelected, pushHistory]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();
        openMenu('text-multi-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: `Delete ${count} Texts`, icon: 'delete', color: colors?.red, action: () => {
                    deleteAll();
                    closeMenu('text-multi-options-menu');
                }},
            ]}],
        });
    }, [count, deleteAll, colors]);

    const updateItems = useCallback((patch) => {
        if (!thisLayer) return;
        const ids = new Set(items.map((s) => s.id));
        const oldCollection = [...(thisLayer.collection || [])];
        const newCollection = oldCollection.map((i) => ids.has(i.id) ? { ...i, ...patch } : i);
        updateLayer(thisLayer.id, { collection: newCollection });
        pushHistory?.({
            type: 'Update Texts',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [items, thisLayer, updateLayer, pushHistory]);

    const selectGroup = useCallback((e) => {
        const groups = [...new Set((thisLayer?.collection || []).map((s) => s.group).filter(Boolean))].sort();
        if (groups.length === 0) return;
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('multi-text-group-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: groups.map((g) => ({ label: capitalize(g), value: g })),
            onSelect: (item) => { updateItems({ group: item.value }); closeMenu('multi-text-group-select'); },
            onRemove: () => { updateItems({ group: undefined }); closeMenu('multi-text-group-select'); },
        });
    }, [thisLayer, updateItems]);

    return (
        <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5 }}>
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
                <Icon value='text_fields' size='1.2em' fillOnHover selected />
                <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text }}>
                    {count} Text Items
                </b>
                <GSpacer />
                <Icon value='options' size='1.1em' onClick={openOptions} />
                <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => setSelected(null)} color={colors?.red} />
            </Row>
            <Row style={{ padding: '5px 10px', fontSize: '0.85em', color: colors?.text2 }}>
                {count} text annotations selected
            </Row>

            {/* Batch font size */}
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Font Size</div>
                <GSpacer />
                <Input type='number' value='' placeholder='...' min={1} step={1}
                    onBlur={(v) => { if (v !== '' && v != null) updateItems({ fontSize: parseFloat(v) }); }}
                    style={{ minWidth: 0, width: 50, background: colors?.bg2, border: 'none' }} />
            </Row>

            {/* Batch color */}
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Color</div>
                <GSpacer />
                <ColorInput value=''
                    onBlur={(v) => { if (v) updateItems({ color: v }); }}
                    onSelect={(v) => { if (v) updateItems({ color: v }); }}
                    style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30 }} />
            </Row>

            {/* Batch group */}
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Group</div>
                <GSpacer />
                <Input value='' placeholder='Group ID'
                    onBlur={(v) => updateItems({ group: v || undefined })} blurOnEnter={true}
                    style={{ minWidth: 0, width: 80, background: colors?.bg2, border: 'none' }} />
                <Icon value='down' size='1.2em' onClick={selectGroup} />
            </Row>

            <HSpacer size={3} />
        </Column>
    );
};
