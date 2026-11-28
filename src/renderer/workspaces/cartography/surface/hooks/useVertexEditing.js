/**
 * useVertexEditing.js
 *
 * Extracted from CartographySurface.jsx — vertex editing sessions for
 * regions and roads. Includes start / save / cancel handlers and
 * auto-cancel effects when the selection changes away.
 */

import { useCallback, useEffect } from "react";
import { resolveTimestampedItem } from "../utils/timestamps";

let _vertexId = 0;
export function nextVertexId() { return `vtx-${++_vertexId}`; }


/**
 * Build an editing session object from an overlay item.
 * Resolves timestamps, computes absolute vertex positions.
 */
function buildEditingSession(item, mapLayersRef, currentAbsRef, extraFields) {
  const layers = mapLayersRef.current || [];
  let freshItem = item;
  for (const layer of layers) {
    const found = (layer.collection || []).find((i) => i.id === item.id);
    if (found) { freshItem = { ...found, layerId: item.layerId ?? layer.id }; break; }
  }
  const resolved = resolveTimestampedItem(freshItem, currentAbsRef.current);
  const anchorX = resolved.x ?? 0;
  const anchorY = resolved.y ?? 0;
  const absPoints = (resolved.points || []).map((p) => ({
    x: p.x + anchorX,
    y: p.y + anchorY,
    _id: nextVertexId(),
  }));
  return {
    itemId: freshItem.id,
    layerId: freshItem.layerId,
    anchorX,
    anchorY,
    points: absPoints,
    ...extraFields(freshItem),
  };
}

/**
 * Save a vertex editing session back to the layer store.
 */
function saveSession(editingRef, setEditing, mapLayersRef, updateLayerRef, pushHistoryRef, historyLabel) {
  const session = editingRef.current;
  if (!session) return;
  const { itemId, layerId, anchorX, anchorY, points } = session;
  const layers = mapLayersRef.current || [];
  const layer = layers.find((l) => l.id === layerId);
  if (!layer) return;
  const oldCollection = [...(layer.collection || [])];
  const relPoints = points.map((p) => ({ x: p.x - anchorX, y: p.y - anchorY }));
  const newCollection = (layer.collection || []).map((item) => {
    if (item.id !== itemId) return item;
    return { ...item, points: relPoints };
  });
  updateLayerRef.current(layerId, { collection: newCollection });
  pushHistoryRef.current?.({
    type: historyLabel,
    undo: () => updateLayerRef.current(layerId, { collection: oldCollection }),
    redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
  });
  editingRef.current = null;
  setEditing(null);
}


export const useVertexEditing = (
  mapLayersRef, updateLayerRef, pushHistoryRef, currentAbsRef,
  editingRegionRef, setEditingRegion,
  editingRoadRef, setEditingRoad,
  selected,
) => {
  // ── Region vertex editing ───────────────────────────────────────────────

  const onEditVertices = useCallback((regionItem) => {
    const session = buildEditingSession(regionItem, mapLayersRef, currentAbsRef, (fresh) => ({
      color: fresh.bgColor || fresh.color || null,
      opacity: fresh.opacity ?? 0.2,
    }));
    editingRegionRef.current = session;
    setEditingRegion(session);
  }, []);

  const onSaveVertices = useCallback(() => {
    saveSession(editingRegionRef, setEditingRegion, mapLayersRef, updateLayerRef, pushHistoryRef, 'Edit Region Vertices');
  }, []);

  const onCancelVertices = useCallback(() => {
    editingRegionRef.current = null;
    setEditingRegion(null);
  }, []);

  // ── Road vertex editing ─────────────────────────────────────────────────

  const onEditRoadVertices = useCallback((roadItem) => {
    const session = buildEditingSession(roadItem, mapLayersRef, currentAbsRef, (fresh) => ({
      color: fresh.color || null,
      opacity: fresh.opacity ?? 1,
    }));
    editingRoadRef.current = session;
    setEditingRoad(session);
  }, []);

  const onSaveRoadVertices = useCallback(() => {
    saveSession(editingRoadRef, setEditingRoad, mapLayersRef, updateLayerRef, pushHistoryRef, 'Edit Road Vertices');
  }, []);

  const onCancelRoadVertices = useCallback(() => {
    editingRoadRef.current = null;
    setEditingRoad(null);
  }, []);

  // ── Auto-cancel on deselection ──────────────────────────────────────────

  useEffect(() => {
    if (!editingRegionRef.current) return;
    const editingId = editingRegionRef.current.itemId;
    if (!selected?.region || selected.region.id !== editingId) {
      editingRegionRef.current = null;
      setEditingRegion(null);
    }
  }, [selected]);

  useEffect(() => {
    if (!editingRoadRef.current) return;
    const editingId = editingRoadRef.current.itemId;
    if (!selected?.road || selected.road.id !== editingId) {
      editingRoadRef.current = null;
      setEditingRoad(null);
    }
  }, [selected]);

  return {
    onEditVertices,
    onSaveVertices,
    onCancelVertices,
    onEditRoadVertices,
    onSaveRoadVertices,
    onCancelRoadVertices,
  };
};
