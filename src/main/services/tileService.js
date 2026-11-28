// src/main/services/tileService.js
//
// On-demand map tile generator.
// Chops tiles from source images using sharp, caches them in memory (survives
// renderer refreshes). Tiles follow a slippy-map convention:
//   zoom z  â†’  2^z Ã— 2^z grid of tiles, each `tileSize` px square.

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");

// â”€â”€ configuration â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const TILE_SIZE = 256;           // px per tile edge
const BLEED = 1;                 // extra pixels per edge for GPU bilinear filtering
const MAX_CACHE_BYTES = 256 * 1024 * 1024; // 256 MB memory budget for tiles

// â”€â”€ in-memory caches â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Tile cache:  "relFiles::z::x::y" â†’ { buffer: Buffer, mime: string, lastUsed: number }
 */
const tileCache = new Map();
let tileCacheBytes = 0;

/**
 * Image metadata cache:  relFiles â†’ { width, height, mtime, maxZoom }
 * Avoids re-reading metadata on every tile request.
 */
const metaCache = new Map();

// â”€â”€ helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function toPosix(p) {
  return String(p || "").replace(/\\/g, "/");
}

function assertSafeRel(relPosix) {
  const rel = toPosix(relPosix || "");
  if (!rel || rel.startsWith("/") || /^[A-Za-z]:\//.test(rel)) {
    throw new Error("Invalid relative path (absolute not allowed)");
  }
  if (rel.split("/").some((s) => s === "..")) {
    throw new Error("Invalid relative path ('..' not allowed)");
  }
  return rel;
}

function resolveAbs(projectPath, relFilesPosix) {
  const safe = assertSafeRel(relFilesPosix);
  const segs = safe.split("/").filter(Boolean);
  return path.join(projectPath, "files", ...segs);
}

/**
 * Confirm that `absPath` resolves (via symlinks) to a location still inside
 * `<projectPath>/files`. Mirrors the guard in filesService.readFileBuffer so
 * both tile reads and direct file reads enforce the same boundary.
 */
function assertUnderRoot(absPath, projectPath) {
  try {
    const realTarget = fs.realpathSync(absPath);
    const realRoot   = fs.realpathSync(path.join(projectPath, 'files'));
    const rootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (realTarget !== realRoot && !realTarget.startsWith(rootWithSep)) {
      throw new Error('Path resolves outside the project files directory');
    }
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}

function maxZoomForSize(width, height) {
  const maxDim = Math.max(width, height);
  if (maxDim <= TILE_SIZE) return 0;
  return Math.ceil(Math.log2(maxDim / TILE_SIZE));
}

// â”€â”€ LRU eviction â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

function evictIfNeeded() {
  if (tileCacheBytes <= MAX_CACHE_BYTES) return;

  // Sort by lastUsed ascending (oldest first)
  const entries = Array.from(tileCache.entries());
  entries.sort((a, b) => a[1].lastUsed - b[1].lastUsed);

  for (const [key, val] of entries) {
    if (tileCacheBytes <= MAX_CACHE_BYTES * 0.8) break; // evict down to 80%
    tileCacheBytes -= val.buffer.length;
    tileCache.delete(key);
  }
}

// â”€â”€ public API â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

/**
 * Get image metadata (dimensions, max zoom).
 * Cached per relFiles+mtime so a replaced file is automatically re-read.
 */
async function getImageMeta(projectPath, relFilesPosix) {
  const abs = resolveAbs(projectPath, relFilesPosix);
  assertUnderRoot(abs, projectPath);
  const key = toPosix(relFilesPosix);
  let mtime;
  try {
    mtime = fs.statSync(abs).mtimeMs;
  } catch (err) {
    console.error("[TileService.getImageMeta] stat error:", err.message);
    return { ok: false, error: err.message };
  }

  const cached = metaCache.get(key);
  if (cached && cached.mtime === mtime) {
    return { ok: true, width: cached.width, height: cached.height, maxZoom: cached.maxZoom, tileSize: TILE_SIZE };
  }

  try {
    const meta = await sharp(abs).metadata();
    const width = meta.width;
    const height = meta.height;
    const maxZoom = maxZoomForSize(width, height);
    metaCache.set(key, { width, height, maxZoom, mtime });

    return { ok: true, width, height, maxZoom, tileSize: TILE_SIZE };
  } catch (err) {
    console.error("[TileService.getImageMeta] sharp error:", err.message);
    return { ok: false, error: err.message };
  }
}

/**
 * Generate (or serve from cache) a single tile.
 *
 * @param {string} projectPath  â€“ absolute path to project root
 * @param {string} relFilesPosix â€“ path relative to <project>/files
 * @param {number} z  â€“ zoom level (0 = single tile for whole image)
 * @param {number} x  â€“ tile column
 * @param {number} y  â€“ tile row
 * @returns {{ ok, bytes?, mime?, error? }}
 */
async function getTile(projectPath, relFilesPosix, z, x, y) {
  const relKey = toPosix(relFilesPosix);
  // Use null-byte separators so filenames containing '::' cannot collide with
  // numeric z/x/y segments (e.g. 'map::1' at z=0 vs 'map' at z=1 would collide
  // with '::' separators).
  const cacheKey = `${relKey}\0${z}\0${x}\0${y}`;

  // 1. Cache hit
  const cached = tileCache.get(cacheKey);
  if (cached) {
    cached.lastUsed = Date.now();
    return { ok: true, bytes: cached.buffer, mime: "image/webp", padLeft: cached.padLeft, padTop: cached.padTop, innerW: cached.innerW, innerH: cached.innerH };
  }
  // 2. Resolve absolute path & get metadata
  const abs = resolveAbs(projectPath, relFilesPosix);
  assertUnderRoot(abs, projectPath);

  let meta = metaCache.get(relKey);
  if (!meta) {
    const res = await getImageMeta(projectPath, relFilesPosix);
    if (!res.ok) return res;
    meta = metaCache.get(relKey);
  }

  const { width, height, maxZoom } = meta;

  // Clamp zoom
  const zClamped = Math.min(z, maxZoom);
  const tilesPerSide = Math.pow(2, zClamped);

  // Validate tile coords
  if (x < 0 || x >= tilesPerSide || y < 0 || y >= tilesPerSide) {
    console.warn(`[TileService.getTile] OOB: (${x},${y}) not in [0..${tilesPerSide-1}] at z=${zClamped}`);
    return { ok: false, error: "Tile coordinates out of range" };
  }
  // 3. Compute source region to extract.
  // Use integer-boundary math so adjacent tiles share the exact same edge
  // with zero gap or overlap: tile N ends where tile N+1 begins.
  const srcLeft = Math.round(x * width / tilesPerSide);
  const srcTop = Math.round(y * height / tilesPerSide);
  const srcRight = Math.round((x + 1) * width / tilesPerSide);
  const srcBottom = Math.round((y + 1) * height / tilesPerSide);

  const extractW = srcRight - srcLeft;
  const extractH = srcBottom - srcTop;

  if (extractW <= 0 || extractH <= 0) {
    // Tile is completely outside the image â€” return transparent
    const buffer = await sharp({
      create: { width: TILE_SIZE, height: TILE_SIZE, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    }).webp({ quality: 80 }).toBuffer();

    tileCache.set(cacheKey, { buffer, lastUsed: Date.now(), padLeft: 0, padTop: 0, innerW: TILE_SIZE, innerH: TILE_SIZE });
    tileCacheBytes += buffer.length;
    evictIfNeeded();
    return { ok: true, bytes: buffer, mime: "image/webp", padLeft: 0, padTop: 0, innerW: TILE_SIZE, innerH: TILE_SIZE };
  }

  // 4. Expand by BLEED pixels on each edge for GPU bilinear filtering.
  //    Adjacent tiles will share these border pixels so the sampler
  //    sees the correct neighbour data instead of clamped-to-edge.
  const bleedLeft   = Math.min(BLEED, srcLeft);
  const bleedTop    = Math.min(BLEED, srcTop);
  const bleedRight  = Math.min(BLEED, width  - srcRight);
  const bleedBottom = Math.min(BLEED, height - srcBottom);

  const exLeft = srcLeft  - bleedLeft;
  const exTop  = srcTop   - bleedTop;
  const exW    = (srcRight  + bleedRight)  - exLeft;
  const exH    = (srcBottom + bleedBottom) - exTop;
  try {
    const buffer = await sharp(abs)
      .extract({ left: exLeft, top: exTop, width: exW, height: exH })
      .webp({ quality: 80 })
      .toBuffer();

    tileCache.set(cacheKey, { buffer, lastUsed: Date.now(), padLeft: bleedLeft, padTop: bleedTop, innerW: extractW, innerH: extractH });
    tileCacheBytes += buffer.length;
    evictIfNeeded();
    return { ok: true, bytes: buffer, mime: "image/webp", padLeft: bleedLeft, padTop: bleedTop, innerW: extractW, innerH: extractH };
  } catch (err) {
    console.error(`[TileService.getTile] sharp extract error:`, err.message);
    return { ok: false, error: err.message };
  }
}

/**
 * Invalidate all cached tiles + metadata for a given image.
 * Call this when the source file is known to have changed.
 */
function invalidate(relFilesPosix) {
  const relKey = toPosix(relFilesPosix);
  metaCache.delete(relKey);

  const prefix = relKey + "::";
  for (const [key, val] of tileCache) {
    if (key.startsWith(prefix)) {
      tileCacheBytes -= val.buffer.length;
      tileCache.delete(key);
    }
  }
}

/**
 * Clear the entire tile cache (e.g. on project close).
 */
function clearAll() {
  tileCache.clear();
  metaCache.clear();
  tileCacheBytes = 0;
}

module.exports = {
  getTile,
  getImageMeta,
  invalidate,
  clearAll,
  TILE_SIZE,
};
