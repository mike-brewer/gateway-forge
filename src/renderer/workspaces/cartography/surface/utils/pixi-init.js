/**
 * pixi-init.js
 *
 * Extracted from utils.js — PixiJS application bootstrapping.
 * Creates the PIXI.Application, mounts the canvas, wires up pan/zoom/click
 * interactions, starts the render ticker, and tears everything down on unmount.
 */

import { useEffect } from "react";
import * as PIXI from "pixi.js";

export const usePixiInitializer = (updateTiles, hostRef, destroyedRef, appRef, rootRef, dimensionsRef, drawLayerRef, panRef, isPanningRef, panStartRef, zoomRef, dirtyRef, onClickRef, onContextMenuRef, controlModeRef, spriteCacheRef, textureCacheRef, inflightRef, metaCacheRef, layerContainersRef, onPointerMoveRef) => useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    destroyedRef.current = false;
    const app = new PIXI.Application();
    appRef.current = app;
    // Expose inflightRef on the app instance so external consumers (e.g. the
    // export function in CartographyToolbar) can poll tile-loading progress.
    app._gwfInflightRef = inflightRef;

    let alive = true;

    (async () => {
      // Measure the actual host element size so the canvas starts at the
      // correct dimensions instead of the 800--600 default.
      const rect = host.getBoundingClientRect();
      const width  = Math.round(rect.width)  || 800;
      const height = Math.round(rect.height) || 600;
      dimensionsRef.current = { width, height };

      await app.init({
        width,
        height,
        backgroundAlpha: 0,
        antialias: true,
        autoDensity: true,
        roundPixels: true,
        resolution: window.devicePixelRatio || 1,
        // Force WebGL - the procedural heightmap filter uses GlProgram (GLSL)
        // which is incompatible with the WebGPU renderer that PixiJS v8 prefers
        // in Electron/Chromium environments.
        preference: 'webgl',
      });
      if (!alive) return;

      host.appendChild(app.canvas);

      // Root container - pan/zoom applied here
      const root = new PIXI.Container();
      root.sortableChildren = true;   // layers stack via zIndex
      rootRef.current = root;
      app.stage.addChild(root);

      // Layer containers are created dynamically by useUpdateTiles
      // based on the mapLayers array - no static tiles container needed.

      // Ephemeral draw layer - sits above all layers, pans/zooms with the map
      const drawLayer = new PIXI.Container();
      drawLayer.zIndex = 9999;
      drawLayerRef.current = drawLayer;
      root.addChild(drawLayer);

      root.position.set(panRef.current.x, panRef.current.y);
      root.scale.set(zoomRef.current);

      // Interaction
      app.stage.eventMode = "static";
      app.stage.hitArea = new PIXI.Rectangle(0, 0, width, height);

      // --- Pointer interaction ---------------------------------------
      const CLICK_THRESHOLD = 5;

      const getClickPayload = (pos) => {
        const canvasRect = app.canvas.getBoundingClientRect();
        return {
          worldX: (pos.x - root.position.x) / zoomRef.current,
          worldY: (pos.y - root.position.y) / zoomRef.current,
          clientX: canvasRect.left + pos.x,
          clientY: canvasRect.top + pos.y,
        };
      };

      app.stage.on("pointerdown", (e) => {
        const mode = controlModeRef?.current ?? 'pan';
        const pos = e.global;

        if (mode === 'pan') {
          isPanningRef.current = true;
          panStartRef.current = {
            x: pos.x, y: pos.y,
            sx: root.position.x, sy: root.position.y,
          };
        } else {
          if (e.button !== 0) return; // ignore right-click / middle-click
          if (onClickRef?.current) {
            onClickRef.current(getClickPayload(pos));
          }
        }
      });

      app.stage.on("pointermove", (e) => {
        const pos = e.global;
        // Fire the ghost preview callback with world coords
        const worldX = (pos.x - root.position.x) / zoomRef.current;
        const worldY = (pos.y - root.position.y) / zoomRef.current;
        onPointerMoveRef?.current?.({ worldX, worldY });

        if (isPanningRef.current) {
          const dx = pos.x - panStartRef.current.x;
          const dy = pos.y - panStartRef.current.y;
          root.position.set(panStartRef.current.sx + dx, panStartRef.current.sy + dy);
          panRef.current = { x: root.position.x, y: root.position.y };
          dirtyRef.current = true;
        }
      });

      const onPointerUp = (e) => {
        if (isPanningRef.current) {
          const pos = e.global;
          const dx = pos.x - panStartRef.current.x;
          const dy = pos.y - panStartRef.current.y;
          if (Math.abs(dx) < CLICK_THRESHOLD && Math.abs(dy) < CLICK_THRESHOLD && onClickRef?.current) {
            onClickRef.current(getClickPayload(pos));
          }
        }
        isPanningRef.current = false;
      };
      app.stage.on("pointerup", onPointerUp);
      app.stage.on("pointerupoutside", onPointerUp);

      // --- Zoom (wheel) ---------------------------------------------
      const onWheel = (ev) => {
        ev.preventDefault();
        const rect = app.canvas.getBoundingClientRect();
        const mouseX = ev.clientX - rect.left;
        const mouseY = ev.clientY - rect.top;

        const oldZoom = zoomRef.current;
        const factor = ev.deltaY < 0 ? 1.1 : 1 / 1.1;
        const newZoom = Math.min(100, Math.max(0.02, oldZoom * factor));

        // Zoom toward cursor
        const wx = (mouseX - root.position.x) / oldZoom;
        const wy = (mouseY - root.position.y) / oldZoom;

        root.scale.set(newZoom);
        root.position.set(mouseX - wx * newZoom, mouseY - wy * newZoom);

        zoomRef.current = newZoom;
        panRef.current = { x: root.position.x, y: root.position.y };
        dirtyRef.current = true;
      };
      app.canvas.addEventListener("wheel", onWheel, { passive: false });

      // --- Context menu (right-click) --------------------------------
      app.canvas.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        const rect = app.canvas.getBoundingClientRect();
        const pos = { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
        onContextMenuRef?.current?.(getClickPayload(pos));
      });

      // --- Render ticker ---------------------------------------------
      app.ticker.add(() => {
        updateTiles();
      });
    })();

    return () => {
      alive = false;
      destroyedRef.current = true;

      // Cleanup sprite bookkeeping
      spriteCacheRef.current.clear();

      // Cleanup textures (GPU resources)
      for (const [, tex] of textureCacheRef.current) {
        if (tex?.destroy && typeof tex.destroy === 'function')
          tex.destroy(true);
      }
      textureCacheRef.current.clear();

      inflightRef.current.clear();

      // Destroy layer containers (also destroys child sprites/graphics)
      for (const [, container] of layerContainersRef.current) {
        try { container.destroy({ children: true }); } catch {}
      }
      layerContainersRef.current.clear();

      try { app.destroy(true, { children: true }); } catch {}
      appRef.current = null;
      rootRef.current = null;
      drawLayerRef.current = null;
    };
}, []); // mount once
