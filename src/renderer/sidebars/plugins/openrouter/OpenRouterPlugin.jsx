import { useState, useEffect } from 'react';
import { Column, GSpacer, Icon, Row } from '../../../common/dom';
import { Input } from '../../../common/input';
import { ModelPicker } from './ModelPicker';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';

function decodeKey(encoded) {
    if (!encoded) return '';
    try { return atob(encoded); } catch { return ''; }
}

function encodeKey(raw) {
    if (!raw) return '';
    try { return btoa(raw); } catch { return ''; }
}

export const OpenRouterPlugin = ({ colors, pluginConfig, onUpdate }) => {
    const savedKey = decodeKey(pluginConfig?.apiKey ?? '');
    const [keyInput, setKeyInput] = useState(savedKey);
    const [keyDirty, setKeyDirty] = useState(false);
    const [status, setStatus] = useState(null); // null | 'checking' | 'ok' | 'error'
    const [statusMsg, setStatusMsg] = useState('');
    const [models, setModels] = useState(null);
    const [modelsError, setModelsError] = useState(null);
    const [modelsLoading, setModelsLoading] = useState(false);
    const [keyData, setKeyData] = useState(null);
    const [keyDataLoading, setKeyDataLoading] = useState(false);

    const activeModelId = pluginConfig?.activeModelId ?? null;

    // When the config-stored key changes (e.g. on load), sync the local input
    useEffect(() => {
        const decoded = decodeKey(pluginConfig?.apiKey ?? '');
        setKeyInput(decoded);
        setKeyDirty(false);
    }, [pluginConfig?.apiKey]);

    const saveKey = () => {
        const trimmed = keyInput.trim();
        onUpdate({ apiKey: encodeKey(trimmed) });
        setKeyDirty(false);
        setStatus(null);
        setModels(null);
        setKeyData(null);
    };

    const fetchKeyData = async (key) => {
        const useKey = key ?? decodeKey(pluginConfig?.apiKey ?? '');
        if (!useKey) return;
        setKeyDataLoading(true);
        try {
            const res = await fetch(`${OPENROUTER_BASE}/auth/key`, {
                headers: { Authorization: `Bearer ${useKey}` },
            });
            if (res.ok) {
                const json = await res.json();
                setKeyData(json.data ?? null);
            }
        } catch {
            // silently ignore — key data is non-critical
        } finally {
            setKeyDataLoading(false);
        }
    };

    const testConnection = async () => {
        const trimmed = keyInput.trim();
        if (!trimmed) {
            setStatus('error');
            setStatusMsg('Enter an API key first.');
            return;
        }
        setStatus('checking');
        setStatusMsg('');
        try {
            const res = await fetch(`${OPENROUTER_BASE}/auth/key`, {
                headers: { Authorization: `Bearer ${trimmed}` },
            });
            if (res.ok) {
                setStatus('ok');
                setStatusMsg('Key is valid.');
                // Auto-save if valid
                onUpdate({ apiKey: encodeKey(trimmed) });
                setKeyDirty(false);
                fetchModels(trimmed);
                fetchKeyData(trimmed);
            } else {
                const body = await res.json().catch(() => ({}));
                setStatus('error');
                setStatusMsg(body?.error?.message || `Error ${res.status}`);
            }
        } catch (e) {
            setStatus('error');
            setStatusMsg(e?.message || 'Network error');
        }
    };

    const fetchModels = async (key) => {
        const useKey = key ?? decodeKey(pluginConfig?.apiKey ?? '');
        if (!useKey) return;
        setModelsLoading(true);
        setModelsError(null);
        try {
            const res = await fetch(`${OPENROUTER_BASE}/models`, {
                headers: { Authorization: `Bearer ${useKey}` },
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = await res.json();
            setModels(json.data ?? []);
        } catch (e) {
            setModelsError(e?.message || 'Failed to load models');
        } finally {
            setModelsLoading(false);
        }
    };

    // Load models on mount if key already exists
    useEffect(() => {
        const key = decodeKey(pluginConfig?.apiKey ?? '');
        if (key) {
            fetchModels(key);
            fetchKeyData(key);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const statusColor = status === 'ok' ? colors?.green : status === 'error' ? colors?.red : colors?.text_dark;

    const fmtUSD = (val) => val == null ? '—' : `$${Number(val).toFixed(4)}`;
    const hasKey = !!decodeKey(pluginConfig?.apiKey ?? '');

    return (
        <Column style={{ fontSize: '0.9em' }}>

            {/* API Key section */}
            <Column style={{ gap: 2 }}>
                <Row style={{ padding: '6px 10px', alignItems: 'center', background: colors?.bg2, gap: 8 }}>
                    <div style={{ color: colors?.text_dark, fontSize: '0.85em', flexShrink: 0 }}>API Key</div>
                    <Input
                        type='password'
                        value={keyInput}
                        onChange={(val) => { setKeyInput(val); setKeyDirty(true); setStatus(null); }}
                        placeholder='sk-or-...'
                        style={{ flexGrow: 1, minWidth: 0, padding: '2px 6px', fontSize: '0.9em' }}
                        onKeyDown={(e) => e.key === 'Enter' && testConnection()}
                    />
                    {keyDirty && (
                        <Icon value='save' size='1em' color={colors?.blue} hvColor={colors?.blue} fillOnHover
                            title='Save key' onClick={saveKey} style={{ padding: 2 }} hvBg={colors?.bg3} />
                    )}
                    <Icon value='check' size='1em' color={colors?.text_dark} hvColor={colors?.green} fillOnHover
                        title='Test connection' onClick={testConnection} style={{ padding: 2 }} hvBg={colors?.bg3} />
                    <Icon value='info' size='1em' color={colors?.text_dark} hvColor={colors?.blue} fillOnHover
                        title='Get a free API key at openrouter.ai/keys'
                        onClick={() => window.api?.window?.openExternal?.('https://openrouter.ai/keys')}
                        style={{ padding: 2 }} hvBg={colors?.bg3} />
                </Row>

                {/* Status row */}
                {(status || statusMsg) && (
                    <Row style={{ padding: '4px 10px', gap: 5, alignItems: 'center', background: colors?.bg2 }}>
                        <Icon
                            value={status === 'checking' ? 'loader_60' : status === 'ok' ? 'success' : 'error'}
                            size='0.9em' color={statusColor}
                        />
                        <div style={{ fontSize: '0.85em', color: statusColor }}>
                            {status === 'checking' ? 'Checking...' : statusMsg}
                        </div>
                    </Row>
                )}
            </Column>

            {/* Credit Balance section */}
            {hasKey && (
                <>
                    <div style={{ margin: '5px 10px', borderTop: `1px solid ${colors?.bg3}`, width: 'calc(100% - 20px)' }} />
                    <Column style={{ gap: 2 }}>
                        <Row style={{ padding: '4px 10px', alignItems: 'center' }}>
                            <div style={{ color: colors?.text_dark, fontSize: '0.85em' }}>API Credit Balance</div>
                            <GSpacer />
                            <Icon value='refresh' size='0.9em' color={colors?.text_dark} hvColor={colors?.text} fillOnHover
                                title='Refresh balance' onClick={() => fetchKeyData()}
                                style={{ padding: 3 }} hvBg={colors?.bg3} />
                        </Row>

                        {keyDataLoading && (
                            <Row style={{ gap: 6, alignItems: 'center', padding: '2px 10px 6px' }}>
                                <Icon value='loader_60' size='0.9em' color={colors?.text_dark} />
                                <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>Loading...</div>
                            </Row>
                        )}

                        {keyData && !keyDataLoading && (() => {
                            const usage = keyData.usage ?? 0;
                            const limit = keyData.limit ?? null;
                            const remaining = limit != null ? limit - usage : null;
                            const pct = limit ? Math.min(100, (usage / limit) * 100) : null;
                            const barColor = pct == null ? colors?.blue : pct > 90 ? colors?.red : pct > 70 ? '#f5a623' : colors?.green;
                            return (
                                <Column style={{ gap: 4, padding: '2px 10px 8px' }}>
                                    {/* Progress bar */}
                                    {pct != null && (
                                        <div style={{ height: 4, borderRadius: 2, background: colors?.bg3, overflow: 'hidden' }}>
                                            <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: 2, transition: 'width 0.3s' }} />
                                        </div>
                                    )}

                                    {/* Stats grid */}
                                    <Column style={{ gap: 3 }}>
                                        <Row style={{ justifyContent: 'space-between' }}>
                                            <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>Spent</div>
                                            <div style={{ fontSize: '0.82em', color: colors?.text, fontVariantNumeric: 'tabular-nums' }}>{fmtUSD(usage)}</div>
                                        </Row>
                                        <Row style={{ justifyContent: 'space-between' }}>
                                            <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>Limit</div>
                                            <div style={{ fontSize: '0.82em', color: colors?.text, fontVariantNumeric: 'tabular-nums' }}>{limit != null ? fmtUSD(limit) : 'Unlimited'}</div>
                                        </Row>
                                        <Row style={{ justifyContent: 'space-between' }}>
                                            <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>Remaining</div>
                                            <div style={{ fontSize: '0.82em', color: remaining != null ? barColor : colors?.text, fontVariantNumeric: 'tabular-nums' }}>{remaining != null ? fmtUSD(remaining) : '—'}</div>
                                        </Row>
                                        {keyData.is_free_tier && (
                                            <Row style={{ justifyContent: 'space-between' }}>
                                                <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>Tier</div>
                                                <div style={{ fontSize: '0.82em', color: colors?.text_dark }}>Free</div>
                                            </Row>
                                        )}
                                    </Column>
                                </Column>
                            );
                        })()}
                    </Column>
                </>
            )}

            {/* Active Model section */}
            <div style={{ margin: '5px 10px', borderTop: `1px solid ${colors?.bg3}`, width: 'calc(100% - 20px)' }} />
            <Column style={{ gap: 2, paddingBottom: 8 }}>
                <Row style={{ padding: '4px 10px', alignItems: 'center' }}>
                    <div style={{ color: colors?.text_dark, fontSize: '0.85em' }}>Active Model</div>
                    <GSpacer />
                    {models && (
                        <Icon value='refresh' size='0.9em' color={colors?.text_dark} hvColor={colors?.text} fillOnHover
                            title='Refresh model list' onClick={() => fetchModels()} style={{ padding: 3 }} hvBg={colors?.bg3} />
                    )}
                </Row>

                {!decodeKey(pluginConfig?.apiKey ?? '') && !keyInput && (
                    <Row style={{ padding: '2px 10px' }}>
                        <div style={{ fontSize: '0.82em', color: colors?.text_dark, fontStyle: 'italic' }}>
                            Enter and test an API key to load available models.
                        </div>
                    </Row>
                )}

                {modelsLoading && (
                    <Row style={{ gap: 6, alignItems: 'center', padding: '4px 10px' }}>
                        <Icon value='loader_60' size='0.9em' color={colors?.text_dark} />
                        <div style={{ fontSize: '0.85em', color: colors?.text_dark }}>Loading models...</div>
                    </Row>
                )}

                {modelsError && (
                    <Row style={{ gap: 5, alignItems: 'center', padding: '4px 10px' }}>
                        <Icon value='error' size='0.9em' color={colors?.red} />
                        <div style={{ fontSize: '0.85em', color: colors?.red }}>{modelsError}</div>
                    </Row>
                )}

                <ModelPicker
                    colors={colors}
                    models={models ?? []}
                    activeModelId={activeModelId}
                    modelsLoading={modelsLoading}
                    onSelect={(id) => onUpdate({ activeModelId: id })}
                />
            </Column>
        </Column>
    );
};
