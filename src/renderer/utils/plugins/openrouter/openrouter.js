/**
 * OpenRouter API utility
 * https://openrouter.ai/docs
 *
 * All functions accept an `apiKey` string (raw, not base64).
 * Use decodeKey() from the sidebar if pulling from config.
 */

const BASE = 'https://openrouter.ai/api/v1';

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function authHeaders(apiKey, extra = {}) {
    return {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': window?.location?.origin ?? 'https://gatewayforge.app',
        'X-Title': 'GatewayForge',
        ...extra,
    };
}

async function parseResponse(res) {
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    if (!res.ok) {
        const msg = json?.error?.message ?? json?.message ?? `HTTP ${res.status}`;
        const err = new Error(msg);
        err.status = res.status;
        err.body   = json;
        throw err;
    }
    return json;
}

// ---------------------------------------------------------------------------
// Config key helpers (matches OpenRouterPlugin encoding)
// ---------------------------------------------------------------------------

export function encodeKey(raw) {
    if (!raw) return '';
    try { return btoa(raw); } catch { return ''; }
}

export function decodeKey(encoded) {
    if (!encoded) return '';
    try { return atob(encoded); } catch { return ''; }
}

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

/**
 * Validate an API key and return account info.
 * @returns {{ label, usage, limit, is_free_tier, rate_limit }}
 */
export async function validateKey(apiKey) {
    const res = await fetch(`${BASE}/auth/key`, {
        headers: authHeaders(apiKey),
    });
    return parseResponse(res);
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

/**
 * Fetch the full list of available models.
 * @returns {Array} models array
 */
export async function fetchModels(apiKey) {
    const res = await fetch(`${BASE}/models`, {
        headers: authHeaders(apiKey),
    });
    const json = await parseResponse(res);
    return json.data ?? [];
}

/**
 * Fetch details for a single model by ID.
 */
export async function fetchModel(apiKey, modelId) {
    const res = await fetch(`${BASE}/models/${encodeURIComponent(modelId)}`, {
        headers: authHeaders(apiKey),
    });
    return parseResponse(res);
}

// ---------------------------------------------------------------------------
// Chat completions
// ---------------------------------------------------------------------------

/**
 * Send a chat completion request (non-streaming).
 *
 * @param {string} apiKey
 * @param {Array<{role: string, content: string}>} messages
 * @param {object} options
 * @param {string}  options.model          - model ID
 * @param {number}  [options.temperature]
 * @param {number}  [options.max_tokens]
 * @param {number}  [options.top_p]
 * @param {boolean} [options.json]         - shorthand to enable JSON mode
 * @param {object}  [options.response_format] - explicit response_format override
 * @param {Array}   [options.tools]        - function-calling tools
 * @param {string}  [options.tool_choice]
 * @param {Array}   [options.models]       - fallback model list (OpenRouter routing)
 * @param {object}  [options.route]        - OpenRouter route config
 *
 * @returns {{ content: string, message: object, usage: object, model: string }}
 */
export async function chat(apiKey, messages, options = {}) {
    const { model, json, response_format, ...rest } = options;

    const body = {
        model,
        messages,
        ...rest,
    };

    if (json && !response_format) {
        body.response_format = { type: 'json_object' };
    } else if (response_format) {
        body.response_format = response_format;
    }

    const res = await fetch(`${BASE}/chat/completions`, {
        method: 'POST',
        headers: authHeaders(apiKey),
        body: JSON.stringify(body),
    });

    const data = await parseResponse(res);
    const choice = data.choices?.[0];
    const message = choice?.message ?? {};

    return {
        content: message.content ?? '',
        message,
        usage:   data.usage   ?? {},
        model:   data.model   ?? model,
        raw:     data,
    };
}

/**
 * Send a chat completion request and stream the response.
 * Calls `onChunk(text)` for each incremental text chunk.
 * Calls `onDone({ content, usage, model })` when complete.
 *
 * @returns {AbortController} — call .abort() to cancel
 */
export function chatStream(apiKey, messages, options = {}, { onChunk, onDone, onError } = {}) {
    const controller = new AbortController();
    const { model, json, response_format, ...rest } = options;

    const body = {
        model,
        messages,
        stream: true,
        ...rest,
    };

    if (json && !response_format) {
        body.response_format = { type: 'json_object' };
    } else if (response_format) {
        body.response_format = response_format;
    }

    (async () => {
        try {
            const res = await fetch(`${BASE}/chat/completions`, {
                method: 'POST',
                headers: authHeaders(apiKey),
                body: JSON.stringify(body),
                signal: controller.signal,
            });

            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                throw new Error(err?.error?.message ?? `HTTP ${res.status}`);
            }

            const reader  = res.body.getReader();
            const decoder = new TextDecoder();
            let buffer  = '';
            let content = '';
            let usage   = {};
            let finalModel = model;

            while (true) {
                const { done, value } = await reader.read();
                if (done) break;

                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop(); // keep incomplete line

                for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed || !trimmed.startsWith('data:')) continue;
                    const data = trimmed.slice(5).trim();
                    if (data === '[DONE]') continue;

                    try {
                        const parsed = JSON.parse(data);
                        const delta  = parsed.choices?.[0]?.delta?.content ?? '';
                        if (delta) {
                            content += delta;
                            onChunk?.(delta);
                        }
                        if (parsed.usage)        usage      = parsed.usage;
                        if (parsed.model)        finalModel = parsed.model;
                    } catch { /* malformed chunk — skip */ }
                }
            }

            onDone?.({ content, usage, model: finalModel });
        } catch (err) {
            if (err.name !== 'AbortError') onError?.(err);
        }
    })();

    return controller;
}

// ---------------------------------------------------------------------------
// Convenience wrappers
// ---------------------------------------------------------------------------

/**
 * Simple single-prompt helper. Sends a user message and returns the reply text.
 *
 * @param {string} apiKey
 * @param {string} prompt
 * @param {object} options   - same as chat()
 * @returns {string}
 */
export async function ask(apiKey, prompt, options = {}) {
    const result = await chat(apiKey, [{ role: 'user', content: prompt }], options);
    return result.content;
}

/**
 * Same as ask() but expects a JSON response — parses and returns the object.
 *
 * @returns {object}
 */
export async function askJson(apiKey, prompt, options = {}) {
    const result = await chat(
        apiKey,
        [{ role: 'user', content: prompt }],
        { ...options, json: true }
    );
    try {
        return JSON.parse(result.content);
    } catch {
        throw new Error('Model did not return valid JSON: ' + result.content);
    }
}

/**
 * Send a system + user message pair.
 *
 * @param {string} apiKey
 * @param {string} systemPrompt
 * @param {string} userMessage
 * @param {object} options
 */
export async function prompt(apiKey, systemPrompt, userMessage, options = {}) {
    return chat(apiKey, [
        { role: 'system',  content: systemPrompt },
        { role: 'user',    content: userMessage  },
    ], options);
}

// ---------------------------------------------------------------------------
// Usage / credits
// ---------------------------------------------------------------------------

/**
 * Fetch current usage stats for the key.
 * @returns {{ usage, limit, is_free_tier }}
 */
export async function getUsage(apiKey) {
    const res = await fetch(`${BASE}/auth/key`, {
        headers: authHeaders(apiKey),
    });
    return parseResponse(res);
}

/**
 * Fetch the generation record for a specific generation ID.
 * Useful after a chat() call to get detailed cost info.
 */
export async function getGeneration(apiKey, generationId) {
    const res = await fetch(`${BASE}/generation?id=${encodeURIComponent(generationId)}`, {
        headers: authHeaders(apiKey),
    });
    return parseResponse(res);
}

// ---------------------------------------------------------------------------
// Client factory — useful when you want to avoid passing apiKey everywhere
// ---------------------------------------------------------------------------

/**
 * Create a bound client with the API key pre-set.
 *
 * @example
 * const ai = createClient(apiKey);
 * await ai.ask('What is the capital of France?', { model: 'openai/gpt-4o-mini' });
 */
export function createClient(apiKey) {
    return {
        validateKey:   ()                          => validateKey(apiKey),
        fetchModels:   ()                          => fetchModels(apiKey),
        fetchModel:    (modelId)                   => fetchModel(apiKey, modelId),
        chat:          (messages, opts)            => chat(apiKey, messages, opts),
        chatStream:    (messages, opts, callbacks) => chatStream(apiKey, messages, opts, callbacks),
        ask:           (userPrompt, opts)          => ask(apiKey, userPrompt, opts),
        askJson:       (userPrompt, opts)          => askJson(apiKey, userPrompt, opts),
        prompt:        (system, user, opts)        => prompt(apiKey, system, user, opts),
        getUsage:      ()                          => getUsage(apiKey),
        getGeneration: (id)                        => getGeneration(apiKey, id),
    };
}
