const { app, BrowserWindow, protocol, session } = require("electron");
const path = require('path');
const fs = require('fs');

const { createMainWindow } = require("./windows/windowManager");
const { registerConfigIPC } = require("./ipc/config.ipc");
const { registerThemesIPC } = require("./ipc/themes.ipc");
const { registerProjectIPC } = require("./ipc/project.ipc");
const { registerProjectMetaIPC } = require("./ipc/projectMeta.ipc");
const { registerStateIPC } = require("./ipc/state.ipc");
const { registerEntitiesIPC } = require("./ipc/entities.ipc");
const { registerTypesIPC } = require("./ipc/types.ipc");
const { registerRelationsIPC } = require("./ipc/relations.ipc");
const { registerDocumentsIPC } = require("./ipc/document.ipc");
const { registerFilesIPC } = require("./ipc/files.ipc");
const { registerTilesIPC } = require("./ipc/tiles.ipc");
const { registerWindowIPC } = require("./ipc/window.ipc");
const { registerExportIPC } = require("./ipc/export.ipc");
const { registerModuleIPC } = require("./ipc/module.ipc");
const { registerConversationsIPC } = require("./ipc/conversations.ipc");
const { TILE_PROTOCOL_SCHEME, createTileProtocolHandler } = require("./protocols/tileProtocol");



const { flushAndCloseProject } = require("./utils/shutdown");

protocol.registerSchemesAsPrivileged([
  {
    scheme: TILE_PROTOCOL_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true,
    },
  },
]);


// ---- Clear corrupt Service Worker storage to prevent DB IO errors ----
// Chromium's service_worker_storage can become corrupted and block network
// requests (including Firebase Auth), so we wipe it on every cold start.
function clearServiceWorkerStorage() {
  try {
    const userDataPath = app.getPath("userData");
    const swPath = path.join(userDataPath, "Service Worker");
    if (fs.existsSync(swPath)) {
      fs.rmSync(swPath, { recursive: true, force: true });
      console.log("[Main] Cleared corrupt Service Worker storage");
    }
  } catch (err) {
    console.warn("[Main] Could not clear Service Worker storage:", err.message);
  }
}
clearServiceWorkerStorage();


// ---- global error safety: log but never show a dialog for transient errors ----
process.on("unhandledRejection", (reason) => {
  console.error("[Main] Unhandled Promise rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("[Main] Uncaught exception:", err);
});









app.whenReady().then(() => {

  protocol.handle(TILE_PROTOCOL_SCHEME, createTileProtocolHandler());

    // ---- Grant media permissions for embedded content (YouTube, etc.) ----
    // clipboard-read is restricted to trusted app origins to prevent embedded
    // content (e.g. iframes) from silently reading clipboard data.
    session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
      if (permission === 'clipboard-read') {
        const url = webContents.getURL();
        const isTrusted = url.startsWith('app://') || url.startsWith('http://localhost') || url.startsWith('https://localhost');
        return callback(isTrusted);
      }
      const allowed = ['media', 'mediaKeySystem', 'fullscreen', 'clipboard-sanitized-write', 'pointerLock'];
      callback(allowed.includes(permission));
    });

    registerConfigIPC();
    registerThemesIPC();
    registerProjectIPC();
    registerProjectMetaIPC();
    registerTypesIPC();
    registerStateIPC();
    registerEntitiesIPC();
    registerRelationsIPC();
    registerDocumentsIPC();
    registerFilesIPC();
    registerTilesIPC();
    registerWindowIPC();
    registerExportIPC();
    registerModuleIPC();
    registerConversationsIPC();


    createMainWindow({
        preloadPath: path.join(__dirname, "..", "preload", "index.js"),
        indexFilePath: path.join(__dirname, "..", "..", "dist", "renderer", "index.html"),
    });
});

// Guard against double flush: on Windows/Linux, window-all-closed fires first
// (which calls app.quit()), then before-quit fires — causing a second flush on
// an already-closed DB. Use a flag to ensure only one flush ever happens.
let _hasFlushed = false;
function _safeFlushAndClose() {
    if (_hasFlushed) return;
    _hasFlushed = true;
    flushAndCloseProject();
}

app.on("window-all-closed", () => {
    _safeFlushAndClose();

    if (process.platform !== "darwin") 
        app.quit();
});


app.on("before-quit", () => {
    _safeFlushAndClose();
});


app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) 
        createMainWindow({
            preloadPath: path.join(__dirname, "..", "preload", "index.js"),
            indexFilePath: path.join(__dirname, "..", "..", "dist", "renderer", "index.html"),
        });
});
