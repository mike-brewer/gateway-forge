const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { ID } = require("../utils/helpers");

const CONFIG_FILE = "config.json";

let cache = null;

// ── helpers for the "user" field ─────────────────────────────────────────────
// The user profile is stored as base64-encoded JSON for backward-compatibility.
// WARNING: This is NOT a security measure — it is trivially reversible.
// NEVER store secrets (tokens, passwords) in this file. Firebase ID tokens
// are short-lived and must never be persisted to disk.

function _encodeUser(userObj) {
  if (!userObj) return null;
  return Buffer.from(JSON.stringify(userObj), "utf8").toString("base64");
}

function _decodeUser(stored) {
  if (!stored || typeof stored !== "string") return null;
  try {
    return JSON.parse(Buffer.from(stored, "base64").toString("utf8"));
  } catch {
    // Corrupted — treat as no user
    return null;
  }
}

function getConfigPath() {
  return path.join(app.getPath("userData"), CONFIG_FILE);
}

function loadConfig() {
  if (cache) return cache;

  const file = getConfigPath();

  if (!fs.existsSync(file)) {
    cache = createDefaultConfig();
    saveConfig(cache);
    return cache;
  }

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.error("[ConfigService] config.json is corrupt, resetting to defaults:", e.message);
    cache = createDefaultConfig();
    saveConfig(cache);
    return cache;
  }

  // Decode the user field (stored as base64 on disk)
  raw.user = _decodeUser(raw.user);

  cache = raw;

  // Ensure clientId exists (may be missing in configs created before this field)
  if (!cache.clientId) {
    cache.clientId = ID();
    saveConfig(cache);
  }

  return cache;
}

function saveConfig(next) {
  cache = next;

  // Write to disk with the user field encoded.
  // Use an atomic write (tmp + rename) so a crash mid-write can't leave a
  // zero-byte or partially-written config.json, which would lose all settings.
  const toWrite = { ...next };
  toWrite.user = _encodeUser(next.user);

  const file = getConfigPath();
  const tmp = file + ".tmp";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(toWrite, null, 2));
  fs.renameSync(tmp, file);
}

function updateConfig(patch) {
  const current = loadConfig();
  const next = { ...current, ...patch };
  saveConfig(next);
  return next;
}

function createDefaultConfig() {
  return {
    clientId: ID(),
    projectDir: null,
    lastOpenedProjectPath: null,
    recentProjects: [],
    windowState: {},
    version: 1,
    plugins: {
      openrouter: {
        enabled: false,
        apiKey: '',        // base64-encoded on disk
        activeModelId: null,
      },
    },
  };
}


function getConfig() {
    return cache || loadConfig();
};

module.exports = {
  loadConfig,
  saveConfig,
  updateConfig,
  getConfig
};
