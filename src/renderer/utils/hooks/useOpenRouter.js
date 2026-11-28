/**
 * useOpenRouter
 *
 * Shared hook for interacting with the OpenRouter API.
 * Used by the AI Workspace, theme generator, and any future AI-powered features.
 *
 * Usage:
 *   const { isAvailable, activeModel, chat } = useOpenRouter();
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfigStore } from '../../stores/useConfigStore';

const OPENROUTER_BASE = 'https://openrouter.ai/api/v1';
const APP_NAME = 'GatewayForge';

function decodeKey(encoded) {
    if (!encoded) return '';
    try { return atob(encoded); } catch { return ''; }
}

export function useOpenRouter() {
    const config = useConfigStore((s) => s.config);
    const orConfig = config?.plugins?.openrouter ?? {};
    const apiKey = decodeKey(orConfig.apiKey ?? '');
    const activeModelId = orConfig.activeModelId ?? null;
    const isEnabled = !!orConfig.enabled;

    // --- key validation state ---
    // 'idle' = not yet checked, 'checking' = in-flight, 'ok' = valid, 'error' = invalid/unreachable
    const [keyStatus, setKeyStatus] = useState('idle');
    const [keyError, setKeyError] = useState(null);
    const lastCheckedRef = useRef('');

    useEffect(() => {
        // If not enabled or no key, reset without hitting the network
        if (!isEnabled || !apiKey) {
            setKeyStatus('idle');
            setKeyError(null);
            lastCheckedRef.current = '';
            return;
        }

        // Don't re-validate if the key hasn't changed
        const cacheKey = `${isEnabled}::${apiKey}`;
        if (lastCheckedRef.current === cacheKey) return;
        lastCheckedRef.current = cacheKey;

        let cancelled = false;
        setKeyStatus('checking');
        setKeyError(null);

        fetch(`${OPENROUTER_BASE}/auth/key`, {
            headers: { Authorization: `Bearer ${apiKey}` },
        })
            .then(async (res) => {
                if (cancelled) return;
                if (res.ok) {
                    setKeyStatus('ok');
                    setKeyError(null);
                } else {
                    const body = await res.json().catch(() => ({}));
                    setKeyStatus('error');
                    setKeyError(body?.error?.message || `Invalid API key (${res.status})`);
                }
            })
            .catch((err) => {
                if (cancelled) return;
                setKeyStatus('error');
                setKeyError(err?.message || 'Could not connect to OpenRouter');
            });

        return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isEnabled, apiKey]);

    const isAvailable = isEnabled && !!apiKey && keyStatus === 'ok' && !!activeModelId;

    /**
     * Send a chat completion request.
     * @param {Array<{role: string, content: string}>} messages
     * @param {object} options  - model, stream, etc. (override defaults)
     * @returns {Promise<string>} - assistant message content
     */
    const chat = useCallback(async (messages, options = {}) => {
        if (!isAvailable) throw new Error('OpenRouter is not configured. Enable the plugin and set an API key + model.');

        const res = await fetch(`${OPENROUTER_BASE}/chat/completions`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json',
                'HTTP-Referer': 'https://gatewayforge.app',
                'X-Title': APP_NAME,
            },
            body: JSON.stringify({
                model: options.model ?? activeModelId,
                messages,
                ...options,
            }),
        });

        if (!res.ok) {
            const body = await res.json().catch(() => ({}));
            throw new Error(body?.error?.message || `OpenRouter error ${res.status}`);
        }

        const json = await res.json();
        return json.choices?.[0]?.message?.content ?? '';
    }, [isAvailable, apiKey, activeModelId]);

    return {
        isAvailable,
        isEnabled,
        apiKey,
        activeModelId,
        keyStatus,
        keyError,
        chat,
    };
}
