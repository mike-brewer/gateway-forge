import { useCallback, useMemo, useState } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { Input } from "../../../../common/input";
import { useImage } from "../../../../utils/hooks/useImage";
import { capitalize } from "../../../../utils/helpers";


export const SelectedStampInfo = ({ selected, allLayers, setSelected, colors, updateLayer, pushHistory }) => {
    const thisLayer = useMemo(() => {
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === selected.stamp.id));
    }, [allLayers, selected]);

    const updateItem = useCallback((patch) => {
        if (!thisLayer) return;
        const oldCollection = [...(thisLayer?.collection || [])];
        const newCollection = (thisLayer?.collection || []).map((i) =>
            i.id === selected.stamp.id ? { ...i, ...patch } : i
        );
        updateLayer(thisLayer.id, { collection: newCollection });
        setSelected((prev) => ({ ...prev, stamp: { ...prev.stamp, ...patch } }));
        pushHistory?.({
            type: 'Update Stamp',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [selected?.stamp, thisLayer, updateLayer, setSelected, pushHistory]);

    // Image preview for this stamp's own imagePath
    const stampImgPath = selected?.stamp?.imagePath || thisLayer?.imagePath;
    const imgData = useImage(stampImgPath);
    const [draggingOver, setDraggingOver] = useState(false);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDraggingOver(false);
        let relFiles = e.dataTransfer.getData('application/file-path');
        let fileKind = e.dataTransfer.getData('application/file-kind');
        if (!['image'].includes(fileKind)) return;
        if (relFiles) updateItem({ imagePath: relFiles });
    }, [updateItem]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();
        openMenu('stamp-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Delete', icon: 'delete', color: colors?.red, action: () => {
                    const oldCollection = [...(thisLayer?.collection || [])];
                    const newCollection = (thisLayer?.collection || []).filter((i) => i.id !== selected.stamp.id);
                    updateLayer(thisLayer.id, { collection: newCollection });
                    pushHistory?.({
                        type: 'Delete Stamp',
                        undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
                        redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
                    });
                    selected?.onRemove?.();
                    setSelected(null);
                    closeMenu('stamp-options-menu');
                }},
            ]}],
        });
    }, [allLayers, selected, updateLayer, setSelected, colors, pushHistory]);

    return (
        <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5 }}>
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
                <Icon value='stamp' size='1.2em' fillOnHover selected />
                <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text }}>
                    Stamp
                </b>
                <GSpacer />
                <Icon value='options' size='1.1em' onClick={openOptions} />
                <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => setSelected(null)} color={colors?.red} />
            </Row>
            {/* Stamp image preview / drag-drop */}
            <Row style={{ overflow: 'hidden', margin: '0 5px', justifyContent: 'center' }}
                onDragEnter={() => setDraggingOver(true)} onDragLeave={() => setDraggingOver(false)}
                onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}
            >
                {imgData?.src
                    ? <img src={imgData.src} style={{ maxWidth: '100%', borderRadius: 4, width: 80 }} title='Drag + Drop to change image' />
                    : <Row style={{ pointerEvents: 'none', flexGrow: 1, borderRadius: 5, border: `2px dashed ${colors?.bg3}`, color: colors?.bg3, justifyContent: 'center', padding: 6, background: draggingOver ? colors?.bg2 : 'transparent', fontSize: '0.8em' }}>
                        <div>Drop Image</div>
                    </Row>
                }
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Size</div>
                <GSpacer />
                <Input
                    type='number'
                    value={selected?.stamp?.size ?? 100}
                    min={1} step='10'
                    onBlur={(v) => updateItem({ size: Math.max(1, parseFloat(v) || 100) })}
                    style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Opacity</div>
                <GSpacer />
                <Input
                    type='number'
                    value={selected?.stamp?.opacity ?? 1}
                    min={0} max={1} step='0.05'
                    onBlur={(v) => updateItem({ opacity: Math.min(1, Math.max(0, parseFloat(v))) })}
                    style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Rotation (°)</div>
                <GSpacer />
                <Input
                    type='number'
                    value={Math.round((selected?.stamp?.rotation ?? 0) * 180 / Math.PI)}
                    step='15'
                    onBlur={(v) => updateItem({ rotation: (parseFloat(v) || 0) * Math.PI / 180 })}
                    style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Group</div>
                <GSpacer />
                <Input
                    value={selected?.stamp?.group ?? ''}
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
                    openMenu('stamp-item-group-select', {
                        type: 'selection-menu',
                        position: { x: e.clientX, y: e.clientY },
                        collection: groups.map((g) => ({ label: capitalize(g), value: g })),
                        onSelect: (item) => { updateItem({ group: item.value }); closeMenu('stamp-item-group-select'); },
                        onRemove: () => { updateItem({ group: undefined }); closeMenu('stamp-item-group-select'); },
                    });
                }} />
            </Row>
            <HSpacer size={3} />
        </Column>
    );
};
