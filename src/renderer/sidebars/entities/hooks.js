import { useCallback } from "react";
import { capitalize, isDescendant } from "../../utils/helpers";
import { useStateStore } from "../../stores/useStateStore";
import { useMenuStore } from "../../stores/useMenuStore";
import { useTypesStore } from "../../stores/useTypesStore";
import { useRelationsStore } from "../../stores/useRelationsStore";
import { useEntitiesStore } from "../../stores/useEntitiesStore";



const DRAG_MIME = "text/plain";
const DRAG_PREFIX = "entity:";
const DATA_KEY = "entityId";




export const useStartDraggingEntity = () => useCallback((e) => {
    // Always read from the element that has the handler
    const draggedId = e.currentTarget?.dataset?.[DATA_KEY];
    if (!draggedId) return;

    e.dataTransfer.setData(DRAG_MIME, `${DRAG_PREFIX}${draggedId}`);
    e.dataTransfer.effectAllowed = "copyMove";

    // Build a styled ghost drag image
    const node = e.currentTarget;
    const appFont = useStateStore.getState().state?.ui?.fontFamily || 'Rajdhani';
    const computed = window.getComputedStyle(node);
    const bg = computed.backgroundColor && computed.backgroundColor !== 'rgba(0, 0, 0, 0)'
        ? computed.backgroundColor
        : computed.background || '#2a2a2a';
    const color = computed.color || '#ffffff';

    const ghost = node.cloneNode(true);
    ghost.style.cssText = `
        position: fixed;
        top: -9999px;
        left: -9999px;
        width: ${node.offsetWidth}px;
        height: ${node.offsetHeight}px;
        opacity: 0.3;
        background: ${bg};
        color: ${color};
        font-family: ${appFont}, sans-serif;
        border-radius: 4px;
        pointer-events: none;
        z-index: 9999;
        overflow: hidden;
    `;
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, e.nativeEvent.offsetX, e.nativeEvent.offsetY);
    requestAnimationFrame(() => ghost.remove());
}, []);


export const useDraggingOverEntity = () => useCallback((e) => {
    e.preventDefault(); // MUST, or drop won't work reliably
    e.dataTransfer.dropEffect = "move";
}, []);




export const useDropOntoEntity =
  (createRelation, deleteRelation, containedBy, containsBySource, relationById, setDroppingOntoId) =>
  useCallback(
    async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const dropTargetId = e.currentTarget?.dataset?.[DATA_KEY];
      if (!dropTargetId) return;

      const raw = e.dataTransfer.getData(DRAG_MIME) || "";
      if (!raw.startsWith(DRAG_PREFIX)) return;

      const draggedId = raw.slice(DRAG_PREFIX.length);
      if (!draggedId) return;

      // If multi-select exists, move all selected; else move draggedId
      const sel = useStateStore.getState().state?.selectedEntityIds || [];
      const selectedIds = Array.isArray(sel) ? sel.filter(Boolean) : [];

      // Prefer selection set if present; ensure draggedId is included only if no selection
      const candidateIds = selectedIds.length > 0 ? selectedIds : [draggedId];

      // De-dupe
      const idsToMove = Array.from(new Set(candidateIds));

      // Helpers
      const hasContainsEdge = (sourceId, targetId) => {
        const relIds = (containsBySource?.[sourceId] || []);
        for (const relId of relIds) {
          const rel = relationById?.[relId];
          if (!rel) continue;
          if (rel?.deleted_at) continue;
          if (rel.type !== "contains") continue;
          if (rel.source === sourceId && rel.target === targetId) return true;
        }
        return false;
      };

      // Build list of valid moves first (so we only delete parents for valid ones)
      const validToMove = [];
      for (const entId of idsToMove) {
        if (!entId) continue;

        // can't contain itself
        if (entId === dropTargetId) continue;

        // Prevent cycle: block if dropTarget is inside entId's subtree (parent -> child)
        if (isDescendant(entId, dropTargetId, containsBySource, relationById)) {
          // entId is an ancestor of dropTarget => would create a cycle
          continue;
        }

        // If relation already exists, skip
        if (hasContainsEdge(dropTargetId, entId)) continue;

        validToMove.push(entId);
      }

      if (validToMove.length === 0) {
        setDroppingOntoId(null);
        return;
      }

      // Single-parent model unless shiftKey held
      const singleParentMode = !e.shiftKey;

      // 1) Remove old parent relation(s) for each valid entity (if single-parent)
      if (singleParentMode) {
        console.log(' - - single parent mode');
        console.log(' - - validToMove', validToMove);
        for (const entId of validToMove) {
          const existingRelIds = containedBy?.[entId] || [];
          for (const relId of existingRelIds) {
            await deleteRelation([relId]);
          }
        }
      };




      // 2) Create new contains edges
      for (const entId of validToMove) {
        await createRelation({
          type: "contains",
          source: dropTargetId,
          target: entId,
          bidirectional: 0,
        });
      }

      // Clear multi-selection after a successful drop
      useStateStore.getState().update({ selectedEntityIds: [] });

      setDroppingOntoId(null);
    },
    [createRelation, deleteRelation, containedBy, containsBySource, relationById, setDroppingOntoId]
  );




// ── Custom sort: drop between rows ───────────────────────────────────────────
export const useDropBetweenEntities = (
  createRelation, deleteRelation, updateRelation, updateEntity,
  setInsertPosition) =>
  useCallback(
    async (e, insertPosition) => {
      e.preventDefault();
      e.stopPropagation();


      if (!insertPosition) return;
      if (insertPosition.type !== 'between') return;
      const { beforeId, parentId } = insertPosition;


      const raw = e.dataTransfer.getData(DRAG_MIME) || "";
      if (!raw.startsWith(DRAG_PREFIX)) return;
      const draggedId = raw.slice(DRAG_PREFIX.length);
      if (!draggedId) return;

      // Always read fresh store state at drop time
      const { byId: relationById, byTypeBySource } = useRelationsStore.getState();
      const containsBySource = byTypeBySource?.contains ?? {}; // used only by isDescendant
      const { byId } = useEntitiesStore.getState();

      // Multi-select support
      const sel = useStateStore.getState().state?.selectedEntityIds || [];
      const selectedIds = Array.isArray(sel) ? sel.filter(Boolean) : [];
      const idsToMove = Array.from(new Set(selectedIds.length > 0 ? selectedIds : [draggedId]));

      // Helper: get current ordered siblings for a parent — scans byId directly
      // to bypass any index staleness.
      const getSiblings = (pId) => {
        if (pId === null) {
          // Root: entities with NO active incoming contains relation
          return Object.values(byId)
            .filter(e => e && !e.deleted_at)
            .filter(e => {
              return !Object.values(relationById).some(
                r => r && !r.deleted_at && r.type === 'contains' && r.target === e.id
              );
            })
            .map(e => ({ entityId: e.id, relId: null, sortOrder: e.data?.sortOrder ?? Infinity }))
            .sort((a, b) => a.sortOrder === Infinity && b.sortOrder === Infinity ? 0 : a.sortOrder - b.sortOrder);
        } else {
          // Nested: entities whose active contains relation has source === pId
          return Object.values(relationById)
            .filter(r => r && !r.deleted_at && r.type === 'contains' && r.source === pId)
            .filter(r => {
              const ent = byId[r.target];
              return ent && !ent.deleted_at;
            })
            .map(r => ({ entityId: r.target, relId: r.id, sortOrder: r.data?.sortOrder ?? Infinity }))
            .sort((a, b) => a.sortOrder === Infinity && b.sortOrder === Infinity ? 0 : a.sortOrder - b.sortOrder);
        }
      };

      // Helper: write clean 1,2,3... sortOrders to all siblings in a parent
      // Fire all sortOrder writes in parallel — one store-update batch instead of N sequential re-renders
      const normalizeSiblings = (ordered, pId) => {
        const promises = [];
        for (let i = 0; i < ordered.length; i++) {
          const { entityId, relId } = ordered[i];
          const newOrder = i + 1;
          if (pId === null) {
            const ent = byId[entityId];
            updateEntity(entityId, { data: { ...(ent?.data || {}), sortOrder: newOrder } });
          } else {
            if (relId) promises.push(updateRelation(relId, { data: { sortOrder: newOrder } }));
          }
        }
        return Promise.all(promises);
      };

      for (const entId of idsToMove) {
        if (!entId) continue;
        if (entId === parentId) continue;
        if (parentId && isDescendant(entId, parentId, containsBySource, relationById)) {
          continue;
        }

        // ── Determine same-parent vs reparent ────────────────────────────────
        // Bypass the byTypeBySource/byTypeByTarget indexes entirely — scan byId
        // directly so we are never affected by index staleness between optimistic
        // updates.
        //
        // existingRel  = live contains relation from parentId → entId (if any)
        // oldRel       = live contains relation from ANY parent → entId (for deletion)
        let existingRel = null;
        let oldRel = null;

        for (const rel of Object.values(relationById)) {
          if (!rel || rel.deleted_at || rel.type !== 'contains') continue;
          if (rel.target !== entId) continue;
          if (!oldRel) oldRel = rel; // first active parent found
          if (parentId !== null && rel.source === parentId) {
            existingRel = rel; // exact match for target parent
          }
        }

        const isSameParent = parentId === null
          ? oldRel === null          // root: same-parent if entity has no active contains parent at all
          : existingRel !== null;    // nested: same-parent if parentId→entId relation exists


        if (isSameParent) {
          // ── Same parent: reorder only, never touch the relation itself ────
          const siblings = getSiblings(parentId);
          const without = siblings.filter(s => s.entityId !== entId);
          let insertIndex = beforeId === '__end__'
            ? without.length
            : without.findIndex(s => s.entityId === beforeId);
          if (insertIndex === -1) insertIndex = without.length;
          // Preserve the existing sibling entry (carries correct relId)
          const entryForEnt = siblings.find(s => s.entityId === entId)
            ?? { entityId: entId, relId: existingRel?.id ?? null, sortOrder: Infinity };
          const reordered = [...without.slice(0, insertIndex), entryForEnt, ...without.slice(insertIndex)];
          await normalizeSiblings(reordered, parentId);
        } else {
          // ── Different parent: delete old relation, create new one ─────────
          if (oldRel) await deleteRelation([oldRel.id]);

          const targetSiblings = getSiblings(parentId).filter(s => s.entityId !== entId);
          let insertIndex = beforeId === '__end__'
            ? targetSiblings.length
            : targetSiblings.findIndex(s => s.entityId === beforeId);
          if (insertIndex === -1) insertIndex = targetSiblings.length;

          if (parentId === null) {
            const reordered = [...targetSiblings.slice(0, insertIndex), { entityId: entId, relId: null }, ...targetSiblings.slice(insertIndex)];
            await normalizeSiblings(reordered, null);
          } else {
            await createRelation({
              type: 'contains',
              source: parentId,
              target: entId,
              bidirectional: 0,
              data: { sortOrder: insertIndex + 1 },
            });
            // Re-read fresh state after creation so normalize has the real relId
            const { byTypeBySource: freshBTS, byId: freshRelById } = useRelationsStore.getState();
            const freshRelId = (freshBTS?.contains?.[parentId] || []).find(rid => {
              const r = freshRelById[rid];
              return r && !r.deleted_at && r.target === entId;
            }) ?? null;
            const reordered = [
              ...targetSiblings.slice(0, insertIndex),
              { entityId: entId, relId: freshRelId },
              ...targetSiblings.slice(insertIndex),
            ];
            await Promise.all(reordered.map(({ relId }, i) =>
              relId ? updateRelation(relId, { data: { sortOrder: i + 1 } }) : Promise.resolve()
            ));
          }
        }
      }

      useStateStore.getState().update({ selectedEntityIds: [] });
      setInsertPosition(null);
    },
    [createRelation, deleteRelation, updateRelation, updateEntity, setInsertPosition]
  );


// ── Custom sort: drop on sidebar background (promote to root) ─────────────────
export const useDropOntoBackground = (deleteRelation, updateEntity) =>
  useCallback(
    async (e) => {
      e.preventDefault();
      e.stopPropagation();

      const raw = e.dataTransfer.getData(DRAG_MIME) || "";
      if (!raw.startsWith(DRAG_PREFIX)) return;
      const draggedId = raw.slice(DRAG_PREFIX.length);
      if (!draggedId) return;

      // Read fresh store state at drop time — scan byId directly
      const { byId: relationById } = useRelationsStore.getState();
      const { byId } = useEntitiesStore.getState();

      const sel = useStateStore.getState().state?.selectedEntityIds || [];
      const selectedIds = Array.isArray(sel) ? sel.filter(Boolean) : [];
      const idsToMove = Array.from(new Set(selectedIds.length > 0 ? selectedIds : [draggedId]));

      for (const entId of idsToMove) {
        // Find active contains relations pointing at this entity
        const activeRels = Object.values(relationById)
          .filter(r => r && !r.deleted_at && r.type === 'contains' && r.target === entId);

        if (activeRels.length === 0) continue; // already root

        await Promise.all(activeRels.map(rel => deleteRelation([rel.id])));

        // Place at the end of root by using max existing root sortOrder + 1
        const maxSortOrder = Math.max(0, ...Object.values(byId)
          .filter(e => e && !e.deleted_at)
          .filter(e => !Object.values(relationById).some(
            r => r && !r.deleted_at && r.type === 'contains' && r.target === e.id
          ))
          .map(e => e.data?.sortOrder)
          .filter(n => typeof n === 'number' && n !== Infinity));

        const ent = byId[entId];
        updateEntity(entId, { data: { ...(ent?.data || {}), sortOrder: maxSortOrder + 1 } });
      }

      useStateStore.getState().update({ selectedEntityIds: [] });
    },
    [deleteRelation, updateEntity]
  );


export const useEntityDragAndDropHandlers = (createRelation, deleteRelation, containedBy, containsBySource, relationById, setDroppingOntoId) => {
    const handleDragStart = useStartDraggingEntity();
    const handleDragOver = useDraggingOverEntity();
    const handleDrop = useDropOntoEntity(
        createRelation, 
        deleteRelation, 
        containedBy, 
        containsBySource, 
        relationById, 
        setDroppingOntoId
    );

    return {
        handleDragStart,
        handleDragOver,
        handleDrop
    };
};








export const useEntityContextMenu = (openMenu, getLocalRels, createRelation, containsBySource, relationById) => useCallback((e, ent, parent) => {
    e.preventDefault();
    if (ent?.deleted_at) {
        openMenu('hard-delete-entity-menu', {
            type: 'hard-delete-entity-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.target.getBoundingClientRect(),
            entity: ent,
        });
    } else {
        let containsRel = getLocalRels(ent.id)?.find(rel => rel.type === "contains" && rel.source === parent?.id && rel?.target === ent?.id);
        const selectedEntityIds = useStateStore.getState().state?.selectedEntityIds || [];
        openMenu('entity-menu', {
            type: 'entity-menu',
            position: {
                x: e.clientX,
                y: e.clientY,
            },
            anchorRect: e.target.getBoundingClientRect(),
            entity: ent,
            containsRel: containsRel,
            selectedEntityIds: Array.isArray(selectedEntityIds) ? selectedEntityIds.filter(Boolean) : [],
            onCreateEntity: async (newEnt) => {
                await createRelation({
                    type: 'contains',
                    source: ent?.id,
                    target: newEnt?.id
                });
            },
            onSelectEntity: async (sel) => {
                if (isDescendant(sel?.id, ent?.id, containsBySource, relationById)) {
                    console.warn("Blocked drop: cannot drop a parent onto its descendant");
                    return;
                };

                await createRelation({
                    type: 'contains',
                    source: ent?.id,
                    target: sel?.id
                });
            }
        });
    }
    
}, [openMenu, getLocalRels, createRelation, containsBySource, relationById]);




export const useEntityClick = (ui, updateUI) => useCallback((e, ent, nestedId) => {
    const key = nestedId ?? ent.id;
    let openedEntities = [...(ui?.openedEntities || [])];
    if (openedEntities.includes(key)) {
        openedEntities = openedEntities.filter((id) => id !== key);
    } else {
        openedEntities.push(key);
    }
    updateUI({ openedEntities });
}, [ui?.openedEntities, updateUI]);







export const useSelectType = (onSelect) => useCallback((e) => {
    let types = useTypesStore.getState().types;
    const bucket = types?.entity || {};

    let collection = Object.keys(bucket)
        .sort((a, b) => a.localeCompare(b))
        .map(t => ({
            label: capitalize(t),
            icon: t,
            action: () => onSelect(t)
    }));

    const openMenu = useMenuStore.getState().openRoot;
    openMenu('seleect-type-menu', {
        type: 'selection-menu',
        position: {
            x: e.clientX,
            y: e.clientY
        },
        collection,
        onRemove: () => onSelect(null)
    });
}, [ onSelect ]);







export const useSelectSubtype = (type, onSelect) => useCallback((e) => {
    let types = useTypesStore.getState().types;
    const bucket = types?.entity || {};
    const typeObj = bucket?.[type] || {};
    const subtypes = typeObj?.subtypes || {};

    let collection = Object.keys(subtypes)
        .sort((a, b) => a.localeCompare(b))
        .map(t => ({
            label: capitalize(t),
            icon: t,
            action: () => onSelect(t)
    }));

    const openMenu = useMenuStore.getState().openRoot;
    openMenu('select-subtype-menu', {
        type: 'selection-menu',
        position: {
            x: e.clientX,
            y: e.clientY
        },
        collection,
        onRemove: () => onSelect(null)
    });
}, [ type, onSelect ]);


// Normalizes sortOrder to clean 1,2,3... integers for every entity group
// (root entities + each parent's children). Safe to call on mount / mode switch.
// Scans byId directly — never relies on potentially-stale indexes.
export const useNormalizeCustomOrder = () => {
  const updateRelation = useRelationsStore((s) => s.update);
  const updateEntity = useEntitiesStore((s) => s.update);

  return useCallback(async () => {
    const { byId: relationById } = useRelationsStore.getState();
    const { byId } = useEntitiesStore.getState();

    // Collect all unique parent IDs (including null = root)
    const parentIds = new Set([null]);
    for (const rel of Object.values(relationById)) {
      if (!rel || rel.deleted_at || rel.type !== 'contains') continue;
      parentIds.add(rel.source);
    }

    for (const pId of parentIds) {
      let siblings;
      if (pId === null) {
        // Root: entities with no active incoming contains relation
        siblings = Object.values(byId)
          .filter(e => e && !e.deleted_at)
          .filter(e => !Object.values(relationById).some(
            r => r && !r.deleted_at && r.type === 'contains' && r.target === e.id
          ))
          .map(e => ({ entityId: e.id, relId: null, sortOrder: e.data?.sortOrder ?? Infinity }))
          .sort((a, b) => a.sortOrder === Infinity && b.sortOrder === Infinity ? 0 : a.sortOrder - b.sortOrder);
      } else {
        siblings = Object.values(relationById)
          .filter(r => r && !r.deleted_at && r.type === 'contains' && r.source === pId)
          .filter(r => { const ent = byId[r.target]; return ent && !ent.deleted_at; })
          .map(r => ({ entityId: r.target, relId: r.id, sortOrder: r.data?.sortOrder ?? Infinity }))
          .sort((a, b) => a.sortOrder === Infinity && b.sortOrder === Infinity ? 0 : a.sortOrder - b.sortOrder);
      }

      // Fire all writes in parallel per group
      const promises = siblings.map(({ entityId, relId }, i) => {
        const newOrder = i + 1;
        if (pId === null) {
          const ent = byId[entityId];
          updateEntity(entityId, { data: { ...(ent?.data || {}), sortOrder: newOrder } });
          return Promise.resolve();
        } else {
          return relId ? updateRelation(relId, { data: { sortOrder: newOrder } }) : Promise.resolve();
        }
      });
      await Promise.all(promises);
    }
  }, [updateRelation, updateEntity]);
};
