import { useCallback, useState } from "react";
import { MenuSection } from "./MenuComponents";
import { Column, Icon, Row } from "../common/dom";
import { ColorInput, Input } from "../common/input";
import { useMenuStore } from "../stores/useMenuStore";
import { useDocumentsStore } from "../stores/useDocumentsStore";
import { useStateStore } from "../stores/useStateStore";
import { useNotificationStore } from "../stores/useNotificationStore";
import { ID } from "../utils/helpers";
import { shallow } from "zustand/shallow";


const EMPTY_OBJECT = Object.freeze({});
const EMPTY_ARRAY = Object.freeze([]);

const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'none'];

const StyleLabel = ({ children, colors }) => (
    <div style={{ fontSize: '0.75em', color: colors?.text_dark, padding: '2px 0px', userSelect: 'none' }}>{children}</div>
);

const NumInput = ({ value, onBlur, placeholder, min = 0, max = 999, width = 44, bg }) => (
    <Input type="number" min={min} max={max} value={value ?? ''}
        placeholder={placeholder}
        onBlur={onBlur}
        blurOnEnter
        style={{ width, textAlign: 'center', padding: '2px 3px', fontSize: '0.85em', background: bg }} />
);

/** Resolve a stored color value against the theme colors map. */
function resolveColor(value, colors) {
    if (!value) return undefined;
    if (value.startsWith('#') || value.startsWith('rgb') || value.startsWith('hsl')) return value;
    return colors?.[value] ?? value;
}

/** Read the live style for a section from the store (avoids stale closures). */
function getLiveStyle(documentId, sectionId) {
    const doc = useDocumentsStore.getState().byId[documentId];
    const section = doc?.sections?.find(s => s.id === sectionId);
    return section?.style || EMPTY_OBJECT;
}


export const SectionStyleMenu = ({ menu, onClose, colors }) => {
    const documentId = menu?.documentId;
    const sectionId = menu?.section?.id;

    const [hoveredPresetId, setHoveredPresetId] = useState(null);

    const notify = useNotificationStore((s) => s.notify);

    // Subscribe to saved presets (shallow prevents new-array-reference re-renders)
    const presets = useStateStore((s) => s.state?.sectionStylePresets ?? EMPTY_ARRAY, shallow);

    // Subscribe to the live section style so the UI stays in sync after each update
    const sStyle = useDocumentsStore((state) => {
            const doc = state.byId[documentId];
            const section = doc?.sections?.find(s => s.id === sectionId);
            return section?.style || EMPTY_OBJECT;
        }
    );

    const updateStyle = useCallback((patch) => {
        // Read the LIVE style at call-time to avoid stale merges
        const current = getLiveStyle(documentId, sectionId);
        menu?.updateSection?.(sectionId, { style: { ...current, ...patch } });
    }, [menu?.updateSection, documentId, sectionId]);

    const clearStyles = useCallback(() => {
        menu?.updateSection?.(sectionId, { style: EMPTY_OBJECT });
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('section-style-menu');
    }, [menu?.updateSection, sectionId]);

    const savePreset = useCallback(() => {
        const current = getLiveStyle(documentId, sectionId);
        const existing = useStateStore.getState().state?.sectionStylePresets || [];
        const newPreset = { id: `ssp-${ID()}`, style: { ...current } };
        useStateStore.getState().update({ sectionStylePresets: [...existing, newPreset] });
        notify({ type: 'success', message: 'Style preset saved.' });
    }, [documentId, sectionId, notify]);

    const applyPreset = useCallback((preset) => {
        menu?.updateSection?.(sectionId, { style: { ...preset.style } });
    }, [menu?.updateSection, sectionId]);

    const deletePreset = useCallback((presetId) => {
        const existing = useStateStore.getState().state?.sectionStylePresets || [];
        useStateStore.getState().update({ sectionStylePresets: existing.filter(p => p.id !== presetId) });
    }, []);


    return <Column style={{ width: 250}}>
        {/* Presets — only shown when at least one exists */}
        {presets.length > 0 && <MenuSection bottomBorder={true} colors={colors} overflow='hidden'>
            <Column style={{ padding: '4px 8px', gap: 6, overflow: 'hidden' }}>
                <Row style={{ gap: 6, flexWrap: 'wrap' }}>
                    {presets.map((preset) => (
                        <div key={preset.id}
                            title='Click to apply'
                            onMouseEnter={() => setHoveredPresetId(preset.id)}
                            onMouseLeave={() => setHoveredPresetId(null)}
                            style={{ position: 'relative', cursor: 'pointer', flexShrink: 0 }}
                            onClick={() => applyPreset(preset)}>
                            <div style={{
                                position: 'relative', overflow: 'hidden',
                                width: 20, height: 20,
                                borderRadius: preset.style?.borderRadius ? `${Math.min(preset.style.borderRadius, 13)}px` : 4,
                                border: preset.style?.borderWidth
                                    ? `${Math.min(preset.style.borderWidth, 4)}px ${preset.style.borderStyle || 'solid'} ${resolveColor(preset.style.borderColor, colors) || colors?.border}`
                                    : `1px dashed ${colors?.border}`,
                                boxSizing: 'border-box',
                                outline: hoveredPresetId === preset.id ? `2px solid ${colors?.accent || colors?.blue}` : 'none',
                                outlineOffset: 1,
                            }}>
                                {/* Background as inner layer so opacity doesn't bleed onto border */}
                                <div style={{
                                    position: 'absolute', inset: 0,
                                    background: resolveColor(preset.style?.background, colors) || 'transparent',
                                    opacity: preset.style?.backgroundOpacity != null ? preset.style.backgroundOpacity / 100 : 1,
                                }} />
                            </div>
                            {hoveredPresetId === preset.id && (
                                <div
                                    onClick={(e) => { e.stopPropagation(); deletePreset(preset.id); }}
                                    title='Delete preset'
                                    style={{
                                        position: 'absolute', top: -3, right: -5,
                                        width: 14, height: 14, borderRadius: '50%',
                                        background: colors?.red, color: '#fff',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        fontSize: '0.6em', fontWeight: 'bold', cursor: 'pointer',
                                        lineHeight: 1, userSelect: 'none',
                                    }}>✕</div>
                            )}
                        </div>
                    ))}
                </Row>
            </Column>
        </MenuSection>}

        {/* Background */}
        <MenuSection colors={colors}>
            <Column style={{ padding: '0px 8px', gap: 4 }}>
                <StyleLabel colors={colors}>Background</StyleLabel>
                <Row style={{ gap: 6, alignItems: 'center' }}>
                    <ColorInput value={sStyle.background || ''}
                        onSelect={(c) => updateStyle({ background: c })}
                        height={22} width={22}
                        style={{ borderRadius: 4, border: `1px solid ${colors?.border}` }} />
                    <NumInput value={sStyle.backgroundOpacity} placeholder='100'
                        onBlur={(v) => updateStyle({ backgroundOpacity: v })}
                        min={0} max={100} width={44} bg={colors?.bg1} />
                    <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>%</span>
                </Row>
            </Column>
        </MenuSection>

        {/* Padding */}
        <MenuSection colors={colors}>
            <Column style={{ padding: '0px 8px', gap: 4 }}>
                <StyleLabel colors={colors}>Padding</StyleLabel>
                <Row style={{ gap: 4, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Column style={{ alignItems: 'center', gap: 1 }}>
                        <span style={{ fontSize: '0.65em', color: colors?.text_dark }}>T</span>
                        <NumInput value={sStyle.paddingTop} placeholder='0'
                            onBlur={(v) => updateStyle({ paddingTop: v })} bg={colors?.bg1} />
                    </Column>
                    <Column style={{ alignItems: 'center', gap: 1 }}>
                        <span style={{ fontSize: '0.65em', color: colors?.text_dark }}>R</span>
                        <NumInput value={sStyle.paddingRight} placeholder='0'
                            onBlur={(v) => updateStyle({ paddingRight: v })} bg={colors?.bg1} />
                    </Column>
                    <Column style={{ alignItems: 'center', gap: 1 }}>
                        <span style={{ fontSize: '0.65em', color: colors?.text_dark }}>B</span>
                        <NumInput value={sStyle.paddingBottom} placeholder='0'
                            onBlur={(v) => updateStyle({ paddingBottom: v })} bg={colors?.bg1} />
                    </Column>
                    <Column style={{ alignItems: 'center', gap: 1 }}>
                        <span style={{ fontSize: '0.65em', color: colors?.text_dark }}>L</span>
                        <NumInput value={sStyle.paddingLeft} placeholder='0'
                            onBlur={(v) => updateStyle({ paddingLeft: v })} bg={colors?.bg1} />
                    </Column>
                </Row>
            </Column>
        </MenuSection>

        {/* Border */}
        <MenuSection colors={colors}>
            <Column style={{ padding: '0px 8px', gap: 4 }}>
                <StyleLabel colors={colors}>Border</StyleLabel>
                <Row style={{ gap: 6, alignItems: 'center' }}>
                    <NumInput value={sStyle.borderWidth} placeholder='0'
                        onBlur={(v) => updateStyle({ borderWidth: v })} width={40} bg={colors?.bg1} />
                    <select
                        value={sStyle.borderStyle || 'solid'}
                        onChange={(e) => { e.stopPropagation(); updateStyle({ borderStyle: e.target.value }); }}
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                        style={{ fontSize: '0.8em', background: colors?.bg1, cursor: 'pointer', color: colors?.text, border: `1px solid ${colors?.border}`, borderRadius: 3, padding: '2px 4px', outline: 'none' }}>
                        {BORDER_STYLES.map((bs) => <option key={bs} value={bs}>{bs}</option>)}
                    </select>
                    <ColorInput value={sStyle.borderColor || ''}
                        onSelect={(c) => updateStyle({ borderColor: c })}
                        height={22} width={22}
                        style={{ borderRadius: 4, border: `1px solid ${colors?.border}` }} />
                </Row>
            </Column>
        </MenuSection>

        {/* Border Radius */}
        <MenuSection bottomBorder={true} colors={colors}>
            <Column style={{ padding: '0px 8px', gap: 4 }}>
                <StyleLabel colors={colors}>Border Radius</StyleLabel>
                <Row style={{ gap: 6, alignItems: 'center' }}>
                    <NumInput value={sStyle.borderRadius} placeholder='0'
                        onBlur={(v) => updateStyle({ borderRadius: v })} width={50} bg={colors?.bg1} />
                    <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>px</span>
                </Row>
            </Column>
        </MenuSection>

        {/* Save Preset + Clear Styles */}
        <Row style={{ gap: 2 }}>
            <Icon value='save' label='Save Preset' color={colors?.text_dark} style={{ padding: 5, flexGrow: 1 }} onClick={savePreset}
                bg={colors?.bg1} hvBg={colors?.bg2} />
            <Icon value='clear' label='Clear Styles' color={colors?.red} style={{ padding: 5, flexGrow: 1 }} onClick={clearStyles}
                bg={colors?.bg1} hvBg={colors?.bg2} />
        </Row>
    </Column>
};
