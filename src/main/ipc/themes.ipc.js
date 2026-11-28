const { ipcMain, app, dialog } = require("electron");
const ThemesService = require("../services/themeService");

function registerThemesIPC() {
  ipcMain.handle("themes:get", () => {
    return ThemesService.loadThemes();
  });

  ipcMain.handle("themes:update", (_e, patch) => {
    return ThemesService.updateThemes(patch);
  });
}

module.exports = { registerThemesIPC };