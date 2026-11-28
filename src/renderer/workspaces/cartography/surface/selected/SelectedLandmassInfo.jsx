import { useCallback, useMemo, useState } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../../common/dom";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { Input, ToggleInput } from "../../../../common/input";
import { capitalize } from "../../../../utils/helpers";









export const SelectedLandmassInfo = ({ selected, allLayers, setSelected, colors, updateLayer, pushHistory }) => {
    const thisLayer = useMemo(() => {
        return allLayers?.find((l) => l?.collection?.find((i) => i.id === selected.landmass.itemId));
    }, [allLayers, selected]);

    const updateItem = useCallback((patch) => {
        if (!thisLayer) return;
        const oldCollection = [...(thisLayer?.collection || [])];
        const newCollection = (thisLayer?.collection || []).map((i) =>
            i.id === selected.landmass.itemId ? { ...i, ...patch } : i
        );
        updateLayer(thisLayer.id, { collection: newCollection });
        setSelected((prev) => ({ ...prev, landmass: { ...prev.landmass, ...patch } }));
        pushHistory?.({
            type: 'Update Landmass',
            undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
            redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
        });
    }, [selected?.landmass, thisLayer, updateLayer, setSelected, pushHistory]);

    const openOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        e.stopPropagation();
        openMenu('landmass-options-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Delete', icon: 'delete', color: colors?.red, action: () => {
                    const oldCollection = [...(thisLayer?.collection || [])];
                    const newCollection = (thisLayer?.collection || []).filter((i) => i.id !== selected.landmass.itemId);
                    updateLayer(thisLayer.id, { collection: newCollection });
                    pushHistory?.({
                        type: 'Delete Landmass',
                        undo: () => updateLayer(thisLayer.id, { collection: oldCollection }),
                        redo: () => updateLayer(thisLayer.id, { collection: newCollection }),
                    });
                    selected?.onRemove?.();
                    setSelected(null);
                    closeMenu('landmass-options-menu');
                }},
            ]}],
        });
    }, [allLayers, selected, updateLayer, setSelected, colors, pushHistory]);

    // ── Rotate operation ─────────────────────────────────────────────
    const [showRotate, setShowRotate] = useState(false);
    const [rotateDeg, setRotateDeg] = useState(90);

    const applyRotation = useCallback(() => {
        const contours = selected?.landmass?.contours;
        if (!contours?.length) return;

        const rad = (parseFloat(rotateDeg) || 0) * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);

        // Rotate every point around (0.5, 0.5) — the center of the normalized [0,1] contour space
        const rotatedContours = contours.map((contour) => ({
            ...contour,
            points: contour.points.map((p) => {
                const dx = p.x - 0.5;
                const dy = p.y - 0.5;
                return {
                    x: cos * dx - sin * dy + 0.5,
                    y: sin * dx + cos * dy + 0.5,
                };
            }),
        }));

        updateItem({ contours: rotatedContours, rotation: (selected?.landmass?.rotation ?? 0) + rad });
        setShowRotate(false);
    }, [selected?.landmass?.contours, selected?.landmass?.rotation, rotateDeg, updateItem]);

    return (
        <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg1, overflow: 'hidden', gap: 5 }}>
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
                <Icon value='landscape' value2='procedural' size='1.2em' fillOnHover selected />
                <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text }}>
                    Landmass
                </b>
                <GSpacer />
                <Icon value='options' size='1.1em' onClick={openOptions} />
                <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => setSelected(null)} color={colors?.red} />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Size</div>
                <GSpacer />
                <Input
                    type='number'
                    value={selected?.landmass?.size ?? 800}
                    min={50} step='50'
                    onBlur={(v) => updateItem({ size: parseFloat(v) })}
                    style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Position Lock</div>
                <GSpacer />
                <ToggleInput
                    value={selected?.landmass?.locked ?? false}
                    onToggle={() => updateItem({ locked: !selected?.landmass?.locked })}
                    colors={colors}
                />
            </Row>
            <Row style={{ padding: '0px 10px', fontSize: '0.8em' }}>
                <div style={{ marginRight: 20 }}>Group</div>
                <GSpacer />
                <Input
                    value={selected?.landmass?.group ?? ''}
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
                    openMenu('landmass-item-group-select', {
                        type: 'selection-menu',
                        position: { x: e.clientX, y: e.clientY },
                        collection: groups.map((g) => ({ label: capitalize(g), value: g })),
                        onSelect: (item) => { updateItem({ group: item.value }); closeMenu('landmass-item-group-select'); },
                        onRemove: () => { updateItem({ group: undefined }); closeMenu('landmass-item-group-select'); },
                    });
                }} />
            </Row>

            {!showRotate && <Row style={{ padding: '0px 10px 0px 10px', fontSize: '0.8em' }}>
                <Icon value='rotate' label='Rotate' size='1em' bg={colors?.bg3} hvBg={colors?.bg}
                    style={{ padding: '3px 8px', borderRadius: 3, flexGrow: 1 }}
                    onClick={() => setShowRotate(true)} />
            </Row>}

            {showRotate && <Column style={{ padding: '0px 10px', fontSize: '0.8em', gap: 4 }}>
                <Row style={{ alignItems: 'center' }}>
                    <div style={{ marginRight: 20 }}>Degrees</div>
                    <GSpacer />
                    <Input
                        type='number'
                        value={rotateDeg}
                        step='15'
                        onBlur={(v) => setRotateDeg(parseFloat(v) || 0)}
                        blurOnEnter={true}
                        style={{ minWidth: 0, width: 55, background: colors?.bg2, border: 'none' }}
                    />
                </Row>
                <Row style={{ gap: 3 }}>
                    <Icon label='Cancel' size='1em' bg={colors?.bg3} hvBg={colors?.bg}
                        style={{ padding: '3px 8px', borderRadius: 3, flexGrow: 1 }}
                        onClick={() => setShowRotate(false)} />
                    <Icon label='Confirm' size='1em' bg={colors?.bg3} hvBg={colors?.bg} color={colors?.green}
                        style={{ padding: '3px 8px', borderRadius: 3, flexGrow: 1 }}
                        onClick={applyRotation} />
                </Row>
            </Column>}

            <HSpacer size={3} />
        </Column>
    );
};
