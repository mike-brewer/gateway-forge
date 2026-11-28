const { ipcMain, app, dialog } = require("electron");
const ConfigService = require("../services/configService");

function registerConfigIPC() {
  ipcMain.handle("config:get", () => {
    return ConfigService.loadConfig();
  });

  ipcMain.handle("config:update", (_e, patch) => {
    return ConfigService.updateConfig(patch);
  });

  ipcMain.handle("config:system", () => {
    return {
      platform: process.platform,
      arch: process.arch,
      version: app.getVersion()
    };
  });


  ipcMain.handle("config:select-directory", async (_e) => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory']
    });
    if (result.canceled || result.filePaths.length === 0) {
      return null;
    };
    
    let dir = result.filePaths[0];
    ConfigService.updateConfig({ projectDir: dir });
    return dir;
  });

}

module.exports = { registerConfigIPC };
