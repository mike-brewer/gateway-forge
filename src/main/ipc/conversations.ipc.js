// src/main/ipc/conversations.ipc.js
const { ipcMain } = require("electron");
const ProjectService = require("../services/projectService");
const ConversationsService = require("../services/conversationsService");
const { editPermissionGuard } = require("./ipcGuard");

function registerConversationsIPC() {
  ipcMain.handle("conversations:all", (_e, params) => {
    return ConversationsService.getAllConversations(ProjectService, params);
  });

  ipcMain.handle("conversations:get", (_e, id) => {
    return ConversationsService.getConversation(ProjectService, id);
  });

  ipcMain.handle("conversations:create", (_e, data) => {
    const g = editPermissionGuard(); if (g) return g;
    return ConversationsService.createConversation(ProjectService, data);
  });

  ipcMain.handle("conversations:update", (_e, id, patch) => {
    const g = editPermissionGuard(); if (g) return g;
    return ConversationsService.updateConversation(ProjectService, id, patch);
  });

  ipcMain.handle("conversations:delete", (_e, id) => {
    const g = editPermissionGuard(); if (g) return g;
    return ConversationsService.deleteConversation(ProjectService, id);
  });

  ipcMain.handle("conversations:restore", (_e, id) => {
    const g = editPermissionGuard(); if (g) return g;
    return ConversationsService.restoreConversation(ProjectService, id);
  });

  ipcMain.handle("conversations:hard-delete", (_e, id) => {
    const g = editPermissionGuard(); if (g) return g;
    return ConversationsService.hardDeleteConversation(ProjectService, id);
  });
}

module.exports = { registerConversationsIPC };
