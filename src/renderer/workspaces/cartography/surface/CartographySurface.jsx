// src/renderer/workspaces/cartography/surface/CartographySurface.jsx
//
// PixiJS-powered map surface that renders image layers as on-demand tiles
// fetched from the main process tile service.  Location pins, regions, and
// paths are rendered as HTML / SVG overlays via MapLayersOverlay.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as PIXI from "pixi.js";
import { Column } from "../../../common/dom";
import { useEntitiesStore } from "../../../stores/useEntitiesStore";
import { useStateStore } from "../../../stores/useStateStore";
import { ID } from "../../../utils/helpers";
import { subtractRegions } from './utils/polygonSubtract';
import { useBrushPainting, preloadBrushTextureBitmaps, useCacheInvalidator, useClickHandler, useDrawLayer, useFetchMeta, useFetchTile, useGetVisibleTiles, usePixiInitializer, useSnapPreview, useStampGhost, useUpdateTiles } from "./utils/utils";
import { TextureMemoryManager, clearBrushBitmaps } from "./utils/TextureMemoryManager";
import { SurfaceModeManager } from "./SurfaceModeManager";
import { MapLayersOverlay } from "./MapLayersOverlay";
import useKeyHandler from "../../../utils/hooks/useKeyHandler";
import { SelectedInfo } from "./SelectedInfo";
import { TimestampPanel } from "./TimestampPanel";
import { VertexEditOverlay } from "./VertexEditOverlay";
import { CreatingRegionOverlay } from "./CreatingRegionOverlay";
import { CreatingRoadOverlay } from "./CreatingRoadOverlay";
import { SnapPreviewOverlay } from "./SnapPreviewOverlay";
import { MeasureOverlay } from "./MeasureOverlay";
import { BrushPanel } from './BrushPanel';
import { MapLoadingBar } from './MapLoadingBar';
import { migrateEntityData, getSchemaVersion, CURRENT_SCHEMA_VERSION } from "./utils/mapLayerSchema";
import { toAbsoluteDate } from "../../calendar/utils/structure";

// ── extracted hooks ──────────────────────────────────────────────────────
import { useEntitySelection } from "./hooks/useEntitySelection";
import { useTimestampMenuSection, useOpenInWorkspace, useRegionContextMenu, useRoadContextMenu, usePinContextMenu, useTextContextMenu } from "./hooks/useContextMenus";
import { usePinDragEnd, useRegionDragEnd, useRoadDragEnd, useTextDragEnd, useTextWidthChange, useTextRotationChange } from "./hooks/useDragHandlers";
import { useVertexEditing } from "./hooks/useVertexEditing";
import { useDropLandmass, useDropEntity, useDropEntityLocation, useSurfaceDragOver, useSurfaceDrop } from "./hooks/useDropHandlers";



const EMPTY_ARRAY = Object.freeze([]);

// ── component ────────────────────────────────────────────────────────────────

export const CartographySurface = ({ layoutIndex, colors, entityId, pushHistory, calendar, pixiAppRef }) => {
  const hostRef = useRef(null);
  const canvasRef = useRef(null);
  const _appRef = useRef(null);
  const appRef = pixiAppRef ?? _appRef;
  const rootRef = useRef(null);
  const layerContainersRef = useRef(new Map());
  const drawLayerRef = useRef(null);

  // Transform state — refs for PixiJS callbacks, React state for overlay
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0, sx: 0, sy: 0 });
  const dimensionsRef = useRef({ width: 800, height: 600 });

  const [selected, setSelected] = useState(null);

  // Tile bookkeeping
  const textureCacheRef = useRef(new Map());
  const spriteCacheRef = useRef(new Map());
  const inflightRef = useRef(new Set());
  const metaCacheRef = useRef(new Map());
  const proceduralObjectsRef = useRef(new Map());
  const textureManagerRef = useRef(new TextureMemoryManager());
  const destroyedRef = useRef(false);
  const dirtyRef = useRef(true);
  const onClickRef = useRef(null);
  const onSelectRef = useRef(null);
  const onContextMenuRef = useRef(null);
  const creatingRegionRef = useRef(null);

  const [creatingRegion, setCreatingRegion] = useState(null);
  const setCreatingRegionRef = useRef(setCreatingRegion);
  setCreatingRegionRef.current = setCreatingRegion;

  const pendingRegionEntityRef = useRef(null);
  const editingRegionRef = useRef(null);
  const [editingRegion, setEditingRegion] = useState(null);

  const creatingRoadRef = useRef(null);
  const [creatingRoad, setCreatingRoad] = useState(null);
  const setCreatingRoadRef = useRef(setCreatingRoad);
  setCreatingRoadRef.current = setCreatingRoad;

  // Loading progress — tracks inflight tile/texture fetches
  const loadingProgressRef = useRef(0);

  const [measurePoints, setMeasurePoints] = useState(null);
  const measureStateRef    = useRef(null);
  measureStateRef.current  = measurePoints;
  const setMeasureStateRef = useRef(setMeasurePoints);
  setMeasureStateRef.current = setMeasurePoints;

  const pendingRoadEntityRef = useRef(null);
  const editingRoadRef = useRef(null);
  const [editingRoad, setEditingRoad] = useState(null);

  const pendingRegionFromLandmassRef = useRef(null);
  const pendingSubtractRegionRef = useRef(null);

  // Stamp ghost preview (follows mouse in add+stamp mode)
  const stampGhostRef = useRef(null);
  const onPointerMoveRef = useRef(null);

  // Brush painting refs + state
  const brushDownRef = useRef(null);
  const [brushSettings, _setBrushSettings] = useState({
    brushType: 'round-soft',
    brushSize: 20,
    brushTexture: null,
    brushOpacity: 1,
    eraser: false,
  });
  const setBrushSettings = useCallback((patch) => _setBrushSettings((prev) => ({ ...prev, ...patch })), []);
  const brushSettingsRef = useRef(brushSettings);
  brushSettingsRef.current = brushSettings;

  // Track selected stamp IDs for multi-select (shared with render loop via ref)
  const selectedStampIdsRef = useRef(new Set());
  // Track selected IDs for pins, regions, roads, landmasses (used for visual indicators)
  const selectedLocationIdsRef = useRef(new Set());
  const selectedRegionIdsRef = useRef(new Set());
  const selectedRoadIdsRef = useRef(new Set());
  const selectedLandmassIdsRef = useRef(new Set());
  const selectedTextIdsRef = useRef(new Set());

  const hiddenLayers = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.hiddenCartographyLayerIds ?? EMPTY_ARRAY);
  const hiddenLayerIdsRef = useRef(hiddenLayers);
  hiddenLayerIdsRef.current = hiddenLayers;

  useEffect(() => {
    const app = appRef.current;
    if (!app) return;
    app._gwfSurfaceRefs = {
      rootRef,
      zoomRef,
      panRef,
      dimensionsRef,
      dirtyRef,
      mapLayersRef,
      hiddenLayerIdsRef,
    };
    return () => {
      if (app._gwfSurfaceRefs?.rootRef === rootRef) {
        delete app._gwfSurfaceRefs;
      }
    };
  });

  const entity = useEntitiesStore((s) => s.byId[entityId]);
  const updateEntity = useEntitiesStore((s) => s.update);

  // ── schema migration — run once when entity first loads ─────────────────
  useEffect(() => {
    const data = useEntitiesStore.getState().byId[entityId]?.data;
    if (!data) return;
    if (getSchemaVersion(data) >= CURRENT_SCHEMA_VERSION) return;
    const migrated = migrateEntityData(data);
    if (migrated !== data) {
      useEntitiesStore.getState().update(entityId, { data: migrated });
    }
  }, [entityId]);

  // ── layout date → absolute day for timestamp resolution ───────────────
  const layoutDate = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.date);
  const currentAbs = useMemo(() => {
    if (!calendar) return null;

    return toAbsoluteDate(calendar, {
      day: layoutDate?.day ?? 1,
      ...(layoutDate?.intercalaryId
        ? { intercalaryId: layoutDate?.intercalaryId }
        : { month: layoutDate?.month ?? 0 }
      ),
      year: layoutDate?.year ?? 0,
    });
  }, [calendar, layoutDate]);

  const currentAbsRef = useRef(currentAbs);
  currentAbsRef.current = currentAbs;
  const layoutDateRef = useRef(layoutDate);
  layoutDateRef.current = layoutDate;
  const calendarRef = useRef(calendar);
  calendarRef.current = calendar;

  // ── entity selection (extracted to hooks/useEntitySelection.js) ─────────
  useEntitySelection(
    onSelectRef, setSelected, dirtyRef,
    selectedStampIdsRef, selectedLocationIdsRef, selectedRegionIdsRef,
    selectedRoadIdsRef, selectedLandmassIdsRef, selectedTextIdsRef,
  );

  // ── control mode ────────────────────────────────────────────────────────
  const cartographyControlMode = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.cartographyControlMode ?? 'pan');
  const keys = useKeyHandler();
  const controlMode = useMemo(() => keys.has(" ") ? 'pan' : cartographyControlMode, [cartographyControlMode, keys]);
  const controlModeRef = useRef(controlMode);
  controlModeRef.current = controlMode;

  // ── layers ──────────────────────────────────────────────────────────────
  const selectedLayerId = useStateStore((s) => s.state?.layouts?.[layoutIndex]?.cartographyLayerId);
  const mapLayers = useEntitiesStore((s) => s.byId[entityId]?.data?.mapLayers);
  const mapLayersRef = useRef(mapLayers);

  // Layers render in user-defined order (no forced type sort).
  mapLayersRef.current = mapLayers;

  const cursor = useMemo(() => {
    switch (controlMode) {
      case 'pan':     return 'move';
      case 'select':  return '';
      case 'add':     return 'copy';
      case 'brush':   return 'crosshair';
      case 'measure': return 'crosshair';
      default:        return 'default';
    }
  }, [controlMode]);

  useEffect(() => { dirtyRef.current = true; }, [mapLayers]);
  useEffect(() => { dirtyRef.current = true; }, [controlMode]);
  useEffect(() => { dirtyRef.current = true; }, [hiddenLayers]);

  const selectedLayer = mapLayers?.find((l) => l.id === selectedLayerId);
  const selectedLayerIdRef = useRef(selectedLayerId);
  selectedLayerIdRef.current = selectedLayerId;
  const selectedLayerRef = useRef(selectedLayer);
  selectedLayerRef.current = selectedLayer;

  // Clear any in-progress drawing or vertex editing when the active layer changes
  useEffect(() => {
    creatingRegionRef.current = null;
    setCreatingRegion(null);
    editingRegionRef.current = null;
    setEditingRegion(null);
    creatingRoadRef.current = null;
    setCreatingRoad(null);
    editingRoadRef.current = null;
    setEditingRoad(null);
    dirtyRef.current = true;  // re-run tile loop so landmass eventMode updates
  }, [selectedLayerId]);

  // Clear ALL map state when the entity changes (different map entirely)
  useEffect(() => {
    // Selection
    setSelected((prev) => { prev?.onRemove?.(); return null; });
    selectedStampIdsRef.current = new Set();
    selectedLocationIdsRef.current = new Set();
    selectedRegionIdsRef.current = new Set();
    selectedRoadIdsRef.current = new Set();
    selectedLandmassIdsRef.current = new Set();
    selectedTextIdsRef.current = new Set();

    // In-progress drawing / vertex editing
    creatingRegionRef.current = null;
    setCreatingRegion(null);
    editingRegionRef.current = null;
    setEditingRegion(null);
    creatingRoadRef.current = null;
    setCreatingRoad(null);
    editingRoadRef.current = null;
    setEditingRoad(null);
    // Pending operations
    pendingRegionEntityRef.current = null;
    pendingRoadEntityRef.current = null;
    pendingRegionFromLandmassRef.current = null;
    pendingSubtractRegionRef.current = null;

    // Measurement
    setMeasurePoints(null);

    // Stamp ghost
    stampGhostRef.current = null;

    // Brush
    brushDownRef.current = null;

    // Tile / texture caches — destroy textures to free GPU memory
    for (const [, tex] of textureCacheRef.current) {
      try { tex.destroy(true); } catch {}
    }
    textureCacheRef.current.clear();
    for (const [, sprite] of spriteCacheRef.current) {
      try { sprite.destroy({ children: true }); } catch {}
    }
    spriteCacheRef.current.clear();
    inflightRef.current.clear();
    metaCacheRef.current.clear();
    for (const obj of proceduralObjectsRef.current.values()) {
      try { obj.texture?.destroy(true); } catch {}
    }
    proceduralObjectsRef.current.clear();

    // Release texture memory manager tracking
    textureManagerRef.current.dispose();
    textureManagerRef.current = new TextureMemoryManager();
    clearBrushBitmaps();

    // Clear PixiJS layer containers so stale sprites aren't shown
    for (const [, container] of layerContainersRef.current) {
      try { container.removeChildren(); } catch {}
    }
    layerContainersRef.current.clear();

    dirtyRef.current = true;
  }, [entityId]);

  // Cancel "From Landmass" or "Subtract Region" pick mode on Escape
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && pendingRegionFromLandmassRef.current) {
        pendingRegionFromLandmassRef.current = null;
        dirtyRef.current = true;
      }
      if (e.key === 'Escape' && pendingSubtractRegionRef.current) {
        pendingSubtractRegionRef.current = null;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const updateLayer = useCallback((layerId, patch) => {
    const currentData = useEntitiesStore.getState().byId[entityId]?.data || {};
    const newEntData = {
      ...currentData,
      mapLayers: (currentData.mapLayers || []).map((l) => l.id === layerId ? { ...l, ...patch } : l),
    };
    updateEntity(entityId, { data: newEntData });
  }, [updateEntity, entityId]);

  const updateLayerRef = useRef(updateLayer);
  updateLayerRef.current = updateLayer;

  const pushHistoryRef = useRef(pushHistory);
  pushHistoryRef.current = pushHistory;

  // ── cache invalidation ──────────────────────────────────────────────────
  useCacheInvalidator(spriteCacheRef, textureCacheRef, inflightRef, metaCacheRef, dirtyRef);

  // ── procedural texture cleanup on unmount ────────────────────────────────
  useEffect(() => () => {
    for (const obj of proceduralObjectsRef.current.values()) {
      try { obj.texture?.destroy(true); } catch {}
      try { obj.hmTex?.destroy(true); } catch {}
      try { obj.renderTex?.destroy(true); } catch {}
      try { obj.paintTexture?.destroy(true); } catch {}
      try { obj.filter?.destroy(); } catch {}
    }
    proceduralObjectsRef.current.clear();
  }, []);

  // ── sizing ──────────────────────────────────────────────────────────────
  const [dims, setDims] = useState({ width: 800, height: 600 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) {
        const d = { width: Math.round(width), height: Math.round(height) };
        dimensionsRef.current = d;
        setDims(d);
      }
    });
    ro.observe(host);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const app = appRef.current;
    if (!app?.renderer) return;
    app.renderer.resize(dims.width, dims.height);
    if (app.stage?.hitArea) {
      app.stage.hitArea = new PIXI.Rectangle(0, 0, dims.width, dims.height);
    }
    dirtyRef.current = true;
  }, [dims]);

  // ── tile pipeline ───────────────────────────────────────────────────────
  const fetchTile = useFetchTile(textureCacheRef, inflightRef, destroyedRef, dirtyRef, textureManagerRef);
  const fetchMeta = useFetchMeta(metaCacheRef, dirtyRef);
  const getVisibleTiles = useGetVisibleTiles();

  const updateTiles = useUpdateTiles(
    fetchMeta, fetchTile, getVisibleTiles,
    appRef, rootRef, layerContainersRef, drawLayerRef,
    mapLayersRef, textureCacheRef, spriteCacheRef, inflightRef, metaCacheRef,
    zoomRef, panRef, dimensionsRef, dirtyRef,
    proceduralObjectsRef,
    onSelectRef, updateLayerRef, selectedLayerIdRef, controlModeRef,
    pendingRegionFromLandmassRef, selectedStampIdsRef, selectedLandmassIdsRef, pushHistoryRef,
    loadingProgressRef,
    hiddenLayerIdsRef
  );

  const draw = useDrawLayer(drawLayerRef);

  useClickHandler(selectedLayerRef, onClickRef, panRef, zoomRef, dimensionsRef, mapLayersRef, draw, updateLayerRef, controlModeRef, onContextMenuRef, creatingRegionRef, setCreatingRegionRef, pendingRegionEntityRef, creatingRoadRef, setCreatingRoadRef, pendingRoadEntityRef, measureStateRef, setMeasureStateRef, stampGhostRef, brushDownRef, pushHistoryRef, hiddenLayerIdsRef);

  // ── Stamp ghost preview ─────────────────────────────────────────────────
  useStampGhost(drawLayerRef, stampGhostRef, onPointerMoveRef, selectedLayer, controlMode, textureCacheRef, inflightRef, dirtyRef);

  // ── Snap point preview for road/region add mode ─────────────────────────
  useSnapPreview(drawLayerRef, onPointerMoveRef, mapLayersRef, zoomRef, selectedLayer, controlMode, hiddenLayerIdsRef);

  // ── Brush painting on procedural layers ─────────────────────────────────
  useBrushPainting(drawLayerRef, onPointerMoveRef, brushDownRef, selectedLayer, controlMode, brushSettingsRef, updateLayerRef, zoomRef, dirtyRef, pushHistoryRef);

  // ── Preload texture bitmaps for brush painting ──────────────────────────
  const [textureVersion, setTextureVersion] = useState(0);
  const textureVersionRef = useRef(textureVersion);
  textureVersionRef.current = textureVersion;
  // Expose globally for utils.js procedural layer update
  if (typeof window !== 'undefined') {
    window._gwfTextureVersionRef = textureVersionRef;
  }
  const textureCollectionKey = JSON.stringify(selectedLayer?.textureCollection || []);
  useEffect(() => {
    const paths = selectedLayer?.textureCollection || [];
    // Also collect textureIds from existing paint strokes
    const strokeTextures = (selectedLayer?.paintStrokes || [])
      .map((s) => s.textureId).filter(Boolean);
    const allPaths = [...new Set([...paths, ...strokeTextures])];
    if (allPaths.length) {
      preloadBrushTextureBitmaps(allPaths).then(() => {
        setTextureVersion((v) => v + 1); // force procedural paint texture rebuild
        dirtyRef.current = true;
      });
    }
  }, [textureCollectionKey, selectedLayer?.id]);

  // ── PixiJS init ─────────────────────────────────────────────────────────
  usePixiInitializer(
    updateTiles, canvasRef, destroyedRef, appRef,
    rootRef, dimensionsRef, drawLayerRef,
    panRef, isPanningRef, panStartRef, zoomRef, dirtyRef, onClickRef, onContextMenuRef, controlModeRef,
    spriteCacheRef, textureCacheRef, inflightRef, metaCacheRef, layerContainersRef,
    onPointerMoveRef,
  );

  // ── overlay callbacks ───────────────────────────────────────────────────
  const onPinSelect = useCallback((item, layerId, e) => {
    if (e?.shiftKey) {
      onSelectRef.current?.({ location: { ...item, layerId }, additive: true });
    } else {
      // If already in multi-selection, don't reset
      const selIds = selectedLocationIdsRef.current;
      if (selIds && selIds.size > 1 && selIds.has(item.id)) return;
      onSelectRef.current?.({ location: { ...item, layerId } });
    }
  }, []);

  const onRegionSelect = useCallback((item, layer, e) => {
    // ── Check for pending "Subtract Region" pick ──────────────────
    const pending = pendingSubtractRegionRef.current;
    if (pending) {
      pendingSubtractRegionRef.current = null;

      // Don't subtract from self
      if (item.id === pending.regionId) return;

      // Find Region A (the subject) from the store
      const layers = mapLayersRef.current || [];
      const regionALayer = layers.find((l) => l.id === pending.layerId);
      if (!regionALayer) return;
      const regionA = (regionALayer.collection || []).find((c) => c.id === pending.regionId);
      if (!regionA || !regionA.points || regionA.points.length < 3) return;

      // Region B (the clip) is the item that was just clicked
      const regionB = item;
      if (!regionB.points || regionB.points.length < 3) return;

      // Perform polygon subtraction (A \ B)
      const resultPolygons = subtractRegions(regionA, regionB);

      const oldCollection = [...(regionALayer.collection || [])];

      if (resultPolygons.length === 0) {
        // B fully covered A — remove A
        const newCollection = oldCollection.filter((c) => c.id !== pending.regionId);
        updateLayerRef.current(pending.layerId, { collection: newCollection });
        pushHistoryRef.current?.({
          type: 'Subtract Region',
          undo: () => updateLayerRef.current(pending.layerId, { collection: oldCollection }),
          redo: () => updateLayerRef.current(pending.layerId, { collection: newCollection }),
        });
        onSelectRef.current?.(null);
        return;
      }

      // Take the largest result polygon (by vertex count) as the new Region A.
      // Additional fragments become new region items.
      const sorted = [...resultPolygons].sort((a, b) => b.length - a.length);
      const primary = sorted[0];

      // Compute new centroid for the primary polygon
      const cx = primary.reduce((s, p) => s + p.x, 0) / primary.length;
      const cy = primary.reduce((s, p) => s + p.y, 0) / primary.length;
      const relPts = primary.map((p) => ({ x: p.x - cx, y: p.y - cy }));

      let newCollection = oldCollection.map((c) =>
        c.id === pending.regionId
          ? { ...c, x: cx, y: cy, points: relPts }
          : c
      );

      // Create additional region items for any extra fragments
      for (let i = 1; i < sorted.length; i++) {
        const frag = sorted[i];
        const fcx = frag.reduce((s, p) => s + p.x, 0) / frag.length;
        const fcy = frag.reduce((s, p) => s + p.y, 0) / frag.length;
        newCollection = [...newCollection, {
          ...regionA,
          id: `region-${ID()}`,
          x: fcx,
          y: fcy,
          points: frag.map((p) => ({ x: p.x - fcx, y: p.y - fcy })),
        }];
      }

      updateLayerRef.current(pending.layerId, { collection: newCollection });
      pushHistoryRef.current?.({
        type: 'Subtract Region',
        undo: () => updateLayerRef.current(pending.layerId, { collection: oldCollection }),
        redo: () => updateLayerRef.current(pending.layerId, { collection: newCollection }),
      });
      onSelectRef.current?.(null);
      return;
    }

    // Clear any active vertex editing when selecting a different region
    editingRegionRef.current = null;
    setEditingRegion(null);
    if (e?.shiftKey) {
      onSelectRef.current?.({ region: { ...item, layerId: layer.id }, additive: true });
    } else {
      const selIds = selectedRegionIdsRef.current;
      if (selIds && selIds.size > 1 && selIds.has(item.id)) return;
      onSelectRef.current?.({ region: { ...item, layerId: layer.id } });
    }
  }, []);

  const onRoadSelect = useCallback((item, layer, e) => {
    editingRoadRef.current = null;
    setEditingRoad(null);
    if (e?.shiftKey) {
      onSelectRef.current?.({ road: { ...item, layerId: layer.id }, additive: true });
    } else {
      const selIds = selectedRoadIdsRef.current;
      if (selIds && selIds.size > 1 && selIds.has(item.id)) return;
      onSelectRef.current?.({ road: { ...item, layerId: layer.id } });
    }
  }, []);

  // ── vertex editing (extracted to hooks/useVertexEditing.js) ──────────────
  const {
    onEditVertices,
    onSaveVertices,
    onCancelVertices,
    onEditRoadVertices,
    onSaveRoadVertices,
    onCancelRoadVertices,
  } = useVertexEditing(
    mapLayersRef, updateLayerRef, pushHistoryRef, currentAbsRef,
    editingRegionRef, setEditingRegion,
    editingRoadRef, setEditingRoad,
    selected,
  );

  // ── drag handlers (extracted to hooks/useDragHandlers.js) ────────────────
  const onRegionDragEnd = useRegionDragEnd(selectedRegionIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef);
  const onRoadDragEnd = useRoadDragEnd(selectedRoadIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef);

  // ── context menus (extracted to hooks/useContextMenus.js) ────────────────
  const buildTimestampMenuSection = useTimestampMenuSection(
    currentAbsRef, layoutDateRef, calendarRef,
    mapLayersRef, updateLayerRef, pushHistoryRef, colors,
  );
  const openInWorkspace = useOpenInWorkspace(layoutIndex);
  const onRegionContextMenu = useRegionContextMenu(
    onSelectRef, selectedRegionIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
    dirtyRef, pendingRegionFromLandmassRef, pendingSubtractRegionRef,
    buildTimestampMenuSection, openInWorkspace, colors,
  );
  const onRoadContextMenu = useRoadContextMenu(
    onSelectRef, selectedRoadIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
    buildTimestampMenuSection, openInWorkspace, colors,
  );

  const onPinDragEnd = usePinDragEnd(selectedLocationIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef);


  const onPinContextMenu = usePinContextMenu(
    onSelectRef, selectedLocationIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef,
    buildTimestampMenuSection, openInWorkspace, colors,
  );

  // ── text annotation handlers ────────────────────────────────────────────

  const onTextSelect = useCallback((item, layerId, e) => {
    if (e?.shiftKey) {
      onSelectRef.current?.({ text: { ...item, layerId }, additive: true });
    } else {
      const selIds = selectedTextIdsRef.current;
      if (selIds && selIds.size > 1 && selIds.has(item.id)) return;
      onSelectRef.current?.({ text: { ...item, layerId } });
    }
  }, []);

  const onTextDragEnd = useTextDragEnd(selectedTextIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef);
  const onTextWidthChange = useTextWidthChange(mapLayersRef, updateLayerRef, pushHistoryRef, setSelected);
  const onTextRotationChange = useTextRotationChange(mapLayersRef, updateLayerRef, pushHistoryRef, setSelected);
  const onTextContextMenu = useTextContextMenu(
    onSelectRef, selectedTextIdsRef, mapLayersRef, updateLayerRef, pushHistoryRef, colors,
  );

  // ── DOM ─────────────────────────────────────────────────────────────────

  // ── drop handlers (extracted to hooks/useDropHandlers.js) ────────────────
  const onDropLandmass = useDropLandmass(hostRef, panRef, zoomRef, mapLayersRef, selectedLayerId, updateLayerRef, pushHistoryRef);
  const onDropEntity = useDropEntity(hostRef, panRef, zoomRef, mapLayersRef, selectedLayerId, updateLayerRef, pushHistoryRef);
  const onDropEntityLocation = useDropEntityLocation(hostRef, panRef, zoomRef, mapLayersRef, selectedLayerId, updateLayerRef, pushHistoryRef);
  const onSurfaceDragOver = useSurfaceDragOver(selectedLayerId, mapLayersRef);
  const onSurfaceDrop = useSurfaceDrop(onDropLandmass, onDropEntity, onDropEntityLocation, selectedLayerId, mapLayersRef);

  return (
    <Column
      ref={hostRef}
      onDragOver={onSurfaceDragOver}
      onDrop={onSurfaceDrop}
      style={{
        flexGrow: 1,
        overflow: "hidden",
        background: colors?.bg,
        position: "relative",
        borderLeft: `2px solid ${colors?.bg}`,
        cursor,
      }}
    >
      {/* PixiJS canvas — image tiles only */}
      <div ref={canvasRef} style={{ position: 'absolute', inset: 0, zIndex: 0 }} />
      
      {/* Floating loading bar — visible while tiles/textures are being fetched */}
      <MapLoadingBar loadingProgressRef={loadingProgressRef} colors={colors} /> 
      
      
      {/* HTML/SVG overlay — locations, regions, paths */}
      <MapLayersOverlay
        mapLayers={mapLayers}
        panRef={panRef}
        zoomRef={zoomRef}
        controlMode={controlMode}
        selectedLayerId={selectedLayerId}
        colors={colors}
        selectedId={selected?.location?.id}
        selectedLocationIds={selectedLocationIdsRef.current}
        onSelect={onPinSelect}
        onDragEnd={onPinDragEnd}
        onPinContextMenu={onPinContextMenu}
        selectedRegionId={selected?.region?.id}
        selectedRegionIds={selectedRegionIdsRef.current}
        editingRegionId={editingRegion?.itemId}
        onRegionSelect={onRegionSelect}
        onRegionDragEnd={onRegionDragEnd}
        onRegionContextMenu={onRegionContextMenu}
        selectedRoadId={selected?.road?.id}
        selectedRoadIds={selectedRoadIdsRef.current}
        editingRoadId={editingRoad?.itemId}
        onRoadSelect={onRoadSelect}
        onRoadDragEnd={onRoadDragEnd}
        onRoadContextMenu={onRoadContextMenu}
        selectedTextIds={selectedTextIdsRef.current}
        onTextSelect={onTextSelect}
        onTextDragEnd={onTextDragEnd}
        onTextWidthChange={onTextWidthChange}
        onTextRotationChange={onTextRotationChange}
        onTextContextMenu={onTextContextMenu}
        canvasRef={canvasRef}
        mapLayersRef={mapLayersRef}
        pushHistory={pushHistory}
        currentAbs={currentAbs}
        hiddenLayerIds={hiddenLayers}
      />

      {/* Dedicated overlay for the region currently being drawn */}
      <CreatingRegionOverlay creatingRegion={creatingRegion} panRef={panRef} zoomRef={zoomRef} />

      {/* Dedicated overlay for the road/path currently being drawn */}
      <CreatingRoadOverlay creatingRoad={creatingRoad} panRef={panRef} zoomRef={zoomRef} />

      {/* Snap preview ring — active while placing creation points */}
      <SnapPreviewOverlay
        active={!!(creatingRegion || creatingRoad)}
        mapLayersRef={mapLayersRef}
        panRef={panRef}
        zoomRef={zoomRef}
        hostRef={hostRef}
        hiddenLayerIds={hiddenLayers}
      />

      {/* Vertex editing overlay for reshaping an existing region */}
      <VertexEditOverlay
        editingRegion={editingRegion}
        setEditingRegion={setEditingRegion}
        editingRegionRef={editingRegionRef}
        panRef={panRef}
        zoomRef={zoomRef}
        canvasRef={canvasRef}
        controlMode={controlMode}
        mapLayersRef={mapLayersRef}
        pushHistory={pushHistory}
        hiddenLayerIds={hiddenLayers}
      />

      {/* Vertex editing overlay for reshaping an existing road/path */}
      <VertexEditOverlay
        isPath
        editingRegion={editingRoad}
        setEditingRegion={setEditingRoad}
        editingRegionRef={editingRoadRef}
        panRef={panRef}
        zoomRef={zoomRef}
        canvasRef={canvasRef}
        controlMode={controlMode}
        mapLayersRef={mapLayersRef}
        pushHistory={pushHistory}
        hiddenLayerIds={hiddenLayers}
      />

      {/* Measurement ruler overlay */}
      <MeasureOverlay
        measurePoints={measurePoints}
        setMeasurePoints={setMeasurePoints}
        panRef={panRef}
        zoomRef={zoomRef}
        hostRef={hostRef}
      />

      

      <SurfaceModeManager selectedLayer={selectedLayer} layoutIndex={layoutIndex} colors={colors} controlMode={controlMode} />
      {controlMode === 'brush' && selectedLayer?.type === 'procedural' && (
        <BrushPanel colors={colors} brushSettings={brushSettings} setBrushSettings={setBrushSettings} textureCollection={selectedLayer?.textureCollection} />
      )}
      {selected && (
        <SelectedInfo
          selected={selected} 
          allLayers={mapLayers} 
          pushHistory={pushHistory}
          setSelected={(v) => { if (v === null) { onSelectRef.current?.(null); } else { setSelected(v); } }}
          colors={colors} updateLayer={updateLayer} selectedLayer={selectedLayer}
          onEditVertices={selected?.road ? onEditRoadVertices : onEditVertices}
          editingRegion={selected?.road ? editingRoad : editingRegion}
          onSaveVertices={selected?.road ? onSaveRoadVertices : onSaveVertices}
          onCancelVertices={selected?.road ? onCancelRoadVertices : onCancelVertices}
        />
      )}
      {selected && (
        <TimestampPanel
          selected={selected}
          allLayers={mapLayers}
          calendar={calendar}
          currentAbs={currentAbs}
          layoutIndex={layoutIndex}
          colors={colors}
        />
      )}
    </Column>
  );
};

