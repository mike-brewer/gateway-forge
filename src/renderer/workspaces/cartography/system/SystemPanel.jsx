import { useCallback, useState } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../common/dom";
import { Input, ColorInput, ToggleInput } from "../../../common/input";
import { useMenuStore } from "../../../stores/useMenuStore";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { createOrbital, orbitSteps, findOrbitalById } from "./utils";
import { SectionLabel } from "../controls/utils";

const RENDER_TYPES = ["sphere", "model"];



/* ─── Collapsible section (mirrors ControlSectionWrapper style) ── */

const Section = ({ icon, label, colors, options, defaultOpen = false, children, variableBorder=false }) => {
    const [open, setOpen] = useState(defaultOpen);

    return (
        <Column style={{ borderBottom: variableBorder ? !open ? `2px solid ${colors?.bg}` : 'none' : `2px solid ${colors?.bg}` }}>
            <Row
                style={{
                    position: 'sticky',
                    top: 0,
                    padding: '5px 10px',
                    alignItems: 'center',
                    background: open ? colors?.bg3 : colors?.bg2,
                    gap: 10,
                    cursor: 'pointer',
                    transition: 'color 0.2s, background 0.2s',
                }}
                onClick={() => setOpen((o) => !o)}
            >
                <Icon value={icon} size="1.2em" fillOnHover={true} selected={open} />
                <div style={{
                    fontWeight: open ? 'bold' : 'normal',
                    color: open ? colors?.text : colors?.text_dark,
                }}>{label}</div>
                <GSpacer />
                {options}
            </Row>
            {open ? children : null}
        </Column>
    );
};



/* ─── small labelled row ─────────────────────────────────── */

const Field = ({ label, children, colors }) => (
    <Row style={{ padding: "2px 10px", alignItems: "center", gap: 6 }}>
        <div style={{ minWidth: 70, fontSize: "0.85em", color: colors?.text_dark }}>{label}</div>
        <GSpacer />
        {children}
    </Row>
);



/* ─── Drop zone for .glb model file ──────────────────────── */

const ModelDropZone = ({ filePath, onSet, onClear, colors }) => {
    const [dragging, setDragging] = useState(false);
    const fileName = filePath ? filePath.split('/').pop() : null;

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(false);
        const relFiles = e.dataTransfer.getData('application/file-path');
        const fileKind = e.dataTransfer.getData('application/file-kind');
        if (fileKind !== 'model3d' || !relFiles) return;
        onSet(relFiles);
    }, [onSet]);

    if (fileName) {
        return (
            <Row style={{ padding: '2px 10px', alignItems: 'center', gap: 4, background: colors?.bg2, borderRadius: 4 }}>
                <Icon value="model" size="0.9em" />
                <div style={{ fontSize: '0.8em', color: colors?.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1 }}>
                    {fileName}
                </div>
                <Icon value="close" size="0.85em" onClick={onClear} color={colors?.red} style={{ flexShrink: 0 }} />
            </Row>
        );
    }

    return (
        <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            style={{
                margin: '2px 10px',
                padding: '8px 6px',
                border: `1px dashed ${dragging ? colors?.blue : colors?.text_dark}`,
                borderRadius: 4,
                textAlign: 'center',
                fontSize: '0.8em',
                color: colors?.text_dark,
                background: dragging ? (colors?.bg3 || 'rgba(255,255,255,0.03)') : 'transparent',
                transition: 'border-color 0.15s, background 0.15s',
            }}
        >
            Drop .glb file
        </div>
    );
};


/* ─── Drop zone for image texture file ─────────────────── */

const ImageDropZone = ({ filePath, onSet, onClear, colors }) => {
    const [dragging, setDragging] = useState(false);
    const fileName = filePath ? filePath.split('/').pop() : null;

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragging(false);
        const relFiles = e.dataTransfer.getData('application/file-path');
        const fileKind = e.dataTransfer.getData('application/file-kind');
        if (!relFiles) return;
        const ext = relFiles.split('.').pop()?.toLowerCase();
        const imageExts = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
        if (fileKind !== 'image' && !imageExts.includes(ext)) return;
        onSet(relFiles);
    }, [onSet]);

    if (fileName) {
        return (
            <Row style={{ padding: '2px 10px', alignItems: 'center', gap: 4, background: colors?.bg2, borderRadius: 4, margin: '0px 10px' }}>
                <Icon value="image" size="0.9em" />
                <div style={{ fontSize: '0.8em', color: colors?.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1 }}>
                    {fileName}
                </div>
                <Icon value="close" size="0.85em" onClick={onClear} color={colors?.red} style={{ flexShrink: 0 }} />
            </Row>
        );
    }

    return (
        <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            style={{
                margin: '2px 10px',
                padding: '8px 6px',
                border: `1px dashed ${dragging ? colors?.blue : colors?.text_dark}`,
                borderRadius: 4,
                textAlign: 'center',
                fontSize: '0.8em',
                color: colors?.text_dark,
                background: dragging ? (colors?.bg3 || 'rgba(255,255,255,0.03)') : 'transparent',
                transition: 'border-color 0.15s, background 0.15s',
            }}
        >
            Drop image file
        </div>
    );
};


/* ─── Entity-aware orbital name / icon helpers ───────────── */

const OrbitalIcon = ({ orbital }) => {
    const entity = useEntitiesStore((s) => orbital.entityId ? s.byId[orbital.entityId] : null);
    if (entity) {
        return <Icon value={entity.subtype} value2={entity.type} size="0.9em" style={{ marginLeft: 5, marginRight: 2, flexShrink: 0 }} />;
    }
    return (
        <div style={{ width: 10, height: 10, borderRadius: '50%', background: orbital.color ?? '#5588dd', flexShrink: 0, marginRight: 5, marginLeft: 5 }} />
    );
};

const OrbitalName = ({ orbital, fallback = "Unnamed" }) => {
    const entity = useEntitiesStore((s) => orbital.entityId ? s.byId[orbital.entityId] : null);
    return entity?.name || orbital.label || fallback;
};

const OrbitalLabel = ({ orbital, colors }) => (
    <div style={{ color: colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1, marginLeft: 5 }}>
        <OrbitalName orbital={orbital} />
    </div>
);



/* ─── Single orbital row ─────────────────────────────────── */

const OrbitalItem = ({ orbital, selectedId, colors, onSelect, onRemove, addSubOrbital, depth = 0 }) => {
    const [hover, setHover] = useState(false);
    const selected = selectedId === orbital.id;

    return (
        <>
            <Row
                style={{
                    overflow: 'hidden',
                    background: colors?.bg2,
                    transition: 'background 0.2s, color 0.2s',
                    border: selected ? `1px solid ${colors?.blue}` : 'none',
                    outline: selected ? `2px solid ${colors?.blue}` : undefined,
                    outlineOffset: selected ? -2 : undefined,
                    cursor: 'pointer',
                }}
                onClick={() => onSelect(orbital.id)}
                onMouseEnter={() => setHover(true)}
                onMouseLeave={() => setHover(false)}
            >
                <div style={{ width: 5, background: selected ? colors?.blue : colors?.bg3, height: '100%', flexShrink: 0, transition: 'background 0.2s' }} />
                <Row style={{ padding: 5, paddingLeft: 5 + depth * 16, flexGrow: 1, alignItems: 'center', overflow: 'hidden' }}>
                    <OrbitalIcon orbital={orbital} />
                    <OrbitalLabel orbital={orbital} colors={colors} />
                    <GSpacer />
                    {hover && <Icon
                        value="options"
                        size="1.1em"
                        onClick={(e) => {
                            e.stopPropagation();
                            const openMenu = useMenuStore.getState().openRoot;
                            const closeMenu = useMenuStore.getState().closeGroup;
                            openMenu('orbital-options-menu', {
                                type: 'custom-menu',
                                position: { x: e.clientX, y: e.clientY },
                                sections: [
                                    { options: [
                                        { label: 'Add Sub-Orbital', icon: 'add', action: () => {
                                            addSubOrbital?.(orbital.id);
                                            closeMenu('orbital-options-menu');
                                        }},
                                        { label: 'Delete', icon: 'delete', color: colors?.red, action: () => {
                                            onRemove(orbital.id);
                                            closeMenu('orbital-options-menu');
                                        }},
                                    ]}
                                ]
                            });
                        }}
                    />}
                </Row>
            </Row>
            {(orbital.orbitals ?? []).map((subOrb) => (
                <OrbitalItem
                    key={subOrb.id}
                    orbital={subOrb}
                    selectedId={selectedId}
                    colors={colors}
                    onSelect={onSelect}
                    onRemove={onRemove}
                    addSubOrbital={addSubOrbital}
                    depth={depth + 1}
                />
            ))}
        </>
    );
};



/* ─── Orbital detail editor ──────────────────────────────── */

const EntityBadge = ({ entityId, colors, onClear }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    if (!entity) return (
        <Row style={{ padding: '2px 10px', alignItems: 'center', gap: 4, fontSize: '0.8em', color: colors?.text_dark }}>
            <span style={{ opacity: 0.5 }}>Entity not found</span>
            <Icon value="close" size="0.85em" onClick={onClear} color={colors?.red} style={{ flexShrink: 0 }} />
        </Row>
    );
    return (
        <Row style={{ padding: '2px 10px', alignItems: 'center', gap: 4, background: colors?.bg2, borderRadius: 4 }}>
            <Icon value={entity.subtype} value2={entity.type} size="0.9em" />
            <div style={{ fontSize: '0.8em', color: colors?.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flexGrow: 1 }}>
                {entity.name}
            </div>
            <Icon value="close" size="0.85em" onClick={onClear} color={colors?.red} style={{ flexShrink: 0 }} />
        </Row>
    );
};

const OrbitalDetail = ({ orbital, colors, updateOrbital, addSubOrbital, removeOrbital, onSelect }) => {
    if (!orbital) return null;

    const updateField = useCallback(
        (field, value) => updateOrbital(orbital.id, { [field]: value }),
        [orbital.id, updateOrbital]
    );

    const openEntityPicker = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('select-entity-menu', {
            type: 'select-entity-menu',
            position: { x: e.clientX, y: e.clientY },
            onSelectEntity: (ent) => {
                updateField('entityId', ent.id);
                useMenuStore.getState().closeGroup('select-entity-menu');
            },
        });
    }, [updateField]);

    return (
        <Column style={{ gap: 4 }}>
            <SectionLabel label="Identity" colors={colors} />

            <Field label="Entity" colors={colors}>
                {orbital.entityId ? (
                    <EntityBadge entityId={orbital.entityId} colors={colors} onClear={() => updateField('entityId', null)} />
                ) : (
                    <Icon value="add" size="0.9em" hvBg={colors?.bg3} onClick={openEntityPicker} style={{ padding: 2, borderRadius: 3 }} />
                )}
            </Field>

            {!orbital?.entityId && <Field label="Label" colors={colors}>
                <Input
                    value={orbital.label ?? ""}
                    onBlur={(v) => { updateField("label", v); return v; }}
                    colors={colors}
                    style={{ width: 100, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px" }}
                />
            </Field>}

            <Field label="Show Label" colors={colors}>
                <ToggleInput value={orbital.showLabel ?? true} onToggle={(v) => updateField("showLabel", !(orbital.showLabel ?? true))} colors={colors} />
            </Field>

            <Field label="Type" colors={colors}>
                <Row style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, overflow: 'hidden' }}>
                    {RENDER_TYPES.map((t) => (
                        <div
                            key={t}
                            onClick={() => updateField("renderFormat", t)}
                            style={{
                                padding: '2px 10px',
                                fontSize: '0.8em',
                                cursor: 'pointer',
                                background: (orbital.renderFormat ?? 'sphere') === t ? colors?.bg3 : colors?.bg2,
                                color: (orbital.renderFormat ?? 'sphere') === t ? '#fff' : colors?.text_dark,
                            }}
                        >
                            {t}
                        </div>
                    ))}
                </Row>
            </Field>

            {(orbital.renderFormat === 'model') && (
                <ModelDropZone
                    filePath={orbital.modelFilePath}
                    onSet={(p) => updateField('modelFilePath', p)}
                    onClear={() => updateField('modelFilePath', null)}
                    colors={colors}
                />
            )}

            {(orbital.renderFormat !== 'model') && (
                <ImageDropZone
                    filePath={orbital.textureFilePath}
                    onSet={(p) => updateField('textureFilePath', p)}
                    onClear={() => updateField('textureFilePath', null)}
                    colors={colors}
                />
            )}

            <Field label="Color" colors={colors}>
                <ColorInput value={orbital.color} onSelect={(c) => updateField("color", c)} 
                    width={50} style={{borderRadius: 5}} />
            </Field>

            <Field label="Size" colors={colors}>
                <Input
                    type="number"
                    value={orbital.size ?? 0.8}
                    step={0.1}
                    onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n > 0) updateField("size", n); return orbital.size; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                />
            </Field>

            <SectionLabel label="Orbit" colors={colors} />

            <Field label="Orbit Radius" colors={colors}>
                <Input
                    type="number"
                    value={orbital.orbitRadius ?? 10}
                    onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n > 0) updateField("orbitRadius", n); return orbital.orbitRadius; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right", width: 100 }}
                />
            </Field>

            <Field label="Eccentricity" colors={colors}>
                <Input
                    type="number"
                    value={orbital.eccentricity ?? 0}
                    step={0.05}
                    onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n >= 0 && n < 1) updateField("eccentricity", n); return orbital.eccentricity; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                />
            </Field>

            <Field label="Period" colors={colors}>
                <Input
                    type="number"
                    value={orbital.orbitalPeriod ?? ""}
                    placeholder="auto"
                    onBlur={(v) => { if (v === "" || v == null) { updateField("orbitalPeriod", null); return ""; } const n = parseFloat(v); if (!isNaN(n) && n > 0) updateField("orbitalPeriod", n); return orbital.orbitalPeriod; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                />
            </Field>

            {!orbital?.useCalendar && <Field label={`Step`} colors={colors}>
                <Row style={{ alignItems: "center", gap: 4 }}>
                    <Icon value="remove" size="0.85em" hvBg={colors?.bg3} style={{ padding: 2, borderRadius: 3, opacity: orbital.useCalendar ? 0.3 : 1 }}
                        onClick={() => !orbital.useCalendar && updateField("step", (orbital.step ?? 0) - 1)} />
                    <Input
                        type="number"
                        value={orbital.useCalendar ? "(calendar)" : (orbital.step ?? 0)}
                        onBlur={(v) => { if (orbital.useCalendar) return orbital.step; const n = parseFloat(v); if (!isNaN(n)) updateField("step", n); return orbital.step; }}
                        colors={colors}
                        style={{ width: 44, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "center", opacity: orbital.useCalendar ? 0.3 : 1 }}
                    />
                    <Icon value="add" size="0.85em" hvBg={colors?.bg3} style={{ padding: 2, borderRadius: 3, opacity: orbital.useCalendar ? 0.3 : 1 }}
                        onClick={() => !orbital.useCalendar && updateField("step", (orbital.step ?? 0) + 1)} />
                </Row>
            </Field>}

            <Field label="Use Calendar" colors={colors}>
                <ToggleInput value={orbital.useCalendar ?? false} onToggle={(v) => updateField("useCalendar", !(orbital.useCalendar ?? false))} colors={colors} />
            </Field>

            <Field label="Offset°" colors={colors}>
                <Row style={{ alignItems: "center", gap: 4 }}>
                    <Icon value="remove" size="0.85em" hvBg={colors?.bg3} style={{ padding: 2, borderRadius: 3 }}
                        onClick={() => updateField("orbitOffset", ((orbital.orbitOffset ?? 0) - 15 + 360) % 360)} />
                    <Input
                        type="number"
                        value={orbital.orbitOffset ?? 0}
                        placeholder="0"
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n)) updateField("orbitOffset", ((n % 360) + 360) % 360); return orbital.orbitOffset ?? 0; }}
                        colors={colors}
                        style={{ width: 55, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "center" }}
                    />
                    <Icon value="add" size="0.85em" hvBg={colors?.bg3} style={{ padding: 2, borderRadius: 3 }}
                        onClick={() => updateField("orbitOffset", ((orbital.orbitOffset ?? 0) + 15) % 360)} />
                </Row>
            </Field>

            <SectionLabel label="Rotation" colors={colors} />

            <Field label="Rotate X" colors={colors}>
                <Input
                    type="number"
                    value={orbital.orbitTilt ?? 0}
                    onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n)) updateField("orbitTilt", n); return orbital.orbitTilt; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                />
            </Field>

            <Field label="Rotate Y" colors={colors}>
                <Input
                    type="number"
                    value={orbital.orbitYaw ?? 0}
                    onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n)) updateField("orbitYaw", n); return orbital.orbitYaw; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                />
            </Field>

            <Field label="Rotate Z" colors={colors}>
                <Input
                    type="number"
                    value={orbital.orbitRoll ?? 0}
                    onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n)) updateField("orbitRoll", n); return orbital.orbitRoll; }}
                    colors={colors}
                    style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                />
            </Field>

            <Field label="Dashed Orbit" colors={colors}>
                <ToggleInput value={orbital.dashedOrbit ?? false} onToggle={(v) => updateField("dashedOrbit", !(orbital.dashedOrbit ?? false))} colors={colors} />
            </Field>

            <SectionLabel label="Ring" colors={colors} />

            <Field label="Ring" colors={colors}>
                <ToggleInput value={orbital.hasRing ?? false} onToggle={(v) => updateField("hasRing", !(orbital.hasRing ?? false))} colors={colors} />
            </Field>

            {orbital.hasRing && (<>
                <Field label="Ring Color" colors={colors}>
                    <ColorInput value={orbital.ringColor ?? "#aa8866"} onSelect={(c) => updateField("ringColor", c)} 
                        width={50} style={{borderRadius: 5}} />
                </Field>
                <Field label="Ring Inner" colors={colors}>
                    <Input
                        type="number"
                        value={orbital.ringInnerRadius ?? 1.4}
                        step={0.1}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n > 0) updateField("ringInnerRadius", n); return orbital.ringInnerRadius; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>
                <Field label="Ring Outer" colors={colors}>
                    <Input
                        type="number"
                        value={orbital.ringOuterRadius ?? 2.2}
                        step={0.1}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n > 0) updateField("ringOuterRadius", n); return orbital.ringOuterRadius; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>
                <Field label="Ring Tilt°" colors={colors}>
                    <Input
                        type="number"
                        value={orbital.ringTilt ?? 15}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n)) updateField("ringTilt", n); return orbital.ringTilt; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>
            </>)}

            <SectionLabel label="Atmosphere" colors={colors} />

            <Field label="Atmosphere" colors={colors}>
                <ToggleInput value={orbital.hasAtmosphere ?? false} onToggle={(v) => updateField("hasAtmosphere", !(orbital.hasAtmosphere ?? false))} colors={colors} />
            </Field>

            {orbital.hasAtmosphere && (<>
                <Field label="Atmo Color" colors={colors}>
                    <ColorInput value={orbital.atmosphereColor ?? "#88ccff"} onSelect={(c) => updateField("atmosphereColor", c)} 
                        width={50} style={{borderRadius: 5}} />
                </Field>
                <Field label="Atmo Opacity" colors={colors}>
                    <Input
                        type="number"
                        value={orbital.atmosphereOpacity ?? 0.15}
                        step={0.05}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n >= 0 && n <= 1) updateField("atmosphereOpacity", n); return orbital.atmosphereOpacity; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>
            </>)}

            <Row style={{ marginTop: 10, padding: '6px 10px 2px', alignItems: 'center', fontSize: '0.75em', letterSpacing: '0.08em', textTransform: 'uppercase', color: colors?.bg4 || '#888' }}>
                <span style={{ flex: 1 }}>Sub-orbitals</span>
                <Icon
                    value="add"
                    size="1.1em"
                    hvBg={colors?.bg3}
                    style={{ padding: 2, borderRadius: 3, flexShrink: 0 }}
                    onClick={() => addSubOrbital?.(orbital.id)}
                />
            </Row>

            {(orbital.orbitals ?? []).length === 0 && (
                <div style={{ padding: '4px 14px 6px', fontSize: '0.82em', color: colors?.text_dark, opacity: 0.6 }}>
                    No sub-orbitals
                </div>
            )}

            <Column style={{ borderRadius: 5, margin: '0 10px 8px', gap: 2, fontSize: '0.9em', overflow: 'hidden' }}>
                {(orbital.orbitals ?? []).map((subOrb) => (
                    <OrbitalItem
                        key={subOrb.id}
                        orbital={subOrb}
                        selectedId={undefined}
                        colors={colors}
                        onSelect={(id) => onSelect?.(id)}
                        onRemove={(id) => removeOrbital?.(id)}
                        addSubOrbital={addSubOrbital}
                    />
                ))}
            </Column>
        </Column>
    );
};



/* ─── Main panel ─────────────────────────────────────────── */

export const SystemPanel = ({
    systemData,
    selectedId,
    onSelect,
    colors,
    updateCenter,
    updateLighting,
    addOrbital,
    addSubOrbital,
    updateOrbital,
    removeOrbital,
    zoomToSelected,
    onToggleZoomToSelected,
}) => {

    const lighting = systemData?.lighting ?? {};

    return <Column
        style={{
            width: 220,
            flexShrink: 0,
            background: colors?.bg1,
            borderRight: `1px solid ${colors?.bg}`,
            borderTop: `2px solid ${colors?.bg}`,
            overflow: "hidden auto",
            scrollbarWidth: "thin",
            fontSize: "0.92em",
            color: colors?.text,
        }}>

        <Section icon='settings' label='Settings' colors={colors} defaultOpen={false}>
            <Column style={{ padding: 5, gap: 4 }}>
                <Field label="Zoom to Selected" colors={colors}>
                    <ToggleInput value={zoomToSelected} onToggle={onToggleZoomToSelected} colors={colors} />
                    
                </Field>

                <SectionLabel label="Point Light" colors={colors} />

                <Field label="Intensity" colors={colors}>
                    <Input
                        type="number"
                        value={lighting.pointIntensity ?? 5}
                        step={0.5}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n >= 0) updateLighting({ pointIntensity: n }); return lighting.pointIntensity ?? 5; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>

                <Field label="Distance" colors={colors}>
                    <Input
                        type="number"
                        value={lighting.pointDistance ?? 1500}
                        step={100}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n > 0) updateLighting({ pointDistance: n }); return lighting.pointDistance ?? 1500; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>

                <Field label="Decay" colors={colors}>
                    <Input
                        type="number"
                        value={lighting.pointDecay ?? 0.1}
                        step={0.05}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n >= 0) updateLighting({ pointDecay: n }); return lighting.pointDecay ?? 0.1; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>

                <SectionLabel label="Ambient Light" colors={colors} />

                <Field label="Intensity" colors={colors}>
                    <Input
                        type="number"
                        value={lighting.ambientIntensity ?? 0.3}
                        step={0.05}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n >= 0) updateLighting({ ambientIntensity: n }); return lighting.ambientIntensity ?? 0.3; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>
            </Column>
        </Section>

        {/* Center */}
        <Section icon="star" label="Center" colors={colors} defaultOpen={false}>
            <Column style={{ padding: 5, gap: 4 }}>
                <Field label="Entity" colors={colors}>
                    {systemData?.center?.entityId ? (
                        <EntityBadge entityId={systemData.center.entityId} colors={colors} onClear={() => updateCenter({ entityId: null })} />
                    ) : (
                        <Icon value="add" size="0.9em" hvBg={colors?.bg3} style={{ padding: 2, borderRadius: 3 }}
                            onClick={(e) => {
                                const openMenu = useMenuStore.getState().openRoot;
                                openMenu('select-entity-menu', {
                                    type: 'select-entity-menu',
                                    position: { x: e.clientX, y: e.clientY },
                                    onSelectEntity: (ent) => {
                                        updateCenter({ entityId: ent.id });
                                        useMenuStore.getState().closeGroup('select-entity-menu');
                                    },
                                });
                            }}
                        />
                    )}
                </Field>

                <Field label="Label" colors={colors}>
                    <Input
                        value={systemData?.center?.label ?? ""}
                        onBlur={(v) => { updateCenter({ label: v }); return v; }}
                        colors={colors}
                        style={{ width: 100, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px" }}
                    />
                </Field>

                <Field label="Type" colors={colors}>
                    <Row style={{ border: `1px solid ${colors?.bg3}`, borderRadius: 4, overflow: 'hidden' }}>
                        {RENDER_TYPES.map((t) => (
                            <div
                                key={t}
                                onClick={() => updateCenter({ renderFormat: t })}
                                style={{
                                    padding: '2px 10px',
                                    fontSize: '0.8em',
                                    cursor: 'pointer',
                                    background: (systemData?.center?.renderFormat ?? 'sphere') === t ? colors?.bg3 : colors?.bg2,
                                    color: (systemData?.center?.renderFormat ?? 'sphere') === t ? '#fff' : colors?.text_dark,
                                }}
                            >
                                {t}
                            </div>
                        ))}
                    </Row>
                </Field>

                {(systemData?.center?.renderFormat === 'model') && (
                    <ModelDropZone
                        filePath={systemData?.center?.modelFilePath}
                        onSet={(p) => updateCenter({ modelFilePath: p })}
                        onClear={() => updateCenter({ modelFilePath: null })}
                        colors={colors}
                    />
                )}

                {(systemData?.center?.renderFormat !== 'model') && (
                    <ImageDropZone
                        filePath={systemData?.center?.textureFilePath}
                        onSet={(p) => updateCenter({ textureFilePath: p })}
                        onClear={() => updateCenter({ textureFilePath: null })}
                        colors={colors}
                    />
                )}

                <Field label="Color" colors={colors}>
                    <ColorInput value={systemData?.center?.color} onSelect={(c) => updateCenter({ color: c })} 
                        width={50} style={{borderRadius: 5}} />
                </Field>

                <Field label="Size" colors={colors}>
                    <Input
                        type="number"
                        value={systemData?.center?.size ?? 3}
                        onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n > 0) updateCenter({ size: n }); return systemData?.center?.size; }}
                        colors={colors}
                        style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                    />
                </Field>

                <Field label="Atmosphere" colors={colors}>
                    <ToggleInput value={systemData?.center?.hasAtmosphere ?? false} onToggle={(v) => updateCenter({ hasAtmosphere: !(systemData?.center?.hasAtmosphere ?? false) })} colors={colors} />
                </Field>

                {systemData?.center?.hasAtmosphere && (<>
                    <Field label="Atmo Color" colors={colors}>
                        <ColorInput value={systemData?.center?.atmosphereColor ?? "#88ccff"} onSelect={(c) => updateCenter({ atmosphereColor: c })} 
                            width={50} style={{borderRadius: 5}} />
                    </Field>
                    <Field label="Atmo Opacity" colors={colors}>
                        <Input
                            type="number"
                            value={systemData?.center?.atmosphereOpacity ?? 0.15}
                            step={0.05}
                            onBlur={(v) => { const n = parseFloat(v); if (!isNaN(n) && n >= 0 && n <= 1) updateCenter({ atmosphereOpacity: n }); return systemData?.center?.atmosphereOpacity; }}
                            colors={colors}
                            style={{ width: 60, fontSize: "0.85em", background: colors?.bg2, border: "none", borderRadius: 4, padding: "2px 6px", textAlign: "right" }}
                        />
                    </Field>
                </>)}
            </Column>
        </Section>

        {/* Orbitals */}
        <Section
            icon="orbit"
            label="Orbitals"
            colors={colors}
            defaultOpen={false}
            variableBorder={true}
            options={
                <Icon
                    value="add"
                    size="1em"
                    hvBg={colors?.bg3}
                    onClick={(e) => { e.stopPropagation(); addOrbital(); }}
                    style={{ padding: 2, borderRadius: 3 }}
                />
            }
        >
            <Column style={{ borderRadius: 5, margin: 10, gap: 2, fontSize: '0.9em', overflow: 'hidden' }}>
                {(systemData?.orbitals ?? []).map((orb) => (
                    <OrbitalItem
                        key={orb.id}
                        orbital={orb}
                        selectedId={selectedId}
                        colors={colors}
                        onSelect={onSelect}
                        onRemove={removeOrbital}
                        addSubOrbital={addSubOrbital}
                    />
                ))}
            </Column>
        </Section>

    </Column>
};


/* ─── Floating selected-orbital info (absolute over the scene) ── */

export const SelectedOrbitalInfo = ({ systemData, selectedId, onSelect, colors, updateOrbital, addSubOrbital, removeOrbital }) => {
    const orbital = findOrbitalById(systemData?.orbitals ?? [], selectedId);
    if (!orbital) return null;

    return (
        <Column style={{
            position: 'absolute',
            top: 45,
            bottom: 8,
            left: 5,
            borderRadius: 5,
            zIndex: 5,
            background: colors?.bg1,
            overflow: 'hidden',
            fontSize: '0.92em',
            color: colors?.text,
            minWidth: 210,
            minHeight: 0,
        }}>
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5, flexShrink: 0 }}>
                <OrbitalIcon orbital={orbital} />
                <b style={{ marginLeft: 5, fontSize: '1.1em', color: colors?.text, maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <OrbitalName orbital={orbital} fallback="Unnamed" />
                </b>
                <GSpacer />
                <Icon value='close' size='1.1em' style={{ marginRight: 5 }} onClick={() => onSelect(null)} color={colors?.red} />
            </Row>

            <Column style={{ overflow: 'hidden auto', scrollbarWidth: 'thin', paddingBottom: 5, flex: 1, minHeight: 0 }}>
                
                
                <OrbitalDetail
                    orbital={orbital}
                    colors={colors}
                    updateOrbital={updateOrbital}
                    addSubOrbital={addSubOrbital}
                    removeOrbital={removeOrbital}
                    onSelect={onSelect}
                />
                
            </Column>
        </Column>
    );
};
