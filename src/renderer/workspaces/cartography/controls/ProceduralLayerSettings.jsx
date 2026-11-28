import { useCallback, useEffect, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../../common/dom"
import { ColorInput, Input } from "../../../common/input";
import { generateLandmass, renderHeightmapPreview } from "../surface/utils/marchingSquares";
import { useMenuStore } from "../../../stores/useMenuStore";
import { capitalize } from "../../../utils/helpers";
import { useImage } from "../../../utils/hooks/useImage";
import { SectionLabel } from "./utils";

const WORLD_SIZE_OPTIONS = [
    { label: '2048 × 1024', short: '2K', value: '2048x1024', size: { w: 2048, h: 1024 } },
    { label: '4096 × 2048', short: '4K', value: '4096x2048', size: { w: 4096, h: 2048 } },
];

const FLEXIBLE_SIZE_OPTIONS = [
    { label: '2048 × 1024', short: '2K 2:1', value: '2048x1024', size: { w: 2048, h: 1024 } },
    { label: '2048 × 2048', short: '2K sq',  value: '2048x2048', size: { w: 2048, h: 2048 } },
    { label: '2048 × 4096', short: '2K 1:2', value: '2048x4096', size: { w: 2048, h: 4096 } },
    { label: '4096 × 2048', short: '4K 2:1', value: '4096x2048', size: { w: 4096, h: 2048 } },
    { label: '4096 × 4096', short: '4K sq',  value: '4096x4096', size: { w: 4096, h: 4096 } },
];

const ALL_SIZE_OPTIONS = [...WORLD_SIZE_OPTIONS, ...FLEXIBLE_SIZE_OPTIONS.filter((o) => !WORLD_SIZE_OPTIONS.some((w) => w.value === o.value))];

const sizeToPreset = (size) => {
    const match = ALL_SIZE_OPTIONS.find((o) => o.size.w === size?.w && o.size.h === size?.h);
    return match?.value ?? '4096x2048';
};

// ── helpers ──────────────────────────────────────────────────────────────


const SettingRow = ({ label, children }) => (
    <Row style={{ padding: '3px 10px', alignItems: 'center', gap: 6 }}>
        <div style={{ flexShrink: 0 }}>{label}</div>
        <GSpacer />
        {children}
    </Row>
);

const WORLD_APPEARANCE_MODES = [
    { value: 'stylized', label: 'Stylized' },
    { value: 'heightmap', label: 'Heightmap' },
    { value: 'political', label: 'Political' },
    { value: 'antique', label: 'Antique' },
    { value: 'topographic', label: 'Topographic' },
    { value: 'moisture', label: 'Moisture' },
    { value: 'temperature', label: 'Temperature' },
    { value: 'runoff', label: 'Runoff' },
    { value: 'biome', label: 'Biome' },
];

const AppearanceSelect = ({ value, onChange, colors }) => (
    <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
            background: colors?.bg3 ?? '#333',
            color: colors?.text ?? '#eee',
            border: `1px solid ${colors?.border ?? '#555'}`,
            borderRadius: 4,
            padding: '2px 6px',
            fontSize: '0.85em',
            cursor: 'pointer',
            flex: 1,
        }}
    >
        {WORLD_APPEARANCE_MODES.map(m => (
            <option key={m.value} value={m.value}>{m.label}</option>
        ))}
    </select>
);

const normalizeAppearanceMode = (mode) => {
    if (mode === 'physical') return 'stylized';
    if (WORLD_APPEARANCE_MODES.some((m) => m.value === mode)) return mode;
    return 'stylized';
};

const ENV_OVERLAY_MODES = [
    { value: 'none', label: 'None' },
    { value: 'moisture', label: 'Moisture' },
    { value: 'temperature', label: 'Temperature' },
    { value: 'runoff', label: 'Runoff' },
    { value: 'biome', label: 'Biome' },
];

const NumInput = ({ value, min, max, step, onBlur, style }) => (
    <Input
        type="number"
        value={value}
        onBlur={onBlur}
        blurOnEnter
        style={{ width: 70, textAlign: 'right', ...style }}
        {...(min  !== undefined ? { min }  : {})}
        {...(max  !== undefined ? { max }  : {})}
        {...(step !== undefined ? { step } : {})}
    />
);

// ── Landmass generator ───────────────────────────────────────────────────

/** Thumbnail for a single texture in the collection grid */
const TextureCollectionImage = ({ imagePath, colors, layer, updateLayer }) => {
    const imgData = useImage(imagePath);

    const handleContextMenu = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        openMenu('texture-collection-ctx', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            sections: [{ options: [
                { label: 'Remove Texture', icon: 'delete', color: '#e06060', action: () => {
                    const newCollection = (layer?.textureCollection || []).filter((p) => p !== imagePath);
                    updateLayer(layer.id, { textureCollection: newCollection });
                    closeMenu('texture-collection-ctx');
                }},
            ]}],
        });
    }, [imagePath, layer, updateLayer]);

    return (
        <div
            style={{
                width: 44, height: 44, borderRadius: 4, overflow: 'hidden',
                border: `1px solid ${colors?.bg3}`,
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: colors?.bg2,
            }}
            title={imagePath}
            onContextMenu={handleContextMenu}
        >
            {imgData?.src
                ? <img src={imgData.src} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'cover' }} />
                : <Icon value='image' style={{ opacity: 0.3 }} />
            }
        </div>
    );
};

const PREVIEW_W = 150;
const PREVIEW_H = 150;

const LandmassGenerator = ({ layer, colors, updateLayer }) => {
    const [cfg, setCfg] = useState(() => ({
        seed:           Math.floor(Math.random() * 99999),
        size:           800,
        scale:          4,
        octaves:        6,
        persistence:    0.5,
        lacunarity:     2.0,
        falloffStrength: 1.8,
    }));

    const canvasRef      = useRef(null);
    const contoursRef    = useRef([]);
    const [generating, setGenerating] = useState(false);

    // Re-render preview whenever cfg changes (debounced to avoid queuing
    // expensive heightmap computations on rapid slider adjustments)
    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        setGenerating(true);
        // Debounce: wait 200ms after last change before regenerating
        const debounceTimer = setTimeout(() => {
            const id = requestAnimationFrame(() => {
                const ctx = canvas.getContext('2d');
                const { heightmap, cols, rows, contours } = generateLandmass({
                    seed:           cfg.seed,
                    scale:          cfg.scale,
                    octaves:        cfg.octaves,
                    persistence:    cfg.persistence,
                    lacunarity:     cfg.lacunarity,
                    waterLevel:     0.45,
                    falloffStrength: cfg.falloffStrength,
                });
                contoursRef.current = contours;
                renderHeightmapPreview(ctx, PREVIEW_W, PREVIEW_H, heightmap, cols, rows, 0.45, contours, layer?.landColor ?? '#ffffff');

                // Build drag image immediately after canvas render (avoids stale preview)
                const img = new Image(PREVIEW_W, PREVIEW_H);
                img.src = canvas.toDataURL('image/png');
                dragImgRef.current = img;

                setGenerating(false);
            });
            // Store the rAF id for cleanup
            canvas._gwfRafId = id;
        }, 200);
        return () => {
            clearTimeout(debounceTimer);
            if (canvas._gwfRafId) cancelAnimationFrame(canvas._gwfRafId);
        };
    }, [cfg, layer?.landColor]);

    const randomize = useCallback(() =>
        setCfg((prev) => ({ ...prev, seed: Math.floor(Math.random() * 99999) })),
    []);

    const set = useCallback((patch) => setCfg((prev) => ({ ...prev, ...patch })), []);

    const dragImgRef = useRef(null);

    const onDragStart = useCallback((e) => {
        const payload = JSON.stringify({
            ...cfg,
            contours: contoursRef.current,
        });
        e.dataTransfer.setData('application/landmass', payload);
        e.dataTransfer.effectAllowed = 'copy';
        const img = dragImgRef.current;
        if (img) {
            e.dataTransfer.setDragImage(img, PREVIEW_W / 2, PREVIEW_H / 2);
        }
    }, [cfg]);

    return (
        <Column style={{ gap: 2 }}>
            {/* Generate button + hint */}
            <Row style={{ padding: '2px 10px 4px', alignItems: 'center', gap: 6 }}>
                <div style={{ fontSize: '0.78em', color: colors?.bg4 ?? '#888' }}>Drag to map to place</div>
                <GSpacer />
                <Icon
                    value="refresh"
                    label="Generate"
                    size="0.95em"
                    fillOnHover
                    hvBg={colors?.bg3}
                    bg={colors?.bg2}
                    onClick={randomize}
                    style={{ padding: '4px 10px', borderRadius: 4, cursor: 'pointer' }}
                />
            </Row>

            {/* Preview */}
            <Row style={{ justifyContent: 'center' }}>
                <canvas
                    ref={canvasRef}
                    width={PREVIEW_W}
                    height={PREVIEW_H}
                    draggable
                    onDragStart={onDragStart}
                    style={{
                        display: 'block',
                        width: PREVIEW_W,
                        height: PREVIEW_H,
                        borderRadius: 4,
                        //border: `1.5px solid ${colors?.bg3}`,
                        cursor: generating ? 'wait' : 'grab',
                        opacity: generating ? 0.6 : 1,
                        background: 'transparent'
                    }}
                    title="Drag onto the map to place this landmass"
                />
            </Row>

            <SettingRow label="Color">
                <ColorInput
                    value={layer?.landColor ?? '#ffffff'}
                    onSelect={(c) => updateLayer(layer.id, { landColor: c })}
                    height={22} width={44}
                    style={{ borderRadius: 3 }}
                />
            </SettingRow>
            

            <SettingRow label="Seed">
                <NumInput value={cfg.seed} min={0} step={1} onBlur={(v) => set({ seed: Math.round(v) })} />
            </SettingRow>
            <SettingRow label="Size">
                <NumInput value={cfg.size} min={50} step={50} onBlur={(v) => set({ size: v })} />
            </SettingRow>
            <SettingRow label="Scale">
                <NumInput value={cfg.scale} min={0.5} max={20} step={0.5} onBlur={(v) => set({ scale: v })} />
            </SettingRow>
            <SettingRow label="Falloff">
                <NumInput value={cfg.falloffStrength} min={0.5} max={5} step={0.1} onBlur={(v) => set({ falloffStrength: v })} />
            </SettingRow>
            <SettingRow label="Octaves">
                <NumInput value={cfg.octaves} min={1} max={12} step={1} onBlur={(v) => set({ octaves: Math.round(v) })} />
            </SettingRow>
            <SettingRow label="Persistence">
                <NumInput value={cfg.persistence} min={0.01} max={1} step={0.05} onBlur={(v) => set({ persistence: v })} />
            </SettingRow>
        </Column>
    );
};


// ── Texture collection drop zone + grid ──────────────────────────────────

const TextureCollectionSection = ({ layer, colors, updateLayer }) => {
    const [draggingOver, setDraggingOver] = useState(false);
    const textures = layer?.textureCollection || [];

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDraggingOver(false);
        const existing = layer?.textureCollection || [];
        const existingSet = new Set(existing);

        // Multi-file drop
        const multiPaths = e.dataTransfer.getData('application/file-paths');
        if (multiPaths) {
            try {
                const paths = JSON.parse(multiPaths);
                if (Array.isArray(paths) && paths.length > 0) {
                    const newPaths = paths.filter((p) => p && !existingSet.has(p));
                    if (newPaths.length) {
                        updateLayer(layer.id, { textureCollection: [...existing, ...newPaths] });
                    }
                    return;
                }
            } catch {}
        }

        // Single file fallback
        const relFiles = e.dataTransfer.getData('application/file-path');
        const fileKind = e.dataTransfer.getData('application/file-kind');
        if (fileKind && fileKind !== 'image') return;
        if (relFiles && !existingSet.has(relFiles)) {
            updateLayer(layer.id, { textureCollection: [...existing, relFiles] });
        }
    }, [layer, updateLayer]);

    return (
        <>
            <SectionLabel label="Textures" colors={colors} />

            {/* Grid of texture thumbnails */}
            {textures.length > 0 && (
                <Row style={{ flexWrap: 'wrap', gap: 4, padding: '4px 10px' }}>
                    {textures.map((path) => (
                        <TextureCollectionImage
                            key={path}
                            imagePath={path}
                            colors={colors}
                            layer={layer}
                            updateLayer={updateLayer}
                        />
                    ))}
                </Row>
            )}

            {/* Drop zone */}
            <div
                onDragOver={(e) => { e.preventDefault(); setDraggingOver(true); }}
                onDragLeave={() => setDraggingOver(false)}
                onDrop={handleDrop}
                style={{
                    margin: '4px 10px 6px',
                    padding: '12px 8px',
                    borderRadius: 4,
                    border: `1.5px dashed ${draggingOver ? (colors?.accent || '#5599ff') : (colors?.bg4 || '#555')}`,
                    background: draggingOver ? (colors?.bg3) : 'transparent',
                    textAlign: 'center',
                    fontSize: '0.78em',
                    color: colors?.bg4 || '#888',
                    cursor: 'default',
                }}
            >
                {draggingOver ? 'Drop texture here' : 'Drag tileable images here'}
            </div>
        </>
    );
};


export const ProceduralLayerSettings = ({ layer, colors, entityId, updateLayer }) => {
    const mode    = layer?.mode    ?? 'landmass';
    const size    = layer?.size    ?? { w: 4096, h: 2048 };
    const isNoise = mode === 'noise';
    const isWorld = mode === 'world';
    const isLandmass = mode === 'landmass';
    // ── world config ──────────────────────────────────────────────────────
    const wc = layer?.worldConfig ?? {};
    const worldAppearanceMode = normalizeAppearanceMode(wc.appearanceMode);
    const isTopographicAppearance = worldAppearanceMode === 'topographic';
    const isAntiqueAppearance = worldAppearanceMode === 'antique';
    const setWorldConfig = useCallback((patch) =>
        updateLayer(layer.id, { worldConfig: { ...wc, ...patch } }),
        [layer?.id, JSON.stringify(wc), updateLayer], // eslint-disable-line react-hooks/exhaustive-deps
    );
    const environment = wc.environment ?? {};
    const setEnvironmentConfig = useCallback((patch) =>
        setWorldConfig((() => {
            const { biomeColors: patchBiomeColors, ...restPatch } = patch;
            return {
                environment: {
                    overlayMode: environment.overlayMode ?? 'none',
                    overlayOpacity: environment.overlayOpacity ?? 0.45,
                    overlayLandOnly: environment.overlayLandOnly ?? false,
                    moistureBias: environment.moistureBias ?? 0,
                    temperatureBias: environment.temperatureBias ?? 0,
                    runoffGain: environment.runoffGain ?? 1,
                    erosionCoupling: environment.erosionCoupling ?? 0.12,
                    biomeBlend: environment.biomeBlend ?? 0,
                    biomeColors: { ...(environment.biomeColors ?? {}), ...(patchBiomeColors ?? {}) },
                    ...restPatch,
                },
            };
        })()),
        [environment, setWorldConfig],
    );

    // ── size ──────────────────────────────────────────────────────────────
    const handleModeChange = useCallback((nextMode) => {
        if (nextMode === mode) return;

        if (nextMode === 'world') {
            const nextW = Math.max(1, Math.round(size?.w ?? 2048));
            const nextH = Math.max(1, Math.round(nextW / 2));
            updateLayer(layer.id, {
                mode: 'world',
                size: { w: nextW, h: nextH },
                worldConfig: {
                    seed: 42,
                    noiseScale: 1.8,
                    octaves: 6,
                    persistence: 0.5,
                    lacunarity: 2.0,
                    waterLevel: 0.5,
                    waterColor: '#2a5298',
                    coastalColor: '#5b9bd5',
                    landColor: '#7a9e5f',
                    coastalRange: 48,
                    coastalStrength: 0.8,
                    coastalFalloff: 3.0,
                    appearanceMode: 'physical',
                    ...wc,
                },
            });
            return;
        }

        updateLayer(layer.id, { mode: nextMode });
    }, [layer?.id, mode, size?.w, updateLayer, wc]);

    // ── landmass group selector ───────────────────────────────────────────
    const selectLandmassGroup = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const groups = [...new Set(
            (layer?.collection || []).map((s) => s.group).filter(Boolean)
        )].sort();

        if (groups.length === 0) return;

        const collectionGroup = groups?.map((g) => ({ label: capitalize(g), value: g })) || [];

        openMenu('landmass-group-select', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: collectionGroup,
            onSelect: (item) => {
                updateLayer(layer.id, { landmassGroup: item.value });
                closeMenu('landmass-group-select');
            },
            onRemove: () => {
                updateLayer(layer.id, { landmassGroup: null });
                closeMenu('landmass-group-select');
            }
        });
    }, [layer, updateLayer]);

    return (
        <Column style={{ fontSize: '0.9em', overflow: 'hidden auto', gap: 5, paddingBottom: 8, scrollbarWidth: 'thin' }}>

            {/* ── Mode Toggle ── */}
            <SectionLabel label="Mode" colors={colors} />
            <Row style={{ margin: '2px 10px', borderRadius: 4, background: colors?.bg2, overflow: 'hidden', flexShrink: 0 }}>
                {['world', 'noise', 'landmass'].map((m) => (
                    <div
                        key={m}
                        className='transition'
                        onClick={() => handleModeChange(m)}
                        style={{
                            flex: 1,
                            textAlign: 'center',
                            padding: '5px 0',
                            cursor: 'pointer',
                            fontSize: '0.85em',
                            fontWeight: mode === m ? 600 : 400,
                            background: mode === m ? colors?.bg3 : 'transparent',
                            color: mode === m ? colors?.text : (colors?.text_dark),
                        }}
                    >
                        {m === 'noise' ? 'Noise' : m === 'landmass' ? 'Landmass' : 'World'}
                    </div>
                ))}
            </Row>

            {/* ── Size ── */}
            <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>
                <SectionLabel label="Size" colors={colors} />
                {isWorld ? (
                    <Row style={{ margin: '3px 10px', borderRadius: 4, overflow: 'hidden', border: `1px solid ${colors?.bg}` }}>
                        {WORLD_SIZE_OPTIONS.map((opt) => {
                            const active = sizeToPreset(size) === opt.value;
                            return (
                                <div
                                    key={opt.value}
                                    title={opt.label}
                                    onClick={() => updateLayer(layer.id, { size: opt.size })}
                                    style={{
                                        flex: 1,
                                        textAlign: 'center',
                                        padding: '4px 0',
                                        cursor: 'pointer',
                                        fontSize: '0.85em',
                                        fontWeight: active ? 600 : 400,
                                        background: active ? colors?.blue : 'transparent',
                                        color: active ? '#fff' : colors?.text_dark,
                                        transition: 'background 0.15s',
                                    }}
                                >
                                    {opt.short}
                                </div>
                            );
                        })}
                    </Row>
                ) : (
                    <Row style={{ margin: '3px 10px', borderRadius: 4, overflow: 'hidden', border: `1px solid ${colors?.bg}`, flexWrap: 'wrap' }}>
                        {FLEXIBLE_SIZE_OPTIONS.map((opt) => {
                            const active = sizeToPreset(size) === opt.value;
                            return (
                                <div
                                    key={opt.value}
                                    title={opt.label}
                                    onClick={() => updateLayer(layer.id, { size: opt.size })}
                                    style={{
                                        flex: '1 1 auto',
                                        textAlign: 'center',
                                        padding: '4px 6px',
                                        cursor: 'pointer',
                                        fontSize: '0.82em',
                                        fontWeight: active ? 600 : 400,
                                        background: active ? colors?.blue : 'transparent',
                                        color: active ? '#fff' : colors?.text_dark,
                                        transition: 'background 0.15s',
                                        whiteSpace: 'nowrap',
                                    }}
                                >
                                    {opt.short}
                                </div>
                            );
                        })}
                    </Row>
                )}
                <SettingRow label="W × H">
                    <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>
                        {size.w} × {size.h}
                    </div>
                </SettingRow>
            </Column>

            {/* ══════════════════════════════════════════════════════════════ */}
            {/*                    WORLD MODE                                  */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {isWorld && <>
                
                <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>

                    <SectionLabel label="Appearance" colors={colors} />
                    <SettingRow label="Style">
                        <AppearanceSelect
                            value={worldAppearanceMode}
                            onChange={(v) => setWorldConfig({ appearanceMode: v })}
                            colors={colors}
                        />
                    </SettingRow>
                    

                    {!isAntiqueAppearance && (
                        <SettingRow label="Land Color">
                            <ColorInput
                                value={wc.landColor ?? '#7a9e5f'}
                                onSelect={(c) => setWorldConfig({ landColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {isTopographicAppearance && (
                        <SettingRow label="Highland Color">
                            <ColorInput
                                value={wc.topographicHighLandColor ?? '#b49f74'}
                                onSelect={(c) => setWorldConfig({ topographicHighLandColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    <SettingRow label="Water Level">
                        <NumInput
                            value={wc.waterLevel ?? 0.5}
                            min={0} max={1} step={0.01}
                            onBlur={(v) => setWorldConfig({ waterLevel: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    
                    {!isAntiqueAppearance && (
                        <SettingRow label="Coastline">
                            <ColorInput
                                value={wc.coastalColor ?? '#5b9bd5'}
                                onSelect={(c) => setWorldConfig({ coastalColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {!isAntiqueAppearance && (
                        <SettingRow label="Water Color">
                            <ColorInput
                                value={wc.waterColor ?? '#2a5298'}
                                onSelect={(c) => setWorldConfig({ waterColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {!isAntiqueAppearance && worldAppearanceMode !== 'political' && (
                        <SettingRow label="Deep Water">
                            <ColorInput
                                value={wc.deepWaterColor ?? '#18305a'}
                                onSelect={(c) => setWorldConfig({ deepWaterColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}
                    
                    <SettingRow label="Coastal Range">
                        <NumInput
                            value={wc.coastalRange ?? 48}
                            min={1} max={256} step={1}
                            onBlur={(v) => setWorldConfig({ coastalRange: Math.max(1, Math.min(256, Math.round(v))) })} 
                        />
                    </SettingRow>
                    <SettingRow label="Coastal Lift">
                        <NumInput
                            value={wc.coastalStrength ?? 0.8}
                            min={0} max={1} step={0.05}
                            onBlur={(v) => setWorldConfig({ coastalStrength: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Coastal Falloff">
                        <NumInput
                            value={wc.coastalFalloff ?? 3.0}
                            min={0.5} max={10} step={0.5}
                            onBlur={(v) => setWorldConfig({ coastalFalloff: Math.max(0.5, Math.min(10, v)) })}
                        />
                    </SettingRow>

                </Column>

                <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>

                        <SectionLabel label="Noise" colors={colors} />
                        <SettingRow label="Seed">
                            <Row style={{ gap: 4, alignItems: 'center' }}>
                                <NumInput
                                    value={wc.seed ?? 42}
                                    min={0} step={1}
                                    onBlur={(v) => setWorldConfig({ seed: Math.round(v) })}
                                    style={{ width: 100 }}
                                />
                                <Icon
                                    value="refresh"
                                    size="0.9em"
                                    fillOnHover
                                    hvBg={colors?.bg3}
                                    bg={colors?.bg2}
                                    onClick={() => setWorldConfig({ seed: Math.floor(Math.random() * 999999999) })}
                                    style={{ padding: '3px 6px', borderRadius: 4, cursor: 'pointer' }}
                                />
                            </Row>
                        </SettingRow>
                        <SettingRow label="Scale">
                            <NumInput value={wc.noiseScale ?? 1.8} min={0.1} max={10} step={0.1} onBlur={(v) => setWorldConfig({ noiseScale: v })} />
                        </SettingRow>
                        <SettingRow label="Octaves">
                            <NumInput value={wc.octaves ?? 6} min={1} max={12} step={1} onBlur={(v) => setWorldConfig({ octaves: Math.round(v) })} />
                        </SettingRow>
                        <SettingRow label="Persistence">
                            <NumInput value={wc.persistence ?? 0.5} min={0.01} max={1} step={0.05} onBlur={(v) => setWorldConfig({ persistence: v })} />
                        </SettingRow>
                        <SettingRow label="Lacunarity">
                            <NumInput value={wc.lacunarity ?? 2.0} min={1} max={4} step={0.1} onBlur={(v) => setWorldConfig({ lacunarity: v })} />
                        </SettingRow>
                </Column>
            </>}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/*                    NOISE MODE                                 */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {isNoise && <>

                <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>

                    <SectionLabel label="Appearance" colors={colors} />
                    <SettingRow label="Style">
                        <AppearanceSelect
                            value={worldAppearanceMode}
                            onChange={(v) => setWorldConfig({ appearanceMode: v })}
                            colors={colors}
                        />
                    </SettingRow>

                    {!isAntiqueAppearance && (
                        <SettingRow label="Land Color">
                            <ColorInput
                                value={wc.landColor ?? '#7a9e5f'}
                                onSelect={(c) => setWorldConfig({ landColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {isTopographicAppearance && (
                        <SettingRow label="Highland Color">
                            <ColorInput
                                value={wc.topographicHighLandColor ?? '#b49f74'}
                                onSelect={(c) => setWorldConfig({ topographicHighLandColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    <SettingRow label="Water Level">
                        <NumInput
                            value={wc.waterLevel ?? 0.5}
                            min={0} max={1} step={0.01}
                            onBlur={(v) => setWorldConfig({ waterLevel: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>

                    {!isAntiqueAppearance && (
                        <SettingRow label="Coastline">
                            <ColorInput
                                value={wc.coastalColor ?? '#5b9bd5'}
                                onSelect={(c) => setWorldConfig({ coastalColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {!isAntiqueAppearance && (
                        <SettingRow label="Water Color">
                            <ColorInput
                                value={wc.waterColor ?? '#2a5298'}
                                onSelect={(c) => setWorldConfig({ waterColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {!isAntiqueAppearance && worldAppearanceMode !== 'political' && (
                        <SettingRow label="Deep Water">
                            <ColorInput
                                value={wc.deepWaterColor ?? '#18305a'}
                                onSelect={(c) => setWorldConfig({ deepWaterColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    <SettingRow label="Coastal Range">
                        <NumInput
                            value={wc.coastalRange ?? 48}
                            min={1} max={256} step={1}
                            onBlur={(v) => setWorldConfig({ coastalRange: Math.max(1, Math.min(256, Math.round(v))) })}
                        />
                    </SettingRow>
                    <SettingRow label="Coastal Lift">
                        <NumInput
                            value={wc.coastalStrength ?? 0.8}
                            min={0} max={1} step={0.05}
                            onBlur={(v) => setWorldConfig({ coastalStrength: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Coastal Falloff">
                        <NumInput
                            value={wc.coastalFalloff ?? 3.0}
                            min={0.5} max={10} step={0.5}
                            onBlur={(v) => setWorldConfig({ coastalFalloff: Math.max(0.5, Math.min(10, v)) })}
                        />
                    </SettingRow>

                </Column>

                <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>

                    <SectionLabel label="Noise" colors={colors} />
                    <SettingRow label="Seed">
                        <Row style={{ gap: 4, alignItems: 'center' }}>
                            <NumInput
                                value={wc.seed ?? 42}
                                min={0} step={1}
                                onBlur={(v) => setWorldConfig({ seed: Math.round(v) })}
                                style={{ width: 100 }}
                            />
                            <Icon
                                value="refresh"
                                size="0.9em"
                                fillOnHover
                                hvBg={colors?.bg3}
                                bg={colors?.bg2}
                                onClick={() => setWorldConfig({ seed: Math.floor(Math.random() * 999999999) })}
                                style={{ padding: '3px 6px', borderRadius: 4, cursor: 'pointer' }}
                            />
                        </Row>
                    </SettingRow>
                    <SettingRow label="Scale">
                        <NumInput value={wc.noiseScale ?? 1.8} min={0.1} max={10} step={0.1} onBlur={(v) => setWorldConfig({ noiseScale: v })} />
                    </SettingRow>
                    <SettingRow label="Octaves">
                        <NumInput value={wc.octaves ?? 6} min={1} max={12} step={1} onBlur={(v) => setWorldConfig({ octaves: Math.round(v) })} />
                    </SettingRow>
                    <SettingRow label="Persistence">
                        <NumInput value={wc.persistence ?? 0.5} min={0.01} max={1} step={0.05} onBlur={(v) => setWorldConfig({ persistence: v })} />
                    </SettingRow>
                    <SettingRow label="Lacunarity">
                        <NumInput value={wc.lacunarity ?? 2.0} min={1} max={4} step={0.1} onBlur={(v) => setWorldConfig({ lacunarity: v })} />
                    </SettingRow>

                </Column>
            </>}

            {/* ══════════════════════════════════════════════════════════════ */}
            {/*                  LANDMASS MODE                                */}
            {/* ══════════════════════════════════════════════════════════════ */}
            {isLandmass && <>

                <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>

                    <SectionLabel label="Appearance" colors={colors} />
                    <SettingRow label="Style">
                        <AppearanceSelect
                            value={worldAppearanceMode}
                            onChange={(v) => setWorldConfig({ appearanceMode: v })}
                            colors={colors}
                        />
                    </SettingRow>

                    {!isAntiqueAppearance && (
                        <SettingRow label="Land Color">
                            <ColorInput
                                value={wc.landColor ?? '#7a9e5f'}
                                onSelect={(c) => setWorldConfig({ landColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {isTopographicAppearance && (
                        <SettingRow label="Highland Color">
                            <ColorInput
                                value={wc.topographicHighLandColor ?? '#b49f74'}
                                onSelect={(c) => setWorldConfig({ topographicHighLandColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    <SettingRow label="Water Level">
                        <NumInput
                            value={wc.waterLevel ?? 0.5}
                            min={0} max={1} step={0.01}
                            onBlur={(v) => setWorldConfig({ waterLevel: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>

                    {!isAntiqueAppearance && (
                        <SettingRow label="Coastline">
                            <ColorInput
                                value={wc.coastalColor ?? '#5b9bd5'}
                                onSelect={(c) => setWorldConfig({ coastalColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {!isAntiqueAppearance && (
                        <SettingRow label="Water Color">
                            <ColorInput
                                value={wc.waterColor ?? '#2a5298'}
                                onSelect={(c) => setWorldConfig({ waterColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    {!isAntiqueAppearance && worldAppearanceMode !== 'political' && (
                        <SettingRow label="Deep Water">
                            <ColorInput
                                value={wc.deepWaterColor ?? '#18305a'}
                                onSelect={(c) => setWorldConfig({ deepWaterColor: c })}
                                height={20} width={36}
                                style={{ borderRadius: 3 }}
                            />
                        </SettingRow>
                    )}

                    <SettingRow label="Coastal Range">
                        <NumInput
                            value={wc.coastalRange ?? 48}
                            min={1} max={256} step={1}
                            onBlur={(v) => setWorldConfig({ coastalRange: Math.max(1, Math.min(256, Math.round(v))) })}
                        />
                    </SettingRow>
                    <SettingRow label="Coastal Lift">
                        <NumInput
                            value={wc.coastalStrength ?? 0.8}
                            min={0} max={1} step={0.05}
                            onBlur={(v) => setWorldConfig({ coastalStrength: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Coastal Falloff">
                        <NumInput
                            value={wc.coastalFalloff ?? 3.0}
                            min={0.5} max={10} step={0.5}
                            onBlur={(v) => setWorldConfig({ coastalFalloff: Math.max(0.5, Math.min(10, v)) })}
                        />
                    </SettingRow>

                </Column>

                {/* ── Land ── */}
                <SectionLabel label="Land" colors={colors} />

                {/* ── Landmass Generator ── */}
                <LandmassGenerator layer={layer} colors={colors} updateLayer={updateLayer} />

                {/* Landmass group */}
                <SectionLabel label="Group" colors={colors} />
                <SettingRow label="Group">
                    <Row style={{ gap: 5, alignItems: 'center' }}>
                        <Input
                            value={layer?.landmassGroup ?? ''}
                            placeholder='Group ID'
                            onBlur={(v) => updateLayer(layer.id, { landmassGroup: v })}
                            blurOnEnter={true}
                            style={{ width: 120, textAlign: 'right' }}
                        />
                        <Icon value='down' size='1.2em' onClick={selectLandmassGroup} />
                    </Row>
                </SettingRow>
            </>}

            {(isWorld || isNoise || isLandmass) && (
                <Column style={{ borderRadius: 5, padding: 5, background: colors?.bg2, margin: '0px 10px'}}>
                    <SectionLabel label="Environment" colors={colors} />
                    <SettingRow label="Overlay">
                        <select
                            value={environment.overlayMode ?? 'none'}
                            onChange={(e) => setEnvironmentConfig({ overlayMode: e.target.value })}
                            style={{
                                background: colors?.bg3 ?? '#333',
                                color: colors?.text ?? '#eee',
                                border: `1px solid ${colors?.border ?? '#555'}`,
                                borderRadius: 4,
                                padding: '2px 6px',
                                fontSize: '0.85em',
                                cursor: 'pointer',
                                flex: 1,
                            }}
                        >
                            {ENV_OVERLAY_MODES.map(m => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                            ))}
                        </select>
                    </SettingRow>
                    <SettingRow label="Opacity">
                        <NumInput
                            value={environment.overlayOpacity ?? 0.45}
                            min={0} max={1} step={0.05}
                            onBlur={(v) => setEnvironmentConfig({ overlayOpacity: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Land Only">
                        <input
                            type="checkbox"
                            checked={environment.overlayLandOnly ?? false}
                            onChange={(e) => setEnvironmentConfig({ overlayLandOnly: e.target.checked })}
                            style={{ cursor: 'pointer' }}
                        />
                    </SettingRow>
                    <SettingRow label="Moisture Bias">
                        <NumInput
                            value={environment.moistureBias ?? 0}
                            min={-1} max={1} step={0.05}
                            onBlur={(v) => setEnvironmentConfig({ moistureBias: Math.max(-1, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Temp Bias">
                        <NumInput
                            value={environment.temperatureBias ?? 0}
                            min={-1} max={1} step={0.05}
                            onBlur={(v) => setEnvironmentConfig({ temperatureBias: Math.max(-1, Math.min(1, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Runoff Gain">
                        <NumInput
                            value={environment.runoffGain ?? 1}
                            min={0} max={4} step={0.1}
                            onBlur={(v) => setEnvironmentConfig({ runoffGain: Math.max(0, Math.min(4, v)) })}
                        />
                    </SettingRow>
                    <SettingRow label="Height Coupling">
                        <NumInput
                            value={environment.erosionCoupling ?? 0.12}
                            min={0} max={1} step={0.02}
                            onBlur={(v) => setEnvironmentConfig({ erosionCoupling: Math.max(0, Math.min(1, v)) })}
                        />
                    </SettingRow>

                    {(worldAppearanceMode === 'biome' || environment.overlayMode === 'biome') && (
                        <>
                            <SettingRow label="Relief Blend">
                                <NumInput
                                    value={environment.biomeBlend ?? 0}
                                    min={0} max={1} step={0.05}
                                    onBlur={(v) => setEnvironmentConfig({ biomeBlend: Math.max(0, Math.min(1, v)) })}
                                />
                            </SettingRow>
                            {[
                                { key: 'tundra',    label: 'Tundra',    def: '#b8c4c2' },
                                { key: 'boreal',    label: 'Boreal',    def: '#6e8c6e' },
                                { key: 'temperate', label: 'Temperate', def: '#529158' },
                                { key: 'grassland', label: 'Grassland', def: '#adb261' },
                                { key: 'desert',    label: 'Desert',    def: '#d4bd7d' },
                                { key: 'tropical',  label: 'Tropical',  def: '#428f4d' },
                            ].map(({ key, label, def }) => (
                                <SettingRow key={key} label={label}>
                                    <ColorInput
                                        value={environment.biomeColors?.[key] ?? def}
                                        onSelect={(c) => setEnvironmentConfig({ biomeColors: { [key]: c } })}
                                        height={20} width={36}
                                        style={{ borderRadius: 3 }}
                                    />
                                </SettingRow>
                            ))}
                        </>
                    )}
                </Column>
            )}

            {/* -- Textures (both modes) -- */}
            <TextureCollectionSection layer={layer} colors={colors} updateLayer={updateLayer} />

        </Column>
    );
};