// src/main/ipc/files.ipc.js
const { ipcMain } = require("electron");
const path = require("path");
const os = require("os");
const ProjectService = require("../services/projectService");
const FilesService = require("../services/filesService");
const { editPermissionGuard } = require("./ipcGuard");

/**
 * Reject absolute import source paths that point to sensitive system directories.
 */
function assertSafeImportPaths(absolutePaths) {
  if (!Array.isArray(absolutePaths)) throw new Error("absolutePaths must be an array");
  const blocked = ["/etc", "/System", "/Library", "/private", "/usr", "/bin", "/sbin", "/var"];
  if (process.platform === "win32") {
    blocked.push("C:\\Windows", "C:\\Program Files", "C:\\Program Files (x86)");
  }

  // Sensitive dot-directories that must be blocked even when inside $HOME.
  const BLOCKED_HOME_DOTS = new Set([
    ".ssh", ".gnupg", ".gpg",
    ".aws", ".azure", ".gcloud", ".kube",
    ".docker", ".npmrc",
    ".netrc", ".git-credentials",
    ".bash_history", ".zsh_history", ".sh_history",
    ".bash_profile", ".bashrc", ".zshrc", ".profile",
    ".env",
    ".password-store", ".gnome-keyring",
  ]);

  const homeDir = os.homedir();

  for (const p of absolutePaths) {
    if (typeof p !== "string") throw new Error("Each import path must be a string");
    const resolved = path.resolve(p);
    const parts = resolved.split(path.sep);

    for (const seg of parts) {
      // Any hidden segment (starts with '.') that is one of the explicitly
      // blocked names — regardless of where in the path it appears.
      if (BLOCKED_HOME_DOTS.has(seg.toLowerCase())) {
        throw new Error(`Importing from '${seg}' is not allowed`);
      }

      // Hidden directory segments outside of $HOME are also blocked.
      if (seg.startsWith(".") && seg.length > 1) {
        if (!resolved.startsWith(homeDir + path.sep) && resolved !== homeDir) {
          throw new Error(`Importing from hidden directory '${seg}' outside home is not allowed`);
        }
      }
    }

    for (const b of blocked) {
      if (resolved.startsWith(b + path.sep) || resolved === b) {
        throw new Error(`Importing from system directory is not allowed: ${b}`);
      }
    }
  }
}


function registerFilesIPC() {
  ipcMain.handle("files:tree", (_e, opts) => {
    return FilesService.readFilesTree(ProjectService, opts);
  });

  ipcMain.handle("files:all", (_e, opts) => {
    return FilesService.readFilesFlat(ProjectService, opts);
  });

  // relFiles is relative to <project>/files, e.g. "images/a.png"
  ipcMain.handle("files:read", (_e, relFiles) => {
    return FilesService.readFileBuffer(ProjectService, relFiles);
  });

  ipcMain.handle("files:createFolder", (_, parentRel, name) => {
    const g = editPermissionGuard(); if (g) return g;
    return FilesService.createFolder(ProjectService, parentRel, name);
  });

  ipcMain.handle("files:rename", (_, relFiles, newName) => {
    const g = editPermissionGuard(); if (g) return g;
    return FilesService.renameEntry(ProjectService, relFiles, newName);
  });

  ipcMain.handle("files:move", (_, relFiles, newParentRel, newName) => {
    const g = editPermissionGuard(); if (g) return g;
    return FilesService.moveEntry(ProjectService, relFiles, newParentRel, newName);
  });

  // Delete file/folder
  ipcMain.handle("files:delete", (_, relFiles) => {
    const g = editPermissionGuard(); if (g) return g;
    return FilesService.deleteEntry(ProjectService, relFiles);
  });

  // Import external files from disk into project files directory
  ipcMain.handle("files:importFiles", (_, absolutePaths, destRelFiles) => {
    const g = editPermissionGuard(); if (g) return g;
    assertSafeImportPaths(absolutePaths);
    return FilesService.importFiles(ProjectService, absolutePaths, destRelFiles);
  });

  // Write dropped file data (bytes + name) into project files directory
  ipcMain.handle("files:writeDroppedFiles", (_, filesData, destRelFiles) => {
    const g = editPermissionGuard(); if (g) return g;
    return FilesService.writeDroppedFiles(ProjectService, filesData, destRelFiles);
  });

}

module.exports = { registerFilesIPC };
