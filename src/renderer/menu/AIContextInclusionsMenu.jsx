import { useState } from 'react';
import { Column, Row, Icon } from '../common/dom';

/**
 * Flat global inclusions menu.
 * menu.allKeys   — string[] of all unique .data keys across all context items
 * menu.inclusions — string[] of currently-enabled keys
 * menu.onUpdate(keys: string[]) — called on every toggle
 */
export const AIContextInclusionsMenu = ({ menu, onClose, colors }) => {
    const allKeys = menu.allKeys ?? [];
    const [enabled, setEnabled] = useState(() => new Set(menu.inclusions ?? []));

    const toggle = (key) => {
        setEnabled((prev) => {
            const next = new Set(prev);
            next.has(key) ? next.delete(key) : next.add(key);
            menu.onUpdate?.(Array.from(next));
            return next;
        });
    };

    return (
        <Column style={{ minWidth: 220, maxWidth: 320, gap: 0 }}>
            <Row style={{ padding: '8px 12px 6px', borderBottom: '1px solid ' + colors?.bg3, gap: 6, alignItems: 'center', flexShrink: 0 }}>
                <Icon value='data' iconSize='0.9em' color={colors?.teal} />
                <span style={{ fontSize: '0.82em', fontWeight: 700, color: colors?.text, flexGrow: 1 }}>Context Data Fields</span>
            </Row>
            <span style={{ padding: '6px 12px 4px', fontSize: '0.75em', color: colors?.text_dark, userSelect: 'none' }}>
                Toggled fields are included for any context item that has them:
            </span>
            {allKeys.length === 0 ? (
                <span style={{ padding: '12px 14px', fontSize: '0.82em', color: colors?.text_dark, fontStyle: 'italic', userSelect: 'none' }}>
                    No .data fields on current context items
                </span>
            ) : (
                <Column style={{ gap: 1, padding: '4px 0 6px', maxHeight: '50vh', overflowY: 'auto' }}>
                    {allKeys.map((key) => {
                        const on = enabled.has(key);
                        return (
                            <Row
                                key={key}
                                style={{ padding: '5px 12px', gap: 8, alignItems: 'center', cursor: 'pointer', userSelect: 'none', borderRadius: 6, margin: '0 4px', background: on ? (colors?.teal || '') + '18' : 'transparent' }}
                                onClick={() => toggle(key)}
                            >
                                <Icon value={on ? 'checkbox_on' : 'checkbox_off'} iconSize='0.9em' color={on ? colors?.teal : colors?.text_dark} />
                                <span style={{ fontSize: '0.82em', color: on ? colors?.text : colors?.text2, flexGrow: 1 }}>{key}</span>
                            </Row>
                        );
                    })}
                </Column>
            )}
            <Row style={{ borderTop: '1px solid ' + colors?.bg3, padding: '6px 10px', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
                <Row style={{ padding: '4px 12px', borderRadius: 6, background: colors?.teal, color: '#fff', fontSize: '0.82em', fontWeight: 600, cursor: 'pointer', userSelect: 'none' }} onClick={onClose}>Done</Row>
            </Row>
        </Column>
    );
};
