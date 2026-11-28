// src/preload/channels/module.js
const { ipcRenderer } = require("electron");

module.exports = {
  // Preview what the export will contain (returns counts, no file written)
  preview: (opts) => ipcRenderer.invoke("module:preview", opts),

  // Export a module to a .gwfm file (opens save dialog)
  exportModule: (moduleName, opts) =>
    ipcRenderer.invoke("module:export", moduleName, opts),

  // Open a .gwfm file for import preview (opens file dialog)
  readModule: () => ipcRenderer.invoke("module:read"),

  // Import a module payload into the current project
  importModule: (modulePayload, importOpts) =>
    ipcRenderer.invoke("module:import", modulePayload, importOpts),
};
