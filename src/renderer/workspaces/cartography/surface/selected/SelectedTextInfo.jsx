import { useCallback, useMemo } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { ColorInput, Input } from "../../../../common/input";
import { capitalize } from "../../../../utils/helpers";


export const SelectedTextInfo = ({ selected, allLayers, setSelected, colors, updateLayer, selectedLayer, pushHistory }) => {
    const item = selected?.text;
    const thisLayer = useMemo(() => {
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === item?.id));
    }, [allLayers, item]);

    const updateItem = useCallback((patch) => {
        if (!thisLayer) return;
        const oldCollection = [...(thisLayer.collection || [])];
        const newCollection = oldCollection.map((i) => i.id === item.id ? { ...i, ...patch } : i);
        updateLayer(thisLayer.id, { collection: newCollection });
        setSelected((prev) => ({ ...prev, text: { ...prev.text, ...patch } }));
        pushHistory?.({
            type: 'Update Text',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [item, thisLayer, updateLayer, setSelected, pushHistory]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();

        openMenu('text-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [
                { options: [
                    { label: 'Delete', icon: 'delete', color: colors?.red, action: () => {
                        const oldCollection = [...(thisLayer?.collection || [])];
                        const newCollection = oldCollection.filter((i) => i.id !== item.id);
                        updateLayer(thisLayer.id, { collection: newCollection });
                        pushHistory?.({
                            type: 'Delete Text',
                            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
                            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
                        });
                        selected?.onRemove?.();
                        setSelected(null);
                        closeMenu('text-options-menu');
                    }}
                ]}
            ]
        });
    }, [allLayers, selected, thisLayer, updateLayer, setSelected, colors, pushHistory]);

    if (!item || !thisLayer) return null;

    return <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5, minWidth: 220 }}>
        <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
            <Icon value='text_fields' size='1.2em' fillOnHover={true} selected={true} />
            <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {item.text || 'Text Annotation'}
            </b>
            <GSpacer />
            <Icon value='options' size='1.1em' onClick={openOptions} />
            <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => setSelected(null)} color={colors?.red} />
        </Row>

        {/* Text content */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Text</div>
            <GSpacer />
            <Input value={item.text || ''} placeholder='Enter text...'
                onBlur={(v) => updateItem({ text: v })} blurOnEnter={true}
                style={{ minWidth: 0, width: 120, background: colors?.bg2, border: 'none' }} />
        </Row>

        {/* Font size */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Size</div>
            <GSpacer />
            <Input type='number' value={item.fontSize ?? 16} min={1} step={1}
                onBlur={(v) => updateItem({ fontSize: v !== '' && v != null ? parseFloat(v) : 16 })}
                style={{ minWidth: 0, width: 50, background: colors?.bg2, border: 'none' }} />
        </Row>

        {/* Width */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Width</div>
            <GSpacer />
            <Input type='number' value={item.width ?? ''} placeholder='Auto' min={20} step={10}
                onBlur={(v) => updateItem({ width: v !== '' && v != null ? parseFloat(v) : undefined })}
                style={{ minWidth: 0, width: 50, background: colors?.bg2, border: 'none' }} />
        </Row>

        {/* Font weight */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Weight</div>
            <GSpacer />
            <select value={item.fontWeight || 'normal'}
                style={{ background: colors?.bg2, color: colors?.text, border: 'none', padding: '1px 4px', fontSize: '0.95em' }}
                onChange={(e) => updateItem({ fontWeight: e.target.value })}>
                <option value='normal'>Normal</option>
                <option value='bold'>Bold</option>
                <option value='lighter'>Light</option>
            </select>
        </Row>

        {/* Font family */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Font</div>
            <GSpacer />
            <div
                onClick={(e) => {
                    const openMenu = useMenuStore.getState().openRoot;
                    openMenu('text-font-select', {
                        type: 'font-selection',
                        position: { x: e.clientX, y: e.clientY },
                        selectedFontId: item.fontFamily || 'sans-serif',
                        onSelectFont: (fontId) => updateItem({ fontFamily: fontId }),
                        onRemove: () => updateItem({ fontFamily: undefined }),
                    });
                }}
                style={{
                    background: colors?.bg2, color: colors?.text, border: 'none',
                    padding: '1px 6px', fontSize: '0.95em', cursor: 'pointer', borderRadius: 3,
                    fontFamily: item.fontFamily || 'sans-serif',
                    maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                {item.fontFamily || 'Sans-Serif'} ▾
            </div>
        </Row>

        {/* Color */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Color</div>
            <GSpacer />
            <ColorInput value={item.color || '#ffffff'}
                onBlur={(v) => updateItem({ color: v })} onSelect={(v) => updateItem({ color: v })}
                style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30 }} />
        </Row>

        {/* Alignment */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Align</div>
            <GSpacer />
            <Row style={{ gap: 2 }}>
                <Icon value='align_left' size='1.2em'
                    selected={!item.textAlign || item.textAlign === 'left'}
                    onClick={() => updateItem({ textAlign: 'left' })} />
                <Icon value='align_center' size='1.2em'
                    selected={item.textAlign === 'center'}
                    onClick={() => updateItem({ textAlign: 'center' })} />
                <Icon value='align_right' size='1.2em'
                    selected={item.textAlign === 'right'}
                    onClick={() => updateItem({ textAlign: 'right' })} />
            </Row>
        </Row>

        {/* Rotation */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Rotation</div>
            <GSpacer />
            <Input type='number' value={item.rotation ?? 0} step={1}
                onBlur={(v) => updateItem({ rotation: v !== '' && v != null ? parseFloat(v) : 0 })}
                style={{ minWidth: 0, width: 50, background: colors?.bg2, border: 'none' }} />
        </Row>

        {/* Group */}
        <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
            <div style={{ marginRight: 20 }}>Group</div>
            <GSpacer />
            <Input value={item.group ?? ''} placeholder='Group ID'
                onBlur={(v) => updateItem({ group: v || undefined })} blurOnEnter={true}
                style={{ minWidth: 0, width: 80, background: colors?.bg2, border: 'none' }} />
            <Icon value='down' size='1.2em' onClick={(e) => {
                const groups = [...new Set((thisLayer?.collection || []).map((s) => s.group).filter(Boolean))].sort();
                if (groups.length === 0) return;
                const openMenu = useMenuStore.getState().openRoot;
                const closeMenu = useMenuStore.getState().closeGroup;
                openMenu('text-item-group-select', {
                    type: 'selection-menu',
                    position: { x: e.clientX, y: e.clientY },
                    collection: groups.map((g) => ({ label: capitalize(g), value: g })),
                    onSelect: (it) => { updateItem({ group: it.value }); closeMenu('text-item-group-select'); },
                    onRemove: () => { updateItem({ group: undefined }); closeMenu('text-item-group-select'); },
                });
            }} />
        </Row>

        <HSpacer size={3} />
    </Column>;
};
