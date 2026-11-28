/**
 * useDropHandlers.js
 *
 * Extracted from CartographySurface.jsx — drag-and-drop handlers for:
 *   • Landmass drops from the procedural settings panel
 *   • Entity drops from the sidebar (creates region or location)
 *   • Surface-level dragOver / drop routing
 */

import { useCallback } from "react";
import { useRelationsStore } from "../../../../stores/useRelationsStore";
import { ID } from "../../../../utils/helpers";


/**
 * Drop a landmass configuration onto the map from the settings panel.
 */
export const useDropLandmass = (
  hostRef, panRef, zoomRef, mapLayersRef, selectedLayerId, updateLayerRef, pushHistoryRef,
) => {
  return useCallback((e) => {
    const raw = e.dataTransfer.getData('application/landmass');
    if (!raw) return;
    e.preventDefault();

    const config = JSON.parse(raw);
    const rect   = hostRef.current.getBoundingClientRect();
    const worldX = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
    const worldY = (e.clientY - rect.top  - panRef.current.y) / zoomRef.current;

    const layers = mapLayersRef.current || [];
    const target = layers.find((l) => l.id === selectedLayerId && l.type === 'procedural')
                ?? layers.find((l) => l.type === 'procedural');
    if (!target) return;

    const newItem = {
      id:              `landmass-${ID()}`,
      x:               worldX,
      y:               worldY,
      size:            config.size            ?? 800,
      seed:            config.seed            ?? 0,
      scale:           config.scale           ?? 4,
      octaves:         config.octaves         ?? 6,
      persistence:     config.persistence     ?? 0.5,
      lacunarity:      config.lacunarity      ?? 2.0,
      waterLevel:      config.waterLevel      ?? 0.45,
      falloffStrength: config.falloffStrength ?? 1.8,
      contours:        config.contours        ?? [],
      ...(target.landmassGroup ? { group: target.landmassGroup } : {}),
    };

    const oldCollection = [...(target.collection || [])];
    const newCollection = [...oldCollection, newItem];
    updateLayerRef.current(target.id, { collection: newCollection });
    pushHistoryRef.current?.({
      type: 'Add Landmass',
      undo: () => updateLayerRef.current(target.id, { collection: oldCollection }),
      redo: () => updateLayerRef.current(target.id, { collection: newCollection }),
    });
  }, [selectedLayerId]);
};


/**
 * Drop an entity from the sidebar to create a region on the active region layer.
 */
export const useDropEntity = (
  hostRef, panRef, zoomRef, mapLayersRef, selectedLayerId, updateLayerRef, pushHistoryRef,
) => {
  return useCallback((e) => {
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw?.startsWith('entity:')) return;
    const entId = raw.slice('entity:'.length);
    if (!entId) return;

    const layers = mapLayersRef.current || [];
    const target = layers.find((l) => l.id === selectedLayerId && l.type === 'region');
    if (!target) return;

    e.preventDefault();
    e.stopPropagation();

    const rect   = hostRef.current.getBoundingClientRect();
    const worldX = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
    const worldY = (e.clientY - rect.top  - panRef.current.y) / zoomRef.current;

    // Default circular region (16 vertices, radius 100 world-px)
    const R = 100;
    const N = 16;
    const pts = [];
    for (let i = 0; i < N; i++) {
      const a = (2 * Math.PI * i) / N;
      pts.push({ x: Math.cos(a) * R, y: Math.sin(a) * R });
    }

    const regionGroup = target.regionGroup || undefined;
    const newItem = {
      id: `region-${ID()}`,
      entityId: entId,
      x: worldX,
      y: worldY,
      opacity: 0.5,
      points: pts,
      ...(regionGroup ? { group: regionGroup } : {}),
    };

    const oldCollection = [...(target.collection || [])];
    const newCollection = [...oldCollection, newItem];
    updateLayerRef.current(target.id, { collection: newCollection });
    pushHistoryRef.current?.({
      type: 'Add Region',
      undo: () => updateLayerRef.current(target.id, { collection: oldCollection }),
      redo: () => updateLayerRef.current(target.id, { collection: newCollection }),
    });
  }, [selectedLayerId]);
};


/**
 * Drop an entity from the sidebar to create a location pin on the active location layer.
 */
export const useDropEntityLocation = (
  hostRef, panRef, zoomRef, mapLayersRef, selectedLayerId, updateLayerRef, pushHistoryRef,
) => {
  return useCallback((e) => {
    const raw = e.dataTransfer.getData('text/plain');
    if (!raw?.startsWith('entity:')) return;
    const entId = raw.slice('entity:'.length);
    if (!entId) return;

    const layers = mapLayersRef.current || [];
    const target = layers.find((l) => l.id === selectedLayerId && l.type === 'location');
    if (!target) return;

    e.preventDefault();
    e.stopPropagation();

    const rect   = hostRef.current.getBoundingClientRect();
    const worldX = (e.clientX - rect.left - panRef.current.x) / zoomRef.current;
    const worldY = (e.clientY - rect.top  - panRef.current.y) / zoomRef.current;

    const locationGroup = target.locationGroup || undefined;
    const newItem = {
      id: `location-${ID()}`,
      entityId: entId,
      x: worldX,
      y: worldY,
      format: 'pin',
      ...(locationGroup ? { group: locationGroup } : {}),
    };

    const oldCollection = [...(target.collection || [])];
    const newCollection = [...oldCollection, newItem];
    updateLayerRef.current(target.id, { collection: newCollection });
    if (target.containedByEntityId) {
      useRelationsStore.getState().create({ type: 'contains', source: target.containedByEntityId, target: entId });
    }
    pushHistoryRef.current?.({
      type: 'Add Location',
      undo: () => updateLayerRef.current(target.id, { collection: oldCollection }),
      redo: () => updateLayerRef.current(target.id, { collection: newCollection }),
    });
  }, [selectedLayerId]);
};


/**
 * Surface-level dragOver handler — accept landmass and entity drops.
 */
export const useSurfaceDragOver = (selectedLayerId, mapLayersRef) => {
  return useCallback((e) => {
    if (e.dataTransfer.types.includes('application/landmass')) { e.preventDefault(); return; }
    if (e.dataTransfer.types.includes('text/plain')) {
      const layers = mapLayersRef.current || [];
      if (layers.some((l) => l.id === selectedLayerId && (l.type === 'region' || l.type === 'location'))) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
      }
    }
  }, [selectedLayerId]);
};


/**
 * Surface-level drop handler — routes to the correct handler based on
 * data transfer type and active layer type.
 */
export const useSurfaceDrop = (
  onDropLandmass, onDropEntity, onDropEntityLocation,
  selectedLayerId, mapLayersRef,
) => {
  return useCallback((e) => {
    if (e.dataTransfer.types.includes('application/landmass')) { onDropLandmass(e); return; }
    const layers = mapLayersRef.current || [];
    const active = layers.find((l) => l.id === selectedLayerId);
    if (active?.type === 'location') { onDropEntityLocation(e); return; }
    onDropEntity(e);
  }, [onDropLandmass, onDropEntity, onDropEntityLocation, selectedLayerId]);
};
