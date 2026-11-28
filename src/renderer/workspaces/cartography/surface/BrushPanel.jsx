import { useCallback, useMemo } from "react";
import { Column, GSpacer, HSpacer, Icon, Row } from "../../../common/dom";
import { Input } from "../../../common/input";
import { useImage } from "../../../utils/hooks/useImage";


const SettingRow = ({ label, children }) => (
    <Row style={{ padding: '3px 10px', alignItems: 'center', gap: 6, fontSize: '0.85em' }}>
        <div style={{ flexShrink: 0 }}>{label}</div>
        <GSpacer />
        {children}
    </Row>
);

const BRUSH_TYPES = [
    { value: 'round-soft', label: 'Soft', icon: 'blur_on' },
    { value: 'round-hard', label: 'Hard', icon: 'lens' },
    { value: 'square', label: 'Square', icon: 'square' },
];

/** Small texture thumbnail for the brush texture picker grid */
const TextureThumbnail = ({ imagePath, isActive, colors, onSelect }) => {
    const imgData = useImage(imagePath);
    return (
        <div
            onClick={onSelect}
            style={{
                width: 36, height: 36, borderRadius: 3, overflow: 'hidden',
                border: isActive ? `2px solid ${colors?.accent || '#5599ff'}` : `1px solid ${colors?.bg3}`,
                cursor: 'pointer',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                background: isActive ? colors?.bg3 : colors?.bg2,
            }}
            title={imagePath}
        >
            {imgData?.src
                ? <img src={imgData.src} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'cover' }} />
                : <Icon value='image' style={{ opacity: 0.3, fontSize: '0.7em' }} />
            }
        </div>
    );
};

/**
 * BrushPanel — shown in the top-left SelectedInfo area when brush mode is
 * active on a procedural layer.  Controls brush shape, size, opacity,
 * eraser toggle, and texture selection.
 *
 * brushSettings = { brushType, brushSize, brushTexture, brushOpacity, eraser }
 * setBrushSettings(patch) merges the patch into the current settings.
 */
export const BrushPanel = ({ colors, brushSettings, setBrushSettings, textureCollection }) => {
    const { brushType = 'round-soft', brushSize = 40, brushTexture = null, brushOpacity = 1, brushTileScale = 1, eraser = false } = brushSettings || {};
    const textures = textureCollection || [];

    const patch = useCallback((p) => setBrushSettings(p), [setBrushSettings]);

    return (
        <Column style={{ position: 'absolute', top: 45, left: 5, borderRadius: 5, zIndex: 5, background: colors?.bg2, overflow: 'hidden', gap: 2, minWidth: 180 }}>
            {/* Header */}
            <Row style={{ alignItems: 'center', background: colors?.bg3, padding: 5 }}>
                <Icon value='brush' size='1.2em' fillOnHover selected />
                <b style={{ marginRight: 10, marginLeft: 5, fontSize: '1.1em', color: colors?.text }}>Brush</b>
                <GSpacer />
            </Row>

            {/* Brush type */}
            <Row style={{ margin: '4px 8px', borderRadius: 4, border: `1px solid ${colors?.bg3}` }}>
                {BRUSH_TYPES.map((bt) => (
                    <Icon
                        key={bt.value}
                        label={bt.label}
                        onClick={() => patch({ brushType: bt.value, eraser: false })}
                        style={{
                            flex: 1, padding: '3px', justifyContent: 'center', cursor: 'pointer',
                            fontSize: '0.8em', width: 50
                        }}
                        hvBg={colors?.bg3}
                        hvColor={colors?.text}
                        selected={!eraser && brushType === bt.value}
                        labelMarginLeft={0}
                    />
                ))}
                <Icon
                        key="eraser"
                        label="Eraser"
                        onClick={() => patch({ eraser: !eraser })}
                        style={{
                            flex: 1, padding: '3px', justifyContent: 'center', cursor: 'pointer',
                            fontSize: '0.8em',
                        }}
                        hvBg={colors?.bg3}
                        hvColor={colors?.text}
                        selected={eraser}
                        labelMarginLeft={0}
                    />
            </Row>

            {/* Size */}
            <SettingRow label="Size">
                <Input
                    type="number"
                    value={brushSize}
                    onBlur={(v) => patch({ brushSize: Math.max(1, Number(v) || 40) })}
                    blurOnEnter
                    style={{ width: 60, textAlign: 'right' }}
                    min={1}
                />
            </SettingRow>

            {/* Opacity */}
            <SettingRow label="Opacity">
                <Input
                    type="number"
                    value={brushOpacity}
                    onBlur={(v) => patch({ brushOpacity: v !== '' && v != null ? Math.min(1, Math.max(0, Number(v))) : 1 })}
                    blurOnEnter
                    style={{ width: 60, textAlign: 'right' }}
                    min={0} max={1} step={0.05}
                />
            </SettingRow>

            {/* Tile Scale — only when a texture is selected */}
            {!eraser && brushTexture && (
                <SettingRow label="Scale">
                    <Input
                        type="number"
                        value={brushTileScale}
                        onBlur={(v) => patch({ brushTileScale: Math.max(0.1, Number(v) || 1) })}
                        blurOnEnter
                        style={{ width: 60, textAlign: 'right' }}
                        min={0.1} step={0.1}
                    />
                </SettingRow>
            )}

            {/* Texture picker grid */}
            {!eraser && textures.length > 0 && (
                <>
                    <div style={{ padding: '4px 10px 2px', fontSize: '0.75em', letterSpacing: '0.08em', textTransform: 'uppercase', color: colors?.bg4 || '#888' }}>
                        Texture
                    </div>
                    <Row style={{ flexWrap: 'wrap', gap: 3, padding: '2px 10px 4px' }}>
                        {textures.map((path) => (
                            <TextureThumbnail
                                key={path}
                                imagePath={path}
                                isActive={brushTexture === path}
                                colors={colors}
                                onSelect={() => patch({ brushTexture: path })}
                            />
                        ))}
                    </Row>
                </>
            )}

            {!eraser && textures.length === 0 && (
                <div style={{ padding: '4px 10px 6px', fontSize: '0.78em', color: colors?.bg4 || '#888', textAlign: 'center' }}>
                    Add textures in layer settings
                </div>
            )}

            <HSpacer size={3} />
        </Column>
    );
};
