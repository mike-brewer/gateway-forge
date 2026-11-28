const fs = require("fs");
const path = require("path");
const { app } = require("electron");
const { generateDefaultThemesState } = require("../utils/helpers");

const CONFIG_FILE = "themes.json";

let cache = null;

function getThemesPath() {
  return path.join(app.getPath("userData"), CONFIG_FILE);
}

function loadThemes() {
  if (cache) return cache;

  const file = getThemesPath();
  if (!fs.existsSync(file)) {
    cache = generateDefaultThemesState();
    saveThemes(cache);
    return cache;
  }

  try {
    cache = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    console.error("[ThemeService] themes.json is corrupt, resetting to defaults:", e.message);
    cache = generateDefaultThemesState();
    saveThemes(cache);
  }
  return cache;
}

function saveThemes(next) {
  cache = next;
  const file = getThemesPath();
  const tmp = file + ".tmp";
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, file);
}

function updateThemes(patch) {
  const current = loadThemes();
  const next = { ...current, ...patch };
  saveThemes(next);
  return next;
}



function getThemes() {
    return cache || loadThemes();
};

module.exports = {
  loadThemes,
  saveThemes,
  updateThemes,
  getThemes
};
