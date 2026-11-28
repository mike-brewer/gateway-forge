// src/main/services/export/ast.js
// Intermediate AST for document export/import pipeline.
//
// AST structure:
//   { type: "document", title, format, children: [ ...blocks ] }
//
// Block types:
//   { type: "paragraph",  content: [inline...], indent, align }
//   { type: "header",     content: [inline...], level, indent, align }
//   { type: "list",       items: [{ content: [inline...], listType }], indent, align }
//   { type: "table",      columns: [{id, name, width}], rows: [{id, cells: {colId: str}}] }
//   { type: "image",      srcPath, base64, mime }
//   { type: "video",      url, embedUrl, videoId, playlistId, start }
//   { type: "audio",      srcPath, base64, mime }
//   { type: "divider" }
//
// Inline node types (inside content arrays):
//   { type: "text",      value, bold, italic, underline }
//   { type: "link",      value, href, bold, italic, underline }
//   { type: "linebreak" }

const cheerio = require("cheerio");

// ---------------------------------------------------------------------------
// sectionsToAst — Convert a document object → AST
// ---------------------------------------------------------------------------

/**
 * @param {object} doc  Plain document object (id, title, sections[], format, data)
 * @returns {{ type: "document", title: string, format: object, children: object[] }}
 */
function sectionsToAst(doc, contentOpts) {
  const ast = {
    type: "document",
    title: doc.title || "Untitled",
    format: { ...(doc.format || {}) },
    children: [],
  };

  const sections = Array.isArray(doc.sections) ? doc.sections : [];

  for (const section of sections) {
    const block = sectionToBlock(section, contentOpts);
    if (block) ast.children.push(block);
  }

  return ast;
}

function sectionToBlock(section, contentOpts) {
  if (!section || !section.type) return null;

  switch (section.type) {
    case "paragraph":
      return {
        type: "paragraph",
        content: parseHtmlToInline(section.content || "", contentOpts),
        indent: section.indent || 0,
        align: section.align || "left",
      };

    case "header":
      return {
        type: "header",
        content: parseHtmlToInline(section.content || "", contentOpts),
        level: section.level || 1,
        indent: section.indent || 0,
        align: section.align || "left",
      };

    case "list":
      return {
        type: "list",
        items: (section.items || []).map((item) => ({
          content: parseHtmlToInline(item.content || "", contentOpts),
          listType: item.type || "unordered",
          level: item.level || 0,
        })),
        bulletTypes: section.bulletTypes || {},
        indent: section.indent || 0,
        align: section.align || "left",
      };

    case "table":
      return {
        type: "table",
        columns: (section.columns || []).map((c) => ({
          id: c.id,
          name: c.name || "",
          width: c.width || 140,
        })),
        rows: (section.rows || []).map((r) => ({
          id: r.id,
          cells: { ...(r.cells || {}) },
        })),
      };

    case "image":
      return {
        type: "image",
        srcPath: section.srcPath || "",
        base64: null,
        mime: null,
        ...(section.maxHeight ? { maxHeight: section.maxHeight } : {}),
      };

    case "video":
      return {
        type: "video",
        url: section.url || "",
        embedUrl: section.embedUrl || "",
        videoId: section.videoId || null,
        playlistId: section.playlistId || null,
        start: section.start ?? null,
      };

    case "audio":
      return {
        type: "audio",
        srcPath: section.srcPath || "",
        base64: null,
        mime: null,
      };

    case "divider":
      return { type: "divider" };

    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// astToSections — Convert AST → document sections[]
// ---------------------------------------------------------------------------

/**
 * @param {object} ast  AST document node
 * @param {function} idFn  ID generator function (returns unique string)
 * @returns {{ title: string, sections: object[], format: object }}
 */
function astToSections(ast, idFn) {
  const id = idFn || (() => Math.random().toString(36).slice(2, 10));

  const sections = [];
  for (const block of ast.children || []) {
    const section = blockToSection(block, id);
    if (section) sections.push(section);
  }

  return {
    title: ast.title || "Untitled",
    sections,
    format: { ...(ast.format || {}) },
  };
}

function blockToSection(block, idFn) {
  if (!block || !block.type) return null;

  switch (block.type) {
    case "paragraph":
      return {
        id: idFn(),
        type: "paragraph",
        content: inlineToHtml(block.content || []),
        indent: block.indent || 0,
        align: block.align || "left",
      };

    case "header":
      return {
        id: idFn(),
        type: "header",
        content: inlineToHtml(block.content || []),
        level: block.level || 1,
        indent: block.indent || 0,
        align: block.align || "left",
      };

    case "list":
      return {
        id: idFn(),
        type: "list",
        items: (block.items || []).map((item) => ({
          id: `li-${idFn()}`,
          type: item.listType || "unordered",
          content: inlineToHtml(item.content || []),
          level: item.level || 0,
        })),
        bulletTypes: block.bulletTypes || {},
        indent: block.indent || 0,
        align: block.align || "left",
      };

    case "table":
      return {
        id: idFn(),
        type: "table",
        columns: (block.columns || []).map((c) => ({
          id: c.id || `col-${idFn()}`,
          name: c.name || "",
          width: c.width || 140,
        })),
        rows: (block.rows || []).map((r) => ({
          id: r.id || `row-${idFn()}`,
          cells: { ...(r.cells || {}) },
        })),
      };

    case "image":
      return {
        id: idFn(),
        type: "image",
        srcPath: block.srcPath || "",
        ...(block.maxHeight ? { maxHeight: block.maxHeight } : {}),
      };

    case "video":
      return {
        id: idFn(),
        type: "video",
        url: block.url || "",
        embedUrl: block.embedUrl || "",
        videoId: block.videoId || null,
        playlistId: block.playlistId || null,
        start: block.start ?? null,
      };

    case "audio":
      return {
        id: idFn(),
        type: "audio",
        srcPath: block.srcPath || "",
      };

    case "divider":
      return { id: idFn(), type: "divider" };

    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// HTML content <-> Inline AST nodes
// ---------------------------------------------------------------------------

/**
 * Parse an HTML content string into an array of inline AST nodes.
 * Handles <b>, <i>, <u>, <a>, <br>, <span> (mentions — unwrapped to text).
 * @param {string} html
 * @param {object} [contentOpts]
 * @param {string} [contentOpts.mentions]  'display-text' | 'remove' | 'keep-raw'
 * @param {string} [contentOpts.tags]      'remove' | 'display-text' | 'keep-raw'
 */
function parseHtmlToInline(html, contentOpts) {
  if (!html || typeof html !== "string") return [];

  const mentionMode = contentOpts?.mentions || 'display-text';
  const tagMode = contentOpts?.tags || 'keep-raw';

  const $ = cheerio.load(html, { xml: false, decodeEntities: true });
  const nodes = [];

  function walk(el, inherited) {
    const fmt = { ...inherited };

    if (el.type === "text") {
      let text = $(el).text();
      if (text) {
        // Process tags in text content
        text = processTagsInText(text, tagMode);
        if (text) {
          nodes.push({
            type: "text",
            value: text,
            bold: fmt.bold || false,
            italic: fmt.italic || false,
            underline: fmt.underline || false,
          });
        }
      }
      return;
    }

    if (el.type !== "tag") return;

    const tag = el.tagName?.toLowerCase();

    // Update formatting context
    if (tag === "b" || tag === "strong") fmt.bold = true;
    if (tag === "i" || tag === "em") fmt.italic = true;
    if (tag === "u") fmt.underline = true;

    if (tag === "br") {
      nodes.push({ type: "linebreak" });
      return;
    }

    if (tag === "a") {
      const href = $(el).attr("href") || "";
      const text = $(el).text() || "";
      if (text) {
        nodes.push({
          type: "link",
          value: text,
          href,
          bold: fmt.bold || false,
          italic: fmt.italic || false,
          underline: fmt.underline || false,
        });
      }
      return;
    }

    // Handle mention spans
    if (tag === "span" && $(el).attr("data-mention-id")) {
      if (mentionMode === 'remove') {
        // Skip this mention entirely
        return;
      }
      if (mentionMode === 'keep-raw') {
        // Keep the raw HTML as text
        const rawHtml = $.html(el);
        if (rawHtml) {
          nodes.push({
            type: "text",
            value: rawHtml,
            bold: fmt.bold || false,
            italic: fmt.italic || false,
            underline: fmt.underline || false,
          });
        }
        return;
      }
      // 'display-text' (default) — fall through to walk children
    }

    // For <span> and other tags — walk children, keeping text
    const children = $(el).contents().toArray();
    for (const child of children) {
      walk(child, fmt);
    }
  }

  const bodyChildren = $("body").contents().toArray();
  for (const child of bodyChildren) {
    walk(child, { bold: false, italic: false, underline: false });
  }

  return nodes;
}

/**
 * Convert an array of inline AST nodes back to an HTML string.
 */
function inlineToHtml(inlineNodes) {
  if (!Array.isArray(inlineNodes) || inlineNodes.length === 0) return "";

  let html = "";

  for (const node of inlineNodes) {
    if (node.type === "linebreak") {
      html += "<br>";
      continue;
    }

    if (node.type === "link") {
      let inner = escapeHtml(node.value || "");
      inner = wrapInline(inner, node);
      html += `<a href="${escapeAttr(node.href || "")}">${inner}</a>`;
      continue;
    }

    if (node.type === "text") {
      let inner = escapeHtml(node.value || "");
      inner = wrapInline(inner, node);
      html += inner;
      continue;
    }
  }

  return html;
}

function wrapInline(html, node) {
  let result = html;
  if (node.bold) result = `<b>${result}</b>`;
  if (node.italic) result = `<i>${result}</i>`;
  if (node.underline) result = `<u>${result}</u>`;
  return result;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Process #tags in a text string based on the tag mode.
 * Tags match: #word or #word/subword
 */
function processTagsInText(text, tagMode) {
  if (!text || tagMode === 'keep-raw') return text;

  const tagRegex = /#[a-zA-Z0-9_]+(?:\/[a-zA-Z0-9_]+)*/g;

  if (tagMode === 'remove') {
    return text.replace(tagRegex, '').replace(/\s{2,}/g, ' ').trim();
  }
  if (tagMode === 'display-text') {
    // Strip the # prefix but keep the text
    return text.replace(tagRegex, (match) => match.slice(1));
  }
  return text;
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

module.exports = {
  sectionsToAst,
  astToSections,
  parseHtmlToInline,
  inlineToHtml,
};
