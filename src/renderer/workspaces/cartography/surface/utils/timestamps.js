// src/renderer/workspaces/cartography/surface/utils/timestamps.js
//
// Utilities for map-object timestamps — date-linked position snapshots.
//
// Each map collection item (location, region, road) can optionally carry a
// `timestamps` array sorted oldest-to-newest by `abs` (absolute day integer).
//
// Timestamp entry shape:
//   { date: { day, month, year }, abs: <int>, x, y, points? }
//
// When `timestamps` is present and non-empty the renderer resolves the item's
// visible position by finding the latest snapshot whose `abs` ≤ the layout's
// current absolute date.  If no snapshot qualifies (current date is before the
// first timestamp) the base x/y/points on the item itself are used.
//
// The `abs` value is the canonical comparator (computed via `toAbsoluteDate`);
// the `date` object is kept for display purposes only and to allow
// re-computation if the calendar structure changes.

/**
 * Given a collection item and the current absolute day, return a shallow copy
 * of the item with `x`, `y`, and (if applicable) `points` resolved from the
 * appropriate timestamp snapshot.
 *
 * If the item has no timestamps the item is returned as-is.  If the current
 * date precedes all timestamps the *first* timestamp's position is used
 * (i.e. the object is clamped to its earliest known position).
 *
 * @param {Object} item           - A map-collection item (location/region/road).
 * @param {number|null} currentAbs - The layout's current absolute day, or null
 *                                   if no calendar / date is set.
 * @returns {Object} The item (or a shallow copy with resolved position fields).
 */
export function resolveTimestampedItem(item, currentAbs) {
  const ts = item?.timestamps;
  if (!ts || ts.length === 0 || currentAbs == null) return item;

  // Binary-ish search for the last entry where abs ≤ currentAbs.
  // Since arrays are typically small (<50 entries) a linear scan is fine.
  let snapshot = null;
  for (let i = ts.length - 1; i >= 0; i--) {
    if (ts[i].abs <= currentAbs) {
      snapshot = ts[i];
      break;
    }
  }

  // Current date is before the first timestamp — clamp to the first snapshot.
  if (!snapshot) snapshot = ts[0];

  // Build the resolved item.  Only overwrite position-related fields from the
  // snapshot; everything else (colors, opacity, entityId, …) stays as-is.
  const resolved = { ...item, x: snapshot.x, y: snapshot.y };
  if (snapshot.points) resolved.points = snapshot.points;
  return resolved;
}

/**
 * Resolve an entire layer's collection against the current absolute date.
 *
 * @param {Array} collection   - The layer's `collection` array.
 * @param {number|null} currentAbs - The layout's current absolute day.
 * @returns {Array} A new array (or the same reference if nothing changed).
 */
export function resolveTimestampedCollection(collection, currentAbs) {
  if (!collection || currentAbs == null) return collection;
  let changed = false;
  const out = collection.map((item) => {
    const resolved = resolveTimestampedItem(item, currentAbs);
    if (resolved !== item) changed = true;
    return resolved;
  });
  return changed ? out : collection;
}

/**
 * Insert or update a timestamp snapshot on an item for a given date.
 *
 * Returns a new item (shallow copy) with the updated `timestamps` array.
 * The array is kept sorted by `abs` ascending.
 *
 * @param {Object} item          - The collection item.
 * @param {Object} dateObj       - `{ day, month, year }` (month 0-based index).
 * @param {number} abs           - Absolute day integer for `dateObj`.
 * @param {Object} positionPatch - `{ x, y }` and optionally `{ points }`.
 * @returns {Object} A new item with `timestamps` updated.
 */
export function upsertTimestamp(item, dateObj, abs, positionPatch) {
  const existing = item.timestamps ? [...item.timestamps] : [];

  const entry = {
    date: { ...dateObj },
    abs,
    x: positionPatch.x,
    y: positionPatch.y,
  };
  if (positionPatch.points) entry.points = positionPatch.points;

  // Replace existing entry at the same abs, or insert in sorted order.
  const idx = existing.findIndex((t) => t.abs === abs);
  if (idx !== -1) {
    existing[idx] = entry;
  } else {
    // Insert in sorted position.
    let insertIdx = existing.findIndex((t) => t.abs > abs);
    if (insertIdx === -1) insertIdx = existing.length;
    existing.splice(insertIdx, 0, entry);
  }

  return { ...item, timestamps: existing };
}

/**
 * Remove a timestamp snapshot at a specific absolute day.
 *
 * @param {Object} item - The collection item.
 * @param {number} abs  - The absolute day to remove.
 * @returns {Object} A new item with the snapshot removed.  If no timestamps
 *                   remain the `timestamps` key is removed entirely.
 */
export function removeTimestamp(item, abs) {
  if (!item.timestamps) return item;
  const filtered = item.timestamps.filter((t) => t.abs !== abs);
  if (filtered.length === 0) {
    const { timestamps: _, ...rest } = item;
    return rest;
  }
  return { ...item, timestamps: filtered };
}

/**
 * Enable timestamps on an item by seeding the first snapshot from its current
 * base position at the given date.
 *
 * @param {Object} item    - The collection item.
 * @param {Object} dateObj - `{ day, month, year }`.
 * @param {number} abs     - Absolute day integer.
 * @returns {Object} A new item with `timestamps` initialized.
 */
export function enableTimestamps(item, dateObj, abs) {
  const entry = {
    date: { ...dateObj },
    abs,
    x: item.x ?? 0,
    y: item.y ?? 0,
  };
  if (item.points) entry.points = [...item.points];
  return { ...item, timestamps: [entry] };
}

/**
 * Disable (remove) all timestamps from an item, reverting it to its base
 * position.  The current base x/y/points remain untouched.
 *
 * @param {Object} item - The collection item.
 * @returns {Object} A new item without the `timestamps` key.
 */
export function disableTimestamps(item) {
  if (!item.timestamps) return item;
  const { timestamps: _, ...rest } = item;
  return rest;
}

/**
 * Check whether an item is currently using timestamps.
 *
 * @param {Object} item - The collection item.
 * @returns {boolean}
 */
export function hasTimestamps(item) {
  return Array.isArray(item?.timestamps) && item.timestamps.length > 0;
}
