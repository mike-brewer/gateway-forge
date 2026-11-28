// src/main/services/typesService.js
const fs = require("fs");
const path = require("path");
const Y = require("yjs");
const { generateDefaultTypesObject } = require("../utils/helpers");

/**
 * Types CRDT store (offline-first) with:
 * - append-only update log
 * - optional snapshot+compaction
 * - collaboration-ready sync primitives:
 *    - getStateVector()
 *    - getStateAsUpdate([stateVector])
 *    - applyRemoteUpdate(update, originMeta)
 *    - onUpdate(subscribe) / onRemoteUpdate(subscribe)
 *
 * The Yjs doc holds a single top-level Y.Map "types" whose keys mirror the
 * types.json structure.  Reads materialise the Y.Map back into a plain object;
 * writes replace keys inside the map so Yjs can diff/merge them.
 */

const TYPES_FILE = "types.json";
const DEFAULT_COMPACT_AFTER_BYTES = 2 * 1024 * 1024; // 2 MB
const DEFAULT_COMPACT_MIN_INTERVAL_MS = 60 * 1000;

// ---- singleton state for current project ----
let current = {
  projectPath: null,
  doc: null,
  typesMap: null, // Y.Map("types")

  updateStream: null,

  // collaboration hooks
  updateSubscribers: new Set(),       // fn(updateUint8, meta) â€“ LOCAL updates
  remoteUpdateSubscribers: new Set(), // fn(updateUint8, meta) â€“ REMOTE updates

  // compaction bookkeeping
  updatesBytesSinceCompact: 0,
  lastCompactAt: 0,
};

// ---- helpers ----

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function isPlainObject(v) {
  return v && typeof v === "object" && !Array.isArray(v);
}

function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (isPlainObject(v) && isPlainObject(base[k])) out[k] = deepMerge(base[k], v);
    else out[k] = v;
  }
  return out;
}

function sanitizeTypes(maybeTypes) {
  const def = generateDefaultTypesObject();
  if (!isPlainObject(maybeTypes)) return def;
  const entity = isPlainObject(maybeTypes.entity) ? maybeTypes.entity : def.entity;
  const relation = isPlainObject(maybeTypes.relation) ? maybeTypes.relation : def.relation;
  return { ...def, ...maybeTypes, entity, relation };
}

// ---- CRDT file paths ----

function getCrdtDir(projectPath) {
  return path.join(projectPath, "crdt");
}

function getUpdatesFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "types.updates");
}

function getSnapshotFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "types.snapshot");
}

function getTypesJsonPath(projectPath) {
  return path.join(projectPath, TYPES_FILE);
}

// ---- update log (append-only) ----

function openUpdateLog(projectPath) {
  ensureDir(getCrdtDir(projectPath));
  current.updateStream = fs.createWriteStream(getUpdatesFile(projectPath), { flags: "a" });
  current.updateStream.on('error', (err) => {
    console.error('[TypesService] Update log stream error:', err.message);
    current.updateStream = null;
  });
}

function closeUpdateLog() {
  if (current.updateStream) {
    try { current.updateStream.end(); } catch {}
  }
  current.updateStream = null;
}

function appendUpdate(updateUint8) {
  if (!current.updateStream) return;
  const buf = Buffer.from(updateUint8);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(buf.length, 0);
  current.updateStream.write(len);
  current.updateStream.write(buf);
  current.updatesBytesSinceCompact += 4 + buf.length;
}

function hasUpdatesFile(projectPath) {
  const f = getUpdatesFile(projectPath);
  return fs.existsSync(f) && fs.statSync(f).size > 0;
}

function replayUpdates(projectPath) {
  const file = getUpdatesFile(projectPath);
  if (!fs.existsSync(file)) return;
  const buf = fs.readFileSync(file);
  let off = 0;
  while (off + 4 <= buf.length) {
    const len = buf.readUInt32LE(off);
    off += 4;
    if (off + len > buf.length) break;
    const upd = buf.subarray(off, off + len);
    off += len;
    Y.applyUpdate(current.doc, upd);
  }
}

// ---- snapshot / compaction ----

function hasSnapshotFile(projectPath) {
  const f = getSnapshotFile(projectPath);
  return fs.existsSync(f) && fs.statSync(f).size > 0;
}

function loadSnapshot(projectPath) {
  const f = getSnapshotFile(projectPath);
  if (!fs.existsSync(f)) return false;
  const buf = fs.readFileSync(f);
  if (!buf || !buf.length) return false;
  Y.applyUpdate(current.doc, buf);
  return true;
}

function writeSnapshot(projectPath) {
  ensureDir(getCrdtDir(projectPath));
  const f = getSnapshotFile(projectPath);
  const snap = Y.encodeStateAsUpdate(current.doc);
  fs.writeFileSync(f, Buffer.from(snap));
  return snap.length;
}

function compactIfNeeded() {
  if (!current.projectPath || !current.doc) return;
  const now = Date.now();
  if (current.updatesBytesSinceCompact < DEFAULT_COMPACT_AFTER_BYTES) return;
  if (now - current.lastCompactAt < DEFAULT_COMPACT_MIN_INTERVAL_MS) return;

  try {
    writeSnapshot(current.projectPath);

    const updatesFile = getUpdatesFile(current.projectPath);
    closeUpdateLog();
    try {
      if (fs.existsSync(updatesFile)) {
        try { fs.renameSync(updatesFile, updatesFile + ".bak"); } catch {}
      }
      fs.writeFileSync(updatesFile, Buffer.alloc(0));
    } finally {
      openUpdateLog(current.projectPath);
    }

    current.updatesBytesSinceCompact = 0;
    current.lastCompactAt = now;
  } catch (e) {
    console.error('[TypesService] compactIfNeeded failed:', e.message);
  }
}

// ---- Y.Map <-> plain-object conversion ----

/**
 * Recursively convert a plain JS object into nested Y.Maps inside a
 * transaction.  Primitive values (string, number, boolean, null) become
 * direct entries; sub-objects become nested Y.Maps.
 */
function setYMapFromObject(yMap, obj) {
  // Remove keys no longer present
  for (const key of yMap.keys()) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) {
      yMap.delete(key);
    }
  }

  for (const [key, value] of Object.entries(obj)) {
    if (isPlainObject(value)) {
      let child = yMap.get(key);
      if (!(child instanceof Y.Map)) {
        child = new Y.Map();
        yMap.set(key, child);
      }
      setYMapFromObject(child, value);
    } else {
      // primitives & arrays (arrays stored as JSON strings to keep it simple)
      const stored = Array.isArray(value) ? JSON.stringify(value) : value;
      if (yMap.get(key) !== stored) {
        yMap.set(key, stored);
      }
    }
  }
}

/**
 * Materialise a Y.Map back into a plain JS object.
 */
function yMapToObject(yMap) {
  if (!yMap || typeof yMap.keys !== "function") return {};
  const out = {};
  for (const key of yMap.keys()) {
    const v = yMap.get(key);
    if (v instanceof Y.Map) {
      out[key] = yMapToObject(v);
    } else {
      out[key] = v;
    }
  }
  return out;
}

// ---- broadcast helpers ----

function broadcastLocalUpdate(updateUint8, meta) {
  for (const fn of current.updateSubscribers) {
    try { fn(updateUint8, meta); } catch {}
  }
}

function broadcastRemoteUpdate(updateUint8, meta) {
  for (const fn of current.remoteUpdateSubscribers) {
    try { fn(updateUint8, meta); } catch {}
  }
}

// ---- collaboration primitives ----

/**
 * Subscribe to LOCAL updates (for the collab relay layer).
 * Returns an unsubscribe function.
 */
function onUpdate(handler) {
  if (typeof handler !== "function") throw new Error("onUpdate: handler must be a function");
  current.updateSubscribers.add(handler);
  return () => current.updateSubscribers.delete(handler);
}

/**
 * Subscribe to REMOTE updates (for renderer sync).
 * Returns an unsubscribe function.
 */
function onRemoteUpdate(handler) {
  if (typeof handler !== "function") throw new Error("onRemoteUpdate: handler must be a function");
  current.remoteUpdateSubscribers.add(handler);
  return () => current.remoteUpdateSubscribers.delete(handler);
}

function getStateVector() {
  requireReady();
  return Y.encodeStateVector(current.doc);
}

function getStateAsUpdate(stateVector) {
  requireReady();
  if (stateVector) return Y.encodeStateAsUpdate(current.doc, stateVector);
  return Y.encodeStateAsUpdate(current.doc);
}

/**
 * Apply an update received from the network.
 */
function applyRemoteUpdate(updateUint8, originMeta) {
  requireReady();
  const update = updateUint8 instanceof Uint8Array ? updateUint8 : new Uint8Array(updateUint8);

  current.doc.transact(() => {
    Y.applyUpdate(current.doc, update);
  }, { remote: true, ...(originMeta || {}) });

  // Broadcast to remote-update subscribers (renderer sync)
  broadcastRemoteUpdate(update, { ...originMeta, remote: true });

  return { ok: true };
}

// ---- types.json persistence (convenience flat-file mirror) ----

function writeTypesJson() {
  if (!current.projectPath || !current.typesMap) return;
  try {
    const obj = sanitizeTypes(yMapToObject(current.typesMap));
    const file = getTypesJsonPath(current.projectPath);
    const tmp = file + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
    fs.renameSync(tmp, file);
  } catch (e) {
    console.error("typesService writeTypesJson failed:", e?.message || e);
  }
}

// ---- init / destroy ----

function requireReady() {
  if (!current.doc || !current.typesMap) {
    throw new Error("typesService not initialized for current project");
  }
}

function requireCanEdit() {
  return;
}

/**
 * Seed the CRDT from the existing types.json if there is no snapshot/updates yet.
 */
function seedFromJsonIfNeeded(projectPath) {
  if (hasSnapshotFile(projectPath) || hasUpdatesFile(projectPath)) return false;

  const file = getTypesJsonPath(projectPath);
  let obj;

  if (fs.existsSync(file)) {
    try {
      obj = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      obj = null;
    }
  }

  obj = sanitizeTypes(obj || {});

  current.doc.transact(() => {
    setYMapFromObject(current.typesMap, obj);
  }, { seed: true });

  // Persist an initial snapshot so future loads skip seeding
  writeSnapshot(projectPath);

  return true;
}

function init(projectPath, { skipSeed = false } = {}) {
  if (!projectPath) throw new Error("typesService.init: projectPath is required");

  // Already initialised for this project â€” no-op
  if (current.projectPath === projectPath && current.doc && current.typesMap) {
    return { ok: true, already: true };
  }

  // Switching projects â€” teardown previous (skip if already torn down)
  if (current.doc) {
    destroy();
  }

  current.projectPath = projectPath;
  current.doc = new Y.Doc();
  current.typesMap = current.doc.getMap("types");

  // Load persisted CRDT state
  if (hasSnapshotFile(projectPath)) {
    loadSnapshot(projectPath);
  }
  if (hasUpdatesFile(projectPath)) {
    replayUpdates(projectPath);
  }

  openUpdateLog(projectPath);

  // Skip seed during resetCrdtDocs â€” server will push fresh state
  if (!skipSeed) {
    seedFromJsonIfNeeded(projectPath);
  } else {
  }

  // Wire doc.on('update') for persistence + broadcasting
  current.doc.on("update", (update, origin) => {
    appendUpdate(update);
    compactIfNeeded();

    const isRemote = origin && typeof origin === "object" && origin.remote === true;
    const isSeed = origin && typeof origin === "object" && origin.seed === true;
    if (!isRemote && !isSeed) {
      broadcastLocalUpdate(update, { projectPath: current.projectPath });
    }
  });

  // Mirror types.json whenever the Y.Map changes (for human readability)
  current.typesMap.observeDeep(() => {
    writeTypesJson();
  });
  return { ok: true };
}

function destroy({ preserveSubscribers = false } = {}) {
  closeUpdateLog();

  if (current.doc) {
    try { current.doc.destroy(); } catch {}
  }

  current.projectPath = null;
  current.doc = null;
  current.typesMap = null;

  if (!preserveSubscribers) {
    current.updateSubscribers.clear();
    current.remoteUpdateSubscribers.clear();
  }

  current.updatesBytesSinceCompact = 0;
  current.lastCompactAt = 0;

  return { ok: true };
}

// ---- public read/write API (keeps the same interface for IPC callers) ----

function loadTypes(projectPath) {
  if (!projectPath) throw new Error("loadTypes: projectPath is required");

  // Ensure initialised
  if (current.projectPath !== projectPath || !current.doc) {
    init(projectPath);
  }

  return sanitizeTypes(yMapToObject(current.typesMap));
}

function saveTypes(projectPath, nextTypes) {
  requireCanEdit();
  if (!projectPath) throw new Error("saveTypes: projectPath is required");

  // Ensure initialised
  if (current.projectPath !== projectPath || !current.doc) {
    init(projectPath);
  }

  const obj = sanitizeTypes(nextTypes);

  current.doc.transact(() => {
    setYMapFromObject(current.typesMap, obj);
  }, { local: true });

  return sanitizeTypes(yMapToObject(current.typesMap));
}

function updateTypes(projectPath, patch) {
  requireCanEdit();
  if (!projectPath) throw new Error("updateTypes: projectPath is required");
  if (!isPlainObject(patch)) throw new Error("updateTypes: patch must be an object");

  const cur = loadTypes(projectPath);
  const merged = deepMerge(cur, patch);
  return saveTypes(projectPath, merged);
}

function resetTypes(projectPath) {
  requireCanEdit();
  if (!projectPath) throw new Error("resetTypes: projectPath is required");
  const def = generateDefaultTypesObject();
  return saveTypes(projectPath, def);
}

function clearCache(projectPath) {
  // With CRDT there is no separate cache to clear.
  // For compatibility, this is a no-op.
  return true;
}

module.exports = {
  // lifecycle
  init,
  destroy,

  // read/write (same interface as before)
  loadTypes,
  saveTypes,
  updateTypes,
  resetTypes,
  clearCache,

  // collaboration primitives
  onUpdate,
  onRemoteUpdate,
  getStateVector,
  getStateAsUpdate,
  applyRemoteUpdate,
};
