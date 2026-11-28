// src/main/services/relationsService.js
const fs = require("fs");
const path = require("path");
const Y = require("yjs");
const { plainToYjs, yjsToPlain, applyPatchToYMap } = require("../utils/yjsHelpers");

/**
 * Relations CRDT store (offline-first) with:
 * - append-only update log
 * - optional snapshot+compaction
 * - SQLite flush of dirty IDs (when projectService/db is available)
 * - collaboration-ready sync primitives:
 *    - getStateVector()
 *    - getStateAsUpdate([stateVector])
 *    - applyRemoteUpdate(update, originMeta)
 *    - onUpdate(subscribe)
 *
 * init(projectService, projPath):
 * - projPath optional override (keeps your UI-lag workaround)
 * - projectService optional; if missing we initialize CRDT for reads,
 *   but skip DB seeding + DB flush until a projectService/db is attached.
 */

const DEFAULT_FLUSH_MS = 300;
const DEFAULT_COMPACT_AFTER_BYTES = 8 * 1024 * 1024; // 8MB of updates (tune later)
const DEFAULT_COMPACT_MIN_INTERVAL_MS = 60 * 1000;   // at most once per minute (tune later)

let current = {
  projectPath: null,
  projectService: null,

  doc: null,
  relationsMap: null,

  updateStream: null,
  flushTimer: null,
  dirtyIds: new Set(),

  // collaboration hooks
  updateSubscribers: new Set(), // fn(updateUint8, meta) => void
  remoteUpdateSubscribers: new Set(), // fn(updateUint8, meta) => void

  // compaction
  updatesBytesSinceCompact: 0,
  lastCompactAt: 0,
};

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function safeJsonParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}

function safeJsonStringify(obj) {
  try { return JSON.stringify(obj || {}); } catch { return "{}"; }
}

function getCrdtDir(projectPath) {
  return path.join(projectPath, "crdt");
}

function getUpdatesFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "relations.updates");
}

function getSnapshotFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "relations.snapshot");
}

function requireReady() {
  if (!current.doc || !current.relationsMap) {
    throw new Error("relationsService not initialized for current project");
  }
}

function requireCanEdit() {
  return;
}

function requireProject(projectService) {
  const cur = projectService?.getCurrentProject?.();
  if (!cur?.projectPath) return {};
  return cur || {};
}

function resolveProjectPath(projectService, projPath) {
  if (projPath) return projPath;
  const { projectPath } = requireProject(projectService);
  return projectPath || null;
}

// -------------------- Update log --------------------

// Append-only updates file: [uint32LE length][bytes...]
function openUpdateLog(projectPath) {
  ensureDir(getCrdtDir(projectPath));
  current.updateStream = fs.createWriteStream(getUpdatesFile(projectPath), { flags: "a" });
  current.updateStream.on('error', (err) => {
    console.error('[RelationsService] Update log stream error:', err.message);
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

  // track for compaction
  current.updatesBytesSinceCompact += 4 + buf.length;
}

function hasUpdatesFile(projectPath) {
  const file = getUpdatesFile(projectPath);
  return fs.existsSync(file) && fs.statSync(file).size > 0;
}

function replayUpdates(projectPath) {
  const file = getUpdatesFile(projectPath);
  if (!fs.existsSync(file)) return;

  const buf = fs.readFileSync(file);
  let off = 0;

  while (off + 4 <= buf.length) {
    const len = buf.readUInt32LE(off);
    off += 4;
    if (off + len > buf.length) {
      // M-3 fix: warn about truncated update log (power cut mid-write).
      console.warn(
        `[RelationsService] replayUpdates: truncated frame at byte ${off - 4} ` +
        `(claimed len=${len}, remaining=${buf.length - off}). Data from here is lost.`
      );
      try {
        const corrupt = file + `.corrupt.${Date.now()}`;
        fs.renameSync(file, corrupt);
        console.warn(`[RelationsService] Renamed corrupt update log to ${path.basename(corrupt)}`);
      } catch {}
      break;
    }

    const upd = buf.subarray(off, off + len);
    off += len;

    // Replay occurs before we attach doc.on('update'), so no echo risk.
    Y.applyUpdate(current.doc, upd);
  }
}

// -------------------- Snapshot / compaction --------------------

function hasSnapshotFile(projectPath) {
  const f = getSnapshotFile(projectPath);
  return fs.existsSync(f) && fs.statSync(f).size > 0;
}

function loadSnapshot(projectPath) {
  const f = getSnapshotFile(projectPath);
  if (!fs.existsSync(f)) return false;
  const buf = fs.readFileSync(f);
  if (!buf || !buf.length) return false;

  try {
    Y.applyUpdate(current.doc, buf);
    return true;
  } catch (e) {
    console.error("[RelationsService] Corrupt snapshot file, deleting and falling back to update log:", e.message);
    try { fs.unlinkSync(f); } catch {}
    return false;
  }
}

function writeSnapshot(projectPath) {
  ensureDir(getCrdtDir(projectPath));
  const f = getSnapshotFile(projectPath);
  const tmp = f + ".tmp";
  const snap = Y.encodeStateAsUpdate(current.doc);
  fs.writeFileSync(tmp, Buffer.from(snap));
  fs.renameSync(tmp, f);
  return snap.length;
}

function compactIfNeeded() {
  if (!current.projectPath || !current.doc) return;

  const now = Date.now();
  if (current.updatesBytesSinceCompact < DEFAULT_COMPACT_AFTER_BYTES) return;
  if (now - current.lastCompactAt < DEFAULT_COMPACT_MIN_INTERVAL_MS) return;

  try {
    // 1) snapshot
    writeSnapshot(current.projectPath);

    // 2) rotate updates
    const updatesFile = getUpdatesFile(current.projectPath);
    const bakFile = updatesFile + ".bak";

    closeUpdateLog();

    try {
      if (fs.existsSync(updatesFile)) {
        try { fs.renameSync(updatesFile, bakFile); } catch {}
      }
      fs.writeFileSync(updatesFile, Buffer.alloc(0));
    } finally {
      openUpdateLog(current.projectPath);
    }

    current.updatesBytesSinceCompact = 0;
    current.lastCompactAt = now;
  } catch (e) {
    console.error('[RelationsService] compactIfNeeded failed:', e.message);
  }
}

// -------------------- DB seed/flush --------------------

function scheduleFlush(projectService) {
  if (current.flushTimer) return;
  current.flushTimer = setTimeout(() => {
    current.flushTimer = null;
    flushDirtyToDb(projectService);
  }, DEFAULT_FLUSH_MS);
}

function flushDirtyToDb(projectService) {
  const ps = projectService || current.projectService;
  const { db, projectPath } = requireProject(ps);

  if (!db || !projectPath) return { ok: true, flushed: 0, skipped: "no-db" };

  const ids = Array.from(current.dirtyIds);
  current.dirtyIds.clear();
  if (!ids.length) return { ok: true, flushed: 0 };

  const upsert = db.prepare(`
    INSERT INTO relations (id, source, target, bidirectional, type, subtype, data, created_at, updated_at, deleted_at)
    VALUES (@id, @source, @target, @bidirectional, @type, @subtype, @data, @created_at, @updated_at, @deleted_at)
    ON CONFLICT(id) DO UPDATE SET
      source=excluded.source,
      target=excluded.target,
      bidirectional=excluded.bidirectional,
      type=excluded.type,
      subtype=excluded.subtype,
      data=excluded.data,
      updated_at=excluded.updated_at,
      deleted_at=excluded.deleted_at
  `);

  const tx = db.transaction((rows) => {
    for (const row of rows) upsert.run(row);
  });

  const rows = ids
    .map((id) => {
      const y = current.relationsMap.get(id);
      if (!y) return null;

      return {
        id,
        source: y.get("source") || "",
        target: y.get("target") || "",
        bidirectional: Number(y.get("bidirectional") || 0),
        type: y.get("type") || "",
        subtype: y.get("subtype") ?? null,
        data: (() => {
          const raw = y.get("data");
          if (raw instanceof Y.Map) return safeJsonStringify(yjsToPlain(raw));
          return raw || "{}";
        })(),
        created_at: Number(y.get("created_at") || Date.now()),
        updated_at: Number(y.get("updated_at") || Date.now()),
        deleted_at: y.get("deleted_at") == null ? null : Number(y.get("deleted_at")),
      };
    })
    .filter(Boolean);

  if (rows.length) tx(rows);

  return { ok: true, flushed: rows.length };
}

function seedFromDbIfNeeded(projectService) {
  const ps = projectService || current.projectService;
  const { projectPath, db } = requireProject(ps);

  if (!projectPath || !db) return { ok: true, seeded: 0, skipped: "no-db" };

  // If CRDT already has persisted data, do not seed
  if (hasSnapshotFile(projectPath) || hasUpdatesFile(projectPath)) return { ok: true, seeded: 0, already: true };

  const rows = db.prepare(`
    SELECT id, source, target, bidirectional, type, subtype, data, created_at, updated_at, deleted_at
    FROM relations
  `).all();

  if (!rows.length) return { ok: true, seeded: 0 };

  current.doc.transact(() => {
    for (const r of rows) {
      const y = new Y.Map();
      y.set("id", r.id);
      y.set("source", r.source || "");
      y.set("target", r.target || "");
      y.set("bidirectional", Number(r.bidirectional || 0));
      y.set("type", r.type || "");
      y.set("subtype", r.subtype ?? null);
      y.set("data", plainToYjs(safeJsonParse(r.data) || {}));
      y.set("created_at", Number(r.created_at || Date.now()));
      y.set("updated_at", Number(r.updated_at || Date.now()));
      y.set("deleted_at", r.deleted_at == null ? null : Number(r.deleted_at));
      current.relationsMap.set(r.id, y);
    }
  }, { seed: true });

  // Persist a snapshot so future loads don't need DB seeding
  writeSnapshot(projectPath);

  return { ok: true, seeded: rows.length };
}

// -------------------- Collaboration primitives --------------------

function broadcastLocalUpdate(updateUint8, meta) {
  if (!current.updateSubscribers.size) return;
  for (const fn of current.updateSubscribers) {
    try { fn(updateUint8, meta); } catch {}
  }
}

function broadcastRemoteUpdate(updateUint8, meta) {
  if (!current.remoteUpdateSubscribers.size) {
    return;
  }
  for (const fn of current.remoteUpdateSubscribers) {
    try {
      fn(updateUint8, meta);
    } catch (e) {
      console.error("[RelationsService] broadcastRemoteUpdate: subscriber error:", e);
    }
  }
}

function onUpdate(handler) {
  if (typeof handler !== "function") throw new Error("onUpdate: handler must be a function");
  current.updateSubscribers.add(handler);
  return () => current.updateSubscribers.delete(handler);
}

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

function applyRemoteUpdate(updateUint8, originMeta) {
  requireReady();
  const update = updateUint8 instanceof Uint8Array ? updateUint8 : new Uint8Array(updateUint8);
  current.doc.transact(() => {
    Y.applyUpdate(current.doc, update);
  }, { remote: true, ...(originMeta || {}) });
  // Broadcast to remote update subscribers for renderer sync
  broadcastRemoteUpdate(update, { ...originMeta, remote: true });
  return { ok: true };
}

// -------------------- Legacy migration --------------------

function _migrateLegacyRelationData() {
  if (!current.relationsMap) return;

  let migrated = 0;
  current.doc.transact(() => {
    current.relationsMap.forEach((y, _id) => {
      if (!y || !(y instanceof Y.Map)) return;
      const raw = y.get("data");
      if (typeof raw === "string") {
        const parsed = safeJsonParse(raw) || {};
        y.set("data", plainToYjs(parsed));
        migrated++;
      }
    });
  }, { seed: true });

  if (migrated > 0) {
    if (current.projectPath) {
      writeSnapshot(current.projectPath);
    }
  }
}

// -------------------- Init / destroy --------------------

function init(projectService, projPath, { skipSeed = false } = {}) {
  const projectPath = resolveProjectPath(projectService, projPath);

  if (!projectPath) {
    throw new Error("relationsService.init: projectPath is required (either via projectService or projPath)");
  }

  // If already initialized for this exact project, just attach projectService if provided
  if (current.projectPath === projectPath && current.doc && current.relationsMap) {
    if (projectService) current.projectService = projectService;
    return { ok: true, already: true };
  }

  if (current.doc) {
    destroy();
  }

  current.projectPath = projectPath;
  current.projectService = projectService || null;

  current.doc = new Y.Doc();
  current.relationsMap = current.doc.getMap("relations");

  // Load persisted state in this order:
  // 1) snapshot (if any)
  // 2) update log replay (if any)
  if (hasSnapshotFile(projectPath)) {
    loadSnapshot(projectPath);
  }
  if (hasUpdatesFile(projectPath)) {
    replayUpdates(projectPath);
  }

  openUpdateLog(projectPath);

  // Skip seed during resetCrdtDocs â€” server will push fresh state
  if (!skipSeed) {
    seedFromDbIfNeeded(projectService);
  } else {
  }

  // â”€â”€ Migrate legacy JSON-string 'data' fields to nested Y.Map â”€â”€
  _migrateLegacyRelationData();

  // Persist future updates; broadcast local-only
  current.doc.on("update", (update, origin) => {
    appendUpdate(update);
    compactIfNeeded();

    const isRemote = origin && typeof origin === "object" && origin.remote === true;
    const isSeed = origin && typeof origin === "object" && origin.seed === true;

    if (!isRemote && !isSeed) {
      broadcastLocalUpdate(update, { projectPath: current.projectPath });
    }
  });

  current.relationsMap.observeDeep((events) => {
    for (const ev of events) {
      // Walk up the Yjs parent chain to find the relation-level Y.Map with "id"
      let t = ev.target;
      while (t) {
        if (t instanceof Y.Map && t.get("id")) {
          current.dirtyIds.add(t.get("id"));
          break;
        }
        t = t.parent;
      }
    }
    scheduleFlush(projectService);
  });

  return { ok: true };
}

function attachProjectService(projectService) {
  if (!projectService) return { ok: false, error: "projectService required" };
  current.projectService = projectService;
  return { ok: true };
}

function destroy({ preserveSubscribers = false } = {}) {
  if (current.flushTimer) clearTimeout(current.flushTimer);
  current.flushTimer = null;
  current.dirtyIds.clear();

  closeUpdateLog();

  if (current.doc) {
    try { current.doc.destroy(); } catch {}
  }

  current.projectPath = null;
  current.projectService = null;
  current.doc = null;
  current.relationsMap = null;

  if (!preserveSubscribers) {
    current.updateSubscribers.clear();
    current.remoteUpdateSubscribers.clear();
  }

  current.updatesBytesSinceCompact = 0;
  current.lastCompactAt = 0;

  return { ok: true };
}

// -------------------- Relation operations --------------------

function getRelation(id) {
  requireReady();
  const y = current.relationsMap.get(id);
  if (!y) return null;

  return {
    id: y.get("id"),
    source: y.get("source"),
    target: y.get("target"),
    bidirectional: Number(y.get("bidirectional") || 0),
    type: y.get("type"),
    subtype: y.get("subtype"),
    data: (() => {
      const raw = y.get("data");
      if (raw instanceof Y.Map) return yjsToPlain(raw);
      return safeJsonParse(raw) || {};
    })(),
    created_at: Number(y.get("created_at") || 0),
    updated_at: Number(y.get("updated_at") || 0),
    deleted_at: y.get("deleted_at") == null ? null : Number(y.get("deleted_at")),
  };
}

/**
 * params: { source, target, type, subtype, includeDeleted, limit, offset }
 */
function getAllRelations(projectPath, params) {
  if (projectPath !== current?.projectPath) {
    init(null, projectPath);
  }
  requireReady();

  const p = params || {};
  const source = p.source || null;
  const target = p.target || null;
  const type = p.type || null;
  const subtype = p.subtype || null;
  const includeDeleted = !!p.includeDeleted;
  const limit = typeof p.limit === "number" ? p.limit : null;
  const offset = typeof p.offset === "number" ? p.offset : 0;

  let out = [];
  current.relationsMap.forEach((_v, id) => {
    const r = getRelation(id);
    if (!r) return;

    if (!includeDeleted && r.deleted_at != null) return;
    if (source && r.source !== source) return;
    if (target && r.target !== target) return;
    if (type && r.type !== type) return;
    if (subtype && r.subtype !== subtype) return;

    out.push(r);
  });

  out.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));

  if (offset) out = out.slice(offset);
  if (limit != null) out = out.slice(0, limit);

  return out;
}

function createRelation(projectService, rel) {
  requireReady();
  requireCanEdit();
  if (!rel || typeof rel !== "object") throw new Error("createRelation: rel must be an object");
  if (!rel.id) throw new Error("createRelation: rel.id required");
  if (!rel.source) throw new Error("createRelation: rel.source required");
  if (!rel.target) throw new Error("createRelation: rel.target required");

  if (projectService) current.projectService = projectService;

  const now = Date.now();

  current.doc.transact(() => {
    const y = new Y.Map();
    y.set("id", rel.id);
    y.set("source", rel.source);
    y.set("target", rel.target);
    y.set("bidirectional", Number(rel.bidirectional || 0));
    y.set("type", rel.type || "relation");
    y.set("subtype", rel.subtype ?? null);
    y.set("data", plainToYjs(rel.data || {}));
    y.set("created_at", rel.created_at || now);
    y.set("updated_at", now);
    y.set("deleted_at", null);
    current.relationsMap.set(rel.id, y);
  }, { local: true });

  current.dirtyIds.add(rel.id);
  scheduleFlush(projectService);

  return getRelation(rel.id);
}

/**
 * patch: { source?, target?, bidirectional?, type?, subtype?, data?, deleted_at? }
 */
function updateRelation(projectService, id, patch) {
  requireReady();
  requireCanEdit();
  const y = current.relationsMap.get(id);
  if (!y) return null;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  const p = patch || {};

  current.doc.transact(() => {
    if (p.source != null) y.set("source", p.source);
    if (p.target != null) y.set("target", p.target);
    if (p.bidirectional !== undefined) y.set("bidirectional", Number(p.bidirectional || 0));
    if (p.type != null) y.set("type", p.type);
    if (p.subtype !== undefined) y.set("subtype", p.subtype);

    if (p.data != null) {
      const curData = y.get("data");
      if (curData instanceof Y.Map) {
        applyPatchToYMap(curData, p.data);
      } else {
        const cur = safeJsonParse(curData) || {};
        const next = { ...cur, ...p.data };
        y.set("data", plainToYjs(next));
      }
    }

    if (p.deleted_at !== undefined) {
      y.set("deleted_at", p.deleted_at);
    }

    y.set("updated_at", now);
  }, { local: true });

  current.dirtyIds.add(id);
  scheduleFlush(projectService);

  return getRelation(id);
}

function deleteRelations(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return 0;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  let deletedCount = 0;

  current.doc.transact(() => {
    for (const id of ids) {
      const y = current.relationsMap.get(id);
      if (y && y.get("deleted_at") == null) {
        y.set("deleted_at", now);
        y.set("updated_at", now);
        current.dirtyIds.add(id);
        deletedCount += 1;
      }
    }
  }, { local: true });

  if (deletedCount > 0) scheduleFlush(projectService);
  return deletedCount;
}

/**
 * Restore (un-soft-delete) multiple relations in a single Yjs transaction.
 * Sets deleted_at = null and updated_at = now for each id.
 * Returns the count of actually restored relations.
 */
function restoreRelations(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return 0;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  let restoredCount = 0;

  current.doc.transact(() => {
    for (const id of ids) {
      const y = current.relationsMap.get(id);
      if (y && y.get("deleted_at") != null) {
        y.set("deleted_at", null);
        y.set("updated_at", now);
        current.dirtyIds.add(id);
        restoredCount += 1;
      }
    }
  }, { local: true });

  if (restoredCount > 0) {
    scheduleFlush(projectService);
  }

  return restoredCount;
}

function hardDeleteRelations(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return { ok: false, error: "ids array required" };

  if (projectService) current.projectService = projectService;

  const ps = projectService || current.projectService;
  const { db } = requireProject(ps);

  for (const id of ids) current.dirtyIds.delete(id);

  current.doc.transact(() => {
    for (const id of ids) current.relationsMap.delete(id);
  }, { local: true, hardDelete: true });

  if (db) {
    const del = db.prepare(`DELETE FROM relations WHERE id = ?`);
    const tx = db.transaction((idList) => {
      for (const id of idList) del.run(id);
    });
    tx(ids);
  }

  return { ok: true };
}

function flushNow(projectService) {
  requireReady();
  if (projectService) current.projectService = projectService;

  if (current.flushTimer) {
    clearTimeout(current.flushTimer);
    current.flushTimer = null;
  }
  return flushDirtyToDb(projectService);
}

function compactNow() {
  requireReady();
  current.updatesBytesSinceCompact = DEFAULT_COMPACT_AFTER_BYTES;
  compactIfNeeded();
  return { ok: true };
}

module.exports = {
  // lifecycle
  init,
  destroy,
  attachProjectService,

  // read
  getRelation,
  getAllRelations,

  // write
  createRelation,
  updateRelation,
  deleteRelations,
  restoreRelations,
  hardDeleteRelations,

  // persistence helpers
  flushNow,
  compactNow,

  // collaboration primitives
  onUpdate,
  onRemoteUpdate,
  getStateVector,
  getStateAsUpdate,
  applyRemoteUpdate,
};
