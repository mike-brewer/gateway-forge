// src/main/ipc/documents.ipc.js
const { ipcMain } = require("electron");
const ProjectService = require("../services/projectService");

// NOTE: your service file name has been both documentsService.js and documentService.js in snippets.
// Use the one that actually exists in your codebase.
// If the file is src/main/services/documentsService.js, then require("../services/documentsService")
const DocumentsService = require("../services/documentService");
const { editPermissionGuard } = require("./ipcGuard");

// Track per-renderer subscriptions so we can clean them up
// key: `${webContents.id}:${subId}` -> unsubscribe fn
const documentSubs = new Map();

function registerDocumentsIPC() {
  ipcMain.handle("documents:get", (_e, id) => {
    return DocumentsService.getDocument(id);
  });

  ipcMain.handle("documents:all", (_e, projectPath, params) => {
    // Heal the "init(null, projPath)" path so DB flush/seeding can work once db is ready.
    DocumentsService.attachProjectService(ProjectService);
    return DocumentsService.getAllDocuments(projectPath, params);
  });

  ipcMain.handle("documents:create", (_e, doc) => {
    const g = editPermissionGuard(); if (g) return g;
    return DocumentsService.createDocument(ProjectService, doc);
  });

  ipcMain.handle("documents:update", (_e, id, patch) => {
    const g = editPermissionGuard(); if (g) return g;
    return DocumentsService.updateDocument(ProjectService, id, patch);
  });

  ipcMain.handle("documents:delete", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return DocumentsService.deleteDocuments(ProjectService, ids);
  });

  ipcMain.handle("documents:restore", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return DocumentsService.restoreDocuments(ProjectService, ids);
  });

  ipcMain.handle("documents:hard-delete", (_e, ids) => {
    const g = editPermissionGuard(); if (g) return g;
    return DocumentsService.hardDeleteDocuments(ProjectService, ids);
  });

  // optional (handy)
  ipcMain.handle("documents:flush", () => {
    const g = editPermissionGuard(); if (g) return g;
    return DocumentsService.flushNow(ProjectService);
  });

  // ----------------------------
  // Collaboration primitives
  // ----------------------------

  ipcMain.handle("documents:stateVector", (_e) => {
    return DocumentsService.getStateVector();
  });

  ipcMain.handle("documents:stateAsUpdate", (_e, stateVector) => {
    const sv =
      stateVector instanceof ArrayBuffer
        ? new Uint8Array(stateVector)
        : stateVector
        ? new Uint8Array(stateVector)
        : null;

    return DocumentsService.getStateAsUpdate(sv || undefined);
  });

  ipcMain.handle("documents:applyUpdate", (_e, update, originMeta) => {
    const g = editPermissionGuard(); if (g) return g;
    const u =
      update instanceof ArrayBuffer ? new Uint8Array(update) : new Uint8Array(update);
    return DocumentsService.applyRemoteUpdate(u, originMeta || {});
  });

  /**
   * Subscribe the renderer to document updates (both local and remote).
   * We push updates to renderer via: webContents.send("documents:update", { subId, update })
   */
  ipcMain.handle("documents:subscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    // Clean up any stale subscription (e.g., after service reinit or page reload)
    if (documentSubs.has(key)) {
      const oldUnsub = documentSubs.get(key);
      try { oldUnsub(); } catch {}
      documentSubs.delete(key);
    }

    const sendUpdate = (updateUint8, meta) => {
      if (wc.isDestroyed()) {
        const fn = documentSubs.get(key);
        if (fn) { try { fn(); } catch {} documentSubs.delete(key); }
        return;
      }
      try {
        const ab = updateUint8.buffer.slice(
          updateUint8.byteOffset,
          updateUint8.byteOffset + updateUint8.byteLength
        );
        wc.send("documents:update", { subId, update: ab, meta: meta || {} });
      } catch (error) {
        console.error("[DocumentsIPC] sendUpdate: error sending update:", error);
      }
    };

    // Subscribe to both local and remote updates
    const unsubLocal = DocumentsService.onUpdate(sendUpdate);
    const unsubRemote = DocumentsService.onRemoteUpdate(sendUpdate);
    const unsubAll = () => {
      try { unsubLocal(); } catch {}
      try { unsubRemote(); } catch {}
    };

    documentSubs.set(key, unsubAll);
    // Clean up when renderer is destroyed (only add listener once per webContents)
    const destroyedKey = `__destroyed_${wc.id}`;
    if (!documentSubs.has(destroyedKey)) {
      documentSubs.set(destroyedKey, true);
      wc.once("destroyed", () => {
        documentSubs.delete(destroyedKey);
        for (const [k, fn] of documentSubs.entries()) {
          if (k.startsWith(`${wc.id}:`)) {
            try { fn(); } catch {}
            documentSubs.delete(k);
          }
        }
      });
    }

    return { ok: true };
  });

  ipcMain.handle("documents:unsubscribe", (e, subId = "default") => {
    const wc = e.sender;
    const key = `${wc.id}:${subId}`;
    const fn = documentSubs.get(key);
    if (fn) {
      try { fn(); } catch {}
      documentSubs.delete(key);
    }
    return { ok: true };
  });

  ipcMain.handle("documents:attachProjectService", () => {
    return DocumentsService.attachProjectService(ProjectService);
  });

  // Get Y.Text content for CodeMirror binding
  ipcMain.handle("documents:getMarkdownText", (_e, documentId) => {
    try {
      const yDoc = DocumentsService.getYjsDocument();
      if (!yDoc) return { success: false, error: "No Yjs document available" };
      
      const documentsMap = yDoc.getMap("documents");
      const docMap = documentsMap.get(documentId);
      if (!docMap) return { success: false, error: "Document not found" };
      
      const markdownYText = docMap.get("markdown");
      if (!markdownYText || !(markdownYText.constructor.name === 'YText')) {
        return { success: true, content: "" };
      }
      
      return { success: true, content: markdownYText.toString() };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // Update Y.Text content from CodeMirror
  ipcMain.handle("documents:updateMarkdownText", (_e, documentId, content, originMeta = {}) => {
    const g = editPermissionGuard(); if (g) return { success: false, error: g.error };
    try {
      const yDoc = DocumentsService.getYjsDocument();
      if (!yDoc) return { success: false, error: "No Yjs document available" };
      
      const documentsMap = yDoc.getMap("documents");
      const docMap = documentsMap.get(documentId);
      if (!docMap) return { success: false, error: "Document not found" };
      
      let markdownYText = docMap.get("markdown");
      if (!markdownYText || !(markdownYText.constructor.name === 'YText')) {
        const Y = require("yjs");
        markdownYText = new Y.Text();
        docMap.set("markdown", markdownYText);
      }
      
      // Minimal diff: only change the region that differs (preserves CRDT history)
      const currentContent = markdownYText.toString();
      if (currentContent === content) return { success: true };

      yDoc.transact(() => {
        let from = 0;
        const minLen = Math.min(currentContent.length, (content || '').length);
        while (from < minLen && currentContent[from] === content[from]) from++;

        let oldTo = currentContent.length;
        let newTo = (content || '').length;
        while (oldTo > from && newTo > from && currentContent[oldTo - 1] === content[newTo - 1]) {
          oldTo--;
          newTo--;
        }

        const deleteLen = oldTo - from;
        if (deleteLen > 0) markdownYText.delete(from, deleteLen);
        const insertStr = (content || '').slice(from, newTo);
        if (insertStr.length > 0) markdownYText.insert(from, insertStr);

        // Keep document metadata in sync for UI surfaces like Properties.
        docMap.set("updated_at", Date.now());
      }, originMeta);

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });

  // Apply CodeMirror delta operations directly to Y.Text (proper CRDT — no string diff needed)
  ipcMain.handle("documents:applyDelta", (_e, documentId, changes, originMeta = {}) => {
    const g = editPermissionGuard(); if (g) return { success: false, error: g.error };
    try {
      const yDoc = DocumentsService.getYjsDocument();
      if (!yDoc) return { success: false, error: "No Yjs document available" };

      const documentsMap = yDoc.getMap("documents");
      const docMap = documentsMap.get(documentId);
      if (!docMap) return { success: false, error: "Document not found" };

      let markdownYText = docMap.get("markdown");
      if (!markdownYText || !(markdownYText.constructor.name === 'YText')) {
        const Y = require("yjs");
        markdownYText = new Y.Text();
        docMap.set("markdown", markdownYText);
      }

      if (!Array.isArray(changes) || changes.length === 0) return { success: true };

      yDoc.transact(() => {
        // Apply in reverse order so earlier positions stay valid after later deletes/inserts
        for (let i = changes.length - 1; i >= 0; i--) {
          const { from, to, insert } = changes[i];
          const deleteLen = (to || 0) - (from || 0);
          if (deleteLen > 0) markdownYText.delete(from, deleteLen);
          if (insert) markdownYText.insert(from, insert);
        }

        // Keep document metadata in sync for UI surfaces like Properties.
        docMap.set("updated_at", Date.now());
      }, originMeta);

      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  });
}

module.exports = { registerDocumentsIPC };
