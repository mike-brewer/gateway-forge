// src/preload/channels/state.js
const { ipcRenderer } = require("electron");

module.exports = {
  get: (projectPath) => ipcRenderer.invoke("state:get", projectPath),
  update: (patch) => ipcRenderer.invoke("state:update", patch),
  set: (nextState) => ipcRenderer.invoke("state:set", nextState),
  reset: () => ipcRenderer.invoke("state:reset"),
};
