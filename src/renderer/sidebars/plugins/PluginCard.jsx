import { useState } from 'react';
import { Column, Icon, Row } from '../../common/dom';

export const PluginCard = ({ plugin, colors, isEnabled, isExpanded, onToggleEnabled, onToggleExpand, children }) => {
    const [hover, setHover] = useState(false);

    const accent = colors?.[plugin.accentColor] ?? colors?.blue;

    const headerStyle = {
        padding: '10px 14px',
        alignItems: 'center',
        gap: 10,
        background: hover ? colors?.bg2 : colors?.bg1,
        borderTop: `1px solid ${colors?.bg2}`,
        cursor: 'pointer',
        transition: 'background 0.15s',
    };

    return (
        <Column>
            <Row
                style={headerStyle}
                onMouseEnter={() => setHover(true)}
                onMouseLeave={() => setHover(false)}
                onClick={isEnabled ? onToggleExpand : undefined}
            >
                <Icon
                    value={plugin.icon}
                    size='1.2em'
                    color={isEnabled ? accent : colors?.text_dark}
                    selected={isEnabled}
                    fillOnHover={false}
                />
                <Column style={{ flexGrow: 1, gap: 2 }}>
                    <div style={{ fontSize: '0.95em', fontWeight: 600, color: isEnabled ? colors?.text : colors?.text_dark }}>
                        {plugin.label}
                    </div>
                    {!isExpanded && (
                        <div style={{ fontSize: '0.75em', color: colors?.text_dark, lineHeight: 1.4 }}>
                            {plugin.description}
                        </div>
                    )}
                </Column>
                <Row style={{ alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    {isEnabled && (
                        <Icon
                            value={isExpanded ? 'up' : 'down'}
                            size='1em'
                            color={colors?.text_dark}
                            hvColor={colors?.text}
                            fillOnHover
                            onClick={(e) => { e.stopPropagation(); onToggleExpand(); }}
                        />
                    )}
                    <Icon
                        value={isEnabled ? 'toggle_on' : 'toggle_off'}
                        size='1.3em'
                        color={isEnabled ? accent : colors?.text_dark}
                        hvColor={isEnabled ? accent : colors?.text}
                        fillOnHover
                        title={isEnabled ? 'Disable plugin' : 'Enable plugin'}
                        onClick={(e) => { e.stopPropagation(); onToggleEnabled(); }}
                    />
                </Row>
            </Row>

            {isExpanded && children && (
                <Column style={{ borderTop: `1px solid ${colors?.bg2}`, background: colors?.bg }}>
                    {children}
                </Column>
            )}
        </Column>
    );
};
