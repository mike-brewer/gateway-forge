// marchingSquares.js
//
// Landmass heightmap generation + marching squares contour extraction.
//
// Data flow:
//   generateLandmass(config) → { heightmap, cols, rows, contours }
//
// contours: Array of { points: [{x,y}], hole: boolean }
//   points are normalized to [0, 1].
//   hole === false → outer coastline (island)
//   hole === true  → interior lake / water body
//
// All contours are included — multiple islands AND interior lakes.

import { buildPerm, fbm } from './noise';

// ── Heightmap generation ──────────────────────────────────────────────────

/**
 * Default internal grid resolution (cols × rows) used for contour extraction.
 * Higher = smoother but slower.
 */
const DEFAULT_GRID = 512;

/**
 * Generate a 2-D heightmap for a single landmass.
 *
 * - FBM noise gives organic shape variation.
 * - A radial "island falloff" forces all edges to 0 (water), producing
 *   a self-contained island rather than infinite terrain.
 *
 * @param {Object} config
 *   seed        {number}  – Noise seed (deterministic)
 *   scale       {number}  – Noise frequency (default 4)
 *   octaves     {number}  – FBM octaves (default 6)
 *   persistence {number}  – FBM persistence (default 0.5)
 *   lacunarity  {number}  – FBM lacunarity (default 2.0)
 *   falloffStrength {number} – How aggressively the island edges fade (default 1.8)
 *   gridSize    {number}  – Internal grid resolution (default 128)
 *
 * @returns {{ heightmap: Float32Array, cols: number, rows: number }}
 */
export function generateLandmassHeightmap(config = {}) {
  const {
    seed           = 0,
    scale          = 4,
    octaves        = 6,
    persistence    = 0.5,
    lacunarity     = 2.0,
    falloffStrength = 1.8,
    gridSize       = DEFAULT_GRID,
  } = config;

  const cols = gridSize;
  const rows = gridSize;
  const perm = buildPerm(seed | 0);
  // A second permutation for the falloff warp noise, offset so it
  // doesn't correlate with the main terrain noise.
  const warpPerm = buildPerm((seed | 0) + 7919);
  const heightmap = new Float32Array(cols * rows);

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      // Normalized coords in [0, 1]
      const nx = x / (cols - 1);
      const ny = y / (rows - 1);

      // FBM noise: sample at scaled coords
      const noiseVal = fbm(perm, nx * scale, ny * scale, octaves, persistence, lacunarity);

      // Radial island falloff with noise-warped distance for organic shapes.
      // Low-frequency noise offsets the distance so the coastline is irregular
      // rather than perfectly circular.
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const baseDist = Math.sqrt(dx * dx + dy * dy) * 2; // 0 at center, ~1 at corner

      // Warp: use a different noise field at a lower frequency to push the
      // falloff boundary inward/outward.  The warp is strongest at the edges
      // and fades near the center so the core stays solid.
      const warpNoise = fbm(warpPerm, nx * 3, ny * 3, 4, 0.5, 2.0); // −1 … 1
      const warpAmount = 0.35; // how much the boundary can shift
      const edgeFactor = Math.min(1, baseDist * 2); // 0 at center → 1 at edge
      const dist = Math.max(0, baseDist + warpNoise * warpAmount * edgeFactor);

      const falloff = Math.max(0, 1 - Math.pow(dist, falloffStrength));

      heightmap[y * cols + x] = noiseVal * falloff;
    }
  }

  return { heightmap, cols, rows };
}

// ── Marching Squares ─────────────────────────────────────────────────────

/**
 * Marching squares — extract iso-contour segments at `threshold` from a
 * flat Float32Array heightmap (row-major, cols × rows).
 *
 * Returns an array of line segments: [[x0,y0],[x1,y1]] pairs, where all
 * coordinates are in grid space (0 … cols-1, 0 … rows-1).
 *
 * Uses linear interpolation so the contour is smooth (not pixel-blocky).
 */
export function marchingSquares(heightmap, cols, rows, threshold) {
  const get = (x, y) => heightmap[y * cols + x];

  const segments = [];

  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < cols - 1; x++) {
      // Corner values  (a = TL, b = TR, c = BR, d = BL)
      const a = get(x,     y);
      const b = get(x + 1, y);
      const c = get(x + 1, y + 1);
      const d = get(x,     y + 1);

      // Case index (bit per corner, above threshold = 1)
      const caseIdx =
        (a >= threshold ? 8 : 0) |
        (b >= threshold ? 4 : 0) |
        (c >= threshold ? 2 : 0) |
        (d >= threshold ? 1 : 0);

      if (caseIdx === 0 || caseIdx === 15) continue;

      // Linearly-interpolated midpoints on each edge
      const lerp = (v0, v1) => (threshold - v0) / (v1 - v0);

      const topX    = x + lerp(a, b);   const topY    = y;
      const rightX  = x + 1;            const rightY  = y + lerp(b, c);
      const bottomX = x + lerp(d, c);   const bottomY = y + 1;
      const leftX   = x;                const leftY   = y + lerp(a, d);

      const top    = [topX,    topY];
      const right  = [rightX,  rightY];
      const bottom = [bottomX, bottomY];
      const left   = [leftX,   leftY];

      switch (caseIdx) {
        case  1: segments.push([left,   bottom]); break;
        case  2: segments.push([bottom, right]);  break;
        case  3: segments.push([left,   right]);  break;
        case  4: segments.push([top,    right]);  break;
        case  5:
          segments.push([top, left]);
          segments.push([bottom, right]);
          break;
        case  6: segments.push([top,    bottom]); break;
        case  7: segments.push([top,    left]);   break;
        case  8: segments.push([left,   top]);    break;
        case  9: segments.push([top,    bottom]); break;
        case 10:
          segments.push([top,  right]);
          segments.push([left, bottom]);
          break;
        case 11: segments.push([top,    right]);  break;
        case 12: segments.push([left,   right]);  break;
        case 13: segments.push([bottom, right]);  break;
        case 14: segments.push([left,   bottom]); break;
        default: break;
      }
    }
  }

  return segments;
}

// ── Segment chaining → polygon ────────────────────────────────────────────

const SNAP = 4; // decimal places for key snapping

function ptKey([x, y]) {
  return `${x.toFixed(SNAP)},${y.toFixed(SNAP)}`;
}

/**
 * Chain an unordered set of line segments into closed polygons.
 * Returns ALL polygons (outer coastlines, small islands, interior lakes).
 *
 * Segments input: [[[x0,y0],[x1,y1]], ...]
 * Returns: Array of [[x,y], ...] closed polygons
 */
export function chainSegments(segments) {
  if (segments.length === 0) return [];

  // Build adjacency: ptKey → array of connected endpoints
  const adj = new Map();
  const addEdge = (a, b) => {
    const ka = ptKey(a), kb = ptKey(b);
    if (!adj.has(ka)) adj.set(ka, []);
    if (!adj.has(kb)) adj.set(kb, []);
    adj.get(ka).push({ key: kb, pt: b });
    adj.get(kb).push({ key: ka, pt: a });
  };
  for (const [a, b] of segments) addEdge(a, b);

  const visited = new Set();
  const chains  = [];

  for (const [startKey] of adj) {
    if (visited.has(startKey)) continue;

    const chain = [];
    const startPt = parseKey(startKey);
    chain.push(startPt);
    visited.add(startKey);

    let currentKey = startKey;
    let prevKey    = null;

    // eslint-disable-next-line no-constant-condition
    while (true) {
      const nexts = adj.get(currentKey) || [];
      const next  = nexts.find((n) => n.key !== prevKey && !visited.has(n.key));
      if (!next) break;

      visited.add(next.key);
      chain.push(next.pt);
      prevKey    = currentKey;
      currentKey = next.key;

      // Closed loop
      if (currentKey === startKey) break;
    }

    if (chain.length >= 3) chains.push(chain);
  }

  // Sort by area descending (largest = main island first)
  chains.sort((a, b) => Math.abs(polygonArea(b)) - Math.abs(polygonArea(a)));
  return chains;
}

function parseKey(key) {
  const [x, y] = key.split(',').map(Number);
  return [x, y];
}

/** Signed area of a polygon (shoelace formula). Positive → CCW, Negative → CW. */
function polygonArea(poly) {
  let area = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    area += (poly[j][0] + poly[i][0]) * (poly[j][1] - poly[i][1]);
  }
  return area / 2;
}

/**
 * Determine if a contour is a "hole" (interior lake) by sampling the
 * heightmap at the polygon's centroid.  If the centroid sits on water
 * (below threshold) the contour encloses water → hole.  If on land
 * (above threshold) the contour encloses land → island.
 *
 * Sampling directly at the centroid avoids the old offset-based approach
 * which could overshoot small features on the 128×128 grid.
 */
function isHole(poly, heightmap, cols, rows, threshold) {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  const sx = Math.max(0, Math.min(cols - 1, Math.round(cx)));
  const sy = Math.max(0, Math.min(rows - 1, Math.round(cy)));
  const h  = heightmap[sy * cols + sx];
  return h < threshold;
}

/**
 * Ray-casting point-in-polygon test.
 * Returns true if (px, py) is inside the polygon defined by `points`
 * where each point is { x, y }.
 */
function pointInPolygon(px, py, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i].x, yi = points[i].y;
    const xj = points[j].x, yj = points[j].y;
    if ((yi > py) !== (yj > py) &&
        px < (xj - xi) * (py - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/**
 * Compute the absolute area of a contour (array of {x, y} points)
 * using the shoelace formula.
 */
function contourArea(points) {
  let area = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    area += (points[j].x + points[i].x) * (points[j].y - points[i].y);
  }
  return Math.abs(area) / 2;
}

// ── Public API ────────────────────────────────────────────────────────────

/**
 * Generate a landmass and extract contour polygons.
 *
 * Only the single largest land body is kept; smaller islands are discarded.
 * Internal holes (lakes) that fall inside the largest land body are preserved.
 *
 * Returns:
 *   heightmap    {Float32Array}  – Raw heightmap values [0, 1]
 *   cols, rows   {number}        – Grid dimensions
 *   contours     {Array}         – [{ points: [{x,y}], hole: boolean }]
 *                                  points normalized to [0, 1]
 *
 * @param {Object} config – Same as generateLandmassHeightmap, plus:
 *   waterLevel {number} – Threshold for land vs water (default 0.45)
 */
export function generateLandmass(config = {}) {
  const { waterLevel = 0.45, gridSize = DEFAULT_GRID } = config;

  const { heightmap, cols, rows } = generateLandmassHeightmap({ ...config, gridSize });
  const segments  = marchingSquares(heightmap, cols, rows, waterLevel);
  const allChains = chainSegments(segments);

  const allContours = allChains.map((chain) => {
    const hole   = isHole(chain, heightmap, cols, rows, waterLevel);
    const points = chain.map(([x, y]) => ({
      x: x / (cols - 1),
      y: y / (rows - 1),
    }));
    return { points, hole };
  });

  // ── Keep only the single largest land body ──────────────────────────
  const landContours = allContours.filter((c) => !c.hole);
  const holeContours = allContours.filter((c) => c.hole);

  if (landContours.length === 0) {
    return { heightmap, cols, rows, contours: [] };
  }

  // Pick the land contour with the largest area
  let largest = landContours[0];
  let largestArea = contourArea(largest.points);
  for (let i = 1; i < landContours.length; i++) {
    const a = contourArea(landContours[i].points);
    if (a > largestArea) {
      largest = landContours[i];
      largestArea = a;
    }
  }

  // Keep only holes whose centroid lies inside the largest land contour
  const keptHoles = holeContours.filter((h) => {
    const cx = h.points.reduce((s, p) => s + p.x, 0) / h.points.length;
    const cy = h.points.reduce((s, p) => s + p.y, 0) / h.points.length;
    return pointInPolygon(cx, cy, largest.points);
  });

  const contours = [largest, ...keptHoles];

  // ── Mask heightmap: suppress secondary islands via flood fill ────────
  // Find the highest pixel (almost certainly in the main landmass due to
  // radial falloff) and flood-fill to discover all connected land pixels.
  // Any above-water pixel NOT reached is a secondary island → force underwater.
  let startX = 0, startY = 0, maxH = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (heightmap[y * cols + x] > maxH) {
        maxH = heightmap[y * cols + x];
        startX = x;
        startY = y;
      }
    }
  }

  if (maxH >= waterLevel) {
    const mask = new Uint8Array(cols * rows);
    const stack = [startX + startY * cols];
    mask[startX + startY * cols] = 1;

    while (stack.length > 0) {
      const idx = stack.pop();
      const cx = idx % cols;
      const cy = (idx - cx) / cols;

      const neighbors = [
        cx > 0        ? idx - 1    : -1,
        cx < cols - 1 ? idx + 1    : -1,
        cy > 0        ? idx - cols : -1,
        cy < rows - 1 ? idx + cols : -1,
      ];
      for (const ni of neighbors) {
        if (ni >= 0 && !mask[ni] && heightmap[ni] >= waterLevel) {
          mask[ni] = 1;
          stack.push(ni);
        }
      }
    }

    // Zero out secondary island pixels
    for (let i = 0; i < cols * rows; i++) {
      if (heightmap[i] >= waterLevel && !mask[i]) {
        heightmap[i] = waterLevel * 0.5;
      }
    }
  }

  return { heightmap, cols, rows, contours };
}

// ── Preview canvas renderer ───────────────────────────────────────────────

/**
 * Render a landmass-only preview onto a 2D canvas context.
 * Background is transparent; only land areas are filled with a height-tinted color.
 * Coastline contours are stroked in white.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number}       cw       – Canvas width (px)
 * @param {number}       ch       – Canvas height (px)
 * @param {Float32Array} heightmap
 * @param {number}       cols
 * @param {number}       rows
 * @param {number}       waterLevel
 * @param {Array}        contours – [{ points: [{x,y}], hole: boolean }]
 * @param {string}       landColor  – CSS color for land, default '#ffffff'
 * @param {string}       bgColor    – Background color, default '#1e1e2e'
 */
export function renderHeightmapPreview(ctx, cw, ch, heightmap, cols, rows, waterLevel, contours, landColor = '#ffffff') {
  // Clear to transparent
  ctx.clearRect(0, 0, cw, ch);

  // Parse land color
  let lhex = (landColor || '#ffffff').replace('#', '');
  if (lhex.length === 3) lhex = lhex.split('').map((c) => c + c).join('');
  const ln = parseInt(lhex, 16) || 0;
  const landR = (ln >> 16) & 0xff;
  const landG = (ln >> 8)  & 0xff;
  const landB =  ln        & 0xff;
  const hiR = Math.min(255, landR + 80);
  const hiG = Math.min(255, landG + 80);
  const hiB = Math.min(255, landB + 80);

  // Build a path that fills land areas excluding holes (even-odd rule)
  ctx.save();
  ctx.beginPath();
  for (const contour of contours) {
    const pts = contour.points;
    if (pts.length < 3) continue;
    ctx.moveTo(pts[0].x * cw, pts[0].y * ch);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * cw, pts[i].y * ch);
    }
    ctx.closePath();
  }
  ctx.clip('evenodd');

  // Render height-gradient pixels to an offscreen canvas first, then
  // drawImage onto the clipped main canvas (putImageData ignores clip).
  const offscreen = new OffscreenCanvas(cw, ch);
  const offCtx    = offscreen.getContext('2d');
  const img  = offCtx.createImageData(cw, ch);
  const data = img.data;

  for (let py = 0; py < ch; py++) {
    for (let px = 0; px < cw; px++) {
      const hx = (px / (cw - 1)) * (cols - 1);
      const hy = (py / (ch - 1)) * (rows - 1);
      const x0 = Math.floor(hx), x1 = Math.min(x0 + 1, cols - 1);
      const y0 = Math.floor(hy), y1 = Math.min(y0 + 1, rows - 1);
      const fx = hx - x0, fy = hy - y0;
      const h = heightmap[y0*cols+x0]*(1-fx)*(1-fy) + heightmap[y0*cols+x1]*fx*(1-fy) +
                heightmap[y1*cols+x0]*(1-fx)*fy      + heightmap[y1*cols+x1]*fx*fy;

      const t = Math.max(0, (h - waterLevel) / (1 - waterLevel));
      const idx = (py * cw + px) * 4;
      data[idx]     = Math.round(landR + (hiR - landR) * t);
      data[idx + 1] = Math.round(landG + (hiG - landG) * t);
      data[idx + 2] = Math.round(landB + (hiB - landB) * t);
      data[idx + 3] = 255;
    }
  }
  offCtx.putImageData(img, 0, 0);
  // drawImage respects the active clip path
  ctx.drawImage(offscreen, 0, 0);
  ctx.restore();

  // Stroke all coastline contours
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 1.5;
  for (const contour of contours) {
    const pts = contour.points;
    if (pts.length < 3) continue;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * cw, pts[0].y * ch);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x * cw, pts[i].y * ch);
    }
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}
