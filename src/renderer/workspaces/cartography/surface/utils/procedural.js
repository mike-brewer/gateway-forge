import * as PIXI from "pixi.js";
import { ID } from "../../../../utils/helpers";
import { buildPerm, fbm, fbm3, ridgedFbm, warpedFbm } from "./noise";
import { generateLandmass } from "./marchingSquares";
import { PROC_FILTER_VERT, PROC_FILTER_FRAG, getWorldFilterFragment, normalizeWorldAppearanceMode } from "./shaders";
import { applyTerrainDiffusion, getDiffusionSettings } from "./diffusion";
import { unionPolygon } from "./polygonSubtract";
import { computePlanarWorldHeightmapPixels, computeWorldHeightmapPixels } from "./terrainComputeShared";

const api = window.api;
// Module-level cache: relFiles path ' ImageBitmap (for canvas pattern fills)
const _brushTextureBitmaps = new Map();

/**
 * Pre-load texture images as ImageBitmaps so rasterizePaintStrokes can use
 * them synchronously with ctx.createPattern().  Call when textureCollection
 * changes.  Returns true if any new textures were loaded.
 */
export async function preloadBrushTextureBitmaps(paths) {
  const missing = (paths || []).filter((f) => f && !_brushTextureBitmaps.has(f));
  if (!missing.length) return false;
  await Promise.all(missing.map(async (f) => {
    try {
      let result = await api.files.read(f);

      if (!result?.ok) return;
      const blob = new Blob([result.bytes], { type: result.mime || 'image/png' });
      const bitmap = await createImageBitmap(blob);
      _brushTextureBitmaps.set(f, bitmap);
    } catch (e) {
      console.warn('Failed to load brush texture:', f, e);
    }
  }));
  return true;
}

/**
 * Rasterize an array of paint strokes to an RGBA OffscreenCanvas ' PIXI.Texture.
 *
 * Each stroke = { points: [{x,y}], radius: Number, opacity: Number,
 *                 brushType: 'round-soft'|'round-hard'|'square', eraser: Boolean,
 *                 textureId: String (relFiles path, optional),
 *                 color: '#rrggbb' (legacy fallback) }
 *
 * Coordinates are in *layer-space* (0-sizeW, 0-sizeH).
 * The output canvas is scaled to the procedural render resolution.
 *
 * When `layerId` is provided, the function uses the incremental paint cache:
 *   - If strokes were only appended (count grew), render only the new strokes
 *     on top of the cached base canvas.
 *   - If strokes were removed/reordered, fall back to full re-rasterisation.
 */
export function rasterizePaintStrokes(strokes, sizeW, sizeH, layerId) {
  if (!strokes?.length) return null;

  const aspect = sizeH / sizeW;
  const rw = Math.min(4096, Math.max(256, Math.round(sizeW)));
  const rh = Math.min(4096, Math.max(256, Math.round(rw * aspect)));

  // -- Incremental check --
  let startIndex = 0;
  let canvas;
  const cached = layerId ? _getPaintCacheEntry(layerId) : null;
  if (cached && cached.rw === rw && cached.rh === rh && cached.strokeCount <= strokes.length) {
    // We can potentially reuse the base canvas
    startIndex = cached.strokeCount;
    if (startIndex === strokes.length) {
      // Nothing new — return from cache directly
      const bitmap = cached.canvas.transferToImageBitmap
        ? new OffscreenCanvas(rw, rh)
        : cached.canvas;
      if (bitmap !== cached.canvas) {
        bitmap.getContext('2d').drawImage(cached.canvas, 0, 0);
      }
      const bm = bitmap.transferToImageBitmap();
      const source = new PIXI.ImageSource({ resource: bm, scaleMode: 'linear', autoGenerateMipmaps: true });
      return new PIXI.Texture({ source });
    }
    // Clone the cached canvas as our starting point
    canvas = new OffscreenCanvas(rw, rh);
    canvas.getContext('2d').drawImage(cached.canvas, 0, 0);
  } else {
    canvas = new OffscreenCanvas(rw, rh);
    startIndex = 0;
  }

  const ctx = canvas.getContext('2d');

  // Scale factor from layer coords to canvas coords
  const scaleX = rw / sizeW;
  const scaleY = rh / sizeH;

  /** Build a CanvasPattern from a cached texture bitmap, tiled at natural size.
   *  tileScale=1 ' 1 texture pixel = 1 world unit.  tileScale=2 ' each tile covers 2-- area. */
  const makePattern = (targetCtx, textureId, tileScale = 1, offsetX = 0, offsetY = 0) => {
    const bitmap = _brushTextureBitmaps.get(textureId);
    if (!bitmap) return null;
    const pat = targetCtx.createPattern(bitmap, 'repeat');
    const ts = tileScale || 1;
    pat.setTransform({ a: scaleX * ts, b: 0, c: 0, d: scaleY * ts, e: -offsetX, f: -offsetY });
    return pat;
  };

  for (let si = startIndex; si < strokes.length; si++) {
    const stroke = strokes[si];
    const pts = stroke.points;
    if (!pts?.length) continue;

    const r = (stroke.radius ?? 20) * scaleX;
    const isEraser = !!stroke.eraser;
    const isSoft = stroke.brushType === 'round-soft';
    const hasTexture = !isEraser && stroke.textureId && _brushTextureBitmaps.has(stroke.textureId);

    // Skip non-eraser strokes that have neither texture nor color
    if (!isEraser && !hasTexture && !stroke.color) continue;

    // -- Soft brush: stamp radial gradient circles along the path --
    // Render at full opacity to a temp canvas, then composite at stroke opacity.
    // This prevents overlap artifacts (checkering) at low opacity values.
    if (isSoft) {
      const col = isEraser ? '#ffffff' : (hasTexture ? '#ffffff' : (stroke.color || '#ff0000'));
      const spacing = Math.max(1, r * 0.15);

      // Parse color once for gradient stops
      const parsed = col.replace('#', '');
      const cR = parseInt(parsed.substring(0, 2), 16) || 0;
      const cG = parseInt(parsed.substring(2, 4), 16) || 0;
      const cB = parseInt(parsed.substring(4, 6), 16) || 0;

      // Compute bounding box of the stroke to minimise temp canvas size
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of pts) {
        const px = p.x * scaleX, py = p.y * scaleY;
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
      }
      // Pad by radius
      minX = Math.max(0, Math.floor(minX - r));
      minY = Math.max(0, Math.floor(minY - r));
      maxX = Math.min(rw, Math.ceil(maxX + r));
      maxY = Math.min(rh, Math.ceil(maxY + r));
      const tw = maxX - minX;
      const th = maxY - minY;

      if (tw > 0 && th > 0) {
        // Temp canvas for this stroke - rendered at full opacity
        const tmpCanvas = new OffscreenCanvas(tw, th);
        const tmpCtx = tmpCanvas.getContext('2d');

        const stampAt = (cx, cy) => {
          // Offset to temp canvas coords
          const lx = cx - minX, ly = cy - minY;
          const grad = tmpCtx.createRadialGradient(lx, ly, 0, lx, ly, r);
          grad.addColorStop(0, col);
          grad.addColorStop(0.6, col);  // solid core
          grad.addColorStop(1, `rgba(${cR},${cG},${cB},0)`);
          tmpCtx.fillStyle = grad;
          tmpCtx.fillRect(lx - r, ly - r, r * 2, r * 2);
        };

        if (pts.length === 1) {
          stampAt(pts[0].x * scaleX, pts[0].y * scaleY);
        } else {
          let prevX = pts[0].x * scaleX;
          let prevY = pts[0].y * scaleY;
          stampAt(prevX, prevY);
          let carry = 0;
          for (let i = 1; i < pts.length; i++) {
            const nx = pts[i].x * scaleX;
            const ny = pts[i].y * scaleY;
            const dx = nx - prevX;
            const dy = ny - prevY;
            const segLen = Math.sqrt(dx * dx + dy * dy);
            if (segLen < 0.001) continue;
            const ux = dx / segLen, uy = dy / segLen;
            let d = spacing - carry;
            while (d <= segLen) {
              stampAt(prevX + ux * d, prevY + uy * d);
              d += spacing;
            }
            carry = segLen - (d - spacing);
            prevX = nx;
            prevY = ny;
          }
        }

        if (hasTexture) {
          // Mask the texture pattern with the soft alpha shape
          const texCanvas = new OffscreenCanvas(tw, th);
          const texCtx = texCanvas.getContext('2d');
          const pat = makePattern(texCtx, stroke.textureId, stroke.tileScale, minX, minY);
          if (pat) {
            texCtx.fillStyle = pat;
            texCtx.fillRect(0, 0, tw, th);
            // Use the soft gradient as an alpha mask
            texCtx.globalCompositeOperation = 'destination-in';
            texCtx.drawImage(tmpCanvas, 0, 0);
            // Composite onto main canvas
            ctx.save();
            ctx.globalAlpha = stroke.opacity ?? 1;
            ctx.globalCompositeOperation = 'source-over';
            ctx.drawImage(texCanvas, minX, minY);
            ctx.restore();
          }
        } else {
          // Original solid-color compositing
          ctx.save();
          ctx.globalAlpha = stroke.opacity ?? 1;
          ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
          ctx.drawImage(tmpCanvas, minX, minY);
          ctx.restore();
        }
      }
      continue;
    }

    // -- Hard / Square / Eraser brushes --
    ctx.save();
    ctx.globalAlpha = stroke.opacity ?? 1;
    ctx.globalCompositeOperation = isEraser ? 'destination-out' : 'source-over';
    ctx.lineCap = stroke.brushType === 'square' ? 'square' : 'round';
    ctx.lineJoin = stroke.brushType === 'square' ? 'miter' : 'round';
    ctx.lineWidth = r * 2;

    // Determine fill: texture pattern or solid color
    let fillStyle;
    if (hasTexture) {
      fillStyle = makePattern(ctx, stroke.textureId, stroke.tileScale) || '#ff0000';
    } else {
      fillStyle = isEraser ? '#ffffff' : (stroke.color || '#ff0000');
    }
    ctx.strokeStyle = fillStyle;
    ctx.fillStyle = fillStyle;

    if (pts.length === 1) {
      // Single point - draw a filled circle/square
      const x = pts[0].x * scaleX;
      const y = pts[0].y * scaleY;
      if (stroke.brushType === 'square') {
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Multi-point stroke - draw thick polyline
      ctx.beginPath();
      ctx.moveTo(pts[0].x * scaleX, pts[0].y * scaleY);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x * scaleX, pts[i].y * scaleY);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // -- Save to incremental cache --
  if (layerId) {
    const cacheCanvas = new OffscreenCanvas(rw, rh);
    cacheCanvas.getContext('2d').drawImage(canvas, 0, 0);
    _setPaintCacheEntry(layerId, strokes.length, cacheCanvas, rw, rh);
  }

  const bitmap = canvas.transferToImageBitmap();
  const source = new PIXI.ImageSource({ resource: bitmap, scaleMode: 'linear', autoGenerateMipmaps: true });
  return new PIXI.Texture({ source });
}

/** Cache key for paint strokes - changes whenever strokes array changes */
export function paintStrokesKey(layer, textureVersion) {
  const strokes = layer.paintStrokes;
  if (!strokes?.length) return '';
  // Use length + last stroke's first-point hash + textureVersion as a quick diff key.
  // This is cheaper than JSON.stringify of the whole array and still catches
  // appends (new stroke) and full replacements (undo).
  const last = strokes[strokes.length - 1];
  const fp = last?.points?.[0];
  return `paint:${strokes.length}:${fp?.x?.toFixed(2) ?? ''}:${fp?.y?.toFixed(2) ?? ''}:${last?.points?.length ?? 0}:${textureVersion ?? 0}`;
}

/**
 * Incremental paint-stroke rasterization cache.
 *
 * Maintains a `baseCanvas` with the rasterised result of the first N strokes.
 * When a new stroke is appended, only that stroke is rendered onto a copy of
 * the base, avoiding full re-rasterisation on every commit.
 *
 * Falls back to full rasterisation when strokes are deleted/reordered (undo).
 */
const _paintCache = new Map(); // layerId → { strokeCount, canvas, rw, rh }

function _getPaintCacheEntry(layerId) {
  return _paintCache.get(layerId) || null;
}

function _setPaintCacheEntry(layerId, strokeCount, canvas, rw, rh) {
  _paintCache.set(layerId, { strokeCount, canvas, rw, rh });
}

/** Clear the paint cache for a layer (e.g. on layer delete / entity change). */
export function clearPaintCache(layerId) {
  if (layerId) _paintCache.delete(layerId);
  else _paintCache.clear();
}


const PROC_RENDER_MAX = 4096;
const PROC_PX_PER_UNIT = 0.75;  // heightmap px per world unit (GPU upscales)

function hexStrToRgb(hex) {
  let h = (hex || '#3a6ea5').replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16) || 0;
  return { r: (n >> 16) & 0xff, g: (n >> 8) & 0xff, b: n & 0xff };
}
function rgbToVec3(rgb) { return new Float32Array([rgb.r / 255, rgb.g / 255, rgb.b / 255]); }
function clamp01(v) { return Math.min(1, Math.max(0, v)); }
function mixValues(a, b, t) { return a + (b - a) * t; }
function smoothstep(edge0, edge1, x) {
  const d = edge1 - edge0;
  if (Math.abs(d) < 1e-9) return x < edge0 ? 0 : 1;
  const t = clamp01((x - edge0) / d);
  return t * t * (3 - 2 * t);
}

const _hmCache = new Map();
const _HM_CACHE_MAX = 30;

export function getLandmassHeightmap(item) {
  const key = [item.seed ?? 0, item.scale ?? 4, item.octaves ?? 6,
               item.persistence ?? 0.5, item.lacunarity ?? 2.0,
               item.falloffStrength ?? 1.8].join(':');
  if (_hmCache.has(key)) return _hmCache.get(key);
  // Use generateLandmass (not generateLandmassHeightmap) so the heightmap
  // is masked to only include the single largest landmass body.
  const result = generateLandmass({
    seed: item.seed ?? 0, scale: item.scale ?? 4,
    octaves: item.octaves ?? 6, persistence: item.persistence ?? 0.5,
    lacunarity: item.lacunarity ?? 2.0, falloffStrength: item.falloffStrength ?? 1.8,
    waterLevel: item.waterLevel ?? 0.45,
  });
  _hmCache.set(key, result);
  if (_hmCache.size > _HM_CACHE_MAX) _hmCache.delete(_hmCache.keys().next().value);
  return result;
}

// -- Config keys (split: heightmap data vs shader uniforms) --------------------

/** Key for data that requires a heightmap texture rebuild */
export function heightmapConfigKey(layer) {
  const s = layer.size ?? { w: 2048, h: 2048 };
  const mode = layer.mode ?? 'landmass';
  const diffusion = getDiffusionSettings(layer);
  const terrain = resolveTerrainParams(layer);
  const parts = [mode, s.w, s.h, terrain.render.waterLevel, terrain.modelVersion, terrain.scalePreset];

  parts.push(
    diffusion.enabled ? 1 : 0,
    diffusion.thermalIterations,
    diffusion.talus,
    diffusion.erosionRate,
    diffusion.smoothIterations,
    diffusion.smoothStrength,
    diffusion.preserveDetails,
  );

  if (mode === 'noise') {
    // Noise mode: full-canvas noise params + mix weights
    parts.push(
      layer.noiseSeed ?? 0,
      terrain.noise.scale,
      terrain.noise.octaves,
      terrain.noise.persistence,
      terrain.noise.lacunarity,
      terrain.noise.peakBoost,
      terrain.preset,
      terrain.macroScale,
      terrain.macroWarp,
      terrain.macroStrength,
      terrain.continentCurve,
      terrain.shelf,
      terrain.ridgeScale,
      terrain.ridgeStrength,
      terrain.ridgeMask,
      terrain.valleyStrength,
      terrain.baseStrength,
      terrain.normalize,
      terrain.hypsometric,
      terrain.climate.moistureSeed,
      terrain.climate.temperatureSeed,
      terrain.climate.drainageSeed,
      terrain.erosion.thermalIterations,
      terrain.erosion.talus,
      terrain.erosion.erosionRate,
      terrain.erosion.smoothIterations,
      terrain.erosion.smoothStrength,
      terrain.erosion.preserveDetails,
    );
  } else {
    // Landmass mode: collection items + water params
    parts.push(
      layer.showWater      ?? false,
    );
    for (const item of (layer.collection || [])) {
      const crop = item.hmCrop;
      parts.push(item.id, (item.x ?? 0).toFixed(1), (item.y ?? 0).toFixed(1),
                 item.size ?? 800,
                 item.seed ?? 0, item.waterLevel ?? 0.45,
                 item.scale ?? 4, item.octaves ?? 6,
                 item.persistence ?? 0.5, item.lacunarity ?? 2.0,
                 item.falloffStrength ?? 1.8,
                 item.rotation ?? 0,
                 crop ? `${crop.x.toFixed(3)},${crop.y.toFixed(3)},${crop.w.toFixed(3)},${crop.h.toFixed(3)}` : 'full');
      // Include hmSources for merged items
      if (item.hmSources) {
        for (const src of item.hmSources) {
          const sc = src.hmCrop;
          const sr = src.region;
          parts.push('src', src.seed ?? 0,
                     sc ? `${sc.x.toFixed(3)},${sc.y.toFixed(3)},${sc.w.toFixed(3)},${sc.h.toFixed(3)}` : 'full',
                     sr ? `${sr.x.toFixed(3)},${sr.y.toFixed(3)},${sr.w.toFixed(3)},${sr.h.toFixed(3)}` : 'full');
        }
      }
    }
  }
  return parts.join(':');
}

// -- Point-in-polygon (ray casting) ---------------------------------------

export function pointInPolygon(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x, yi = pts[i].y;
    const xj = pts[j].x, yj = pts[j].y;
    if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// -- Merge two landmasses into one ----------------------------------------

export function mergeLandmasses(itemA, itemB) {
  const sizeA = itemA.size ?? 800;
  const sizeB = itemB.size ?? 800;

  // Compute world-space bounding boxes
  const axMin = (itemA.x ?? 0) - sizeA / 2, axMax = axMin + sizeA;
  const ayMin = (itemA.y ?? 0) - sizeA / 2, ayMax = ayMin + sizeA;
  const bxMin = (itemB.x ?? 0) - sizeB / 2, bxMax = bxMin + sizeB;
  const byMin = (itemB.y ?? 0) - sizeB / 2, byMax = byMin + sizeB;

  // Combined bounding box
  const margin = 10;
  const cxMin = Math.min(axMin, bxMin) - margin;
  const cyMin = Math.min(ayMin, byMin) - margin;
  const cxMax = Math.max(axMax, bxMax) + margin;
  const cyMax = Math.max(ayMax, byMax) + margin;

  // Make it square
  const cw = cxMax - cxMin, ch = cyMax - cyMin;
  const newSize = Math.max(cw, ch);
  const newX = (cxMin + cxMax) / 2;
  const newY = (cyMin + cyMax) / 2;
  const nxMin = newX - newSize / 2;
  const nyMin = newY - newSize / 2;

  // Remap contours from each item into the new coordinate space
  const remapContours = (itm) => {
    const sz = itm.size ?? 800;
    const ixMin = (itm.x ?? 0) - sz / 2;
    const iyMin = (itm.y ?? 0) - sz / 2;
    return (itm.contours || []).map((c) => ({
      hole: c.hole,
      points: c.points.map((p) => ({
        x: (ixMin + p.x * sz - nxMin) / newSize,
        y: (iyMin + p.y * sz - nyMin) / newSize,
      })),
    }));
  };

  // Compute polygon union of the outer (non-hole) contours
  const contoursA = remapContours(itemA);
  const contoursB = remapContours(itemB);
  const outerA = contoursA.filter((c) => !c.hole);
  const outerB = contoursB.filter((c) => !c.hole);
  const holesA = contoursA.filter((c) => c.hole);
  const holesB = contoursB.filter((c) => c.hole);

  let mergedContours;

  // Try to union each pair of outer contours
  if (outerA.length && outerB.length) {
    // Start with A's first outer contour, union with each B outer contour
    let unionPts = outerA[0].points;
    let unionSucceeded = false;
    for (const ob of outerB) {
      const result = unionPolygon(unionPts, ob.points);
      if (result) { unionPts = result; unionSucceeded = true; }
    }
    // Union remaining A outer contours
    for (let i = 1; i < outerA.length; i++) {
      const result = unionPolygon(unionPts, outerA[i].points);
      if (result) { unionPts = result; unionSucceeded = true; }
    }
    if (unionSucceeded) {
      mergedContours = [{ hole: false, points: unionPts }, ...holesA, ...holesB];
    } else {
      // Polygons don't overlap - keep both separate
      mergedContours = [...contoursA, ...contoursB];
    }
  } else {
    mergedContours = [...contoursA, ...contoursB];
  }

  // The merged item uses itemA's noise params (heightmap source).
  // Both heightmaps will be stamped via hmSources.
  const remapCrop = (itm) => {
    const sz = itm.size ?? 800;
    const ixMin = (itm.x ?? 0) - sz / 2;
    const iyMin = (itm.y ?? 0) - sz / 2;
    return {
      seed:           itm.seed ?? 0,
      scale:          itm.scale ?? 4,
      octaves:        itm.octaves ?? 6,
      persistence:    itm.persistence ?? 0.5,
      lacunarity:     itm.lacunarity ?? 2.0,
      waterLevel:     itm.waterLevel ?? 0.45,
      falloffStrength: itm.falloffStrength ?? 1.8,
      hmCrop:         itm.hmCrop,
      // Position of this source within the merged item's [0,1] space
      region: {
        x: (ixMin - nxMin) / newSize,
        y: (iyMin - nyMin) / newSize,
        w: sz / newSize,
        h: sz / newSize,
      },
    };
  };

  // Build hmSources from both items (flatten any existing hmSources)
  const sourcesA = itemA.hmSources ? itemA.hmSources.map((s) => {
    // Remap existing source regions into the merged space
    const sz = itemA.size ?? 800;
    const ixMin = (itemA.x ?? 0) - sz / 2;
    const iyMin = (itemA.y ?? 0) - sz / 2;
    return {
      ...s,
      region: {
        x: (ixMin + s.region.x * sz - nxMin) / newSize,
        y: (iyMin + s.region.y * sz - nyMin) / newSize,
        w: s.region.w * sz / newSize,
        h: s.region.h * sz / newSize,
      },
    };
  }) : [remapCrop(itemA)];

  const sourcesB = itemB.hmSources ? itemB.hmSources.map((s) => {
    const sz = itemB.size ?? 800;
    const ixMin = (itemB.x ?? 0) - sz / 2;
    const iyMin = (itemB.y ?? 0) - sz / 2;
    return {
      ...s,
      region: {
        x: (ixMin + s.region.x * sz - nxMin) / newSize,
        y: (iyMin + s.region.y * sz - nyMin) / newSize,
        w: s.region.w * sz / newSize,
        h: s.region.h * sz / newSize,
      },
    };
  }) : [remapCrop(itemB)];

  return {
    ...itemA,
    id:        `landmass-${ID()}`,
    x:         newX,
    y:         newY,
    size:      newSize,
    contours:  mergedContours,
    hmSources: [...sourcesA, ...sourcesB],
    hmCrop:    undefined,   // merged items use hmSources instead
  };
}

/** Key for data that only requires shader uniform updates (instant) */
export function shaderColorKey(layer) {
  const mode = layer.mode ?? 'landmass';
  const terrain = resolveTerrainParams(layer);
  const parts = [mode, terrain.render.waterLevel, terrain.modelVersion, terrain.scalePreset];
  if (mode === 'noise') {
    parts.push(
      layer.waterColor     ?? '#3a6ea5',
      layer.deepWaterColor ?? '#1a3a5c',
      JSON.stringify(layer.landColorStops ?? []),
      terrain.preset,
      terrain.reliefStrength,
      terrain.reliefAmbient,
    );
  } else {
    parts.push(
      layer.landColor      ?? '#ffffff',
      layer.showWater      ?? false,
      layer.waterColor     ?? '#3a6ea5',
      layer.deepWaterColor ?? '#1a3a5c',
      terrain.reliefStrength,
      terrain.reliefAmbient,
    );
  }
  return parts.join(':');
}

// -- Default land color stops for legacy procedural-noise fallback -------------

const DEFAULT_LAND_COLOR_STOPS = [
  { height: 0.00, color: '#cbb27a', label: 'Shore' },
  { height: 0.08, color: '#b5c472', label: 'Coast' },
  { height: 0.20, color: '#8bc055', label: 'Lowland' },
  { height: 0.36, color: '#5a8f3c', label: 'Forest' },
  { height: 0.50, color: '#4a7232', label: 'Midland' },
  { height: 0.62, color: '#7a6845', label: 'Upland' },
  { height: 0.75, color: '#8d7b62', label: 'Highland' },
  { height: 0.88, color: '#aaa090', label: 'Alpine' },
  { height: 1.00, color: '#e8e4e0', label: 'Peak' },
];

export const TERRAIN_MODEL_VERSION = 2;

const LEGACY_PRESET_TO_SCALE = {
  balanced: 'continent',
  earthlike: 'world',
  fantasy: 'lake_land',
};

const TERRAIN_SCALE_PRESETS = [
  { key: 'world', label: 'World' },
  { key: 'continent', label: 'Continent' },
  { key: 'lake_land', label: 'Lake Land' },
];

export const TERRAIN_SCALE_PRESET_DEFAULTS = {
  world: {
    shape: {
      macroScale: 0.12,
      macroWarp: 0.035,
      macroStrength: 0.48,
      continentCurve: 1.26,
      shelf: 0.34,
      ridgeScale: 0.95,
      ridgeStrength: 0.24,
      ridgeMask: 1.8,
      valleyStrength: 0.11,
      baseStrength: 0.72,
      normalize: 0.62,
      hypsometric: 1.08,
    },
    climate: {
      moistureSeed: 173,
      temperatureSeed: 541,
      drainageSeed: 911,
    },
    erosion: {
      thermalIterations: 2,
      talus: 0.014,
      erosionRate: 0.28,
      smoothIterations: 1,
      smoothStrength: 0.2,
      preserveDetails: 0.015,
    },
    render: {
      waterLevel: 0.48,
      reliefStrength: 0.34,
      reliefAmbient: 0.76,
    },
    noise: {
      scale: 0.0016,
      octaves: 7,
      persistence: 0.52,
      lacunarity: 2.0,
      peakBoost: 0.2,
    },
  },
  continent: {
    shape: {
      macroScale: 0.22,
      macroWarp: 0.055,
      macroStrength: 0.44,
      continentCurve: 1.14,
      shelf: 0.28,
      ridgeScale: 1.55,
      ridgeStrength: 0.3,
      ridgeMask: 1.45,
      valleyStrength: 0.14,
      baseStrength: 0.7,
      normalize: 0.56,
      hypsometric: 1.05,
    },
    climate: {
      moistureSeed: 223,
      temperatureSeed: 601,
      drainageSeed: 977,
    },
    erosion: {
      thermalIterations: 2,
      talus: 0.016,
      erosionRate: 0.33,
      smoothIterations: 1,
      smoothStrength: 0.18,
      preserveDetails: 0.012,
    },
    render: {
      waterLevel: 0.5,
      reliefStrength: 0.4,
      reliefAmbient: 0.73,
    },
    noise: {
      scale: 0.003,
      octaves: 8,
      persistence: 0.52,
      lacunarity: 2.1,
      peakBoost: 0.35,
    },
  },
  lake_land: {
    shape: {
      macroScale: 0.36,
      macroWarp: 0.085,
      macroStrength: 0.35,
      continentCurve: 0.94,
      shelf: 0.18,
      ridgeScale: 2.25,
      ridgeStrength: 0.38,
      ridgeMask: 1.2,
      valleyStrength: 0.2,
      baseStrength: 0.66,
      normalize: 0.48,
      hypsometric: 1.0,
    },
    climate: {
      moistureSeed: 317,
      temperatureSeed: 733,
      drainageSeed: 1201,
    },
    erosion: {
      thermalIterations: 3,
      talus: 0.02,
      erosionRate: 0.42,
      smoothIterations: 2,
      smoothStrength: 0.24,
      preserveDetails: 0.01,
    },
    render: {
      waterLevel: 0.43,
      reliefStrength: 0.46,
      reliefAmbient: 0.7,
    },
    noise: {
      scale: 0.0052,
      octaves: 8,
      persistence: 0.56,
      lacunarity: 2.18,
      peakBoost: 0.5,
    },
  },
};

function getScalePresetKey(layer) {
  const explicit = layer?.terrainScalePreset;
  if (explicit && TERRAIN_SCALE_PRESET_DEFAULTS[explicit]) return explicit;

  const maybeLegacy = layer?.terrainPreset;
  if (maybeLegacy && LEGACY_PRESET_TO_SCALE[maybeLegacy]) return LEGACY_PRESET_TO_SCALE[maybeLegacy];
  if (maybeLegacy && TERRAIN_SCALE_PRESET_DEFAULTS[maybeLegacy]) return maybeLegacy;

  return 'continent';
}

function getDomain(layer, domainName) {
  const cfg = layer?.terrainConfig;
  const domain = cfg?.[domainName];
  if (!domain || typeof domain !== 'object') return {};
  return domain;
}

function buildTerrainPresetPatch(scalePreset = 'continent') {
  const key = TERRAIN_SCALE_PRESET_DEFAULTS[scalePreset] ? scalePreset : 'continent';
  const defaults = TERRAIN_SCALE_PRESET_DEFAULTS[key];
  return {
    terrainModelVersion: TERRAIN_MODEL_VERSION,
    terrainScalePreset: key,
    terrainPreset: key,
    terrainConfig: {
      shape: { ...defaults.shape },
      climate: { ...defaults.climate },
      erosion: { ...defaults.erosion },
      render: { ...defaults.render },
      noise: { ...defaults.noise },
    },
    terrainMacroScale: defaults.shape.macroScale,
    terrainMacroWarp: defaults.shape.macroWarp,
    terrainMacroStrength: defaults.shape.macroStrength,
    terrainContinentCurve: defaults.shape.continentCurve,
    terrainShelf: defaults.shape.shelf,
    terrainRidgeScale: defaults.shape.ridgeScale,
    terrainRidgeStrength: defaults.shape.ridgeStrength,
    terrainRidgeMask: defaults.shape.ridgeMask,
    terrainValleyStrength: defaults.shape.valleyStrength,
    terrainBaseStrength: defaults.shape.baseStrength,
    terrainNormalize: defaults.shape.normalize,
    terrainHypsometric: defaults.shape.hypsometric,
    terrainReliefStrength: defaults.render.reliefStrength,
    terrainReliefAmbient: defaults.render.reliefAmbient,
    noiseScale: defaults.noise.scale,
    noiseOctaves: defaults.noise.octaves,
    noisePersistence: defaults.noise.persistence,
    noiseLacunarity: defaults.noise.lacunarity,
    peakBoost: defaults.noise.peakBoost,
    waterLevel: defaults.render.waterLevel,
  };
}

export function resolveTerrainParams(layer) {
  const scalePreset = getScalePresetKey(layer);
  const defaults = TERRAIN_SCALE_PRESET_DEFAULTS[scalePreset] || TERRAIN_SCALE_PRESET_DEFAULTS.continent;
  const shapeDomain = getDomain(layer, 'shape');
  const climateDomain = getDomain(layer, 'climate');
  const erosionDomain = getDomain(layer, 'erosion');
  const renderDomain = getDomain(layer, 'render');
  const noiseDomain = getDomain(layer, 'noise');

  const shape = {
    macroScale: layer?.terrainMacroScale ?? shapeDomain.macroScale ?? defaults.shape.macroScale,
    macroWarp: layer?.terrainMacroWarp ?? shapeDomain.macroWarp ?? defaults.shape.macroWarp,
    macroStrength: layer?.terrainMacroStrength ?? shapeDomain.macroStrength ?? defaults.shape.macroStrength,
    continentCurve: layer?.terrainContinentCurve ?? shapeDomain.continentCurve ?? defaults.shape.continentCurve,
    shelf: layer?.terrainShelf ?? shapeDomain.shelf ?? defaults.shape.shelf,
    ridgeScale: layer?.terrainRidgeScale ?? shapeDomain.ridgeScale ?? defaults.shape.ridgeScale,
    ridgeStrength: layer?.terrainRidgeStrength ?? shapeDomain.ridgeStrength ?? defaults.shape.ridgeStrength,
    ridgeMask: layer?.terrainRidgeMask ?? shapeDomain.ridgeMask ?? defaults.shape.ridgeMask,
    valleyStrength: layer?.terrainValleyStrength ?? shapeDomain.valleyStrength ?? defaults.shape.valleyStrength,
    baseStrength: layer?.terrainBaseStrength ?? shapeDomain.baseStrength ?? defaults.shape.baseStrength,
    normalize: layer?.terrainNormalize ?? shapeDomain.normalize ?? defaults.shape.normalize,
    hypsometric: layer?.terrainHypsometric ?? shapeDomain.hypsometric ?? defaults.shape.hypsometric,
  };

  const climate = {
    moistureSeed: climateDomain.moistureSeed ?? defaults.climate.moistureSeed,
    temperatureSeed: climateDomain.temperatureSeed ?? defaults.climate.temperatureSeed,
    drainageSeed: climateDomain.drainageSeed ?? defaults.climate.drainageSeed,
  };

  const erosion = {
    thermalIterations: erosionDomain.thermalIterations ?? defaults.erosion.thermalIterations,
    talus: erosionDomain.talus ?? defaults.erosion.talus,
    erosionRate: erosionDomain.erosionRate ?? defaults.erosion.erosionRate,
    smoothIterations: erosionDomain.smoothIterations ?? defaults.erosion.smoothIterations,
    smoothStrength: erosionDomain.smoothStrength ?? defaults.erosion.smoothStrength,
    preserveDetails: erosionDomain.preserveDetails ?? defaults.erosion.preserveDetails,
  };

  const render = {
    waterLevel: layer?.waterLevel ?? renderDomain.waterLevel ?? defaults.render.waterLevel,
    reliefStrength: layer?.terrainReliefStrength ?? renderDomain.reliefStrength ?? defaults.render.reliefStrength,
    reliefAmbient: layer?.terrainReliefAmbient ?? renderDomain.reliefAmbient ?? defaults.render.reliefAmbient,
  };

  const noise = {
    scale: layer?.noiseScale ?? noiseDomain.scale ?? defaults.noise.scale,
    octaves: layer?.noiseOctaves ?? noiseDomain.octaves ?? defaults.noise.octaves,
    persistence: layer?.noisePersistence ?? noiseDomain.persistence ?? defaults.noise.persistence,
    lacunarity: layer?.noiseLacunarity ?? noiseDomain.lacunarity ?? defaults.noise.lacunarity,
    peakBoost: layer?.peakBoost ?? noiseDomain.peakBoost ?? defaults.noise.peakBoost,
  };

  return {
    modelVersion: layer?.terrainModelVersion ?? TERRAIN_MODEL_VERSION,
    scalePreset,
    preset: scalePreset,
    ...shape,
    ...render,
    shape,
    render,
    climate,
    erosion,
    noise,
  };
}

// -- Shader filter helpers -----------------------------------------------------

function buildStopUniforms(layer) {
  const mode = layer.mode ?? 'landmass';
  const stops = (mode === 'noise') ? (layer.landColorStops ?? DEFAULT_LAND_COLOR_STOPS) : [];
  const count = Math.min(stops.length, 16);
  const heights = new Float32Array(16);
  const colors  = new Float32Array(48);  // 16 * 3 (flat rgb)
  for (let i = 0; i < count; i++) {
    heights[i] = stops[i].height ?? 0;
    const rgb = hexStrToRgb(stops[i].color ?? '#ffffff');
    colors[i * 3]     = rgb.r / 255;
    colors[i * 3 + 1] = rgb.g / 255;
    colors[i * 3 + 2] = rgb.b / 255;
  }
  return { count, heights, colors };
}

export function createProceduralFilter(layer) {
  const mode       = layer.mode ?? 'landmass';
  const isNoise    = mode === 'noise';
  const terrain = resolveTerrainParams(layer);
  const waterLevel = terrain.render.waterLevel;
  const waterRgb    = hexStrToRgb(layer.waterColor ?? '#3a6ea5');
  const deepWaterRgb = hexStrToRgb(layer.deepWaterColor ?? '#1a3a5c');
  const landRgb    = hexStrToRgb(layer.landColor ?? '#ffffff');
  const showWater  = isNoise ? true : (layer.showWater ?? false);
  const { count: stopCount, heights: stopHeights, colors: stopColors } = buildStopUniforms(layer);

  return new PIXI.Filter({
    glProgram: new PIXI.GlProgram({
      vertex: PROC_FILTER_VERT,
      fragment: PROC_FILTER_FRAG,
    }),
    resources: {
      proceduralUniforms: new PIXI.UniformGroup({
        uWaterLevel:     { value: waterLevel, type: 'f32' },
        uShowWater:      { value: showWater ? 1.0 : 0.0, type: 'f32' },
        uHasPaint:       { value: 0.0, type: 'f32' },
        uMode:           { value: isNoise ? 1.0 : 0.0, type: 'f32' },
        uWaterColor:     { value: rgbToVec3(waterRgb), type: 'vec3<f32>' },
        uDeepWaterColor: { value: rgbToVec3(deepWaterRgb), type: 'vec3<f32>' },
        uLandColor:      { value: rgbToVec3(landRgb), type: 'vec3<f32>' },
        uHighLandColor:  { value: rgbToVec3({ r: Math.min(255, landRgb.r + 60), g: Math.min(255, landRgb.g + 60), b: Math.min(255, landRgb.b + 40) }), type: 'vec3<f32>' },
        uLightDir:        { value: new Float32Array([-0.6, -0.8]), type: 'vec2<f32>' },
        uSpriteScreenRect: { value: new Float32Array([0, 0, 2048, 2048]), type: 'vec4<f32>' },
        uLandStopCount:   { value: stopCount, type: 'f32' },
        uLandStopHeights: { value: stopHeights, type: 'f32', size: 16 },
        uLandStopColors:  { value: stopColors, type: 'vec3<f32>', size: 16 },
        uReliefStrength:  { value: terrain.reliefStrength, type: 'f32' },
        uReliefAmbient:   { value: terrain.reliefAmbient, type: 'f32' },
      }),
      uPaintTex: PIXI.Texture.WHITE.source,
    },
    padding: 0,
  });
}

export function updateFilterUniforms(filter, layer) {
  const mode       = layer.mode ?? 'landmass';
  const isNoise    = mode === 'noise';
  const terrain = resolveTerrainParams(layer);
  const waterLevel = terrain.render.waterLevel;
  const waterRgb    = hexStrToRgb(layer.waterColor ?? '#3a6ea5');
  const deepWaterRgb = hexStrToRgb(layer.deepWaterColor ?? '#1a3a5c');
  const landRgb    = hexStrToRgb(layer.landColor ?? '#ffffff');
  const showWater  = isNoise ? true : (layer.showWater ?? false);
  const { count: stopCount, heights: stopHeights, colors: stopColors } = buildStopUniforms(layer);

  const u = filter.resources.proceduralUniforms.uniforms;
  u.uWaterLevel     = waterLevel;
  u.uShowWater      = showWater ? 1.0 : 0.0;
  u.uMode           = isNoise ? 1.0 : 0.0;
  u.uWaterColor     = rgbToVec3(waterRgb);
  u.uDeepWaterColor = rgbToVec3(deepWaterRgb);
  u.uLandColor      = rgbToVec3(landRgb);
  u.uHighLandColor  = rgbToVec3({ r: Math.min(255, landRgb.r + 60), g: Math.min(255, landRgb.g + 60), b: Math.min(255, landRgb.b + 40) });
  u.uLandStopCount  = stopCount;
  u.uLandStopHeights = stopHeights;
  u.uLandStopColors  = stopColors;
  u.uReliefStrength  = terrain.reliefStrength;
  u.uReliefAmbient   = terrain.reliefAmbient;
  // uLightDir stays constant (NW illumination)
}

function runBaseShapeStage(output, {
  rw, rh, size, noiseScale, terrain,
  continentalPerm, continentalWarpPerm,
}) {
  const continentalMask = new Float32Array(output.length);

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const idx = py * rw + px;
      const wx = (px / rw) * size.w * noiseScale;
      const wy = (py / rh) * size.h * noiseScale;

      const rawCont = warpedFbm(
        continentalPerm,
        wx * terrain.macroScale,
        wy * terrain.macroScale,
        4,
        0.55,
        2.0,
        terrain.macroWarp,
        continentalWarpPerm,
      );

      const contBase = rawCont * rawCont * (3.0 - 2.0 * rawCont);
      const cont = Math.pow(clamp01(contBase), terrain.continentCurve);
      continentalMask[idx] = cont;
      output[idx] = cont * terrain.macroStrength;
    }
  }

  return { continentalMask };
}

function runReliefStage(output, {
  rw, rh, size, noiseScale, terrain,
  continentalMask, orographicPerm, detailPerm,
  octaves, persistence, lacunarity,
}) {
  const ridgeOctaves = Math.max(3, Math.min(octaves - 1, 7));

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const idx = py * rw + px;
      const wx = (px / rw) * size.w * noiseScale;
      const wy = (py / rh) * size.h * noiseScale;

      const cont = continentalMask[idx];
      const mountRaw = ridgedFbm(
        orographicPerm,
        wx * terrain.ridgeScale,
        wy * terrain.ridgeScale,
        ridgeOctaves,
        persistence,
        lacunarity,
      );

      const oroAbove = Math.max(0, cont - terrain.shelf);
      const oroMask = Math.pow(
        oroAbove / Math.max(0.001, 1.0 - terrain.shelf),
        terrain.ridgeMask,
      );

      const detailRaw = fbm(detailPerm, wx, wy, octaves, persistence, lacunarity);
      const detailAmp = terrain.valleyStrength * (0.3 + 0.7 * cont);

      output[idx] += mountRaw * oroMask * terrain.ridgeStrength;
      output[idx] += (detailRaw - 0.5) * detailAmp;
    }
  }
}

function runDrainageSeedStage(output, {
  rw, rh, size, noiseScale, terrain,
  continentalMask, drainagePerm,
}) {
  const drainageField = new Float32Array(output.length);

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const idx = py * rw + px;
      const wx = (px / rw) * size.w * noiseScale;
      const wy = (py / rh) * size.h * noiseScale;
      const drainageNoise = fbm(drainagePerm, wx * 1.6, wy * 1.6, 5, 0.52, 2.0);
      const tendency = Math.pow(clamp01(1.0 - drainageNoise), 1.6) * continentalMask[idx];
      drainageField[idx] = tendency;
      output[idx] -= tendency * terrain.baseStrength * 0.08;
    }
  }

  return { drainageField };
}

function runErosionPassStage(output, { rw, rh, terrain, drainageField }) {
  const settings = terrain.erosion;
  const iterations = Math.max(0, Math.round(settings.thermalIterations));
  if (!iterations) return;

  const scratch = new Float32Array(output.length);
  const talus = Math.max(0, settings.talus);
  const erosionRate = clamp01(settings.erosionRate);
  const preserve = Math.max(0.0001, settings.preserveDetails);

  for (let iter = 0; iter < iterations; iter++) {
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        const idx = y * rw + x;
        const h = output[idx];

        const left = output[y * rw + Math.max(0, x - 1)];
        const right = output[y * rw + Math.min(rw - 1, x + 1)];
        const up = output[Math.max(0, y - 1) * rw + x];
        const down = output[Math.min(rh - 1, y + 1) * rw + x];
        const avg = (left + right + up + down) * 0.25;
        const slope = Math.abs(h - avg);

        const transport = Math.max(0, slope - talus) * erosionRate;
        const channelBoost = 1.0 + (drainageField[idx] * 0.9);
        const target = mixValues(h, avg, Math.min(1, transport * channelBoost));

        scratch[idx] = mixValues(h, target, 1.0 - preserve);
      }
    }

    output.set(scratch);
  }
}

function runPostProcessStage(output, { terrain }) {
  const normalizeBlend = clamp01((terrain.noise.peakBoost * 0.3) + terrain.normalize);
  let hMin = Infinity;
  let hMax = -Infinity;

  for (let i = 0; i < output.length; i++) {
    if (output[i] < hMin) hMin = output[i];
    if (output[i] > hMax) hMax = output[i];
  }

  const range = hMax - hMin;
  if (range > 0.001) {
    for (let i = 0; i < output.length; i++) {
      const normalized = (output[i] - hMin) / range;
      const blended = mixValues(output[i], normalized, normalizeBlend);
      output[i] = Math.pow(clamp01(blended), terrain.hypsometric);
    }
    return;
  }

  for (let i = 0; i < output.length; i++) {
    output[i] = Math.pow(clamp01(output[i]), terrain.hypsometric);
  }
}

// -- Heightmap texture builder (grayscale - GPU does all colorization) ---------

/**
 * Build a combined grayscale heightmap texture:
 *   Noise mode:    Full-canvas FBM noise, no landmass stamping.
 *   Landmass mode: Stamp each landmass heightmap (max-blend, water-level remapped).
 *                  No background noise - ocean areas stay at 0 (transparent).
 *
 * Height is written to R channel [0-255].  The GLSL shader reads R and colorizes.
 * GPU bilinear filtering smoothly upscales the texture, so resolution can be low.
 */
export function buildHeightmapTexture(layer, app) {
  const size        = layer.size    ?? { w: 2048, h: 2048 };
  const mode        = layer.mode    ?? 'landmass';
  const terrain     = resolveTerrainParams(layer);
  const waterLevel  = terrain.render.waterLevel;

  const aspect = size.h / size.w;
  const rw = Math.min(PROC_RENDER_MAX, Math.max(256, Math.round(size.w * PROC_PX_PER_UNIT)));
  const rh = Math.min(PROC_RENDER_MAX, Math.max(256, Math.round(rw * aspect)));

  // -- Combined heightmap (float) -----------------------------------------
  const hm = new Float32Array(rw * rh);

  if (mode === 'noise') {
    // ── Phase 1 staged terrain pipeline ──
    // baseShape -> relief -> drainageSeed -> erosionPass -> postProcess
    const seed        = layer.noiseSeed        ?? 0;
    const noiseScale  = terrain.noise.scale;
    const octaves     = Math.round(terrain.noise.octaves);
    const persistence = terrain.noise.persistence;
    const lacunarity  = terrain.noise.lacunarity;

    const continentalPerm = buildPerm(seed);
    const continentalWarpPerm = buildPerm((seed | 0) + 2311);
    const orographicPerm = buildPerm((seed | 0) + 4201);
    const detailPerm = buildPerm((seed | 0) + 7919);
    const drainagePerm = buildPerm((seed | 0) + (terrain.climate.drainageSeed | 0));

    const { continentalMask } = runBaseShapeStage(hm, {
      rw,
      rh,
      size,
      noiseScale,
      terrain,
      continentalPerm,
      continentalWarpPerm,
    });

    runReliefStage(hm, {
      rw,
      rh,
      size,
      noiseScale,
      terrain,
      continentalMask,
      orographicPerm,
      detailPerm,
      octaves,
      persistence,
      lacunarity,
    });

    const { drainageField } = runDrainageSeedStage(hm, {
      rw,
      rh,
      size,
      noiseScale,
      terrain,
      continentalMask,
      drainagePerm,
    });

    runErosionPassStage(hm, { rw, rh, terrain, drainageField });
    runPostProcessStage(hm, { terrain });
  } else {
    // -- Landmass mode: no background noise, start at 0 --
    // hm is already zeroed (Float32Array default)
  }

  // Stamp each landmass heightmap (max-blend with water-level remap) - landmass mode only
  if (mode !== 'noise') {
  for (const item of (layer.collection || [])) {
    const itemSize = item.size ?? 800;

    // Collect all heightmap sources to stamp for this item.
    // Merged items have hmSources (multiple noise params); normal items have one.
    const sources = item.hmSources || [{
      seed:           item.seed ?? 0,
      scale:          item.scale ?? 4,
      octaves:        item.octaves ?? 6,
      persistence:    item.persistence ?? 0.5,
      lacunarity:     item.lacunarity ?? 2.0,
      waterLevel:     item.waterLevel ?? 0,
      falloffStrength: item.falloffStrength ?? 1.8,
      hmCrop:         item.hmCrop,
      region:         null,  // full item = null
    }];
    const itemOx   = (item.x ?? 0) - itemSize / 2;
    const itemOy   = (item.y ?? 0) - itemSize / 2;

    for (const src of sources) {
      const srcHm = getLandmassHeightmap(src);
      if (!srcHm) continue;
      const srcWater = src.waterLevel ?? 0.45;
      const crop     = src.hmCrop;       // sub-region of heightmap to sample
      const region   = src.region;        // position within item's [0,1] space (null = full)

      // World-space bounding box for this source
      let sxMin, syMin, sw, sh;
      if (region) {
        sxMin = itemOx + region.x * itemSize;
        syMin = itemOy + region.y * itemSize;
        sw    = region.w * itemSize;
        sh    = region.h * itemSize;
      } else {
        sxMin = itemOx;
        syMin = itemOy;
        sw    = itemSize;
        sh    = itemSize;
      }

      // Rotation support: compute inverse-rotation sin/cos and expanded bounds
      const rot = item.rotation ?? 0;
      const cosInv = Math.cos(-rot), sinInv = Math.sin(-rot);
      const halfExt = rot ? 0.5 * (Math.abs(Math.cos(rot)) + Math.abs(Math.sin(rot))) : 0.5;
      const localMin = 0.5 - halfExt;
      const localMax = 0.5 + halfExt;

      for (let py = 0; py < rh; py++) {
        const worldY = (py / rh) * size.h;
        const localY = (worldY - syMin) / sh;
        if (localY < localMin || localY > localMax) continue;
        for (let px = 0; px < rw; px++) {
          const worldX = (px / rw) * size.w;
          const localX = (worldX - sxMin) / sw;
          if (localX < localMin || localX > localMax) continue;

          // Apply inverse rotation around (0.5, 0.5) to map back to original heightmap space
          let hmNx, hmNy;
          if (rot) {
            const dx = localX - 0.5;
            const dy = localY - 0.5;
            hmNx = cosInv * dx - sinInv * dy + 0.5;
            hmNy = sinInv * dx + cosInv * dy + 0.5;
          } else {
            hmNx = localX;
            hmNy = localY;
          }

          // Skip if inverse-rotated coords fall outside the original [0,1] heightmap
          if (hmNx < 0 || hmNx > 1 || hmNy < 0 || hmNy > 1) continue;

          // Map through hmCrop if present
          if (crop) {
            hmNx = crop.x + hmNx * crop.w;
            hmNy = crop.y + hmNy * crop.h;
          }

          const hmX = hmNx * (srcHm.cols - 1);
          const hmY = hmNy * (srcHm.rows - 1);
          const x0 = Math.floor(hmX), x1 = Math.min(x0 + 1, srcHm.cols - 1);
          const y0 = Math.floor(hmY), y1 = Math.min(y0 + 1, srcHm.rows - 1);
          const fx = hmX - x0, fy = hmY - y0;
          const h = srcHm.heightmap[y0*srcHm.cols+x0]*(1-fx)*(1-fy)
                  + srcHm.heightmap[y0*srcHm.cols+x1]*fx*(1-fy)
                  + srcHm.heightmap[y1*srcHm.cols+x0]*(1-fx)*fy
                  + srcHm.heightmap[y1*srcHm.cols+x1]*fx*fy;

          // Skip water-level pixels from the landmass so they don't
          // lighten the surrounding ocean background noise.
          if (srcWater > 0 && srcWater < 1 && h < srcWater) continue;

          let remapped;
          if (srcWater <= 0 || srcWater >= 1) { remapped = h; }
          else { remapped = waterLevel + (h - srcWater) * ((1 - waterLevel) / (1 - srcWater)); }

          const idx = py * rw + px;
          hm[idx] = Math.max(hm[idx], remapped);
        }
      }
    }
  }
  } // end if (mode !== 'noise')

  // -- Gaussian blur to smooth heightmap staircase artifacts -------------
  {
    const radius = 2;
    const sigma  = 1.2;
    const kSize  = radius * 2 + 1;
    const kernel = new Float32Array(kSize);
    let kSum = 0;
    for (let k = -radius; k <= radius; k++) {
      const v = Math.exp(-(k * k) / (2 * sigma * sigma));
      kernel[k + radius] = v;
      kSum += v;
    }
    for (let k = 0; k < kSize; k++) kernel[k] /= kSum;

    // Separable blur: horizontal then vertical
    const tmp = new Float32Array(rw * rh);
    // Horizontal pass
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        let acc = 0;
        for (let k = -radius; k <= radius; k++) {
          const sx = Math.min(rw - 1, Math.max(0, x + k));
          acc += hm[y * rw + sx] * kernel[k + radius];
        }
        tmp[y * rw + x] = acc;
      }
    }
    // Vertical pass
    for (let y = 0; y < rh; y++) {
      for (let x = 0; x < rw; x++) {
        let acc = 0;
        for (let k = -radius; k <= radius; k++) {
          const sy = Math.min(rh - 1, Math.max(0, y + k));
          acc += tmp[sy * rw + x] * kernel[k + radius];
        }
        hm[y * rw + x] = acc;
      }
    }
  }

  // Optional Phase 2 environment coupling pass (light realism erosion)
  // Uses worldConfig.environment controls so landmass mode can participate
  // in the same climate/realism workflow as world/noise.
  {
    const wc = layer.worldConfig ?? {};
    const envConfig = resolveEnvironmentConfig(wc);
    const envWater = wc.waterLevel ?? waterLevel;
    applyEnvironmentCoupling(hm, rw, rh, envWater, envConfig);
  }

  // -- Write to OffscreenCanvas -------------------------------------------
  const canvas = new OffscreenCanvas(rw, rh);
  const ctx    = canvas.getContext('2d');
  const img    = ctx.createImageData(rw, rh);
  const data   = img.data;

  for (let i = 0; i < rw * rh; i++) {
    const clamped = Math.min(1, Math.max(0, hm[i]));
    // Encode as 16-bit across R (high byte) and G (low byte) channels
    // for smoother coastline gradients in the shader.
    const v16 = clamped * 255;
    const hi  = Math.floor(v16);
    const lo  = Math.round((v16 - hi) * 255);
    const idx = i * 4;
    data[idx]     = hi;   // R - high byte
    data[idx + 1] = lo;   // G - low byte (fractional precision)
    data[idx + 2] = 0;  // B - unused
    data[idx + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);
  const bitmap = canvas.transferToImageBitmap();
  const source = new PIXI.ImageSource({ resource: bitmap, scaleMode: 'linear', autoGenerateMipmaps: true });
  const baseTexture = new PIXI.Texture({ source });
  const diffusedTexture = applyTerrainDiffusion(app, baseTexture, rw, rh, layer);

  if (diffusedTexture !== baseTexture) {
    try { baseTexture.destroy(true); } catch {}
  }

  return diffusedTexture;
}

// ═══════════════════════════════════════════════════════════════════════════
// WORLD MODE — equirectangular seamless sphere-surface terrain
// ═══════════════════════════════════════════════════════════════════════════

const WORLD_HEIGHTMAP_VERSION = 2;

const DEFAULT_ENVIRONMENT_CONFIG = {
  overlayMode: 'none',
  overlayOpacity: 0.45,
  overlayLandOnly: false,
  moistureBias: 0.0,
  temperatureBias: 0.0,
  runoffGain: 1.0,
  erosionCoupling: 0.12,
  biomeBlend: 0.0,
  biomeColors: {
    tundra:     '#b8c4c2',
    boreal:     '#6e8c6e',
    temperate:  '#529158',
    grassland:  '#adb261',
    desert:     '#d4bd7d',
    tropical:   '#428f4d',
  },
};

function resolveEnvironmentConfig(wc) {
  const env = wc?.environment ?? {};
  return {
    overlayMode: (typeof env.overlayMode === 'string' ? env.overlayMode : DEFAULT_ENVIRONMENT_CONFIG.overlayMode),
    overlayOpacity: Number.isFinite(env.overlayOpacity) ? env.overlayOpacity : DEFAULT_ENVIRONMENT_CONFIG.overlayOpacity,
    overlayLandOnly: typeof env.overlayLandOnly === 'boolean' ? env.overlayLandOnly : DEFAULT_ENVIRONMENT_CONFIG.overlayLandOnly,
    moistureBias: Number.isFinite(env.moistureBias) ? env.moistureBias : DEFAULT_ENVIRONMENT_CONFIG.moistureBias,
    temperatureBias: Number.isFinite(env.temperatureBias) ? env.temperatureBias : DEFAULT_ENVIRONMENT_CONFIG.temperatureBias,
    runoffGain: Number.isFinite(env.runoffGain) ? env.runoffGain : DEFAULT_ENVIRONMENT_CONFIG.runoffGain,
    erosionCoupling: Number.isFinite(env.erosionCoupling) ? env.erosionCoupling : DEFAULT_ENVIRONMENT_CONFIG.erosionCoupling,
    biomeBlend: Number.isFinite(env.biomeBlend) ? env.biomeBlend : DEFAULT_ENVIRONMENT_CONFIG.biomeBlend,
    biomeColors: {
      tundra:    typeof env.biomeColors?.tundra    === 'string' ? env.biomeColors.tundra    : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.tundra,
      boreal:    typeof env.biomeColors?.boreal    === 'string' ? env.biomeColors.boreal    : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.boreal,
      temperate: typeof env.biomeColors?.temperate === 'string' ? env.biomeColors.temperate : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.temperate,
      grassland: typeof env.biomeColors?.grassland === 'string' ? env.biomeColors.grassland : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.grassland,
      desert:    typeof env.biomeColors?.desert    === 'string' ? env.biomeColors.desert    : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.desert,
      tropical:  typeof env.biomeColors?.tropical  === 'string' ? env.biomeColors.tropical  : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.tropical,
    },
  };
}

function worldOverlayModeId(mode) {
  if (mode === 'moisture') return 1;
  if (mode === 'temperature') return 2;
  if (mode === 'runoff') return 3;
  if (mode === 'biome') return 4;
  return 0;
}

function applyEnvironmentCoupling(heightField, rw, rh, waterLevel, envConfig) {
  const coupling = clamp01(envConfig.erosionCoupling ?? DEFAULT_ENVIRONMENT_CONFIG.erosionCoupling);
  if (coupling <= 0) return;

  const runoffGain = Math.max(0, envConfig.runoffGain ?? DEFAULT_ENVIRONMENT_CONFIG.runoffGain);
  const moistureBias = envConfig.moistureBias ?? DEFAULT_ENVIRONMENT_CONFIG.moistureBias;
  const temperatureBias = envConfig.temperatureBias ?? DEFAULT_ENVIRONMENT_CONFIG.temperatureBias;
  const out = new Float32Array(heightField.length);

  for (let y = 0; y < rh; y++) {
    const lat = Math.abs((y / Math.max(1, rh - 1)) * 2 - 1);
    for (let x = 0; x < rw; x++) {
      const idx = y * rw + x;
      const h = clamp01(heightField[idx]);
      const elevNorm = clamp01((h - waterLevel) / Math.max(1e-4, (1 - waterLevel)));

      const lx = Math.max(0, x - 1);
      const rx = Math.min(rw - 1, x + 1);
      const uy = Math.max(0, y - 1);
      const dy = Math.min(rh - 1, y + 1);
      const slopeX = Math.abs(heightField[y * rw + rx] - heightField[y * rw + lx]);
      const slopeY = Math.abs(heightField[dy * rw + x] - heightField[uy * rw + x]);
      const slope = Math.sqrt(slopeX * slopeX + slopeY * slopeY);

      const moisture = clamp01(0.56 + moistureBias + (1.0 - lat) * 0.18 - elevNorm * 0.34);
      const temperature = clamp01(0.9 + temperatureBias - lat * 0.75 - elevNorm * 0.35);
      const runoff = clamp01((Math.max(0, moisture - 0.22) * (0.4 + slope * 7.5) * runoffGain) * (0.85 + (1.0 - temperature) * 0.15));

      const erosion = runoff * slope * coupling * 0.08;
      out[idx] = clamp01(h - erosion);
    }
  }

  heightField.set(out);
}

export function worldHeightInfluenceKey(layer) {
  const wc = layer.worldConfig ?? {};
  const env = resolveEnvironmentConfig(wc);
  return [
    'wl', wc.waterLevel ?? 0.5,
    'mb', env.moistureBias,
    'tb', env.temperatureBias,
    'rg', env.runoffGain,
    'ec', env.erosionCoupling,
  ].join('|');
}

/**
 * Cache key covering all world-mode fields that require a full heightmap
 * rebuild (seed, noise params, canvas width).
 */
export function worldConfigKey(layer) {
  const s  = layer.size ?? { w: 2048, h: 2048 };
  const wc = layer.worldConfig ?? {};
  const envHeightKey = worldHeightInfluenceKey(layer);
  return [
    's',   s.w,
    'v', WORLD_HEIGHTMAP_VERSION,
    'seed', wc.seed          ?? 42,
    'sc',   wc.noiseScale    ?? 1.8,
    'oct',  wc.octaves       ?? 6,
    'per',  wc.persistence   ?? 0.5,
    'lac',  wc.lacunarity    ?? 2.0,
    envHeightKey,
  ].join('|');
}

/**
 * Cache key covering only shader-uniform parameters (no texture rebuild).
 */
export function worldColorKey(layer) {
  const wc = layer.worldConfig ?? {};
  const env = resolveEnvironmentConfig(wc);
  const appearanceMode = normalizeWorldAppearanceMode(wc.appearanceMode);
  return [
    'am', appearanceMode,
    'wl', wc.waterLevel  ?? 0.5,
    'wc', wc.waterColor  ?? '#2a5298',
    'cc', wc.coastalColor ?? '#5b9bd5',
    'dwc', wc.deepWaterColor ?? '',
    'lc', wc.landColor   ?? '#7a9e5f',
    'thlc', wc.topographicHighLandColor ?? '#b49f74',
    'cr', wc.coastalRange ?? 48,
    'cs', wc.coastalStrength ?? 0.8,
    'cf', wc.coastalFalloff ?? 3.0,
    'eom', env.overlayMode,
    'eoo', env.overlayOpacity,
    'eolo', env.overlayLandOnly ? 1 : 0,
    'emb', env.moistureBias,
    'etb', env.temperatureBias,
    'erg', env.runoffGain,
    'bbl', env.biomeBlend,
    'bt', env.biomeColors.tundra,
    'bb', env.biomeColors.boreal,
    'bte', env.biomeColors.temperate,
    'bg', env.biomeColors.grassland,
    'bd', env.biomeColors.desert,
    'btr', env.biomeColors.tropical,
  ].join('|');
}

export function createHeightmapTextureFromPixels(rw, rh, pixels) {
  const pixelBytes = pixels instanceof Uint8ClampedArray ? pixels : new Uint8ClampedArray(pixels);
  const canvas = new OffscreenCanvas(rw, rh);
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(rw, rh);
  img.data.set(pixelBytes);
  ctx.putImageData(img, 0, 0);
  const bitmap = canvas.transferToImageBitmap();
  const source = new PIXI.ImageSource({ resource: bitmap, scaleMode: 'linear', autoGenerateMipmaps: false });
  return new PIXI.Texture({ source });
}

/**
 * Build a seamlessly-wrapping equirectangular heightmap by sampling 3-D FBM
 * noise on the surface of a unit sphere.  The resulting texture uses the
 * same 16-bit R+G encoding as the procedural noise pipeline, so the world
 * shader can reuse `decodeHeight()`.
 */
export function buildWorldHeightmapTexture(layer) {
  const { rw, rh, pixels } = computeWorldHeightmapPixels(layer);
  return createHeightmapTextureFromPixels(rw, rh, pixels);
}

/**
 * Build a 16-bit R+G heightmap texture for noise mode using plain 2D FBM
 * (no sphere projection).  Uses the same worldConfig params as world mode.
 */
export function buildPlanarWorldHeightmapTexture(layer) {
  const { rw, rh, pixels } = computePlanarWorldHeightmapPixels(layer);
  return createHeightmapTextureFromPixels(rw, rh, pixels);
}

/**
 * Create the PixiJS filter for world mode rendering.
 */
export function createWorldFilter(layer) {
  const wc        = layer.worldConfig ?? {};
  const env       = resolveEnvironmentConfig(wc);
  const appearanceMode = normalizeWorldAppearanceMode(wc.appearanceMode);
  const waterRgb     = hexStrToRgb(wc.waterColor   ?? '#2a5298');
  const coastalRgb   = hexStrToRgb(wc.coastalColor ?? '#5b9bd5');
  const deepWaterRgb = wc.deepWaterColor
    ? hexStrToRgb(wc.deepWaterColor)
    : { r: Math.round(waterRgb.r * 0.55), g: Math.round(waterRgb.g * 0.55), b: Math.round(waterRgb.b * 0.6) };
  const landRgb      = hexStrToRgb(wc.landColor  ?? '#7a9e5f');
  const topoHighLandRgb = hexStrToRgb(wc.topographicHighLandColor ?? '#b49f74');

  return new PIXI.Filter({
    glProgram: new PIXI.GlProgram({
      vertex:   PROC_FILTER_VERT,
      fragment: getWorldFilterFragment(appearanceMode),
    }),
    resources: {
      worldUniforms: new PIXI.UniformGroup({
        uWaterLevel:      { value: wc.waterLevel ?? 0.5,    type: 'f32' },
        uWaterColor:      { value: rgbToVec3(waterRgb),     type: 'vec3<f32>' },
        uCoastalColor:    { value: rgbToVec3(coastalRgb),   type: 'vec3<f32>' },
        uDeepWaterColor:  { value: rgbToVec3(deepWaterRgb), type: 'vec3<f32>' },
        uLandColor:       { value: rgbToVec3(landRgb),      type: 'vec3<f32>' },
        uTopographicHighLandColor: { value: rgbToVec3(topoHighLandRgb), type: 'vec3<f32>' },
        uCoastalRange:    { value: wc.coastalRange ?? 48.0,  type: 'f32' },
        uCoastalStrength: { value: wc.coastalStrength ?? 0.8, type: 'f32' },
        uCoastalFalloff:  { value: wc.coastalFalloff ?? 3.0,  type: 'f32' },
        uEnvOverlayMode:  { value: worldOverlayModeId(env.overlayMode), type: 'f32' },
        uEnvOverlayOpacity: { value: clamp01(env.overlayOpacity), type: 'f32' },
        uEnvOverlayLandOnly: { value: env.overlayLandOnly ? 1.0 : 0.0, type: 'f32' },
        uMoistureBias:    { value: env.moistureBias, type: 'f32' },
        uTemperatureBias: { value: env.temperatureBias, type: 'f32' },
        uRunoffGain:      { value: env.runoffGain, type: 'f32' },
        uBiomeTundra:    { value: rgbToVec3(hexStrToRgb(env.biomeColors.tundra)),    type: 'vec3<f32>' },
        uBiomeBoreal:    { value: rgbToVec3(hexStrToRgb(env.biomeColors.boreal)),    type: 'vec3<f32>' },
        uBiomeTemperate: { value: rgbToVec3(hexStrToRgb(env.biomeColors.temperate)), type: 'vec3<f32>' },
        uBiomeGrassland: { value: rgbToVec3(hexStrToRgb(env.biomeColors.grassland)), type: 'vec3<f32>' },
        uBiomeDesert:    { value: rgbToVec3(hexStrToRgb(env.biomeColors.desert)),    type: 'vec3<f32>' },
        uBiomeTropical:  { value: rgbToVec3(hexStrToRgb(env.biomeColors.tropical)),  type: 'vec3<f32>' },
        uBiomeBlend:     { value: clamp01(env.biomeBlend), type: 'f32' },
      }),
    },
    padding: 0,
  });
}

/**
 * Render the world heightmap texture through the world filter into a
 * RenderTexture so the display sprite can show it without any live filter.
 * This eliminates all PIXI filter-frame rounding / border artefacts.
 *
 * Pass an existing `renderTex` to reuse it (same size); otherwise one is
 * created and returned.  Also returns the offscreenSprite used for rendering
 * so the caller can destroy it separately.
 */
export function renderWorldToTexture(renderer, hmTex, worldFilter, existingRT) {
  if (!renderer || renderer.destroyed || !hmTex || hmTex.destroyed || !worldFilter || worldFilter.destroyed) {
    return existingRT ?? null;
  }

  const w = Math.round(Number(hmTex.width ?? 0));
  const h = Math.round(Number(hmTex.height ?? 0));
  if (!Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1) {
    return existingRT ?? null;
  }

  // Reuse or create the render target; recreate if size changed
  let rt = existingRT?.destroyed ? null : existingRT;
  const reusedExistingRT = !!rt;
  if (!rt || rt.width !== w || rt.height !== h) {
    try { rt?.destroy(true); } catch {}
    rt = PIXI.RenderTexture.create({ width: w, height: h });
  }

  // A temporary sprite that is never added to any stage — just used for the
  // off-screen renderer.render() call.
  const tmpSprite = new PIXI.Sprite(hmTex);
  tmpSprite.filters = [worldFilter];
  tmpSprite.width   = w;
  tmpSprite.height  = h;

  try {
    renderer.render({ container: tmpSprite, target: rt, clear: true });
  } catch (error) {
    // During rapid layer mode/size transitions Pixi can briefly hit a stale
    // render state. Keep the previous texture and retry on the next dirty pass.
    if (!reusedExistingRT) {
      try { rt?.destroy(true); } catch {}
      rt = null;
    }
    console.warn('[cartography] world texture render skipped:', error?.message || error);
    return existingRT ?? null;
  } finally {
    // Filters survive renderer.render() ownership, so just disconnect them.
    tmpSprite.filters = null;
    tmpSprite.destroy(false); // don't destroy the texture we passed in
  }

  return rt;
}

/**
 * Update world filter uniforms without rebuilding the texture.
 */
export function updateWorldFilterUniforms(filter, layer) {
  const wc           = layer.worldConfig ?? {};
  const env          = resolveEnvironmentConfig(wc);
  const waterRgb     = hexStrToRgb(wc.waterColor   ?? '#2a5298');
  const coastalRgb   = hexStrToRgb(wc.coastalColor ?? '#5b9bd5');
  const deepWaterRgb = wc.deepWaterColor
    ? hexStrToRgb(wc.deepWaterColor)
    : { r: Math.round(waterRgb.r * 0.55), g: Math.round(waterRgb.g * 0.55), b: Math.round(waterRgb.b * 0.6) };
  const landRgb      = hexStrToRgb(wc.landColor  ?? '#7a9e5f');
  const topoHighLandRgb = hexStrToRgb(wc.topographicHighLandColor ?? '#b49f74');
  const u            = filter.resources.worldUniforms.uniforms;
  u.uWaterLevel      = wc.waterLevel ?? 0.5;
  u.uWaterColor      = rgbToVec3(waterRgb);
  u.uCoastalColor    = rgbToVec3(coastalRgb);
  u.uDeepWaterColor  = rgbToVec3(deepWaterRgb);
  u.uLandColor       = rgbToVec3(landRgb);
  u.uTopographicHighLandColor = rgbToVec3(topoHighLandRgb);
  u.uCoastalRange    = wc.coastalRange ?? 48.0;
  u.uCoastalStrength = wc.coastalStrength ?? 0.8;
  u.uCoastalFalloff  = wc.coastalFalloff ?? 3.0;
  u.uEnvOverlayMode  = worldOverlayModeId(env.overlayMode);
  u.uEnvOverlayOpacity = clamp01(env.overlayOpacity);
  u.uEnvOverlayLandOnly = env.overlayLandOnly ? 1.0 : 0.0;
  u.uMoistureBias    = env.moistureBias;
  u.uTemperatureBias = env.temperatureBias;
  u.uRunoffGain      = env.runoffGain;
  u.uBiomeTundra    = rgbToVec3(hexStrToRgb(env.biomeColors.tundra));
  u.uBiomeBoreal    = rgbToVec3(hexStrToRgb(env.biomeColors.boreal));
  u.uBiomeTemperate = rgbToVec3(hexStrToRgb(env.biomeColors.temperate));
  u.uBiomeGrassland = rgbToVec3(hexStrToRgb(env.biomeColors.grassland));
  u.uBiomeDesert    = rgbToVec3(hexStrToRgb(env.biomeColors.desert));
  u.uBiomeTropical  = rgbToVec3(hexStrToRgb(env.biomeColors.tropical));
  u.uBiomeBlend     = clamp01(env.biomeBlend);
}
