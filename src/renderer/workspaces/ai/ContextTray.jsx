import { useCallback, useMemo, useState } from "react";
import { Row, Icon } from "../../common/dom";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useMenuStore } from "../../stores/useMenuStore";

// Keys in .data that are internal metadata — never shown in inclusions menu
const SKIP_KEYS = new Set(['sortOrder', 'color', 'id', 'created_at', 'updated_at']);

export const ContextTray = ({ contextRefs = [], onRemove, onAdd, contextInclusions = {}, onUpdateInclusions, colors }) => {
    const [dragOver, setDragOver] = useState(false);

    const trayStyle = useMemo(() => ({
        flexShrink: 0,
        minHeight: 36,
        padding: '4px 8px',
        background: dragOver ? (colors?.teal + '14') : colors?.bg,
        outline: dragOver ? `2px solid ${colors?.teal}` : 'none',
        outlineOffset: -2,
        gap: 5,
        alignItems: 'center',
        flexWrap: 'wrap',
        transition: 'background 0.12s, outline 0.12s',
    }), [colors, dragOver]);

    const handleDragOver = useCallback((e) => {
        e.preventDefault();
        setDragOver(true);
    }, []);

    const handleDragLeave = useCallback(() => setDragOver(false), []);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDragOver(false);
        const raw = e.dataTransfer.getData('text/plain') ?? '';
        const parts = raw.split(':');
        if (parts.length < 2) return;
        const kind = parts[0];
        const id = parts[1]; // documents use document:<id>:<parent_id> — take only segment [1]
        if (!id || !['entity', 'document'].includes(kind)) return;

        // prevent duplicates
        if (contextRefs.some((r) => r.kind === kind && r.id === id)) return;

        // resolve display name
        let name = id;
        if (kind === 'entity') {
            const ent = useEntitiesStore.getState().byId?.[id];
            name = ent?.name ?? id;
        } else if (kind === 'document') {
            const doc = useDocumentsStore.getState().byId?.[id];
            name = doc?.title ?? id;
        }

        onAdd?.({ kind, id, name });
    }, [contextRefs, onAdd]);

    const openInclusionsMenu = useCallback((e) => {
        e.stopPropagation();
        // Collect all unique .data keys across every context ref
        const keySet = new Set();
        for (const ref of contextRefs) {
            let obj = null;
            if (ref.kind === 'entity') obj = useEntitiesStore.getState().byId?.[ref.id]?.data;
            else if (ref.kind === 'document') obj = useDocumentsStore.getState().byId?.[ref.id]?.data;
            if (obj) Object.keys(obj).filter((k) => !SKIP_KEYS.has(k)).forEach((k) => keySet.add(k));
        }
        useMenuStore.getState().openRoot('ai-context-inclusions-all', {
            type: 'ai-context-inclusions-menu',
            position: { x: e.clientX, y: e.clientY },
            allKeys: Array.from(keySet).sort(),
            inclusions: Array.isArray(contextInclusions) ? contextInclusions : [],
            onUpdate: (keys) => onUpdateInclusions?.(keys),
        });
    }, [contextRefs, contextInclusions, onUpdateInclusions]);

    const handleChipClick = useCallback((e, _ref) => {
        openInclusionsMenu(e);
    }, [openInclusionsMenu]);

    const labelStyle = { fontSize: '0.75em', fontWeight: 700, letterSpacing: '0.04em', textTransform: 'uppercase', color: colors?.text_dark, flexShrink: 0, userSelect: 'none' };
    const emptyStyle = { fontSize: '0.78em', color: colors?.text_dark, fontStyle: 'italic', userSelect: 'none' };

    return (
        <Row
            style={trayStyle}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <span style={labelStyle}>Context</span>
            {contextRefs.length > 0 && (
                <Icon
                    value='settings'
                    iconSize='0.85em'
                    color={colors?.text_dark}
                    hvColor={colors?.teal}
                    style={{ cursor: 'pointer', flexShrink: 0, marginLeft: 2 }}
                    title='Configure data fields'
                    onClick={openInclusionsMenu}
                />
            )}

            {contextRefs.length === 0 ? (
                <span style={emptyStyle}>Drag entities or documents here to add context</span>
            ) : (
                contextRefs.map((ref) => {
                    const inclKey = ref.kind + ':' + ref.id;
                    // a chip is "highlighted" if any of its data keys are globally enabled
                    const refDataKeys = (() => {
                        let obj = null;
                        if (ref.kind === 'entity') obj = useEntitiesStore.getState().byId?.[ref.id]?.data;
                        else if (ref.kind === 'document') obj = useDocumentsStore.getState().byId?.[ref.id]?.data;
                        return obj ? Object.keys(obj).filter((k) => !SKIP_KEYS.has(k)) : [];
                    })();
                    const enabledSet = new Set(Array.isArray(contextInclusions) ? contextInclusions : []);
                    const hasInclusions = refDataKeys.some((k) => enabledSet.has(k));
                    return (
                        <div
                            key={inclKey}
                            style={{
                                display: 'flex', alignItems: 'center', gap: 4,
                                background: ref.kind === 'document'
                                    ? (hasInclusions ? (colors?.orange + '28') : (colors?.orange + '14'))
                                    : (hasInclusions ? (colors?.teal + '22') : colors?.bg2),
                                border: `1px solid ${ref.kind === 'document'
                                    ? (hasInclusions ? colors?.orange : (colors?.orange + '50'))
                                    : (hasInclusions ? colors?.teal : 'transparent')}`,
                                borderRadius: 20, padding: '2px 6px 2px 5px',
                                fontSize: '0.8em',
                                color: ref.kind === 'document'
                                    ? (hasInclusions ? colors?.orange : (colors?.orange ?? '#e67e22'))
                                    : (hasInclusions ? colors?.teal : colors?.text2),
                                cursor: 'pointer', userSelect: 'none',
                            }}
                            onClick={(e) => handleChipClick(e, ref)}
                            title='Click to configure which data fields to include'
                        >
                            <Icon value='document' iconSize='0.9em' color={ref.kind === 'document' ? (colors?.orange ?? '#e67e22') : (hasInclusions ? colors?.teal : undefined)} />
                            <span>{ref.name ?? ref.id}</span>
                            {hasInclusions && <Icon value='data' iconSize='0.8em' color={ref.kind === 'document' ? colors?.orange : colors?.teal} />}
                            <Icon
                                value='close'
                                iconSize='0.8em'
                                style={{ cursor: 'pointer', marginLeft: 1 }}
                                hvColor={colors?.red}
                                onClick={(e) => { e.stopPropagation(); onRemove?.(ref); }}
                            />
                        </div>
                    );
                })
            )}
        </Row>
    );
};
