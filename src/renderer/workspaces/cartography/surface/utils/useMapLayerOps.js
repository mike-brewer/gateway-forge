/**
 * useMapLayerOps.js
 *
 * Centralised, collaboration-safe helpers for mutating `entity.data.mapLayers`.
 *
 * KEY DESIGN DECISIONS
 * --------------------
 * 1. **Read-latest-then-write** – Every operation reads `useEntitiesStore.getState()`
 *    immediately before composing the write, keeping the conflict window as
 *    narrow as possible.  The entity store's shallow merge on `data` will
 *    overlay our `mapLayers` onto the latest state from the CRDT transport.
 *
 * 2. **Single write per operation** – Each helper produces exactly one
 *    `updateEntity(entityId, { data: { ...currentData, mapLayers } })`
 *    call.  This keeps undo/redo clean and limits network traffic to one
 *    binary frame per action.
 *
 * 3. **Undo/redo helpers** – Operations that accept a `pushHistory` callback
 *    will record undo/redo using the *same* read-latest-then-write approach
 *    (they snapshot `oldMapLayers` at call-time and write it back on undo).
 *
 * 4. **Item-level granularity** – For collection-heavy layers (locations,
 *    regions, roads, stamps, text annotations) we expose fine-grained
 *    `addCollectionItem`, `removeCollectionItem`, `updateCollectionItem`
 *    helpers so callers never need to build full arrays themselves.
 */

import { useCallback, useMemo, useRef } from "react";
import { useEntitiesStore } from "../../../../stores/useEntitiesStore";
import { ID } from "../../../../utils/helpers";


// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Read the LATEST entity data from the store (not a React subscription). */
function _latestData(entityId) {
  return useEntitiesStore.getState().byId[entityId]?.data || {};
}

function _latestLayers(entityId) {
  return _latestData(entityId).mapLayers || [];
}

/** Build a full data patch that replaces mapLayers while preserving other data keys. */
function _buildDataPatch(entityId, newMapLayers) {
  const currentData = _latestData(entityId);
  return { ...currentData, mapLayers: newMapLayers };
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * Returns a stable bag of layer-mutation helpers bound to `entityId`.
 *
 * All helpers are **memoised** on `entityId` so they can be passed as
 * stable refs to child components or stored on a ref.
 */
export function useMapLayerOps(entityId) {
  const updateEntity = useEntitiesStore((s) => s.update);
  const updateEntityRef = useRef(updateEntity);
  updateEntityRef.current = updateEntity;

  // -- Shorthand writer ---------------------------------------------------
  const write = useCallback(
    (newMapLayers) =>
      updateEntityRef.current(entityId, { data: _buildDataPatch(entityId, newMapLayers) }),
    [entityId],
  );

  // -- Layer-level ops ----------------------------------------------------

  /** Shallow-merge `patch` into the layer with `layerId`. */
  const updateLayer = useCallback(
    (layerId, patch) => {
      const layers = _latestLayers(entityId);
      write(layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)));
    },
    [entityId, write],
  );

  /** Add a new layer.  Returns the new layer object (with generated id). */
  const addLayer = useCallback(
    (partialLayer, pushHistory) => {
      const oldLayers = [..._latestLayers(entityId)];
      const newLayer = { id: `layer-${ID()}`, collection: [], ...partialLayer };
      const newLayers = [...oldLayers, newLayer];
      write(newLayers);
      pushHistory?.({
        type: 'Create Layer',
        undo: () => { write([..._latestLayers(entityId).filter((l) => l.id !== newLayer.id)]); },
        redo: () => {
          const current = _latestLayers(entityId);
          if (!current.find((l) => l.id === newLayer.id)) write([...current, newLayer]);
        },
      });
      return newLayer;
    },
    [entityId, write],
  );

  /** Delete a layer by id. */
  const deleteLayer = useCallback(
    (layerId, pushHistory) => {
      const oldLayers = [..._latestLayers(entityId)];
      const deleted = oldLayers.find((l) => l.id === layerId);
      const newLayers = oldLayers.filter((l) => l.id !== layerId);
      write(newLayers);
      pushHistory?.({
        type: 'Delete Layer',
        undo: () => {
          const current = _latestLayers(entityId);
          if (!current.find((l) => l.id === layerId) && deleted) write([...current, deleted]);
        },
        redo: () => { write(_latestLayers(entityId).filter((l) => l.id !== layerId)); },
      });
    },
    [entityId, write],
  );

  /** Deep-clone a layer and append it. */
  const duplicateLayer = useCallback(
    (layerId, pushHistory) => {
      const oldLayers = [..._latestLayers(entityId)];
      const source = oldLayers.find((l) => l.id === layerId);
      if (!source) return null;
      const clone = JSON.parse(JSON.stringify(source));
      clone.id = `layer-${ID()}`;
      clone.name = `${source.name} (Copy)`;
      const newLayers = [...oldLayers, clone];
      write(newLayers);
      pushHistory?.({
        type: 'Duplicate Layer',
        undo: () => { write(_latestLayers(entityId).filter((l) => l.id !== clone.id)); },
        redo: () => {
          const current = _latestLayers(entityId);
          if (!current.find((l) => l.id === clone.id)) write([...current, clone]);
        },
      });
      return clone;
    },
    [entityId, write],
  );

  /** Reorder layers by moving `fromIndex` to `toIndex`. */
  const reorderLayers = useCallback(
    (fromIndex, toIndex, pushHistory) => {
      if (fromIndex === toIndex) return;
      const oldLayers = [..._latestLayers(entityId)];
      const reordered = [...oldLayers];
      const [moved] = reordered.splice(fromIndex, 1);
      reordered.splice(toIndex, 0, moved);
      write(reordered);
      pushHistory?.({
        type: 'Reorder Layers',
        undo: () => write(oldLayers),
        redo: () => {
          const cur = [..._latestLayers(entityId)];
          const [m] = cur.splice(fromIndex, 1);
          cur.splice(toIndex, 0, m);
          write(cur);
        },
      });
    },
    [entityId, write],
  );

  // -- Collection-item ops ------------------------------------------------

  /** Add an item to a layer's `collection`. */
  const addCollectionItem = useCallback(
    (layerId, item, pushHistory) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const oldCollection = [...(layer.collection || [])];
      const newCollection = [...oldCollection, item];
      updateLayer(layerId, { collection: newCollection });
      pushHistory?.({
        type: 'Add Item',
        undo: () => updateLayer(layerId, { collection: oldCollection }),
        redo: () => updateLayer(layerId, { collection: newCollection }),
      });
    },
    [entityId, updateLayer],
  );

  /** Remove an item from a layer's `collection` by item id. */
  const removeCollectionItem = useCallback(
    (layerId, itemId, pushHistory) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const oldCollection = [...(layer.collection || [])];
      const newCollection = oldCollection.filter((it) => it.id !== itemId);
      updateLayer(layerId, { collection: newCollection });
      pushHistory?.({
        type: 'Remove Item',
        undo: () => updateLayer(layerId, { collection: oldCollection }),
        redo: () => updateLayer(layerId, { collection: newCollection }),
      });
    },
    [entityId, updateLayer],
  );

  /** Shallow-merge `patch` into one collection item (matched by `item.id`). */
  const updateCollectionItem = useCallback(
    (layerId, itemId, patch) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const newCollection = (layer.collection || []).map((it) =>
        it.id === itemId ? { ...it, ...patch } : it,
      );
      updateLayer(layerId, { collection: newCollection });
    },
    [entityId, updateLayer],
  );

  /** Bulk-remove items from a layer's `collection`. */
  const removeCollectionItems = useCallback(
    (layerId, itemIds, pushHistory) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const idsSet = new Set(itemIds);
      const oldCollection = [...(layer.collection || [])];
      const newCollection = oldCollection.filter((it) => !idsSet.has(it.id));
      updateLayer(layerId, { collection: newCollection });
      pushHistory?.({
        type: 'Remove Items',
        undo: () => updateLayer(layerId, { collection: oldCollection }),
        redo: () => updateLayer(layerId, { collection: newCollection }),
      });
    },
    [entityId, updateLayer],
  );

  // -- Paint-stroke ops (procedural layers) --------------------------------

  /** Append a paint stroke to a procedural layer. */
  const addPaintStroke = useCallback(
    (layerId, stroke, pushHistory) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const existing = layer.paintStrokes || [];
      const newStrokes = [...existing, stroke];
      updateLayer(layerId, { paintStrokes: newStrokes });
      pushHistory?.({
        type: 'Paint Stroke',
        undo: () => updateLayer(layerId, { paintStrokes: existing }),
        redo: () => updateLayer(layerId, { paintStrokes: newStrokes }),
      });
    },
    [entityId, updateLayer],
  );

  // -- Landmass ops (procedural layers) ------------------------------------

  /** Add a landmass item to a procedural layer. */
  const addLandmass = useCallback(
    (layerId, landmass, pushHistory) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const oldLandmasses = [...(layer.landmasses || [])];
      const newLandmasses = [...oldLandmasses, landmass];
      updateLayer(layerId, { landmasses: newLandmasses });
      pushHistory?.({
        type: 'Add Landmass',
        undo: () => updateLayer(layerId, { landmasses: oldLandmasses }),
        redo: () => updateLayer(layerId, { landmasses: newLandmasses }),
      });
    },
    [entityId, updateLayer],
  );

  /** Remove a landmass by its `itemId`. */
  const removeLandmass = useCallback(
    (layerId, itemId, pushHistory) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const oldLandmasses = [...(layer.landmasses || [])];
      const newLandmasses = oldLandmasses.filter((lm) => (lm.itemId ?? lm.id) !== itemId);
      updateLayer(layerId, { landmasses: newLandmasses });
      pushHistory?.({
        type: 'Remove Landmass',
        undo: () => updateLayer(layerId, { landmasses: oldLandmasses }),
        redo: () => updateLayer(layerId, { landmasses: newLandmasses }),
      });
    },
    [entityId, updateLayer],
  );

  /** Patch a single landmass item. */
  const updateLandmass = useCallback(
    (layerId, itemId, patch) => {
      const layers = _latestLayers(entityId);
      const layer = layers.find((l) => l.id === layerId);
      if (!layer) return;
      const newLandmasses = (layer.landmasses || []).map((lm) =>
        (lm.itemId ?? lm.id) === itemId ? { ...lm, ...patch } : lm,
      );
      updateLayer(layerId, { landmasses: newLandmasses });
    },
    [entityId, updateLayer],
  );

  // -- Assemble return value -----------------------------------------------

  return useMemo(
    () => ({
      // Layer CRUD
      updateLayer,
      addLayer,
      deleteLayer,
      duplicateLayer,
      reorderLayers,

      // Collection items (locations, regions, roads, stamps, text)
      addCollectionItem,
      removeCollectionItem,
      removeCollectionItems,
      updateCollectionItem,

      // Paint strokes
      addPaintStroke,

      // Landmasses
      addLandmass,
      removeLandmass,
      updateLandmass,

      // Low-level (for callers that need custom array surgery)
      write,
    }),
    [
      updateLayer, addLayer, deleteLayer, duplicateLayer, reorderLayers,
      addCollectionItem, removeCollectionItem, removeCollectionItems, updateCollectionItem,
      addPaintStroke,
      addLandmass, removeLandmass, updateLandmass,
      write,
    ],
  );
}
