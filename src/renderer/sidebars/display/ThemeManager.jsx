import { useCallback, useEffect, useMemo, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom"
import { ColorInput, Input } from "../../common/input";
import { useThemeStore } from "../../stores/useThemeStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { useConfigStore } from "../../stores/useConfigStore";
import { useNotificationStore } from "../../stores/useNotificationStore";
import { capitalize } from "../../utils/helpers";
import { chat, decodeKey } from "../../utils/plugins/openrouter/openrouter";
import { SpinLoader } from "../../utils/loading";


export const ThemeManager = () => {
    const theme = useThemeStore((s) => s.draftActiveTheme || s.activeTheme);
    const beginDraft = useThemeStore((s) => s.beginDraft);
    const allThemes = useThemeStore((s) => s.themes);
    const hasChanges = useThemeStore(s => s.hasDraftChanges());
    const updateDraft = useThemeStore((s) => s.updateThemeLocal);
    const saveDraft = useThemeStore((s) => s.saveDraft);
    const orConfig = useConfigStore((s) => s.config?.plugins?.openrouter);
    const [generating, setGenerating] = useState(false);

    



    const selectTheme = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('theme-selection-menu', {
            type: 'theme-selection-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            onSelectTheme: (newTheme) => {
                useThemeStore.getState().discardDraft();
                const setActiveThemeId = useThemeStore.getState().setActiveThemeId;
                setActiveThemeId(newTheme?.id);
            }
        })
    }, []);


    const colors = useMemo(() => {
        return theme?.colors;
    }, [theme?.colors]);


    const saveChanges = useCallback(() => {
        saveDraft();
    }, [saveDraft]);

    const generateTheme = useCallback(async () => {
        const apiKey = decodeKey(orConfig?.apiKey ?? '');
        const modelId = orConfig?.activeModelId;
        if (!apiKey || !modelId) return;

        const themeName = theme?.name || 'Untitled Theme';
        const notify = useNotificationStore.getState().notify;
        setGenerating(true);

        const SYSTEM = `You are a UI color theme generator. The user will give you a theme name and you must return ONLY a valid JSON object with exactly these keys:
bg, bg1, bg2, bg3, text, text_dark, border, red, orange, yellow, green, blue, indigo, violet, pink, teal, brown, white, black

Rules:
- bg, bg1, bg2, bg3 should be progressively lighter surface shades (bg darkest, bg3 lightest)
- text should be readable on bg; text_dark is a muted/secondary text color
- border is a subtle divider color
- red/orange/yellow/green/blue/indigo/violet/pink/teal/brown are accent colors that fit the theme mood
- white and black should be near-white and near-black but can be tinted
- All values must be valid CSS hex color strings (#rrggbb)
- Return ONLY the raw JSON object, no markdown, no explanation.`;

        try {
            const result = await chat(apiKey, [
                { role: 'system', content: SYSTEM },
                { role: 'user', content: `Generate a theme called: "${themeName}"` },
            ], { model: modelId, json: true });

            const raw = result.content?.trim();
            if (!raw) {
                notify({ type: 'error', message: 'Model returned an empty response. Try a different model.' });
                return;
            }

            // Strip markdown code fences if present (```json ... ``` or ``` ... ```)
            const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();

            let parsed;
            try {
                parsed = JSON.parse(stripped);
            } catch {
                notify({ type: 'error', message: 'Model did not return valid JSON. Try again or use a different model.' });
                return;
            }

            if (typeof parsed !== 'object' || Array.isArray(parsed)) {
                notify({ type: 'error', message: 'Unexpected response shape from model. Expected a JSON object.' });
                return;
            }

            const COLOR_KEYS = ['bg','bg1','bg2','bg3','text','text_dark','border','red','orange','yellow','green','blue','indigo','violet','pink','teal','brown','white','black'];
            const newColors = {};
            const skipped = [];
            for (const key of COLOR_KEYS) {
                const val = parsed[key];
                if (val && /^#[0-9a-fA-F]{6}$/.test(val)) {
                    newColors[key] = val;
                } else {
                    skipped.push(key);
                }
            }

            if (Object.keys(newColors).length < 5) {
                notify({ type: 'error', message: 'Model returned too few valid colors. Try again.' });
                return;
            }

            beginDraft();
            updateDraft(theme?.id, { colors: { ...theme?.colors, ...newColors } });

            const usage = result.usage ?? {};
            const totalTokens = (usage.prompt_tokens ?? 0) + (usage.completion_tokens ?? 0);
            const costUsd = usage.cost != null ? parseFloat(usage.cost) : null;
            const costStr = costUsd != null ? ' · $' + (costUsd < 0.0001 ? costUsd.toExponential(2) : costUsd.toFixed(4)) : '';
            if (totalTokens > 0 || costStr) {
                notify({ type: 'success', message: `Success! Tokens used: ${totalTokens.toLocaleString()}${costStr}`, duration: 6000 });
            }
        } catch (e) {
            const status = e?.status;
            let message;
            if (status === 401)       message = 'Invalid API key. Check your OpenRouter key in the Plugins sidebar.';
            else if (status === 402)  message = 'Insufficient OpenRouter credits. Add credits at openrouter.ai.';
            else if (status === 429)  message = 'Rate limited by OpenRouter. Wait a moment and try again.';
            else if (status === 503)  message = 'The selected model is currently unavailable. Try a different model.';
            else if (!navigator.onLine) message = 'No internet connection.';
            else                      message = e?.message || 'Failed to generate theme.';
            notify({ type: 'error', message });
        } finally {
            setGenerating(false);
        }
    }, [orConfig, theme, beginDraft, updateDraft]);



    const openThemeOptions = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const orEnabled = orConfig?.enabled && orConfig?.apiKey && orConfig?.activeModelId;
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: {
                x: e.clientX,
                y: e.clientY
            },
            sections: [
                ...(orEnabled ? [{ bottomBorder: true, options: [
                    { label: generating ? 'Generating...' : 'Generate with AI', icon: 'ai', action: () => {
                        if (!generating) generateTheme();
                    }}
                ]}] : []),
                { bottomBorder: true, options: [
                    { label: 'New Theme', icon: 'add', action: () => {
                        const createTheme = useThemeStore.getState().createThemeLocal;
                        createTheme({ name: "New Theme" });
                    }}
                ]},
                { bottomBorder: false, options: [
                    { label: 'Delete Theme', icon: 'delete', color: colors?.red, action: () => {
                        const activeThemeId = useThemeStore.getState().activeTheme?.id;
                        if (!activeThemeId) return;
                        const deleteTheme = useThemeStore.getState().deleteThemeLocal;
                        deleteTheme(activeThemeId);
                    }}
                ]}
            ]
        })

    }, [generating, generateTheme, orConfig, colors?.red]);


    return <Column style={{flexGrow: 1, padding: 10}}>
        <Row style={{alignItems: 'center'}}>
            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden'}}>
                <Icon value='down' size='1.2em' style={{padding: 3}} hvBg={colors?.bg3} onClick={selectTheme} />
            </Row>
            <Input value={theme?.name || ''} onChange={(newName) => { 
                beginDraft();
                updateDraft(theme?.id, { name: newName });
            }} style={{flexGrow: 1, marginRight: 5, marginLeft: 5, padding: '2px 5px', minWidth: 0}} />
            <Row style={{background: colors?.bg2, borderRadius: 5, overflow: 'hidden', flexShrink: 0}}>
                {hasChanges && <Icon value='save' size='1.2em' style={{padding: 3}} hvBg={colors?.bg3} color={colors?.green} onClick={saveChanges} />}
                {generating && <SpinLoader size={20} color={colors?.text} />}
                <Icon value='options' size='1.2em' style={{padding: 3}} hvBg={colors?.bg3} onClick={openThemeOptions} />
            </Row>
        </Row>


        <Column style={{margin: '10px 10px 15px 10px', gap: 2, borderRadius: 5, overflow: 'hidden',}}>
            <ColorOption code='bg' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='bg1' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='bg2' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='bg3' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='text' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='text_dark' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='border' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />

            <ColorOption code='red' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='orange' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='yellow' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='green' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='blue' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='indigo' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='violet' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />

            <ColorOption code='pink' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='teal' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='brown' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='white' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
            <ColorOption code='black' colors={colors} updateDraft={updateDraft} beginDraft={beginDraft} themeId={theme?.id} />
        </Column>
    </Column>
}



const ColorOption = ({ code, colors, updateDraft, beginDraft, themeId }) => {

    const handleUpdate = useCallback((newColor) => {
        beginDraft();
        updateDraft(themeId, {
            colors: {
                ...colors,
                [code]: newColor
            }
        });
    }, [code, updateDraft, beginDraft, themeId, colors]);




    return <Row style={{background: colors?.bg2, overflow: 'hidden', alignItems: 'center'}}>
        <div style={{marginLeft: 10}}>{capitalize(code)}</div>


        <GSpacer />
        <Input value={colors?.[code]} style={{marginRight: 10, textAlign: 'center', padding: '0px 5px', fontSize: '0.9em', background: colors?.bg1, color: colors?.text_dark, border: 'none', width: 70}} 
            onBlur={handleUpdate} />
        <ColorInput value={colors?.[code] || ''} height={25} width={35} onBlur={handleUpdate} />
    </Row>
};