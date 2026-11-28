/**
 * stamp-ghost.js
 *
 * Extracted from utils.js — stamp ghost preview (follows mouse cursor in
 * add+stamp mode), draw-layer helper, and area-ghost layout generator.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as PIXI from "pixi.js";

const api = window.api;

// ---------------------------------------------------------------------------
// useDrawLayer — thin wrapper around a PIXI.Container ref for ephemeral
// overlays (snap rings, ghost sprites, brush cursors).
// ---------------------------------------------------------------------------

export const useDrawLayer = (drawLayerRef) => useMemo(() => ({
  /** The raw PIXI.Container - null until the app mounts */
  get container() { return drawLayerRef.current; },

  /** Add one or more display objects (Sprite, Graphics, Text, Container) */
  add(...children)   { children.forEach((c) => drawLayerRef.current?.addChild(c)); },

  /** Remove one or more display objects (does NOT destroy them) */
  remove(...children){ children.forEach((c) => drawLayerRef.current?.removeChild(c)); },

  /** Remove and destroy all children */
  clear() {
    const layer = drawLayerRef.current;
    if (!layer) return;
    while (layer.children.length) {
      layer.children[0].destroy({ children: true });
    }
  },
}), [drawLayerRef]);


// ---------------------------------------------------------------------------
// generateAreaGhostLayout — randomized stamp positions within a circle
// ---------------------------------------------------------------------------

function generateAreaGhostLayout(imageCollection, radius, countMin, countMax, baseSize, sizeVariance) {
  const count = Math.floor(Math.random() * (countMax - countMin + 1)) + countMin;
  const items = [];
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * radius;
    const sizeMultiplier = 1 + (Math.random() * 2 - 1) * sizeVariance;
    items.push({
      offsetX: Math.cos(angle) * r,
      offsetY: Math.sin(angle) * r,
      imagePath: imageCollection[Math.floor(Math.random() * imageCollection.length)],
      sizeMultiplier: Math.max(0.1, sizeMultiplier),
    });
  }
  return items;
}


// ---------------------------------------------------------------------------
// useStampGhost — ghost preview following the cursor in add + stamp mode
// ---------------------------------------------------------------------------

export const useStampGhost = (drawLayerRef, stampGhostRef, onPointerMoveRef, selectedLayer, controlMode, textureCacheRef, inflightRef, dirtyRef) => {
  // State trigger so the effect re-runs once a newly-loaded texture is ready
  const [texReady, setTexReady] = useState(0);
  // Stable randomized layout for area mode ghost (re-rolled on click via key change)
  const [areaLayoutKey, setAreaLayoutKey] = useState(0);
  // Persist the generated layout across control-mode changes (e.g. space-to-pan)
  const areaLayoutRef = useRef(null);
  const areaLayoutParamsRef = useRef(null);
  // Track the handler this hook last assigned to onPointerMoveRef so cleanup
  // only nulls the ref if it still belongs to this hook (prevents contention
  // with useSnapPreview / useBrushPainting).
  const ownHandlerRef = useRef(null);

  // Helper to load a texture (shared with the main tile update loop)
  const loadTex = useCallback((imgPath) => {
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
          dirtyRef.current = true;
          setTexReady((c) => c + 1);
        });
      });
    }
    return null;
  }, [textureCacheRef, inflightRef, dirtyRef]);

  // Expose a re-roll function so the click handler can ask for a new layout after placing
  // We store it on the stampGhostRef for convenience
  useEffect(() => {
    if (stampGhostRef.current !== null && typeof stampGhostRef.current === 'object') {
      stampGhostRef.current._rerollLayout = () => {
        areaLayoutRef.current = null;
        areaLayoutParamsRef.current = null;
        setAreaLayoutKey((c) => c + 1);
      };
    }
  });

  useEffect(() => {
    const drawLayer = drawLayerRef.current;
    const stampMode = selectedLayer?.stampMode || 'single';
    const isActive = controlMode === 'add' && selectedLayer?.type === 'stamp';
    const hasSingleImage = !!selectedLayer?.imagePath;
    const hasCollection = (selectedLayer?.imageCollection || []).length > 0;

    const shouldShow = isActive && (
      (stampMode === 'single' && (hasSingleImage || hasCollection)) ||
      (stampMode === 'area' && hasCollection)
    );

    // -- Cleanup when not active --
    if (!shouldShow) {
      if (stampGhostRef.current) {
        drawLayer?.removeChild(stampGhostRef.current);
        stampGhostRef.current.destroy({ children: true });
        stampGhostRef.current = null;
      }
      if (onPointerMoveRef.current === ownHandlerRef.current) onPointerMoveRef.current = null;
      ownHandlerRef.current = null;
      return;
    }

    // **********************************************************************
    // SINGLE MODE - one ghost sprite following cursor
    // **********************************************************************
    if (stampMode === 'single') {
      const singleCollection = selectedLayer.imageCollection || [];
      const imgPath = selectedLayer.imagePath || (singleCollection.length > 0 ? singleCollection[0] : null);
      if (!imgPath) return; // no image available
      const tex = loadTex(imgPath);
      if (!tex) return; // not loaded yet

      // Create the ghost sprite if needed
      if (!stampGhostRef.current && drawLayer) {
        const ghost = new PIXI.Sprite(tex);
        ghost.anchor.set(0.5, 0.5);
        ghost.alpha = 0.35;
        ghost.eventMode = 'none';
        ghost.visible = false;
        drawLayer.addChild(ghost);
        stampGhostRef.current = ghost;
      }

      const ghost = stampGhostRef.current;
      if (!ghost) return;
      if (ghost.texture !== tex) ghost.texture = tex;

      const stampSize = selectedLayer.stampSize ?? 100;
      const aspect = tex.width / tex.height;
      if (aspect >= 1) {
        ghost.width  = stampSize;
        ghost.height = stampSize / aspect;
      } else {
        ghost.width  = stampSize * aspect;
        ghost.height = stampSize;
      }
      ghost.alpha = (selectedLayer.stampOpacity ?? 1) * 0.4;

      const singleHandler = ({ worldX, worldY }) => {
        if (ghost && !ghost.destroyed) {
          ghost.position.set(worldX, worldY);
          ghost.visible = true;
        }
      };
      onPointerMoveRef.current = singleHandler;
      ownHandlerRef.current = singleHandler;

      return () => {
        if (onPointerMoveRef.current === singleHandler) onPointerMoveRef.current = null;
        ownHandlerRef.current = null;
        if (stampGhostRef.current) {
          drawLayer?.removeChild(stampGhostRef.current);
          stampGhostRef.current.destroy({ children: true });
          stampGhostRef.current = null;
        }
      };
    }

    // **********************************************************************
    // AREA MODE - circle outline + randomized ghost sprites
    // **********************************************************************
    const imageCollection = selectedLayer.imageCollection || [];
    const radius = selectedLayer.stampArea ?? 200;
    const countMin = selectedLayer.stampCountMin ?? 3;
    const countMax = selectedLayer.stampCountMax ?? 8;
    const sizeVariance = selectedLayer.stampSizeVariance ?? 0.3;
    const baseSize = selectedLayer.stampSize ?? 100;
    const baseOpacity = selectedLayer.stampOpacity ?? 1;



    // Pre-load all collection textures
    let allReady = true;
    for (const p of imageCollection) {
      if (!loadTex(p)) allReady = false;
    }
    if (!allReady) return; // wait until all textures are cached

    // Build a params key so we only regenerate the layout when relevant settings
    // or the explicit re-roll key change - NOT when controlMode toggles (space-to-pan).
    const paramsKey = `${areaLayoutKey}:${imageCollection.join(',')}:${radius}:${countMin}:${countMax}:${sizeVariance}:${baseSize}`;
    let layout;
    if (areaLayoutParamsRef.current === paramsKey && areaLayoutRef.current) {
      layout = areaLayoutRef.current;
    } else {
      layout = generateAreaGhostLayout(imageCollection, radius, countMin, countMax, baseSize, sizeVariance);
      areaLayoutRef.current = layout;
      areaLayoutParamsRef.current = paramsKey;
    }

    // Create a container for area ghost
    if (stampGhostRef.current) {
      drawLayer?.removeChild(stampGhostRef.current);
      stampGhostRef.current.destroy({ children: true });
      stampGhostRef.current = null;
    }

    const container = new PIXI.Container();
    container.eventMode = 'none';
    container.visible = false;

    // Draw circle outline
    const circle = new PIXI.Graphics();
    circle.circle(0, 0, radius);
    circle.stroke({ width: 2, color: 0xffffff, alpha: 0.35 });
    container.addChild(circle);

    // Create ghost sprites for each layout item
    for (const item of layout) {
      const tex = textureCacheRef.current.get(`stamp-tex-${item.imagePath}`);
      if (!tex) continue;

      const sprite = new PIXI.Sprite(tex);
      sprite.anchor.set(0.5, 0.5);
      sprite.position.set(item.offsetX, item.offsetY);
      sprite.alpha = baseOpacity * 0.35;
      sprite.eventMode = 'none';

      const stampSize = baseSize * item.sizeMultiplier;
      const aspect = tex.width / tex.height;
      if (aspect >= 1) {
        sprite.width  = stampSize;
        sprite.height = stampSize / aspect;
      } else {
        sprite.width  = stampSize * aspect;
        sprite.height = stampSize;
      }

      container.addChild(sprite);
    }

    drawLayer?.addChild(container);
    stampGhostRef.current = container;
    stampGhostRef.current._rerollLayout = () => {
      areaLayoutRef.current = null;
      areaLayoutParamsRef.current = null;
      setAreaLayoutKey((c) => c + 1);
    };
    stampGhostRef.current._areaLayout = layout;

    const areaHandler = ({ worldX, worldY }) => {
      if (container && !container.destroyed) {
        container.position.set(worldX, worldY);
        container.visible = true;
      }
    };
    onPointerMoveRef.current = areaHandler;
    ownHandlerRef.current = areaHandler;

    return () => {
      if (onPointerMoveRef.current === areaHandler) onPointerMoveRef.current = null;
      ownHandlerRef.current = null;
      if (stampGhostRef.current) {
        drawLayer?.removeChild(stampGhostRef.current);
        stampGhostRef.current.destroy({ children: true });
        stampGhostRef.current = null;
      }
    };
  }, [drawLayerRef, stampGhostRef, onPointerMoveRef, selectedLayer?.id, selectedLayer?.type,
      selectedLayer?.imagePath, selectedLayer?.stampSize, selectedLayer?.stampOpacity,
      selectedLayer?.stampMode, selectedLayer?.stampArea, selectedLayer?.stampCountMin,
      selectedLayer?.stampCountMax, selectedLayer?.stampSizeVariance,
      selectedLayer?.imageCollection,
      controlMode, textureCacheRef, inflightRef, dirtyRef, texReady, areaLayoutKey, loadTex]);
};
