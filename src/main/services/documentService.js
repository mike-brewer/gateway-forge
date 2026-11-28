// src/main/services/documentsService.js
const fs = require("fs");
const path = require("path");
const Y = require("yjs");
const { plainToYjs, yjsToPlain, replaceYMap, replaceYArray, patchArray } = require("../utils/yjsHelpers");

/**
 * Documents CRDT store (offline-first) with:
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

// In-memory singleton for "current project" documents doc
let current = {
  projectPath: null,
  projectService: null,

  doc: null,
  documentsMap: null,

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
  // NOTE: documents.format is an object, sections is an array.
  // We'll pass the right shape at the call site; default to {} for safety.
  try { return JSON.stringify(obj ?? {}); } catch { return "{}"; }
}

function safeJsonStringifyArray(arr) {
  try { return JSON.stringify(Array.isArray(arr) ? arr : []); } catch { return "[]"; }
}

function getCrdtDir(projectPath) {
  return path.join(projectPath, "crdt");
}

function getUpdatesFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "documents.updates");
}

function getSnapshotFile(projectPath) {
  return path.join(getCrdtDir(projectPath), "documents.snapshot");
}

function requireReady() {
  if (!current.doc || !current.documentsMap) {
    throw new Error("documentsService not initialized for current project");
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
    console.error('[DocumentService] Update log stream error:', err.message);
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
        `[DocumentService] replayUpdates: truncated frame at byte ${off - 4} ` +
        `(claimed len=${len}, remaining=${buf.length - off}). Data from here is lost.`
      );
      try {
        const corrupt = file + `.corrupt.${Date.now()}`;
        fs.renameSync(file, corrupt);
        console.warn(`[DocumentService] Renamed corrupt update log to ${path.basename(corrupt)}`);
      } catch {}
      break;
    }

    const upd = buf.subarray(off, off + len);
    off += len;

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
    console.error("[DocumentService] Corrupt snapshot file, deleting and falling back to update log:", e.message);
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
    console.error('[DocumentService] compactIfNeeded failed:', e.message);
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
    INSERT INTO documents (id, parent_id, parent_type, title, sections, format, markdown, editor_type, data, created_at, updated_at, deleted_at)
    VALUES (@id, @parent_id, @parent_type, @title, @sections, @format, @markdown, @editor_type, @data, @created_at, @updated_at, @deleted_at)
    ON CONFLICT(id) DO UPDATE SET
      parent_id=excluded.parent_id,
      parent_type=excluded.parent_type,
      title=excluded.title,
      sections=excluded.sections,
      format=excluded.format,
      markdown=excluded.markdown,
      editor_type=excluded.editor_type,
      data=excluded.data,
      updated_at=excluded.updated_at,
      deleted_at=excluded.deleted_at
  `);

  const tx = db.transaction((rows) => {
    for (const row of rows) upsert.run(row);
  });

  const rows = ids
    .map((id) => {
      const y = current.documentsMap.get(id);
      if (!y) return null;

      return {
        id,
        parent_id: y.get("parent_id") || "",
        parent_type: y.get("parent_type") || "",
        title: y.get("title") || "",
        sections: (() => {
          const raw = y.get("sections");
          if (raw instanceof Y.Array) return safeJsonStringifyArray(yjsToPlain(raw));
          return raw || "[]";
        })(),
        format: (() => {
          const raw = y.get("format");
          if (raw instanceof Y.Map) return safeJsonStringify(yjsToPlain(raw));
          return raw || "{}";
        })(),
        markdown: (() => {
          const raw = y.get("markdown");
          if (raw instanceof Y.Text) return raw.toString();
          return raw || "";
        })(),
        editor_type: y.get("editor_type") || "gatewayforge",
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

// Seed CRDT doc from DB only if no snapshot and no updates exist yet.
function seedFromDbIfNeeded(projectService) {
  const ps = projectService || current.projectService;
  const { projectPath, db } = requireProject(ps);

  if (!projectPath || !db) return { ok: true, seeded: 0, skipped: "no-db" };

  // If CRDT already has persisted data, do not seed
  if (hasSnapshotFile(projectPath) || hasUpdatesFile(projectPath)) return { ok: true, seeded: 0, already: true };

  const rows = db.prepare(`
    SELECT id, parent_id, parent_type, title, sections, format, markdown, editor_type, data, created_at, updated_at, deleted_at
    FROM documents
  `).all();

  if (!rows.length) return { ok: true, seeded: 0 };

  current.doc.transact(() => {
    for (const r of rows) {
      const y = new Y.Map();
      y.set("id", r.id);
      y.set("parent_id", r.parent_id || "");
      y.set("parent_type", r.parent_type || "");
      y.set("title", r.title || "");
      y.set("sections", plainToYjs(safeJsonParse(r.sections) || []));
      y.set("format", plainToYjs(safeJsonParse(r.format) || {}));
      const markdownText = new Y.Text();
      if (r.markdown) markdownText.insert(0, r.markdown);
      y.set("markdown", markdownText);
      y.set("editor_type", r.editor_type || "gatewayforge");
      y.set("data", plainToYjs(safeJsonParse(r.data) || {}));
      y.set("created_at", Number(r.created_at || Date.now()));
      y.set("updated_at", Number(r.updated_at || Date.now()));
      y.set("deleted_at", r.deleted_at == null ? null : Number(r.deleted_at));
      current.documentsMap.set(r.id, y);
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
      console.error("[DocumentsService] broadcastRemoteUpdate: subscriber error:", e);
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

function _migrateLegacyDocumentData() {
  if (!current.documentsMap) return;

  let migrated = 0;
  current.doc.transact(() => {
    current.documentsMap.forEach((y, _id) => {
      if (!y || !(y instanceof Y.Map)) return;
      let touched = false;

      const rawData = y.get("data");
      if (typeof rawData === "string") {
        y.set("data", plainToYjs(safeJsonParse(rawData) || {}));
        touched = true;
      }

      const rawFormat = y.get("format");
      if (typeof rawFormat === "string") {
        y.set("format", plainToYjs(safeJsonParse(rawFormat) || {}));
        touched = true;
      }

      const rawSections = y.get("sections");
      if (typeof rawSections === "string") {
        y.set("sections", plainToYjs(safeJsonParse(rawSections) || []));
        touched = true;
      }

      if (touched) migrated++;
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
    throw new Error("documentsService.init: projectPath is required (either via projectService or projPath)");
  }

  // If already initialized for this exact project, just attach projectService if provided
  if (current.projectPath === projectPath && current.doc && current.documentsMap) {
    if (projectService) current.projectService = projectService;
    return { ok: true, already: true };
  }

  if (current.doc) {
    destroy();
  }

  current.projectPath = projectPath;
  current.projectService = projectService || null;

  current.doc = new Y.Doc();
  current.documentsMap = current.doc.getMap("documents");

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

  // â”€â”€ Migrate legacy JSON-string fields to nested Yjs types â”€â”€
  _migrateLegacyDocumentData();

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

  // Track dirty document ids for DB flushing
  current.documentsMap.observeDeep((events) => {
    for (const ev of events) {
      // Walk up the Yjs parent chain to find the document-level Y.Map with "id"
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
  current.documentsMap = null;

  if (!preserveSubscribers) {
    current.updateSubscribers.clear();
    current.remoteUpdateSubscribers.clear();
  }

  current.updatesBytesSinceCompact = 0;
  current.lastCompactAt = 0;

  return { ok: true };
}

// -------------------- Document operations (CRDT first, persistence automatic) --------------------

function getDocument(id) {
  requireReady();
  const y = current.documentsMap.get(id);
  if (!y) return null;

  // sections: nested Y.Array or legacy JSON string
  const rawSections = y.get("sections");
  let sections;
  if (rawSections instanceof Y.Array) {
    sections = yjsToPlain(rawSections);
  } else {
    sections = safeJsonParse(rawSections) || [];
  }

  // format: nested Y.Map or legacy JSON string
  const rawFormat = y.get("format");
  let format;
  if (rawFormat instanceof Y.Map) {
    format = yjsToPlain(rawFormat);
  } else {
    format = safeJsonParse(rawFormat) || {};
  }

  // data: nested Y.Map or legacy JSON string
  const rawData = y.get("data");
  let data;
  if (rawData instanceof Y.Map) {
    data = yjsToPlain(rawData);
  } else {
    data = safeJsonParse(rawData) || {};
  }

  // markdown: Y.Text or legacy string
  const rawMarkdown = y.get("markdown");
  let markdown;
  if (rawMarkdown instanceof Y.Text) {
    markdown = rawMarkdown.toString();
  } else {
    markdown = rawMarkdown || "";
  }

  return {
    id: y.get("id"),
    parent_id: y.get("parent_id"),
    parent_type: y.get("parent_type"),
    title: y.get("title"),
    sections,
    format,
    markdown,
    editor_type: y.get("editor_type") || "gatewayforge",
    data,
    created_at: Number(y.get("created_at") || 0),
    updated_at: Number(y.get("updated_at") || 0),
    deleted_at: y.get("deleted_at") == null ? null : Number(y.get("deleted_at")),
  };
}

/**
 * params: { parent_id, parent_type, includeDeleted, search, limit, offset }
 */
function getAllDocuments(projectPath, params) {
  if (projectPath !== current?.projectPath) {
    init(null, projectPath);
  }

  requireReady();
  const p = params || {};
  const parent_id = p.parent_id;
  const parent_type = p.parent_type;
  const includeDeleted = !!p.includeDeleted;
  const search = p.search ? String(p.search).toLowerCase() : null;
  const limit = typeof p.limit === "number" ? p.limit : null;
  const offset = typeof p.offset === "number" ? p.offset : 0;

  let out = [];
  current.documentsMap.forEach((_v, id) => {
    const d = getDocument(id);
    if (!d) return;
    if (!includeDeleted && d.deleted_at != null) return;
    if (parent_id && d.parent_id !== parent_id) return;
    if (parent_type && d.parent_type !== parent_type) return;

    if (search) {
      const hay = `${d.title} ${d.parent_type} ${d.parent_id}`.toLowerCase();
      if (!hay.includes(search)) return;
    }

    out.push(d);
  });

  out.sort((a, b) => (b.updated_at || 0) - (a.updated_at || 0));

  if (offset) out = out.slice(offset);
  if (limit != null) out = out.slice(0, limit);

  return out;
}

function createDocument(projectService, doc) {
  requireReady();
  requireCanEdit();
  if (!doc || typeof doc !== "object") throw new Error("createDocument: doc must be an object");
  if (!doc.id) throw new Error("createDocument: doc.id required");

  if (projectService) current.projectService = projectService;

  const now = Date.now();

  current.doc.transact(() => {
    const y = new Y.Map();
    y.set("id", doc.id);
    y.set("parent_id", doc.parent_id || "");
    y.set("parent_type", doc.parent_type || "");
    y.set("title", doc.title || "Untitled");
    y.set("sections", plainToYjs(Array.isArray(doc.sections) ? doc.sections : []));
    y.set("format", plainToYjs(doc.format || {}));
    const markdownText = new Y.Text();
    if (doc.markdown) markdownText.insert(0, doc.markdown);
    y.set("markdown", markdownText);
    y.set("editor_type", doc.editor_type || "gatewayforge");
    y.set("data", plainToYjs(doc.data || {}));
    y.set("created_at", doc.created_at || now);
    y.set("updated_at", now);
    y.set("deleted_at", null);
    current.documentsMap.set(doc.id, y);
  }, { local: true });

  current.dirtyIds.add(doc.id);
  scheduleFlush(projectService);

  return getDocument(doc.id);
}

/**
 * patch: { title?, parent_id?, parent_type?, sections?, format?, deleted_at? }
 */
function updateDocument(projectService, id, patch) {
  requireReady();
  requireCanEdit();
  const y = current.documentsMap.get(id);
  if (!y) return null;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  const p = patch || {};

  current.doc.transact(() => {
    if (p.title != null) y.set("title", p.title);
    if (p.parent_id != null) y.set("parent_id", p.parent_id);
    if (p.parent_type != null) y.set("parent_type", p.parent_type);

    if (p.format !== undefined) {
      const next = typeof p.format === "object" && p.format ? p.format : {};
      const curFormat = y.get("format");
      if (curFormat instanceof Y.Map) {
        replaceYMap(curFormat, next);
      } else {
        y.set("format", plainToYjs(next));
      }
    }

    if (p.sections !== undefined) {
      const next = Array.isArray(p.sections) ? p.sections : [];
      const curSections = y.get("sections");
      if (curSections instanceof Y.Array) {
        patchArray(curSections, next);
      } else {
        y.set("sections", plainToYjs(next));
      }
    }

    if (p.markdown != null) {
      let markdownText = y.get("markdown");
      if (!(markdownText instanceof Y.Text)) {
        markdownText = new Y.Text();
        y.set("markdown", markdownText);
      }
      // Replace entire content
      markdownText.delete(0, markdownText.length);
      if (p.markdown) markdownText.insert(0, p.markdown);
    }
    if (p.editor_type != null) y.set("editor_type", p.editor_type);

    if (p.data !== undefined) {
      const next = typeof p.data === "object" && p.data ? p.data : {};
      const curData = y.get("data");
      if (curData instanceof Y.Map) {
        replaceYMap(curData, next);
      } else {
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

  return getDocument(id);
}

function deleteDocuments(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return 0;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  let deletedCount = 0;

  current.doc.transact(() => {
    for (const id of ids) {
      const y = current.documentsMap.get(id);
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
 * Restore (un-soft-delete) multiple documents in a single Yjs transaction.
 * Sets deleted_at = null and updated_at = now for each id.
 * Returns the count of actually restored documents.
 */
function restoreDocuments(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return 0;

  if (projectService) current.projectService = projectService;

  const now = Date.now();
  let restoredCount = 0;

  current.doc.transact(() => {
    for (const id of ids) {
      const y = current.documentsMap.get(id);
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

function hardDeleteDocuments(projectService, ids) {
  requireReady();
  requireCanEdit();
  if (!Array.isArray(ids) || !ids.length) return { ok: false, error: "ids array required" };

  if (projectService) current.projectService = projectService;

  const ps = projectService || current.projectService;
  const { db } = requireProject(ps);

  for (const id of ids) current.dirtyIds.delete(id);

  current.doc.transact(() => {
    for (const id of ids) current.documentsMap.delete(id);
  }, { local: true, hardDelete: true });

  if (db) {
    const del = db.prepare(`DELETE FROM documents WHERE id = ?`);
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

/**
 * Get the underlying Yjs document for advanced operations like Y.Text binding
 * Used by CodeMirror integration to access Y.Text instances directly
 */
function getYjsDocument() {
  requireReady();
  return current.doc;
}

module.exports = {
  // lifecycle
  init,
  destroy,
  attachProjectService,

  // read
  getDocument,
  getAllDocuments,

  // write
  createDocument,
  updateDocument,
  deleteDocuments,
  restoreDocuments,
  hardDeleteDocuments,

  // persistence helpers
  flushNow,
  compactNow,

  // collaboration primitives
  onUpdate,
  onRemoteUpdate,
  getStateVector,
  getStateAsUpdate,
  applyRemoteUpdate,

  // yjs access
  getYjsDocument,
};
