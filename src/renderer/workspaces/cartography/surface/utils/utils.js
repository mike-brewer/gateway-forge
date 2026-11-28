import { useCallback, useEffect, useRef } from "react";
import * as PIXI from "pixi.js";
import { useMenuStore } from "../../../../stores/useMenuStore";
import { ID } from "../../../../utils/helpers";
import { buildSnapPoints, findSnap, SNAP_PX, createSnapPointCache } from "./snap";

// ── re-exports from extracted modules ────────────────────────────────────
export { preloadBrushTextureBitmaps, clearPaintCache } from "./procedural";
export { TILE_SIZE, tileKey, bufferToTexture, useCacheInvalidator, useFetchTile, useFetchMeta, useGetVisibleTiles } from "./tile-pipeline";

// ── internal imports from extracted modules (used by useUpdateTiles) ──────
import {
  rasterizePaintStrokes, paintStrokesKey,
  heightmapConfigKey, shaderColorKey,
  worldConfigKey, worldColorKey, worldHeightInfluenceKey,
  createProceduralFilter, updateFilterUniforms, buildHeightmapTexture, createHeightmapTextureFromPixels,
  createWorldFilter, updateWorldFilterUniforms, buildWorldHeightmapTexture, buildPlanarWorldHeightmapTexture, renderWorldToTexture,
  mergeLandmasses, pointInPolygon, getLandmassHeightmap,
} from "./procedural";
import { TILE_SIZE, tileKey } from "./tile-pipeline";

const api = window.api;

// ── Persistent terrain pixel cache ───────────────────────────────────────
// Survives CartographySurface unmounts (e.g. switching to planet/system view
// and back), so already-generated terrain doesn't have to be recomputed.
const _TERRAIN_CACHE_MAX = 40;
const _persistentTerrainCache = new Map(); // key: `${layerId}:${hmCk}`

function _terrainCacheSet(layerId, hmCk, entry) {
  const key = `${layerId}:${hmCk}`;
  if (_persistentTerrainCache.has(key)) {
    // Refresh insertion order so this entry is evicted last.
    _persistentTerrainCache.delete(key);
  }
  _persistentTerrainCache.set(key, entry);
  if (_persistentTerrainCache.size > _TERRAIN_CACHE_MAX) {
    // Evict the oldest (first) entry.
    const oldest = _persistentTerrainCache.keys().next().value;
    _persistentTerrainCache.delete(oldest);
  }
}

function _terrainCacheGet(layerId, hmCk) {
  return _persistentTerrainCache.get(`${layerId}:${hmCk}`) ?? null;
}

// -- Layer update loop -----------------------------------------------------

export const useUpdateTiles = (
    fetchMeta, fetchTile, getVisibleTiles,
  appRef, rootRef, layerContainersRef, drawLayerRef,
    mapLayersRef, textureCacheRef, spriteCacheRef, inflightRef, metaCacheRef,
    zoomRef, panRef, dimensionsRef, dirtyRef,
    proceduralObjectsRef,
    onSelectRef, updateLayerRef, selectedLayerIdRef, controlModeRef,
    pendingRegionFromLandmassRef, selectedStampIdsRef, selectedLandmassIdsRef, pushHistoryRef,
    loadingProgressRef,
    hiddenLayerIdsRef
) => {
    const terrainWorkerRef = useRef(null);
    const activeTerrainJobsRef = useRef(new Map());
    const queuedTerrainJobsRef = useRef(new Map());
    const completedTerrainJobsRef = useRef(new Map());
    const terrainJobIdRef = useRef(1);

    const updateLoadingProgress = useCallback(() => {
      if (!loadingProgressRef) return;
      loadingProgressRef.current = {
        fetchInflight: inflightRef.current.size,
        proceduralBusy: activeTerrainJobsRef.current.size,
      };
    }, [inflightRef, loadingProgressRef]);

    const startTerrainJob = useCallback((request) => {
      const worker = terrainWorkerRef.current;
      if (!worker) return false;
      const jobId = terrainJobIdRef.current++;
      activeTerrainJobsRef.current.set(request.layerId, {
        jobId,
        hmCk: request.hmCk,
        mode: request.mode,
      });
      worker.postMessage({
        jobId,
        layerId: request.layerId,
        hmCk: request.hmCk,
        mode: request.mode,
        layer: request.layer,
      });
      updateLoadingProgress();
      return true;
    }, [updateLoadingProgress]);

    const requestTerrainJob = useCallback((request) => {
      const active = activeTerrainJobsRef.current.get(request.layerId);
      if (active) {
        if (active.hmCk === request.hmCk && active.mode === request.mode) return true;
        queuedTerrainJobsRef.current.set(request.layerId, request);
        return true;
      }
      return startTerrainJob(request);
    }, [startTerrainJob]);

    useEffect(() => {
      if (typeof Worker === 'undefined') return undefined;

      const worker = new Worker(new URL('./terrainCompute.worker.js', import.meta.url), { type: 'module' });
      terrainWorkerRef.current = worker;

      worker.onmessage = (event) => {
        const data = event.data ?? {};
        const active = activeTerrainJobsRef.current.get(data.layerId);
        if (!active || active.jobId !== data.jobId) return;

        activeTerrainJobsRef.current.delete(data.layerId);

        if (data.error) {
          console.error('[cartography] terrain worker build failed:', data.error);
        } else {
          const entry = {
            hmCk: data.hmCk,
            mode: data.mode,
            rw: data.rw,
            rh: data.rh,
            pixels: new Uint8ClampedArray(data.pixels),
          };
          completedTerrainJobsRef.current.set(data.layerId, entry);
          // Also write to the persistent module-level cache so the pixels
          // survive when CartographySurface unmounts (e.g. switching views).
          _terrainCacheSet(data.layerId, data.hmCk, entry);
        }

        const queued = queuedTerrainJobsRef.current.get(data.layerId);
        if (queued) {
          queuedTerrainJobsRef.current.delete(data.layerId);
          startTerrainJob(queued);
        }

        dirtyRef.current = true;
        updateLoadingProgress();
      };

      worker.onerror = (error) => {
        console.error('[cartography] terrain worker error:', error?.message || error);
      };

      return () => {
        terrainWorkerRef.current = null;
        try { worker.terminate(); } catch {}
        activeTerrainJobsRef.current.clear();
        queuedTerrainJobsRef.current.clear();
        completedTerrainJobsRef.current.clear();
        updateLoadingProgress();
      };
    }, [dirtyRef, startTerrainJob, updateLoadingProgress]);

    return useCallback(() => {
    if (!dirtyRef.current) return;

    const root = rootRef.current;
    const layers = mapLayersRef.current;
    const drawLayer = drawLayerRef.current;
    // Clear dirty AFTER confirming root/layers are ready, so we don't
    // silently discard a pending update when PIXI hasn't finished initialising.
    if (!root || !layers) return;
    dirtyRef.current = false;

    const layerContainers = layerContainersRef.current;
    const zoom = zoomRef.current;
    const { x: panX, y: panY } = panRef.current;
    const { width: screenW, height: screenH } = dimensionsRef.current;

    const commitWorldPipelineTexture = (obj, layer, newHmTex, cCk, kind) => {
      const renderer = appRef.current?.renderer;
      if (!renderer || renderer.destroyed || !obj || obj.container?.destroyed || obj.sprite?.destroyed || obj.filter?.destroyed || !newHmTex || newHmTex.destroyed) {
        try { newHmTex?.destroy(true); } catch {}
        return false;
      }

      const size = layer.size ?? { w: 2048, h: 2048 };
      updateWorldFilterUniforms(obj.filter, layer);
      const nextRenderTex = renderWorldToTexture(
        renderer, newHmTex, obj.filter, obj.renderTex
      );
      if (!nextRenderTex || nextRenderTex.destroyed) {
        try { newHmTex?.destroy(true); } catch {}
        return false;
      }

      obj.renderTex = nextRenderTex;
      try { obj.hmTex?.destroy(true); } catch {}
      obj.hmTex = newHmTex;
      obj.sprite.texture = obj.renderTex;
      obj.sprite.filters = null;
      obj.sprite.position.set(0, 0);
      obj.sprite.filterArea = null;
      // Do NOT call scale.set(1,1) after setting width/height — Pixi achieves
      // those display dimensions by adjusting the scale internally, and resetting
      // the scale would revert the sprite back to raw texture dimensions.
      obj.sprite.width = size.w;
      obj.sprite.height = size.h;
      obj.colorCk = cCk;
      return true;
    };

    // -- Sync layer containers (image layers only) ------------------
    const imageLayers = layers.filter((l) => l.type === 'image');
    const currentLayerIds = new Set(imageLayers.map((l) => l.id));

    // Remove containers for IMAGE layers no longer in the list.
    // Procedural and stamp containers are managed separately below.
    const stampLayerIds = new Set(layers.filter((l) => l.type === 'stamp').map((l) => l.id));
    for (const [id, container] of layerContainers) {
      if (!currentLayerIds.has(id) && !proceduralObjectsRef?.current?.has(id) && !stampLayerIds.has(id) && !container.label?.startsWith('stamp-')) {
        for (const [key, sprite] of spriteCacheRef.current) {
          if (sprite.parent === container) spriteCacheRef.current.delete(key);
        }
        container.destroy({ children: true });
        layerContainers.delete(id);
      }
    }

    // Ensure every image layer has a container + set z-order
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      if (layer.type !== 'image') continue;
      let container = layerContainers.get(layer.id);
      if (!container) {
        container = new PIXI.Container();
        container.label = `layer-${layer.id}`;
        layerContainers.set(layer.id, container);
        root.addChild(container);
      }
      container.zIndex = i;
      container.visible = !(hiddenLayerIdsRef?.current ?? []).includes(layer.id);
    }

    // Draw layer always on top
    if (drawLayer) drawLayer.zIndex = layers.length + 1;

    // -- Render image tiles -----------------------------------------
    const neededTileKeys = new Set();
    const _hiddenIds = hiddenLayerIdsRef?.current ?? [];

    for (const layer of imageLayers) {
      const container = layerContainers.get(layer.id);
      if (!container || !layer.imagePath) continue;
      if (_hiddenIds.includes(layer.id)) continue; // skip tile work for hidden layers

      const meta = metaCacheRef.current.get(layer.imagePath);
      if (!meta) { fetchMeta(layer.imagePath); continue; }

      const { tiles } = getVisibleTiles(meta, zoom, panX, panY, screenW, screenH);

      for (const t of tiles) {
        const key = tileKey(layer.imagePath, t.z, t.x, t.y);
        neededTileKeys.add(key);
        fetchTile(layer.imagePath, t.z, t.x, t.y);

        const tex = textureCacheRef.current.get(key);
        if (tex) {
          let sprite = spriteCacheRef.current.get(key);
          if (!sprite) {
            sprite = new PIXI.Sprite(tex);
            sprite.label = key;
            spriteCacheRef.current.set(key, sprite);
          }
          if (sprite.parent !== container) {
            sprite.parent?.removeChild(sprite);
            container.addChild(sprite);
          }
          sprite.position.set(t.screenX, t.screenY);
          sprite.width = t.screenW;
          sprite.height = t.screenH;
          sprite.visible = true;
        }
      }
    }

    // Hide tile sprites no longer in view
    for (const [key, sprite] of spriteCacheRef.current) {
      if (!neededTileKeys.has(key)) sprite.visible = false;
    }

    // -- Sync procedural layer containers ------------------------------
    if (proceduralObjectsRef) {
      const proceduralLayers = layers.filter((l) => l.type === 'procedural');
      const currentProcIds   = new Set(proceduralLayers.map((l) => l.id));

      // Remove objects for deleted procedural layers
      for (const [id, obj] of proceduralObjectsRef.current) {
        if (!currentProcIds.has(id)) {
          try { obj.filter?.destroy(); } catch {}
          try { obj.texture?.destroy(true); } catch {}
          try { obj.hmTex?.destroy(true); } catch {}
          try { obj.renderTex?.destroy(true); } catch {}
          try { obj.paintTexture?.destroy(true); } catch {}
          try { layerContainers.delete(id); obj.container?.destroy({ children: true }); } catch {}
          proceduralObjectsRef.current.delete(id);
        }
      }

      // Create / update procedural layer containers
      for (let i = 0; i < layers.length; i++) {
        let layer = layers[i];
        if (layer.type !== 'procedural') continue;
        // Attach textureVersion from CartographySurface if available
        if (typeof window !== 'undefined' && window._gwfTextureVersionRef) {
          layer = { ...layer, textureVersion: window._gwfTextureVersionRef.current };
        }

        const size    = layer.size ?? { w: 2048, h: 2048 };
        const mode    = layer.mode ?? 'landmass';
        const isWorld    = mode === 'world';
        const isNoise    = mode === 'noise';
        const isLandmass = mode === 'landmass';
        const usesWorldPipeline = isWorld || isNoise || isLandmass;
        // Landmass hmCk: polygon collection key + world environment coupling
        const hmCk = isLandmass
          ? (heightmapConfigKey(layer) + '|' + worldHeightInfluenceKey(layer))
          : (usesWorldPipeline ? worldConfigKey(layer) : heightmapConfigKey(layer));
        const cCk  = usesWorldPipeline ? worldColorKey(layer) : shaderColorKey(layer);
        const sizeKey = `${size.w}x${size.h}`;

        let obj = proceduralObjectsRef.current.get(layer.id);

        if (!obj) {
          const container = new PIXI.Container();
          container.label = `procedural-${layer.id}`;
          root.addChild(container);
          layerContainers.set(layer.id, container);

          const sprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
          sprite.eventMode = 'none';   // don't block pointer events for layers below
          sprite.anchor.set(0, 0);     // Anchor at top-left to avoid margin offsets
          container.addChild(sprite);

          // Create the GLSL colorization filter.
          // For world mode the filter is applied off-screen (render-to-texture)
          // so the display sprite has NO live filter — avoids PIXI border artefacts.
          const filter = usesWorldPipeline ? createWorldFilter(layer) : createProceduralFilter(layer);
          if (!usesWorldPipeline) sprite.filters = [filter];

            obj = { container, sprite, filter, texture: null, hmTex: null, renderTex: null,
              hmCk: null, colorCk: cCk, sizeKey: null, modeCk: mode };
          proceduralObjectsRef.current.set(layer.id, obj);
        }

        obj.container.zIndex  = i;
        obj.container.visible = !_hiddenIds.includes(layer.id);

        // Recreate filter if mode changed (e.g. switching from noise → world)
        if (obj.modeCk !== mode) {
          try { obj.filter?.destroy(); } catch {}
          try { obj.texture?.destroy(true); } catch {}
          try { obj.hmTex?.destroy(true); } catch {}
          try { obj.renderTex?.destroy(true); } catch {}
          try { obj.paintTexture?.destroy(true); } catch {}
          obj.renderTex = null;
          obj.texture = null;
          obj.hmTex = null;
          obj.paintTexture = null;
          obj.paintCk = '';

          if (obj.landmasses && mode !== 'landmass') {
            for (const [, lg] of obj.landmasses) {
              try { lg.graphics?.destroy({ children: true }); } catch {}
            }
            obj.landmasses.clear();
          }

          const newFilter = usesWorldPipeline ? createWorldFilter(layer) : createProceduralFilter(layer);
          // World/Noise mode: filter stays off-screen; non-world: attach to sprite directly
          obj.sprite.filters = usesWorldPipeline ? null : [newFilter];
          obj.sprite.texture = PIXI.Texture.EMPTY;
          obj.filter  = newFilter;
          obj.modeCk  = mode;
          obj.hmCk    = null;   // force texture rebuild
          obj.colorCk = null;
        }

        // Keep paint-texture UV uniform in sync — only for non-world-pipeline filters
        // (world shader has no uSpriteScreenRect uniform)
        if (!usesWorldPipeline) {
          obj.filter.resources.proceduralUniforms.uniforms.uSpriteScreenRect =
            new Float32Array([panX, panY, size.w * zoom, size.h * zoom]);
        }

        // Ensure registered in layerContainers (survives re-sorts)
        if (!layerContainers.has(layer.id)) {
          layerContainers.set(layer.id, obj.container);
          root.addChild(obj.container);
        }

        // Track size changes for cache/invalidations
        if (obj.sizeKey !== sizeKey) {
          obj.sizeKey = sizeKey;
        }

        // Rebuild grayscale heightmap texture when heightmap data changes
        if (obj.hmCk !== hmCk) {
          const completedTerrain = completedTerrainJobsRef.current.get(layer.id);
          const supportsAsyncTerrain = (isWorld || isNoise) && !!terrainWorkerRef.current;

          if (supportsAsyncTerrain) {
            // Prefer in-flight completion cache; fall back to persistent cache
            // so terrain already generated before a view-switch is reused.
            const cachedTerrain = (completedTerrain?.hmCk === hmCk ? completedTerrain : null)
              ?? _terrainCacheGet(layer.id, hmCk);
            if (cachedTerrain?.hmCk === hmCk && cachedTerrain?.mode === mode) {
              completedTerrainJobsRef.current.delete(layer.id);
              const newHmTex = createHeightmapTextureFromPixels(cachedTerrain.rw, cachedTerrain.rh, cachedTerrain.pixels);
              if (commitWorldPipelineTexture(obj, layer, newHmTex, cCk, mode)) {
                obj.hmCk = hmCk;
              }
            } else {
              if (completedTerrain && completedTerrain.hmCk !== hmCk) {
                completedTerrainJobsRef.current.delete(layer.id);
              }
              requestTerrainJob({
                layerId: layer.id,
                hmCk,
                mode,
                layer: {
                  id: layer.id,
                  size: layer.size,
                  worldConfig: layer.worldConfig ?? {},
                },
              });
              continue;
            }
          } else if (isWorld) {
            // World mode: build raw heightmap (sphere FBM), then bake through the filter into a
            // RenderTexture.  The display sprite gets the baked RT — no live filter.
            const newHmTex = buildWorldHeightmapTexture(layer);
            if (commitWorldPipelineTexture(obj, layer, newHmTex, cCk, 'world')) {
              obj.hmCk = hmCk;
            }
          } else if (isNoise) {
            // Noise mode: build raw heightmap (planar FBM), then bake through the world filter.
            const newHmTex = buildPlanarWorldHeightmapTexture(layer);
            if (commitWorldPipelineTexture(obj, layer, newHmTex, cCk, 'noise')) {
              obj.hmCk = hmCk;
            }
          } else if (isLandmass) {
            // Landmass mode: stamp polygon heightmaps (same 16-bit R+G encoding),
            // then bake through the world filter — same appearance pipeline as world/noise.
            // Pass worldConfig.waterLevel so heights are remapped relative to the same threshold.
            const landmassLayer = { ...layer, waterLevel: layer.worldConfig?.waterLevel ?? 0.5 };
            const newHmTex = buildHeightmapTexture(landmassLayer, appRef?.current);
            if (commitWorldPipelineTexture(obj, layer, newHmTex, cCk, 'landmass')) {
              obj.hmCk = hmCk;
            }
          } else {
            try { obj.texture?.destroy(true); } catch {}
            obj.texture        = buildHeightmapTexture(layer, appRef?.current);
            obj.sprite.texture = obj.texture;
            obj.sprite.width   = size.w;
            obj.sprite.height  = size.h;
            obj.sprite.position.set(0, 0);
            obj.sprite.filterArea = null;
            obj.hmCk = hmCk;
          }
        }

        // Update shader uniforms when colors change (instant - no texture rebuild)
        if (obj.colorCk !== cCk) {
          if (usesWorldPipeline) {
            // Recreate world filter so appearanceMode can switch fragment shader.
            try { obj.filter?.destroy(); } catch {}
            obj.filter = createWorldFilter(layer);
            // Re-bake with updated colors; reuse existing RenderTexture
            updateWorldFilterUniforms(obj.filter, layer);
            if (obj.hmTex) {
              const renderer = appRef.current?.renderer;
              const rebakedTex = renderWorldToTexture(
                renderer, obj.hmTex, obj.filter, obj.renderTex
              );
              if (rebakedTex && !rebakedTex.destroyed) {
                obj.renderTex = rebakedTex;
                obj.sprite.texture = rebakedTex;
              }
            }
          } else {
            updateFilterUniforms(obj.filter, layer);
          }
          obj.colorCk = cCk;
        }

        // -- Paint texture (legacy non-world pipeline only) -------------------
        if (!usesWorldPipeline) {
        const pCk = paintStrokesKey(layer, layer.textureVersion);
        if (pCk !== (obj.paintCk ?? '')) {
          // Destroy old paint texture
          if (obj.paintTexture) {
            try { obj.paintTexture.destroy(true); } catch {}
            obj.paintTexture = null;
          }
          if (pCk) {
            obj.paintTexture = rasterizePaintStrokes(layer.paintStrokes, size.w, size.h, layer.id);
            obj.filter.resources.uPaintTex = obj.paintTexture.source;
            obj.filter.resources.proceduralUniforms.uniforms.uHasPaint = 1.0;
          } else {
            obj.filter.resources.uPaintTex = PIXI.Texture.WHITE.source;
            obj.filter.resources.proceduralUniforms.uniforms.uHasPaint = 0.0;
          }
          obj.paintCk = pCk;
        }
        } // end !usesWorldPipeline (paint)

        // -- Render landmass collection items (always, regardless of pipeline) --
        if (isLandmass) {
        if (!obj.landmasses) obj.landmasses = new Map();

        const collection    = layer.collection || [];
        const currentItemIds = new Set(collection.map((it) => it.id));

        // Remove graphics for deleted items
        for (const [itemId, lg] of obj.landmasses) {
          if (!currentItemIds.has(itemId)) {
            lg.graphics.destroy();
            obj.landmasses.delete(itemId);
          }
        }

        // Create / update one Graphics per item
        for (const item of collection) {
          if (!item.contours?.length) continue;

          const contourCk = (item.contours || []).map((c) => {
            const first = c.points?.[0];
            const last = c.points?.[c.points.length - 1];
            return `${c.points?.length ?? 0},${first?.x?.toFixed(4) ?? ''},${first?.y?.toFixed(4) ?? ''},${last?.x?.toFixed(4) ?? ''},${last?.y?.toFixed(4) ?? ''}`;
          }).join(';');
          const itemCk = [item.id, item.x, item.y, item.size, contourCk].join(':');

          let lg = obj.landmasses.get(item.id);
          if (!lg) {
            const graphics = new PIXI.Graphics();
            graphics.eventMode = 'static';
            graphics.cursor    = 'pointer';
            obj.container.addChild(graphics);
            lg = { graphics, ck: null, currentItem: item, hovered: false };
            obj.landmasses.set(item.id, lg);

            // Show/hide coastline on hover (during pick mode or when layer is selected + select mode)
            const lgRef2 = lg;
            const layerIdForHover = layer.id;
            graphics.on('pointerover', () => {
              if (pendingRegionFromLandmassRef?.current) {
                lgRef2.hovered = true;  graphics.alpha = 1;
                return;
              }
              if (selectedLayerIdRef?.current !== layerIdForHover) return;
              if ((controlModeRef?.current ?? 'pan') !== 'select') return;
              lgRef2.hovered = true;  graphics.alpha = 1;
            });
            graphics.on('pointerout',  () => {
              lgRef2.hovered = false; graphics.alpha = 0.001;
            });

            // -- Interaction: select + drag ----------------------------
            const layerId = layer.id;
            const itemId  = item.id;
            const lgRef   = lg;

            let dragging  = false;
            let dragStart = null;
            let origPos   = null;
            let dragPeers = null;

            graphics.on('pointerdown', (ev) => {
              // -- Check for pending -From Landmass- region pick --------
              const pending = pendingRegionFromLandmassRef?.current;
              if (pending) {
                // Right-click cancels pick mode
                if (ev.button === 2) {
                  pendingRegionFromLandmassRef.current = null;
                  dirtyRef.current = true;
                  ev.stopPropagation();
                  return;
                }
                ev.stopPropagation();
                pendingRegionFromLandmassRef.current = null;

                const cur = lgRef.currentItem;
                const contours = cur.contours || [];
                // Use the first (largest) contour
                const contour = contours[0];
                if (!contour?.points?.length) return;

                const sz = cur.size ?? 800;
                const ox = (cur.x ?? 0) - sz / 2;
                const oy = (cur.y ?? 0) - sz / 2;

                // Convert contour [0,1] points to world-space
                const worldPts = contour.points.map((p) => ({
                  x: ox + p.x * sz,
                  y: oy + p.y * sz,
                }));

                // Compute centroid to use as region anchor
                const cx = worldPts.reduce((s, p) => s + p.x, 0) / worldPts.length;
                const cy = worldPts.reduce((s, p) => s + p.y, 0) / worldPts.length;

                // Convert to anchor-relative points
                const regionPts = worldPts.map((p) => ({ x: p.x - cx, y: p.y - cy }));

                // Update the region in its layer
                const layers = mapLayersRef.current || [];
                const regionLayer = layers.find((l) => l.id === pending.layerId);
                if (regionLayer) {
                  const oldCollection = regionLayer.collection || [];
                  const updatedCollection = (regionLayer.collection || []).map((c) =>
                    c.id === pending.regionId ? { ...c, x: cx, y: cy, points: regionPts } : c
                  );
                  updateLayerRef?.current?.(pending.layerId, { collection: updatedCollection });
                  pushHistoryRef?.current?.({
                    type: 'Region to Landmass',
                    undo: () => updateLayerRef?.current?.(pending.layerId, { collection: oldCollection }),
                    redo: () => updateLayerRef?.current?.(pending.layerId, { collection: updatedCollection }),
                  })
                }
                return;
              }

              // Only allow interaction when this layer is the selected layer
              if (selectedLayerIdRef?.current !== layerId) return;
              // Respect pan mode - let clicks fall through to canvas panning
              if ((controlModeRef?.current ?? 'pan') !== 'select') return;
              ev.stopPropagation();

              // -- Check for pending merge ------------------------------
              if (obj.pendingMerge && obj.pendingMerge.itemId !== itemId) {
                const sourceId = obj.pendingMerge.itemId;
                obj.pendingMerge = null;

                const layers   = mapLayersRef.current || [];
                const curLayer = layers.find((l) => l.id === layerId);
                if (curLayer) {
                  const srcItem = curLayer.collection.find((c) => c.id === sourceId);
                  const cur     = lgRef.currentItem;
                  if (srcItem && cur) {
                    const merged = mergeLandmasses(srcItem, cur);
                    const oldCollection = curLayer.collection || [];
                    const newCollection = [
                      ...(curLayer.collection || []).filter((c) => c.id !== sourceId && c.id !== itemId),
                      merged,
                    ];
                    updateLayerRef?.current?.(layerId, { collection: newCollection });
                    pushHistoryRef?.current?.({
                      type: 'Merge Landmasses',
                      undo: () => updateLayerRef?.current?.(layerId, { collection: oldCollection }),
                      redo: () => updateLayerRef?.current?.(layerId, { collection: newCollection }),
                    });
                    onSelectRef?.current?.({ landmass: { ...merged, layerId, itemId: merged.id } });
                  }
                }
                return;
              }

              const cur = lgRef.currentItem;

              // Shift+click ' toggle into/out of multi-select
              const nativeEv = ev.nativeEvent ?? ev;
              if (nativeEv.shiftKey) {
                onSelectRef?.current?.({ landmass: { ...cur, layerId, itemId }, additive: true });
              } else {
                // If this landmass is already in a multi-selection, don't reset selection
                const selIds = selectedLandmassIdsRef?.current;
                if (!(selIds && selIds.size > 1 && selIds.has(itemId))) {
                  onSelectRef?.current?.({ landmass: { ...cur, layerId, itemId } });
                }
              }

              // Start drag tracking (skip if position-locked)
              if (cur.locked) return;
              dragging  = true;
              dragStart = { x: ev.global.x, y: ev.global.y };
              origPos   = { x: cur.x ?? 0, y: cur.y ?? 0 };
              graphics.alpha = 0.7;

              // If multi-selected, record peer graphics' original positions
              const selIds2 = selectedLandmassIdsRef?.current;
              if (selIds2 && selIds2.size > 1 && selIds2.has(itemId)) {
                dragPeers = [];
                for (const [sid, peerLg] of obj.landmasses) {
                  if (sid === itemId) continue;
                  if (!selIds2.has(sid)) continue;
                  const peerItem = peerLg.currentItem;
                  dragPeers.push({
                    graphics: peerLg.graphics,
                    origX: peerItem?.x ?? 0,
                    origY: peerItem?.y ?? 0,
                    origAlpha: 1,
                  });
                  peerLg.graphics.alpha = 0.7;
                }
              } else {
                dragPeers = null;
              }
            });

            graphics.on('globalpointermove', (ev) => {
              if (!dragging) return;
              const zoom = zoomRef.current;
              const dx = (ev.global.x - dragStart.x) / zoom;
              const dy = (ev.global.y - dragStart.y) / zoom;
              graphics.position.set(dx, dy);
              // Move peers
              if (dragPeers) {
                for (const p of dragPeers) {
                  p.graphics.position.set(dx, dy);
                }
              }
            });

            const endDrag = (ev) => {
              if (!dragging) return;
              dragging = false;
              graphics.alpha = 1;

              const zoom = zoomRef.current;
              const dx = (ev.global.x - dragStart.x) / zoom;
              const dy = (ev.global.y - dragStart.y) / zoom;
              graphics.position.set(0, 0);

              // Restore peer alphas and positions
              if (dragPeers) {
                for (const p of dragPeers) {
                  p.graphics.alpha = p.origAlpha;
                  p.graphics.position.set(0, 0);
                }
              }

              if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                // Commit new position via layer update
                const layers = mapLayersRef.current || [];
                const curLayer = layers.find((l) => l.id === layerId);
                if (curLayer) {
                  const movedIds = new Set([itemId]);
                  if (dragPeers) {
                    for (const p of dragPeers) {
                      // Find peer's item id from obj.landmasses
                      for (const [sid, lg] of obj.landmasses) {
                        if (lg.graphics === p.graphics) { movedIds.add(sid); break; }
                      }
                    }
                  }
                  const oldCollection = curLayer.collection || [];
                  const updatedCollection = (curLayer.collection || []).map((c) =>
                    movedIds.has(c.id) ? { ...c, x: (c.x ?? 0) + dx, y: (c.y ?? 0) + dy } : c
                  );
                  updateLayerRef?.current?.(layerId, { collection: updatedCollection });
                  pushHistoryRef?.current?.({
                    type: movedIds.size > 1 ? 'Move Landmasses' : 'Move Landmass',
                    undo: () => updateLayerRef?.current?.(layerId, { collection: oldCollection }),
                    redo: () => updateLayerRef?.current?.(layerId, { collection: updatedCollection }),
                  });
                }
              }
              dragPeers = null;
            };

            graphics.on('pointerup', endDrag);
            graphics.on('pointerupoutside', endDrag);

            // -- Right-click context menu: Split / Merge --------------
            graphics.on('rightclick', (ev) => {
              if (selectedLayerIdRef?.current !== layerId) return;
              if ((controlModeRef?.current ?? 'pan') !== 'select') return;
              ev.stopPropagation();

              const openMenu  = useMenuStore.getState().openRoot;
              const closeMenu = useMenuStore.getState().closeGroup;

              // Use the native DOM event's clientX/Y for correct menu position
              const nev   = ev.nativeEvent ?? ev;
              const menuX = nev.clientX ?? 0;
              const menuY = nev.clientY ?? 0;

              const cur          = lgRef.currentItem;
              const isMerging    = !!obj.pendingMerge;

              const options = [];

              // -Select All in Group- - only if this landmass has a group
              if (cur?.group) {
                options.push({
                  label: 'Select All in Group', icon: 'selectAll', action: () => {
                    const layers  = mapLayersRef.current || [];
                    const curLayer = layers.find((l) => l.id === layerId);
                    const groupItems = (curLayer?.collection || [])
                      .filter((s) => s.group === cur.group)
                      .map((s) => ({ ...s, layerId }));
                    if (groupItems.length) {
                      onSelectRef?.current?.({ landmass: { ...cur, layerId, itemId, groupItems } });
                    }
                    closeMenu('landmass-ctx');
                  },
                });
              } else {
                options.push({
                  label: 'Select All Ungrouped', icon: 'selectAll', action: () => {
                    const layers  = mapLayersRef.current || [];
                    const curLayer = layers.find((l) => l.id === layerId);
                    const ungrouped = (curLayer?.collection || [])
                      .filter((s) => !s.group)
                      .map((s) => ({ ...s, layerId }));
                    if (ungrouped.length) {
                      onSelectRef?.current?.({ landmass: { ...cur, layerId, itemId, groupItems: ungrouped } });
                    }
                    closeMenu('landmass-ctx');
                  },
                });
              }

              // Merge option
              options.push({
                label: isMerging ? 'Cancel Merge' : 'Merge With', icon: 'merge',
                action: () => {
                  if (isMerging) {
                    // Cancel pending merge
                    obj.pendingMerge = null;
                    closeMenu('landmass-ctx');
                  } else {
                    // Start merge: store this item as the merge source
                    obj.pendingMerge = { itemId, layerId };
                    onSelectRef?.current?.({ landmass: { ...cur, layerId, itemId, merging: true } });
                    closeMenu('landmass-ctx');
                  }
                },
              });

              // Delete option
              const idsToDelete = selectedLandmassIdsRef?.current?.size > 1 ? selectedLandmassIdsRef.current : new Set([itemId]);
              options.push({
                label: idsToDelete.size > 1 ? `Delete ${idsToDelete.size} Landmasses` : 'Delete',
                icon: 'delete', color: '#e06060',
                action: () => {
                  const layers  = mapLayersRef.current || [];
                  const curLayer = layers.find((l) => l.id === layerId);
                  if (curLayer) {
                    const oldCollection = curLayer.collection || [];
                    const newCollection = oldCollection.filter((c) => !idsToDelete.has(c.id));
                    updateLayerRef?.current?.(layerId, {
                      collection: newCollection,
                    });
                    pushHistoryRef?.current?.({
                      type: idsToDelete.size > 1 ? 'Delete Landmasses' : 'Delete Landmass',
                      undo: () => updateLayerRef?.current?.(layerId, { collection: oldCollection }),
                      redo: () => updateLayerRef?.current?.(layerId, { collection: newCollection }),
                    });
                  }
                  onSelectRef?.current?.(null);
                  closeMenu('landmass-ctx');
                },
              });

              openMenu('landmass-ctx', {
                type: 'custom-menu',
                position: { x: menuX, y: menuY },
                sections: [{ options }],
              });
            });
          }

          // Always keep the mutable item reference current
          lg.currentItem = item;

          // Dynamically enable/disable hit-testing based on layer selection + mode
          const hasPendingPick = !!pendingRegionFromLandmassRef?.current;
          const isInteractive = hasPendingPick
                             || (selectedLayerIdRef?.current === layer.id
                                 && (controlModeRef?.current ?? 'pan') === 'select');
          lg.graphics.eventMode = isInteractive ? 'static' : 'none';
          lg.graphics.cursor    = isInteractive ? 'pointer' : 'default';
          // Reset hover state when becoming non-interactive
          if (!isInteractive && lg.hovered) {
            lg.hovered = false;
            lg.graphics.alpha = 0.001;
          }

          if (lg.ck !== itemCk) {
            const g = lg.graphics;
            g.clear();
            g.alpha = lg.hovered ? 1 : 0.001;  // nearly invisible until hover

            const sz  = item.size ?? 800;
            const ox  = (item.x ?? 0) - sz / 2;
            const oy  = (item.y ?? 0) - sz / 2;

            // Invisible fills for ALL contours (enables reliable hover hit-testing).
            // Including holes means clicking a lake inside a landmass still selects it.
            for (const contour of (item.contours || [])) {
              const flatPts = contour.points.flatMap((p) => [
                ox + p.x * sz,
                oy + p.y * sz,
              ]);
              if (flatPts.length >= 6) {
                g.poly(flatPts).fill({ color: 0x000000, alpha: 0.001 });
              }
            }

            // Coastline strokes (visual only - fills above handle hit-testing)
            for (const contour of (item.contours || [])) {
              const flatPts = contour.points.flatMap((p) => [
                ox + p.x * sz,
                oy + p.y * sz,
              ]);
              if (flatPts.length >= 6) {
                g.poly(flatPts).stroke({ color: 0xffffff, alpha: 0.3, width: 1.5 });
              }
            }

            lg.ck = itemCk;
          }
        }

        } // end if (isLandmass)

        if (!isLandmass && obj.landmasses?.size) {
          for (const [, lg] of obj.landmasses) {
            try { lg.graphics?.destroy({ children: true }); } catch {}
          }
          obj.landmasses.clear();
        }

      }
    }

    // -- Sync stamp layer containers (GPU-rendered) ------------------------
    {
      // Build a clip-test from the first image layer's metadata so stamps
      // outside the map boundaries are hidden.
      let clipTest = null;
      const firstImageLayer = layers.find((l) => l.type === 'image' && l.imagePath);
      if (firstImageLayer) {
        const meta = metaCacheRef.current.get(firstImageLayer.imagePath);
        if (meta) {
          const { width: mw, height: mh } = meta;
          clipTest = (x, y) => x >= 0 && y >= 0 && x <= mw && y <= mh;
        }
      }

      const stampLayers = layers.filter((l) => l.type === 'stamp');
      const currentStampIds = new Set(stampLayers.map((l) => l.id));

      // Remove containers for deleted stamp layers
      for (const [id, container] of layerContainers) {
        if (container.label?.startsWith('stamp-') && !currentStampIds.has(id)) {
          container.destroy({ children: true });
          layerContainers.delete(id);
        }
      }

      // Helper: load a stamp texture by imagePath (shared cache keyed by path)
      const loadStampTex = (imgPath) => {
        const texKey = `stamp-tex-${imgPath}`;
        let tex = textureCacheRef.current.get(texKey);
        if (tex) return tex;
        if (!inflightRef.current.has(texKey)) {
          inflightRef.current.add(texKey);
          api.files?.read(imgPath).then((res) => {
            inflightRef.current.delete(texKey);
            if (!res?.ok) return;
            const u8 = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes);
            const blob = new Blob([u8], { type: res.mime || 'image/png' });
            createImageBitmap(blob).then((bitmap) => {
              const source = new PIXI.ImageSource({
                resource: bitmap,
                scaleMode: 'linear',
                autoGenerateMipmaps: true,
              });
              const newTex = new PIXI.Texture({ source });
              textureCacheRef.current.set(texKey, newTex);
              dirtyRef.current = true; // re-run to create sprites
            });
          });
        }
        return null; // not ready yet
      };

      for (let i = 0; i < layers.length; i++) {
        const layer = layers[i];
        if (layer.type !== 'stamp') continue;

        let container = layerContainers.get(layer.id);
        if (!container) {
          container = new PIXI.Container();
          container.label = `stamp-${layer.id}`;
          container.sortableChildren = true;
          layerContainers.set(layer.id, container);
          root.addChild(container);
        }
        container.zIndex  = i;
        container.visible = !_hiddenIds.includes(layer.id);

        if (_hiddenIds.includes(layer.id)) continue;

        const collection = layer.collection || [];

        // Pre-load textures for all unique imagePaths used by stamps in this layer
        // (fallback to layer.imagePath for backwards-compat with stamps that don't have their own)
        const uniquePaths = new Set();
        for (const s of collection) {
          const p = s.imagePath || layer.imagePath;
          if (p) uniquePaths.add(p);
        }
        
        let allTexturesReady = true;
        for (const p of uniquePaths) {
          if (!loadStampTex(p)) allTexturesReady = false;
        }
        // Don't skip if some textures aren't ready - render stamps that DO have textures

        const isInteractive = selectedLayerIdRef?.current === layer.id
                           && (controlModeRef?.current ?? 'pan') === 'select';
        const layerId = layer.id;

        // Use a Map keyed by stamp ID to avoid index-vs-sort mismatch
        if (!container._spriteMap) container._spriteMap = new Map();
        const spriteMap = container._spriteMap;

        // Track which stamp IDs are still present
        const currentIds = new Set(collection.map((s) => s.id));

        // Remove sprites for stamps that no longer exist
        for (const [id, oldSprite] of spriteMap) {
          if (!currentIds.has(id)) {
            oldSprite.destroy({ children: true });
            spriteMap.delete(id);
          }
        }

        // Create / update a sprite for each stamp in the collection
        for (let j = 0; j < collection.length; j++) {
          const stamp = collection[j];
          const stampId = stamp.id;
          let sprite = spriteMap.get(stampId);

          if (!sprite) {
            sprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
            sprite.anchor.set(0.5, 0.5);
            sprite._stampId = stampId;
            container.addChild(sprite);
            spriteMap.set(stampId, sprite);

            // Per-sprite drag state
            let dragging  = false;
            let dragStart = null;
            let origPos   = null;
            let dragPeers = null; // [{sprite, origX, origY}] for multi-drag

            // Hover highlight
            sprite.on('pointerover', () => { if (!dragging) sprite.tint = 0xaaccff; });
            sprite.on('pointerout',  () => { if (!dragging) sprite.tint = 0xffffff; });

            // Click to select + start drag (left-click only)
            sprite.on('pointerdown', (ev) => {
              if (ev.button !== 0) return; // ignore right-click / middle-click
              if (selectedLayerIdRef?.current !== layerId) return;
              if ((controlModeRef?.current ?? 'pan') !== 'select') return;
              ev.stopPropagation();
              // Read the fresh stamp data from the current layer
              const layers = mapLayersRef.current || [];
              const curLayer = layers.find((l) => l.id === layerId);
              const freshStamp = curLayer?.collection?.find((s) => s.id === sprite._stampId);
              const stampObj = { ...(freshStamp || {}), layerId };

              // Shift+click ' toggle into/out of multi-select
              const nativeEv = ev.nativeEvent ?? ev;
              if (nativeEv.shiftKey) {
                onSelectRef?.current?.({ stamp: stampObj, additive: true });
              } else {
                // If this stamp is already in a multi-selection, don't reset selection
                const selectedIds = selectedStampIdsRef?.current;
                if (!(selectedIds && selectedIds.size > 1 && selectedIds.has(sprite._stampId))) {
                  onSelectRef?.current?.({ stamp: stampObj });
                }
              }

              // Start drag tracking
              dragging  = true;
              dragStart = { x: ev.global.x, y: ev.global.y };
              origPos   = { x: freshStamp?.x ?? 0, y: freshStamp?.y ?? 0 };
              sprite.alpha = 0.6;

              // If multi-selected, record peer sprites' original positions
              const selIds = selectedStampIdsRef?.current;
              if (selIds && selIds.size > 1 && selIds.has(sprite._stampId)) {
                const sMap = container._spriteMap;
                dragPeers = [];
                for (const [sid, peerSprite] of sMap) {
                  if (sid === sprite._stampId) continue;
                  if (!selIds.has(sid)) continue;
                  const peerStamp = curLayer?.collection?.find((s) => s.id === sid);
                  dragPeers.push({
                    sprite: peerSprite,
                    origX: peerStamp?.x ?? peerSprite.position.x,
                    origY: peerStamp?.y ?? peerSprite.position.y,
                    origAlpha: peerStamp?.opacity ?? 1,
                  });
                  peerSprite.alpha = 0.6;
                }
              } else {
                dragPeers = null;
              }
            });

            sprite.on('globalpointermove', (ev) => {
              if (!dragging) return;
              const zoom = zoomRef.current;
              const dx = (ev.global.x - dragStart.x) / zoom;
              const dy = (ev.global.y - dragStart.y) / zoom;
              sprite.position.set(origPos.x + dx, origPos.y + dy);
              // Move peers
              if (dragPeers) {
                for (const p of dragPeers) {
                  p.sprite.position.set(p.origX + dx, p.origY + dy);
                }
              }
            });

            const endDrag = (ev) => {
              if (!dragging) return;
              dragging = false;
              sprite.tint = 0xffffff;

              const zoom = zoomRef.current;
              const dx = (ev.global.x - dragStart.x) / zoom;
              const dy = (ev.global.y - dragStart.y) / zoom;
              const newX = origPos.x + dx;
              const newY = origPos.y + dy;

              // Restore opacity from stamp data
              const layers = mapLayersRef.current || [];
              const curLayer = layers.find((l) => l.id === layerId);
              const curStamp = curLayer?.collection?.find((s) => s.id === sprite._stampId);
              sprite.alpha = curStamp?.opacity ?? 1;

              // Restore peer alphas
              if (dragPeers) {
                for (const p of dragPeers) {
                  p.sprite.alpha = p.origAlpha;
                }
              }

              if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                // Commit new positions for this stamp and all peers
                if (curLayer) {
                  const movedIds = new Set([sprite._stampId]);
                  if (dragPeers) {
                    for (const p of dragPeers) movedIds.add(p.sprite._stampId);
                  }
                  const oldCollection = curLayer.collection || [];
                  const updatedCollection = (curLayer.collection || []).map((c) =>
                    movedIds.has(c.id) ? { ...c, x: c.x + dx, y: c.y + dy } : c
                  );
                  updateLayerRef?.current?.(layerId, { collection: updatedCollection });
                  pushHistoryRef?.current?.({
                    type: 'Move Stamp(s)',
                    undo: () => updateLayerRef?.current?.(layerId, { collection: oldCollection }),
                    redo: () => updateLayerRef?.current?.(layerId, { collection: updatedCollection }),
                  });
                }
              }
              dragPeers = null;
            };

            sprite.on('pointerup', endDrag);
            sprite.on('pointerupoutside', endDrag);

            // Right-click context menu
            sprite.on('rightclick', (ev) => {
              if (selectedLayerIdRef?.current !== layerId) return;
              if ((controlModeRef?.current ?? 'pan') !== 'select') return;
              ev.stopPropagation();

              const openMenu  = useMenuStore.getState().openRoot;
              const closeMenu = useMenuStore.getState().closeGroup;
              const nev   = ev.nativeEvent ?? ev;
              const menuX = nev.clientX ?? 0;
              const menuY = nev.clientY ?? 0;

              const layers = mapLayersRef.current || [];
              const curLayer = layers.find((l) => l.id === layerId);
              const thisStamp = curLayer?.collection?.find((s) => s.id === sprite._stampId);

              // Build menu options
              const menuOptions = [];

              // -Select All in Group- - only if this stamp has a group
              if (thisStamp?.group) {
                menuOptions.push({
                  label: 'Select All in Group', icon: 'selectAll', action: () => {
                    const groupStamps = (curLayer.collection || [])
                      .filter((s) => s.group === thisStamp.group)
                      .map((s) => ({ ...s, layerId }));
                    if (groupStamps.length) {
                      onSelectRef?.current?.({ stamps: groupStamps });
                    }
                    closeMenu('stamp-ctx');
                  },
                });
              } else {
                menuOptions.push({
                  label: 'Select All Ungrouped', icon: 'selectAll', action: () => {
                    const ungrouped = (curLayer.collection || [])
                      .filter((s) => !s.group)
                      .map((s) => ({ ...s, layerId }));
                    if (ungrouped.length) {
                      onSelectRef?.current?.({ stamps: ungrouped });
                    }
                    closeMenu('stamp-ctx');
                  },
                });
              }

              menuOptions.push({
                label: 'Remove Stamp(s)', icon: 'delete', color: '#e06060', action: () => {
                  if (curLayer) {
                    // Check if there's a multi-selection by reading selectedStampIdsRef
                    const oldCollection = curLayer.collection || [];
                    const selectedIds = selectedStampIdsRef?.current;
                    if (selectedIds && selectedIds.size > 1 && selectedIds.has(sprite._stampId)) {
                      // Delete all selected stamps
                      const newCollection = (curLayer.collection || []).filter((c) => !selectedIds.has(c.id));
                      updateLayerRef?.current?.(layerId, {
                        collection: newCollection,
                      });
                      pushHistoryRef?.current?.({
                        type: 'Delete Stamp(s)',
                        undo: () => updateLayerRef?.current?.(layerId, { collection: oldCollection }),
                        redo: () => updateLayerRef?.current?.(layerId, { collection: newCollection }),
                      });
                    } else {
                      // Delete just this one
                      const newCollection = (curLayer.collection || []).filter((c) => c.id !== sprite._stampId);
                      updateLayerRef?.current?.(layerId, {
                        collection: newCollection,
                      });
                      pushHistoryRef?.current?.({
                        type: 'Delete Stamp',
                        undo: () => updateLayerRef?.current?.(layerId, { collection: oldCollection }),
                        redo: () => updateLayerRef?.current?.(layerId, { collection: newCollection }),
                      });
                    }
                  }
                  onSelectRef?.current?.(null);
                  closeMenu('stamp-ctx');
                },
              });

              openMenu('stamp-ctx', {
                type: 'custom-menu',
                position: { x: menuX, y: menuY },
                sections: [{ options: menuOptions }],
              });
            });
          }

          // Update interactivity each frame
          sprite.eventMode = isInteractive ? 'static' : 'none';
          sprite.cursor    = isInteractive ? 'pointer' : 'default';
          if (!isInteractive) sprite.tint = 0xffffff; // reset tint when non-interactive

          // Per-stamp texture: look up by stamp's own imagePath (fallback to layer.imagePath)
          const stampImgPath = stamp.imagePath || layer.imagePath;
          const stampTex = stampImgPath ? textureCacheRef.current.get(`stamp-tex-${stampImgPath}`) : null;
          if (!stampTex) {
            sprite.visible = false;
            continue; // texture not ready or no image -- hide this sprite for now
          }

          // Clip boundary: hide stamp entirely if its position is outside the clip region
          if (clipTest && !clipTest(stamp.x ?? 0, stamp.y ?? 0)) {
            sprite.visible = false;
            continue;
          }
          sprite.visible = true;

          // Update texture if it differs
          if (sprite.texture !== stampTex) sprite.texture = stampTex;

          const stampSize = stamp.size ?? 100;
          // Scale sprite so its longest side matches stampSize in world units
          const aspect = stampTex.width / stampTex.height;
          if (aspect >= 1) {
            sprite.width  = stampSize;
            sprite.height = stampSize / aspect;
          } else {
            sprite.width  = stampSize * aspect;
            sprite.height = stampSize;
          }

          sprite.position.set(stamp.x ?? 0, stamp.y ?? 0);
          sprite.rotation = stamp.rotation ?? 0;
          sprite.alpha    = stamp.opacity ?? 1;
          // Sort by Y position so stamps closer to the top render behind lower ones (depth illusion)
          sprite.zIndex   = stamp.y ?? 0;

          // Selection border (1px white outline)
          const isSelected = selectedStampIdsRef?.current?.has?.(stampId);
          let border = sprite._selBorder;
          if (isSelected) {
            const w = sprite.width;
            const h = sprite.height;
            const zoom = zoomRef.current || 1;
            const lineW = 1 / zoom; // keep 1px on screen regardless of zoom
            if (!border) {
              border = new PIXI.Graphics();
              sprite.addChild(border);
              sprite._selBorder = border;
            }
            border.clear();
            // Sprite anchor is 0.5, so local coords go from -0.5..+0.5 (normalized)
            // But we need actual local size - use texture frame + scale
            const lw = sprite.texture.width;
            const lh = sprite.texture.height;
            const sx = w / lw; // sprite scale X
            const sy = h / lh; // sprite scale Y
            const bx = -lw / 2;
            const by = -lh / 2;
            border.rect(bx, by, lw, lh).stroke({ color: 0xffffff, width: lineW / sx });
            border.visible = true;
          } else if (border) {
            border.visible = false;
          }
        }
      }
    }

    // -- Report loading progress -------------------------------------------
    updateLoadingProgress();

}, [fetchMeta, fetchTile, getVisibleTiles, rootRef, layerContainersRef, drawLayerRef, mapLayersRef, textureCacheRef, spriteCacheRef, inflightRef, metaCacheRef, zoomRef, panRef, dimensionsRef, dirtyRef, proceduralObjectsRef, onSelectRef, updateLayerRef, selectedLayerIdRef, controlModeRef, pendingRegionFromLandmassRef, selectedStampIdsRef, selectedLandmassIdsRef, requestTerrainJob, updateLoadingProgress]);
}











export { useClickHandler } from "./click-handler";

export { useDrawLayer, useStampGhost } from "./stamp-ghost";


// ******************************************************************************
// useSnapPreview - show snap point indicators on hover in add mode for road/region layers
// ******************************************************************************

export const useSnapPreview = (
  drawLayerRef, onPointerMoveRef, mapLayersRef, zoomRef,
  selectedLayer, controlMode, hiddenLayerIdsRef,
) => {
  const indicatorRef = useRef(null);
  const snapCacheRef = useRef(null);
  if (!snapCacheRef.current) snapCacheRef.current = createSnapPointCache();

  const isActive = controlMode === 'add' && (selectedLayer?.type === 'road' || selectedLayer?.type === 'region');

  useEffect(() => {
    const drawLayer = drawLayerRef.current;

    // -- Cleanup when not active --
    if (!isActive) {
      if (indicatorRef.current) {
        drawLayer?.removeChild(indicatorRef.current);
        indicatorRef.current.destroy({ children: true });
        indicatorRef.current = null;
      }
      return;
    }

    // -- Create snap indicator --
    const indicator = new PIXI.Graphics();
    indicator.circle(0, 0, 6);
    indicator.fill({ color: 0x00ccff, alpha: 0.5 });
    indicator.stroke({ width: 2, color: 0xffffff, alpha: 0.8 });
    indicator.visible = false;
    indicator.eventMode = 'none';
    drawLayer?.addChild(indicator);
    indicatorRef.current = indicator;

    const cachedBuild = snapCacheRef.current;

    const handler = ({ worldX, worldY }) => {
      const layers = mapLayersRef.current ?? [];
      // Use the memoised builder — only rebuilds when the layers ref changes.
      const pts = cachedBuild(layers, null, hiddenLayerIdsRef?.current);
      const snap = findSnap(pts, worldX, worldY, SNAP_PX / (zoomRef.current || 1));
      if (snap && indicator && !indicator.destroyed) {
        indicator.position.set(snap.x, snap.y);
        indicator.scale.set(1 / (zoomRef.current || 1));
        indicator.visible = true;
      } else if (indicator && !indicator.destroyed) {
        indicator.visible = false;
      }
    };
    onPointerMoveRef.current = handler;

    return () => {
      if (onPointerMoveRef.current === handler) onPointerMoveRef.current = null;
      if (indicatorRef.current) {
        drawLayer?.removeChild(indicatorRef.current);
        indicatorRef.current.destroy({ children: true });
        indicatorRef.current = null;
      }
    };
  }, [isActive, drawLayerRef, onPointerMoveRef, mapLayersRef, zoomRef, selectedLayer?.id]);
};


export { useBrushPainting } from "./brush-painting";
export { usePixiInitializer } from "./pixi-init";

