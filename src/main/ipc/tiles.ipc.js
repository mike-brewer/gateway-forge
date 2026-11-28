// src/main/ipc/tiles.ipc.js
const { ipcMain } = require("electron");
const ProjectService = require("../services/projectService");
const TileService = require("../services/tileService");

function getProjectPath() {
  const cur = ProjectService.getCurrentProject();
  if (!cur?.projectPath) throw new Error("No project open");
  return cur.projectPath;
}

function registerTilesIPC() {
  // Get image metadata (dimensions, maxZoom, tileSize)
  ipcMain.handle("tiles:meta", async (_e, relFiles) => {
    const result = await TileService.getImageMeta(getProjectPath(), relFiles);
    return result;
  });

  // Get a single tile: (relFiles, z, x, y) â†’ { ok, bytes, mime }
  ipcMain.handle("tiles:get", async (_e, relFiles, z, x, y) => {
    const zi = Math.trunc(Number(z));
    const xi = Math.trunc(Number(x));
    const yi = Math.trunc(Number(y));
    if (!Number.isFinite(zi) || !Number.isFinite(xi) || !Number.isFinite(yi) || zi < 0 || zi > 20) {
      return { ok: false, error: 'Invalid tile coordinates' };
    }
    const result = await TileService.getTile(getProjectPath(), relFiles, zi, xi, yi);
    return result;
  });

  // Invalidate cached tiles for an image (e.g. after file replace)
  ipcMain.handle("tiles:invalidate", (_e, relFiles) => {
    TileService.invalidate(relFiles);
    return { ok: true };
  });
}

module.exports = { registerTilesIPC };
