// src/main/ipc/relations.ipc.js
const { ipcMain } = require("electron");
const ProjectService = require("../services/projectService");
const RelationsService = require("../services/relationsService");
const { editPermissionGuard } = require("./ipcGuard");

// Track per-renderer subscriptions so we can clean them up
// key: `${webContents.id}:${subId}` -> unsubscribe fn
const relationSubs = new Map();

function registerRelationsIPC() {
  ipcMain.handle("relations:get", (_e, id) => {
    return RelationsService.getRelation(id);
  });

  ipcMain.handle("relations:all", (_e, projectPath, params) => {
    // Heal the "init(null, projPath)" path so DB flush/seeding can work once db is ready.
    RelationsService.attachProjectService(ProjectService);
    return RelationsService.getAllRelations(projectPath, params);
  });

  ipcMain.handle("relations:create", (_e, rel) => {
    const g = editPermissionGuard(); if (g) return g;
    return RelationsService.createRelation(ProjectService, rel);
  });

  ipcMain.handle("relations:update", (_e, id, patch) => {
    const g = editPermissionGuard(); if (g) return g;
    return RelationsService.updateRelation(ProjectService, id, patch);
  });

  ipcMain.handle("relations:delete", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return RelationsService.deleteRelations(ProjectService, ids);
  });

  ipcMain.handle("relations:restore", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return RelationsService.restoreRelations(ProjectService, ids);
  });

  ipcMain.handle("relations:hard-delete", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return RelationsService.hardDeleteRelations(ProjectService, ids);
  });

  ipcMain.handle("relations:flush", () => {
    const g = editPermissionGuard(); if (g) return g;
    return RelationsService.flushNow(ProjectService);
  });

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  // Return the current state vector (Uint8Array)
  ipcMain.handle("relations:stateVector", (_e) => {
    return RelationsService.getStateVector();
  });

  /**
   * Return a state update.
   * - If stateVector is provided, returns ONLY the diff missing for that vector.
   * - If omitted/null, returns the full update.
   */
  ipcMain.handle("relations:stateAsUpdate", (_e, stateVector) => {
    const sv =
      stateVector instanceof ArrayBuffer
        ? new Uint8Array(stateVector)
        : stateVector
        ? new Uint8Array(stateVector)
        : null;

    return RelationsService.getStateAsUpdate(sv || undefined);
  });

  /**
   * Apply an update received from your network layer (WebSocket, etc).
   * originMeta may include { peerId, source } and will be tagged remote in the service.
   */
  ipcMain.handle("relations:applyUpdate", (_e, update, originMeta) => {
    const g = editPermissionGuard(); if (g) return g;
    const u =
      update instanceof ArrayBuffer ? new Uint8Array(update) : new Uint8Array(update);
    return RelationsService.applyRemoteUpdate(u, originMeta || {});
  });

  /**
   * Subscribe the renderer to relation updates (both local and remote).
   * We push updates to renderer via: webContents.send("relations:update", { subId, update })
   */
  ipcMain.handle("relations:subscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    // Clean up any stale subscription (e.g., after service reinit or page reload)
    if (relationSubs.has(key)) {
      const oldUnsub = relationSubs.get(key);
      try { oldUnsub(); } catch {}
      relationSubs.delete(key);
    }

    const sendUpdate = (updateUint8, meta) => {
      if (wc.isDestroyed()) {
        const fn = relationSubs.get(key);
        if (fn) { try { fn(); } catch {} relationSubs.delete(key); }
        return;
      }
      try {
        const ab = updateUint8.buffer.slice(
          updateUint8.byteOffset,
          updateUint8.byteOffset + updateUint8.byteLength
        );
        wc.send("relations:update", { subId, update: ab, meta: meta || {} });
      } catch (error) {
        console.error("[RelationsIPC] sendUpdate: error sending update:", error);
      }
    };

    // Subscribe to both local and remote updates
    const unsubLocal = RelationsService.onUpdate(sendUpdate);
    const unsubRemote = RelationsService.onRemoteUpdate(sendUpdate);
    const unsubAll = () => {
      try { unsubLocal(); } catch {}
      try { unsubRemote(); } catch {}
    };

    relationSubs.set(key, unsubAll);
    // Clean up when renderer is destroyed (only add listener once per webContents)
    const destroyedKey = `__destroyed_${wc.id}`;
    if (!relationSubs.has(destroyedKey)) {
      relationSubs.set(destroyedKey, true);
      wc.once("destroyed", () => {
        relationSubs.delete(destroyedKey);
        for (const [k, fn] of relationSubs.entries()) {
          if (k.startsWith(`${wc.id}:`)) {
            try { fn(); } catch {}
            relationSubs.delete(k);
          }
        }
      });
    }

    return { ok: true };
  });

  ipcMain.handle("relations:unsubscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    const fn = relationSubs.get(key);
    if (fn) {
      try { fn(); } catch {}
      relationSubs.delete(key);
    }
    return { ok: true };
  });

  ipcMain.handle("relations:attachProjectService", () => {
    return RelationsService.attachProjectService(ProjectService);
  });
}

module.exports = { registerRelationsIPC };
