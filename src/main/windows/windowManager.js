const { BrowserWindow, app, nativeTheme } = require("electron");
const path = require("path");


nativeTheme.themeSource = 'dark';

let mainWindow = null;

function getMainWindow() {
  return mainWindow;
}

function createMainWindow(config) {

  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, 'icon.png')
    : path.join(__dirname, '..', '..', '..', 'resources', 'icon.png');

  mainWindow = new BrowserWindow({
    width: config?.width ?? 1200,
    height: config?.height ?? 800,
    icon: iconPath,
    webPreferences: {
      preload: config?.preloadPath,
      contextIsolation: config?.contextIsolation ?? true,
      nodeIntegration: config?.nodeIntegration ?? false,
      // NOTE: sandbox: true is recommended for security but requires refactoring
      // the preload to not use require() (e.g., bundle with esbuild/webpack).
      // The preload currently uses require('path') and require() for channel files,
      // which are unavailable when sandbox is enabled.
      sandbox: config?.sandbox ?? false
    }
  });

  const isDev = !app.isPackaged;

  // If env var isn't set, assume Vite default dev server in dev mode
  const devUrl = isDev 
    ? "http://localhost:5173" 
    : null;

  if (devUrl) {
    mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(
        config?.indexFilePath
    );
  }
  mainWindow.setMenu(null);
};








module.exports = { 
    createMainWindow,
    getMainWindow,
};