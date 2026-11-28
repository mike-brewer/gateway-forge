// src/preload/api/documents.js
const { ipcRenderer } = require("electron");

module.exports = {
  // ----------------------------
  // Existing CRUD
  // ----------------------------
  get: (id) => ipcRenderer.invoke("documents:get", id),
  all: (projectPath, params) => ipcRenderer.invoke("documents:all", projectPath, params),
  create: (document) => ipcRenderer.invoke("documents:create", document),
  update: (id, patch) => ipcRenderer.invoke("documents:update", id, patch),
  delete: (ids) => ipcRenderer.invoke("documents:delete", ids),
  restore: (ids) => ipcRenderer.invoke("documents:restore", ids),
  hardDelete: (ids) => ipcRenderer.invoke("documents:hard-delete", ids),
  flush: () => ipcRenderer.invoke("documents:flush"),

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  // Get current state vector (Uint8Array)
  stateVector: () => ipcRenderer.invoke("documents:stateVector"),

  // Get full state update OR diff vs provided vector
  stateAsUpdate: (stateVector) =>
    ipcRenderer.invoke("documents:stateAsUpdate", stateVector),

  // Apply update received from network/relay
  applyUpdate: (update, originMeta) =>
    ipcRenderer.invoke("documents:applyUpdate", update, originMeta),

  // Subscribe to local updates emitted from main
  subscribe: (subId = "default") => {
    return ipcRenderer.invoke("documents:subscribe", subId);
  },

  unsubscribe: (subId = "default") => {
    return ipcRenderer.invoke("documents:unsubscribe", subId);
  },

  // Optional: ensure DB-backed projectService is attached
  attachProjectService: () =>
    ipcRenderer.invoke("documents:attachProjectService"),

  // ----------------------------
  // Markdown (CodeMirror 6) support
  // ----------------------------
  getMarkdownText: (documentId) => 
    ipcRenderer.invoke("documents:getMarkdownText", documentId),

  updateMarkdownText: (documentId, content, originMeta) => 
    ipcRenderer.invoke("documents:updateMarkdownText", documentId, content, originMeta),

  applyDelta: (documentId, changes, originMeta) =>
    ipcRenderer.invoke("documents:applyDelta", documentId, changes, originMeta),

  // ----------------------------
  // Event listener helper
  // ----------------------------
  // Usage:
  //   const off = window.api.documents.onUpdate((payload) => { ... });
  //   off(); // to remove listener
  onUpdate: (handler) => {
    if (typeof handler !== "function") return () => {};

    const listener = (_event, payload) => {
      handler(payload);
    };
    ipcRenderer.on("documents:update", listener);

    return () => {
      ipcRenderer.removeListener("documents:update", listener);
    };
  },
};
