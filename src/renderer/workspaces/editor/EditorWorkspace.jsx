import { use, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { Column, Icon, Row } from "../../common/dom";
import { useStateStore } from "../../stores/useStateStore";
import { EditorToolbar } from "./EditorToolbar";
import { useEntitiesStore } from "../../stores/useEntitiesStore";
import { useDocumentsStore } from "../../stores/useDocumentsStore";
import { useCreateDocument } from "../../utils/hooks/useCreation";
import { useMenuStore } from "../../stores/useMenuStore";
import { EditorSections } from "./EditorSections";
import { useDeleteSection, useInsertSection, useSplitSection, useUpdateSection } from "./utils/hooks";
import { useMoveSection } from "./utils/hooks";
import { useGetEntityColor } from "../../utils/hooks/useColorManagement";
import { useMentionResolver, useMentionsOnSectionsChange, useSyncMentionNames, insertMentionMarkerAtCaret, getMarkerRect, replaceMarkerWithMention, removeAllMentionMarkers } from "./utils/mention";
import { useHistory } from "../../utils/history";
import { NavigationBar } from "./NavigationBar";
import { useEditorFormatting } from "./utils/useEditorFormatting";
import { ID } from "../../utils/helpers";
import { motion } from 'motion/react';
import { CompileView } from "./CompileView";
import { WriteView } from "./WriteView";







const workspaceStyle = {flexGrow: 1, overflow: 'hidden'};
const EMPTY_ARRAY = Object.freeze([]);

export const EditorWorkspace = ({ layoutIndex, colors, entityId }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const documentId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.openedDocuments?.[entityId]);
    const doc = useDocumentsStore((s) => s.byId[documentId]);
    const editorRef = useRef(null);
    const compileExportRef = useRef(null);
    const getEntityColor = useGetEntityColor(colors);
    const appFont = useStateStore((s) => s.state?.ui?.fontFamily || 'Rajdhani');
    const editorView = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.editor?.view || 'write');
    const editorType = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.editor?.type || 'gatewayforge');
    const showDocumentControls = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.editor?.showDocumentControls ?? true);
    const calendarId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.calendarId);
    const calendar = useEntitiesStore((s) => s.byId[calendarId]);
    
    const { setScope, pushHistory } = useHistory();



    const onCreateDoc = useCreateDocument(entityId, (entId, docId) => {
        const closeMenu = useMenuStore.getState().closeGroup;
        closeMenu('custom-menu');

        if (entId !== entityId) {
            const l = useStateStore.getState().state?.layouts?.[layoutIndex];
            const updateLayout = useStateStore.getState().updateLayout;
            const recent = l?.recentlyOpened ?? STATIC_ARRAY;
            const next = [entId, ...recent.filter((id) => id !== entId)].filter(Boolean);
            updateLayout(layoutIndex, { entityId: entId, recentlyOpened: next });
        }
    });


    useEffect(() => {
        setScope(`${entityId}::${documentId}`);
    }, [entityId, documentId]);


    const docsLoaded = useDocumentsStore((s) => s.isLoaded);

    useEffect(() => {
        if (!entityId) return;
        if (!docsLoaded) return;

        // documentId === null means the user explicitly closed the document — don't auto-reopen
        if (documentId === null) return;

        if (!documentId || !doc) {
            const docById = useDocumentsStore.getState().byId;
            const allDocIds = useDocumentsStore.getState().bySource[entityId] || [];

            const availableDocs = allDocIds.filter((id) => {
                const d = docById[id];
                return d && !d.deleted_at;
            });

            if (availableDocs.length > 0) {
                useStateStore.getState().setOpenedDocument(layoutIndex, entityId, availableDocs[0]);
            }
        }
    }, [documentId, doc, entityId, layoutIndex, docsLoaded]);
    
    const onCreated = useCallback((newId) => {
        let newEditorData = {
            ...useStateStore.getState().state.layouts?.[layoutIndex]?.editor,
            documentId: newId
        };
        useStateStore.getState().updateLayout(layoutIndex, {
            editor: newEditorData
        });
    }, [layoutIndex]);


    useEffect(() => {
        if (entity?.deleted_at) {
            useStateStore.getState().updateLayout(layoutIndex, {
                entityId: null
            });
        };
    }, [entity?.deleted_at, layoutIndex]);


    const updateEditor = useCallback((patch) => {
        let newEditorData = {
            ...useStateStore.getState().state.layouts?.[layoutIndex]?.editor,
            ...patch
        };
        useStateStore.getState().updateLayout(layoutIndex, {
            editor: newEditorData
        });
    }, [layoutIndex]);


    const insertSection = useInsertSection(documentId, pushHistory);
    const updateSection = useUpdateSection(documentId, pushHistory);
    const deleteSection = useDeleteSection(documentId, pushHistory, entityId);
    const moveSection = useMoveSection(documentId, pushHistory);
    const splitSection = useSplitSection(documentId, pushHistory);

    const resolveMention = useMentionResolver(colors, getEntityColor);
    useMentionsOnSectionsChange(editorRef, doc?.sections, resolveMention);

    // ── Mention-name auto-sync mode ──
    const syncMentionNames = doc?.data?.syncMentionNames ?? false;
    useSyncMentionNames(doc, syncMentionNames);

    const toggleSyncMentionNames = useCallback(() => {
        if (!doc?.id) return;
        useDocumentsStore.getState().update(doc.id, {
            data: { ...(doc.data || {}), syncMentionNames: !syncMentionNames },
        });
    }, [doc?.id, doc?.data, syncMentionNames]);

    const { activeSectionId, formatState, applyFormat, rememberSelection, clearTextColor, insertLink, getActiveSectionEl } = useEditorFormatting(editorRef, !!doc, colors);

    // ── Multi-section selection ──
    const [selectedSectionIds, setSelectedSectionIds] = useState(new Set());

    // When activeSectionId changes (user focuses a section), make it the sole selection
    useEffect(() => {
        if (activeSectionId) {
            setSelectedSectionIds(new Set([activeSectionId]));
        }
    }, [activeSectionId]);

    const onSectionClick = useCallback((sectionId, e) => {
        if (e.shiftKey && selectedSectionIds.size > 0 && doc?.sections) {
            // Range select: from first selected to clicked
            const ids = doc.sections.map(s => s.id);
            const selectedIndices = [...selectedSectionIds].map(id => ids.indexOf(id)).filter(i => i >= 0);
            const clickedIndex = ids.indexOf(sectionId);
            if (clickedIndex < 0) return;

            const minSelected = Math.min(...selectedIndices);
            const maxSelected = Math.max(...selectedIndices);
            const rangeStart = Math.min(minSelected, clickedIndex);
            const rangeEnd = Math.max(maxSelected, clickedIndex);

            const newSet = new Set();
            for (let i = rangeStart; i <= rangeEnd; i++) {
                newSet.add(ids[i]);
            }
            setSelectedSectionIds(newSet);

            // Clear text selection to avoid messy browser highlighting
            window.getSelection()?.removeAllRanges();
        } else {
            setSelectedSectionIds(new Set([sectionId]));
        }
    }, [selectedSectionIds, doc?.sections]);

    // Clear selection when clicking outside sections
    const onEditorContainerClick = useCallback((e) => {
        // Only clear if click target is the container itself (not a child section)
        if (e.target === e.currentTarget || e.target.closest?.('[data-editor-section-id]') === null) {
            setSelectedSectionIds(new Set());
        }
    }, []);

    // ── Indent / Outdent the active section(s) ──
    const indentSection = useCallback(() => {
        if (!doc || selectedSectionIds.size === 0) return;
        for (const id of selectedSectionIds) {
            const section = doc.sections?.find((s) => s.id === id);
            if (!section) continue;
            const current = section.indent ?? 0;
            updateSection(id, { indent: Math.min(current + 1, 10) });
        }
    }, [selectedSectionIds, doc, updateSection]);

    const outdentSection = useCallback(() => {
        if (!doc || selectedSectionIds.size === 0) return;
        for (const id of selectedSectionIds) {
            const section = doc.sections?.find((s) => s.id === id);
            if (!section) continue;
            const current = section.indent ?? 0;
            updateSection(id, { indent: Math.max(current - 1, 0) });
        }
    }, [selectedSectionIds, doc, updateSection]);

    // ── Align the selected section(s) ──
    const alignSection = useCallback((align) => {
        if (!doc || selectedSectionIds.size === 0) return;
        for (const id of selectedSectionIds) {
            updateSection(id, { align });
        }
    }, [selectedSectionIds, doc, updateSection]);

    const activeSectionAlign = useMemo(() => {
        if (!activeSectionId || !doc) return 'left';
        const section = doc.sections?.find((s) => s.id === activeSectionId);
        return section?.align || 'left';
    }, [activeSectionId, doc]);

    







    const handleDrop = useCallback((e) => {
        e.preventDefault();

        // Ignore internal section drags — handled by EditorSections.onDrop
        if (e.dataTransfer.getData('application/x-section-id')) return;

        const data = e.dataTransfer.getData('text/plain');
        if (!data) return;

        const parts = data.split(':');
        const type = parts[0];

        // Ignore internal reorder drags
        if (type === 'reorder') return;

        if (type === 'document' && parts.length >= 3) {
            const docId = parts[1];
            const parentEntityId = parts[2];

            const l = useStateStore.getState().state?.layouts?.[layoutIndex];
            const recent = l?.recentlyOpened ?? STATIC_ARRAY;
            const next = [parentEntityId, ...recent.filter((rid) => rid !== parentEntityId)].filter(Boolean);
            const currentOpenedDocs = l?.openedDocuments || {};

            // Combine entity switch + document opening into a single updateLayout call
            // to avoid a race condition where two concurrent async updates overwrite each other
            const updateLayout = useStateStore.getState().updateLayout;
            updateLayout(layoutIndex, {
                entityId: parentEntityId,
                recentlyOpened: next,
                openedDocuments: { ...currentOpenedDocs, [parentEntityId]: docId },
            });
        } else {
            // Default: treat as entity drop (entity:<id>)
            const id = parts[1] || parts[0];

            const l = useStateStore.getState().state?.layouts?.[layoutIndex];
            const recent = l?.recentlyOpened ?? STATIC_ARRAY;
            const next = [id, ...recent.filter((rid) => rid !== id)].filter(Boolean);

            const updateLayout = useStateStore.getState().updateLayout;
            updateLayout(layoutIndex, { entityId: id, recentlyOpened: next });
        }
    }, [layoutIndex]);


    return <Column style={workspaceStyle} onDragOver={(e) => e.preventDefault()} onDrop={handleDrop}>
        <EditorToolbar colors={colors} onCreated={onCreated} doc={doc} updateEditor={updateEditor} 
            entityId={entityId} layoutIndex={layoutIndex} appFont={appFont}
            formatState={formatState} applyFormat={applyFormat} rememberSelection={rememberSelection} clearTextColor={clearTextColor} insertLink={insertLink}
            indentSection={indentSection} outdentSection={outdentSection}
            alignSection={alignSection} activeSectionAlign={activeSectionAlign}
            editorView={editorView} compileExportRef={compileExportRef} 
            editorType={editorType} calendar={calendar}
            showDocumentControls={showDocumentControls}
            syncMentionNames={syncMentionNames}
            toggleSyncMentionNames={toggleSyncMentionNames}/>

        {editorView === 'compile' && <CompileView colors={colors} entityId={entityId} layoutIndex={layoutIndex} compileExportRef={compileExportRef} />}
        {editorView !== 'compile' && <WriteView 
            doc={doc}
            colors={colors}
            updateSection={updateSection}
            insertSection={insertSection}
            deleteSection={deleteSection}
            splitSection={splitSection}
            layoutIndex={layoutIndex}
            entityId={entityId}
            editorRef={editorRef}
            moveSection={moveSection}
            activeSectionId={activeSectionId}
            selectedSectionIds={selectedSectionIds}
            onSectionClick={onSectionClick}
            onEditorContainerClick={onEditorContainerClick}
            editorType={editorType}
            showDocumentControls={showDocumentControls}
            calendar={calendar}
        />}
        

        {editorView !== 'compile' && doc && <NavigationBar colors={colors} doc={doc} updateEditor={updateEditor} layoutIndex={layoutIndex} entityId={entityId} />}
        {editorView !== 'compile' && !entityId && <AllDocumentsTable colors={colors} layoutIndex={layoutIndex} />}
        {editorView !== 'compile' && entityId && !doc && <NoDocumentOpened colors={colors} entityId={entityId} layoutIndex={layoutIndex} onCreateDoc={onCreateDoc} />}
    </Column>
};











const DRAG_MIME   = 'text/plain';
const DRAG_PREFIX = 'entity:';

const AllDocumentsTable = ({ colors, layoutIndex }) => {
    const [dragOver, setDragOver] = useState(false);
    const [filter, setFilter] = useState('');

    const entityIds = useEntitiesStore((s) => s.allIds);
    const entitiesById = useEntitiesStore((s) => s.byId);
    const docIds = useDocumentsStore((s) => s.allIds);
    const docsById = useDocumentsStore((s) => s.byId);

    const allEntities = useMemo(() =>
        entityIds.map(id => entitiesById[id]).filter(e => e && !e.deleted_at),
        [entityIds, entitiesById]
    );
    const allDocs = useMemo(() =>
        docIds.map(id => docsById[id]).filter(d => d && !d.deleted_at),
        [docIds, docsById]
    );

    const rows = useMemo(() => {
        const entityMap = {};
        for (const e of allEntities) entityMap[e.id] = e;
        const ORPHAN = { id: null, name: '(No entity)', type: 'document', data: { order: 99999 } };
        const result = [];
        for (const doc of allDocs) {
            const entity = entityMap[doc.parent_id] || ORPHAN;
            result.push({ entity, doc });
        }
        result.sort((a, b) => {
            const ea = (a.entity.data?.order ?? 9999);
            const eb = (b.entity.data?.order ?? 9999);
            if (ea !== eb) return ea - eb;
            const nc = (a.entity.name || '').localeCompare(b.entity.name || '');
            if (nc !== 0) return nc;
            const da = (a.doc.data?.order ?? 9999);
            const db = (b.doc.data?.order ?? 9999);
            return da !== db ? da - db : (a.doc.title || '').localeCompare(b.doc.title || '');
        });
        return result;
    }, [allEntities, allDocs]);

    const filtered = useMemo(() => {
        if (!filter.trim()) return rows;
        const q = filter.trim().toLowerCase();
        return rows.filter(({ entity, doc }) =>
            (entity.name || '').toLowerCase().includes(q) ||
            (doc.title || '').toLowerCase().includes(q)
        );
    }, [rows, filter]);

    const openEntry = useCallback((entityId, docId) => {
        const updateLayout = useStateStore.getState().updateLayout;
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? [];
        updateLayout(layoutIndex, { entityId, recentlyOpened: [entityId, ...recent] });
        if (docId) useStateStore.getState().setOpenedDocument(layoutIndex, entityId, docId);
    }, [layoutIndex]);

    const onCreateNew = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('entity-create', {
            type: 'entity-create',
            position: { x: e.clientX, y: e.clientY },
            onCreateEntity: async (newEntity) => {
                const docId = ID();
                await useDocumentsStore.getState().create({
                    id: docId,
                    title: 'Untitled',
                    parent_id: newEntity.id,
                    parent_type: 'entity',
                    sections: [{ id: ID(), type: 'paragraph', content: '' }],
                });
                openEntry(newEntity.id, docId);
            },
        });
    }, [openEntry]);

    const handleDragOver = useCallback((e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) { e.preventDefault(); setDragOver(true); }
    }, []);
    const handleDragLeave = useCallback(() => setDragOver(false), []);
    const handleDrop = useCallback((e) => {
        e.preventDefault(); setDragOver(false);
        const raw = e.dataTransfer.getData(DRAG_MIME) || '';
        if (!raw.startsWith(DRAG_PREFIX)) return;
        const entityId = raw.slice(DRAG_PREFIX.length);
        if (entityId) openEntry(entityId);
    }, [openEntry]);

    const headerCell = (label, flex = 1) => (
        <div style={{
            flex, padding: '6px 12px',
            fontSize: '0.72em', fontWeight: 600, textTransform: 'uppercase',
            letterSpacing: '0.06em', opacity: 0.4, userSelect: 'none',
        }}>{label}</div>
    );

    return (
        <Column
            style={{ flexGrow: 1, overflow: 'hidden', position: 'relative' }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            {/* toolbar */}
            <Row style={{
                padding: '10px 16px', gap: 10, alignItems: 'center',
                borderBottom: `1px solid ${colors?.bg3}`,
                opacity: dragOver ? 0.4 : 1, transition: 'opacity 0.15s',
            }}>
                <Icon value='add' label='New' size='1em'
                    style={{ borderRadius: 6, padding: '4px 10px', fontSize: '0.85em', flexShrink: 0 }}
                    bg={colors?.bg2} hvBg={colors?.bg3}
                    onClick={onCreateNew}
                />
                <Icon value='search' size='1em' style={{ opacity: 0.4, flexShrink: 0 }} />
                <input
                    value={filter}
                    onChange={e => setFilter(e.target.value)}
                    placeholder='Filter by entity or document…'
                    style={{
                        flex: 1, background: 'transparent', border: 'none', outline: 'none',
                        color: colors?.fg, fontSize: '0.88em',
                    }}
                />
                <span style={{ fontSize: '0.75em', opacity: 0.35, whiteSpace: 'nowrap' }}>
                    {filtered.length} {filtered.length === 1 ? 'document' : 'documents'}
                </span>
                
            </Row>

            {/* column header */}
            <Row style={{
                borderBottom: `1px solid ${colors?.bg3}`,
                background: colors?.bg1,
                flexShrink: 0,
            }}>
                {headerCell('Entity', 2)}
                {headerCell('Document', 3)}
                {headerCell('Format', 1)}
            </Row>

            {/* rows */}
            {rows.length === 0 ? (
                <Column style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 10, opacity: 0.4 }}>
                    <Icon value='document' size='2em' />
                    <div style={{ fontSize: '0.9em' }}>No documents yet</div>
                    <div style={{ fontSize: '0.78em', opacity: 0.6 }}>Drag an entity here to open it</div>
                </Column>
            ) : (
                <Column style={{ flex: 1, overflowY: 'auto' }}>
                    {filtered.map(({ entity, doc }, i) => (
                        <AllDocTableRow
                            key={doc.id}
                            entity={entity}
                            doc={doc}
                            index={i}
                            colors={colors}
                            onClick={entity.id ? () => openEntry(entity.id, doc.id) : undefined}
                        />
                    ))}
                    {filtered.length === 0 && (
                        <Column style={{ padding: 32, alignItems: 'center', opacity: 0.4 }}>
                            <div style={{ fontSize: '0.88em' }}>No results for "{filter}"</div>
                        </Column>
                    )}
                </Column>
            )}

        </Column>
    );
};

const AllDocTableRow = ({ entity, doc, index, colors, onClick }) => {
    const [hover, setHover] = useState(false);
    const isOrphan = !entity.id;
    const hasGwf = useMemo(() => doc?.sections?.some(s => s.content || s.items?.some(i => i.content)) || false, [doc?.sections]);
    const hasMd  = useMemo(() => !!(doc?.markdown?.trim()), [doc?.markdown]);

    const openOptions = useCallback((e) => {
        e.stopPropagation();
        const openMenu = useMenuStore.getState().openRoot;
        const closeMenu = useMenuStore.getState().closeGroup;

        const sections = [
            {
                bottomBorder: true,
                options: [
                    {
                        label: isOrphan ? 'Assign to Entity' : 'Reassign to Entity',
                        icon: 'link',
                        action: () => {
                            closeMenu('custom-menu');
                            openMenu('entity-selection-menu', {
                                type: 'select-entity-menu',
                                position: { x: e.clientX, y: e.clientY },
                                anchorRect: e.target.getBoundingClientRect(),
                                onSelectEntity: (selectedEntity) => {
                                    useDocumentsStore.getState().update(doc.id, { parent_id: selectedEntity.id });
                                },
                            });
                        },
                    },
                ],
            },
            {
                bottomBorder: false,
                options: [
                    {
                        label: 'Delete Document',
                        icon: 'delete',
                        color: colors?.red,
                        action: () => {
                            closeMenu('custom-menu');
                            openMenu('confirmation-menu', {
                                type: 'confirmation-menu',
                                position: { x: e.clientX, y: e.clientY },
                                label: 'Delete document?',
                                message: 'This will move the document to trash.',
                                onConfirm: async () => {
                                    await useDocumentsStore.getState().delete([doc.id]);
                                },
                            });
                        },
                    },
                ],
            },
        ];

        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            anchorRect: e.target.getBoundingClientRect(),
            sections,
        });
    }, [doc.id, isOrphan, colors?.red]);

    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { duration: 0.15, delay: Math.min(index * 0.02, 0.3) } }}
            onClick={onClick}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            style={{
                display: 'flex', flexDirection: 'row', alignItems: 'center',
                cursor: isOrphan ? 'default' : 'pointer',
                opacity: isOrphan ? 0.45 : 1,
                background: hover && !isOrphan ? colors?.bg2 : 'transparent',
                borderBottom: `1px solid ${colors?.bg2}`,
                transition: 'background 0.1s',
                minHeight: 38,
            }}
        >
            {/* Entity */}
            <Row style={{ flex: 2, padding: '6px 12px', gap: 7, alignItems: 'center', overflow: 'hidden' }}>
                <Icon value={entity.type} size='1.05em' style={{ flexShrink: 0, opacity: 0.7 }} />
                <span style={{
                    fontSize: '0.85em', opacity: 0.75,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                }}>{entity.name || 'Unnamed'}</span>
            </Row>
            {/* Document */}
            <div style={{
                flex: 3, padding: '6px 12px',
                fontSize: '0.88em', fontWeight: 500,
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
            }}>{doc.title || 'Untitled'}</div>
            {/* Format */}
            <Row style={{ flex: 1, padding: '6px 12px', gap: 4 }}>
                {hasGwf && <span style={{
                    fontSize: '0.68em', color: colors?.green,
                    background: colors?.green + '22', borderRadius: 4, padding: '2px 6px',
                }}>.gwfd</span>}
                {hasMd && <span style={{
                    fontSize: '0.68em', color: colors?.blue,
                    background: colors?.blue + '22', borderRadius: 4, padding: '2px 6px',
                }}>.md</span>}
                {!hasGwf && !hasMd && <span style={{
                    fontSize: '0.68em', fontStyle: 'italic',
                    color: colors?.text_dark, opacity: 0.5,
                }}>empty</span>}
            </Row>
            {/* Options */}
            <div
                onClick={openOptions}
                style={{
                    padding: '0 10px', display: 'flex', alignItems: 'center', transition: 'opacity 0.1s', flexShrink: 0,
                }}
            >
                <Icon value='options' size='1.1em' />
            </div>
        </motion.div>
    );
};

const NoEntityOpened = ({ colors, layoutIndex }) => {
    const [dragOver, setDragOver] = useState(false);

    const openEntity = useCallback((entityId, docId) => {
        const updateLayout = useStateStore.getState().updateLayout;
        const l = useStateStore.getState().state?.layouts?.[layoutIndex];
        const recent = l?.recentlyOpened ?? [];
        updateLayout(layoutIndex, { entityId, recentlyOpened: [entityId, ...recent] });
        if (docId) useStateStore.getState().setOpenedDocument(layoutIndex, entityId, docId);
    }, [layoutIndex]);

    const onCreateEntity = useCallback((e) => {
        const openMenu = useMenuStore.getState().openRoot;
        openMenu('entity-create', {
            type: 'entity-create',
            position: { x: e.clientX, y: e.clientY },
            onCreateEntity: async (newEntity) => {
                const docId = ID();
                await useDocumentsStore.getState().create({
                    id: docId,
                    title: 'Untitled',
                    parent_id: newEntity.id,
                    parent_type: 'entity',
                    sections: [{ id: ID(), type: 'paragraph', content: '' }],
                });
                openEntity(newEntity.id, docId);
            },
        });
    }, [openEntity]);

    const onCreateByType = useCallback(async (type) => {
        const newEntity = await useEntitiesStore.getState().create({
            name: `New ${type.charAt(0).toUpperCase() + type.slice(1)}`,
            type,
        });
        if (!newEntity) return;
        const docId = ID();
        await useDocumentsStore.getState().create({
            id: docId,
            title: 'Untitled',
            parent_id: newEntity.id,
            parent_type: 'entity',
            sections: [{ id: ID(), type: 'paragraph', content: '' }],
        });
        openEntity(newEntity.id, docId);
    }, [openEntity]);

    const handleDragOver = useCallback((e) => {
        if (e.dataTransfer.types.includes(DRAG_MIME)) {
            e.preventDefault();
            setDragOver(true);
        }
    }, []);

    const handleDragLeave = useCallback(() => setDragOver(false), []);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDragOver(false);
        const raw = e.dataTransfer.getData(DRAG_MIME) || '';
        if (!raw.startsWith(DRAG_PREFIX)) return;
        const entityId = raw.slice(DRAG_PREFIX.length);
        if (entityId) openEntity(entityId);
    }, [openEntity]);

    return (
        <Column
            style={{ flexGrow: 1, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            <Column style={{
                alignItems: 'center', gap: 30, padding: 40,
                borderRadius: 10,
                border: '2px dashed transparent',
            }}>
                <div style={{ fontSize: '1.1em', opacity: 0.7 }}>
                    No entity opened
                </div>

                <Row style={{ gap: 30, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <EntityCard type='document' label='Document' colors={colors} onClick={() => onCreateByType('document')} />
                    <EntityCard type='chapter' label='Chapter' colors={colors} onClick={() => onCreateByType('chapter')} />
                    <EntityCard type='journal' label='Journal' colors={colors} onClick={() => onCreateByType('journal')} />
                    <EntityCard type='story' label='Story' colors={colors} onClick={() => onCreateByType('story')} />
                    <EntityCard type='arc' label='Arc' colors={colors} onClick={() => onCreateByType('arc')} />
                </Row>

                <Column style={{ alignItems: 'center', gap: 8 }}>
                    <Icon value='add' size='2em' style={{ borderRadius: 5, padding: '5px 10px' }}
                        bg={colors?.bg2} hvBg={colors?.bg3} onClick={onCreateEntity} />
                    <div style={{ fontSize: '0.85em', opacity: 0.5 }}>More types</div>
                </Column>

                <div style={{ fontSize: '0.85em', opacity: 0.4 }}>
                    or drag an entity here
                </div>
            </Column>
        </Column>
    );
};


const EntityCard = ({ type, label, colors, onClick }) => {
    const [hover, setHover] = useState(false);

    return (
        <Column
            className='transition'
            style={{
                width: 120, alignItems: 'center', cursor: 'pointer',
                border: `1px solid ${colors?.bg3}`,
                background: hover ? colors?.bg2 : colors?.bg1,
                borderRadius: 5, padding: 10, gap: 4,
            }}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onClick={onClick}
        >
            <Icon value={type} size='1.8em' fillOnHover={true} selected={hover} />
            <div style={{ fontSize: '0.9em' }}>New {label}</div>
        </Column>
    );
};






const NoDocumentOpened = ({ colors, entityId, layoutIndex, onCreateDoc }) => {
    const entity = useEntitiesStore((s) => s.byId[entityId]);
    const docIds = useDocumentsStore((s) => s.bySource[entityId] || EMPTY_ARRAY);
    const byId   = useDocumentsStore((s) => s.byId);

    const docs = useMemo(() =>
        docIds.map((id) => byId[id])
            .filter((d) => d && !d.deleted_at)
            .sort((a, b) => (a.data?.order ?? Infinity) - (b.data?.order ?? Infinity)),
    [docIds, byId]);

    const openDoc = useCallback((docId) => {
        useStateStore.getState().setOpenedDocument(layoutIndex, entityId, docId);
    }, [layoutIndex, entityId]);

    const [dragOverId, setDragOverId] = useState(null);
    const [dragSide, setDragSide] = useState(null); // 'left' | 'right'
    const dragSourceId = useRef(null);

    const onReorderDragStart = useCallback((e, docId) => {
        dragSourceId.current = docId;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', `reorder:${docId}`);
    }, []);

    const onReorderDragOver = useCallback((e, docId) => {
        // Only react to doc reorder drags started within this table, not entity sidebar drags
        if (!dragSourceId.current) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (docId === dragSourceId.current) {
            setDragOverId(null);
            return;
        }
        const rect = e.currentTarget.getBoundingClientRect();
        const midX = rect.left + rect.width / 2;
        setDragOverId(docId);
        setDragSide(e.clientX < midX ? 'left' : 'right');
    }, []);

    const onReorderDragLeave = useCallback(() => {
        setDragOverId(null);
        setDragSide(null);
    }, []);

    const onReorderDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();

        const raw = e.dataTransfer.getData(DRAG_MIME) || '';

        // Handle entity drops from the sidebar — open that entity in the workspace
        if (raw.startsWith(DRAG_PREFIX)) {
            const droppedEntityId = raw.slice(DRAG_PREFIX.length);
            if (droppedEntityId) {
                const updateLayout = useStateStore.getState().updateLayout;
                const l = useStateStore.getState().state?.layouts?.[layoutIndex];
                const recent = l?.recentlyOpened ?? [];
                const next = [droppedEntityId, ...recent.filter((id) => id !== droppedEntityId)].filter(Boolean);
                updateLayout(layoutIndex, { entityId: droppedEntityId, recentlyOpened: next });
            }
            return;
        }

        const sourceId = dragSourceId.current;
        const targetId = dragOverId;
        const side = dragSide;

        setDragOverId(null);
        setDragSide(null);
        dragSourceId.current = null;

        if (!sourceId || !targetId || sourceId === targetId) return;

        // Build new order
        const ordered = docs.filter((d) => d.id !== sourceId);
        const sourceDoc = docs.find((d) => d.id === sourceId);
        if (!sourceDoc) return;

        const targetIndex = ordered.findIndex((d) => d.id === targetId);
        const insertAt = side === 'right' ? targetIndex + 1 : targetIndex;
        ordered.splice(insertAt, 0, sourceDoc);

        // Persist new order values
        const updateDocument = useDocumentsStore.getState().update;
        ordered.forEach((d, i) => {
            if ((d.data?.order ?? -1) !== i) {
                updateDocument(d.id, { data: { ...(d.data || {}), order: i } });
            }
        });
    }, [docs, dragOverId, dragSide, layoutIndex]);

    // ── Empty state: no documents yet ──
    if (docs.length === 0) {
        return <Column style={{ flexGrow: 1, overflow: 'hidden', justifyContent: 'center', alignItems: 'center' }}>
            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35 }}
                style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center',
                    gap: 20, padding: '40px 32px', maxWidth: 360,
                }}
            >
                {/* large document icon */}
                <motion.div
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.4, delay: 0.05 }}
                    style={{
                        width: 72, height: 72, borderRadius: 16,
                        background: colors?.bg2,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                    }}
                >
                    <Icon value='document' size='2.4em' color={colors?.text_dark} />
                </motion.div>

                {/* heading */}
                <Column style={{ alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '1.1em', fontWeight: 600 }}>
                        No documents yet
                    </span>
                    {entity?.name && (
                        <span style={{ fontSize: '0.85em', opacity: 0.5, textAlign: 'center' }}>
                            Create your first document for <b>{entity.name}</b>
                        </span>
                    )}
                </Column>

                {/* CTA button */}
                <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.25, delay: 0.15 }}
                >
                    <Icon value='add' label='New Document' size='1.4em'
                        style={{ borderRadius: 10, padding: '10px 20px', fontWeight: 600 }}
                        bg={colors?.blue + '22'} hvBg={colors?.blue + '38'}
                        color={colors?.blue}
                        onClick={() => onCreateDoc(layoutIndex)}
                    />
                </motion.div>

                {/* hint */}
                <span style={{ fontSize: '0.78em', opacity: 0.35, textAlign: 'center', lineHeight: 1.5 }}>
                    Documents hold your content — structured sections, markdown, and more.
                </span>
            </motion.div>
        </Column>;
    }

    // ── Document list ──
    return <Column style={{ flexGrow: 1, overflow: 'auto', padding: 16, gap: 16 }}
        onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
        onDrop={onReorderDrop}
    >
        {/* header row */}
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2 }}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}
        >
            <Row style={{ gap: 8, alignItems: 'center' }}>
                <span style={{ fontSize: '0.82em', opacity: 0.45, fontWeight: 500 }}>
                    {docs.length} {docs.length === 1 ? 'document' : 'documents'}
                </span>
            </Row>
            <Icon value='add' label='New' size='1.1em'
                style={{ borderRadius: 6, padding: '4px 10px', fontSize: '0.85em' }}
                bg={colors?.bg2} hvBg={colors?.bg3}
                onClick={() => onCreateDoc(layoutIndex)}
            />
        </motion.div>

        {/* document grid */}
        <Row style={{ flexWrap: 'wrap', gap: 10, alignItems: 'flex-start', alignContent: 'flex-start' }}>
            {docs.map((d, i) => <DocCard key={d.id} doc={d} colors={colors} index={i}
                onClick={() => openDoc(d.id)}
                onReorderDragStart={onReorderDragStart}
                onReorderDragOver={onReorderDragOver}
                onReorderDragLeave={onReorderDragLeave}
                dragOverId={dragOverId}
                dragSide={dragSide}
            />)}
        </Row>
    </Column>;
};


const DocCard = ({ doc, colors, onClick, index = 0, onReorderDragStart, onReorderDragOver, onReorderDragLeave, dragOverId, dragSide }) => {
    const hasGwf = useMemo(() => doc?.sections?.some(s => s.content || s.items?.some(i => i.content)) || false, [doc?.sections]);
    const hasMd  = useMemo(() => !!(doc?.markdown?.trim()), [doc?.markdown]);

    const gwfWords = useMemo(() => {
        if (!hasGwf || !doc?.sections) return 0;
        let text = '';
        for (const section of doc.sections) {
            if (section.content) text += ' ' + stripHtmlSimple(section.content);
            if (section.items) for (const item of section.items) { if (item.content) text += ' ' + stripHtmlSimple(item.content); }
        }
        return text.trim().split(/\s+/).filter(Boolean).length;
    }, [hasGwf, doc?.sections]);

    const mdWords = useMemo(() => {
        if (!hasMd) return 0;
        const plain = (doc.markdown || '')
            .replace(/#{1,6}\s+/g, '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1')
            .replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1').replace(/`([^`]+)`/g, '$1')
            .replace(/^[-*+]\s+/gm, '').replace(/\n+/g, ' ').trim();
        return plain ? plain.split(/\s+/).filter(Boolean).length : 0;
    }, [hasMd, doc?.markdown]);

    // Build a snippet preview from the first bits of content
    const snippet = useMemo(() => {
        if (hasGwf && doc?.sections) {
            for (const section of doc.sections) {
                const raw = section.content || (section.items?.[0]?.content);
                if (raw) {
                    const text = stripHtmlSimple(raw).trim();
                    if (text) return text.length > 80 ? text.slice(0, 80) + '…' : text;
                }
            }
        }
        if (hasMd) {
            const plain = (doc.markdown || '').replace(/#{1,6}\s+/g, '').replace(/\*\*(.*?)\*\*/g, '$1').replace(/\*(.*?)\*/g, '$1').trim();
            if (plain) return plain.length > 80 ? plain.slice(0, 80) + '…' : plain;
        }
        return null;
    }, [hasGwf, hasMd, doc?.sections, doc?.markdown]);

    const isDropTarget = dragOverId === doc.id;
    const dropIndicatorLeft = isDropTarget && dragSide === 'left';
    const dropIndicatorRight = isDropTarget && dragSide === 'right';

    return <div style={{ position: 'relative', display: 'flex' }}>
        {dropIndicatorLeft && <div style={{
            position: 'absolute', left: -6, top: 4, bottom: 4, width: 3,
            borderRadius: 2, background: colors?.blue, zIndex: 1,
        }} />}
        <motion.div
            draggable
            onDragStart={(e) => onReorderDragStart?.(e, doc.id)}
            onDragOver={(e) => onReorderDragOver?.(e, doc.id)}
            onDragLeave={onReorderDragLeave}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.25, delay: index * 0.04 } }}
            onClick={onClick}
            style={{
                display: 'flex', flexDirection: 'column',
                background: colors?.bg2,
                borderRadius: 10,
                padding: '14px 18px',
                cursor: 'grab',
                gap: 8,
                minWidth: 200,
                maxWidth: 280,
                border: `1px solid transparent`,
            }}
            whileHover={{
                scale: 1.02,
                backgroundColor: colors?.bg3,
                borderColor: colors?.bg3,
                transition: { duration: 0.15, delay: 0 },
            }}
            whileTap={{ scale: 0.97, transition: { duration: 0.1, delay: 0 } }}
        >
            {/* title row */}
            <Row style={{ gap: 8, alignItems: 'center' }}>
                <Icon value='document' size='1.2em' color={colors?.text_dark} style={{ flexShrink: 0 }} />
                <span style={{
                    fontSize: '0.95em', fontWeight: 600,
                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1,
                }}>
                    {doc.title || 'Untitled'}
                </span>
            </Row>

            {/* snippet preview */}
            {snippet && (
                <span style={{
                    fontSize: '0.78em', opacity: 0.45, lineHeight: 1.4,
                    display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                    overflow: 'hidden', textOverflow: 'ellipsis',
                }}>
                    {snippet}
                </span>
            )}

            {/* badges */}
            <Row style={{ gap: 6, flexWrap: 'wrap', marginTop: snippet ? 0 : 0 }}>
                {hasGwf && <span style={{
                    fontSize: '0.7em', color: colors?.green,
                    background: colors?.green + '18', borderRadius: 4, padding: '2px 7px',
                }}>.gwfd · {gwfWords.toLocaleString()}</span>}
                {hasMd && <span style={{
                    fontSize: '0.7em', color: colors?.blue,
                    background: colors?.blue + '18', borderRadius: 4, padding: '2px 7px',
                }}>.md · {mdWords.toLocaleString()}</span>}
                {!hasGwf && !hasMd && <span style={{
                    fontSize: '0.7em', fontStyle: 'italic', color: colors?.text_dark,
                    background: colors?.bg3, borderRadius: 4, padding: '2px 7px',
                }}>Empty</span>}
            </Row>
        </motion.div>
        {dropIndicatorRight && <div style={{
            position: 'absolute', right: -6, top: 4, bottom: 4, width: 3,
            borderRadius: 2, background: colors?.blue, zIndex: 1,
        }} />}
    </div>;
};

function stripHtmlSimple(html) {
    return String(html || '')
        .replace(/<br\s*\/?>/gi, ' ')
        .replace(/<[^>]*>/g, '')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>');
}




