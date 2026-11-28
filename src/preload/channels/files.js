const { ipcRenderer } = require("electron");


module.exports = {
    // Core file operations
    all: (params) => ipcRenderer.invoke("files:all", params),
    tree: (params) => ipcRenderer.invoke("files:tree", params),
    read: (relFiles) => ipcRenderer.invoke("files:read", relFiles),

    // File/folder mutations
    createFolder: (parentRelFiles, folderName) => ipcRenderer.invoke("files:createFolder", parentRelFiles, folderName),
    rename: (relFiles, newName) => ipcRenderer.invoke("files:rename", relFiles, newName),
    move: (relFiles, newParentRel, newName) => ipcRenderer.invoke("files:move", relFiles, newParentRel, newName),
    delete: (relFiles) => ipcRenderer.invoke("files:delete", relFiles),

    // Import external files from disk into project files directory
    importFiles: (absolutePaths, destRelFiles) => ipcRenderer.invoke("files:importFiles", absolutePaths, destRelFiles),

    // Write dropped file data (bytes + name) into project files directory
    writeDroppedFiles: (filesData, destRelFiles) => ipcRenderer.invoke("files:writeDroppedFiles", filesData, destRelFiles),
};