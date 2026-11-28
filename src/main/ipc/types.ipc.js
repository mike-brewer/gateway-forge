// src/main/ipc/typesHandlers.js
const { ipcMain } = require("electron");
const TypesService = require("../services/typesService");
const ProjectService = require("../services/projectService");
const { editPermissionGuard } = require("./ipcGuard");

// Track per-renderer subscriptions so we can clean them up
const typesSubs = new Map();

function resolveProjectPath(explicitProjectPath) {
  if (explicitProjectPath) return explicitProjectPath;

  const cur = ProjectService.getCurrentProject?.();
  const projectPath = cur?.projectPath || cur?.projectPath === "" ? cur.projectPath : cur?.projectPath;

  // in your projectService, getCurrentProject() returns { projectId, projectPath, db }
  const p = cur?.projectPath;
  if (!p) throw new Error("No projectPath provided and no current project is open");
  return p;
}

function registerTypesIPC() {
  ipcMain.handle("types:load", async (_evt, { projectPath } = {}) => {
    const p = resolveProjectPath(projectPath);
    return TypesService.loadTypes(p);
  });

  ipcMain.handle("types:save", async (_evt, { projectPath, nextTypes } = {}) => {
    const g = editPermissionGuard(); if (g) return g;
    const p = resolveProjectPath(projectPath);
    return TypesService.saveTypes(p, nextTypes);
  });

  ipcMain.handle("types:update", async (_evt, { projectPath, patch } = {}) => {
    const g = editPermissionGuard(); if (g) return g;
    const p = resolveProjectPath(projectPath);
    return TypesService.updateTypes(p, patch);
  });

  ipcMain.handle("types:reset", async (_evt, { projectPath } = {}) => {
    const g = editPermissionGuard(); if (g) return g;
    const p = resolveProjectPath(projectPath);
    return TypesService.resetTypes(p);
  });

  ipcMain.handle("types:clearCache", async (_evt, { projectPath } = {}) => {
    const p = resolveProjectPath(projectPath);
    TypesService.clearCache(p);
    return true;
  });

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  ipcMain.handle("types:stateVector", (_e) => {
    return TypesService.getStateVector();
  });

  ipcMain.handle("types:stateAsUpdate", (_e, stateVector) => {
    const sv =
      stateVector instanceof ArrayBuffer
        ? new Uint8Array(stateVector)
        : stateVector
        ? new Uint8Array(stateVector)
        : null;
    return TypesService.getStateAsUpdate(sv || undefined);
  });

  ipcMain.handle("types:applyUpdate", (_e, update, originMeta) => {
    const g = editPermissionGuard(); if (g) return g;
    const u =
      update instanceof ArrayBuffer ? new Uint8Array(update) : new Uint8Array(update);
    return TypesService.applyRemoteUpdate(u, originMeta || {});
  });

  /**
   * Subscribe the renderer to types updates (both local and remote).
   * Pushes updates via: webContents.send("types:update", { subId, update })
   */
  ipcMain.handle("types:subscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;

    // Clean up any stale subscription (e.g., after service reinit or page reload)
    if (typesSubs.has(key)) {
      const oldUnsub = typesSubs.get(key);
      try { oldUnsub(); } catch {}
      typesSubs.delete(key);
    }

    const sendUpdate = (updateUint8, meta) => {
      if (wc.isDestroyed()) {
        const fn = typesSubs.get(key);
        if (fn) { try { fn(); } catch {} typesSubs.delete(key); }
        return;
      }
      try {
        const ab = updateUint8.buffer.slice(
          updateUint8.byteOffset,
          updateUint8.byteOffset + updateUint8.byteLength
        );
        wc.send("types:update", { subId, update: ab, meta: meta || {} });
      } catch (error) {
        console.error("[TypesIPC] sendUpdate error:", error);
      }
    };

    const unsubLocal = TypesService.onUpdate(sendUpdate);
    const unsubRemote = TypesService.onRemoteUpdate(sendUpdate);

    const unsubAll = () => {
      try { unsubLocal(); } catch {}
      try { unsubRemote(); } catch {}
    };

    typesSubs.set(key, unsubAll);

    // Clean up when renderer is destroyed (only add listener once per webContents)
    const destroyedKey = `__destroyed_${wc.id}`;
    if (!typesSubs.has(destroyedKey)) {
      typesSubs.set(destroyedKey, true);
      wc.once("destroyed", () => {
        typesSubs.delete(destroyedKey);
        for (const [k, fn] of typesSubs.entries()) {
          if (k.startsWith(`${wc.id}:`)) {
            try { fn(); } catch {}
            typesSubs.delete(k);
          }
        }
      });
    }

    return { ok: true };
  });

  ipcMain.handle("types:unsubscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    const fn = typesSubs.get(key);
    if (fn) {
      try { fn(); } catch {}
      typesSubs.delete(key);
    }
    return { ok: true };
  });
}

module.exports = { registerTypesIPC };
