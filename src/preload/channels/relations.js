// src/preload/api/relations.js
const { ipcRenderer } = require("electron");

module.exports = {
  // ----------------------------
  // Existing CRUD
  // ----------------------------
  get: (id) => ipcRenderer.invoke("relations:get", id),
  all: (projectPath, params) => ipcRenderer.invoke("relations:all", projectPath, params),
  create: (relation) => ipcRenderer.invoke("relations:create", relation),
  update: (id, patch) => ipcRenderer.invoke("relations:update", id, patch),
  delete: (ids) => ipcRenderer.invoke("relations:delete", ids),
  restore: (ids) => ipcRenderer.invoke("relations:restore", ids),
  hardDelete: (ids) => ipcRenderer.invoke("relations:hard-delete", ids),
  flush: () => ipcRenderer.invoke("relations:flush"),

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  // Get current state vector (Uint8Array)
  stateVector: () => ipcRenderer.invoke("relations:stateVector"),

  // Get full state update OR diff vs provided vector
  stateAsUpdate: (stateVector) =>
    ipcRenderer.invoke("relations:stateAsUpdate", stateVector),

  // Apply update received from network/relay
  applyUpdate: (update, originMeta) =>
    ipcRenderer.invoke("relations:applyUpdate", update, originMeta),

  // Subscribe to local updates emitted from main
  subscribe: (subId = "default") => {
    return ipcRenderer.invoke("relations:subscribe", subId);
  },

  unsubscribe: (subId = "default") => {
    return ipcRenderer.invoke("relations:unsubscribe", subId);
  },

  // Optional: ensure DB-backed projectService is attached
  attachProjectService: () =>
    ipcRenderer.invoke("relations:attachProjectService"),

  // ----------------------------
  // Event listener helper
  // ----------------------------
  onUpdate: (handler) => {
    if (typeof handler !== "function") return () => {};

    const listener = (_event, payload) => {
      handler(payload);
    };
    ipcRenderer.on("relations:update", listener);

    return () => {
      ipcRenderer.removeListener("relations:update", listener);
    };
  },
};
