import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Column } from '../../common/dom'
import { useEntitiesStore } from '../../stores/useEntitiesStore'
import { EntityRow } from '../../common/entity';
import { useRelationsStore } from '../../stores/useRelationsStore';
import { useMenuStore } from '../../stores/useMenuStore';
import { useStateStore, useUIState } from '../../stores/useStateStore';
import { isDescendant } from '../../utils/helpers';
import { useDropBetweenEntities, useDropOntoBackground, useDropOntoEntity, useEntityClick, useEntityContextMenu, useEntityDragAndDropHandlers } from './hooks';
import { useGetEntityColor } from '../../utils/hooks/useColorManagement';
import { mixHexColors } from '../../utils/colors';
import { StaggerColumn } from '../../common/animate';




const EMPTY_OBJECT = Object.freeze({});



/* ── Drag-select (rubber band) hook ─────────────────────────────────── */

function useDragSelect(containerRef, colors) {
    const [selectionBox, setSelectionBox] = useState(null);
    const dragStartRef = useRef(null);
    const didDragSelectRef = useRef(false);
    const rafRef = useRef(null);
    const lastSelectedRef = useRef('');          // serialised id list for cheap diffing
    const pendingMouseRef = useRef(null);        // stash latest mouse coords between frames
    const selectedIdsRef = useRef([]);           // current drag-selected ids (no Zustand writes during drag)

    // Pre-compute the selection border color so the rAF loop doesn't call mixHexColors every frame
    const selectionBorderColor = useMemo(() => {
        try {
            return colors?.bg3;
        } catch {
            return '#3b82f6';
        }
    }, [colors?.bg3]);

    const defaultBorderColor = useMemo(() => {
        return colors?.bg1;
    }, [colors?.bg1]);

    const onMouseDown = useCallback((e) => {
        // Only left button
        if (e.button !== 0) return;
        // Don't start drag-select when clicking on an entity row (those handle their own drag)
        if (e.target.closest('[data-entity-id]')) return;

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
    }, []);

    useEffect(() => {
        // ── rAF loop: runs hit-test at most once per frame ──
        const tick = () => {
            const mouse = pendingMouseRef.current;
            if (!mouse) { rafRef.current = requestAnimationFrame(tick); return; }
            pendingMouseRef.current = null;       // consume

            const start = dragStartRef.current;
            if (!start) { rafRef.current = requestAnimationFrame(tick); return; }

            const container = containerRef.current;
            if (!container) { rafRef.current = requestAnimationFrame(tick); return; }

            const rect = container.getBoundingClientRect();
            const scrollTop = container.scrollTop;

            const startX   = start.x - rect.left;
            const startY   = start.y - start.rectTop + start.scrollTop;
            const currentX = mouse.clientX - rect.left;
            const currentY = mouse.clientY - rect.top + scrollTop;

            const box = {
                left:   Math.min(startX, currentX),
                top:    Math.min(startY, currentY),
                width:  Math.abs(currentX - startX),
                height: Math.abs(currentY - startY),
            };

            setSelectionBox(box);

            // Hit-test entity rows
            const boxRight  = box.left + box.width;
            const boxBottom = box.top + box.height;
            const entityElements = container.querySelectorAll('[data-entity-id]');
            const selectedIds = [];

            entityElements.forEach((el) => {
                const elRect  = el.getBoundingClientRect();
                const elTop   = elRect.top - rect.top + scrollTop;
                const elBot   = elTop + elRect.height;
                const elLeft  = elRect.left - rect.left;
                const elRight = elLeft + elRect.width;

                if (box.left < elRight && boxRight > elLeft && box.top < elBot && boxBottom > elTop) {
                    selectedIds.push(el.dataset.entityId);
                }
            });

            // Only update DOM when the selection actually changed
            const key = selectedIds.join(',');
            if (key !== lastSelectedRef.current) {
                lastSelectedRef.current = key;
                selectedIdsRef.current = selectedIds;

                // Direct DOM style updates — no React re-renders
                const selectedSet = new Set(selectedIds);
                entityElements.forEach((el) => {
                    const id = el.dataset.entityId;
                    if (selectedSet.has(id)) {
                        el.style.border = `1px solid ${selectionBorderColor}`;
                    } else {
                        el.style.border = `1px solid ${defaultBorderColor}`;
                    }
                });
            }

            rafRef.current = requestAnimationFrame(tick);
        };

        rafRef.current = requestAnimationFrame(tick);

        // ── mousemove: just stash coords, no heavy work ──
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
            // Only do cleanup when a drag-select was actually in progress
            if (!dragStartRef.current) return;

            if (selectedIdsRef.current.length > 0) {
                // Commit final selection to Zustand once
                useStateStore.getState().update({ selectedEntityIds: selectedIdsRef.current });
            }

            // Reset direct DOM styles so React-controlled styles take over
            const container = containerRef.current;
            if (container) {
                container.querySelectorAll('[data-entity-id]').forEach((el) => {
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
    }, [selectionBorderColor, defaultBorderColor]);

    return { selectionBox, onMouseDown, didDragSelectRef };
}




const containerStyle = {gap: 2, padding: '0px 10px 10px 10px', marginTop: 10, overflowY: 'auto', scrollbarWidth: 'thin', flexGrow: 1, position: 'relative'};



function EntitiesCollection({ colors, showDeleted = false, filterType, filterSubType, filterTags, sortBy }) {
    const allIds = useEntitiesStore((s) => s.allIds);
    const byId = useEntitiesStore((s) => s.byId);
    const updateEntity = useEntitiesStore((s) => s.update);
    const [droppingOntoId, setDroppingOntoId] = React.useState(null);
    const [insertPosition, setInsertPositionState] = useState(null);
    const insertPositionRef = useRef(null);
    // Update the ref synchronously so drop handlers always read the latest value,
    // even if the drop fires before the next render commits.
    const setInsertPosition = useCallback((pos) => {
        insertPositionRef.current = pos;
        setInsertPositionState(pos);
    }, []);
    const createRelation = useRelationsStore((s) => s.create);
    const containedBy = useRelationsStore((s) => s.byTypeByTarget?.contains ?? EMPTY_OBJECT);
    const deleteRelation = useRelationsStore((s) => s.delete);
    const updateRelation = useRelationsStore((s) => s.update);
    const openMenu = useMenuStore.getState().openRoot;
    const ui = useUIState();
    const updateUI = useStateStore((s) => s.updateUI);
    const getLocalRels = useRelationsStore((s) => s.getForEntityLocal);

    const containsBySource = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJECT);
    const relationById = useRelationsStore((s) => s.byId);

    const getEntityColor = useGetEntityColor(colors);

    const containerRef = useRef(null);
    const { selectionBox, onMouseDown: onDragSelectMouseDown, didDragSelectRef } = useDragSelect(containerRef, colors);

    // Track IDs present at initial mount so newly-added items animate in immediately
    // (no stagger delay) rather than inheriting a large index-based delay.
    const initialIdsRef = useRef(null);


    const onClick = useEntityClick(
        ui, 
        updateUI
    );

    const onContextMenu = useEntityContextMenu(
        openMenu, 
        getLocalRels, 
        createRelation, 
        containsBySource, 
        relationById
    );

    const { handleDragStart, handleDragOver, handleDrop } = useEntityDragAndDropHandlers(
        createRelation, 
        deleteRelation, 
        containedBy, 
        containsBySource, 
        relationById, 
        setDroppingOntoId
    );

    const dropBetween = useDropBetweenEntities(
        createRelation, deleteRelation, updateRelation, updateEntity,
        setInsertPosition
    );

    const dropOnBackground = useDropOntoBackground(
        deleteRelation, updateEntity
    );

    // In custom sort mode ALL drops are routed through dropBetween — never
    // through handleDrop (useDropOntoEntity), which would delete the existing
    // contains relation in single-parent mode.
    //
    //   pos.type === 'between'  → reorder / re-parent at specific position
    //   pos.type === 'onto'     → append as last child of target entity
    //   pos === null            → bail, do nothing
    const handleDropForRow = useCallback((e) => {
        if (!sortBy || sortBy === 'custom') {
            const pos = insertPositionRef.current;
            console.log('[handleDropForRow] custom mode, pos =', pos);
            if (!pos) {
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            if (pos.type === 'onto') {
                // Middle zone: append as last child of target entity
                dropBetween(e, { type: 'between', beforeId: '__end__', parentId: pos.targetId });
            } else {
                dropBetween(e, pos);
            }
        } else {
            handleDrop(e);
        }
    }, [sortBy, dropBetween, handleDrop]);




    const { collection, calendars } = useMemo(() => {
        var arr = allIds
            .filter((id) => {
                const ent = byId[id];
                if (filterType) {
                    if (ent?.type !== filterType) return false;
                    if (filterSubType && ent?.subtype !== filterSubType) return false;
                };

                // Tag filter: entity must have ALL selected tags
                if (filterTags && filterTags.length > 0) {
                    const entTags = ent?.data?.tags || [];
                    const hasAllTags = filterTags.every(t => entTags.includes(t));
                    if (!hasAllTags) return false;
                }

                // If type or tag filter is active, show matching entities
                // regardless of containment
                if (filterType || (filterTags && filterTags.length > 0)) return true;

                // In trash view, show all deleted entities at root level
                // regardless of contains relations
                if (showDeleted) return true;

                let check = containedBy?.[id];
                
                if (check && check?.length > 0) {
                    let rels = check?.map((relId) => relationById[relId])
                        .filter(Boolean)
                        .filter(rel => !rel?.deleted_at)

                    return rels.length === 0;
                }

                return true;
            })
            .map((id) => byId[id])
            .filter((ent) => showDeleted ? ent?.deleted_at : !ent?.deleted_at)
            .filter(Boolean);


        // '' and 'custom' both use sortOrder-based ordering (default behaviour)
        const customSort = (a, b) => {
            const aSO = a.data?.sortOrder ?? Infinity;
            const bSO = b.data?.sortOrder ?? Infinity;
            if (aSO === Infinity && bSO === Infinity) return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
            return aSO - bSO;
        };

        if (sortBy === 'name_asc') {
            arr.sort((a, b) => (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }));
        } else if (sortBy === 'name_desc') {
            arr.sort((a, b) => (b.name || "").localeCompare(a.name || "", undefined, { sensitivity: "base" }));
        } else if (sortBy === 'date_newest') {
            arr.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        } else if (sortBy === 'date_oldest') {
            arr.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        } else if (sortBy === 'type_asc') {
            arr.sort((a, b) => (a.type || "").localeCompare(b.type || "", undefined, { sensitivity: "base" }));
        } else if (sortBy === 'type_desc') {
            arr.sort((a, b) => (b.type || "").localeCompare(a.type || "", undefined, { sensitivity: "base" }));
        } else if (sortBy === 'contained_most') {
            arr.sort((a, b) => (containsBySource[b.id]?.length || 0) - (containsBySource[a.id]?.length || 0));
        } else if (sortBy === 'contained_least') {
            arr.sort((a, b) => (containsBySource[a.id]?.length || 0) - (containsBySource[b.id]?.length || 0));
        } else if (sortBy === 'folders_first') {
            arr.sort((a, b) => {
                const aIsFolder = a.type === "folder";
                const bIsFolder = b.type === "folder";
                if (aIsFolder && !bIsFolder) return -1;
                if (!aIsFolder && bIsFolder) return 1;
                return (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" });
            });
        } else {
            // default ('' or 'custom') — sortOrder-based custom ordering
            arr.sort(customSort);
        }

        return {
            calendars: arr.filter(e => e.type === 'calendar'),
            collection: arr.filter(e => e.type !== 'calendar')
        };
    }, [allIds, byId, relationById, containedBy, containsBySource, showDeleted, filterType, filterSubType, filterTags, sortBy]);


    const handleClick = useCallback((e) => {
        e.stopPropagation();
        // If we just finished a drag-select, don't clear the selection
        if (didDragSelectRef.current) {
            didDragSelectRef.current = false;
            return;
        }
        const update = useStateStore.getState().update;
        update({ selectedEntityIds: [] });
    }, []);

    // Capture the IDs present on the very first render; subsequent additions get index=0.
    if (initialIdsRef.current === null) {
        initialIdsRef.current = new Set([
            ...calendars.map((e) => e.id),
            ...collection.map((e) => e.id),
        ]);
    }

    const animIndex = useCallback((entity, index) => {
        return initialIdsRef.current.has(entity.id) ? index : 0;
    }, []);


    return <Column className='check' ref={containerRef} style={containerStyle} onClick={handleClick} onMouseDown={onDragSelectMouseDown}
        onDragLeave={e => {
            if (!e.currentTarget.contains(e.relatedTarget)) setInsertPosition(null);
        }}
        onDragOver={e => {
            if ((!sortBy || sortBy === 'custom') && e.dataTransfer.types.includes('text/plain')) e.preventDefault();
        }}
        onDrop={e => {
            if ((!sortBy || sortBy === 'custom') && e.dataTransfer.types.includes('text/plain')) {
                const pos = insertPositionRef.current;
                if (pos?.type === 'between') {
                    // Drop landed on background but insertPosition is set — treat as reorder
                    dropBetween(e, pos);
                } else if (pos?.type === 'onto') {
                    dropBetween(e, { type: 'between', beforeId: '__end__', parentId: pos.targetId });
                } else {
                    // Genuinely dropped on empty background — promote to root
                    dropOnBackground(e);
                }
            }
            setInsertPosition(null);
        }}
    >
        {/* Selection rectangle overlay */}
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
        {calendars.map((entity, index) => (
            <React.Fragment key={"entity-row-" + entity.id}>
                {(!sortBy || sortBy === 'custom') && insertPosition?.type === 'between' && insertPosition?.beforeId === entity.id && insertPosition?.parentId === null && (
                    <div style={{ height: 2, background: colors?.blue, borderRadius: 1, margin: '1px 2px' }} />
                )}
                <EntityRow
                    index={animIndex(entity, index)}
                    nestedId={`${entity.id}`}   // ensures calendar items are always grouped together in AnimatePresence
                    parentId={null}
                    entity={entity}
                    colors={colors}
                    onClick={onClick}
                    onContextMenu={onContextMenu}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDrop={handleDropForRow}
                    setDroppingOntoId={setDroppingOntoId}
                    droppingOntoId={droppingOntoId}
                    updateEntity={updateEntity}
                    entityById={byId}
                    getEntityColor={getEntityColor}
                    sortBy={sortBy}
                    nextSiblingId={calendars[index + 1]?.id ?? (collection[0]?.id ?? null)}
                    insertPosition={insertPosition}
                    setInsertPosition={setInsertPosition}
                    updateRelation={updateRelation}
                />
            </React.Fragment>
        ))}

        {calendars?.length > 0 && <div style={{height: 5, flexShrink: 0}} />}
        
        {collection.map((entity, index) => (
            <React.Fragment key={"entity-row-" + entity.id}>
                {(!sortBy || sortBy === 'custom') && insertPosition?.type === 'between' && insertPosition?.beforeId === entity.id && insertPosition?.parentId === null && (
                    <div style={{ height: 2, background: colors?.blue, borderRadius: 1, margin: '1px 2px' }} />
                )}
                <EntityRow
                    index={animIndex(entity, index)}
                    nestedId={`${entity.id}`}   // ensures calendar items are always grouped together in AnimatePresence
                    parentId={null}
                    entity={entity}
                    colors={colors}
                    onClick={onClick}
                    onContextMenu={onContextMenu}
                    onDragStart={handleDragStart}
                    onDragOver={handleDragOver}
                    onDrop={handleDropForRow}
                    setDroppingOntoId={setDroppingOntoId}
                    droppingOntoId={droppingOntoId}
                    updateEntity={updateEntity}
                    entityById={byId}
                    getEntityColor={getEntityColor}
                    sortBy={sortBy}
                    nextSiblingId={collection[index + 1]?.id ?? null}
                    insertPosition={insertPosition}
                    setInsertPosition={setInsertPosition}
                    updateRelation={updateRelation}
                />
            </React.Fragment>
        ))}
        {(!sortBy || sortBy === 'custom') && insertPosition?.type === 'between' && insertPosition?.beforeId === '__end__' && insertPosition?.parentId === null && (
            <div style={{ height: 2, background: colors?.blue, borderRadius: 1, margin: '1px 2px' }} />
        )}
    </Column>
}

export default EntitiesCollection