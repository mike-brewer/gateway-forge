import { useCallback } from "react";
import { MenuSection } from "./MenuComponents";
import { Column, Icon, Row } from "../common/dom";
import { ColorInput, Input } from "../common/input";
import { useEntitiesStore } from "../stores/useEntitiesStore";

const EMPTY_STYLE = Object.freeze({});
const BORDER_STYLES = ['solid', 'dashed', 'dotted', 'none'];

const StyleLabel = ({ children, colors }) => (
    <div style={{ fontSize: '0.75em', color: colors?.text_dark, padding: '2px 0px', userSelect: 'none' }}>
        {children}
    </div>
);

const NumInput = ({ value, onBlur, placeholder, min = 0, max = 999, width = 44, bg }) => (
    <Input
        type="number" min={min} max={max}
        value={value ?? ''}
        placeholder={placeholder}
        onBlur={onBlur}
        blurOnEnter
        style={{ width, textAlign: 'center', padding: '2px 3px', fontSize: '0.85em', background: bg }}
    />
);

function getLiveCardStyle(entityId, cardId) {
    const card = useEntitiesStore.getState().byId[entityId]?.data?.canvasCards?.find(c => c.id === cardId);
    return card?.cardStyle || EMPTY_STYLE;
}


export const CardStyleMenu = ({ menu, onClose, colors }) => {
    const { cardId, entityId, isShape, updateCard } = menu;

    const updateStyle = useCallback((patch) => {
        const current = getLiveCardStyle(entityId, cardId);
        updateCard(cardId, { cardStyle: { ...current, ...patch } });
    }, [entityId, cardId, updateCard]);

    const clearStyles = useCallback(() => {
        updateCard(cardId, { cardStyle: EMPTY_STYLE });
        const closeMenu = useEntitiesStore.getState; // just a stable ref; close below
        onClose();
    }, [cardId, updateCard, onClose]);

    // Live-read cardStyle from store
    const cStyle = useEntitiesStore((s) => {
        const card = s.byId[entityId]?.data?.canvasCards?.find(c => c.id === cardId);
        return card?.cardStyle || EMPTY_STYLE;
    });

    return (
        <Column style={{ width: 240 }}>

            {/* ── FILL (shapes only) ──────────────────────────────── */}
            {isShape && (
                <MenuSection bottomBorder={false} colors={colors}>
                    <Column style={{ padding: '2px 8px 4px', gap: 4 }}>
                        <StyleLabel colors={colors}>Fill Color</StyleLabel>
                        <Row style={{ gap: 6, alignItems: 'center' }}>
                            <ColorInput
                                value={cStyle.fillColor || ''}
                                onSelect={(c) => updateStyle({ fillColor: c })}
                                height={22} width={22}
                                style={{ borderRadius: 4, border: `1px solid ${colors?.border}` }}
                            />
                            <NumInput
                                value={cStyle.fillOpacity}
                                placeholder="25"
                                min={0} max={100} width={44} bg={colors?.bg1}
                                onBlur={(v) => updateStyle({ fillOpacity: v })}
                            />
                            <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>%</span>
                        </Row>
                    </Column>
                </MenuSection>
            )}

            {/* ── STROKE (shapes only) ───────────────────────────── */}
            {isShape && (
                <MenuSection bottomBorder={false} colors={colors}>
                    <Column style={{ padding: '2px 8px 4px', gap: 4 }}>
                        <StyleLabel colors={colors}>Stroke</StyleLabel>
                        <Row style={{ gap: 6, alignItems: 'center' }}>
                            <ColorInput
                                value={cStyle.strokeColor || ''}
                                onSelect={(c) => updateStyle({ strokeColor: c })}
                                height={22} width={22}
                                style={{ borderRadius: 4, border: `1px solid ${colors?.border}` }}
                            />
                            <NumInput
                                value={cStyle.strokeWidth}
                                placeholder="2"
                                min={0} max={40} width={44} bg={colors?.bg1}
                                onBlur={(v) => updateStyle({ strokeWidth: v })}
                            />
                            <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>px</span>
                        </Row>
                    </Column>
                </MenuSection>
            )}

            {/* ── BACKGROUND (non-shapes) ─────────────────────────── */}
            {!isShape && (
                <MenuSection bottomBorder={false} colors={colors}>
                    <Column style={{ padding: '2px 8px 4px', gap: 4 }}>
                        <StyleLabel colors={colors}>Background</StyleLabel>
                        <Row style={{ gap: 6, alignItems: 'center' }}>
                            <ColorInput
                                value={cStyle.background || ''}
                                onSelect={(c) => updateStyle({ background: c })}
                                height={22} width={22}
                                style={{ borderRadius: 4, border: `1px solid ${colors?.border}` }}
                            />
                            <NumInput
                                value={cStyle.backgroundOpacity}
                                placeholder="100"
                                min={0} max={100} width={44} bg={colors?.bg1}
                                onBlur={(v) => updateStyle({ backgroundOpacity: v })}
                            />
                            <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>%</span>
                        </Row>
                    </Column>
                </MenuSection>
            )}

            {/* ── BORDER ──────────────────────────────────────────── */}
            <MenuSection bottomBorder={false} colors={colors}>
                <Column style={{ padding: '2px 8px 4px', gap: 4 }}>
                    <StyleLabel colors={colors}>Border</StyleLabel>
                    <Row style={{ gap: 6, alignItems: 'center' }}>
                        <NumInput
                            value={cStyle.borderWidth}
                            placeholder="0"
                            min={0} max={40} width={40} bg={colors?.bg1}
                            onBlur={(v) => updateStyle({ borderWidth: v })}
                        />
                        <select
                            value={cStyle.borderStyle || 'solid'}
                            onChange={(e) => { e.stopPropagation(); updateStyle({ borderStyle: e.target.value }); }}
                            onMouseDown={(e) => e.stopPropagation()}
                            onClick={(e) => e.stopPropagation()}
                            style={{
                                fontSize: '0.8em', background: colors?.bg1, cursor: 'pointer',
                                color: colors?.text, border: `1px solid ${colors?.border}`,
                                borderRadius: 3, padding: '2px 4px', outline: 'none',
                            }}>
                            {BORDER_STYLES.map((bs) => <option key={bs} value={bs}>{bs}</option>)}
                        </select>
                        <ColorInput
                            value={cStyle.borderColor || ''}
                            onSelect={(c) => updateStyle({ borderColor: c })}
                            height={22} width={22}
                            style={{ borderRadius: 4, border: `1px solid ${colors?.border}` }}
                        />
                    </Row>
                </Column>
            </MenuSection>

            {/* ── BORDER RADIUS ───────────────────────────────────── */}
            <MenuSection bottomBorder={true} colors={colors}>
                <Column style={{ padding: '2px 8px 4px', gap: 4 }}>
                    <StyleLabel colors={colors}>Border Radius</StyleLabel>
                    <Row style={{ gap: 6, alignItems: 'center' }}>
                        <NumInput
                            value={cStyle.borderRadius}
                            placeholder="0"
                            min={0} max={200} width={50} bg={colors?.bg1}
                            onBlur={(v) => updateStyle({ borderRadius: v })}
                        />
                        <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>px</span>
                    </Row>
                </Column>
            </MenuSection>

            {/* ── CLEAR ───────────────────────────────────────────── */}
            <Row style={{ gap: 2 }}>
                <Icon
                    value="clear" label="Clear Styles" color={colors?.red}
                    style={{ padding: 5, flexGrow: 1 }}
                    bg={colors?.bg1} hvBg={colors?.bg2}
                    onClick={clearStyles}
                />
            </Row>
        </Column>
    );
};
