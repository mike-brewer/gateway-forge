// snap.js
//
// Snap-index utilities for the cartography vertex editor and creation overlays.
//
// buildSnapPoints       – gathers all snappable world-space points from map layers.
// createSnapPointCache  – memoised wrapper (invalidates only when layer identity changes).
// findSnap              – returns the nearest point within a threshold, or null.

export const SNAP_PX = 14; // screen-pixel radius within which a snap fires

/**
 * Build a flat array of world-space snap candidates from all visible layers.
 *
 * @param {Array}  mapLayers       the entity's mapLayers array
 * @param {string} excludeItemId   item whose own vertices should be excluded
 *                                 (prevents a vertex snapping to itself)
 * @param {Array|Set} hiddenLayerIds  optional collection of layer IDs to treat as hidden
 */
export function buildSnapPoints(mapLayers, excludeItemId = null, hiddenLayerIds = null) {
  const points = [];
  for (const layer of mapLayers || []) {
    if (hiddenLayerIds ? (Array.isArray(hiddenLayerIds) ? hiddenLayerIds.includes(layer.id) : hiddenLayerIds.has(layer.id)) : layer.hidden) continue;
    const collection = layer.collection || [];

    if (layer.type === 'region' || layer.type === 'road') {
      for (const item of collection) {
        if (item.id === excludeItemId) continue;
        const ax = item.x ?? 0;
        const ay = item.y ?? 0;
        for (const p of item.points || []) {
          points.push({ x: p.x + ax, y: p.y + ay });
        }
      }
    }

    if (layer.type === 'location') {
      for (const item of collection) {
        if (item.id === excludeItemId) continue;
        points.push({ x: item.x, y: item.y });
      }
    }

    if (layer.type === 'text') {
      for (const item of collection) {
        if (item.id === excludeItemId) continue;
        points.push({ x: item.x, y: item.y });
      }
    }
  }
  return points;
}

/**
 * Create a memoised snap-point builder.
 *
 * The returned function has the same signature as `buildSnapPoints` but
 * caches its result and only recomputes when the `mapLayers` array
 * reference or `hiddenLayerIds` reference changes.  This avoids
 * rebuilding the entire snap index on *every* pointer-move event.
 *
 * Usage:
 *   const cachedBuild = createSnapPointCache();
 *   // On pointer-move:
 *   const pts = cachedBuild(mapLayersRef.current, excludeId, hiddenRef.current);
 */
export function createSnapPointCache() {
  let _prevLayers = null;
  let _prevExcludeId = null;
  let _prevHidden = null;
  let _cached = [];

  return function cachedBuildSnapPoints(mapLayers, excludeItemId = null, hiddenLayerIds = null) {
    if (
      mapLayers === _prevLayers &&
      excludeItemId === _prevExcludeId &&
      hiddenLayerIds === _prevHidden
    ) {
      return _cached;
    }
    _prevLayers = mapLayers;
    _prevExcludeId = excludeItemId;
    _prevHidden = hiddenLayerIds;
    _cached = buildSnapPoints(mapLayers, excludeItemId, hiddenLayerIds);
    return _cached;
  };
}

/**
 * Find the nearest snap candidate within the given world-unit threshold.
 *
 * @param {Array}  snapPoints   array from buildSnapPoints
 * @param {number} wx           world X of the cursor
 * @param {number} wy           world Y of the cursor
 * @param {number} thresholdW   snap radius in world units  (SNAP_PX / zoom)
 * @returns {{ x, y } | null}
 */
export function findSnap(snapPoints, wx, wy, thresholdW) {
  let best = null;
  let bestDist = thresholdW;
  for (const p of snapPoints) {
    const d = Math.hypot(p.x - wx, p.y - wy);
    if (d < bestDist) { bestDist = d; best = p; }
  }
  return best;
}
