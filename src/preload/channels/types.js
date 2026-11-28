const { ipcRenderer } = require("electron");

module.exports ={
    load: (projectPath) => ipcRenderer.invoke("types:load", { projectPath }),
    save: (nextTypes, projectPath) => ipcRenderer.invoke("types:save", { nextTypes, projectPath }),
    update: (patch, projectPath) => ipcRenderer.invoke("types:update", { patch, projectPath }),
    reset: (projectPath) => ipcRenderer.invoke("types:reset", { projectPath }),
    clearCache: (projectPath) => ipcRenderer.invoke("types:clearCache", { projectPath }),

    // ----------------------------
    // Collaboration primitives
    // ----------------------------
    stateVector: () => ipcRenderer.invoke("types:stateVector"),
    stateAsUpdate: (stateVector) => ipcRenderer.invoke("types:stateAsUpdate", stateVector),
    applyUpdate: (update, originMeta) => ipcRenderer.invoke("types:applyUpdate", update, originMeta),

    subscribe: (subId = "default") => ipcRenderer.invoke("types:subscribe", subId),
    unsubscribe: (subId = "default") => ipcRenderer.invoke("types:unsubscribe", subId),

    // Event listener for pushed updates from main process
    onUpdate: (handler) => {
        if (typeof handler !== "function") return () => {};
        const listener = (_event, payload) => handler(payload);
        ipcRenderer.on("types:update", listener);
        return () => ipcRenderer.removeListener("types:update", listener);
    },
};
