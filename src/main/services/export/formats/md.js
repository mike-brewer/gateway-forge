// src/main/services/export/formats/md.js
// Markdown (.md) export/import via intermediate AST.

const TurndownService = require("turndown");
const MarkdownIt = require("markdown-it");
const { parseHtmlToInline } = require("../ast");

// ---------------------------------------------------------------------------
// Export: AST → Markdown string
// ---------------------------------------------------------------------------

/**
 * Convert an AST document to a Markdown string.
 * @param {object} ast  The document AST
 * @returns {string}
 */
function exportToString(ast) {
  const lines = [];

  for (const block of ast.children || []) {
    lines.push(...blockToMd(block));
  }

  return lines.join("\n");
}

function blockToMd(block) {
  const indentStr = block.indent ? "  ".repeat(block.indent) : "";

  switch (block.type) {
    case "paragraph": {
      const md = inlineToMd(block.content);
      return [indentStr + md, ""];
    }

    case "header": {
      const prefix = "#".repeat(Math.min(Math.max(block.level || 1, 1), 6));
      const md = inlineToMd(block.content);
      return [indentStr + `${prefix} ${md}`, ""];
    }

    case "list": {
      const items = (block.items || []).map((item, i) => {
        const itemIndent = "  ".repeat(item.level || 0);
        const marker = item.listType === "ordered" ? `${i + 1}. ` : "- ";
        return indentStr + itemIndent + marker + inlineToMd(item.content);
      });
      return [...items, ""];
    }

    case "table": {
      const cols = block.columns || [];
      const rows = block.rows || [];
      if (cols.length === 0) return [""];

      const headerRow = "| " + cols.map((c) => c.name || " ").join(" | ") + " |";
      const separatorRow = "| " + cols.map(() => "---").join(" | ") + " |";
      const dataRows = rows.map((row) => {
        return "| " + cols.map((col) => (row.cells || {})[col.id] || " ").join(" | ") + " |";
      });

      return [headerRow, separatorRow, ...dataRows, ""];
    }

    case "image": {
      // Prefer companion file path (mediaSrc) over base64 — base64 doesn't render in most MD viewers
      const src = block.mediaSrc || block.srcPath || "";
      return [indentStr + `![Image](${src})`, ""];
    }

    case "video": {
      // Prefer original watch URL; reconstruct from videoId if needed
      let videoUrl = block.url || "";
      if (!videoUrl && block.videoId) videoUrl = `https://www.youtube.com/watch?v=${block.videoId}`;
      if (!videoUrl) videoUrl = block.embedUrl || "";
      return [indentStr + `[Video: ${videoUrl}](${videoUrl})`, ""];
    }

    case "audio": {
      // Companion file path for audio; no native MD audio, use HTML tag
      const src = block.mediaSrc || block.srcPath || "embedded";
      return [indentStr + `<audio controls src="${src}"></audio>`, ""];
    }

    case "divider":
      return ["---", ""];

    case "compile-break": {
      if (block.breakType === "page") return ["", "---", ""];
      if (block.breakType === "section") return ["", "---", ""];
      if (block.breakType === "scene") return ["", block.sceneGlyph || "* * *", ""];
      if (block.breakType === "blank") return ["", "", ""];
      return [];
    }

    default:
      return [];
  }
}

/**
 * Convert inline AST nodes to Markdown text.
 */
function inlineToMd(nodes) {
  if (!Array.isArray(nodes)) return "";

  return nodes
    .map((node) => {
      if (node.type === "linebreak") return "  \n"; // MD line break = two trailing spaces

      const text = node.value || "";
      if (!text) return "";

      let result = text;

      if (node.type === "link") {
        result = `[${text}](${node.href || ""})`;
      }

      // Apply formatting wrappers (bold > italic > underline)
      if (node.bold && node.italic) {
        result = `***${result}***`;
      } else if (node.bold) {
        result = `**${result}**`;
      } else if (node.italic) {
        result = `*${result}*`;
      }

      // Markdown has no native underline — use HTML <u>
      if (node.underline) {
        result = `<u>${result}</u>`;
      }

      return result;
    })
    .join("");
}

// ---------------------------------------------------------------------------
// Import: Markdown string → AST
// ---------------------------------------------------------------------------

const md = new MarkdownIt({ html: true, linkify: true, typographer: false });

/**
 * Parse a Markdown file into a document AST.
 * Strategy: MD → HTML (via markdown-it), then HTML → AST blocks.
 *
 * @param {string|Buffer} input
 * @returns {object}  AST document node
 */
function importToAst(input) {
  const str = typeof input === "string" ? input : input.toString("utf-8");
  const html = md.render(str);

  // Reuse the HTML importer
  const htmlFormat = require("./html");
  const ast = htmlFormat.importToAst(html);

  // Try to extract title from first header
  if (ast.children.length > 0 && ast.children[0].type === "header") {
    ast.title = ast.children[0].content
      .map((n) => n.value || "")
      .join("")
      .trim() || "Imported Document";
  } else {
    ast.title = "Imported Document";
  }

  return ast;
}

module.exports = {
  exportToString,
  importToAst,
};
