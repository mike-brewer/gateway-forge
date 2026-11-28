/**
 * brush-painting.js
 *
 * Extracted from utils.js — live brush painting on procedural layers.
 * Handles the cursor ring, live stroke preview, pointerdown/move/up events,
 * and commits finished strokes to the layer data.
 */

import { useRef, useEffect } from "react";
import * as PIXI from "pixi.js";

export const useBrushPainting = (
  drawLayerRef, onPointerMoveRef, brushDownRef,
  selectedLayer, controlMode, brushSettingsRef,
  updateLayerRef, zoomRef, dirtyRef, pushHistoryRef,
) => {
  const isPaintingRef     = useRef(false);
  const activeStrokeRef   = useRef(null);
  const cursorRef         = useRef(null);   // PIXI.Graphics cursor ring
  const liveStrokeRef     = useRef(null);   // PIXI.Graphics live preview line
  const selectedLayerRef  = useRef(selectedLayer);
  selectedLayerRef.current = selectedLayer;

  const isActive = controlMode === 'brush' && selectedLayer?.type === 'procedural';

  useEffect(() => {
    const drawLayer = drawLayerRef.current;

    // -- Cleanup when not active --
    if (!isActive) {
      if (cursorRef.current)    { drawLayer?.removeChild(cursorRef.current);    cursorRef.current.destroy();    cursorRef.current = null; }
      if (liveStrokeRef.current) { drawLayer?.removeChild(liveStrokeRef.current); liveStrokeRef.current.destroy(); liveStrokeRef.current = null; }
      isPaintingRef.current   = false;
      activeStrokeRef.current = null;
      brushDownRef.current    = null;
      // Don't null onPointerMoveRef - let stamp ghost control it when it needs to
      return;
    }

    // -- Create cursor circle --
    const cursor = new PIXI.Graphics();
    cursor.alpha  = 0.5;
    cursor.visible = false;
    drawLayer?.addChild(cursor);
    cursorRef.current = cursor;

    // -- Create live stroke preview --
    const liveGfx = new PIXI.Graphics();
    drawLayer?.addChild(liveGfx);
    liveStrokeRef.current = liveGfx;

    const drawCursor = (worldX, worldY) => {
      const settings = brushSettingsRef.current;
      if (!settings) return;
      const r = settings.brushSize ?? 20;
      cursor.clear();
      cursor.circle(0, 0, r);
      cursor.stroke({ color: settings.eraser ? 0xff4444 : 0xffffff, width: 1.5 / (zoomRef.current || 1) });
      cursor.position.set(worldX, worldY);
      cursor.visible = true;
    };

    const drawLiveStroke = () => {
      const stroke = activeStrokeRef.current;
      if (!stroke || !stroke.points.length) { liveGfx.clear(); return; }
      liveGfx.clear();

      const pts = stroke.points;
      const r   = stroke.radius ?? 20;
      // Use a semi-transparent white preview for texture strokes, red-ish for eraser
      const col = stroke.eraser ? 0xff4444 : (stroke.textureId ? 0xaaaaaa : parseInt((stroke.color || '#ff0000').replace('#', ''), 16));

      liveGfx.setStrokeStyle({
        width: r * 2,
        color: col,
        alpha: (stroke.opacity ?? 1) * 0.35,
        cap:   stroke.brushType === 'square' ? 'square' : 'round',
        join:  stroke.brushType === 'square' ? 'miter'  : 'round',
      });

      if (pts.length === 1) {
        liveGfx.circle(pts[0].x, pts[0].y, r);
        liveGfx.fill({ color: col, alpha: (stroke.opacity ?? 1) * 0.35 });
      } else {
        liveGfx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) liveGfx.lineTo(pts[i].x, pts[i].y);
        liveGfx.stroke();
      }
    };

    // -- Pointerdown (brush stroke start) --
    brushDownRef.current = ({ worldX, worldY }) => {
      const settings = brushSettingsRef.current;
      if (!settings) return;

      // For non-eraser strokes, require a texture to be selected
      if (!settings.eraser && !settings.brushTexture) return;

      isPaintingRef.current = true;
      activeStrokeRef.current = {
        points:    [{ x: worldX, y: worldY }],
        textureId: settings.eraser ? undefined : (settings.brushTexture || undefined),
        tileScale: settings.brushTileScale ?? 1,
        radius:    settings.brushSize    ?? 20,
        opacity:   settings.brushOpacity ?? 1,
        brushType: settings.brushType    || 'round-soft',
        eraser:    !!settings.eraser,
      };
      drawLiveStroke();
    };

    // -- Pointermove (cursor + accumulate points) --
    // Minimum distance threshold to avoid excessive point accumulation
    // on high-refresh/high-DPI displays
    const MIN_DIST_SQ = 4; // 2px minimum distance squared
    onPointerMoveRef.current = ({ worldX, worldY }) => {
      drawCursor(worldX, worldY);
      if (isPaintingRef.current && activeStrokeRef.current) {
        const pts = activeStrokeRef.current.points;
        const last = pts[pts.length - 1];
        const dx = worldX - last.x;
        const dy = worldY - last.y;
        if (dx * dx + dy * dy >= MIN_DIST_SQ) {
          pts.push({ x: worldX, y: worldY });
          drawLiveStroke();
        }
      }
    };

    // -- Pointerup (commit stroke) --
    const onPointerUp = () => {
      if (!isPaintingRef.current) return;
      isPaintingRef.current = false;
      const stroke = activeStrokeRef.current;
      activeStrokeRef.current = null;
      liveGfx.clear();

      if (stroke && stroke.points.length > 0) {
        const layer = selectedLayerRef.current;
        if (layer) {
          const existing = layer.paintStrokes || [];
          const newStrokes = [...existing, stroke];
          updateLayerRef.current(layer.id, { paintStrokes: newStrokes });
          dirtyRef.current = true;

          // Push undo/redo history
          pushHistoryRef?.current?.({
            type: 'Paint Stroke',
            undo: () => updateLayerRef.current(layer.id, { paintStrokes: existing }),
            redo: () => updateLayerRef.current(layer.id, { paintStrokes: newStrokes }),
          });
        }
      }
    };
    window.addEventListener('pointerup', onPointerUp);

    return () => {
      window.removeEventListener('pointerup', onPointerUp);
      brushDownRef.current = null;
      if (cursorRef.current)     { drawLayer?.removeChild(cursorRef.current);     cursorRef.current.destroy();     cursorRef.current = null; }
      if (liveStrokeRef.current) { drawLayer?.removeChild(liveStrokeRef.current); liveStrokeRef.current.destroy(); liveStrokeRef.current = null; }
      isPaintingRef.current   = false;
      activeStrokeRef.current = null;
    };
  }, [isActive, selectedLayer?.id, drawLayerRef, onPointerMoveRef, brushDownRef,
      brushSettingsRef, updateLayerRef, zoomRef, dirtyRef, pushHistoryRef]);
};
