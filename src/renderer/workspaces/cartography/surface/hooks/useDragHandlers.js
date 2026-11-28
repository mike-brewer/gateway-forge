/**
 * useDragHandlers.js
 *
 * Extracted from CartographySurface.jsx — drag-end handlers for all overlay
 * entity types: pins, regions, roads, text annotations.
 * Also includes text width/rotation change handlers.
 */

import { useCallback } from "react";


/**
 * Generic drag-end handler factory for overlay entities.
 * Supports both single and multi-drag (peer elements move by the same delta).
 */
function useDragEnd(selectedIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, typeSingular, typePlural) {
  return useCallback((itemId, layerId, newX, newY) => {
    const layers = mapLayersRef.current || [];
    const layer = layers.find((l) => l.id === layerId);
    if (!layer) return;
    const selIds = selectedIdsRef.current;
    const isMulti = selIds && selIds.size > 1 && selIds.has(itemId);
    const oldCollection = [...(layer.collection || [])];
    if (isMulti) {
      const orig = oldCollection.find((i) => i.id === itemId);
      const dx = newX - (orig?.x ?? 0);
      const dy = newY - (orig?.y ?? 0);
      const newCollection = oldCollection.map((item) =>
        selIds.has(item.id) ? { ...item, x: (item.x ?? 0) + dx, y: (item.y ?? 0) + dy } : item
      );
      updateLayerRef.current(layerId, { collection: newCollection });
      pushHistoryRef.current?.({
        type: `Move ${typePlural}`,
        undo: () => updateLayerRef.current(layerId, { collection: oldCollection }),
        redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
      });
    } else {
      const newCollection = oldCollection.map((item) => {
        if (item.id !== itemId) return item;
        return { ...item, x: newX, y: newY };
      });
      updateLayerRef.current(layerId, { collection: newCollection });
      pushHistoryRef.current?.({
        type: `Move ${typeSingular}`,
        undo: () => updateLayerRef.current(layerId, { collection: oldCollection }),
        redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
      });
    }
  }, []);
}

export const usePinDragEnd = (selectedLocationIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef) =>
  useDragEnd(selectedLocationIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, 'Pin', 'Pins');

export const useRegionDragEnd = (selectedRegionIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef) =>
  useDragEnd(selectedRegionIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, 'Region', 'Regions');

export const useRoadDragEnd = (selectedRoadIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef) =>
  useDragEnd(selectedRoadIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, 'Road', 'Roads');

export const useTextDragEnd = (selectedTextIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef) =>
  useDragEnd(selectedTextIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, 'Text', 'Text Items');


/**
 * Handler for inline text width changes (drag resize).
 */
export const useTextWidthChange = (mapLayersRef, updateLayerRef, pushHistoryRef, setSelected) => {
  return useCallback((textId, layerId, newWidth) => {
    const layers = mapLayersRef.current || [];
    const layer = layers.find((l) => l.id === layerId);
    if (!layer) return;
    const oldCollection = [...(layer.collection || [])];
    const newCollection = oldCollection.map((item) =>
      item.id === textId ? { ...item, width: newWidth } : item
    );
    updateLayerRef.current(layerId, { collection: newCollection });
    setSelected((prev) => {
      if (prev?.text?.id === textId) return { ...prev, text: { ...prev.text, width: newWidth } };
      return prev;
    });
    pushHistoryRef.current?.({
      type: 'Resize Text',
      undo: () => updateLayerRef.current(layerId, { collection: oldCollection }),
      redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
    });
  }, []);
};


/**
 * Handler for text rotation changes.
 */
export const useTextRotationChange = (mapLayersRef, updateLayerRef, pushHistoryRef, setSelected) => {
  return useCallback((textId, layerId, newRotation) => {
    const layers = mapLayersRef.current || [];
    const layer = layers.find((l) => l.id === layerId);
    if (!layer) return;
    const oldCollection = [...(layer.collection || [])];
    const newCollection = oldCollection.map((item) =>
      item.id === textId ? { ...item, rotation: newRotation } : item
    );
    updateLayerRef.current(layerId, { collection: newCollection });
    setSelected((prev) => {
      if (prev?.text?.id === textId) return { ...prev, text: { ...prev.text, rotation: newRotation } };
      return prev;
    });
    pushHistoryRef.current?.({
      type: 'Rotate Text',
      undo: () => updateLayerRef.current(layerId, { collection: oldCollection }),
      redo: () => updateLayerRef.current(layerId, { collection: newCollection }),
    });
  }, []);
};
