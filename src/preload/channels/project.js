const { ipcRenderer } = require("electron");


module.exports = {
    create: (params) => ipcRenderer.invoke("project:create", params),
    open: (projectPath) => ipcRenderer.invoke("project:open", projectPath),
    close: () => ipcRenderer.invoke("project:close"),
    all: (projectsRootDir) => ipcRenderer.invoke("project:all", projectsRootDir),
    current: () => ipcRenderer.invoke("project:current"),
    delete: (projectPath) => ipcRenderer.invoke("project:delete", projectPath)
};