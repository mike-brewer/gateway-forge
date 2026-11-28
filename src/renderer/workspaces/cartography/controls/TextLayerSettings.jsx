import { useCallback, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom";
import { ColorInput, Input, ToggleInput } from "../../../common/input";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { capitalize } from "../../../utils/helpers";
import { ContainedByHint, ContainedByLabel, SectionLabel } from "./utils";


const SettingRow = ({ label, children }) => (
    <Row style={{ padding: '3px 10px', alignItems: 'center', gap: 6 }}>
        <div style={{ flexShrink: 0 }}>{label}</div>
        <GSpacer />
        {children}
    </Row>
);

const FONT_OPTIONS = []; // kept for reference; font picker now uses FontSelectionMenu

export const TextLayerSettings = ({ layer, colors, entityId, updateLayer }) => {
    const containedByEntity = useEntitiesStore((s) => s.byId[layer?.containedByEntityId]);
    const [dragOverContained, setDragOverContained] = useState(false);

    const selectTextGroup = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const groups = [...new Set(
            (layer?.collection || []).map((s) => s.group).filter(Boolean)
        )].sort();

        if (groups.length === 0) return;

        const collectionGroup = groups.map((g) => ({ label: capitalize(g), value: g }));

        openMenu('text-group-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: collectionGroup,
            onSelect: (item) => {
                updateLayer(layer.id, { textGroup: item.value });
                closeMenu('text-group-select');
            },
            onRemove: () => {
                updateLayer(layer.id, { textGroup: null });
                closeMenu('text-group-select');
            }
        });
    }, [layer, updateLayer]);

    const selectContainedBy = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const pos = { x: e.clientX, y: e.clientY };
        openMenu('text-contained-by-prompt', {
            type: 'custom-menu',
            position: pos,
            sections: [{ options: [
                { label: 'Create New', icon: 'add', action: () => {
                    closeMenu('text-contained-by-prompt');
                    openMenu('text-contained-by-create', {
                        type: 'entity-create',
                        position: pos,
                        onCreateEntity: (created) => {
                            updateLayer(layer.id, { containedByEntityId: created.id });
                        },
                    });
                }},
                { label: 'Select', icon: 'search', action: () => {
                    closeMenu('text-contained-by-prompt');
                    openMenu('text-contained-by-select', {
                        type: 'select-entity-menu',
                        position: pos,
                        onSelectEntity: (ent) => {
                            updateLayer(layer.id, { containedByEntityId: ent.id });
                        },
                    });
                }},
            ]}],
        });
    }, [layer, updateLayer]);

    const onDragOverContained = useCallback((e) => {
        e.preventDefault();
        setDragOverContained(true);
    }, []);

    const onDropContained = useCallback((e) => {
        e.preventDefault();
        setDragOverContained(false);
        try {
            const raw = e.dataTransfer.getData('text/plain');
            const data = JSON.parse(raw);
            if (data?.entityId) {
                updateLayer(layer.id, { containedByEntityId: data.entityId });
            }
        } catch {}
    }, [layer, updateLayer]);

    if (!layer) return null;

    return <Column style={{ overflowY: 'auto', padding: '5px 0', fontSize: '0.9em', gap: 2 }}>
        

        {/* ── Quick-Add Defaults ── */}
        <SectionLabel label="Quick-Add Defaults" colors={colors} />
        <SettingRow label='Group'>
            <Row style={{ gap: 5, alignItems: 'center' }}>
                <Input value={layer.textGroup ?? ''} placeholder='Group ID'
                    onBlur={(v) => updateLayer(layer.id, { textGroup: v || undefined })}
                    blurOnEnter={true}
                    style={{ width: 120, textAlign: 'right' }} />
                <Icon value='down' size='1.2em' onClick={selectTextGroup} />
            </Row>
        </SettingRow>
        <SettingRow label='Font Family'>
            <div
                onClick={(e) => {
                    const openMenu = useMenuStore.getState().openRoot;
                    openMenu('text-layer-font-select', {
                        type: 'font-selection',
                        position: { x: e.clientX, y: e.clientY },
                        selectedFontId: layer.defaultFontFamily || 'sans-serif',
                        onSelectFont: (fontId) => updateLayer(layer.id, { defaultFontFamily: fontId }),
                        onRemove: () => updateLayer(layer.id, { defaultFontFamily: undefined }),
                    });
                }}
                style={{
                    background: colors?.bg, color: colors?.text, border: 'none',
                    padding: '1px 6px', fontSize: '0.95em', cursor: 'pointer', borderRadius: 3,
                    fontFamily: layer.defaultFontFamily || 'sans-serif',
                    maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                }}>
                {layer.defaultFontFamily || 'Sans-Serif'} ▾
            </div>
        </SettingRow>

        <SettingRow label='Font Size'>
            <Input value={layer.defaultFontSize ?? 16} placeholder='16' type='number'
                style={{ width: 50, padding: '1px 4px', background: colors?.bg, border: 'none', textAlign: 'right' }}
                onBlur={(v) => updateLayer(layer.id, { defaultFontSize: v !== '' && v != null ? parseFloat(v) : null })} blurOnEnter={true} />
        </SettingRow>

        <SettingRow label='Font Weight'>
            <select value={layer.defaultFontWeight || 'normal'}
                style={{ background: colors?.bg, color: colors?.text, border: 'none', padding: '1px 4px', fontSize: '0.95em' }}
                onChange={(e) => updateLayer(layer.id, { defaultFontWeight: e.target.value })}>
                <option value='normal'>Normal</option>
                <option value='bold'>Bold</option>
                <option value='lighter'>Light</option>
            </select>
        </SettingRow>

        <SettingRow label='Color'>
            <ColorInput value={layer.defaultTextColor || '#ffffff'} onChange={(v) => updateLayer(layer.id, { defaultTextColor: v })} />
        </SettingRow>

        <SettingRow label='Align'>
            <Row style={{ gap: 2 }}>
                <Icon value='align_left' size='1.2em'
                    selected={!layer.defaultTextAlign || layer.defaultTextAlign === 'left'}
                    onClick={() => updateLayer(layer.id, { defaultTextAlign: 'left' })} />
                <Icon value='align_center' size='1.2em'
                    selected={layer.defaultTextAlign === 'center'}
                    onClick={() => updateLayer(layer.id, { defaultTextAlign: 'center' })} />
                <Icon value='align_right' size='1.2em'
                    selected={layer.defaultTextAlign === 'right'}
                    onClick={() => updateLayer(layer.id, { defaultTextAlign: 'right' })} />
            </Row>
        </SettingRow>

        <SettingRow label='Width'>
            <Input value={layer.defaultWidth ?? ''} placeholder='Auto' type='number'
                style={{ width: 50, padding: '1px 4px', background: colors?.bg, border: 'none', textAlign: 'right' }}
                onBlur={(v) => updateLayer(layer.id, { defaultWidth: v !== '' && v != null ? parseFloat(v) : null })} blurOnEnter={true}
                min={20} step={10} />
        </SettingRow>

        <SettingRow label='Rotation'>
            <Input value={layer.defaultRotation ?? 0} placeholder='0' type='number'
                style={{ width: 50, padding: '1px 4px', background: colors?.bg, border: 'none', textAlign: 'right' }}
                onBlur={(v) => updateLayer(layer.id, { defaultRotation: v !== '' && v != null ? parseFloat(v) : null })} blurOnEnter={true} />
        </SettingRow>

        {/* ── Auto-Relations ── */}
        <SectionLabel label="Auto-Relations" colors={colors} />

        <SettingRow label={<ContainedByLabel colors={colors} />}>
            {containedByEntity
                ? <Row style={{ alignItems: 'center', gap: 4, cursor: 'pointer' }} onClick={selectContainedBy}>
                    <Icon value={containedByEntity.type || 'entity'} size='1em' />
                    <div style={{ maxWidth: 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{containedByEntity.name}</div>
                    <Icon value='close' size='0.9em' onClick={(e) => { e.stopPropagation(); updateLayer(layer.id, { containedByEntityId: undefined }); }} />
                  </Row>
                : <div style={{ padding: '2px 6px', borderRadius: 4, background: dragOverContained ? colors?.blue : colors?.bg, cursor: 'pointer', opacity: 0.6 }}
                    onClick={selectContainedBy}
                    onDragOver={onDragOverContained}
                    onDragLeave={() => setDragOverContained(false)}
                    onDrop={onDropContained}>
                    None (click or drop)
                  </div>}
        </SettingRow>
                <ContainedByHint colors={colors} />
    </Column>;
};
