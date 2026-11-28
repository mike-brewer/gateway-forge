// src/main/ipc/projectMeta.ipc.js
const { ipcMain } = require("electron");
const ProjectService = require("../services/projectService");
const ProjectMetaService = require("../services/projectMetaService");
const { editPermissionGuard } = require("./ipcGuard");

function requireProjectPath() {
  const cur = ProjectService.getCurrentProject();
  const projectPath = cur?.projectPath;
  if (!projectPath) throw new Error("No project open");
  return projectPath;
}

function registerProjectMetaIPC() {
  ipcMain.handle("projectMeta:get", (_e) => {
    const projectPath = requireProjectPath();
    return ProjectMetaService.loadProjectMeta(projectPath);
  });

  ipcMain.handle("projectMeta:update", (_e, patch) => {
    const g = editPermissionGuard(); if (g) return g;
    const projectPath = requireProjectPath();
    // Allowlist writable fields to prevent a compromised renderer from
    // overwriting immutable fields like `id` which would break collab and billing.
    const ALLOWED_KEYS = new Set(['name', 'description', 'coverImage', 'isHosted', 'membership', 'hosting']);
    const safePatch = {};
    for (const k of Object.keys(patch || {})) {
      if (ALLOWED_KEYS.has(k)) safePatch[k] = patch[k];
    }
    return ProjectMetaService.updateProjectMeta(projectPath, safePatch);
  });

  ipcMain.handle("projectMeta:set", (_e, nextMeta) => {
    const g = editPermissionGuard(); if (g) return g;
    const projectPath = requireProjectPath();
    return ProjectMetaService.saveProjectMeta(projectPath, nextMeta);
  });
}

module.exports = { registerProjectMetaIPC };
