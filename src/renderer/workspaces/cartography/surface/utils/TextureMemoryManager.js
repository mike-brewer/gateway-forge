/**
 * TextureMemoryManager.js
 *
 * Tracks PixiJS texture / ImageBitmap allocations and enforces an LRU
 * eviction budget so VRAM usage doesn't grow without bound across long
 * editing sessions.
 *
 * Usage:
 *   const mgr = new TextureMemoryManager({ budgetMB: 512 });
 *   mgr.track('tile::z1::x0::y0', texture, estimatedBytes);
 *   mgr.touch('tile::z1::x0::y0');   // mark recently used
 *   mgr.evict();                      // drop LRU entries over budget
 *   mgr.untrack('tile::z1::x0::y0'); // explicit removal
 *   mgr.dispose();                    // tear down everything
 *
 * The manager does NOT destroy PixiJS textures / sprites itself — it calls
 * the `onEvict(key, resource)` callback so the owning code can clean up
 * sprites, remove from containers, etc.
 */

const DEFAULT_BUDGET_MB = 512;
const BYTES_PER_MB = 1024 * 1024;

export class TextureMemoryManager {
  /**
   * @param {object}   opts
   * @param {number}   [opts.budgetMB=512]   Memory budget in megabytes.
   * @param {function} [opts.onEvict]         `(key, resource) => void` — called when an entry is evicted.
   * @param {number}   [opts.evictIntervalMs] How often to run automatic eviction (0 = manual only).
   */
  constructor({ budgetMB = DEFAULT_BUDGET_MB, onEvict, evictIntervalMs = 0 } = {}) {
    this.budgetBytes = budgetMB * BYTES_PER_MB;
    this.onEvict = onEvict || (() => {});

    /** @type {Map<string, { resource: any, bytes: number, lastAccess: number }>} */
    this._entries = new Map();
    this._totalBytes = 0;
    this._timer = null;

    if (evictIntervalMs > 0) {
      this._timer = setInterval(() => this.evict(), evictIntervalMs);
    }
  }

  // -- Public API -----------------------------------------------------------

  /** Current estimated VRAM usage in bytes. */
  get usedBytes() { return this._totalBytes; }

  /** Current estimated VRAM usage in MB. */
  get usedMB() { return this._totalBytes / BYTES_PER_MB; }

  /** Number of tracked resources. */
  get size() { return this._entries.size; }

  /**
   * Start tracking a resource.
   * If an entry with the same key already exists, its bytes are updated.
   *
   * @param {string} key       Unique identifier (e.g. tile key, procedural layer id).
   * @param {*}      resource  The texture / bitmap / object to track.
   * @param {number} bytes     Estimated size in bytes ( width * height * 4 for RGBA ).
   */
  track(key, resource, bytes) {
    const existing = this._entries.get(key);
    if (existing) {
      this._totalBytes -= existing.bytes;
      existing.resource = resource;
      existing.bytes = bytes;
      existing.lastAccess = performance.now();
      this._totalBytes += bytes;
    } else {
      this._entries.set(key, { resource, bytes, lastAccess: performance.now() });
      this._totalBytes += bytes;
    }
  }

  /** Mark a resource as recently used (bump LRU timestamp). */
  touch(key) {
    const entry = this._entries.get(key);
    if (entry) entry.lastAccess = performance.now();
  }

  /** Stop tracking a resource (caller is responsible for destroying it). */
  untrack(key) {
    const entry = this._entries.get(key);
    if (entry) {
      this._totalBytes -= entry.bytes;
      this._entries.delete(key);
    }
  }

  /** Check whether a key is tracked. */
  has(key) {
    return this._entries.has(key);
  }

  /**
   * Evict least-recently-used entries until usage is within budget.
   * Returns the number of entries evicted.
   */
  evict() {
    if (this._totalBytes <= this.budgetBytes) return 0;

    // Sort by lastAccess ascending (oldest first)
    const sorted = [...this._entries.entries()].sort(
      (a, b) => a[1].lastAccess - b[1].lastAccess,
    );

    let evictedCount = 0;
    for (const [key, entry] of sorted) {
      if (this._totalBytes <= this.budgetBytes) break;
      this._totalBytes -= entry.bytes;
      this._entries.delete(key);
      try { this.onEvict(key, entry.resource); } catch (e) {
        console.warn('[TextureMemoryManager] onEvict error:', key, e);
      }
      evictedCount++;
    }

    return evictedCount;
  }

  /**
   * Force-evict entries matching a predicate.
   * Useful for invalidation (e.g. when a tile source changes).
   * @param {(key: string) => boolean} predicate
   * @returns {number} evicted count
   */
  evictWhere(predicate) {
    let count = 0;
    for (const [key, entry] of [...this._entries.entries()]) {
      if (predicate(key)) {
        this._totalBytes -= entry.bytes;
        this._entries.delete(key);
        try { this.onEvict(key, entry.resource); } catch (e) {
          console.warn('[TextureMemoryManager] onEvict error:', key, e);
        }
        count++;
      }
    }
    return count;
  }

  /** Remove and call onEvict for ALL entries. */
  clear() {
    for (const [key, entry] of this._entries) {
      try { this.onEvict(key, entry.resource); } catch {}
    }
    this._entries.clear();
    this._totalBytes = 0;
  }

  /** Tear down the manager: clear everything and stop the timer. */
  dispose() {
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    this.clear();
  }

  /** Quick diagnostic string. */
  stats() {
    return `TextureMemoryManager: ${this.size} entries, ${(this.usedMB).toFixed(1)} / ${(this.budgetBytes / BYTES_PER_MB).toFixed(0)} MB`;
  }
}

// ---------------------------------------------------------------------------
// Helpers for estimating texture byte sizes
// ---------------------------------------------------------------------------

/**
 * Estimate GPU memory for a 2D RGBA texture at a given resolution.
 * PixiJS textures are stored as premultiplied RGBA (4 bytes/pixel).
 */
export function estimateTextureBytes(width, height) {
  return width * height * 4;
}

/**
 * Estimate GPU memory for a tile at a given size (default 256×256).
 */
export function estimateTileBytes(tileSize = 256) {
  return estimateTextureBytes(tileSize, tileSize);
}

// ---------------------------------------------------------------------------
// Module-level brush-bitmap cache with eviction
// ---------------------------------------------------------------------------

const _brushBitmapCache = new Map();
const _brushBitmapAccess = new Map();
const MAX_BRUSH_BITMAPS = 50;

/**
 * Get a cached ImageBitmap for a brush texture, or null if not loaded.
 */
export function getBrushBitmap(path) {
  const bm = _brushBitmapCache.get(path);
  if (bm) _brushBitmapAccess.set(path, performance.now());
  return bm || null;
}

/**
 * Store a loaded ImageBitmap and evict LRU entries if over limit.
 */
export function setBrushBitmap(path, bitmap) {
  _brushBitmapCache.set(path, bitmap);
  _brushBitmapAccess.set(path, performance.now());

  if (_brushBitmapCache.size > MAX_BRUSH_BITMAPS) {
    // Evict the oldest entry
    let oldestKey = null;
    let oldestTime = Infinity;
    for (const [k, t] of _brushBitmapAccess) {
      if (t < oldestTime) { oldestTime = t; oldestKey = k; }
    }
    if (oldestKey) {
      const old = _brushBitmapCache.get(oldestKey);
      if (old?.close) old.close(); // ImageBitmap.close() frees memory
      _brushBitmapCache.delete(oldestKey);
      _brushBitmapAccess.delete(oldestKey);
    }
  }
}

/** Check whether a brush bitmap is cached. */
export function hasBrushBitmap(path) {
  return _brushBitmapCache.has(path);
}

/** Clear all cached brush bitmaps. */
export function clearBrushBitmaps() {
  for (const bm of _brushBitmapCache.values()) {
    if (bm?.close) bm.close();
  }
  _brushBitmapCache.clear();
  _brushBitmapAccess.clear();
}
