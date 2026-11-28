// src/preload/api/entities.js
const { ipcRenderer } = require("electron");

module.exports = {
  // ----------------------------
  // Existing CRUD
  // ----------------------------
  get: (id) => ipcRenderer.invoke("entities:get", id),
  all: (projectPath, params) => ipcRenderer.invoke("entities:all", projectPath, params),
  create: (entity) => ipcRenderer.invoke("entities:create", entity),
  update: (id, patch) => ipcRenderer.invoke("entities:update", id, patch),
  delete: (ids) => ipcRenderer.invoke("entities:delete", ids),
  restore: (ids) => ipcRenderer.invoke("entities:restore", ids),
  hardDelete: (ids) => ipcRenderer.invoke("entities:hard-delete", ids),
  flush: () => ipcRenderer.invoke("entities:flush"),

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  // Get current state vector (Uint8Array)
  stateVector: () => ipcRenderer.invoke("entities:stateVector"),

  // Get full state update OR diff vs provided vector
  stateAsUpdate: (stateVector) =>
    ipcRenderer.invoke("entities:stateAsUpdate", stateVector),

  // Apply update received from network/relay
  applyUpdate: (update, originMeta) =>
    ipcRenderer.invoke("entities:applyUpdate", update, originMeta),

  // Subscribe to local updates emitted from main
  subscribe: (subId = "default") => {
    return ipcRenderer.invoke("entities:subscribe", subId);
  },

  unsubscribe: (subId = "default") => {
    return ipcRenderer.invoke("entities:unsubscribe", subId);
  },

  // Optional: ensure DB-backed projectService is attached
  attachProjectService: () =>
    ipcRenderer.invoke("entities:attachProjectService"),

  // ----------------------------
  // Event listener helper
  // ----------------------------
  // Usage:
  //   const off = window.api.entities.onUpdate(({ update, meta }) => { ... });
  //   off(); // to remove listener
  onUpdate: (handler) => {
    if (typeof handler !== "function") return () => {};

    const listener = (_event, payload) => {
      handler(payload);
    };
    ipcRenderer.on("entities:update", listener);

    return () => {
      ipcRenderer.removeListener("entities:update", listener);
    };
  },
};
