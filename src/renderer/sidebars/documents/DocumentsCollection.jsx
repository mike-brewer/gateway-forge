import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Column, GSpacer, Icon, Row } from '../../common/dom';
import { useDocumentsStore } from '../../stores/useDocumentsStore';
import { useEntitiesStore } from '../../stores/useEntitiesStore';
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { useGetEntityColor } from '../../utils/hooks/useColorManagement';




const STATIC_ARRAY = Object.freeze([]);


function useDragSelect(containerRef, colors) {
    const [selectionBox, setSelectionBox] = useState(null);
    const dragStartRef = useRef(null);
    const didDragSelectRef = useRef(false);
    const rafRef = useRef(null);
    const lastSelectedRef = useRef('');
    const pendingMouseRef = useRef(null);
    const selectedIdsRef = useRef([]);

    const selectionBorderColor = useMemo(() => colors?.bg3 || '#3b82f6', [colors?.bg3]);
    const defaultBorderColor = useMemo(() => colors?.bg1 || 'transparent', [colors?.bg1]);

    const onMouseDown = useCallback((e) => {
        if (e.button !== 0) return;
        if (e.target.closest('[data-document-id]')) return;

        const container = containerRef.current;
        if (!container) return;

        const rect = container.getBoundingClientRect();

        dragStartRef.current = {
            x: e.clientX,
            y: e.clientY,
            rectTop: rect.top,
            rectLeft: rect.left,
            scrollTop: container.scrollTop,
        };
        didDragSelectRef.current = false;
        lastSelectedRef.current = '';
        selectedIdsRef.current = [];
    }, [containerRef]);

    useEffect(() => {
        const tick = () => {
            const mouse = pendingMouseRef.current;
            if (!mouse) { rafRef.current = requestAnimationFrame(tick); return; }
            pendingMouseRef.current = null;

            const start = dragStartRef.current;
            if (!start) { rafRef.current = requestAnimationFrame(tick); return; }

            const container = containerRef.current;
            if (!container) { rafRef.current = requestAnimationFrame(tick); return; }

            const rect = container.getBoundingClientRect();
            const scrollTop = container.scrollTop;

            const startX = start.x - rect.left;
            const startY = start.y - start.rectTop + start.scrollTop;
            const currentX = mouse.clientX - rect.left;
            const currentY = mouse.clientY - rect.top + scrollTop;

            const box = {
                left: Math.min(startX, currentX),
                top: Math.min(startY, currentY),
                width: Math.abs(currentX - startX),
                height: Math.abs(currentY - startY),
            };

            setSelectionBox(box);

            const boxRight = box.left + box.width;
            const boxBottom = box.top + box.height;
            const documentElements = container.querySelectorAll('[data-document-id]');
            const selectedIds = [];

            documentElements.forEach((el) => {
                const elRect = el.getBoundingClientRect();
                const elTop = elRect.top - rect.top + scrollTop;
                const elBot = elTop + elRect.height;
                const elLeft = elRect.left - rect.left;
                const elRight = elLeft + elRect.width;

                if (box.left < elRight && boxRight > elLeft && box.top < elBot && boxBottom > elTop) {
                    selectedIds.push(el.dataset.documentId);
                }
            });

            const key = selectedIds.join(',');
            if (key !== lastSelectedRef.current) {
                lastSelectedRef.current = key;
                selectedIdsRef.current = selectedIds;

                const selectedSet = new Set(selectedIds);
                documentElements.forEach((el) => {
                    const id = el.dataset.documentId;
                    el.style.border = `1px solid ${selectedSet.has(id) ? selectionBorderColor : defaultBorderColor}`;
                });
            }

            rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);

        const onMouseMove = (e) => {
            const start = dragStartRef.current;
            if (!start) return;

            const dx = e.clientX - start.x;
            const dy = e.clientY - start.y;
            if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;

            didDragSelectRef.current = true;
            pendingMouseRef.current = { clientX: e.clientX, clientY: e.clientY };
        };

        const onMouseUp = () => {
            if (!dragStartRef.current) return;

            useStateStore.getState().update({ selectedDocumentIds: selectedIdsRef.current });

            const container = containerRef.current;
            if (container) {
                container.querySelectorAll('[data-document-id]').forEach((el) => {
                    el.style.border = `1px solid ${defaultBorderColor}`;
                });
            }

            dragStartRef.current = null;
            pendingMouseRef.current = null;
            selectedIdsRef.current = [];
            setSelectionBox(null);
        };

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
        return () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            cancelAnimationFrame(rafRef.current);
        };
    }, [containerRef, defaultBorderColor, selectionBorderColor]);

    return { selectionBox, onMouseDown, didDragSelectRef };
}



const containerStyle = { gap: 4, padding: '0px 10px 10px 10px', marginTop: 10, overflowY: 'auto', scrollbarWidth: 'thin', flexGrow: 1, position: 'relative' };


function highlightMatch(text, query, colors) {
    const label = String(text ?? '');
    const q = String(query ?? '').trim().toLowerCase();
    if (!q) return label;
    const lower = label.toLowerCase();
    const idx = lower.indexOf(q);
    if (idx === -1) return label;
    const before = label.slice(0, idx);
    const match = label.slice(idx, idx + q.length);
    const after = label.slice(idx + q.length);
    return <>{before}<span style={{ background: colors?.bg3 ?? '#3b82f6', color: colors?.text ?? '#fff', borderRadius: 4, padding: '0 3px' }}>{match}</span>{after}</>;
}


function DocumentsCollection({ colors, showDeleted = false, searchString, filterTags }) {
    const allIds = useDocumentsStore((s) => s.allIds);
    const docById = useDocumentsStore((s) => s.byId);
    const bySource = useDocumentsStore((s) => s.bySource);
    const entityById = useEntitiesStore((s) => s.byId);
    const openMenu = useMenuStore.getState().openRoot;
    const closeMenu = useMenuStore.getState().closeGroup;
    const canEdit = true;

    const ui = useUIState();
    const updateUI = useStateStore((s) => s.updateUI);
    const sortBy = useStateStore((s) => s.state?.ui?.documentsSidebarSort || null);
    const containerRef = useRef(null);
    const { selectionBox, onMouseDown: onDragSelectMouseDown, didDragSelectRef } = useDragSelect(containerRef, colors);

    // Track IDs present at initial mount so newly-added items animate in immediately.
    const initialIdsRef = useRef(null);


    const onClick = useCallback((e, entityId) => {
        let openedDocEntities = [...(ui?.openedDocEntities || [])];
        if (openedDocEntities.includes(entityId)) {
            openedDocEntities = openedDocEntities.filter((id) => id !== entityId);
        } else {
            openedDocEntities.push(entityId);
        }
        updateUI({ openedDocEntities });
    }, [ui?.openedDocEntities, updateUI]);


    const onEntityContextMenu = useCallback((e, entity) => {
        e.preventDefault();
        e.stopPropagation();
        const sections = [
            {
                bottomBorder: canEdit,
                options: [
                    {
                        label: 'Properties',
                        icon: 'info',
                        action: () => {
                            useStateStore.getState().update({ openedId: entity.id });
                            closeMenu('custom-menu');
                        },
                    },
                ],
            },
        ];
        if (canEdit) {
            sections.push({
                bottomBorder: false,
                options: [
                    {
                        label: 'New Document',
                        icon: 'add',
                        action: async () => {
                            closeMenu('custom-menu');
                            await useDocumentsStore.getState().create({ parent_id: entity.id });
                        },
                    },
                ],
            });
        }
        openMenu('custom-menu', {
            type: 'custom-menu',
            position: { x: e.clientX, y: e.clientY },
            anchorRect: e.target.getBoundingClientRect(),
            sections,
        });
    }, [openMenu, closeMenu, canEdit]);

    const onContextMenu = useCallback((e, doc) => {
        e.preventDefault();
        if (doc?.deleted_at) {
            openMenu('hard-delete-document-menu', {
                type: 'hard-delete-document-menu',
                position: {
                    x: e.clientX,
                    y: e.clientY,
                },
                anchorRect: e.target.getBoundingClientRect(),
                document: doc,
            });
        } else {
            const parentEntity = doc.parent_id ? entityById[doc.parent_id] : null;
            const isUnclaimed = !doc.parent_id || !parentEntity || parentEntity.deleted_at;

            const options = [];

            // Open in properties panel
            options.push({
                label: 'Properties',
                icon: 'info',
                action: () => {
                    useStateStore.getState().update({ openedId: doc.id });
                    closeMenu('custom-menu');
                },
            });

            // "Assign to Entity" for unclaimed docs, "Reassign" for claimed docs
            if (canEdit) {
                options.push({
                    label: isUnclaimed ? 'Assign to Entity' : 'Reassign to Entity',
                    icon: 'link',
                    action: () => {
                        closeMenu('custom-menu');
                        openMenu('entity-selection-menu', {
                            type: 'select-entity-menu',
                            position: { x: e.clientX, y: e.clientY },
                            anchorRect: e.target.getBoundingClientRect(),
                            onSelectEntity: (entity) => {
                                useDocumentsStore.getState().update(doc.id, { parent_id: entity.id });
                            },
                        });
                    },
                });
            }

            const sections = [
                { bottomBorder: true, options },
            ];

            if (canEdit) {
                sections.push({
                    bottomBorder: false,
                    options: [{
                        label: 'Delete',
                        icon: 'delete',
                        color: colors?.red,
                        action: () => {
                            const selectedIds = (useStateStore.getState().state?.selectedDocumentIds || []).filter(Boolean);
                            const idsToDelete = selectedIds.length > 0 ? selectedIds : [doc.id];

                            closeMenu('custom-menu');

                            openMenu('confirmation-menu', {
                                type: 'confirmation-menu',
                                position: {
                                    x: e.clientX,
                                    y: e.clientY,
                                },
                                label: idsToDelete.length === 1 ? 'Delete document?' : `Delete ${idsToDelete.length} documents?`,
                                message: idsToDelete.length === 1
                                    ? 'This will move the selected document to trash.'
                                    : `This will move ${idsToDelete.length} selected documents to trash.`,
                                onConfirm: async () => {
                                    const del = useDocumentsStore.getState().delete;
                                    await del(idsToDelete);
                                    useStateStore.getState().update({ selectedDocumentIds: [] });
                                },
                            });
                        },
                    }],
                });
            }

            openMenu('custom-menu', {
                type: 'custom-menu',
                position: {
                    x: e.clientX,
                    y: e.clientY,
                },
                anchorRect: e.target.getBoundingClientRect(),
                sections,
            });
        }
    }, [openMenu, closeMenu, colors?.red, entityById, canEdit]);


    const sortDocs = useCallback((docs) => {
        const sorted = [...docs];
        if (sortBy === 'title_asc') {
            sorted.sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
        } else if (sortBy === 'title_desc') {
            sorted.sort((a, b) => (b.title || '').localeCompare(a.title || '', undefined, { sensitivity: 'base' }));
        } else if (sortBy === 'date_newest') {
            sorted.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        } else if (sortBy === 'date_oldest') {
            sorted.sort((a, b) => (a.created_at || 0) - (b.created_at || 0));
        } else {
            sorted.sort((a, b) => (a.title || '').localeCompare(b.title || '', undefined, { sensitivity: 'base' }));
        }
        return sorted;
    }, [sortBy]);


    const hasTagFilter = filterTags && filterTags.length > 0;

    const { unclaimed, collection } = useMemo(() => {
        const lc = searchString?.toLowerCase() ?? '';

        // Group documents by their parent entity
        const entityMap = {};
        const unclaimedDocs = [];

        for (const docId of allIds) {
            const doc = docById[docId];
            if (!doc) continue;

            // Filter by deleted state
            if (showDeleted ? !doc.deleted_at : doc.deleted_at) continue;

            if (hasTagFilter) {
                const docTags = doc?.data?.tags || [];
                const matchesAllTags = filterTags.every(t => docTags.includes(t));
                if (!matchesAllTags) continue;
            }

            const parentId = doc.parent_id;

            // Check if this document is unclaimed (no parent, or parent doesn't exist, or parent is deleted)
            const entity = parentId ? entityById[parentId] : null;
            const isUnclaimed = !parentId || !entity || entity.deleted_at;

            if (isUnclaimed) {
                const docMatches = !lc || doc.title?.toLowerCase().includes(lc);
                if (docMatches) unclaimedDocs.push(doc);
                continue;
            }

            // Search filtering
            const entityMatches = !lc || entity.name?.toLowerCase().includes(lc);
            const docMatches = !lc || doc.title?.toLowerCase().includes(lc);
            if (!entityMatches && !docMatches) continue;

            if (!entityMap[parentId]) {
                entityMap[parentId] = { entity, documents: [] };
            }
            entityMap[parentId].documents.push(doc);
        }

        // Sort documents within each entity
        let arr = Object.values(entityMap)
            .filter((item) => item.documents.length > 0)
            .map((item) => ({ entity: item.entity, documents: sortDocs(item.documents) }));

        // Sort entities
        if (sortBy === 'type_asc') {
            arr.sort((a, b) => (a.entity.type || '').localeCompare(b.entity.type || '', undefined, { sensitivity: 'base' }));
        } else if (sortBy === 'type_desc') {
            arr.sort((a, b) => (b.entity.type || '').localeCompare(a.entity.type || '', undefined, { sensitivity: 'base' }));
        } else if (sortBy === 'docs_most') {
            arr.sort((a, b) => (b.documents?.length || 0) - (a.documents?.length || 0));
        } else if (sortBy === 'docs_least') {
            arr.sort((a, b) => (a.documents?.length || 0) - (b.documents?.length || 0));
        } else {
            arr.sort((a, b) => (a.entity.name || '').localeCompare(b.entity.name || '', undefined, { sensitivity: 'base' }));
        }

        return { unclaimed: sortDocs(unclaimedDocs), collection: arr };
    }, [allIds, docById, entityById, showDeleted, searchString, sortDocs, filterTags, hasTagFilter]);

    if (initialIdsRef.current === null) {
        initialIdsRef.current = new Set([
            ...collection.map((item) => item.entity.id),
            ...unclaimed.map((doc) => doc.id),
        ]);
    }

    const animIndex = useCallback((id, index) => {
        return initialIdsRef.current.has(id) ? index : 0;
    }, []);

    const handleClick = useCallback((e) => {
        e.stopPropagation();
        if (didDragSelectRef.current) {
            didDragSelectRef.current = false;
            return;
        }
        useStateStore.getState().update({ selectedDocumentIds: [] });
    }, [didDragSelectRef]);



    return <Column ref={containerRef} style={containerStyle} onClick={handleClick} onMouseDown={onDragSelectMouseDown}>
        {selectionBox && (
            <div
                style={{
                    position: 'absolute',
                    left: selectionBox.left,
                    top: selectionBox.top,
                    width: selectionBox.width,
                    height: selectionBox.height,
                    background: colors?.blue ? `${colors.blue}20` : 'rgba(59,130,246,0.12)',
                    border: `1px solid ${colors?.blue || '#3b82f6'}`,
                    borderRadius: 2,
                    pointerEvents: 'none',
                    zIndex: 10,
                }}
            />
        )}
        {collection.map((item, i) => <DocumentEntityItem
            key={'doc-entity-' + item.entity.id}
            index={animIndex(item.entity.id, i)}
            item={item}
            colors={colors}
            onClick={onClick}
            onContextMenu={onContextMenu}
            onEntityContextMenu={onEntityContextMenu}
            searchString={searchString}
            hasTagFilter={hasTagFilter}
        />)}

        {unclaimed.length > 0 && <>
            <UnclaimedHeader colors={colors} count={unclaimed.length} />
            <Column style={{ marginLeft: 4, gap: 2, marginBottom: 10 }}>
                {unclaimed.map((doc, i) => <DocumentItem
                    key={'unclaimed-doc-' + doc.id}
                    index={animIndex(doc.id, i)}
                    doc={doc}
                    colors={colors}
                    onContextMenu={onContextMenu}
                    searchString={searchString}
                />)}
            </Column>
        </>}
    </Column>;
};




const unclaimedHeaderStyle = { alignItems: 'center', gap: 5, height: 22, padding: '0 2px', marginTop: 30 };

const UnclaimedHeader = memo(function UnclaimedHeader({ colors, count }) {
    return <Row style={unclaimedHeaderStyle}>
        <Icon value='warning' size='1em' color={colors?.yellow} />
        <div style={{ color: colors?.text_dark, fontSize: '0.9em', fontStyle: 'italic' }}>Unclaimed ({count})</div>
    </Row>;
});


const DocumentEntityItem = memo(function DocumentEntityItem({ index, item, colors, onClick, onContextMenu, onEntityContextMenu, searchString, hasTagFilter }) {
    const [hover, setHover] = useState(false);
    const [dragOver, setDragOver] = useState(false);
    const ui = useUIState();
    const getEntityColor = useGetEntityColor(colors);

    const isOpened = useMemo(() => {
        return ui?.openedDocEntities?.includes(item?.entity?.id);
    }, [ui?.openedDocEntities, item?.entity?.id]);

    const style = useMemo(() => ({
        alignItems: 'center', gap: 5,
        cursor: 'pointer',
        height: 22, borderRadius: 3,
        overflow: 'hidden',
        background: dragOver ? (colors?.bg3 ?? '#3b82f6') : hover ? colors?.bg2 : 'inherit',
        color: hover || dragOver ? colors?.text : colors?.text_dark,
        outline: dragOver ? `1px dashed ${colors?.blue ?? '#3b82f6'}` : 'none',
        transition: 'background 0.2s, color 0.2s, outline 0.15s',
    }), [hover, dragOver, isOpened, colors]);


    const onDragStart = useCallback((e) => {
        e.dataTransfer.setData('text/plain', `entity:${item.entity.id}`);
        e.dataTransfer.effectAllowed = 'copyMove';
    }, [item.entity.id]);

    const handleDragOver = useCallback((e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOver(true);
    }, []);

    const handleDragLeave = useCallback((e) => {
        setDragOver(false);
    }, []);

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        setDragOver(false);
        const data = e.dataTransfer.getData('text/plain');
        if (!data?.startsWith('document:')) return;
        const parts = data.split(':');
        const docId = parts[1];
        if (!docId) return;
        // Don't drop onto the same parent
        const sourceParent = parts[2];
        if (sourceParent === item.entity.id) return;
        useDocumentsStore.getState().update(docId, { parent_id: item.entity.id });
    }, [item.entity.id]);

    return <motion.div style={{ display: 'flex', flexDirection: 'column' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.1, delay: index * 0.05 }}>
        <Row style={style} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onClick={(e) => onClick(e, item.entity.id)}
            onContextMenu={(e) => onEntityContextMenu?.(e, item.entity)}
            draggable onDragStart={onDragStart}
            onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
            <div style={{ width: 5, background: isOpened ? colors?.bg3 : colors?.bg2, height: '100%' }} />
            <Icon value={item?.entity?.subtype} value2={item?.entity?.type} size='1.1em' selected={isOpened} fillOnHover={true} color={getEntityColor(item?.entity)} hvColor={getEntityColor(item?.entity)} />
            <div style={{ color: (isOpened || hover) ? colors?.text : colors?.text_dark, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{highlightMatch(item?.entity?.name, searchString, colors)}</div>
            <GSpacer />
            {item?.documents?.length > 0 && <div style={{ color: (isOpened || hover) ? colors?.text : colors?.text_dark, margin: '0px 5px' }}>{item?.documents?.length}</div>}
        </Row>

        {(searchString || hasTagFilter || isOpened) && item?.documents?.length > 0 && <Column style={{ marginLeft: 20, marginTop: 2, gap: 2 }}>
            {item.documents.map((doc, i) => <DocumentItem
                key={'doc-item-' + doc.id}
                index={i}
                doc={doc}
                colors={colors}
                getEntityColor={getEntityColor}
                onContextMenu={onContextMenu}
                searchString={searchString}
            />)}
        </Column>}
    </motion.div>;
});




const DocumentItem = memo(function DocumentItem({ index = 0, doc, colors, getEntityColor, onContextMenu, searchString }) {
    const [hover, setHover] = useState(false);
    const selectedDocumentIds = useStateStore((s) => s.state?.selectedDocumentIds || STATIC_ARRAY);
    const isSelected = selectedDocumentIds.includes(doc?.id);

    const style = useMemo(() => ({
        alignItems: 'center', gap: 5,
        cursor: 'pointer',
        height: 22, borderRadius: 3,
        overflow: 'hidden',
        background: hover ? colors?.bg2 : 'inherit',
        color: hover ? colors?.text : colors?.text_dark,
        transition: 'background 0.2s, color 0.2s',
        flexGrow: 1,
        border: `1px solid ${isSelected ? colors?.bg3 : colors?.bg1}`,
    }), [hover, colors, isSelected]);


    const onRestore = useCallback((e) => {
        e.stopPropagation();
        const restore = useDocumentsStore.getState().restore;
        restore([doc.id]);
    }, [doc.id]);

    const onDragStart = useCallback((e) => {
        e.dataTransfer.setData('text/plain', `document:${doc.id}:${doc.parent_id || 'unclaimed'}`);
        e.dataTransfer.effectAllowed = 'copyMove';
    }, [doc?.id, doc?.parent_id]);

    const canDrag = !doc?.deleted_at;

    const onClick = useCallback((e) => {
        e.stopPropagation();
        const update = useStateStore.getState().update;
        let nextSelected = [...(useStateStore.getState().state?.selectedDocumentIds || [])];

        if (e.shiftKey) {
            if (nextSelected.includes(doc.id)) nextSelected = nextSelected.filter((id) => id !== doc.id);
            else nextSelected.push(doc.id);
        } else {
            nextSelected = [doc.id];
        }

        update({ selectedDocumentIds: nextSelected });
    }, [doc.id]);

    return <motion.div style={{ display: 'flex', flexDirection: 'column' }} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ duration: 0.1, delay: index * 0.05 }}>
    <Row style={style} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onContextMenu={(e) => onContextMenu?.(e, doc)}
        draggable={canDrag} onDragStart={canDrag ? onDragStart : undefined} onClick={onClick} data-document-id={doc.id}>
        <Icon value='document' size='1.1em' style={{ marginRight: 0, marginLeft: 5 }} color={getEntityColor?.({ type: 'document' })} hvColor={getEntityColor?.({ type: 'document' })} />
        <div style={{ overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>{highlightMatch(doc?.title || 'Untitled', searchString, colors)}</div>
        <GSpacer />
        {doc?.deleted_at && <Icon value='restore' size='1.1em' hvColor={colors?.green} style={{ marginRight: 2 }}
            onClick={onRestore} />}
    </Row>
    </motion.div>
});


export default DocumentsCollection;
