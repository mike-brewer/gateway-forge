import { useCallback } from "react";
import { Column, Icon, Row } from "../../common/dom";
import { ColorInput } from "../../common/input";
import { EDGE_MODES, DASH_PRESETS } from "./canvasHelpers";


const MODE_OPTIONS = [
    { label: 'Dynamic',  value: EDGE_MODES.DYNAMIC,  icon: 'conversion_path' },
    { label: 'Straight', value: EDGE_MODES.STRAIGHT, icon: 'trending_flat'   },
    { label: 'Anchor',   value: EDGE_MODES.ANCHOR,   icon: 'hub'             },
];

const SNAP_SIZES = [10, 20, 40, 80];


export const CanvasControlsPanel = ({ colors, canvasSettings, onUpdateSettings }) => {

    const update = useCallback((patch) => {
        onUpdateSettings({ ...canvasSettings, ...patch });
    }, [canvasSettings, onUpdateSettings]);

    const currentMode   = canvasSettings?.defaultEdgeMode    || EDGE_MODES.DYNAMIC;
    const currentDash   = canvasSettings?.defaultEdgeDasharray ?? 'none';
    const currentColor  = canvasSettings?.defaultEdgeColor   ?? null;
    const arrowEnd      = canvasSettings?.defaultArrowEnd    ?? true;
    const arrowStart    = canvasSettings?.defaultArrowStart  ?? false;
    const snapEnabled   = canvasSettings?.snapEnabled        ?? false;
    const snapSize      = canvasSettings?.snapSize           ?? 20;

    const labelStyle    = { color: colors?.text, fontSize: '0.9em' };
    const optionStyle   = (active) => ({
        padding: '3px 8px', borderRadius: 3, cursor: 'pointer', gap: 4, alignItems: 'center',
        background: active ? colors?.bg3 : 'transparent',
        color: active ? colors?.text_dark : colors?.text,
    });

    return <Column style={{
        position: 'absolute', top: 45, left: 5, zIndex: 51,
        background: colors?.bg2, borderRadius: 5,
        padding: 8, gap: 10, minWidth: 200,
        pointerEvents: 'all', fontSize: '0.8em',
        border: `1px solid ${colors?.bg3 || '#333'}`,
        maxHeight: 'calc(100vh - 120px)', overflowY: 'auto',
    }} onPointerDown={(e) => e.stopPropagation()}>

        {/* ── Connection Defaults ─────────────────────── */}
        <Column style={{ gap: 2, marginBottom: 2 }}>
            <Row style={{ fontWeight: 600, color: colors?.text_dark }}>Connection Defaults</Row>
            <Row style={{ fontSize: '0.85em', opacity: 0.5 }}>Applied to new connections (override per-connection via right-click)</Row>
        </Column>

        {/* edge mode */}
        <Column style={{ gap: 3 }}>
            <Row style={labelStyle}>Mode</Row>
            <Row style={{ gap: 3 }}>
                {MODE_OPTIONS.map(opt => (
                    <Row key={opt.value} style={optionStyle(currentMode === opt.value)}
                        onClick={() => update({ defaultEdgeMode: opt.value })}
                        title={opt.label}
                    >
                        <Icon value={opt.icon} size='0.95em'
                            color={currentMode === opt.value ? colors?.text_dark : colors?.text} />
                        {opt.label}
                    </Row>
                ))}
            </Row>
        </Column>

        {/* arrowheads */}
        <Column style={{ gap: 3 }}>
            <Row style={labelStyle}>Arrowheads</Row>
            <Row style={{ gap: 4 }}>
                <Row style={optionStyle(arrowStart)} onClick={() => update({ defaultArrowStart: !arrowStart })}>
                    <Icon value='arrow_back' size='0.95em' color={arrowStart ? colors?.text_dark : colors?.text} />
                    Start
                </Row>
                <Row style={optionStyle(arrowEnd)} onClick={() => update({ defaultArrowEnd: !arrowEnd })}>
                    End
                    <Icon value='arrow_forward' size='0.95em' color={arrowEnd ? colors?.text_dark : colors?.text} />
                </Row>
            </Row>
        </Column>

        {/* dash pattern */}
        <Column style={{ gap: 3 }}>
            <Row style={labelStyle}>Dash Pattern</Row>
            <Column style={{ gap: 2 }}>
                {DASH_PRESETS.map(preset => (
                    <Row key={preset.label} style={optionStyle(currentDash === preset.value)}
                        onClick={() => update({ defaultEdgeDasharray: preset.value })}>
                        <svg width={32} height={8} style={{ flexShrink: 0 }}>
                            <line x1={0} y1={4} x2={32} y2={4}
                                stroke={currentDash === preset.value ? colors?.text_dark : colors?.text}
                                strokeWidth={1.5}
                                strokeDasharray={preset.value === 'none' ? undefined : (preset.value || undefined)}
                            />
                        </svg>
                        {preset.label}
                    </Row>
                ))}
            </Column>
        </Column>

        {/* default edge color */}
        <Column style={{ gap: 3 }}>
            <Row style={labelStyle}>Color</Row>
            <Row style={{ gap: 6, alignItems: 'center' }}>
                <ColorInput
                    value={currentColor ? (currentColor.startsWith('#') ? currentColor : colors?.[currentColor]) : (colors?.text_dark || '#999')}
                    onSelect={(val) => update({ defaultEdgeColor: val })}
                    height={22} width={22}
                    style={{ borderRadius: 3 }}
                />
                {currentColor && <Row
                    style={{ cursor: 'pointer', color: colors?.text, fontSize: '0.85em', padding: '2px 5px', borderRadius: 3 }}
                    onClick={() => update({ defaultEdgeColor: null })}
                >
                    Reset
                </Row>}
            </Row>
        </Column>

        {/* ── Snap to Grid ────────────────────────────── */}
        <Column style={{ borderTop: `1px solid ${colors?.bg3}`, paddingTop: 8, gap: 6 }}>
            <Row style={{ fontWeight: 600, color: colors?.text_dark, marginBottom: 2 }}>
                Snap to Grid
            </Row>

            {/* on/off */}
            <Row style={{ gap: 6, alignItems: 'center' }}>
                <Row style={{
                    width: 32, height: 18, borderRadius: 9, cursor: 'pointer',
                    background: snapEnabled ? (colors?.blue || '#54a0ff') : colors?.bg3,
                    position: 'relative', transition: 'background 0.15s',
                }} onClick={() => update({ snapEnabled: !snapEnabled })}>
                    <div style={{
                        position: 'absolute', top: 2, left: snapEnabled ? 14 : 2,
                        width: 14, height: 14, borderRadius: 7,
                        background: colors?.text_dark || '#fff',
                        transition: 'left 0.15s',
                    }} />
                </Row>
                <span style={{ color: colors?.text }}>{snapEnabled ? 'On' : 'Off'}</span>
            </Row>

            {/* grid size */}
            {snapEnabled && <Column style={{ gap: 3 }}>
                <Row style={labelStyle}>Grid Size</Row>
                <Row style={{ gap: 3, flexWrap: 'wrap' }}>
                    {SNAP_SIZES.map(sz => (
                        <Row key={sz} style={optionStyle(snapSize === sz)}
                            onClick={() => update({ snapSize: sz })}>
                            {sz}px
                        </Row>
                    ))}
                </Row>
            </Column>}
        </Column>

    </Column>;
};
