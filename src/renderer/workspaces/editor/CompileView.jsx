import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "../../common/dom";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useStateStore } from "../../stores/useStateStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { Input, ToggleInput } from "../../common/input";
import { ID } from "../../utils/helpers";

// ─── Break type options ───
const BREAK_OPTIONS = [
    { label: 'Page Break', value: 'page' },
    { label: 'Section Break', value: 'section' },
    { label: 'Blank Line', value: 'blank' },
    { label: 'Scene Break (***)', value: 'scene' },
    { label: 'None', value: 'none' },
];

const FONT_OPTIONS = [
    { label: 'Default', value: 'Default' },
    { label: 'Times New Roman', value: 'Times New Roman', style: { fontFamily: 'Times New Roman, serif' } },
    { label: 'Georgia', value: 'Georgia', style: { fontFamily: 'Georgia, serif' } },
    { label: 'Garamond', value: 'Garamond', style: { fontFamily: 'Garamond, serif' } },
    { label: 'Palatino', value: 'Palatino', style: { fontFamily: 'Palatino, serif' } },
    { label: 'Baskerville', value: 'Baskerville', style: { fontFamily: 'Baskerville, serif' } },
    { label: 'Arial', value: 'Arial', style: { fontFamily: 'Arial, sans-serif' } },
    { label: 'Helvetica', value: 'Helvetica', style: { fontFamily: 'Helvetica, sans-serif' } },
    { label: 'Verdana', value: 'Verdana', style: { fontFamily: 'Verdana, sans-serif' } },
    { label: 'Courier New', value: 'Courier New', style: { fontFamily: 'Courier New, monospace' } },
    { label: 'Consolas', value: 'Consolas', style: { fontFamily: 'Consolas, monospace' } },
];

const SIZE_OPTIONS = ['Default', '10', '11', '12', '13', '14', '16', '18'];
const SPACING_OPTIONS = [
    { label: 'Default', value: 'default' },
    { label: 'Single', value: '1' },
    { label: '1.15', value: '1.15' },
    { label: '1.5', value: '1.5' },
    { label: 'Double', value: '2' },
];

const FRONT_MATTER_TYPES = [
    { label: 'Title Page', value: 'title-page', fields: ['title', 'subtitle', 'author'] },
    { label: 'Copyright', value: 'copyright', fields: ['text'] },
    { label: 'Dedication', value: 'dedication', fields: ['text'] },
    { label: 'Epigraph', value: 'epigraph', fields: ['text', 'attribution'] },
    { label: 'Table of Contents', value: 'toc', fields: [] },
    { label: 'Foreword', value: 'foreword', fields: ['text'] },
    { label: 'Preface', value: 'preface', fields: ['text'] },
];

const BACK_MATTER_TYPES = [
    { label: 'Acknowledgments', value: 'acknowledgments', fields: ['text'] },
    { label: 'About the Author', value: 'about-author', fields: ['text'] },
    { label: 'Glossary', value: 'glossary', fields: [] },
];

const ALL_MATTER_TYPES = [...FRONT_MATTER_TYPES, ...BACK_MATTER_TYPES];

const ALIGN_OPTIONS = [
    { label: 'Default', value: 'default' },
    { label: 'Left', value: 'left' },
    { label: 'Center', value: 'center' },
    { label: 'Right', value: 'right' },
    { label: 'Justify', value: 'justify' },
];

const INDENT_OPTIONS = [
    { label: 'Default', value: 'default' },
    { label: 'None', value: '0' },
    { label: '0.25 in', value: '0.25' },
    { label: '0.5 in', value: '0.5' },
    { label: '0.75 in', value: '0.75' },
    { label: '1 in', value: '1' },
];

const MARGIN_OPTIONS = [
    { label: 'Default', value: 'default' },
    { label: '0.5 in', value: '0.5' },
    { label: '0.75 in', value: '0.75' },
    { label: '1 in', value: '1' },
    { label: '1.25 in', value: '1.25' },
    { label: '1.5 in', value: '1.5' },
];

const SCENE_BREAK_OPTIONS = [
    { label: 'Default (***)', value: 'default' },
    { label: '* * *', value: '* * *' },
    { label: '***', value: '***' },
    { label: '⁂', value: '⁂' },
    { label: '~ ~ ~', value: '~ ~ ~' },
    { label: '───', value: '───' },
    { label: '• • •', value: '• • •' },
    { label: '✦', value: '✦' },
    { label: '#', value: '#' },
];

const CHAPTER_NUMBER_OPTIONS = [
    { label: 'None', value: 'none' },
    { label: 'Document Title', value: 'title' },
    { label: 'Chapter 1', value: 'chapter-decimal' },
    { label: 'Chapter One', value: 'chapter-word' },
    { label: 'I, II, III', value: 'roman' },
    { label: '1, 2, 3', value: 'decimal' },
    { label: 'Part One', value: 'part-word' },
    { label: 'Chapter 1: Title', value: 'chapter-decimal-title' },
    { label: 'Chapter One: Title', value: 'chapter-word-title' },
    { label: 'I: Title', value: 'roman-title' },
    { label: '1: Title', value: 'decimal-title' },
];

const PAGE_SIZE_OPTIONS = [
    { label: 'Default', value: 'default' },
    { label: 'US Letter (8.5×11)', value: 'letter' },
    { label: 'A4 (210×297mm)', value: 'a4' },
    { label: 'US Legal (8.5×14)', value: 'legal' },
    { label: 'A5 (148×210mm)', value: 'a5' },
    { label: '6×9 in (Trade)', value: '6x9' },
    { label: '5.5×8.5 in (Digest)', value: '5.5x8.5' },
];

const MENTION_OPTIONS = [
    { label: 'Display Text', value: 'display-text' },
    { label: 'Remove', value: 'remove' },
    { label: 'Keep Raw', value: 'keep-raw' },
];

const TAG_OPTIONS = [
    { label: 'Remove', value: 'remove' },
    { label: 'Display Text', value: 'display-text' },
    { label: 'Keep Raw', value: 'keep-raw' },
];

const DEFAULT_FORMATTING = {
    fontFamily: 'Default', fontSize: 'Default', lineSpacing: 'default',
    paragraphIndent: 'default', textAlign: 'default', pageMargin: 'default',
    sceneBreakStyle: 'default', chapterNumbering: 'none', pageSize: 'default',
    mentions: 'display-text', tags: 'remove',
};

// ─── Styles ───
const containerStyle = { flexGrow: 1, overflow: 'hidden', gap: 0 };
const bodyStyle = { flexGrow: 1, overflow: 'hidden', gap: 2 };
const panelStyle = { overflow: 'hidden auto', scrollbarWidth: 'thin', flexGrow: 1 };

export const CompileView = ({ colors, entityId, layoutIndex, compileExportRef }) => {
    // ─── No entity: show empty state ───
    const onCreateManuscript = useCallback(async () => {
        const entId = ID();
        await useEntitiesStore.getState().create({
            id: entId,
            name: 'New Manuscript',
            type: 'document',
            subtype: 'manuscript',
        });
        const updateLayout = useStateStore.getState().updateLayout;
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? [];
        updateLayout(layoutIndex, { entityId: entId, recentlyOpened: [entId, ...recent] });
    }, [layoutIndex]);

    

    // ─── Compile list state ───
    // Each item: { docId, entityId, included, breakBefore }
    const [compileItems, setCompileItems] = useState([]);
    const [dragIdx, setDragIdx] = useState(null);
    const [dropIdx, setDropIdx] = useState(null);
    const [compileTitle, setCompileTitle] = useState('Untitled Manuscript');
    const [globalBreak, setGlobalBreak] = useState('page');
    const [searchFilter, setSearchFilter] = useState('');
    const [formatting, setFormatting] = useState({ ...DEFAULT_FORMATTING });
    const [frontMatter, setFrontMatter] = useState([]);
    const [backMatter, setBackMatter] = useState([]);
    const [presets, setPresets] = useState([]);
    const [showFormatting, setShowFormatting] = useState(false);
    const [showFrontMatter, setShowFrontMatter] = useState(false);
    const [showBackMatter, setShowBackMatter] = useState(false);
    const [matterDrag, setMatterDrag] = useState({ idx: null, dropIdx: null, section: null });
    const loadedEntityRef = useRef(null);
    const saveTimerRef = useRef(null);
    const isInitializedRef = useRef(false);

    // ─── Load compile state from entity.data.compile ───
    useEffect(() => {
        if (!entityId || loadedEntityRef.current === entityId) return;
        loadedEntityRef.current = entityId;
        isInitializedRef.current = false;

        const compile = useEntitiesStore.getState().byId[entityId]?.data?.compile;
        if (compile) {
            setCompileItems(compile.items || []);
            setCompileTitle(compile.title || 'Untitled Manuscript');
            setGlobalBreak(compile.globalBreak || 'page');
            setFormatting(compile.formatting || { ...DEFAULT_FORMATTING });
            setFrontMatter(compile.frontMatter || []);
            setBackMatter(compile.backMatter || []);
            setPresets(compile.presets || []);
        } else {
            setCompileItems([]);
            setCompileTitle('Untitled Manuscript');
            setGlobalBreak('page');
            setFormatting({ ...DEFAULT_FORMATTING });
            setFrontMatter([]);
            setBackMatter([]);
            setPresets([]);
        }
    }, [entityId]);

    // ─── Persist compile state to entity.data.compile (debounced) ───
    const persistCompile = useCallback(() => {
        if (!entityId) return;
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            const updateEntity = useEntitiesStore.getState().update;
            const currentData = useEntitiesStore.getState().byId[entityId]?.data || {};
            const serializeItem = (i) => {
                if (i.type === 'divider') return { type: 'divider', id: i.id, label: i.label, included: i.included, breakBefore: i.breakBefore };
                return { docId: i.docId, entityId: i.entityId, included: i.included, breakBefore: i.breakBefore, contentSource: i.contentSource || 'gatewayforge' };
            };
            updateEntity(entityId, {
                data: {
                    ...currentData,
                    compile: {
                        title: compileTitle,
                        globalBreak,
                        items: compileItems.map(serializeItem),
                        formatting,
                        frontMatter: frontMatter.map((m) => ({ ...m })),
                        backMatter: backMatter.map((m) => ({ ...m })),
                        presets,
                    },
                },
            });
        }, 500);
    }, [entityId, compileItems, compileTitle, globalBreak, formatting, frontMatter, backMatter, presets]);

    // Flush save on unmount
    useEffect(() => {
        return () => {
            if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        };
    }, []);

    // Auto-persist when compile state changes (skip initial load)
    useEffect(() => {
        if (!loadedEntityRef.current) return;
        if (!isInitializedRef.current) {
            isInitializedRef.current = true;
            return;
        }
        persistCompile();
    }, [persistCompile]);

    // ─── Stores ───
    const allDocIds = useDocumentsStore((s) => s.allIds);
    const docById = useDocumentsStore((s) => s.byId);
    const entityById = useEntitiesStore((s) => s.byId);

    // ─── Available documents (browsable pool) ───
    const availableDocs = useMemo(() => {
        return allDocIds
            .map((id) => docById[id])
            .filter((d) => d && !d.deleted_at && d.parent_type !== 'template')
            .map((d) => {
                const entity = entityById[d.parent_id];
                return { doc: d, entityName: entity?.name || 'Unknown' };
            });
    }, [allDocIds, docById, entityById]);

    // ─── Filtered available docs ───
    const filteredDocs = useMemo(() => {
        if (!searchFilter) return availableDocs;
        const q = searchFilter.toLowerCase();
        return availableDocs.filter(
            ({ doc, entityName }) =>
                (doc.title || '').toLowerCase().includes(q) ||
                entityName.toLowerCase().includes(q)
        );
    }, [availableDocs, searchFilter]);

    // ─── Compile items with resolved doc data ───
    const resolvedItems = useMemo(() => {
        return compileItems.map((item) => {
            if (item.type === 'divider') {
                return { ...item, title: item.label, entityName: '', wordCount: 0, missing: false, docType: 'divider' };
            }
            const doc = docById[item.docId];
            const entity = entityById[item.entityId];
            const contentSource = item.contentSource || 'gatewayforge';
            const hasGwf = hasGwfContent(doc);
            const hasMd = hasMdContent(doc);
            return {
                ...item,
                title: doc?.title || 'Untitled',
                entityName: entity?.name || 'Unknown',
                wordCount: countWords(doc, contentSource),
                missing: !doc || !!doc.deleted_at,
                contentSource,
                hasGwf,
                hasMd,
            };
        });
    }, [compileItems, docById, entityById]);

    // ─── Total word count ───
    const totalWordCount = useMemo(() => {
        return resolvedItems
            .filter((i) => i.included && !i.missing)
            .reduce((sum, i) => sum + i.wordCount, 0);
    }, [resolvedItems]);

    const includedCount = useMemo(() => resolvedItems.filter((i) => i.included).length, [resolvedItems]);

    // ─── Toggle content source for a compile item ───
    const toggleContentSource = useCallback((idx) => {
        setCompileItems((prev) =>
            prev.map((item, i) => {
                if (i !== idx) return item;
                const current = item.contentSource || 'gatewayforge';
                return { ...item, contentSource: current === 'gatewayforge' ? 'markdown' : 'gatewayforge' };
            })
        );
    }, []);

    // ─── Add document to compile list ───
    const addDocument = useCallback((doc) => {
        setCompileItems((prev) => [
            ...prev,
            { docId: doc.id, entityId: doc.parent_id, included: true, breakBefore: globalBreak, contentSource: 'gatewayforge' },
        ]);
    }, [globalBreak]);

    // ─── Add all available documents ───
    const addAll = useCallback(() => {
        const newItems = availableDocs.map(({ doc }) => ({
            docId: doc.id,
            entityId: doc.parent_id,
            included: true,
            breakBefore: globalBreak,
            contentSource: 'gatewayforge',
        }));
        setCompileItems((prev) => [...prev, ...newItems]);
    }, [availableDocs, globalBreak]);

    // ─── Add section divider ───
    const addDivider = useCallback(() => {
        setCompileItems((prev) => [
            ...prev,
            { type: 'divider', id: ID(), label: 'New Section', included: true, breakBefore: 'page' },
        ]);
    }, []);

    // ─── Remove item from compile list ───
    const removeDocument = useCallback((idx) => {
        setCompileItems((prev) => prev.filter((_, i) => i !== idx));
    }, []);

    // ─── Clear all ───
    const clearAll = useCallback(() => {
        setCompileItems([]);
    }, []);

    // ─── Toggle include/exclude ───
    const toggleIncluded = useCallback((idx) => {
        setCompileItems((prev) =>
            prev.map((item, i) => (i === idx ? { ...item, included: !item.included } : item))
        );
    }, []);

    // ─── Update break type for a single item ───
    const setItemBreak = useCallback((idx, breakBefore) => {
        setCompileItems((prev) =>
            prev.map((item, i) => (i === idx ? { ...item, breakBefore } : item))
        );
    }, []);

    // ─── Update divider label ───
    const updateDividerLabel = useCallback((idx, label) => {
        setCompileItems((prev) => prev.map((item, i) => i === idx ? { ...item, label } : item));
    }, []);

    // ─── Apply global break to all items ───
    const applyGlobalBreak = useCallback(
        (breakType) => {
            setGlobalBreak(breakType);
            setCompileItems((prev) => prev.map((i) => ({ ...i, breakBefore: breakType })));
        },
        []
    );

    // ─── Front & Back matter handlers ───
    const addMatterItem = useCallback((section, type) => {
        const def = ALL_MATTER_TYPES.find((m) => m.value === type);
        const data = {};
        for (const f of def?.fields || []) data[f] = '';
        const item = { id: ID(), type, label: def?.label || type, enabled: true, data };
        if (section === 'front') setFrontMatter((prev) => [...prev, item]);
        else setBackMatter((prev) => [...prev, item]);
    }, []);

    const removeMatterItem = useCallback((section, id) => {
        if (section === 'front') setFrontMatter((prev) => prev.filter((m) => m.id !== id));
        else setBackMatter((prev) => prev.filter((m) => m.id !== id));
    }, []);

    const toggleMatterItem = useCallback((section, id) => {
        const updater = (prev) => prev.map((m) => m.id === id ? { ...m, enabled: !m.enabled } : m);
        if (section === 'front') setFrontMatter(updater);
        else setBackMatter(updater);
    }, []);

    const updateMatterField = useCallback((section, id, field, value) => {
        const updater = (prev) => prev.map((m) => m.id === id ? { ...m, data: { ...m.data, [field]: value } } : m);
        if (section === 'front') setFrontMatter(updater);
        else setBackMatter(updater);
    }, []);

    const duplicateMatterItem = useCallback((section, id) => {
        const list = section === 'front' ? frontMatter : backMatter;
        const source = list.find((m) => m.id === id);
        if (!source) return;
        const copy = { ...source, id: ID(), label: `${source.label} (copy)`, data: { ...source.data } };
        const updater = (prev) => {
            const idx = prev.findIndex((m) => m.id === id);
            const next = [...prev];
            next.splice(idx + 1, 0, copy);
            return next;
        };
        if (section === 'front') setFrontMatter(updater);
        else setBackMatter(updater);
    }, [frontMatter, backMatter]);

    const updateMatterLabel = useCallback((section, id, label) => {
        const updater = (prev) => prev.map((m) => m.id === id ? { ...m, label } : m);
        if (section === 'front') setFrontMatter(updater);
        else setBackMatter(updater);
    }, []);

    // ─── Glossary entity handlers ───
    const addGlossaryEntity = useCallback((section, matterId, entityId) => {
        const updater = (prev) => prev.map((m) => {
            if (m.id !== matterId) return m;
            const ids = m.data?.entityIds || [];
            if (ids.includes(entityId)) return m;
            return { ...m, data: { ...m.data, entityIds: [...ids, entityId] } };
        });
        if (section === 'front') setFrontMatter(updater);
        else setBackMatter(updater);
    }, []);

    const removeGlossaryEntity = useCallback((section, matterId, entityId) => {
        const updater = (prev) => prev.map((m) => {
            if (m.id !== matterId) return m;
            return { ...m, data: { ...m.data, entityIds: (m.data?.entityIds || []).filter((id) => id !== entityId) } };
        });
        if (section === 'front') setFrontMatter(updater);
        else setBackMatter(updater);
    }, []);

    const openGlossaryEntityMenu = useCallback((e, section, matterId) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const allEntities = useEntitiesStore.getState().byId;
        const existing = (section === 'front' ? frontMatter : backMatter).find((m) => m.id === matterId)?.data?.entityIds || [];
        const existingSet = new Set(existing);
        const collection = Object.values(allEntities)
            .filter((ent) => ent && !ent.deleted_at && !existingSet.has(ent.id))
            .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
            .map((ent) => ({ label: ent.name, value: ent.id, icon: 'entity' }));
        if (collection.length === 0) return;
        openMenu('glossary-entity-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                closeMenu('glossary-entity-menu');
                addGlossaryEntity(section, matterId, item.value);
            },
        });
    }, [addGlossaryEntity, frontMatter, backMatter]);

    // ─── Matter drag & drop ───
    const onMatterDragStart = useCallback((e, idx, section) => {
        setMatterDrag({ idx, dropIdx: null, section });
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    const onMatterDragOver = useCallback((e, idx, section) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setMatterDrag((prev) => prev.section === section && prev.dropIdx !== idx ? { ...prev, dropIdx: idx } : prev);
    }, []);

    const onMatterDragEnd = useCallback(() => {
        const { idx, dropIdx, section } = matterDrag;
        if (idx != null && dropIdx != null && idx !== dropIdx) {
            const setter = section === 'front' ? setFrontMatter : setBackMatter;
            setter((prev) => {
                const next = [...prev];
                const [moved] = next.splice(idx, 1);
                next.splice(dropIdx, 0, moved);
                return next;
            });
        }
        setMatterDrag({ idx: null, dropIdx: null, section: null });
    }, [matterDrag]);

    const onMatterDragLeave = useCallback(() => {
        setMatterDrag((prev) => ({ ...prev, dropIdx: null }));
    }, []);

    const openMatterTypeMenu = useCallback((e, section) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const types = section === 'front' ? FRONT_MATTER_TYPES : BACK_MATTER_TYPES;
        openMenu('matter-type-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection: types,
            onSelect: (item) => {
                closeMenu('matter-type-menu');
                addMatterItem(section, item.value);
            },
        });
    }, [addMatterItem]);

    // ─── Formatting handlers ───
    const updateFormatting = useCallback((key, value) => {
        setFormatting((prev) => ({ ...prev, [key]: value }));
    }, []);

    const openFormattingMenu = useCallback((e, key, options) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const collection = options.map((o) => typeof o === 'string' ? { label: o, value: o } : o);
        openMenu('formatting-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                closeMenu('formatting-menu');
                updateFormatting(key, item.value);
            },
        });
    }, [updateFormatting]);

    // ─── Preset handlers ───
    const savePreset = useCallback(() => {
        const name = `Preset ${presets.length + 1}`;
        const preset = {
            id: ID(),
            name,
            items: compileItems.map((i) => ({ docId: i.docId, entityId: i.entityId, included: i.included, breakBefore: i.breakBefore, contentSource: i.contentSource || 'gatewayforge' })),
            globalBreak,
            formatting: { ...formatting },
            frontMatter: frontMatter.map((m) => ({ ...m })),
            backMatter: backMatter.map((m) => ({ ...m })),
        };
        setPresets((prev) => [...prev, preset]);
    }, [compileItems, globalBreak, formatting, frontMatter, backMatter, presets.length]);

    const loadPreset = useCallback((preset) => {
        setCompileItems(preset.items || []);
        setGlobalBreak(preset.globalBreak || 'page');
        setFormatting(preset.formatting || { ...DEFAULT_FORMATTING });
        setFrontMatter(preset.frontMatter || []);
        setBackMatter(preset.backMatter || []);
    }, []);

    const deletePreset = useCallback((id) => {
        setPresets((prev) => prev.filter((p) => p.id !== id));
    }, []);

    const openPresetMenu = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;
        const collection = [
            { label: 'Save Current as Preset', icon: 'save', value: '__save__' },
            ...(presets.length > 0 ? [{ label: '─────────', value: '__sep__', disabled: true }] : []),
            ...presets.map((p) => ({ label: p.name, value: p.id, icon: 'document' })),
        ];
        openMenu('preset-menu', {
            type: 'selection-menu',
            position: { x: e.clientX, y: e.clientY },
            collection,
            onSelect: (item) => {
                closeMenu('preset-menu');
                if (item.value === '__save__') {
                    savePreset();
                } else if (item.value !== '__sep__') {
                    const preset = presets.find((p) => p.id === item.value);
                    if (preset) loadPreset(preset);
                }
            },
        });
    }, [presets, savePreset, loadPreset]);

    // ─── Drag & Drop reordering ───
    const onDragStart = useCallback((e, idx) => {
        setDragIdx(idx);
        e.dataTransfer.effectAllowed = 'move';
    }, []);

    const onDragOver = useCallback(
        (e, idx) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (idx !== dropIdx) setDropIdx(idx);
        },
        [dropIdx]
    );

    const onDragEnd = useCallback(() => {
        if (dragIdx != null && dropIdx != null && dragIdx !== dropIdx) {
            setCompileItems((prev) => {
                const next = [...prev];
                const [moved] = next.splice(dragIdx, 1);
                next.splice(dropIdx, 0, moved);
                return next;
            });
        }
        setDragIdx(null);
        setDropIdx(null);
    }, [dragIdx, dropIdx]);

    const onDragLeave = useCallback(() => {
        setDropIdx(null);
    }, []);

    // ─── Export handler ───
    const onExport = useCallback(
        (e) => {
            const openMenu = useMenuStore.getState().openRoot;
            const closeMenu = useMenuStore.getState().closeGroup;

            const includedItems = compileItems.filter((i) => i.included);
            if (includedItems.length === 0) return;

            const exportFormats = [
                { label: 'Word (.docx)', icon: 'document', value: 'docx' },
                { label: 'HTML (.html)', icon: 'document', value: 'html' },
                { label: 'Plain Text (.txt)', icon: 'document', value: 'txt' },
                { label: 'Markdown (.md)', icon: 'document', value: 'md' },
            ];

            openMenu('compile-export-menu', {
                type: 'selection-menu',
                position: { x: e.clientX, y: e.clientY },
                collection: exportFormats,
                onSelect: async (item) => {
                    closeMenu('compile-export-menu');
                    const activeFormatting = {};
                    if (formatting.fontFamily !== 'Default') activeFormatting.fontFamily = formatting.fontFamily;
                    if (formatting.fontSize !== 'Default') activeFormatting.fontSize = formatting.fontSize;
                    if (formatting.lineSpacing !== 'default') activeFormatting.lineSpacing = formatting.lineSpacing;
                    if (formatting.paragraphIndent !== 'default') activeFormatting.paragraphIndent = formatting.paragraphIndent;
                    if (formatting.textAlign !== 'default') activeFormatting.textAlign = formatting.textAlign;
                    if (formatting.pageMargin !== 'default') activeFormatting.pageMargin = formatting.pageMargin;
                    if (formatting.sceneBreakStyle !== 'default') activeFormatting.sceneBreakStyle = formatting.sceneBreakStyle;
                    if (formatting.chapterNumbering !== 'none') activeFormatting.chapterNumbering = formatting.chapterNumbering;
                    if (formatting.pageSize !== 'default') activeFormatting.pageSize = formatting.pageSize;
                    if (formatting.mentions !== 'display-text') activeFormatting.mentions = formatting.mentions;
                    if (formatting.tags !== 'remove') activeFormatting.tags = formatting.tags;

                    const payload = {
                        title: compileTitle,
                        items: includedItems.map((i) => {
                            if (i.type === 'divider') return { type: 'divider', label: i.label, breakBefore: i.breakBefore };
                            return { docId: i.docId, breakBefore: i.breakBefore, contentSource: i.contentSource || 'gatewayforge' };
                        }),
                        formatting: Object.keys(activeFormatting).length > 0 ? activeFormatting : undefined,
                        frontMatter: frontMatter.filter((m) => m.enabled).map((m) => ({ type: m.type, label: m.label, data: m.data })),
                        backMatter: backMatter.filter((m) => m.enabled).map((m) => ({ type: m.type, label: m.label, data: m.data })),
                    };
                    await window.api.export.compileDocuments(payload, item.value);
                },
            });
        },
        [compileItems, compileTitle, formatting, frontMatter, backMatter]
    );

    // ─── Expose export handler to toolbar via ref ───
    useEffect(() => {
        if (compileExportRef) compileExportRef.current = { onExport, includedCount };
    }, [compileExportRef, onExport, includedCount]);

    // ─── Break selector menu ───
    const openBreakMenu = useCallback(
        (e, idx) => {
            const openMenu = useMenuStore.getState().openRoot;
            const closeMenu = useMenuStore.getState().closeGroup;

            openMenu('break-select-menu', {
                type: 'selection-menu',
                position: { x: e.clientX, y: e.clientY },
                collection: BREAK_OPTIONS,
                onSelect: (item) => {
                    closeMenu('break-select-menu');
                    if (idx != null) {
                        setItemBreak(idx, item.value);
                    } else {
                        applyGlobalBreak(item.value);
                    }
                },
            });
        },
        [setItemBreak, applyGlobalBreak]
    );

    // ─── Render ───
    const panelBg = useMemo(() => ({ background: colors?.bg1}), [colors?.bg1]);



    if (!entityId) {
        return (
            <Column style={{ flexGrow: 1, overflow: 'hidden' }}>
                <Column style={{ margin: 'auto', alignItems: 'center', gap: 10 }}>
                    <Icon value='add' label='New Manuscript' size='2em'
                        style={{ borderRadius: 5, padding: '5px 10px' }}
                        bg={colors?.bg2} hvBg={colors?.bg3}
                        onClick={onCreateManuscript} />
                </Column>
            </Column>
        );
    }

    return (
        <Column style={containerStyle}>
            <Row style={bodyStyle}>


                {/* ──── Right panel: Settings ──── */}
                <Column style={{ minWidth: 250, overflow: 'hidden auto', padding: '8px 0px 2px 0px', gap: 5, scrollbarWidth: 'thin' }}>
                    {/* Content Options */}
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5 }}>
                        <b>Content Options</b>
                    </Row>
                    <Column style={{ ...panelBg, padding: 8, gap: 2, fontSize: '0.9em', background: null,  }}>
                        <FormattingRow label="Mentions" value={MENTION_OPTIONS.find((s) => s.value === formatting.mentions)?.label || 'Display Text'} colors={colors}
                            onClick={(e) => openFormattingMenu(e, 'mentions', MENTION_OPTIONS)} />
                        <FormattingRow label="Tags" value={TAG_OPTIONS.find((s) => s.value === formatting.tags)?.label || 'Remove'} colors={colors}
                            onClick={(e) => openFormattingMenu(e, 'tags', TAG_OPTIONS)} />
                    </Column>

                    {/* Formatting overrides */}
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5, cursor: 'pointer' }}
                        onClick={() => setShowFormatting((v) => !v)}>
                        <Icon value={showFormatting ? 'down' : 'right'} size="1em" color={colors?.text_dark} />
                        <b>Formatting Overrides</b>
                    </Row>
                    {showFormatting && (
                        <Column style={{ ...panelBg, padding: 8, gap: 2, fontSize: '0.9em' }}>
                            <FormattingRow label="Font" value={formatting.fontFamily} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'fontFamily', FONT_OPTIONS)} />
                            <FormattingRow label="Size" value={formatting.fontSize} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'fontSize', SIZE_OPTIONS)} />
                            <FormattingRow label="Spacing" value={SPACING_OPTIONS.find((s) => s.value === formatting.lineSpacing)?.label || 'Default'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'lineSpacing', SPACING_OPTIONS)} />
                            <FormattingRow label="Indent" value={INDENT_OPTIONS.find((s) => s.value === formatting.paragraphIndent)?.label || 'Default'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'paragraphIndent', INDENT_OPTIONS)} />
                            <FormattingRow label="Align" value={ALIGN_OPTIONS.find((s) => s.value === formatting.textAlign)?.label || 'Default'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'textAlign', ALIGN_OPTIONS)} />
                            <FormattingRow label="Margin" value={MARGIN_OPTIONS.find((s) => s.value === formatting.pageMargin)?.label || 'Default'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'pageMargin', MARGIN_OPTIONS)} />
                            <FormattingRow label="Page" value={PAGE_SIZE_OPTIONS.find((s) => s.value === formatting.pageSize)?.label || 'Default'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'pageSize', PAGE_SIZE_OPTIONS)} />
                            <FormattingRow label="Scene" value={SCENE_BREAK_OPTIONS.find((s) => s.value === formatting.sceneBreakStyle)?.label || 'Default (***)'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'sceneBreakStyle', SCENE_BREAK_OPTIONS)} />
                            <FormattingRow label="Chapters" value={CHAPTER_NUMBER_OPTIONS.find((s) => s.value === formatting.chapterNumbering)?.label || 'None'} colors={colors}
                                onClick={(e) => openFormattingMenu(e, 'chapterNumbering', CHAPTER_NUMBER_OPTIONS)} />
                        </Column>
                    )}

                    {/* Front Matter */}
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5, cursor: 'pointer' }}
                        onClick={() => setShowFrontMatter((v) => !v)}>
                        <Icon value={showFrontMatter ? 'down' : 'right'} size="1em" color={colors?.text_dark} />
                        <b>Front Matter</b>
                        {frontMatter.length > 0 && (
                            <span style={{ fontSize: '1em', opacity: 0.6 }}>({frontMatter.length})</span>
                        )}
                        <GSpacer />
                        <Icon value="add" size="1em" style={{ padding: '2px 5px', borderRadius: 3 }}
                            hvBg={colors?.bg3} onClick={(e) => { e.stopPropagation(); openMatterTypeMenu(e, 'front'); }} />
                    </Row>
                    {showFrontMatter && frontMatter.length > 0 && (
                        <Column style={{ ...panelBg, gap: 0 }}>
                            {frontMatter.map((m, idx) => (
                                <MatterItemRow key={m.id} item={m} index={idx} section="front" colors={colors}
                                    isDragging={matterDrag.section === 'front' && matterDrag.idx === idx}
                                    isDropTarget={matterDrag.section === 'front' && matterDrag.dropIdx === idx}
                                    onToggle={toggleMatterItem} onRemove={removeMatterItem}
                                    onUpdateField={updateMatterField} onDuplicate={duplicateMatterItem}
                                    onUpdateLabel={updateMatterLabel}
                                    onAddGlossaryEntity={openGlossaryEntityMenu}
                                    onRemoveGlossaryEntity={removeGlossaryEntity}
                                    entityById={entityById}
                                    onDragStart={onMatterDragStart} onDragOver={onMatterDragOver}
                                    onDragEnd={onMatterDragEnd} onDragLeave={onMatterDragLeave} 
                                    isLast={idx === frontMatter.length - 1}
                                    />
                            ))}
                        </Column>
                    )}
                    {showFrontMatter && frontMatter.length === 0 && (
                        <Row style={{ padding: '4px 8px', fontSize: '0.8em', color: colors?.text_dark }}>
                            <i>No front matter added</i>
                        </Row>
                    )}

                    {/* Back Matter */}
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5, cursor: 'pointer' }}
                        onClick={() => setShowBackMatter((v) => !v)}>
                        <Icon value={showBackMatter ? 'down' : 'right'} size="1em" color={colors?.text_dark} />
                        <b>Back Matter</b>
                        {backMatter.length > 0 && (
                            <span style={{ fontSize: '1em', opacity: 0.6 }}>({backMatter.length})</span>
                        )}
                        <GSpacer />
                        <Icon value="add" size="1em" style={{ padding: '2px 5px', borderRadius: 3 }}
                            hvBg={colors?.bg3} onClick={(e) => { e.stopPropagation(); openMatterTypeMenu(e, 'back'); }} />
                    </Row>
                    {showBackMatter && backMatter.length > 0 && (
                        <Column style={{ ...panelBg, gap: 0 }}>
                            {backMatter.map((m, idx) => (
                                <MatterItemRow key={m.id} item={m} index={idx} section="back" colors={colors}
                                    isDragging={matterDrag.section === 'back' && matterDrag.idx === idx}
                                    isDropTarget={matterDrag.section === 'back' && matterDrag.dropIdx === idx}
                                    onToggle={toggleMatterItem} onRemove={removeMatterItem}
                                    onUpdateField={updateMatterField} onDuplicate={duplicateMatterItem}
                                    onUpdateLabel={updateMatterLabel}
                                    onAddGlossaryEntity={openGlossaryEntityMenu}
                                    onRemoveGlossaryEntity={removeGlossaryEntity}
                                    entityById={entityById}
                                    onDragStart={onMatterDragStart} onDragOver={onMatterDragOver}
                                    onDragEnd={onMatterDragEnd} onDragLeave={onMatterDragLeave} 
                                    isLast={idx === backMatter.length - 1}
                                    />
                            ))}
                        </Column>
                    )}
                    {showBackMatter && backMatter.length === 0 && (
                        <Row style={{ padding: '4px 8px', fontSize: '0.8em', color: colors?.text_dark }}>
                            <i>No back matter added</i>
                        </Row>
                    )}

                    {/* Presets */}
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5 }}>
                        <span>Presets</span>
                        <GSpacer />
                        <Icon value="add" label="Save / Load" size="1em" style={{ padding: '2px 6px', borderRadius: 4 }}
                            hvBg={colors?.bg3} onClick={openPresetMenu} />
                    </Row>
                    {presets.length > 0 && (
                        <Column style={{ ...panelBg, gap: 0, overflow: 'hidden', flexShrink: 0 }}>
                            {presets.map((p, idx) => (
                                <PresetRow key={p.id} preset={p} colors={colors} onLoad={loadPreset} onDelete={deletePreset} isLast={idx === presets.length - 1} />
                            ))}
                        </Column>
                    )}
                </Column>



                {/* ──── Left panel: Document picker ──── */}
                <Column style={{ width: '30%', minWidth: 180, overflow: 'hidden', padding: '8px 0px 2px 0px', gap: 5 }}>
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5 }}>
                        <span>Available Documents</span>
                        <GSpacer />
                        <Icon value="add" label="Add All" size="1em" style={{ padding: '2px 6px', borderRadius: 4 }}
                            hvBg={colors?.bg3} onClick={addAll} />
                    </Row>
                    <Input
                        type="text"
                        placeholder="Search documents..."
                        value={searchFilter}
                        onChange={(newVal) => setSearchFilter(newVal)}
                        style={{
                            background: colors?.bg2,
                            color: colors?.text,
                            border: 'none',
                            padding: '4px 8px',
                            fontSize: '0.85em',
                            outline: 'none',
                        }}
                    />
                    <Column style={{ ...panelStyle, ...panelBg }}>
                        {filteredDocs.map(({ doc, entityName }) => (
                            <AvailableDocRow
                                key={doc.id}
                                doc={doc}
                                entityName={entityName}
                                colors={colors}
                                onAdd={addDocument}
                            />
                        ))}
                        {filteredDocs.length === 0 && (
                            <Row style={{ padding: 12, color: colors?.text_dark, fontSize: '0.85em', justifyContent: 'center' }}>
                                <i>{searchFilter ? 'No matching documents' : 'No documents available'}</i>
                            </Row>
                        )}
                    </Column>
                </Column>

                {/* ──── Center panel: Compile list ──── */}
                <Column style={{ flexGrow: 1, overflow: 'hidden', padding: '8px 0px 2px 0px', gap: 5 }}>
                    <Row style={{ fontSize: '0.85em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5 }}>
                        <Input
                            type="text"
                            value={compileTitle}
                            onChange={(newVal) => setCompileTitle(newVal)}
                            style={{
                                background: 'transparent',
                                color: colors?.text,
                                border: 'none',
                                fontWeight: 600,
                                fontSize: '1.1em',
                                outline: 'none',
                                flexGrow: 1,
                                minWidth: 0,
                            }}
                        />
                        <GSpacer />
                        <span style={{ fontSize: '0.9em', opacity: 0.7 }}>
                            {includedCount} doc{includedCount !== 1 ? 's' : ''} · {totalWordCount.toLocaleString()} words
                        </span>
                    </Row>

                    {/* Global break control */}
                    <Row style={{ fontSize: '0.8em', color: colors?.text_dark, padding: '0 4px', alignItems: 'center', gap: 5 }}>
                        <span>Break between documents:</span>
                        <Icon
                            value="down"
                            label={BREAK_OPTIONS.find((b) => b.value === globalBreak)?.label || 'Page Break'}
                            flip={true}
                            style={{ padding: '2px 6px', borderRadius: 4, fontSize: '0.95em' }}
                            hvBg={colors?.bg3}
                            onClick={(e) => openBreakMenu(e, null)}
                        />
                        <GSpacer />
                        <Icon value="divider" label="Add Section" size="1em" style={{ padding: '2px 6px', borderRadius: 4 }}
                            hvBg={colors?.bg3} onClick={addDivider} />
                        <Icon value="delete" label="Clear All" size="1em" style={{ padding: '2px 6px', borderRadius: 4 }}
                            hvBg={colors?.bg3} color={compileItems.length > 0 ? colors?.red : colors?.bg3}
                            onClick={clearAll} />
                    </Row>

                    <Column style={{ ...panelStyle, ...panelBg }}>
                        {/* Main compile items */}
                        {(() => {
                            let docNum = 0;
                            return resolvedItems.map((item, idx) => {
                                if (item.type === 'divider') {
                                    return (
                                        <DividerItemRow
                                            key={item.id}
                                            item={item}
                                            index={idx}
                                            colors={colors}
                                            isDragging={dragIdx === idx}
                                            isDropTarget={dropIdx === idx}
                                            onToggle={toggleIncluded}
                                            onRemove={removeDocument}
                                            onUpdateLabel={updateDividerLabel}
                                            onDragStart={onDragStart}
                                            onDragOver={onDragOver}
                                            onDragEnd={onDragEnd}
                                            onDragLeave={onDragLeave}
                                            openBreakMenu={openBreakMenu}
                                        />
                                    );
                                }
                                docNum++;
                                return (
                                    <CompileItemRow
                                        key={`${item.docId}-${idx}`}
                                        item={item}
                                        index={idx}
                                        docNumber={docNum}
                                        colors={colors}
                                        isDragging={dragIdx === idx}
                                        isDropTarget={dropIdx === idx}
                                        onToggle={toggleIncluded}
                                        onRemove={removeDocument}
                                        onToggleSource={toggleContentSource}
                                        onDragStart={onDragStart}
                                        onDragOver={onDragOver}
                                        onDragEnd={onDragEnd}
                                        onDragLeave={onDragLeave}
                                        openBreakMenu={openBreakMenu}
                                    />
                                );
                            });
                        })()}
                        {resolvedItems.length === 0 && (
                            <Column style={{ padding: 30, alignItems: 'center', gap: 8, color: colors?.text_dark }}>
                                <Icon value="document" size="2em" color={colors?.bg3} />
                                <span style={{ fontSize: '0.9em' }}>Add documents from the left panel to build your manuscript</span>
                            </Column>
                        )}
                    </Column>
                </Column>

                
            </Row>
        </Column>
    );
};



// ─── Content source toggle (GWF / MD) ───
const ContentSourceToggle = ({ contentSource, onToggle, colors }) => {
    const isGwf = contentSource !== 'markdown';
    return (
        <Row style={{ width: 50, height: 20, borderRadius: 4, background: colors?.bg, fontSize: '0.7em', overflow: 'hidden', flexShrink: 0, cursor: 'pointer' }}
            onClick={(e) => { e.stopPropagation(); onToggle(); }}>
            <Row className='transition' style={{ width: 25, height: 20, justifyContent: 'center', alignItems: 'center', background: isGwf ? colors?.bg3 : 'transparent', color: isGwf ? colors?.green : colors?.bg3, fontWeight: 500 }}>
                GWF
            </Row>
            <Row className='transition' style={{ width: 25, height: 20, justifyContent: 'center', alignItems: 'center', background: !isGwf ? colors?.bg3 : 'transparent', color: !isGwf ? colors?.blue : colors?.bg3, fontWeight: 500 }}>
                MD
            </Row>
        </Row>
    );
};

// ─── Available document row (left panel) ───
const AvailableDocRow = ({ doc, entityName, colors, onAdd }) => {
    const [hover, setHover] = useState(false);
    const hasGwf = hasGwfContent(doc);
    const hasMd = hasMdContent(doc);
    const gwfWords = hasGwf ? countWords(doc, 'gatewayforge') : 0;
    const mdWords = hasMd ? countWords(doc, 'markdown') : 0;

    const wordLabel = (hasGwf && hasMd)
        ? `${gwfWords.toLocaleString()} gwf · ${mdWords.toLocaleString()} md`
        : `${(gwfWords || mdWords).toLocaleString()} words`;

    return (
        <Row
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            style={{
                padding: '5px 8px',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
                fontSize: '0.85em',
                borderBottom: `1px solid ${colors?.bg}`,
                background: hover ? colors?.bg2 : 'transparent',
            }}
            onClick={() => onAdd(doc)}
        >
            <Icon value="document" size="1.2em" color={colors?.text_dark} fillOnHover={true} selected={hover} />
            <Column style={{ flexGrow: 1, overflow: 'hidden', gap: 1 }}>
                <Row style={{ alignItems: 'center', gap: 4 }}>
                    <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', color: colors?.text }}>
                        {doc.title || 'Untitled'}
                    </span>
                    {hasGwf && (
                        <span style={{
                            fontSize: '0.65em',
                            padding: '1px 3px',
                            borderRadius: 2,
                            backgroundColor: colors?.green,
                            color: colors?.bg,
                            fontWeight: 500,
                            flexShrink: 0
                        }}>
                            GWF
                        </span>
                    )}
                    {hasMd && (
                        <span style={{
                            fontSize: '0.65em',
                            padding: '1px 3px',
                            borderRadius: 2,
                            backgroundColor: colors?.blue,
                            color: colors?.bg,
                            fontWeight: 500,
                            flexShrink: 0
                        }}>
                            MD
                        </span>
                    )}
                </Row>
                <span style={{ fontSize: '0.8em', fontStyle: 'italic', color: colors?.text_dark, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {entityName} • {wordLabel}
                </span>
            </Column>
            <Icon value="add" size="1.2em" style={{ padding: 2, borderRadius: 3, flexShrink: 0 }} bg={colors?.bg2} hvBg={colors?.bg3} selected={hover} />
        </Row>
    );
};

// ─── Compile list item row (right panel) ───
const CompileItemRow = ({
    item,
    index,
    docNumber,
    colors,
    isDragging,
    isDropTarget,
    onToggle,
    onRemove,
    onToggleSource,
    onDragStart,
    onDragOver,
    onDragEnd,
    onDragLeave,
    openBreakMenu,
}) => {
    const breakLabel = BREAK_OPTIONS.find((b) => b.value === item.breakBefore)?.label || 'Page Break';
    const showSourceToggle = item.hasGwf && item.hasMd;

    return (
        <Column
            draggable
            onDragStart={(e) => onDragStart(e, index)}
            onDragOver={(e) => onDragOver(e, index)}
            onDragEnd={onDragEnd}
            onDragLeave={onDragLeave}
            style={{
                opacity: isDragging ? 0.4 : item.included ? 1 : 0.5,
                borderBottom: `2px solid ${colors?.bg}`,
                borderTop: isDropTarget ? `2px solid ${colors?.blue}` : null,
                transition: 'opacity 0.15s',
            }}
        >
            {/* Break indicator (shown for items after the first) */}
            {index > 0 && item.included && (
                <Row
                    style={{
                        fontSize: '0.7em',
                        color: colors?.text_dark,
                        padding: '1px 8px',
                        gap: 4,
                        alignItems: 'center',
                        cursor: 'pointer',
                        background: colors?.bg2,
                    }}
                    onClick={(e) => openBreakMenu(e, index)}
                >
                    <Icon value="divider" size="1em" color={colors?.text_dark} />
                    <span>{breakLabel}</span>
                </Row>
            )}

            <Row
                style={{
                    padding: '6px 8px',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'grab',
                    fontSize: '0.85em',
                }}
            >
                <Icon value="move" size="1.2em" color={colors?.bg3} style={{ cursor: 'grab', flexShrink: 0 }} />

                <span style={{ fontWeight: 500, width: 15, color: colors?.text_dark, fontSize: '0.85em', flexShrink: 0 }}>
                    {docNumber}.
                </span>



                <ToggleInput
                    value={item.included}
                    onToggle={() => onToggle(index)}
                    colors={colors}
                />

                {showSourceToggle && (
                    <ContentSourceToggle
                        contentSource={item.contentSource}
                        onToggle={() => onToggleSource(index)}
                        colors={colors}
                    />
                )}

                <Column style={{ flexGrow: 1, overflow: 'hidden', gap: 1, marginLeft: 5 }}>
                    <Row style={{ alignItems: 'center', gap: 6 }}>
                        <span style={{
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            textDecoration: item.missing ? 'line-through' : 'none',
                            color: colors?.text
                        }}>
                            {item.title}
                        </span>
                        {!showSourceToggle && (
                            <span style={{
                                fontSize: '0.7em',
                                padding: '1px 4px',
                                borderRadius: 3,
                                backgroundColor: item.contentSource === 'markdown' ? colors?.blue : colors?.green,
                                color: colors?.bg,
                                fontWeight: 500,
                                flexShrink: 0,
                            }}>
                                {item.contentSource === 'markdown' ? 'MD' : 'GWF'}
                            </span>
                        )}
                    </Row>
                    <span style={{ fontSize: '0.8em', color: colors?.text_dark, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {item.entityName}
                    </span>
                </Column>

                <span style={{ fontSize: '0.95em', color: colors?.text_dark, flexShrink: 0 }}>
                    {item.wordCount.toLocaleString()} words
                </span>

                <Icon
                    value="close"
                    size="1.2em"
                    style={{ padding: 2, borderRadius: 3, flexShrink: 0 }}
                    bg={colors?.bg2}
                    hvBg={colors?.bg3}
                    color={colors?.red}
                    onClick={(e) => { e.stopPropagation(); onRemove(index); }}
                />
            </Row>
        </Column>
    );
};

// ─── Section divider row (compile list) ───
const DividerItemRow = ({ item, index, colors, isDragging, isDropTarget, onToggle, onRemove, onUpdateLabel, onDragStart, onDragOver, onDragEnd, onDragLeave, openBreakMenu }) => {
    const breakLabel = BREAK_OPTIONS.find((b) => b.value === item.breakBefore)?.label || 'Page Break';
    return (
        <Column
            draggable
            onDragStart={(e) => onDragStart(e, index)}
            onDragOver={(e) => onDragOver(e, index)}
            onDragEnd={onDragEnd}
            onDragLeave={onDragLeave}
            style={{
                opacity: isDragging ? 0.4 : item.included ? 1 : 0.5,
                borderBottom: `2px solid ${colors?.bg}`,
                borderTop: isDropTarget ? `2px solid ${colors?.blue}` : null,
                transition: 'opacity 0.15s',
            }}
        >
            {index > 0 && item.included && (
                <Row
                    style={{ fontSize: '0.7em', color: colors?.text_dark, padding: '1px 8px', gap: 4, alignItems: 'center', cursor: 'pointer', background: colors?.bg2 }}
                    onClick={(e) => openBreakMenu(e, index)}
                >
                    <Icon value="divider" size="1em" color={colors?.text_dark} />
                    <span>{breakLabel}</span>
                </Row>
            )}
            <Row style={{ padding: '6px 8px', alignItems: 'center', gap: 6, cursor: 'grab', fontSize: '0.85em', background: colors?.bg2 }}>
                <Icon value="move" size="1.2em" color={colors?.bg3} style={{ cursor: 'grab', flexShrink: 0 }} />
                <ToggleInput value={item.included} onToggle={() => onToggle(index)} colors={colors} />
                <Input
                    value={item.label}
                    onBlur={(newVal) => onUpdateLabel(index, newVal)}
                    style={{ background: 'transparent', border: 'none', color: colors?.text, fontWeight: 600, fontStyle: 'italic', flexGrow: 1, minWidth: 0, outline: 'none' }}
                />
                <Icon value="close" size="1.2em" style={{ padding: 2, borderRadius: 3, flexShrink: 0 }}
                    bg={colors?.bg2} hvBg={colors?.bg3} color={colors?.red}
                    onClick={(e) => { e.stopPropagation(); onRemove(index); }} />
            </Row>
        </Column>
    );
};

// ─── Utility: estimate word count from doc sections ───
function hasGwfContent(doc) {
    return doc?.sections?.some(s => s.content || s.items?.some(i => i.content)) || false;
}

function hasMdContent(doc) {
    return !!(doc?.markdown?.trim());
}

function countWords(doc, contentSource) {
    if (!doc) return 0;
    
    // Use contentSource param if provided, otherwise fall back to doc.editor_type
    const source = contentSource || doc.editor_type || 'gatewayforge';
    
    // Handle markdown content
    if (source === 'markdown') {
        const markdown = doc.markdown || '';
        if (!markdown.trim()) return 0;
        
        // Strip markdown formatting and count words
        const plainText = markdown
            .replace(/#{1,6}\s+/g, '')           // Remove headers
            .replace(/\*\*(.*?)\*\*/g, '$1')     // Remove bold
            .replace(/\*(.*?)\*/g, '$1')         // Remove italic
            .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1') // Remove links, keep text
            .replace(/`([^`]+)`/g, '$1')         // Remove inline code
            .replace(/^[-*+]\s+/gm, '')          // Remove list bullets
            .replace(/\n+/g, ' ')                // Replace newlines with spaces
            .trim();
        
        return plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
    }
    
    // Handle gatewayforge content
    if (!doc?.sections) return 0;
    let text = '';
    for (const section of doc.sections) {
        if (section.content) {
            text += ' ' + stripHtml(section.content);
        }
        if (section.items) {
            for (const item of section.items) {
                if (item.content) text += ' ' + stripHtml(item.content);
            }
        }
    }
    return text.trim().split(/\s+/).filter(Boolean).length;
}

function stripHtml(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>');
}

// ─── Formatting row (settings panel) ───
const FormattingRow = ({ label, value, colors, onClick }) => (
    <Row style={{ alignItems: 'center', gap: 5, padding: '2px 0', justifyContent: 'space-between' }}>
        <span style={{ color: colors?.text_dark, width: 55, flexShrink: 0 }}>{label}</span>
        <Icon
            value="down"
            label={value}
            flip={true}
            style={{ padding: '2px 6px', borderRadius: 4, fontSize: '0.95em',  minWidth: 0 }}
            bg={colors?.bg2}
            hvBg={colors?.bg3}
            onClick={onClick}
        />
    </Row>
);

// ─── Preset row ───
const PresetRow = ({ preset, colors, onLoad, onDelete, isLast }) => {
    const [hover, setHover] = useState(false);
    return (
        <Row
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            style={{
                padding: '4px 8px',
                alignItems: 'center',
                gap: 5,
                fontSize: '0.85em',
                borderBottom: !isLast && `1px solid ${colors?.bg}`,
                background: hover ? colors?.bg2 : 'transparent',
                cursor: 'pointer',
            }}
            onClick={() => onLoad(preset)}
        >
            <Icon value="template" size="1em" color={colors?.text_dark} />
            <span style={{ flexGrow: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                {preset.name}
            </span>
            <Icon value="options" size="1em" style={{ padding: 2, borderRadius: 3, flexShrink: 0 }}
                hvBg={colors?.bg3} color={colors?.text_dark}
                onClick={(e) => {
                    e.stopPropagation();
                    const openMenu = useMenuStore.getState().openRoot;
                    const closeMenu = useMenuStore.getState().closeGroup;
                    openMenu('preset-options-menu', {
                        type: 'selection-menu',
                        position: { x: e.clientX, y: e.clientY },
                        collection: [
                            { label: 'Delete Preset', value: 'delete', icon: 'delete', color: colors?.red },
                        ],
                        onSelect: (item) => {
                            closeMenu('preset-options-menu');
                            if (item.value === 'delete') onDelete(preset.id);
                        },
                    });
                }} />
        </Row>
    );
};

// ─── Matter item row (configurable content with drag & drop) ───
const MatterItemRow = ({
    item, index, section, colors, isDragging, isDropTarget,
    onToggle, onRemove, onUpdateField, onDuplicate, onUpdateLabel,
    onAddGlossaryEntity, onRemoveGlossaryEntity, entityById,
    onDragStart, onDragOver, onDragEnd, onDragLeave, isLast
}) => {
    const [expanded, setExpanded] = useState(false);
    const [editingLabel, setEditingLabel] = useState(false);
    const def = ALL_MATTER_TYPES.find((m) => m.value === item.type);
    const fields = def?.fields || [];
    const isToc = item.type === 'toc';
    const isGlossary = item.type === 'glossary';
    const hasExpandable = fields.length > 0 || isGlossary;

    return (
        <Column
            draggable
            onDragStart={(e) => onDragStart(e, index, section)}
            onDragOver={(e) => onDragOver(e, index, section)}
            onDragEnd={onDragEnd}
            onDragLeave={onDragLeave}
            style={{
                borderBottom: !isLast && `1px solid ${colors?.bg}`,
                borderTop: isDropTarget ? `2px solid ${colors?.blue}` : '2px solid transparent',
                opacity: isDragging ? 0.4 : 1,
                transition: 'opacity 0.15s',
            }}
        >
            <Row style={{ padding: '5px 8px', alignItems: 'center', gap: 4, fontSize: '0.85em' }}>
                <Icon value="move" size="1em" color={colors?.bg3} style={{ cursor: 'grab', flexShrink: 0 }} />

                <ToggleInput value={item.enabled} onToggle={() => onToggle(section, item.id)} colors={colors} />

                {editingLabel ? (
                    <Input
                        autoFocus
                        type="text"
                        value={item.label}
                        onChange={(newVal) => onUpdateLabel(section, item.id, newVal)}
                        onBlur={() => setEditingLabel(false)}
                        onKeyDown={(e) => { if (e.key === 'Enter') setEditingLabel(false); }}
                        style={{
                            background: colors?.bg2,
                            color: colors?.text,
                            border: 'none',
                            borderRadius: 3,
                            padding: '1px 4px',
                            fontSize: 'inherit',
                            outline: 'none',
                            flexGrow: 1,
                            minWidth: 0,
                        }}
                    />
                ) : (
                    <span
                        onContextMenu={() => setEditingLabel(true)}
                        style={{ flexGrow: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', opacity: item.enabled ? 1 : 0.5, cursor: 'default', marginLeft: 5 }}
                        title="Right-click to rename"
                    >
                        {item.label}
                    </span>
                )}

                {(isToc) && (
                    <span style={{ fontSize: '0.85em', color: colors?.text_dark, fontStyle: 'italic', flexShrink: 0, marginRight: 5 }}>auto</span>
                )}

                {hasExpandable && (
                    <Icon value={expanded ? 'up' : 'down'} size="1em" style={{ padding: 1, borderRadius: 3, flexShrink: 0 }}
                        hvBg={colors?.bg3} onClick={() => setExpanded((v) => !v)} />
                )}

                <Icon value="copy" size="1em" style={{ padding: 1, borderRadius: 3, flexShrink: 0 }}
                    hvBg={colors?.bg3} color={colors?.text_dark}
                    onClick={() => onDuplicate(section, item.id)}
                    title="Duplicate" />

                <Icon value="close" size="1em" style={{ padding: 1, borderRadius: 3, flexShrink: 0 }}
                    hvBg={colors?.bg3} color={colors?.red}
                    onClick={() => onRemove(section, item.id)} />
            </Row>
            {expanded && hasExpandable && (
                <Column style={{ padding: '4px 12px 8px', gap: 5 }}>
                    {fields.map((field) => (
                        <Column key={field} style={{ gap: 2 }}>
                            <span style={{ fontSize: '0.75em', color: colors?.text_dark, textTransform: 'capitalize' }}>{field}</span>
                            {field === 'text' ? (
                                <textarea
                                    value={item.data?.[field] || ''}
                                    onChange={(e) => onUpdateField(section, item.id, field, e.target.value)}
                                    rows={3}
                                    style={{
                                        background: colors?.bg2,
                                        color: colors?.text,
                                        border: 'none',
                                        borderRadius: 4,
                                        padding: '4px 8px',
                                        fontSize: '0.85em',
                                        resize: 'vertical',
                                        outline: 'none',
                                        fontFamily: 'inherit',
                                    }}
                                />
                            ) : (
                                <input
                                    type="text"
                                    value={item.data?.[field] || ''}
                                    onChange={(e) => onUpdateField(section, item.id, field, e.target.value)}
                                    style={{
                                        background: colors?.bg2,
                                        color: colors?.text,
                                        border: 'none',
                                        borderRadius: 4,
                                        padding: '4px 8px',
                                        fontSize: '0.85em',
                                        outline: 'none',
                                    }}
                                />
                            )}
                        </Column>
                    ))}
                    {isGlossary && (
                        <Column style={{ gap: 4 }}>
                            <span style={{ fontSize: '0.75em', color: colors?.text_dark }}>Mentioned entities are included automatically.</span>
                            <Row style={{ fontSize: '0.75em', color: colors?.text_dark, alignItems: 'center', gap: 4 }}>
                                <span>Additional Entities</span>
                                <GSpacer />
                                <Icon value="add" size="1em" style={{ padding: '1px 4px', borderRadius: 3 }}
                                    hvBg={colors?.bg3}
                                    onClick={(e) => { e.stopPropagation(); onAddGlossaryEntity(e, section, item.id); }}
                                    title="Add entity" />
                            </Row>
                            {(item.data?.entityIds || []).map((eid) => {
                                const ent = entityById?.[eid];
                                if (!ent) return null;
                                return (
                                    <Row key={eid} style={{ padding: '2px 4px', alignItems: 'center', gap: 4, fontSize: '0.8em', background: colors?.bg2, borderRadius: 3 }}>
                                        <span style={{ flexGrow: 1, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{ent.name}</span>
                                        <Icon value="close" size="1em" style={{ padding: 1, borderRadius: 3, flexShrink: 0 }}
                                            hvBg={colors?.bg3} color={colors?.red}
                                            onClick={() => onRemoveGlossaryEntity(section, item.id, eid)} />
                                    </Row>
                                );
                            })}
                        </Column>
                    )}
                </Column>
            )}
        </Column>
    );
};


