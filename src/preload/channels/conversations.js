// src/preload/channels/conversations.js
const { ipcRenderer } = require("electron");

module.exports = {
  all:        (params)      => ipcRenderer.invoke("conversations:all", params),
  get:        (id)          => ipcRenderer.invoke("conversations:get", id),
  create:     (data)        => ipcRenderer.invoke("conversations:create", data),
  update:     (id, patch)   => ipcRenderer.invoke("conversations:update", id, patch),
  delete:     (id)          => ipcRenderer.invoke("conversations:delete", id),
  restore:    (id)          => ipcRenderer.invoke("conversations:restore", id),
  hardDelete: (id)          => ipcRenderer.invoke("conversations:hard-delete", id),
};
