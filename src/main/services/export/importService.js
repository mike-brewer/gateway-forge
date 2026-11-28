// src/main/services/export/importService.js
// Orchestrates document import: file → format reader → AST → sections → update doc.

const fs = require("fs");
const path = require("path");
const { dialog } = require("electron");
const DocumentsService = require("../documentService");
const { astToSections } = require("./ast");

const gwfdFormat = require("./formats/gwfd");
const htmlFormat = require("./formats/html");
const txtFormat = require("./formats/txt");
const mdFormat = require("./formats/md");
const docxFormat = require("./formats/docx");

// Use the same ID generator pattern as the rest of the app
function ID(pattern = [6, 2, 8, 4, 4]) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return pattern
    .map((len) => {
      let seg = "";
      for (let i = 0; i < len; i++) seg += chars.charAt(Math.floor(Math.random() * chars.length));
      return seg;
    })
    .join("-");
}

/**
 * Extract title from markdown content by finding the first heading.
 * @param {string} content - Raw markdown content
 * @returns {string|null} - Extracted title or null if no heading found
 */
function extractMarkdownTitle(content) {
  const lines = content.split('\n');
  for (const line of lines) {
    const trimmed = line.trim();
    const headerMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headerMatch) {
      return headerMatch[1].trim();
    }
  }
  return null;
}

const SUPPORTED_EXTENSIONS = ["gwfd", "html", "htm", "txt", "md", "docx"];

const IMPORT_FILTERS = [
  { name: "All Supported Formats", extensions: SUPPORTED_EXTENSIONS },
  { name: "Gateway Forge Document", extensions: ["gwfd"] },
  { name: "HTML Document", extensions: ["html", "htm"] },
  { name: "Plain Text", extensions: ["txt"] },
  { name: "Markdown", extensions: ["md"] },
  { name: "Word Document", extensions: ["docx"] },
];

/**
 * Import a file into an existing document (overwrites its content).
 *
 * @param {BrowserWindow} window          Parent window for the open dialog
 * @param {object}        projectService  The project service instance
 * @param {string}        docId           Target document ID to overwrite
 * @param {object}        opts
 * @param {string}        opts.filesRoot  Absolute path to project files/ directory
 * @returns {Promise<{ ok: boolean, document?: object, error?: string }>}
 */
async function importDocument(window, projectService, docId, opts = {}) {
  try {
    // Verify the target document exists
    const existingDoc = DocumentsService.getDocument(docId);
    if (!existingDoc) {
      return { ok: false, error: "Target document not found" };
    }

    // Show open dialog
    const result = await dialog.showOpenDialog(window, {
      title: "Import Document",
      filters: IMPORT_FILTERS,
      properties: ["openFile"],
    });

    if (result.canceled || !result.filePaths || result.filePaths.length === 0) {
      return { ok: false, error: "canceled" };
    }

    const filePath = result.filePaths[0];
    const ext = path.extname(filePath).replace(".", "").toLowerCase();

    // Determine format and parse
    let parsed;

    if (ext === "gwfd") {
      parsed = await importGwfd(filePath, opts);
    } else if (ext === "html" || ext === "htm") {
      parsed = await importGeneric(filePath, htmlFormat);
    } else if (ext === "txt") {
      parsed = await importGeneric(filePath, txtFormat);
    } else if (ext === "md") {
      // Handle markdown files based on target document type
      if (existingDoc.editor_type === 'markdown') {
        // Direct import: read raw markdown content
        const content = fs.readFileSync(filePath, "utf-8");
        const patch = {
          markdown: content,
          // Optionally extract title from first heading
          title: extractMarkdownTitle(content) || existingDoc.title
        };
        
        DocumentsService.updateDocument(projectService, docId, patch);
        return { ok: true, filePath };
      } else {
        // Convert markdown → AST → sections for gatewayforge documents
        parsed = await importGeneric(filePath, mdFormat);
      }
    } else if (ext === "docx") {
      parsed = await importDocx(filePath);
    } else {
      return { ok: false, error: `Unsupported file type: .${ext}` };
    }

    if (!parsed) {
      return { ok: false, error: "Failed to parse the imported file" };
    }

    // Update the target document with imported content
    const patch = {
      title: parsed.title || existingDoc.title,
      sections: parsed.sections || [],
    };

    if (parsed.format && Object.keys(parsed.format).length > 0) {
      patch.format = parsed.format;
    }

    const updated = DocumentsService.updateDocument(projectService, docId, patch);

    return { ok: true, document: updated };
  } catch (error) {
    console.error("[ImportService] importDocument error:", error);
    return { ok: false, error: error.message || "Import failed" };
  }
}

// ---------------------------------------------------------------------------
// Format-specific import helpers
// ---------------------------------------------------------------------------

/**
 * Import a .gwfd file. This bypasses AST since GWFD is already in native format.
 */
async function importGwfd(filePath, opts) {
  const content = fs.readFileSync(filePath, "utf-8");
  const gwfd = gwfdFormat.importFromString(content);

  // Handle media files — write them to the project's files/ directory
  if (gwfd.media && gwfd.media.length > 0 && opts.filesRoot) {
    const pathMap = gwfdFormat.writeMediaFiles(gwfd.media, opts.filesRoot);

    // Update section srcPaths with the actual written file paths
    gwfd.sections = gwfd.sections.map((section) => {
      if (["image", "audio"].includes(section.type) && section.srcPath) {
        const newPath = pathMap[section.srcPath];
        if (newPath) {
          return { ...section, srcPath: newPath };
        }
      }
      return section;
    });
  }

  // Regenerate all section IDs so they don't collide with existing documents
  const sections = regenerateIds(gwfd.sections);

  return {
    title: gwfd.title,
    sections,
    format: gwfd.format || {},
  };
}

/**
 * Import via a generic text-based format (HTML, TXT, MD).
 * Reads file as string, gets AST via format.importToAst(), converts to sections.
 */
async function importGeneric(filePath, formatModule) {
  const content = fs.readFileSync(filePath, "utf-8");
  const ast = formatModule.importToAst(content);
  const result = astToSections(ast, () => ID());
  return result;
}

/**
 * Import a .docx file. Reads as buffer, gets AST, converts to sections.
 */
async function importDocx(filePath) {
  const buf = fs.readFileSync(filePath);
  const ast = await docxFormat.importToAst(buf);
  const result = astToSections(ast, () => ID());
  return result;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Regenerate all section and item IDs to prevent collisions.
 */
function regenerateIds(sections) {
  if (!Array.isArray(sections)) return [];

  return sections.map((s) => {
    const newSection = { ...s, id: ID() };

    // Regenerate list item IDs
    if (s.type === "list" && Array.isArray(s.items)) {
      newSection.items = s.items.map((item) => ({
        ...item,
        id: `li-${ID()}`,
      }));
    }

    // Regenerate table column and row IDs
    if (s.type === "table") {
      const colIdMap = {};
      if (Array.isArray(s.columns)) {
        newSection.columns = s.columns.map((col) => {
          const newId = `col-${ID()}`;
          colIdMap[col.id] = newId;
          return { ...col, id: newId };
        });
      }
      if (Array.isArray(s.rows)) {
        newSection.rows = s.rows.map((row) => {
          const newCells = {};
          for (const [oldColId, value] of Object.entries(row.cells || {})) {
            const newColId = colIdMap[oldColId] || oldColId;
            newCells[newColId] = value;
          }
          return { ...row, id: `row-${ID()}`, cells: newCells };
        });
      }
    }

    return newSection;
  });
}

module.exports = {
  importDocument,
  SUPPORTED_EXTENSIONS,
};
