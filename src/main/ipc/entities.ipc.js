// src/main/ipc/entities.ipc.js
const { ipcMain } = require("electron");
const ProjectService = require("../services/projectService");
const EntitiesService = require("../services/entitiesService");
const { editPermissionGuard } = require("./ipcGuard");

// Track per-renderer subscriptions so we can clean them up
// key: `${webContents.id}:${subId}` -> unsubscribe fn
const entitySubs = new Map();

function registerEntitiesIPC() {
  ipcMain.handle("entities:get", (_e, id) => {
    return EntitiesService.getEntity(id);
  });

  ipcMain.handle("entities:all", (_e, projectPath, params) => {
    // This call might have triggered init(null, projectPath) inside the service.
    // Attach ProjectService so dirty flush + seeding works once db is ready.
    EntitiesService.attachProjectService(ProjectService);
    return EntitiesService.getAllEntities(projectPath, params);
  });

  ipcMain.handle("entities:create", (_e, entity) => {
    const g = editPermissionGuard(); if (g) return g;
    return EntitiesService.createEntity(ProjectService, entity);
  });

  ipcMain.handle("entities:update", (_e, id, patch) => {
    const g = editPermissionGuard(); if (g) return g;
    return EntitiesService.updateEntity(ProjectService, id, patch);
  });

  ipcMain.handle("entities:delete", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return EntitiesService.deleteEntities(ProjectService, ids);
  });

  ipcMain.handle("entities:restore", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return EntitiesService.restoreEntities(ProjectService, ids);
  });

  ipcMain.handle("entities:hard-delete", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return EntitiesService.hardDeleteEntities(ProjectService, ids);
  });

  // optional (handy)
  ipcMain.handle("entities:flush", () => {
    const g = editPermissionGuard(); if (g) return g;
    return EntitiesService.flushNow(ProjectService);
  });

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  // Return the current state vector (Uint8Array)
  ipcMain.handle("entities:stateVector", (_e) => {
    return EntitiesService.getStateVector();
  });

  /**
   * Return a state update.
   * - If stateVector is provided, returns ONLY the diff missing for that vector.
   * - If omitted/null, returns the full update.
   */
  ipcMain.handle("entities:stateAsUpdate", (_e, stateVector) => {
    // stateVector can arrive as ArrayBuffer in IPC; normalize:
    const sv =
      stateVector instanceof ArrayBuffer
        ? new Uint8Array(stateVector)
        : stateVector
        ? new Uint8Array(stateVector)
        : null;

    return EntitiesService.getStateAsUpdate(sv || undefined);
  });

  /**
   * Apply an update received from your network layer (WebSocket, etc).
   * originMeta may include { peerId, source } and will be tagged remote in the service.
   */
  ipcMain.handle("entities:applyUpdate", (_e, update, originMeta) => {
    const g = editPermissionGuard(); if (g) return g;
    const u =
      update instanceof ArrayBuffer ? new Uint8Array(update) : new Uint8Array(update);
    return EntitiesService.applyRemoteUpdate(u, originMeta || {});
  });

  /**
   * Subscribe the renderer to entity updates (both local and remote).
   * We push updates to renderer via: webContents.send("entities:update", { subId, update })
   *
   * Usage (renderer):
   *   await window.api.entities.subscribe("main");
   *   window.api.on("entities:update", (payload) => { ...apply to client-side ydoc... })
   *   await window.api.entities.unsubscribe("main");
   */
  ipcMain.handle("entities:subscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    // Clean up any stale subscription (e.g., after service reinit or page reload)
    if (entitySubs.has(key)) {
      const oldUnsub = entitySubs.get(key);
      try { oldUnsub(); } catch {}
      entitySubs.delete(key);
    }

    const sendUpdate = (updateUint8, meta) => {
      if (wc.isDestroyed()) {
        const fn = entitySubs.get(key);
        if (fn) { try { fn(); } catch {} entitySubs.delete(key); }
        return;
      }
      try {
        // Send as ArrayBuffer to avoid Node Buffer quirks across IPC
        const ab = updateUint8.buffer.slice(
          updateUint8.byteOffset,
          updateUint8.byteOffset + updateUint8.byteLength
        );
        wc.send("entities:update", { subId, update: ab, meta: meta || {} });
      } catch (error) {
        console.error("[EntitiesIPC] sendUpdate: error sending update:", error);
      }
    };

    // Subscribe to both local and remote updates
    const unsubLocal = EntitiesService.onUpdate(sendUpdate);
    const unsubRemote = EntitiesService.onRemoteUpdate(sendUpdate);
    const unsubAll = () => {
      try { unsubLocal(); } catch {}
      try { unsubRemote(); } catch {}
    };

    entitySubs.set(key, unsubAll);
    // Clean up when renderer is destroyed (only add listener once per webContents)
    const destroyedKey = `__destroyed_${wc.id}`;
    if (!entitySubs.has(destroyedKey)) {
      entitySubs.set(destroyedKey, true);
      wc.once("destroyed", () => {
        entitySubs.delete(destroyedKey);
        for (const [k, fn] of entitySubs.entries()) {
          if (k.startsWith(`${wc.id}:`)) {
            try { fn(); } catch {}
            entitySubs.delete(k);
          }
        }
      });
    }

    return { ok: true };
  });

  ipcMain.handle("entities:unsubscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    const fn = entitySubs.get(key);
    if (fn) {
      try { fn(); } catch {}
      entitySubs.delete(key);
    }
    return { ok: true };
  });

  // If you want an explicit call from renderer after project open:
  ipcMain.handle("entities:attachProjectService", () => {
    return EntitiesService.attachProjectService(ProjectService);
  });
}

module.exports = { registerEntitiesIPC };
