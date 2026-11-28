import { useCallback, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { ColorInput, Input, ToggleInput } from "../../../common/input";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useTypesStore } from "../../../stores/useTypesStore";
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


export const RegionLayerSettings = ({ layer, colors, entityId, updateLayer }) => {
    const containedByEntity = useEntitiesStore((s) => s.byId[layer?.containedByEntityId]);
    const [dragOverContained, setDragOverContained] = useState(false);

    const selectContainedBy = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const pos = { x: e.clientX, y: e.clientY };
        openMenu('region-contained-by-prompt', {
            type: 'custom-menu',
            position: pos,
            sections: [{ options: [
                { label: 'Create New', icon: 'add', action: () => {
                    closeMenu('region-contained-by-prompt');
                    openMenu('region-contained-by-create', {
                        type: 'entity-create',
                        position: pos,
                        onCreateEntity: (created) => {
                            updateLayer(layer.id, { containedByEntityId: created.id });
                        },
                    });
                }},
                { label: 'Select', icon: 'search', action: () => {
                    closeMenu('region-contained-by-prompt');
                    openMenu('region-contained-by-select', {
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

    const selectRegionGroup = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const groups = [...new Set(
            (layer?.collection || []).map((s) => s.group).filter(Boolean)
        )].sort();

        if (groups.length === 0) return;

        const collectionGroup = groups?.map((g) => ({ label: capitalize(g), value: g })) || [];

        openMenu('region-group-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: collectionGroup,
            onSelect: (item) => {
                updateLayer(layer.id, { regionGroup: item.value });
                closeMenu('region-group-select');
            },
            onRemove: () => {
                updateLayer(layer.id, { regionGroup: null });
                closeMenu('region-group-select');
            }
        });
    }, [layer, updateLayer]);

    const selectDefaultType = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const types = useTypesStore.getState().types;
        const bucket = types?.entity || {};
        const collection = Object.keys(bucket)
            .sort((a, b) => a.localeCompare(b))
            .map(t => ({ label: capitalize(t), value: t, icon: t }));
        if (collection.length === 0) return;
        openMenu('region-default-type-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                updateLayer(layer.id, { defaultType: item.value, defaultSubtype: null });
                closeMenu('region-default-type-select');
            },
            onRemove: () => {
                updateLayer(layer.id, { defaultType: null, defaultSubtype: null });
                closeMenu('region-default-type-select');
            }
        });
    }, [layer, updateLayer]);

    const selectDefaultSubtype = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const types = useTypesStore.getState().types;
        const bucket = types?.entity || {};
        const typeObj = bucket?.[layer?.defaultType] || {};
        const subtypes = typeObj?.subtypes || {};
        const collection = Object.keys(subtypes)
            .sort((a, b) => a.localeCompare(b))
            .map(t => ({ label: capitalize(t), value: t, icon: t }));
        if (collection.length === 0) return;
        openMenu('region-default-subtype-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                updateLayer(layer.id, { defaultSubtype: item.value });
                closeMenu('region-default-subtype-select');
            },
            onRemove: () => {
                updateLayer(layer.id, { defaultSubtype: null });
                closeMenu('region-default-subtype-select');
            }
        });
    }, [layer, updateLayer]);

    const selectDefaultColor = useCallback((field) => (newColor) => {
        updateLayer(layer.id, { [field]: newColor || null });
    }, [layer, updateLayer]);


    return <Column style={{fontSize: '0.9em', overflow: 'hidden auto', gap: 2, scrollbarWidth: 'thin'}}>
        <SectionLabel label="Region Layer Settings" colors={colors} />

        <Row style={{padding: '0px 10px', marginTop: 5}}>
            <div>Show Labels</div>
            <GSpacer />
            <ToggleInput value={layer?.showLabels} onToggle={() => updateLayer(layer.id, { showLabels: !layer?.showLabels })} colors={colors} />
        </Row>


        

        {/* Quick-add defaults */}
        <SectionLabel label="Quick-Add Defaults" colors={colors} />

        {/* Region group */}
        <SettingRow label="Group">
            <Row style={{ gap: 5, alignItems: 'center' }}>
                <Input
                    value={layer?.regionGroup ?? ''}
                    placeholder='Group ID'
                    onBlur={(v) => updateLayer(layer.id, { regionGroup: v })}
                    blurOnEnter={true}
                    style={{ width: 120, textAlign: 'right' }}
                />
                <Icon value='down' size='1.2em' onClick={selectRegionGroup} />
            </Row>
        </SettingRow>

        <SettingRow label="Type">
            <Row style={{ gap: 5, alignItems: 'center' }}>
                <Input
                    value={layer?.defaultType ? capitalize(layer.defaultType) : ''}
                    placeholder='Entity Type'
                    disabled={true}
                    style={{ width: 120, textAlign: 'right' }}
                />
                <Icon value='down' size='1.2em' onClick={selectDefaultType} />
            </Row>
        </SettingRow>

        <SettingRow label="Subtype">
            <Row style={{ gap: 5, alignItems: 'center' }}>
                <Input
                    value={layer?.defaultSubtype ? capitalize(layer.defaultSubtype) : ''}
                    placeholder={layer?.defaultType ? 'Subtype' : 'Select type first'}
                    disabled={true}
                    style={{ width: 120, textAlign: 'right', opacity: layer?.defaultType ? 1 : 0.4 }}
                />
                {layer?.defaultType && <Icon value='down' size='1.2em' onClick={selectDefaultSubtype} />}
            </Row>
        </SettingRow>

        <SettingRow label="Fill Color">
            <ColorInput
                value={layer?.defaultBgColor}
                onBlur={selectDefaultColor('defaultBgColor')}
                onSelect={selectDefaultColor('defaultBgColor')}
                style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30 }}
            />
        </SettingRow>

        <SettingRow label="Opacity">
            <Input
                type='number'
                value={layer?.defaultOpacity ?? ''}
                placeholder='0.5'
                min={0}
                max={1}
                step='0.05'
                onBlur={(v) => updateLayer(layer.id, { defaultOpacity: v !== '' && v != null ? parseFloat(v) : null })}
                blurOnEnter={true}
                style={{ width: 60, textAlign: 'right' }}
            />
        </SettingRow>

        <SettingRow label="Border Color">
            <ColorInput
                value={layer?.defaultBorderColor}
                onBlur={selectDefaultColor('defaultBorderColor')}
                onSelect={selectDefaultColor('defaultBorderColor')}
                style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, height: 15, width: 30 }}
            />
        </SettingRow>

        <SettingRow label="Border Width">
            <Input
                type='number'
                value={layer?.defaultBorderWidth ?? ''}
                placeholder='2'
                min={0}
                max={20}
                step='1'
                onBlur={(v) => updateLayer(layer.id, { defaultBorderWidth: v !== '' && v != null ? parseFloat(v) : null })}
                blurOnEnter={true}
                style={{ width: 60, textAlign: 'right' }}
            />
        </SettingRow>

        <SettingRow label="Border Style">
            <Input
                value={layer?.defaultBorderStyle ?? ''}
                placeholder='e.g. 6 4'
                onBlur={(v) => updateLayer(layer.id, { defaultBorderStyle: v || null })}
                blurOnEnter={true}
                style={{ width: 80, textAlign: 'right' }}
            />
        </SettingRow>

        <SectionLabel label="Auto-Relations" colors={colors} />

        <div
            onDragOver={(e) => {
                const raw = e.dataTransfer.types.includes('text/plain');
                if (!raw) return;
                e.preventDefault(); e.stopPropagation();
                e.dataTransfer.dropEffect = 'copy';
                setDragOverContained(true);
            }}
            onDragLeave={() => setDragOverContained(false)}
            onDrop={(e) => {
                setDragOverContained(false);
                const raw = e.dataTransfer.getData('text/plain');
                if (!raw?.startsWith('entity:')) return;
                e.preventDefault(); e.stopPropagation();
                const entId = raw.slice('entity:'.length);
                if (entId) updateLayer(layer.id, { containedByEntityId: entId });
            }}
            style={{ outline: dragOverContained ? `2px solid ${colors?.blue}` : 'none', borderRadius: 4 }}
        >
            <SettingRow label={<ContainedByLabel colors={colors} />}>
                <Row style={{ gap: 5, alignItems: 'center' }}>
                    {containedByEntity && <Icon value='close' size='1em' color={colors?.red} onClick={() => updateLayer(layer.id, { containedByEntityId: null })} />}
                    <Icon value='down' flip={true} label={containedByEntity?.name || 'None'} style={{ padding: '0px 5px', borderRadius: 4 }} bg={colors?.bg} hvBg={colors?.bg3} selected={!!layer?.containedByEntityId} onClick={selectContainedBy} />
                </Row>
            </SettingRow>
            <ContainedByHint colors={colors} />
        </div>
    </Column>
};