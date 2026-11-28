import { useState } from 'react';
import { Column, Icon, Row } from '../../common/dom';
import { ToggleInput } from '../../common/input';
import { useConfigStore } from '../../stores/useConfigStore';
import { PLUGIN_REGISTRY } from './registry';

function PluginCard({ plugin, colors, pluginConfig, onUpdate, onToggleEnabled }) {
    const isEnabled = !!pluginConfig?.enabled;
    const [isExpanded, setIsExpanded] = useState(true);
    const accent = colors?.[plugin.accentKey] ?? colors?.blue;

    const handleHeaderClick = () => {
        if (isEnabled) setIsExpanded((v) => !v);
    };

    return (
        <Column style={{ margin: '0 10px', borderRadius: 5, overflow: 'hidden', background: colors?.bg2, fontSize: '0.9em', flexShrink: 0 }}>
            {/* Header row */}
            <Row
                className='transition'
                style={{ padding: '7px 10px', alignItems: 'center', gap: 8, cursor: isEnabled ? 'pointer' : 'default' }}
                onClick={handleHeaderClick}
            >
                <Icon value={plugin.icon} size='1.1em' color={isEnabled ? accent : colors?.text_dark} />
                <div style={{ flexGrow: 1, color: isEnabled ? colors?.text : colors?.text_dark, fontWeight: 600 }}>
                    {plugin.label}
                </div>
                {isEnabled && (
                    <Icon value={isExpanded ? 'up' : 'down'} size='1em' color={colors?.text_dark} />
                )}
                <div onClick={(e) => e.stopPropagation()}>
                    <ToggleInput
                        value={isEnabled}
                        onToggle={onToggleEnabled}
                        colors={colors}
                        bg={colors?.bg1}
                    />
                </div>
            </Row>

            {/* Plugin detail panel */}
            {isEnabled && isExpanded && (
                <Column style={{  }}>
                    <plugin.Component
                        colors={colors}
                        pluginConfig={pluginConfig}
                        onUpdate={onUpdate}
                    />
                </Column>
            )}
        </Column>
    );
}

function PluginsSidebar({ colors }) {
    const { config, update: updateConfig } = useConfigStore();
    const pluginsConfig = config?.plugins ?? {};

    const toggleEnabled = (id) => {
        const isEnabled = !!pluginsConfig[id]?.enabled;
        updateConfig({ plugins: { ...pluginsConfig, [id]: { ...(pluginsConfig[id] ?? {}), enabled: !isEnabled } } });
    };

    return (
        <Column style={{ flexGrow: 1, gap: 5, overflow: 'hidden auto' }}>
            {PLUGIN_REGISTRY.map((plugin) => {
                const pluginCfg = pluginsConfig[plugin.id] ?? {};
                return (
                    <PluginCard
                        key={plugin.id}
                        plugin={plugin}
                        colors={colors}
                        pluginConfig={pluginCfg}
                        onToggleEnabled={() => toggleEnabled(plugin.id)}
                        onUpdate={(patch) =>
                            updateConfig({ plugins: { ...pluginsConfig, [plugin.id]: { ...pluginCfg, ...patch } } })
                        }
                    />
                );
            })}
        </Column>
    );
}

export default PluginsSidebar;
