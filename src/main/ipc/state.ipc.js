// src/main/ipc/state.ipc.js
const { ipcMain } = require("electron");
const projectService = require("../services/projectService");
const stateService = require("../services/stateService");
// Note: state.json is local UI state (workspace, sidepanel, camera, etc.)
// and is NOT guarded by editPermissionGuard — all users can modify their own view.


function requireProjectPath() {
  const cur = projectService.getCurrentProject();
  const projectPath = cur?.projectPath;
  if (!projectPath) throw new Error("No project open");
  return projectPath;
}

const _ipcTag = '[StateIPC]';

function registerStateIPC() {
  ipcMain.handle("state:get", (_e) => {
    console.log(_ipcTag, 'state:get called');
    try {
      const projectPath = requireProjectPath();
      console.log(_ipcTag, 'state:get — projectPath:', projectPath);
      const result = stateService.loadState(projectPath);
      console.log(_ipcTag, 'state:get — result keys:', result ? Object.keys(result) : null, 'hasLayouts:', !!result?.layouts, 'hasUI:', !!result?.ui);
      return result;
    } catch (err) {
      console.error(_ipcTag, 'state:get THREW:', err.message);
      throw err;
    }
  });

  ipcMain.handle("state:update", (_e, patch) => {
    console.log(_ipcTag, 'state:update called', { patchKeys: patch ? Object.keys(patch) : null });
    try {
      const projectPath = requireProjectPath();
      const result = stateService.updateState(projectPath, patch);
      console.log(_ipcTag, 'state:update SUCCESS');
      return result;
    } catch (err) {
      console.error(_ipcTag, 'state:update THREW:', err.message);
      throw err;
    }
  });

  ipcMain.handle("state:set", (_e, nextState) => {
    console.log(_ipcTag, 'state:set called');
    try {
      const projectPath = requireProjectPath();
      const result = stateService.saveState(projectPath, nextState);
      console.log(_ipcTag, 'state:set SUCCESS');
      return result;
    } catch (err) {
      console.error(_ipcTag, 'state:set THREW:', err.message);
      throw err;
    }
  });

  ipcMain.handle("state:reset", () => {
    console.log(_ipcTag, 'state:reset called');
    try {
      const projectPath = requireProjectPath();
      const result = stateService.resetState(projectPath);
      console.log(_ipcTag, 'state:reset SUCCESS');
      return result;
    } catch (err) {
      console.error(_ipcTag, 'state:reset THREW:', err.message);
      throw err;
    }
  });
}

module.exports = { registerStateIPC };
