const { ipcRenderer } = require("electron");

module.exports = {
    meta: (relFiles) => ipcRenderer.invoke("tiles:meta", relFiles),
    get: (relFiles, z, x, y) => ipcRenderer.invoke("tiles:get", relFiles, z, x, y),
    invalidate: (relFiles) => ipcRenderer.invoke("tiles:invalidate", relFiles),
};
