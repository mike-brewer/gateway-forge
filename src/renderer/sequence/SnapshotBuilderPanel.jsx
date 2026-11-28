/**
 * SnapshotBuilderPanel
 *
 * Opt-in state snapshot builder. Opens as a draggable floating panel.
 * Shows ALL curated state properties (including null/missing ones so users
 * can explicitly snapshot a null value). Users toggle which keys to include
 * and can override any value inline before saving.
 */
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../common/dom";
import { useStateStore } from "../stores/useStateStore";
import { ToggleInput } from "../common/input";

// ── Curated key lists ────────────────────────────────────────────────────────
// Top-level state keys (e.g. state.openedId, state.sidebar — not state.ui.*)
const ROOT_SNAPSHOT_KEYS = ['openedId', 'sidebar'];
const UI_SNAPSHOT_KEYS = [
    'fontFamily', 'workspaceIconMode',
    'openedEntities', 'typesTab',
    'entitiesSidebarView', 'entitiesSidebarSort', 'entitiesSidebarFilterType', 'entitiesSidebarFilterSubType', 'entitiesSidebarFilterTags',
    'relationsSidebarView', 'sidebarRelationType', 'relationsSidebarSort',
    'documentsSidebarView', 'documentsSidebarSort',
    'fileSidebarView', 'sequenceSidebarView',
    'displayTab',
];
const LAYOUT_SNAPSHOT_KEYS = [
    'workspace', 'active', 'entityId', 'linked', 'date',
    // calendar
    'calendarId', 'calendarView', 'calendarDisplayMode', 'calendarHeatmapTab', 'calendarPanel',
    // timeline
    'eventView', 'timelineView', 'timelinePanel', 'timelineSelectedId', 'timelineSelectedType',
    'timelineActiveGroups', 'showTimelineEras', 'intercalaryId', 'viewStartAbs', 'viewEndAbs',
    // shared
    'showDocuments', 'navigationRelationType',
    // cartography
    'cartographyPanel', 'cartographyLayerId', 'cartographyControlMode', 'hiddenCartographyLayerIds',
    'mapView', 'systemPanel', 'planetPanel', 'systemShowLabels', 'systemShowOrbitPaths', 'systemZoomToSelected',
    // network
    'networkRelationType', 'networkFilterType', 'networkFilterSubtype', 'networkShowDocuments', 'networkHideUnconnected',
    // chronology
    'chronologySortCol', 'chronologySortDir',
];

// Sentinel for "path not present in object"
const ABSENT = Symbol('absent');

// ── Path helpers ─────────────────────────────────────────────────────────────
const getAtPath = (obj, path) => {
    let cur = obj;
    for (const seg of path) {
        if (cur === null || cur === undefined) return ABSENT;
        if (!Object.prototype.hasOwnProperty.call(cur, seg)) return ABSENT;
        cur = cur[seg];
    }
    return cur;
};

// ── Build rows — always includes ALL curated keys, even null/missing ─────────
export const buildRows = (state) => {
    const rows = [];
    // Root-level keys (e.g. openedId lives at state.openedId, not state.ui.openedId)
    ROOT_SNAPSHOT_KEYS.forEach(key => {
        const raw = Object.prototype.hasOwnProperty.call(state || {}, key) ? state[key] : ABSENT;
        rows.push({
            id: `root.${key}`,
            section: 'root',
            key,
            path: [key],
            liveValue: raw === ABSENT ? null : raw,
            absent: raw === ABSENT,
            label: key,
        });
    });
    const ui = state?.ui || {};
    UI_SNAPSHOT_KEYS.forEach(key => {
        const raw = Object.prototype.hasOwnProperty.call(ui, key) ? ui[key] : ABSENT;
        rows.push({
            id: `ui.${key}`,
            section: 'ui',
            key,
            path: ['ui', key],
            liveValue: raw === ABSENT ? null : raw,
            absent: raw === ABSENT,
            label: `ui.${key}`,
        });
    });
    const layouts = state?.layouts || [];
    for (let i = 0; i < 4; i++) {
        const layout = layouts[i] || {};
        LAYOUT_SNAPSHOT_KEYS.forEach(key => {
            const raw = Object.prototype.hasOwnProperty.call(layout, key) ? layout[key] : ABSENT;
            rows.push({
                id: `layouts.${i}.${key}`,
                section: 'layouts',
                layoutIndex: i,
                key,
                path: ['layouts', i, key],
                liveValue: raw === ABSENT ? null : raw,
                absent: raw === ABSENT,
                label: `layout[${i + 1}].${key}`,
            });
        });
        // Synthetic: opened document for the current entity in this layout
        const entityId = layout.entityId ?? null;
        const openedDocVal = entityId ? (layout.openedDocuments?.[entityId] ?? null) : null;
        rows.push({
            id: `layouts.${i}._editorDocumentId`,
            section: 'layouts',
            layoutIndex: i,
            key: '_editorDocumentId',
            path: ['layouts', i, '_editorDocumentId'], // virtual — handled specially
            liveValue: openedDocVal,
            absent: openedDocVal === null,
            label: `layout[${i + 1}].editor.documentId`,
            synthetic: 'editorDocumentId',
            entityId, // captured for use in buildSnapshot
        });
        // Synthetic: editor view mode (e.g. 'write', 'compile')
        const editorViewVal = layout.editor?.view ?? null;
        rows.push({
            id: `layouts.${i}._editorView`,
            section: 'layouts',
            layoutIndex: i,
            key: '_editorView',
            path: ['layouts', i, '_editorView'], // virtual — handled specially
            liveValue: editorViewVal,
            absent: editorViewVal === null,
            label: `layout[${i + 1}].editor.view`,
            synthetic: 'editorView',
        });
        // Synthetic: editor type ('gatewayforge' or 'markdown')
        const editorTypeVal = layout.editor?.type ?? null;
        rows.push({
            id: `layouts.${i}._editorType`,
            section: 'layouts',
            layoutIndex: i,
            key: '_editorType',
            path: ['layouts', i, '_editorType'], // virtual — handled specially
            liveValue: editorTypeVal,
            absent: editorTypeVal === null,
            label: `layout[${i + 1}].editor.type`,
            synthetic: 'editorType',
        });
    }
    // Layout rows: these keys are pinned to the top in a fixed order
    const LAYOUT_PIN_ORDER = ['active', 'workspace', 'entityId', '_editorDocumentId', '_editorView', '_editorType'];
    const layoutPinRank = (row) => {
        const idx = LAYOUT_PIN_ORDER.indexOf(row.key);
        return idx === -1 ? LAYOUT_PIN_ORDER.length : idx;
    };
    rows.sort((a, b) => {
        // Sort within each section group; between sections preserve root → ui → layouts order
        const sectionOrder = { root: 0, ui: 1, layouts: 2 };
        const sd = sectionOrder[a.section] - sectionOrder[b.section];
        if (sd !== 0) return sd;
        if (a.layoutIndex !== b.layoutIndex) return (a.layoutIndex ?? 0) - (b.layoutIndex ?? 0);
        // Within a layout: pinned keys first in defined order, then alphabetical
        if (a.section === 'layouts') {
            const pa = layoutPinRank(a), pb = layoutPinRank(b);
            if (pa !== pb) return pa - pb;
        }
        return a.label.localeCompare(b.label);
    });
    return rows;
};

// ── Init enabled set + overrides map from an existing snapshot ───────────────
export const initFromSnapshot = (snapshot, rows) => {
    const enabled = new Set();
    const overrides = new Map();
    if (!snapshot) return { enabled, overrides };
    rows.forEach(r => {
        if (r.synthetic === 'editorDocumentId') {
            // Stored as openedDocuments: { entityId: docId }
            const openedDocs = snapshot?.layouts?.[r.layoutIndex]?.openedDocuments;
            if (!openedDocs || typeof openedDocs !== 'object') return;
            // Use the entityId captured on the row, or fall back to first entry
            const docId = r.entityId
                ? openedDocs[r.entityId]
                : Object.values(openedDocs)[0];
            if (docId === undefined) return;
            enabled.add(r.id);
            overrides.set(r.id, docId ?? null);
            return;
        }
        if (r.synthetic === 'editorView') {
            const val = snapshot?.layouts?.[r.layoutIndex]?.editor?.view;
            if (val === undefined) return;
            enabled.add(r.id);
            overrides.set(r.id, val ?? null);
            return;
        }
        if (r.synthetic === 'editorType') {
            const val = snapshot?.layouts?.[r.layoutIndex]?.editor?.type;
            if (val === undefined) return;
            enabled.add(r.id);
            overrides.set(r.id, val ?? null);
            return;
        }
        const snapVal = getAtPath(snapshot, r.path);
        if (snapVal === ABSENT) return;
        enabled.add(r.id);
        overrides.set(r.id, snapVal);
    });
    return { enabled, overrides };
};

// ── Build the snapshot object from rows + enabled + overrides ────────────────
export const buildSnapshot = (rows, enabled, overrides) => {
    const snap = {};
    rows.forEach(r => {
        if (!enabled.has(r.id)) return;
        const val = overrides.has(r.id) ? overrides.get(r.id) : r.liveValue;
        if (r.section === 'root') {
            snap[r.key] = val;
        } else if (r.section === 'ui') {
            if (!snap.ui) snap.ui = {};
            snap.ui[r.key] = val;
        } else if (r.section === 'layouts') {
            if (!snap.layouts) snap.layouts = [];
            while (snap.layouts.length <= r.layoutIndex) snap.layouts.push(null);
            if (!snap.layouts[r.layoutIndex]) snap.layouts[r.layoutIndex] = {};
            if (r.synthetic === 'editorDocumentId') {
                // Write as openedDocuments: { [entityId]: docId }
                // Use entityId from the row (live capture), or fall back to whatever entityId
                // is already being snapshotted for this layout.
                const targetEntityId = r.entityId
                    || snap.layouts[r.layoutIndex]?.entityId
                    || null;
                if (targetEntityId) {
                    const existing = snap.layouts[r.layoutIndex].openedDocuments || {};
                    snap.layouts[r.layoutIndex].openedDocuments = { ...existing, [targetEntityId]: val };
                }
            } else if (r.synthetic === 'editorView') {
                // Write as editor: { ...existing, view: val }
                const existing = snap.layouts[r.layoutIndex].editor || {};
                snap.layouts[r.layoutIndex].editor = { ...existing, view: val };
            } else if (r.synthetic === 'editorType') {
                // Write as editor: { ...existing, type: val }
                const existing = snap.layouts[r.layoutIndex].editor || {};
                snap.layouts[r.layoutIndex].editor = { ...existing, type: val };
            } else {
                snap.layouts[r.layoutIndex][r.key] = val;
            }
        }
    });
    return Object.keys(snap).length ? snap : null;
};

// ── Value serialization ───────────────────────────────────────────────────────
const serializeForEdit = (v) => {
    if (v === null || v === undefined) return '';
    if (typeof v === 'string') return v;
    return JSON.stringify(v);
};

const deserializeFromEdit = (str) => {
    const trimmed = str.trim();
    if (trimmed === '' || trimmed === 'null') return null;
    if (trimmed === 'true') return true;
    if (trimmed === 'false') return false;
    const num = Number(trimmed);
    if (!isNaN(num) && trimmed !== '') return num;
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try { return JSON.parse(trimmed); } catch { /* fall through */ }
    }
    return trimmed;
};

const formatChipValue = (v) => {
    if (v === null || v === undefined) return 'null';
    if (typeof v === 'boolean') return String(v);
    if (typeof v === 'number') return String(v);
    if (typeof v === 'string') return v.length > 24 ? v.slice(0, 22) + '…' : v || '""';
    if (Array.isArray(v)) return v.length === 0 ? '[]' : `[${v.length}]`;
    if (typeof v === 'object') return '{…}';
    return String(v);
};

// ── Component ────────────────────────────────────────────────────────────────
export const SnapshotBuilderPanel = memo(function SnapshotBuilderPanel({ step, colors, onClose, onSave }) {
    const [pos, setPos] = useState(() => ({
        x: Math.max(20, window.innerWidth / 2 - 210),
        y: Math.max(20, window.innerHeight / 2 - 260),
    }));

    const appFont = useStateStore((s) => s.state?.ui?.fontFamily) || 'Rajdhani';

    // Subscribe to live state so unselected rows reflect real-time changes
    const liveState = useStateStore((s) => s.state);

    // Row structure (paths, ids, sections) — stable, built once
    const initState = useMemo(() => useStateStore.getState().state, []);
    const rows = useMemo(() => buildRows(initState), [initState]);

    // Live values map: id → current live value, updated whenever state changes
    const liveValues = useMemo(() => {
        const map = new Map();
        buildRows(liveState).forEach(r => map.set(r.id, r.liveValue));
        return map;
    }, [liveState]);

    const { enabled: initEnabled, overrides: initOverrides } = useMemo(
        () => initFromSnapshot(step?.stateSnapshot, rows),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        []
    );

    const [enabled, setEnabled] = useState(initEnabled);
    const [overrides, setOverrides] = useState(initOverrides); // Map<id, any>

    // Which row is currently being inline-edited
    const [editingId, setEditingId] = useState(null);
    const [editText, setEditText] = useState('');
    const editInputRef = useRef(null);

    const [activeLayout, setActiveLayout] = useState(0);

    const toggle = useCallback((id) => {
        setEnabled(prev => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
                // Freeze the current live value as override so the row stays frozen
                setOverrides(ov => {
                    if (ov.has(id)) return ov;
                    const curLive = liveValues.get(id) ?? null;
                    const n = new Map(ov);
                    n.set(id, curLive);
                    return n;
                });
            }
            return next;
        });
    }, [liveValues]);

    // Start editing a value — also enables the row
    const startEdit = useCallback((e, row) => {
        e.stopPropagation();
        setEnabled(prev => { const n = new Set(prev); n.add(row.id); return n; });
        const current = overrides.has(row.id) ? overrides.get(row.id) : (liveValues.get(row.id) ?? null);
        setEditText(serializeForEdit(current));
        setEditingId(row.id);
        setTimeout(() => editInputRef.current?.focus(), 0);
    }, [overrides, liveValues]);

    const commitEdit = useCallback((id) => {
        const val = deserializeFromEdit(editText);
        setOverrides(prev => { const n = new Map(prev); n.set(id, val); return n; });
        setEditingId(null);
    }, [editText]);

    const cancelEdit = useCallback(() => setEditingId(null), []);

    const resetOverride = useCallback((e, id) => {
        e.stopPropagation();
        setOverrides(prev => { const n = new Map(prev); n.delete(id); return n; });
    }, []);

    // Cycle boolean: true → false → null → true
    const cycleBool = useCallback((e, row) => {
        e.stopPropagation();
        setEnabled(prev => { const n = new Set(prev); n.add(row.id); return n; });
        const current = overrides.has(row.id) ? overrides.get(row.id) : (liveValues.get(row.id) ?? null);
        const next = current === true ? false : current === false ? null : true;
        setOverrides(prev => { const n = new Map(prev); n.set(row.id, next); return n; });
    }, [overrides, liveValues]);

    const handleSave = useCallback(() => {
        const snap = buildSnapshot(rows, enabled, overrides);
        onSave(snap);
        onClose();
    }, [rows, enabled, overrides, onSave, onClose]);

    const onHeaderMouseDown = useCallback((e) => {
        const ox = e.clientX - pos.x;
        const oy = e.clientY - pos.y;
        const onMove = (ev) => setPos({ x: ev.clientX - ox, y: ev.clientY - oy });
        const onUp = () => { window.removeEventListener('mousemove', onMove); window.removeEventListener('mouseup', onUp); };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
    }, [pos]);

    const rootRows = rows.filter(r => r.section === 'root');
    const uiRows = rows.filter(r => r.section === 'ui');
    const layoutRows = rows.filter(r => r.section === 'layouts' && r.layoutIndex === activeLayout);
    const enabledCount = enabled.size;

    const c = colors || {};

    const renderRow = (row) => {
        const isEnabled = enabled.has(row.id);
        const hasOverride = overrides.has(row.id);
        // For enabled rows: use frozen override. For unchecked rows: reflect current live value.
        const currentLive = liveValues.get(row.id) ?? null;
        const effectiveVal = hasOverride ? overrides.get(row.id) : currentLive;
        const isBool = typeof effectiveVal === 'boolean';
        const isEditing = editingId === row.id;

        const chipColor = effectiveVal === null
            ? c.text_dark
            : isBool
                ? (effectiveVal ? c.green : c.red)
                : c.text_dark;

        return (
            <div
                key={row.id}
                style={{
                    display: 'flex', alignItems: 'center', gap: 6,
                    fontFamily: appFont,
                    padding: '4px 10px',
                    background: isEnabled ? `${c.blue}18` : 'transparent',
                    borderBottom: `1px solid ${c.bg3}22`,
                    minHeight: 28,
                    userSelect: 'none',
                }}
                
            >

                <ToggleInput value={isEnabled} onToggle={() => toggle(row.id)} colors={colors} bg={colors?.bg1} />
                

                {/* Key label */}
                <span style={{
                    flexGrow: 1, fontSize: '0.72em',
                    color: isEnabled ? c.text : c.text_dark,
                    opacity: row.absent && !hasOverride ? 0.55 : 1,
                }}>
                    {row.label}
                    {row.absent && !hasOverride && (
                        <span style={{ marginLeft: 4, fontSize: '0.85em', color: c.text_dark, opacity: 0.6 }}>(not set)</span>
                    )}
                </span>

                {/* Value: inline editor or chip */}
                {isEditing ? (
                    <input
                        ref={editInputRef}
                        value={editText}
                        onChange={e => setEditText(e.target.value)}
                        onBlur={() => commitEdit(row.id)}
                        onKeyDown={e => {
                            if (e.key === 'Enter') { e.preventDefault(); commitEdit(row.id); }
                            if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
                        }}
                        onClick={e => e.stopPropagation()}
                        placeholder="null"
                        style={{
                            width: 120, fontSize: '0.7em',
                            background: c.bg3, color: c.text,
                            border: `1px solid ${c.blue}`,
                            borderRadius: 3, padding: '2px 5px',
                            outline: 'none',
                        }}
                    />
                ) : (
                    <span
                        title={isBool ? 'Click to cycle true → false → null' : 'Click to edit value'}
                        onClick={(e) => isBool ? cycleBool(e, row) : startEdit(e, row)}
                        style={{
                            fontSize: '0.7em', color: chipColor,
                            background: c.bg3,
                            padding: '1px 5px', borderRadius: 3,
                            fontFamily: 'monospace',
                            maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                            flexShrink: 0, cursor: 'pointer',
                            border: hasOverride ? `1px solid ${c.blue}55` : '1px solid transparent',
                        }}
                    >
                        {formatChipValue(effectiveVal)}
                    </span>
                )}

                {/* Reset override to live value */}
                {hasOverride && !isEditing && (
                    <div
                        title="Reset to live state value"
                        onClick={(e) => resetOverride(e, row.id)}
                        style={{ cursor: 'pointer', color: c.text_dark, fontSize: '0.7em', padding: '1px 3px', borderRadius: 2, flexShrink: 0, opacity: 0.7, lineHeight: 1 }}
                    >
                        ↺
                    </div>
                )}
            </div>
        );
    };

    return createPortal(
        <div
            style={{
                position: 'fixed', top: pos.y, left: pos.x, width: 420,
                background: c.bg,
                border: `1px solid ${c.bg3}`,
                borderRadius: 8,
                boxShadow: '0 8px 32px rgba(0,0,0,0.45)',
                zIndex: 9999,
                display: 'flex', flexDirection: 'column',
                overflow: 'hidden',
                maxHeight: '80vh',
                fontFamily: appFont,
            }}
            onClick={e => e.stopPropagation()}
        >
            {/* Header */}
            <div onMouseDown={onHeaderMouseDown} style={{
                display: 'flex', alignItems: 'center', gap: 6,
                padding: '7px 10px',
                background: c.bg2,
                borderBottom: `1px solid ${c.bg3}`,
                cursor: 'grab', userSelect: 'none', flexShrink: 0,
            }}>
                <Icon value='photo_camera' size='0.9em' colored={c.green} />
                <span style={{ flexGrow: 1, fontSize: '0.8em', color: c.text, fontWeight: 600 }}>
                    Snapshot Builder — {step?.title || 'Step'}
                </span>
                <span style={{ fontSize: '0.65em', color: c.text_dark, opacity: 0.6 }}>click value to edit</span>
                <Icon value='close' size='0.9em' hvColor={c.red} hvBg={c.bg3} style={{ padding: 3, borderRadius: 3 }} onClick={onClose} />
            </div>

            <div style={{ overflow: 'auto', flexGrow: 1 }}>
                {/* Root section header */}
                <div style={{ padding: '5px 10px', background: c.bg2, borderBottom: `1px solid ${c.bg3}`, display: 'flex', alignItems: 'center', gap: 6, position: 'sticky', top: 0, zIndex: 1 }}>
                    <span style={{ fontSize: '0.7em', fontWeight: 700, color: c.text_dark, textTransform: 'uppercase', letterSpacing: '0.06em', flexGrow: 1 }}>General</span>
                </div>
                {rootRows.map(renderRow)}

                {/* UI section header */}
                <div style={{ padding: '5px 10px', background: c.bg2, borderBottom: `1px solid ${c.bg3}`, display: 'flex', alignItems: 'center', gap: 6, position: 'sticky', top: 0, zIndex: 1 }}>
                    <span style={{ fontSize: '0.7em', fontWeight: 700, color: c.text_dark, textTransform: 'uppercase', letterSpacing: '0.06em', flexGrow: 1 }}>UI</span>
                </div>
                {uiRows.map(renderRow)}

                {/* Layouts section header */}
                <div style={{ padding: '5px 10px', background: c.bg2, borderTop: `1px solid ${c.bg3}`, borderBottom: `1px solid ${c.bg3}`, display: 'flex', alignItems: 'center', gap: 6, position: 'sticky', top: 0, zIndex: 1 }}>
                    <span style={{ fontSize: '0.7em', fontWeight: 700, color: c.text_dark, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Layouts</span>
                    <div style={{ display: 'flex', gap: 3, marginLeft: 6 }}>
                        {[0, 1, 2, 3].map(i => (
                            <div key={i} onClick={(e) => { e.stopPropagation(); setActiveLayout(i); }} style={{
                                width: 20, height: 20, borderRadius: 4,
                                background: activeLayout === i ? c.blue : c.bg3,
                                color: activeLayout === i ? '#fff' : c.text_dark,
                                fontSize: '0.7em', fontWeight: 700, display: 'flex', alignItems: 'center',
                                justifyContent: 'center', cursor: 'pointer', userSelect: 'none',
                                border: `1.5px solid ${activeLayout === i ? c.blue : 'transparent'}`,
                            }}>{i + 1}</div>
                        ))}
                    </div>
                </div>
                {layoutRows.map(renderRow)}
            </div>

            {/* Footer */}
            <div style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px',
                background: c.bg2,
                borderTop: `1px solid ${c.bg3}`,
                flexShrink: 0,
            }}>
                <span style={{ color: c.text_dark, fontSize: '0.75em', flexGrow: 1, opacity: 0.7 }}>
                    {enabledCount === 0 ? 'Select properties to snapshot' : `${enabledCount} propert${enabledCount === 1 ? 'y' : 'ies'} selected`}
                </span>
                <div onClick={onClose} style={{ color: c.text_dark, fontSize: '0.75em', padding: '3px 8px', borderRadius: 4, cursor: 'pointer', userSelect: 'none' }}>Cancel</div>
                <div onClick={handleSave} style={{
                    background: enabledCount > 0 ? c.green : c.bg3,
                    color: enabledCount > 0 ? '#fff' : c.text_dark,
                    fontSize: '0.75em', padding: '3px 10px', borderRadius: 4,
                    cursor: enabledCount > 0 ? 'pointer' : 'default', fontWeight: 600, userSelect: 'none',
                }}>Save</div>
            </div>
        </div>,
        document.body
    );
});
