const { ipcRenderer } = require("electron");

module.exports = {
    openExternal: (url) => ipcRenderer.invoke("window:open-external", url),
    isOnline: () => ipcRenderer.invoke("window:is-online"),
    updateTitle: (title) => ipcRenderer.invoke("window:update-title", title),
};
