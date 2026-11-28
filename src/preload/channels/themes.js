const { ipcRenderer } = require("electron");


module.exports = {
    get: () => ipcRenderer.invoke("themes:get"),
    update: (patch) => ipcRenderer.invoke("themes:update", patch)
};