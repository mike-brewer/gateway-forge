// src/main/services/entitiesService.js
const fs = require("fs");
const path = require("path");
const Y = require("yjs");
const { plainToYjs, yjsToPlain, applyPatchToYMap } = require("../utils/yjsHelpers");
const RelationsService = require("./relationsService");

/**
 * Entities CRDT store (offline-first) with:
 * - append-only update log
 * - optional snapshot+compaction
 * - SQLite flush of dirty IDs (when projectService/db is available)
 * - collaboration-ready sync primitives:
 *    - getStateVector()
 *    - getStateAsUpdate([stateVector])
 *    - applyRemoteUpdate(update, originMeta)
 *    - onUpdate(subscribe)
 *
 * Notes on init(projectService, projPath):
 * - projPath is optional override (keeps your current behavior to avoid UI lag).
 * - projectService is optional; if missing, we still initialize CRDT for reads,
 *   but we skip DB seeding and DB flush until a projectService/db is provided later.
 */

const DEFAULT_FLUSH_MS = 300;
const DEFAULT_COMPACT_AFTER_BYTES = 2 * 1024 * 1024; // 2MB of updates
const DEFAULT_COMPACT_MIN_INTERVAL_MS = 60 * 1000;   // at most once per minute (tune later)

// In-memory singleton for "current project" entities doc
let current = {
  projectPath: null,
  projectService: null, // last known projectService for this project (optional)
  doc: null,
  entitiesMap: null,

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
  return path.join(getCrdtDir(projectPath), "entities.updates");
}

function getSnapshotFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "entities.snapshot");
}

function requireReady() {
  if (!current.doc || !current.entitiesMap) {
    throw new Error("entitiesService not initialized for current project");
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

/**
 * Resolve the projectPath for init calls.
 * - If projPath provided, it wins (your current design).
 * - Else pull from projectService.getCurrentProject().
 */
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
    // A stream error (disk full, permissions lost, etc.) must be handled to avoid
    // crashing the main process via an unhandled emitter error in Node >=15.
    console.error('[EntitiesService] Update log stream error:', err.message);
    current.updateStream = null; // stop further writes; compaction will retry on next open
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
      // M-3 fix: warn about truncated update log so silent data loss is visible.
      // This happens after a power cut mid-write. Rename the corrupt file so the
      // next compaction starts clean rather than replaying the bad frame repeatedly.
      console.warn(
        `[EntitiesService] replayUpdates: truncated frame at byte ${off - 4} ` +
        `(claimed len=${len}, remaining=${buf.length - off}). Data from here is lost.`
      );
      try {
        const corrupt = file + `.corrupt.${Date.now()}`;
        fs.renameSync(file, corrupt);
        console.warn(`[EntitiesService] Renamed corrupt update log to ${path.basename(corrupt)}`);
      } catch {}
      break;
    }

    const upd = buf.subarray(off, off + len);
    off += len;

    // Treat as "remote" origin so we don't broadcast during replay
    // (still appends? no, because replay happens before we attach doc.on('update'))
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
    // apply snapshot as an update
    Y.applyUpdate(current.doc, buf);
    return true;
  } catch (e) {
    console.error("[EntitiesService] Corrupt snapshot file, deleting and falling back to update log:", e.message);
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

/**
 * Compact strategy:
 * - Write snapshot
 * - Rotate updates file (replace with empty)
 * - Keep streams consistent
 */
function compactIfNeeded() {
  // only compact if initialized and we have a path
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
        // best-effort backup; if it fails, we still try to truncate
        try { fs.renameSync(updatesFile, bakFile); } catch {}
      }
      fs.writeFileSync(updatesFile, Buffer.alloc(0));
    } finally {
      openUpdateLog(current.projectPath);
    }

    current.updatesBytesSinceCompact = 0;
    current.lastCompactAt = now;
  } catch (e) {
    // If compaction fails, we just keep going with the log.
    // (Never crash the app for this.)
    console.error('[EntitiesService] compactIfNeeded failed:', e.message);
  }
}

// -------------------- DB seed/flush --------------------

function scheduleFlush(projectService) {
  // Always flush dirty IDs to the DB (even in-memory) so reads return
  // up-to-date data. canStoreLocally only gates CRDT file persistence.
  if (current.flushTimer) return;
  current.flushTimer = setTimeout(() => {
    current.flushTimer = null;
    flushDirtyToDb(projectService);
  }, DEFAULT_FLUSH_MS);
}

function flushDirtyToDb(projectService) {
  // prefer the explicit passed projectService, else last attached
  const ps = projectService || current.projectService;
  const { db, projectPath } = requireProject(ps);

  // If we don't have a DB yet (e.g., init was called with projPath only), skip.
  if (!db || !projectPath) return { ok: true, flushed: 0, skipped: "no-db" };

  const ids = Array.from(current.dirtyIds);
  current.dirtyIds.clear();
  if (!ids.length) return { ok: true, flushed: 0 };

  const upsert = db.prepare(`
    INSERT INTO entities (id, name, type, subtype, data, created_at, updated_at, deleted_at)
    VALUES (@id, @name, @type, @subtype, @data, @created_at, @updated_at, @deleted_at)
    ON CONFLICT(id) DO UPDATE SET
      name=excluded.name,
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
      const y = current.entitiesMap.get(id);
      if (!y) return null;

      // data may be nested Y.Map or legacy JSON string
      const rawData = y.get("data");
      let dataStr;
      if (rawData instanceof Y.Map) {
        dataStr = safeJsonStringify(yjsToPlain(rawData));
      } else {
        dataStr = rawData || "{}";
      }

      return {
        id,
        name: y.get("name") || "",
        type: y.get("type") || "",
        subtype: y.get("subtype") ?? null,
        data: dataStr,
        created_at: Number(y.get("created_at") || Date.now()),
        updated_at: Number(y.get("updated_at") || Date.now()),
        deleted_at: y.get("deleted_at") == null ? null : Number(y.get("deleted_at")),
      };
    })
    .filter(Boolean);

  if (rows.length) tx(rows);

  return { ok: true, flushed: rows.length };
}

// Seed CRDT doc from DB only if no snapshot and no updates exist yet.
function seedFromDbIfNeeded(projectService) {
  const ps = projectService || current.projectService;
  const { projectPath, db } = requireProject(ps);

  if (!projectPath || !db) return { ok: true, seeded: 0, skipped: "no-db" };

  // If CRDT already has persisted data, do not seed
  if (hasSnapshotFile(projectPath) || hasUpdatesFile(projectPath)) return { ok: true, seeded: 0, already: true };

  const rows = db.prepare(`
    SELECT id, name, type, subtype, data, created_at, updated_at, deleted_at
    FROM entities
  `).all();

  if (!rows.length) return { ok: true, seeded: 0 };

  current.doc.transact(() => {
    for (const r of rows) {
      const y = new Y.Map();
      y.set("id", r.id);
      y.set("name", r.name || "");
      y.set("type", r.type || "");
      y.set("subtype", r.subtype ?? null);
      y.set("data", plainToYjs(safeJsonParse(r.data) || {}));
      y.set("created_at", Number(r.created_at || Date.now()));
      y.set("updated_at", Number(r.updated_at || Date.now()));
      y.set("deleted_at", r.deleted_at == null ? null : Number(r.deleted_at));
      current.entitiesMap.set(r.id, y);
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
    try {
      fn(updateUint8, meta);
    } catch (e) {
      console.error(`[EntitiesService] broadcastLocalUpdate: subscriber threw:`, e);
    }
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
      console.error("[EntitiesService] broadcastRemoteUpdate: subscriber error:", e);
    }
  }
}

/**
 * Subscribe to local updates (suitable for a WebSocket relay layer).
 * The handler is only called for LOCAL-origin updates (not remote applyUpdate, not replay, not seed).
 */
function onUpdate(handler) {
  if (typeof handler !== "function") throw new Error("onUpdate: handler must be a function");
  current.updateSubscribers.add(handler);
  return () => {
    current.updateSubscribers.delete(handler);
  };
}

/**
 * Subscribe to remote updates (suitable for renderer synchronization).
 * The handler is called for REMOTE-origin updates only.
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
 * Apply an update received from the network (or server).
 * originMeta can include { peerId, source } and will be tagged as remote for echo-suppression.
 */
function applyRemoteUpdate(updateUint8, originMeta) {
  requireReady();
  const update = updateUint8 instanceof Uint8Array ? updateUint8 : new Uint8Array(updateUint8);
  // Tag as remote so doc.on('update') doesn't rebroadcast it
  current.doc.transact(() => {
    Y.applyUpdate(current.doc, update);
  }, { remote: true, ...(originMeta || {}) });
  // Broadcast to remote update subscribers for renderer sync
  broadcastRemoteUpdate(update, { ...originMeta, remote: true });

  // ObserveDeep will mark dirtyIds and schedule flush (if db is available)
  return { ok: true };
}

// -------------------- Legacy migration --------------------

/**
 * Migrate entities whose 'data' field is still a JSON string (old format)
 * to nested Y.Map (new format).  Runs once on init inside a single
 * transaction so it produces one (larger) update, then all future updates
 * are small leaf-level diffs.
 */
function _migrateLegacyData() {
  if (!current.entitiesMap) return;

  let migrated = 0;
  current.doc.transact(() => {
    current.entitiesMap.forEach((y, _id) => {
      if (!y || !(y instanceof Y.Map)) return;
      const raw = y.get("data");
      if (typeof raw === "string") {
        const parsed = safeJsonParse(raw) || {};
        y.set("data", plainToYjs(parsed));
        migrated++;
      }
    });
  }, { seed: true }); // tag as seed so it's not broadcast to subscribers

  if (migrated > 0) {
    // Write a fresh snapshot so the migration is persisted
    if (current.projectPath) {
      writeSnapshot(current.projectPath);
    }
  }
}

// -------------------- Init / destroy --------------------

/**
 * Initialize entities doc for the currently-open project.
 * - projectService optional
 * - projPath optional override (wins over projectService path)
 *
 * IMPORTANT: If projectService is not ready yet (UI path lag), you can call init(null, projPath)
 * to get CRDT state available immediately. Once projectService is ready, call init(projectService, projPath)
 * again (it will no-op if same project) OR call attachProjectService(projectService).
 */
function init(projectService, projPath, { skipSeed = false } = {}) {
  const projectPath = resolveProjectPath(projectService, projPath);

  if (!projectPath) {
    throw new Error("entitiesService.init: projectPath is required (either via projectService or projPath)");
  }

  if (projPath && projectService?.getCurrentProject) {
    const psPath = requireProject(projectService)?.projectPath;
    if (psPath && psPath !== projPath) {
    }
  }

  // If already initialized for this exact project, just attach projectService if provided
  if (current.projectPath === projectPath && current.doc && current.entitiesMap) {
    if (projectService) current.projectService = projectService;
    return { ok: true, already: true };
  }

  // Switching projects: teardown previous (skip if already torn down, e.g.,
  // by an external destroy({ preserveSubscribers: true }) call)
  if (current.doc) {
    destroy();
  }

  current.projectPath = projectPath;
  current.projectService = projectService || null;

  current.doc = new Y.Doc();
  current.entitiesMap = current.doc.getMap("entities");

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

  // If there were no persisted CRDT state yet, seed from DB once (requires db).
  // skipSeed is set during resetCrdtDocs() â€” the server will push fresh state
  // via DIFF/SYNC frames, so seeding from a stale local DB would create
  // conflicting CRDT entries that may override the server's authoritative data.
  if (!skipSeed) {
    seedFromDbIfNeeded(projectService);
  } else {
  }

  // â”€â”€ Migrate legacy JSON-string 'data' fields to nested Y.Map â”€â”€
  _migrateLegacyData();

  // Persist any future updates to disk, and broadcast local ones
  current.doc.on("update", (update, origin) => {
    appendUpdate(update);
    compactIfNeeded();

    // Only broadcast LOCAL updates (avoid echo loops)
    const isRemote = origin && typeof origin === "object" && origin.remote === true;
    const isSeed = origin && typeof origin === "object" && origin.seed === true;
    if (!isRemote && !isSeed) {
      broadcastLocalUpdate(update, { projectPath: current.projectPath });
    } else {
    }
  });

  // Track dirty entity ids for DB flushing
  current.entitiesMap.observeDeep((events) => {
    for (const ev of events) {
      // Walk up the Yjs parent chain to find the entity-level Y.Map with "id"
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

/**
 * Attach/refresh projectService after an init(null, projPath).
 * This allows DB flush + seed checks once the UI finishes switching projects.
 */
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
  current.entitiesMap = null;

  // During storage transitions (e.g., _switchToFilebased), we preserve
  // subscribers so the renderer's IPC subscription survives re-init.
  if (!preserveSubscribers) {
    current.updateSubscribers.clear();
    current.remoteUpdateSubscribers.clear();
  } else {
  }

  current.updatesBytesSinceCompact = 0;
  current.lastCompactAt = 0;

  return { ok: true };
}

// -------------------- Entity operations (CRDT first, persistence automatic) --------------------

function getEntity(id) {
  requireReady();
  const y = current.entitiesMap.get(id);
  if (!y) return null;

  // data is stored as nested Y.Map â€” convert to plain object
  const rawData = y.get("data");
  let data;
  if (rawData instanceof Y.Map) {
    data = yjsToPlain(rawData);
  } else {
    // legacy: JSON string (pre-migration)
    data = safeJsonParse(rawData) || {};
  }

  return {
    id: y.get("id"),
    name: y.get("name"),
    type: y.get("type"),
    subtype: y.get("subtype"),
    data,
    created_at: Number(y.get("created_at") || 0),
    updated_at: Number(y.get("updated_at") || 0),
    deleted_at: y.get("deleted_at") == null ? null : Number(y.get("deleted_at")),
  };
}

/**
 * params: { type, subtype, includeDeleted, search, limit, offset }
 * Filtering happens in-memory from CRDT state (correctness-first).
 *
 * NOTE: keeps your current "projPath override init" behavior to avoid UI lag.
 */
function getAllEntities(projectPath, params) {
  if (projectPath !== current?.projectPath) {
    // init without DB; UI can later call init(projectService, projectPath) or attachProjectService
    init(null, projectPath);
  }
  requireReady();

  const p = params || {};
  const type = p.type;
  const subtype = p.subtype;
  const includeDeleted = !!p.includeDeleted;
  const search = p.search ? String(p.search).toLowerCase() : null;
  const limit = typeof p.limit === "number" ? p.limit : null;
  const offset = typeof p.offset === "number" ? p.offset : 0;

  let out = [];
  current.entitiesMap.forEach((_v, id) => {
    const e = getEntity(id);
    if (!e) return;
    if (!includeDeleted && e.deleted_at != null) return;
    if (type && e.type !== type) return;
    if (subtype && e.subtype !== subtype) return;

    if (search) {
      const hay = `${e.name} ${e.type} ${e.subtype || ""}`.toLowerCase();
      if (!hay.includes(search)) return;
    }

    out.push(e);
  });

  // Basic ordering: most recently updated first
  out.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));

  if (offset) out = out.slice(offset);
  if (limit != null) out = out.slice(0, limit);

  return out;
}

function createEntity(projectService, entity) {
  requireReady();
  requireCanEdit();
  if (!entity || typeof entity !== "object") throw new Error("createEntity: entity must be an object");
  if (!entity.id) throw new Error("createEntity: entity.id required");

  // keep last known projectService for flush
  if (projectService) current.projectService = projectService;

  const now = Date.now();
  current.doc.transact(() => {
    const y = new Y.Map();
    y.set("id", entity.id);
    y.set("name", entity.name || "Untitled");
    y.set("type", entity.type || "unknown");
    y.set("subtype", entity.subtype ?? null);
    y.set("data", plainToYjs(entity.data || {}));
    y.set("created_at", entity.created_at || now);
    y.set("updated_at", now);
    y.set("deleted_at", null);
    current.entitiesMap.set(entity.id, y);
  }, { local: true });
  current.dirtyIds.add(entity.id);
  scheduleFlush(projectService);

  return getEntity(entity.id);
}

/**
 * patch: { name?, type?, subtype?, data?, deleted_at? }
 * - deleted_at:
 *    undefined â†’ no change
 *    null      â†’ restore entity
 *    number    â†’ soft delete at timestamp
 */
function updateEntity(projectService, id, patch) {
  requireReady();
  requireCanEdit();
  const y = current.entitiesMap.get(id);
  if (!y) return null;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  const p = patch || {};

  current.doc.transact(() => {
    if (p.name != null) y.set("name", p.name);
    if (p.type != null) y.set("type", p.type);
    if (p.subtype !== undefined) y.set("subtype", p.subtype);

    if (p.data != null) {
      const curData = y.get("data");
      if (curData instanceof Y.Map) {
        // Nested Yjs: apply patch in-place (only changed leaves produce updates)
        applyPatchToYMap(curData, p.data);
      } else {
        // Legacy string or first write: convert to nested Y.Map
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

  return getEntity(id);
}

function deleteEntities(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return 0;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  let deletedCount = 0;

  current.doc.transact(() => {
    for (const id of ids) {
      const y = current.entitiesMap.get(id);
      if (y && y.get("deleted_at") == null) {
        y.set("deleted_at", now);
        y.set("updated_at", now);
        current.dirtyIds.add(id);
        deletedCount += 1;
      }
    }
  }, { local: true });

  if (deletedCount > 0) {
    scheduleFlush(projectService);

    // Cascade soft-delete to all relations where any deleted entity
    // is the source or target
    try {
      const idSet = new Set(ids);
      const allRels = RelationsService.getAllRelations(
        current.projectPath, { includeDeleted: false }
      );
      const relIdsToDelete = allRels
        .filter(r => idSet.has(r.source) || idSet.has(r.target))
        .map(r => r.id);
      if (relIdsToDelete.length > 0) {
        RelationsService.deleteRelations(projectService, relIdsToDelete);
      }
    } catch (e) {
      console.error("Failed to cascade-delete relations for entities:", e);
    }
  }

  return deletedCount;
}

/**
 * Restore (un-soft-delete) multiple entities in a single Yjs transaction.
 * Sets deleted_at = null and updated_at = now for each id.
 * Returns the count of actually restored entities.
 */
function restoreEntities(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return 0;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  let restoredCount = 0;

  current.doc.transact(() => {
    for (const id of ids) {
      const y = current.entitiesMap.get(id);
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

    // Cascade restore to all relations where both source and target
    // entities are now non-deleted
    try {
      const idSet = new Set(ids);
      const allRels = RelationsService.getAllRelations(
        current.projectPath, { includeDeleted: true }
      );
      const relIdsToRestore = allRels
        .filter(r => {
          if (!r.deleted_at) return false; // already alive
          // Restore relation only if it involves a restored entity
          if (!idSet.has(r.source) && !idSet.has(r.target)) return false;
          // Check both endpoints are non-deleted
          const srcEnt = current.entitiesMap.get(r.source);
          const tgtEnt = current.entitiesMap.get(r.target);
          if (!srcEnt || !tgtEnt) return false;
          if (srcEnt.get("deleted_at") != null) return false;
          if (tgtEnt.get("deleted_at") != null) return false;
          return true;
        })
        .map(r => r.id);
      if (relIdsToRestore.length > 0) {
        RelationsService.restoreRelations(projectService, relIdsToRestore);
      }
    } catch (e) {
      console.error("Failed to cascade-restore relations for entities:", e);
    }
  }

  return restoredCount;
}

function hardDeleteEntities(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return { ok: false, error: "ids array required" };

  if (projectService) current.projectService = projectService;

  const ps = projectService || current.projectService;
  const { db } = requireProject(ps);

  // Hard-delete all relations where any of these entities is source or target
  try {
    const idSet = new Set(ids);
    const allRels = RelationsService.getAllRelations(
      current.projectPath, { includeDeleted: true }
    );
    const relIdsToHardDelete = allRels
      .filter(r => idSet.has(r.source) || idSet.has(r.target))
      .map(r => r.id);
    if (relIdsToHardDelete.length > 0) {
      RelationsService.hardDeleteRelations(projectService, relIdsToHardDelete);
    }
  } catch (e) {
    console.error("Failed to cascade-hard-delete relations for entities:", e);
  }

  // If any are in the dirty set, remove them so flush can't upsert them back
  for (const id of ids) current.dirtyIds.delete(id);

  // Remove from CRDT doc
  current.doc.transact(() => {
    for (const id of ids) current.entitiesMap.delete(id);
  }, { local: true, hardDelete: true });

  // Remove from SQLite immediately if db available
  if (db) {
    const del = db.prepare(`DELETE FROM entities WHERE id = ?`);
    const tx = db.transaction((idList) => {
      for (const id of idList) del.run(id);
    });
    tx(ids);
  }

  return { ok: true };
}

// Useful for shutdown / debugging
function flushNow(projectService) {
  requireReady();
  if (projectService) current.projectService = projectService;

  if (current.flushTimer) {
    clearTimeout(current.flushTimer);
    current.flushTimer = null;
  }
  return flushDirtyToDb(projectService);
}

// Manual compaction trigger (optional)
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
  getEntity,
  getAllEntities,

  // write
  createEntity,
  updateEntity,
  deleteEntities,
  restoreEntities,
  hardDeleteEntities,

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
