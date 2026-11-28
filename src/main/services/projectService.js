const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { generateDefaultProjectState, generateDefaultTypesObject, ID } = require("../utils/helpers.js");

const { projectSchema } = require("../utils/schema");
const ConfigService = require("./configService");
const EntitiesService = require("./entitiesService");
const RelationsService = require("./relationsService");
const DocumentService = require("./documentService");
const TypesService = require("./typesService");
const TileService = require("./tileService");
const { updateWindowTitle } = require("./windowService");




// keep 1 open db per opened project (or a map if you want multiple)
let current = {
  projectId: null,
  projectPath: null,
  db: null,
};







function uniqueProjectPath(rootDir, baseName) {
  let p = path.join(rootDir, baseName);
  if (!fs.existsSync(p)) return p;

  for (let i = 2; i < 200; i++) {
    const candidate = path.join(rootDir, `${baseName} ${i}`);
    if (!fs.existsSync(candidate)) return candidate;
  }
  throw new Error("Could not create unique project folder name");
}


function writeJsonAtomic(filePath, obj) {
  const dir = path.dirname(filePath);
  const tmp = filePath + ".tmp";
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}


function safeReadJson(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return { ok: true, data: parsed };
  } catch (err) {
    return { ok: false, error: err };
  }
}


/**
 * Try to reconstruct project meta if project.json is missing.
 * Strategy (safe order):
 *  1) state.json (if you store projectId/name there)
 *  2) sqlite meta table (created_at exists; you could also store project_id/name there)
 *  3) fallback: use folder name as name, but only if we can also recover a stable id
 */
function recoverProjectMeta(projectPath) {
  const meta = {
    id: null,
    name: path.basename(projectPath),
    createdAt: Date.now(),
    version: 1,
  };

  // 1) from state.json (if available)
  const statePath = path.join(projectPath, "state.json");
  if (fs.existsSync(statePath)) {
    const r = safeReadJson(statePath);
    if (r.ok && r.data) {
      // adapt these keys to your real state shape
      if (r.data.projectId && typeof r.data.projectId === "string") meta.id = r.data.projectId;
      if (r.data.name && typeof r.data.name === "string") meta.name = r.data.name;
      if (r.data.createdAt && Number.isFinite(r.data.createdAt)) meta.createdAt = r.data.createdAt;
    }
  };

  const dbPath = path.join(projectPath, "project.db");
  if (!meta.id && fs.existsSync(dbPath)) {
    // Open in a try/finally so the handle is always closed even if a query throws.
    let db;
    try {
      db = new Database(dbPath);

      const rowId = db.prepare(`SELECT value FROM meta WHERE key='project_id'`).get();
      const rowName = db.prepare(`SELECT value FROM meta WHERE key='project_name'`).get();
      const rowCreated = db.prepare(`SELECT value FROM meta WHERE key='created_at'`).get();

      if (rowId?.value) meta.id = rowId.value;
      if (rowName?.value) meta.name = rowName.value;
      if (rowCreated?.value && !Number.isNaN(Number(rowCreated.value))) meta.createdAt = Number(rowCreated.value);
    } catch (e) {
      // ignore; we'll decide below if we can proceed
    } finally {
      try { db?.close(); } catch {}
    }
  }

  return meta;
};




function ensureProjectFiles(projectPath) {
  ensureDir(projectPath);

  const metaPath = path.join(projectPath, "project.json");
  const statePath = path.join(projectPath, "state.json");
  const typesPath = path.join(projectPath, "types.json");

  // --- state.json ---
  if (!fs.existsSync(statePath)) {
    writeJsonAtomic(statePath, generateDefaultProjectState());
  } else {
    const r = safeReadJson(statePath);
    if (!r.ok || typeof r.data !== "object" || r.data == null) {
      // Option: backup corrupted file first
      try {
        fs.renameSync(statePath, statePath + `.corrupt.${Date.now()}`);
      } catch {}
      writeJsonAtomic(statePath, generateDefaultProjectState());
    }
  }

  // --- types.json ---
  if (!fs.existsSync(typesPath)) {
    writeJsonAtomic(typesPath, generateDefaultTypesObject());
  } else {
    const r = safeReadJson(typesPath);
    if (!r.ok || typeof r.data !== "object" || r.data == null) {
      try {
        fs.renameSync(typesPath, typesPath + `.corrupt.${Date.now()}`);
      } catch {}
      writeJsonAtomic(typesPath, generateDefaultTypesObject());
    }
  }

  // --- project.json ---
  if (!fs.existsSync(metaPath)) {
    const recovered = recoverProjectMeta(projectPath);

    // This is the key safety gate:
    // If we can't recover an id, do NOT invent one silently.
    if (!recovered.id) {
      throw new Error(
        "project.json missing and a stable project id could not be recovered. " +
        "Restore project.json or ensure state.json / DB meta includes projectId."
      );
    }

    writeJsonAtomic(metaPath, recovered);
  }

  // If it exists, validate minimally
  const metaRead = safeReadJson(metaPath);
  if (!metaRead.ok) {
    throw new Error(`project.json exists but is unreadable: ${metaRead.error?.message || metaRead.error}`);
  }
  const meta = metaRead.data;
  if (!meta?.id) {
    // same rule: don't silently generate a new id
    throw new Error("project.json is missing an id (cannot safely repair automatically).");
  }

  return meta;
}



function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function sanitizeFolderName(name) {
  const cleaned = String(name)
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "") // windows invalid chars
    .replace(/\s+/g, " ")
    .slice(0, 80);
  // Prevent path traversal: a name that resolves to "." or ".." (possibly
  // after character stripping) would escape the projects root directory.
  if (cleaned === "." || cleaned === ".." || cleaned === "") {
    return "_project";
  }
  return cleaned;
}



function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function tableExists(db, tableName) {
  const row = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name=?",
  ).get(tableName);
  return !!row;
}

function listTableColumns(db, tableName) {
  return db.prepare(`PRAGMA table_info(${tableName})`).all().map((r) => r.name);
}

function quoteIdentifier(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

function ensureColumn(db, tableName, columnName, typeSql, defaultSql) {
  if (!tableExists(db, tableName)) return;
  const columns = listTableColumns(db, tableName);
  if (columns.includes(columnName)) return;
  db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${typeSql} DEFAULT ${defaultSql}`);
}

function ensureLegacyColumns(db) {
  if (tableExists(db, "entities")) {
    ensureColumn(db, "entities", "name", "TEXT", "''");
    ensureColumn(db, "entities", "type", "TEXT", "''");
    ensureColumn(db, "entities", "subtype", "TEXT", "NULL");
    ensureColumn(db, "entities", "data", "TEXT", "'{}'");
    ensureColumn(db, "entities", "created_at", "INTEGER", "0");
    ensureColumn(db, "entities", "updated_at", "INTEGER", "0");
    ensureColumn(db, "entities", "deleted_at", "INTEGER", "NULL");
    const entityColumns = listTableColumns(db, "entities");
    const dataFrom = ["json", "payload", "content"].find((c) => entityColumns.includes(c));
    if (dataFrom) {
      db.exec(`UPDATE entities SET data = COALESCE(data, ${quoteIdentifier(dataFrom)}, '{}')`);
    } else {
      db.exec("UPDATE entities SET data = COALESCE(data, '{}')");
    }
  }

  if (tableExists(db, "relations")) {
    ensureColumn(db, "relations", "source", "TEXT", "''");
    ensureColumn(db, "relations", "target", "TEXT", "''");
    ensureColumn(db, "relations", "bidirectional", "INTEGER", "0");
    ensureColumn(db, "relations", "type", "TEXT", "''");
    ensureColumn(db, "relations", "subtype", "TEXT", "NULL");
    ensureColumn(db, "relations", "data", "TEXT", "'{}'");
    ensureColumn(db, "relations", "created_at", "INTEGER", "0");
    ensureColumn(db, "relations", "updated_at", "INTEGER", "0");
    ensureColumn(db, "relations", "deleted_at", "INTEGER", "NULL");

    const relationColumns = listTableColumns(db, "relations");
    const sourceFrom = ["from", "from_id", "fromId", "entity1", "entity1_id"].find((c) => relationColumns.includes(c));
    const targetFrom = ["to", "to_id", "toId", "entity2", "entity2_id"].find((c) => relationColumns.includes(c));
    const dataFrom = ["json", "payload", "content"].find((c) => relationColumns.includes(c));

    if (sourceFrom) db.exec(`UPDATE relations SET source = COALESCE(source, ${quoteIdentifier(sourceFrom)}, '')`);
    else db.exec("UPDATE relations SET source = COALESCE(source, '')");

    if (targetFrom) db.exec(`UPDATE relations SET target = COALESCE(target, ${quoteIdentifier(targetFrom)}, '')`);
    else db.exec("UPDATE relations SET target = COALESCE(target, '')");

    if (dataFrom) db.exec(`UPDATE relations SET data = COALESCE(data, ${quoteIdentifier(dataFrom)}, '{}')`);
    else db.exec("UPDATE relations SET data = COALESCE(data, '{}')");
  }

  if (tableExists(db, "documents")) {
    ensureColumn(db, "documents", "parent_id", "TEXT", "''");
    ensureColumn(db, "documents", "parent_type", "TEXT", "''");
    ensureColumn(db, "documents", "title", "TEXT", "''");
    ensureColumn(db, "documents", "sections", "TEXT", "'[]'");
    ensureColumn(db, "documents", "markdown", "TEXT", "''");
    ensureColumn(db, "documents", "editor_type", "TEXT", "'gatewayforge'");
    ensureColumn(db, "documents", "format", "TEXT", "'{}'");
    ensureColumn(db, "documents", "data", "TEXT", "'{}'");
    ensureColumn(db, "documents", "created_at", "INTEGER", "0");
    ensureColumn(db, "documents", "updated_at", "INTEGER", "0");
    ensureColumn(db, "documents", "deleted_at", "INTEGER", "NULL");
  }

  if (tableExists(db, "conversations")) {
    ensureColumn(db, "conversations", "type", "TEXT", "NULL");
    ensureColumn(db, "conversations", "model_id", "TEXT", "NULL");
    ensureColumn(db, "conversations", "messages", "TEXT", "'[]'");
    ensureColumn(db, "conversations", "data", "TEXT", "'{}'");
    ensureColumn(db, "conversations", "created_at", "INTEGER", "0");
    ensureColumn(db, "conversations", "updated_at", "INTEGER", "0");
    ensureColumn(db, "conversations", "deleted_at", "INTEGER", "NULL");
  }
}

function initSchema(db) {
  // Basic settings to reduce corruption risk + decent perf
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = NORMAL");
  db.pragma("foreign_keys = ON");

  ensureLegacyColumns(db);

  // Schema versioning
  db.exec(projectSchema);


  let row = db.prepare(`SELECT value FROM meta WHERE key='created_at'`).get();
  if (!row) {
    db.prepare(`INSERT INTO meta(key, value) VALUES ('created_at', ?)`).run(Date.now().toString());
  };

  // schema version
  row = db.prepare(`SELECT value FROM meta WHERE key='schema_version'`).get();
  if (!row) {
    db.prepare(`INSERT INTO meta(key, value) VALUES ('schema_version', '1')`).run();
  };

  // Database migrations for new columns
  // Safe migrations - only adds columns if they don't exist
  try {
    // Add markdown column for CodeMirror 6 markdown content
    db.exec(`ALTER TABLE documents ADD COLUMN markdown TEXT DEFAULT ''`);
  } catch (error) {
    if (!error.message.includes('duplicate column name')) {
      console.error('Error adding markdown column:', error);
    }
    // Column already exists, ignore error
  }

  try {
    // Add editor_type column to track which editor is used
    db.exec(`ALTER TABLE documents ADD COLUMN editor_type TEXT DEFAULT 'gatewayforge'`);
  } catch (error) {
    if (!error.message.includes('duplicate column name')) {
      console.error('Error adding editor_type column:', error);
    }
    // Column already exists, ignore error
  }

  try {
    // Add type column to conversations to distinguish prompt sessions from chat
    db.exec(`ALTER TABLE conversations ADD COLUMN type TEXT`);
  } catch (error) {
    if (!error.message.includes('duplicate column name')) {
      console.error('Error adding type column to conversations:', error);
    }
  }




}

function openProjectDb(projectPath) {
  const dbPath = path.join(projectPath, "project.db");
  const db = new Database(dbPath);

  initSchema(db);
  return db;
}



async function closeCurrent() {
  try { EntitiesService.flushNow(module.exports); } catch (e) {
    console.warn("[ProjectService] entities flush failed:", e?.message);
  }
  try { RelationsService.flushNow(module.exports); } catch (e) {
    console.warn("[ProjectService] relations flush failed:", e?.message);
  }
  try { DocumentService?.flushNow(module.exports); } catch (e) {
    console.warn("[ProjectService] documents flush failed:", e?.message);
  }

  try { EntitiesService.destroy(); } catch {}
  try { RelationsService.destroy(); } catch {}
  try { DocumentService?.destroy(); } catch {}
  try { TypesService?.destroy(); } catch {}


  if (current.db) {
    try { current.db.close(); } catch {}
  }

  current = { projectId: null, projectPath: null, db: null };

  // Clear tile cache — prevents stale tiles and RAM growth across project switches
  TileService.clearAll();

  //updateWindowTitle(`Gateway Forge`);

  // Local-only mode: no session permission reset needed.
}

function applyPermissionChange() {}
function resetCrdtDocs() {}


function createProject({ projectId, name, author, description, template }) {
  let config = ConfigService.getConfig();
  const projectsRootDir = config.projectDir;
  if (!projectsRootDir) throw new Error("No projectsRootDir set in config");
  if (!name) throw new Error("name is required");

  // Guard: if a local project with this projectId already exists, return it
  // instead of creating a duplicate folder (handles double-clicks and retries).
  if (projectId) {
    const existing = getAllProjectsInDir(projectsRootDir).find((p) => p.id === projectId);
    if (existing) {
      return { id: existing.id, name: existing.name, path: existing.path, alreadyExisted: true };
    }
  }

  const id = projectId || ID([6,2,8,4,4]);
  const folderName = sanitizeFolderName(name) || id;
  const projectPath = uniqueProjectPath(projectsRootDir, folderName);


  if (fs.existsSync(projectPath)) {
    throw new Error("A project folder with that name already exists");
  }

  // Local-only mode: all projects are writable on this machine.
  ensureDir(projectPath);
  ensureDir(path.join(projectPath, "crdt"));
  ensureDir(path.join(projectPath, "exports"));
  ensureDir(path.join(projectPath, "backups"));
  ensureDir(path.join(projectPath, "files"));

  // write metadata
  const meta = {
    id,
    name,
    createdAt: Date.now(),
    version: 1,
  };
  if (author) meta.author = author;
  if (description) meta.description = description;

  writeJsonAtomic(path.join(projectPath, "project.json"), meta);

  const state = generateDefaultProjectState();
  writeJsonAtomic(path.join(projectPath, "state.json"), state);

  const types = generateDefaultTypesObject();
  writeJsonAtomic(path.join(projectPath, "types.json"), types);
  const db = openProjectDb(projectPath);
  db.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES ('project_id', ?)`).run(id);
  db.prepare(`INSERT OR REPLACE INTO meta(key, value) VALUES ('project_name', ?)`).run(name);
  db.close();

  return { id, name, path: projectPath };
};




async function openProject(projectPath) {
  if (!projectPath) throw new Error("projectPath is required");

  // Safety: resolve and validate the path is a real directory
  const resolved = path.resolve(projectPath);
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error("Project path does not exist or is not a directory");
  }
  projectPath = resolved;

  // Ensure core json files exist (or safely repair)
  const meta = ensureProjectFiles(projectPath);

  // Already open for this project â€” skip teardown to preserve live
  // subscribers, collab connections, and in-memory CRDT state.

  updateWindowTitle(`Gateway Forge - ${meta.name}`);
  if (current.projectPath === projectPath && current.db) {
    return { id: meta.id, name: meta.name, path: projectPath };
  }

  // close any previous — must await so closeCurrent's async teardown fully
  // completes before we set up the new project. Without await, closeCurrent's
  // microtask resumes AFTER openProject returns and wipes the `current` we assign.
  await closeCurrent();

  const db = openProjectDb(projectPath);

  current = { projectId: meta.id, projectPath, db };

  EntitiesService?.init(module.exports);
  RelationsService?.init(module.exports);
  DocumentService?.init(module.exports);
  TypesService?.init(projectPath);

  // no server/collaboration reconnect in offline mode
  return { id: meta.id, name: meta.name, path: projectPath };
}





function getCurrentProject() {
  return current.projectId ? { ...current } : null;
}



function getAllProjectsInDir(projectsRootDir) {
  if (!projectsRootDir) throw new Error("projectsRootDir is required");

  const entries = fs.readdirSync(projectsRootDir, { withFileTypes: true });
  const projects = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      const projectPath = path.join(projectsRootDir, entry.name);
      const metaPath = path.join(projectPath, "project.json");
      if (fs.existsSync(metaPath)) {
        try {
          const meta = readJson(metaPath);
          if (meta?.id && meta?.name) {
            projects.push({ ...meta, path: projectPath });
          }
        } catch (err) {
          console.error("Failed to read project metadata:", err);
        }
      }
    }
  }

  return projects;
};














function* walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

function deleteProjectDebug(projectPath) {
  if (current.projectPath === projectPath) closeCurrent();

  try {
    fs.rmSync(projectPath, { recursive: true, force: true });
    return true;
  } catch (e) {
    console.error("rmSync failed:", e.code, e.message);

    // try to find the locked file
    for (const file of walk(projectPath)) {
      try {
        fs.unlinkSync(file);
      } catch (err) {
        console.error("Locked file likely:", file, err.code, err.message);
        break;
      }
    }
    throw e;
  }
}














function deleteProject(projectPath) {
  if (!projectPath) throw new Error("projectPath is required");

  // Safety: verify this is actually a GatewayForge project directory
  // (contains project.json) before doing a recursive rm.
  const resolved = path.resolve(projectPath);
  const marker = path.join(resolved, "project.json");
  if (!fs.existsSync(marker)) {
    throw new Error("Refusing to delete: directory is not a GatewayForge project");
  }

  deleteProjectDebug(resolved);
  return true;
}



module.exports = {
  createProject,
  openProject,
  closeCurrent,
  getCurrentProject,
  getAllProjectsInDir,
  deleteProject,
  applyPermissionChange,
  resetCrdtDocs,
};
