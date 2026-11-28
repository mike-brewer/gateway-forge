// src/preload/handlers/projectMeta.js
const { ipcRenderer } = require("electron");

module.exports = {
  get: (projectPath) => ipcRenderer.invoke("projectMeta:get", projectPath),
  update: (patch, projectPath) => ipcRenderer.invoke("projectMeta:update", patch, projectPath),
  set: (nextMeta, projectPath) => ipcRenderer.invoke("projectMeta:set", nextMeta, projectPath),
};
