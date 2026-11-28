const { ipcMain, app } = require("electron");
const path = require("path");
const fs = require("fs");
const ProjectService = require("../services/projectService");
const ConfigService = require("../services/configService");

/**
 * Validate that a project path is inside the configured projectDir.
 * Prevents path traversal or operations on arbitrary filesystem locations.
 * Uses fs.realpathSync to resolve symlinks (e.g. iCloud Drive, /private/var)
 * so the containment check works regardless of how each path was originally stored.
 */
function assertProjectPath(projectPath) {
  if (!projectPath || typeof projectPath !== "string") {
    throw new Error("Invalid project path");
  }
  const config = ConfigService.getConfig();
  const projectDir = config?.projectDir;
  if (!projectDir) {
    throw new Error("No project directory configured");
  }

  let resolved, resolvedRoot;
  try {
    resolved = fs.realpathSync(projectPath);
  } catch {
    // Path doesn't exist yet or can't be resolved — fall back to path.resolve
    resolved = path.resolve(projectPath);
  }
  try {
    resolvedRoot = fs.realpathSync(projectDir);
  } catch {
    resolvedRoot = path.resolve(projectDir);
  }

  if (!resolved.startsWith(resolvedRoot + path.sep) && resolved !== resolvedRoot) {
    throw new Error("Project path is outside the configured projects directory");
  }
  return resolved;
}


function registerProjectIPC() {
    ipcMain.handle("project:create", (_e, params) => {
        // Validate that the project name (after sanitization) cannot escape
        // the configured projects root directory (path traversal guard, C-2).
        if (!params?.name || typeof params.name !== "string") {
            throw new Error("Invalid project name");
        }
        const config = ConfigService.getConfig();
        const projectDir = config?.projectDir;
        if (!projectDir) throw new Error("No project directory configured");
        // Strip any traversal sequences from the raw name before path-checking.
        const safeName = String(params.name).trim().replace(/\.\./g, "").replace(/[\/\\]/g, "");
        if (!safeName) throw new Error("Project name resolves to empty after sanitization");
        const resolvedRoot = path.resolve(projectDir);
        const testPath = path.resolve(path.join(resolvedRoot, safeName));
        if (!testPath.startsWith(resolvedRoot + path.sep) && testPath !== resolvedRoot) {
            throw new Error("Project path would be outside the configured projects directory");
        }
        return ProjectService.createProject(params);
    });

    ipcMain.handle("project:open", (_e, projectPath) => {
        assertProjectPath(projectPath);
        return ProjectService.openProject(projectPath);
    });

    ipcMain.handle("project:close", (_e) => {
        return ProjectService.closeCurrent();
    });

    ipcMain.handle("project:all", (_e) => {
        const config = ConfigService.getConfig();
        return ProjectService.getAllProjectsInDir(config.projectDir);
    });

    ipcMain.handle("project:current", (_e) => {
        return ProjectService.getCurrentProject();
    });

    ipcMain.handle("project:delete", (_e, projectPath) => {
        assertProjectPath(projectPath);
        return ProjectService.deleteProject(projectPath);
    });
};




module.exports = { registerProjectIPC };