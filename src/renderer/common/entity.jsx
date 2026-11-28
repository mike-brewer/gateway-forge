import React, { memo, useCallback, useMemo, useRef, useState } from "react";
import { Column, GSpacer, Icon, Row } from "./dom";
import { Input } from "./input";
import { useRelationsStore } from "../stores/useRelationsStore";
import { useStateStore } from "../stores/useStateStore";
import { mixHexColors } from "../utils/colors";
import { StaggerColumnItem } from "./animate";
import { motion } from 'motion/react';
import { canEditProject } from "../utils/permissions";

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = Object.freeze({});

export const EntityRow = memo(function EntityRow({ index, entity, parent, parentId, nestedId, colors, onClick, onContextMenu, onDragStart, onDragOver, onDrop, setDroppingOntoId, droppingOntoId, updateEntity, entityById, searchString = "", getEntityColor, sortBy, nextSiblingId, insertPosition, setInsertPosition, updateRelation }) {
    const [hover, setHover] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const contains = useRelationsStore((s) => s.byTypeBySource?.contains?.[entity?.id] ?? EMPTY_ARRAY);
    const relationById = useRelationsStore((s) => s.byId);
    const openedEntities = useStateStore((s) => s.state?.ui?.openedEntities || EMPTY_ARRAY);
    const bookmarkedIds = useStateStore((s) => s.state?.bookmarked || EMPTY_ARRAY);
    const isSelected = useStateStore((s) => (s.state?.selectedEntityIds || EMPTY_ARRAY).includes(entity?.id));

    // Track child IDs present when sub-collection first renders so newly-added
    // children animate in immediately (index=0) instead of inheriting a stagger delay.
    const initialChildIdsRef = useRef(null);

    const isBookmarked = useMemo(() => {
        return bookmarkedIds?.includes(entity?.id);
    }, [bookmarkedIds, entity?.id]);


    const isOpened = useMemo(() => {
        return openedEntities?.includes(nestedId);
    }, [openedEntities, nestedId]);


    const isDroppingOnto = useMemo(() => {
        if (!sortBy || sortBy === 'custom') return insertPosition?.type === 'onto' && insertPosition?.targetId === entity.id;
        return droppingOntoId === entity.id;
    }, [droppingOntoId, entity.id, sortBy, insertPosition]);


    const style = useMemo(() => ({
        cursor: "pointer",
        alignItems: "center",
        height: 22,
        gap: 5,
        background: isDroppingOnto ? colors?.bg3 : (hover ? colors?.bg2 : 'inherit'),
        color: (isOpened || hover) ? colors?.text : 'inherit',
        borderRadius: 4,
        overflow: 'hidden',
        transition: 'background 0.2s, color 0.2s',
        border: `1px solid ${isSelected ? colors?.bg3 : colors?.bg1}`,
    }), [colors, hover, isDroppingOnto, isOpened, entity, isSelected]);

    const containsBySource = useRelationsStore((s) => s.byTypeBySource?.contains ?? EMPTY_OBJECT);

    const childrenWithMeta = useMemo(() => {
        let arr = contains?.map((relId) => {
            const rel = relationById[relId];
            if (!rel) return null;
            if (rel.deleted_at) return null;
            const targetEntity = entityById[rel.target];
            if (!targetEntity || targetEntity.deleted_at) return null;
            return { entity: targetEntity, relId, sortOrder: rel.data?.sortOrder ?? Infinity };
        }).filter(Boolean) ?? [];
        if (arr?.length) {
            if (!sortBy || sortBy === 'custom') {
                arr.sort((a, b) => {
                    if (a.sortOrder === Infinity && b.sortOrder === Infinity)
                        return (a.entity.name || '').localeCompare(b.entity.name || '', undefined, { sensitivity: 'base' });
                    return a.sortOrder - b.sortOrder;
                });
            } else if (sortBy) {
                if (sortBy === 'name_asc') {
                    arr.sort((a, b) => (a.entity.name || "").localeCompare(b.entity.name || "", undefined, { sensitivity: "base" }));
                } else if (sortBy === 'name_desc') {
                    arr.sort((a, b) => (b.entity.name || "").localeCompare(a.entity.name || "", undefined, { sensitivity: "base" }));
                } else if (sortBy === 'date_newest') {
                    arr.sort((a, b) => new Date(b.entity.created_at) - new Date(a.entity.created_at));
                } else if (sortBy === 'date_oldest') {
                    arr.sort((a, b) => new Date(a.entity.created_at) - new Date(b.entity.created_at));
                } else if (sortBy === 'type_asc') {
                    arr.sort((a, b) => (a.entity.type || "").localeCompare(b.entity.type || "", undefined, { sensitivity: "base" }));
                } else if (sortBy === 'type_desc') {
                    arr.sort((a, b) => (b.entity.type || "").localeCompare(a.entity.type || "", undefined, { sensitivity: "base" }));
                } else if (sortBy === 'contained_most') {
                    arr.sort((a, b) => (containsBySource[b.entity.id]?.length || 0) - (containsBySource[a.entity.id]?.length || 0));
                } else if (sortBy === 'contained_least') {
                    arr.sort((a, b) => (containsBySource[a.entity.id]?.length || 0) - (containsBySource[b.entity.id]?.length || 0));
                }
            } else {
                arr.sort((a, b) => {
                    if (a.entity.type === "folder" && b.entity.type !== "folder") return -1;
                    if (a.entity.type !== "folder" && b.entity.type === "folder") return 1;
                    return (a.entity.name || "").localeCompare(b.entity.name || "", undefined, { sensitivity: "base" });
                });
            };
            return arr;
        };
        return [];
    }, [entityById, contains, sortBy, containsBySource, relationById]);

    const children = useMemo(() => childrenWithMeta.map(x => x.entity), [childrenWithMeta]);

    // Capture child IDs the first time the sub-collection is visible.
    if (isOpened && children?.length > 0 && initialChildIdsRef.current === null) {
        initialChildIdsRef.current = new Set(children.map((c) => c.id));
    }
    // Reset when collapsed so re-opening recaptures.
    if (!isOpened && initialChildIdsRef.current !== null) {
        initialChildIdsRef.current = null;
    }

    const childAnimIndex = useCallback((child, i) => {
        return initialChildIdsRef.current?.has(child.id) ? i : 0;
    }, []);


    // OPTIONAL: reduce dragenter/dragleave flicker:
    const onDragEnter = (e) => {
        e.preventDefault();
        if (sortBy && sortBy !== 'custom') setDroppingOntoId?.(entity.id);
    };

    const onDragLeave = (e) => {
        // If leaving to a child element inside the row, ignore
        const next = e.relatedTarget;
        if (next && e.currentTarget.contains(next)) return;
        setDroppingOntoId?.(null);
    };

    // In custom sort mode, three-zone drag:
    //   top 30%    → insert BEFORE this entity
    //   middle 40% → drop ONTO this entity (append to its children)
    //   bottom 30% → insert AFTER this entity (before next sibling / at end)
    const handleRowDragOver = useCallback((e) => {
        if ((!sortBy || sortBy === 'custom') && e.dataTransfer.types.includes('text/plain')) {
            e.preventDefault();
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            const relY = e.clientY - rect.top;
            const pct = relY / rect.height;
            if (pct < 0.3) {
                setInsertPosition?.({ type: 'between', beforeId: entity.id, parentId: parentId ?? null });
            } else if (pct > 0.7) {
                setInsertPosition?.({ type: 'between', beforeId: nextSiblingId ?? '__end__', parentId: parentId ?? null });
            } else {
                // middle zone — drop onto
                setInsertPosition?.({ type: 'onto', targetId: entity.id });
            }
            return;
        }
        onDragOver?.(e);
    }, [sortBy, entity.id, parentId, nextSiblingId, setInsertPosition, onDragOver]);


    const onRestore = useCallback((e) => {
        e.stopPropagation();
        updateEntity(entity.id, { deleted_at: null });
    }, [entity.id, updateEntity]);


    const highlightMatch = useCallback((text, query, colors) => {
        const label = String(text ?? "");
        const q = String(query ?? "").trim().toLowerCase();
        if (!q) return label;

        const lower = label.toLowerCase();
        const idx = lower.indexOf(q);
        if (idx === -1) return label;

        const before = label.slice(0, idx);
        const match = label.slice(idx, idx + q.length);
        const after = label.slice(idx + q.length);

        return (
            <>
            {before}
                <span
                    style={{
                    background: colors?.bg3 ?? "#3b82f6",
                    color: colors?.text ?? "#fff",
                    borderRadius: 4,
                    padding: "0 3px",
                    }}
                >
                {match}
            </span>
            {after}
            </>
        );
    }, [colors]);


    const handleClick = useCallback((e) => {
        e.stopPropagation();

        if (e.shiftKey) {
            const update = useStateStore.getState().update;
            let newSelectedIds = [...(useStateStore.getState().state.selectedEntityIds || EMPTY_ARRAY)];
            if (newSelectedIds.includes(entity.id)) {
                newSelectedIds = newSelectedIds.filter(id => id !== entity.id);
            } else {
                newSelectedIds.push(entity.id);
            }
            update({ selectedEntityIds: newSelectedIds });
            return;
        } 

        onClick?.(e, entity, nestedId);
    }, [onClick, entity, nestedId]);
    

    if (!entity) return null;

    return <motion.div style={{display: 'flex', flexDirection: 'column'}} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }} transition={{ staggerChildren: 0.1, duration: 0.1, delay: index * 0.05 }}>
        <Row
            draggable={true}
            data-entity-id={entity.id}   // 👈 this is the key
            style={style}
            onClick={handleClick}
            onContextMenu={(e) => onContextMenu?.(e, entity, parent)}
            onDragStart={onDragStart}
            onDragOver={handleRowDragOver}
            onDrop={onDrop}
            onDragEnd={() => setInsertPosition?.(null)}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            onDragEnter={onDragEnter}
            onDragLeave={onDragLeave}>

                
            <div style={{width: 5, height: '100%', background: children?.length > 0 && (isOpened ? colors?.bg3 : colors?.bg2)}} />
            <Icon value={isDroppingOnto ? 'add' : hover ? 'move' : entity?.subtype} value2={entity?.type || 'entity'} size='1.1em' selected={(isOpened || hover)} fillOnHover={true} 
                hvColor={getEntityColor?.(entity)} color={getEntityColor?.(entity)} />
            
            {renaming
                ? <Input value={entity?.name} autoFocus={true} onBlur={(newName) => {
                    if (newName !== entity?.name) {
                        updateEntity(entity?.id, { name: newName });
                    }
                    setRenaming(false);
                }} blurOnEnter={true} style={{flexGrow: 1, border: 'none'}} />
                : <div style={{textOverflow: 'ellipsis', whiteSpace: 'nowrap', overflow: 'hidden', pointerEvents: isDroppingOnto && 'none'}} 
                    onContextMenu={(e) => {
                        e.stopPropagation();
                        if (canEditProject()) setRenaming(true);
                    }}>
                    
                    {highlightMatch(entity?.name, searchString, colors)}
                
                </div>}

            <GSpacer />

            {isBookmarked && <Icon value='bookmark' size='1em' color={colors?.yellow} style={{marginTop: 1}} fillOnHover={true} selected={true} hvColor={colors?.yellow} /> }
            {children?.length > 0 && <div style={{marginRight: 10, fontSize: '0.9em'}}>{children?.length}</div>}
            {entity?.deleted_at && <Icon value='restore' hvColor={colors?.green} onClick={onRestore} size='1.1em' style={{marginRight: 2}} />}
        </Row>

        {isOpened && children?.length > 0 && <Column style={{margin: '2px 0px 2px 15px', gap: 2}}>
            {childrenWithMeta.map(({ entity: child }, i) => {
                const nextSib = childrenWithMeta[i + 1]?.entity;
                return <React.Fragment key={"entity-row-" + child.id}>
                    {(!sortBy || sortBy === 'custom') && insertPosition?.type === 'between' && insertPosition?.beforeId === child.id && insertPosition?.parentId === entity.id && (
                        <div style={{ height: 2, background: colors?.blue, borderRadius: 1, margin: '1px 2px' }} />
                    )}
                    <EntityRow
                        index={childAnimIndex(child, i)}
                        entity={child}
                        colors={colors}
                        onClick={onClick}
                        onContextMenu={onContextMenu}
                        onDragStart={onDragStart}
                        onDragOver={onDragOver}
                        onDrop={onDrop}
                        setDroppingOntoId={setDroppingOntoId}
                        droppingOntoId={droppingOntoId}
                        updateEntity={updateEntity}
                        entityById={entityById}
                        parent={entity}
                        getEntityColor={getEntityColor}
                        sortBy={sortBy}
                        nestedId={`${nestedId}-${child?.id}`}
                        parentId={entity.id}
                        nextSiblingId={nextSib?.id ?? null}
                        insertPosition={insertPosition}
                        setInsertPosition={setInsertPosition}
                        updateRelation={updateRelation}
                    />
                </React.Fragment>
            })}
            {(!sortBy || sortBy === 'custom') && insertPosition?.type === 'between' && insertPosition?.beforeId === '__end__' && insertPosition?.parentId === entity.id && (
                <div style={{ height: 2, background: colors?.blue, borderRadius: 1, margin: '1px 2px' }} />
            )}
        </Column>}

    </motion.div>
  
});

