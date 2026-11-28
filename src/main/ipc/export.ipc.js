// src/main/ipc/export.ipc.js
const { ipcMain, BrowserWindow } = require("electron");
const path = require("path");
const ProjectService = require("../services/projectService");
const ExportService = require("../services/export/exportService");
const ImportService = require("../services/export/importService");
const { editPermissionGuard } = require("./ipcGuard");

function registerExportIPC() {
  // Check if a document has media sections (used for GWFD pre-export prompt)
  ipcMain.handle("export:check-media", (_e, docId) => {
    return ExportService.checkDocumentMedia(docId);
  });

  // Export a document to a file
  ipcMain.handle("export:document", async (e, docId, format, opts = {}) => {
    const window = BrowserWindow.fromWebContents(e.sender);
    const cur = ProjectService.getCurrentProject();
    const filesRoot = cur?.projectPath
      ? path.join(cur.projectPath, "files")
      : "";

    return ExportService.exportDocument(window, docId, format, {
      ...opts,
      filesRoot,
    });
  });

  // Import a file into an existing document
  ipcMain.handle("import:document", async (e, docId) => {
    const g = editPermissionGuard(); if (g) return g;
    const window = BrowserWindow.fromWebContents(e.sender);
    const cur = ProjectService.getCurrentProject();
    const filesRoot = cur?.projectPath
      ? path.join(cur.projectPath, "files")
      : "";

    return ImportService.importDocument(window, ProjectService, docId, {
      filesRoot,
    });
  });

  // Compile multiple documents into a single export file
  ipcMain.handle("export:compile", async (e, payload, format) => {
    const window = BrowserWindow.fromWebContents(e.sender);
    const cur = ProjectService.getCurrentProject();
    const filesRoot = cur?.projectPath
      ? path.join(cur.projectPath, "files")
      : "";

    return ExportService.compileDocuments(window, payload, format, {
      filesRoot,
    });
  });
}

module.exports = { registerExportIPC };
