// src/main/ipc/module.ipc.js
const { ipcMain, BrowserWindow } = require("electron");
const ModuleService = require("../services/moduleService");
const { editPermissionGuard } = require("./ipcGuard");

function registerModuleIPC() {
  // Preview what will be included in the module (no file written)
  ipcMain.handle("module:preview", (_e, opts) => {
    const preview = ModuleService.previewModule(opts);
    return {
      entityCount: preview.entities.length,
      relationCount: preview.relations.length,
      documentCount: preview.documents.length,
      fileCount: preview.files.length,
      types: preview.types,
      themeCount: preview.themes.length,
      entityTypeCount: Object.keys(preview.types?.entity || {}).length,
      relationTypeCount: Object.keys(preview.types?.relation || {}).length,
    };
  });

  // Export a module to a .gwfm file
  ipcMain.handle("module:export", async (e, moduleName, opts) => {
    const window = BrowserWindow.fromWebContents(e.sender);
    return ModuleService.exportModule(window, moduleName, opts);
  });

  // Open a file dialog and read a .gwfm file for preview
  ipcMain.handle("module:read", async (e) => {
    const window = BrowserWindow.fromWebContents(e.sender);
    return ModuleService.readModuleFile(window);
  });

  // Import a previously-read module payload into the current project
  ipcMain.handle("module:import", async (_e, modulePayload, importOpts) => {
    const g = editPermissionGuard(); if (g) return g;
    return ModuleService.importModule(modulePayload, importOpts);
  });
}

module.exports = { registerModuleIPC };
