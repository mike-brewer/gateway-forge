// src/main/services/projectMetaService.js
const fs = require("fs");
const path = require("path");

const FILE = "project.json";
const cache = new Map(); // projectPath -> meta object

function getFilePath(projectPath) {
  if (!projectPath) throw new Error("projectMetaService: projectPath is required");
  return path.join(projectPath, FILE);
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function writeJsonAtomic(filePath, obj) {
  const dir = path.dirname(filePath);
  ensureDir(dir);
  const tmp = filePath + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), "utf8");
  fs.renameSync(tmp, filePath);
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

function isPlainObject(v) {
  return v && typeof v === "object" && !Array.isArray(v);
}

// deep merge for plain objects; arrays replaced
function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (isPlainObject(v) && isPlainObject(base[k])) out[k] = deepMerge(base[k], v);
    else out[k] = v;
  }
  return out;
}

function sanitizeMeta(meta, fallback = {}) {
  const next = isPlainObject(meta) ? meta : {};
  const out = {
    id: typeof next.id === "string" ? next.id : fallback.id || null,
    name: typeof next.name === "string" ? next.name : fallback.name || "",
    createdAt: Number.isFinite(next.createdAt) ? next.createdAt : fallback.createdAt || Date.now(),
    version: Number.isFinite(next.version) ? next.version : fallback.version || 1,
    // keep any extra fields you add later:
    ...next,
  };

  // safety gate: don't silently invent ids
  if (!out.id) {
    throw new Error("project.json is missing an id (cannot safely repair automatically).");
  }

  return out;
}

function loadProjectMeta(projectPath) {
  const cached = cache.get(projectPath);
  if (cached) return cached;

  const file = getFilePath(projectPath);

  if (!fs.existsSync(file)) {
    throw new Error("project.json missing (ProjectService should ensure this exists).");
  }

  try {
    const raw = readJson(file);
    const next = sanitizeMeta(raw);
    cache.set(projectPath, next);
    return next;
  } catch (e) {
    throw new Error(`Failed to read project.json: ${e?.message || e}`);
  }
}

function saveProjectMeta(projectPath, nextMeta) {
  const next = sanitizeMeta(nextMeta);
  writeJsonAtomic(getFilePath(projectPath), next);
  cache.set(projectPath, next);
  return next;
}

function updateProjectMeta(projectPath, patch) {
  if (!isPlainObject(patch)) throw new Error("updateProjectMeta: patch must be an object");
  const cur = loadProjectMeta(projectPath);
  const next = deepMerge(cur, patch);

  // (optional) keep a timestamp
  next.updatedAt = Date.now();

  return saveProjectMeta(projectPath, next);
}

function clearCache(projectPath) {
  if (projectPath) cache.delete(projectPath);
  else cache.clear();
}

module.exports = {
  loadProjectMeta,
  saveProjectMeta,
  updateProjectMeta,
  clearCache,
};
