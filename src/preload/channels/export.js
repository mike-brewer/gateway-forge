// src/preload/channels/export.js
const { ipcRenderer } = require("electron");

module.exports = {
  // Check if document has media (for GWFD export prompt)
  checkMedia: (docId) => ipcRenderer.invoke("export:check-media", docId),

  // Export document to file
  // format: "gwfd" | "html" | "txt" | "md" | "docx"
  // opts: { includeMedia?: boolean }
  exportDocument: (docId, format, opts) =>
    ipcRenderer.invoke("export:document", docId, format, opts),

  // Import file into existing document (overwrites content)
  importDocument: (docId) =>
    ipcRenderer.invoke("import:document", docId),

  // Compile multiple documents into a single export file
  // payload: { title, items: [{ docId, breakBefore }] }
  // format: "docx" | "html" | "txt" | "md"
  compileDocuments: (payload, format) =>
    ipcRenderer.invoke("export:compile", payload, format),
};
