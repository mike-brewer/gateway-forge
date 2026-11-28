// src/main/utils/yjsHelpers.js
//
// Shared helpers for converting between plain JS values and nested Yjs types.
// By storing data as nested Y.Map / Y.Array instead of JSON strings, Yjs can
// produce granular incremental updates (tens of bytes) instead of re-sending
// the entire serialized blob on every change.

const Y = require("yjs");

/**
 * Convert a plain JS value into the corresponding Yjs shared type.
 *
 *   object  → Y.Map  (recursively)
 *   array   → Y.Array (recursively)
 *   other   → primitive (string, number, boolean, null)
 *
 * @param {*} value  Plain JS value
 * @returns {*}      Yjs shared type or primitive
 */
function plainToYjs(value) {
  if (value === null || value === undefined) return null;

  if (Array.isArray(value)) {
    const yArr = new Y.Array();
    const items = value.map((v) => plainToYjs(v));
    yArr.insert(0, items);
    return yArr;
  }

  if (typeof value === "object" && !(value instanceof Date)) {
    const yMap = new Y.Map();
    for (const [k, v] of Object.entries(value)) {
      yMap.set(k, plainToYjs(v));
    }
    return yMap;
  }

  // primitive: string, number, boolean
  return value;
}

/**
 * Convert a Yjs shared type back into a plain JS value.
 *
 *   Y.Map   → plain object (recursively)
 *   Y.Array → plain array  (recursively)
 *   other   → as-is (primitive)
 *
 * @param {*} yValue  Yjs shared type or primitive
 * @returns {*}       Plain JS value
 */
function yjsToPlain(yValue) {
  if (yValue === null || yValue === undefined) return null;

  if (yValue instanceof Y.Map) {
    const obj = {};
    yValue.forEach((v, k) => {
      obj[k] = yjsToPlain(v);
    });
    return obj;
  }

  if (yValue instanceof Y.Array) {
    const arr = [];
    yValue.forEach((v) => {
      arr.push(yjsToPlain(v));
    });
    return arr;
  }

  // primitive
  return yValue;
}

/**
 * Deep-apply a plain JS patch object to an existing Y.Map, only touching
 * leaves that actually changed.  This is the key function that produces
 * small Yjs incremental updates.
 *
 * Rules:
 *  - If the new value is a primitive (or null) and differs from the current
 *    value, do yMap.set(key, newValue).
 *  - If the new value is an object and the current value is already a Y.Map,
 *    recurse (so unchanged sub-keys are untouched).
 *  - If the new value is an array and the current value is already a Y.Array,
 *    do a positional comparison: update changed items, push new items, trim
 *    removed items.
 *  - If the shape changed (object→array, primitive→object, etc.), replace the
 *    whole value.
 *  - Keys present in the old Y.Map but absent in the patch are left alone
 *    (shallow merge semantics, matching the existing updateEntity behavior).
 *
 * @param {Y.Map} yMap   Existing Yjs map to patch
 * @param {object} patch  Plain JS object with new values
 */
function applyPatchToYMap(yMap, patch) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) return;

  for (const [key, newVal] of Object.entries(patch)) {
    const curVal = yMap.get(key);
    _applyValue(yMap, key, curVal, newVal);
  }
}

/**
 * Full-replace a Y.Map from a plain object.  Removes keys that are not in
 * the new object, adds new keys, and recurses for nested objects/arrays.
 *
 * @param {Y.Map} yMap    Existing Yjs map
 * @param {object} obj    Plain JS object (the complete new value)
 */
function replaceYMap(yMap, obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;

  // Remove keys not in the new object
  const keysToDelete = [];
  yMap.forEach((_v, k) => {
    if (!(k in obj)) keysToDelete.push(k);
  });
  for (const k of keysToDelete) yMap.delete(k);

  // Set / recurse for all keys in the new object
  for (const [key, newVal] of Object.entries(obj)) {
    const curVal = yMap.get(key);
    _applyValue(yMap, key, curVal, newVal);
  }
}

/**
 * Full-replace a Y.Array from a plain array.  Clears and re-populates.
 *
 * @param {Y.Array} yArr   Existing Yjs array
 * @param {Array}   arr    Plain JS array (the complete new value)
 */
function replaceYArray(yArr, arr) {
  if (!Array.isArray(arr)) return;

  // Clear existing
  if (yArr.length > 0) yArr.delete(0, yArr.length);

  // Insert all new items
  const items = arr.map((v) => plainToYjs(v));
  if (items.length > 0) yArr.insert(0, items);
}

// ── internal ────────────────────────────────────────────────────────────

function _applyValue(yMap, key, curVal, newVal) {
  // null / undefined
  if (newVal === null || newVal === undefined) {
    if (curVal !== null && curVal !== undefined) {
      yMap.set(key, null);
    }
    return;
  }

  // Array
  if (Array.isArray(newVal)) {
    if (curVal instanceof Y.Array) {
      _patchArray(curVal, newVal);
    } else {
      yMap.set(key, plainToYjs(newVal));
    }
    return;
  }

  // Object
  if (typeof newVal === "object") {
    if (curVal instanceof Y.Map) {
      // Recurse — only touch changed leaves
      replaceYMap(curVal, newVal);
    } else {
      yMap.set(key, plainToYjs(newVal));
    }
    return;
  }

  // Primitive
  if (curVal !== newVal) {
    yMap.set(key, newVal);
  }
}

/**
 * Positional patch of a Y.Array from a plain array.
 * - Items at existing indices: compare and update if changed
 * - Extra items in new array: append
 * - Extra items in old array: delete from the end
 */
function _patchArray(yArr, newArr) {
  const oldLen = yArr.length;
  const newLen = newArr.length;

  // Update existing positions
  const minLen = Math.min(oldLen, newLen);
  for (let i = 0; i < minLen; i++) {
    const curItem = yArr.get(i);
    const newItem = newArr[i];

    // If both are objects, recurse into the existing Y.Map
    if (
      curItem instanceof Y.Map &&
      newItem && typeof newItem === "object" && !Array.isArray(newItem)
    ) {
      replaceYMap(curItem, newItem);
    } else if (
      curItem instanceof Y.Array &&
      Array.isArray(newItem)
    ) {
      _patchArray(curItem, newItem);
    } else if (!_deepEqual(yjsToPlain(curItem), newItem)) {
      // Shape mismatch or primitive change — replace in-place
      yArr.delete(i, 1);
      yArr.insert(i, [plainToYjs(newItem)]);
    }
    // else: identical, skip
  }

  // Append new items
  if (newLen > oldLen) {
    const toAdd = newArr.slice(oldLen).map((v) => plainToYjs(v));
    yArr.insert(oldLen, toAdd);
  }

  // Trim excess old items (delete from end so indices stay stable)
  if (oldLen > newLen) {
    yArr.delete(newLen, oldLen - newLen);
  }
}

/**
 * Simple deep equality for plain JS values (no Yjs types).
 * Used to skip no-op updates.
 */
function _deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;

  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => _deepEqual(v, b[i]));
  }

  if (typeof a === "object") {
    const aKeys = Object.keys(a);
    const bKeys = Object.keys(b);
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => _deepEqual(a[k], b[k]));
  }

  return false;
}

module.exports = {
  plainToYjs,
  yjsToPlain,
  applyPatchToYMap,
  replaceYMap,
  replaceYArray,
  patchArray: _patchArray,
};
