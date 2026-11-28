// src/main/services/stateService.js
const fs = require("fs");
const path = require("path");
const { generateDefaultProjectState } = require("../utils/helpers");

const STATE_FILE = "state.json";

// cache per-project-path
const cache = new Map();

function getStatePath(projectPath) {
  return path.join(projectPath, STATE_FILE);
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

// deep merge for plain objects; arrays are replaced
function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch;

  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (isPlainObject(v) && isPlainObject(base[k])) out[k] = deepMerge(base[k], v);
    else out[k] = v;
  }
  return out;
}


const _svcTag = '[StateService]';

function loadState(projectPath) {
  console.log(_svcTag, 'loadState() called', { projectPath });
  if (!projectPath) throw new Error("loadState: projectPath is required");

  const cached = cache.get(projectPath);
  if (cached) {
    console.log(_svcTag, 'loadState() — returning cached state', { keys: Object.keys(cached), hasLayouts: !!cached.layouts, hasUI: !!cached.ui });
    return cached;
  }

  const file = getStatePath(projectPath);
  console.log(_svcTag, 'loadState() — reading from disk:', file, 'exists:', fs.existsSync(file));

  if (!fs.existsSync(file)) {
    console.log(_svcTag, 'loadState() — file missing, generating defaults');
    const def = generateDefaultProjectState();
    writeJsonAtomic(file, def);
    cache.set(projectPath, def);
    return def;
  }

  try {
    const parsed = readJson(file);
    // minimal shape sanity: must be object
    const next = isPlainObject(parsed) ? parsed : generateDefaultProjectState();
    console.log(_svcTag, 'loadState() — parsed file', { isPlain: isPlainObject(parsed), keys: Object.keys(next), hasLayouts: !!next.layouts, hasUI: !!next.ui });

    // if malformed, rewrite defaults
    if (!isPlainObject(parsed)) {
      console.warn(_svcTag, 'loadState() — malformed state file, rewriting defaults');
      writeJsonAtomic(file, next);
    }

    cache.set(projectPath, next);
    return next;
  } catch (e) {
    console.error(_svcTag, 'loadState() — FAILED to parse state file, resetting to defaults:', e.message);
    const def = generateDefaultProjectState();
    writeJsonAtomic(file, def);
    cache.set(projectPath, def);
    return def;
  }
}

function saveState(projectPath, nextState) {
  if (!projectPath) throw new Error("saveState: projectPath is required");
  const next = isPlainObject(nextState) ? nextState : generateDefaultProjectState();

  writeJsonAtomic(getStatePath(projectPath), next);
  cache.set(projectPath, next);
  return next;
}

function updateState(projectPath, patch) {
  console.log(_svcTag, 'updateState() called', { projectPath: !!projectPath, patchKeys: patch ? Object.keys(patch) : null });
  if (!projectPath) throw new Error("updateState: projectPath is required");
  if (!isPlainObject(patch)) throw new Error("updateState: patch must be an object");

  const current = loadState(projectPath);

  // Deep merge so you can patch nested keys like { ui: { fontFamily: 'x' } }
  const next = deepMerge(current, patch);

  // Always keep lastOpened fresh if you want (optional)
  next.lastOpened = Date.now();

  return saveState(projectPath, next);
}

function resetState(projectPath) {
  if (!projectPath) throw new Error("resetState: projectPath is required");
  const def = generateDefaultProjectState();
  return saveState(projectPath, def);
}

function clearCache(projectPath) {
  if (projectPath) cache.delete(projectPath);
  else cache.clear();
}

module.exports = {
  loadState,
  saveState,
  updateState,
  resetState,
  clearCache,
};
