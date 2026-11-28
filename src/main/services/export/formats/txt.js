// src/main/services/export/formats/txt.js
// Plain text (.txt) export/import via intermediate AST.

// ---------------------------------------------------------------------------
// Export: AST → plain text string
// ---------------------------------------------------------------------------

/**
 * Convert an AST document to a plain text string.
 * @param {object} ast  The document AST
 * @returns {string}
 */
function exportToString(ast) {
  const lines = [];

  for (const block of ast.children || []) {
    const indent = "  ".repeat(block.indent || 0);
    lines.push(...blockToLines(block, indent));
  }

  return lines.join("\n");
}

function blockToLines(block, indent) {
  switch (block.type) {
    case "paragraph": {
      const text = inlineToPlain(block.content);
      return [indent + text, ""];
    }

    case "header": {
      const text = inlineToPlain(block.content);
      return [indent + text.toUpperCase(), ""];
    }

    case "list": {
      const items = (block.items || []).map((item, i) => {
        const itemIndent = "  ".repeat(item.level || 0);
        const marker = item.listType === "ordered" ? `${i + 1}. ` : "- ";
        return indent + itemIndent + marker + inlineToPlain(item.content);
      });
      return [...items, ""];
    }

    case "table": {
      const cols = block.columns || [];
      const rows = block.rows || [];
      if (cols.length === 0) return [""];

      // Calculate column widths
      const widths = cols.map((col) => {
        let max = (col.name || "").length;
        for (const row of rows) {
          const cell = (row.cells || {})[col.id] || "";
          if (cell.length > max) max = cell.length;
        }
        return Math.max(max, 3);
      });

      const headerLine = indent + cols.map((col, i) => (col.name || "").padEnd(widths[i])).join(" | ");
      const separatorLine = indent + widths.map((w) => "-".repeat(w)).join("-+-");
      const dataLines = rows.map((row) => {
        return indent + cols.map((col, i) => ((row.cells || {})[col.id] || "").padEnd(widths[i])).join(" | ");
      });

      return [headerLine, separatorLine, ...dataLines, ""];
    }

    case "image":
      return [indent + `[Image: ${block.srcPath || "embedded"}]`, ""];

    case "video": {
      // Prefer the original watch URL; construct one from videoId if only embedUrl exists
      let videoUrl = block.url || "";
      if (!videoUrl && block.videoId) videoUrl = `https://www.youtube.com/watch?v=${block.videoId}`;
      if (!videoUrl) videoUrl = block.embedUrl || "no link";
      return [indent + `[Video: ${videoUrl}]`, ""];
    }

    case "audio":
      return [indent + `[Audio: ${block.srcPath || "embedded"}]`, ""];

    case "divider":
      return [indent + "---", ""];

    case "compile-break": {
      if (block.breakType === "page") return ["", "═".repeat(40), ""];
      if (block.breakType === "section") return ["", "═".repeat(40), ""];
      if (block.breakType === "scene") return ["", indent + (block.sceneGlyph || "* * *"), ""];
      if (block.breakType === "blank") return ["", "", ""];
      return [];
    }

    default:
      return [];
  }
}

function inlineToPlain(nodes) {
  if (!Array.isArray(nodes)) return "";
  return nodes
    .map((n) => {
      if (n.type === "linebreak") return "\n";
      if (n.type === "text" || n.type === "link") return n.value || "";
      return "";
    })
    .join("");
}

// ---------------------------------------------------------------------------
// Import: plain text → AST
// ---------------------------------------------------------------------------

// Patterns for list items:  "- text", "* text", "1. text", "2) text"
const LIST_UNORDERED_RE = /^(\s*)[-*]\s+(.*)$/;
const LIST_ORDERED_RE = /^(\s*)\d+[.)\]]\s+(.*)$/;

/**
 * Parse a plain text file into a document AST.
 *
 * @param {string|Buffer} input
 * @returns {object}  AST document node
 */
function importToAst(input) {
  const str = typeof input === "string" ? input : input.toString("utf-8");
  const lines = str.replace(/\r\n/g, "\n").split("\n");

  const children = [];
  let buffer = [];       // paragraph text buffer
  let listBuffer = [];   // list items buffer

  function flushParagraph() {
    if (buffer.length === 0) return;
    const text = buffer.join("\n");
    children.push({
      type: "paragraph",
      content: [{ type: "text", value: text, bold: false, italic: false, underline: false }],
      indent: 0,
      align: "left",
    });
    buffer = [];
  }

  function flushList() {
    if (listBuffer.length === 0) return;
    children.push({
      type: "list",
      items: listBuffer.map((item) => ({
        content: [{ type: "text", value: item.text, bold: false, italic: false, underline: false }],
        listType: item.listType,
        level: item.level,
      })),
      indent: 0,
      align: "left",
    });
    listBuffer = [];
  }

  for (const line of lines) {
    if (line.trim() === "") {
      flushParagraph();
      flushList();
      continue;
    }

    if (line.trim() === "---" || line.trim() === "***" || line.trim() === "___") {
      flushParagraph();
      flushList();
      children.push({ type: "divider" });
      continue;
    }

    // Check for list item patterns
    const unorderedMatch = line.match(LIST_UNORDERED_RE);
    const orderedMatch = line.match(LIST_ORDERED_RE);

    if (unorderedMatch || orderedMatch) {
      // If we had a paragraph buffer going, flush it first
      flushParagraph();

      const match = unorderedMatch || orderedMatch;
      const leadingSpaces = match[1].length;
      const level = Math.floor(leadingSpaces / 2); // 2 spaces per indent level
      const text = match[2];
      const listType = unorderedMatch ? "unordered" : "ordered";

      listBuffer.push({ text, listType, level });
    } else {
      // Regular line — flush any pending list first
      flushList();
      buffer.push(line);
    }
  }

  flushParagraph();
  flushList();

  return {
    type: "document",
    title: "Imported Document",
    format: {},
    children,
  };
}

module.exports = {
  exportToString,
  importToAst,
};
