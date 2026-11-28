const { ipcRenderer } = require("electron");


module.exports = {
    get: () => ipcRenderer.invoke("config:get"),
    update: (patch) => ipcRenderer.invoke("config:update", patch),

    system: () => ipcRenderer.invoke("config:system"),

    selectDirectory: () => ipcRenderer.invoke("config:select-directory")
};