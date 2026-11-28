// src/main/services/export/exportService.js
// Orchestrates document export: doc â†’ AST â†’ format-specific writer â†’ file.

const fs = require("fs");
const path = require("path");
const { dialog } = require("electron");
const DocumentsService = require("../documentService");
const EntitiesService = require("../entitiesService");
const cheerio = require("cheerio");
const { sectionsToAst } = require("./ast");

const gwfdFormat = require("./formats/gwfd");
const htmlFormat = require("./formats/html");
const txtFormat = require("./formats/txt");
const mdFormat = require("./formats/md");
const docxFormat = require("./formats/docx");

const FORMAT_FILTERS = {
  gwfd: { name: "Gateway Forge Document", extensions: ["gwfd"] },
  html: { name: "HTML Document", extensions: ["html"] },
  txt: { name: "Plain Text", extensions: ["txt"] },
  md: { name: "Markdown", extensions: ["md"] },
  docx: { name: "Word Document", extensions: ["docx"] },
};

const SUPPORTED_FORMATS = Object.keys(FORMAT_FILTERS);

/**
 * Check if a document contains media sections (image, video, audio).
 * @param {string} docId
 * @returns {{ hasMedia: boolean, mediaCount: number }}
 */
function checkDocumentMedia(docId) {
  const doc = DocumentsService.getDocument(docId);
  if (!doc) return { hasMedia: false, mediaCount: 0 };

  // Markdown documents don't currently support media
  if (doc.editor_type === 'markdown') {
    return { hasMedia: false, mediaCount: 0 };
  }

  // Gatewayforge documents
  const mediaSections = (doc.sections || []).filter((s) =>
    ["image", "audio"].includes(s.type) && s.srcPath
  );

  return { hasMedia: mediaSections.length > 0, mediaCount: mediaSections.length };
}

/**
 * Convert markdown document to AST format.
 * @param {object} doc - Document with markdown field
 * @returns {object} AST document node
 */
function markdownToAst(doc, contentOpts) {
  const markdown = doc.markdown || '';
  const lines = markdown.split('\n');
  const children = [];
  
  let currentParagraph = [];
  
  for (const line of lines) {
    const trimmed = line.trim();
    
    // Empty line - end current paragraph
    if (!trimmed) {
      if (currentParagraph.length > 0) {
        children.push({
          type: 'paragraph',
          content: parseMarkdownInline(currentParagraph.join(' '), contentOpts),
          indent: 0,
          align: 'left'
        });
        currentParagraph = [];
      }
      continue;
    }
    
    // Headers
    const headerMatch = trimmed.match(/^(#{1,6})\s+(.*)$/);
    if (headerMatch) {
      // End current paragraph first
      if (currentParagraph.length > 0) {
        children.push({
          type: 'paragraph',
          content: parseMarkdownInline(currentParagraph.join(' '), contentOpts),
          indent: 0,
          align: 'left'
        });
        currentParagraph = [];
      }
      
      children.push({
        type: 'header',
        content: parseMarkdownInline(headerMatch[2], contentOpts),
        level: headerMatch[1].length,
        indent: 0,
        align: 'left'
      });
      continue;
    }
    
    // Lists
    const listMatch = trimmed.match(/^[-*+]\s+(.*)$/);
    if (listMatch) {
      // End current paragraph first
      if (currentParagraph.length > 0) {
        children.push({
          type: 'paragraph',
          content: parseMarkdownInline(currentParagraph.join(' '), contentOpts),
          indent: 0,
          align: 'left'
        });
        currentParagraph = [];
      }
      
      children.push({
        type: 'list',
        items: [{
          content: parseMarkdownInline(listMatch[1], contentOpts),
          listType: 'unordered',
          level: 0
        }],
        bulletTypes: {},
        indent: 0,
        align: 'left'
      });
      continue;
    }
    
    // Regular text - accumulate into paragraph
    currentParagraph.push(trimmed);
  }
  
  // Handle final paragraph
  if (currentParagraph.length > 0) {
    children.push({
      type: 'paragraph',
      content: parseMarkdownInline(currentParagraph.join(' '), contentOpts),
      indent: 0,
      align: 'left'
    });
  }
  
  return {
    type: 'document',
    title: doc.title || 'Untitled',
    format: {},
    children
  };
}

/**
 * Parse markdown inline formatting (bold, italic, links, mentions, tags) into AST inline nodes.
 * @param {string} text - Raw text with markdown formatting
 * @param {object} [contentOpts]
 * @param {string} [contentOpts.mentions]  'display-text' | 'remove' | 'keep-raw'
 * @param {string} [contentOpts.tags]      'remove' | 'display-text' | 'keep-raw'
 * @returns {Array} Array of inline AST nodes
 */
function parseMarkdownInline(text, contentOpts) {
  const nodes = [];
  let remaining = text;
  if (!remaining || !remaining.trim()) return nodes;

  const mentionMode = contentOpts?.mentions || 'display-text';
  const tagMode = contentOpts?.tags || 'keep-raw';
  
  // Process mentions: [mention:entityId](displayText)
  // Process document mentions: [[docId|displayText]]
  // Process tags: #word or #word/subword
  // We tokenize by finding mentions and tags, then handle the text between them
  const mentionRegex = /\[mention:([^\]]+)\]\(([^)]+)\)/g;
  const docMentionRegex = /\[\[([^\]|]+)\|([^\]]*)\]\]/g;
  const tagRegex = /#[a-zA-Z0-9_]+(?:\/[a-zA-Z0-9_]+)*/g;

  // Combine all special tokens into a single pass
  const tokens = [];
  let match;

  mentionRegex.lastIndex = 0;
  while ((match = mentionRegex.exec(remaining)) !== null) {
    tokens.push({ type: 'mention', start: match.index, end: match.index + match[0].length, raw: match[0], id: match[1], display: match[2] });
  }

  docMentionRegex.lastIndex = 0;
  while ((match = docMentionRegex.exec(remaining)) !== null) {
    tokens.push({ type: 'doc-mention', start: match.index, end: match.index + match[0].length, raw: match[0], id: match[1], display: match[2] });
  }

  tagRegex.lastIndex = 0;
  while ((match = tagRegex.exec(remaining)) !== null) {
    // Only match tags that are at word boundary (preceded by whitespace or start of string)
    if (match.index > 0 && !/\s/.test(remaining[match.index - 1])) continue;
    tokens.push({ type: 'tag', start: match.index, end: match.index + match[0].length, raw: match[0], text: match[0].slice(1) });
  }

  // Sort by position
  tokens.sort((a, b) => a.start - b.start);

  // If no special tokens, return plain text
  if (tokens.length === 0) {
    nodes.push({ type: 'text', value: remaining, bold: false, italic: false, underline: false });
    return nodes;
  }

  let cursor = 0;
  for (const token of tokens) {
    // Skip overlapping tokens
    if (token.start < cursor) continue;

    // Add text before this token
    if (token.start > cursor) {
      const before = remaining.slice(cursor, token.start);
      if (before) nodes.push({ type: 'text', value: before, bold: false, italic: false, underline: false });
    }

    if (token.type === 'mention') {
      if (mentionMode === 'display-text') {
        nodes.push({ type: 'text', value: token.display, bold: false, italic: false, underline: false });
      } else if (mentionMode === 'keep-raw') {
        nodes.push({ type: 'text', value: token.raw, bold: false, italic: false, underline: false });
      }
      // 'remove' — skip entirely
    } else if (token.type === 'doc-mention') {
      // Document mentions use the same mention mode setting
      if (mentionMode === 'display-text') {
        nodes.push({ type: 'text', value: token.display, bold: false, italic: false, underline: false });
      } else if (mentionMode === 'keep-raw') {
        nodes.push({ type: 'text', value: token.raw, bold: false, italic: false, underline: false });
      }
      // 'remove' — skip entirely
    } else if (token.type === 'tag') {
      if (tagMode === 'display-text') {
        nodes.push({ type: 'text', value: token.text, bold: false, italic: false, underline: false });
      } else if (tagMode === 'keep-raw') {
        nodes.push({ type: 'text', value: token.raw, bold: false, italic: false, underline: false });
      }
      // 'remove' — skip entirely
    }

    cursor = token.end;
  }

  // Add remaining text after last token
  if (cursor < remaining.length) {
    const after = remaining.slice(cursor);
    if (after) nodes.push({ type: 'text', value: after, bold: false, italic: false, underline: false });
  }

  return nodes;
}

/**
 * Export AST to specified format using existing format handlers.
 * @param {object} ast - AST document node
 * @param {string} format - Target format (docx, html, txt, md)
 * @param {string} filePath - Target file path
 * @param {object} opts - Export options
 * @returns {Promise<{ok: boolean, filePath?: string, error?: string}>}
 */
async function exportAstToFormat(ast, format, filePath, opts = {}) {
  try {
    if (format === "docx") {
      await resolveMediaBase64(ast, opts.filesRoot);
      const buffer = await docxFormat.exportToBuffer(ast, { filesRoot: opts.filesRoot });
      fs.writeFileSync(filePath, buffer);
    } else {
      // html, txt, md - all produce strings
      const needsMediaFolder = format === "html" || format === "md";
      const hasMedia = needsMediaFolder && ast.children.some(
        (b) => ["image", "audio"].includes(b.type) && b.srcPath
      );

      if (needsMediaFolder && hasMedia) {
        const parentDir = path.dirname(filePath);
        const ext = path.extname(filePath);
        const baseName = path.basename(filePath, ext);
        const wrapperDir = path.join(parentDir, sanitizeFilename(baseName));
        
        if (!fs.existsSync(wrapperDir)) {
          fs.mkdirSync(wrapperDir, { recursive: true });
        }
        
        filePath = path.join(wrapperDir, `${sanitizeFilename(baseName)}${ext}`);
        await exportMediaFiles(ast, filePath, opts.filesRoot);
      }

      let content;
      if (format === "html") content = htmlFormat.exportToString(ast);
      else if (format === "md") content = mdFormat.exportToString(ast);
      else content = txtFormat.exportToString(ast);

      fs.writeFileSync(filePath, content, "utf-8");
    }
    
    return { ok: true, filePath };
  } catch (error) {
    return { ok: false, error: error.message || "Export failed" };
  }
}

/**
 * Export a document to the specified format.
 *
 * @param {BrowserWindow} window    The parent window for the save dialog
 * @param {string}        docId     Document ID
 * @param {string}        format    One of: gwfd, html, txt, md, docx
 * @param {object}        opts
 * @param {boolean}       opts.includeMedia  (GWFD only) whether to embed media
 * @param {string}        opts.filesRoot     Absolute path to project files/ directory
 * @returns {Promise<{ ok: boolean, filePath?: string, error?: string }>}
 */
async function exportDocument(window, docId, format, opts = {}) {
  try {
    if (!SUPPORTED_FORMATS.includes(format)) {
      return { ok: false, error: `Unsupported format: ${format}` };
    }

    const doc = DocumentsService.getDocument(docId);
    if (!doc) {
      return { ok: false, error: "Document not found" };
    }

    // Show save dialog
    const filter = FORMAT_FILTERS[format];
    const defaultName = sanitizeFilename(doc.title || "Untitled");

    const result = await dialog.showSaveDialog(window, {
      title: `Export as ${filter.name}`,
      defaultPath: `${defaultName}.${filter.extensions[0]}`,
      filters: [filter],
    });

    if (result.canceled || !result.filePath) {
      return { ok: false, error: "canceled" };
    }

    let filePath = result.filePath;
    
    // Determine content source: prefer explicit opt, fall back to doc field
    const contentSource = opts.contentSource || doc.editor_type || 'gatewayforge';
    
    // Handle markdown content source
    if (contentSource === 'markdown') {
      if (format === 'md') {
        // Direct export: markdown â†’ markdown (raw string)
        const content = doc.markdown || '';
        fs.writeFileSync(filePath, content, "utf-8");
        return { ok: true, filePath };
      } else {
        // Convert: markdown â†’ AST â†’ other formats
        const ast = markdownToAst(doc);
        return await exportAstToFormat(ast, format, filePath, opts);
      }
    }

    // Handle gatewayforge documents (existing logic)
    // For formats that may reference companion media (html, md), wrap in a folder:
    //   User picks: ~/Desktop/My_Story.md
    //   We create:  ~/Desktop/My_Story/My_Story.md  +  ~/Desktop/My_Story/media/
    const needsMediaFolder = (format === "html" || format === "md");
    const hasMedia = needsMediaFolder && docHasMedia(doc);

    if (needsMediaFolder && hasMedia) {
      const parentDir = path.dirname(filePath);
      const ext = path.extname(filePath);
      const baseName = path.basename(filePath, ext);
      const wrapperDir = path.join(parentDir, sanitizeFilename(baseName));

      if (!fs.existsSync(wrapperDir)) {
        fs.mkdirSync(wrapperDir, { recursive: true });
      }

      filePath = path.join(wrapperDir, `${sanitizeFilename(baseName)}${ext}`);
    }

    // Convert and write
    if (format === "gwfd") {
      const content = gwfdFormat.exportToString(doc, {
        includeMedia: opts.includeMedia || false,
        filesRoot: opts.filesRoot || "",
      });
      fs.writeFileSync(filePath, content, "utf-8");
    } else if (format === "docx") {
      // DOCX needs AST first, then binary buffer
      const ast = sectionsToAst(doc);
      await resolveMediaBase64(ast, opts.filesRoot);
      const buffer = await docxFormat.exportToBuffer(ast, { filesRoot: opts.filesRoot });
      fs.writeFileSync(filePath, buffer);
    } else {
      // html, txt, md â€” all produce strings via AST
      const ast = sectionsToAst(doc);

      if (format === "html" || format === "md") {
        // Copy media files to a companion folder and use relative paths
        const mediaDir = await exportMediaFiles(ast, filePath, opts.filesRoot);
        // mediaDir is the folder name (relative) e.g. "MyDoc_media"

        let content;
        if (format === "html") content = htmlFormat.exportToString(ast);
        else content = mdFormat.exportToString(ast);

        fs.writeFileSync(filePath, content, "utf-8");
      } else {
        // txt â€” base64 not needed, just plain text placeholders
        let content = txtFormat.exportToString(ast);
        fs.writeFileSync(filePath, content, "utf-8");
      }
    }

    return { ok: true, filePath };
  } catch (error) {
    console.error("[ExportService] exportDocument error:", error);
    return { ok: false, error: error.message || "Export failed" };
  }
}

/**
 * Quick check whether a document has image/audio sections with srcPath.
 */
function docHasMedia(doc) {
  return (doc.sections || []).some(
    (s) => ["image", "audio"].includes(s.type) && s.srcPath
  );
}

/**
 * Copy media files (image/audio) to a `media/` subfolder next to the exported file.
 * Mutates AST blocks: sets block.mediaSrc to the relative path for use in HTML/MD.
 *
 * Structure created:
 *   My_Story/
 *     My_Story.md
 *     media/
 *       photo.png
 *       recording.mp3
 *
 * block.mediaSrc is set to "media/photo.png" (relative to the .md file).
 *
 * @returns {string|null}  The media folder name (relative), or null if no media
 */
async function exportMediaFiles(ast, exportFilePath, filesRoot) {
  if (!filesRoot) return null;

  const mediaBlocks = (ast.children || []).filter(
    (b) => ["image", "audio"].includes(b.type) && b.srcPath
  );

  if (mediaBlocks.length === 0) return null;

  const exportDir = path.dirname(exportFilePath);
  const mediaDirPath = path.join(exportDir, "media");

  // Create media directory
  if (!fs.existsSync(mediaDirPath)) {
    fs.mkdirSync(mediaDirPath, { recursive: true });
  }

  const usedNames = new Set();

  for (const block of mediaBlocks) {
    try {
      const absPath = path.join(filesRoot, ...block.srcPath.split("/"));
      if (!fs.existsSync(absPath)) continue;

      // Derive a unique filename
      let baseName = path.basename(block.srcPath);
      if (usedNames.has(baseName)) {
        const ext = path.extname(baseName);
        const stem = path.basename(baseName, ext);
        let n = 2;
        while (usedNames.has(`${stem}_${n}${ext}`)) n++;
        baseName = `${stem}_${n}${ext}`;
      }
      usedNames.add(baseName);

      // Copy file
      const destPath = path.join(mediaDirPath, baseName);
      fs.copyFileSync(absPath, destPath);

      // Set relative path on AST block for the format writer to use
      block.mediaSrc = `media/${baseName}`;
    } catch {
      // skip unreadable files
    }
  }

  return "media";
}

/**
 * Resolve media blocks in an AST to base64 data URIs.
 * Reads from the project's files/ directory.
 * Used only for DOCX export (images embedded directly in the binary).
 */
async function resolveMediaBase64(ast, filesRoot) {
  if (!filesRoot) return;

  for (const block of ast.children || []) {
    // Video sections are YouTube links, not local files â€” skip
    if (!["image", "audio"].includes(block.type)) continue;
    if (!block.srcPath || block.base64) continue;

    try {
      const absPath = path.join(filesRoot, ...block.srcPath.split("/"));
      if (!fs.existsSync(absPath)) continue;

      const buf = fs.readFileSync(absPath);
      const ext = path.extname(block.srcPath).replace(".", "").toLowerCase();
      const mime = guessMime(ext);
      block.base64 = `data:${mime};base64,${buf.toString("base64")}`;
      block.mime = mime;
    } catch {
      // skip unreadable files
    }
  }
}

function guessMime(ext) {
  const map = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    webp: "image/webp", gif: "image/gif", svg: "image/svg+xml",
    bmp: "image/bmp", tiff: "image/tiff", avif: "image/avif",
    mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
    flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac",
  };
  return map[ext] || "application/octet-stream";
}

/**
 * Extract mention entity IDs from an HTML string.
 */
function collectMentionIds(html, idSet) {
  if (!html) return;
  const $ = cheerio.load(`<body>${html}</body>`, { xml: false, decodeEntities: true });
  $('span[data-mention-id]').each(function () {
    const mid = $(this).attr('data-mention-id');
    if (mid) idSet.add(mid);
  });
}

/**
 * Extract document mention IDs from an HTML string.
 * Matches spans with data-mention-type="document".
 */
function collectDocMentionIds(html, idSet) {
  if (!html) return;
  const $ = cheerio.load(`<body>${html}</body>`, { xml: false, decodeEntities: true });
  $('span[data-mention-type="document"]').each(function () {
    const mid = $(this).attr('data-mention-id');
    if (mid) idSet.add(mid);
  });
}

/**
 * Extract document mention IDs from a markdown string.
 * Matches [[docId|Display Text]] syntax.
 */
function collectDocMentionIdsFromMarkdown(markdown, idSet) {
  if (!markdown) return;
  const regex = /\[\[([^\]|]+)\|([^\]]*)\]\]/g;
  let match;
  while ((match = regex.exec(markdown)) !== null) {
    if (match[1]) idSet.add(match[1]);
  }
}

/**
 * Compile multiple documents into a single export file.
 *
 * @param {BrowserWindow} window   Parent window for save dialog
 * @param {object}        payload
 * @param {string}        payload.title          Manuscript title
 * @param {Array}         payload.items          [{ docId, breakBefore }]
 * @param {string}        format                 One of: docx, html, txt, md
 * @param {object}        opts
 * @param {string}        opts.filesRoot         Absolute path to project files/ directory
 * @returns {Promise<{ ok: boolean, filePath?: string, error?: string }>}
 */
async function compileDocuments(window, payload, format, opts = {}) {
  try {
    const compilableFormats = ["docx", "html", "txt", "md"];
    if (!compilableFormats.includes(format)) {
      return { ok: false, error: `Unsupported compile format: ${format}` };
    }

    const { title = "Untitled Manuscript", items = [], formatting, frontMatter = [], backMatter = [] } = payload || {};
    if (items.length === 0 && frontMatter.length === 0 && backMatter.length === 0) {
      return { ok: false, error: "No documents to compile" };
    }

    // Build a merged AST from all documents
    const mergedAst = {
      type: "document",
      title,
      format: {},
      formatting: formatting || {},
      children: [],
    };

    // Content handling options from formatting
    const contentOpts = {
      mentions: (formatting || {}).mentions || 'display-text',
      tags: (formatting || {}).tags || 'remove',
    };

    // Helper: append a document's sections to the AST
    const appendDoc = (docId, contentSource) => {
      const doc = DocumentsService.getDocument(docId);
      if (!doc) return;
      
      if (!mergedAst.format || Object.keys(mergedAst.format).length === 0) {
        if (doc.format) mergedAst.format = { ...(doc.format || {}) };
      }
      
      // Use the per-item content source, fall back to doc.editor_type
      const source = contentSource || doc.editor_type || 'gatewayforge';
      const ast = source === 'markdown' 
        ? markdownToAst(doc, contentOpts)
        : sectionsToAst(doc, contentOpts);
        
      for (const child of ast.children) {
        mergedAst.children.push(child);
      }
    };

    // Helper: wrap a string in an inline text node array
    const txt = (value, opts = {}) => [{ type: "text", value, bold: !!opts.bold, italic: !!opts.italic, underline: !!opts.underline }];

    // Helper: generate AST blocks for a configurable matter item
    const generateMatterBlocks = (matter) => {
      const blocks = [];
      switch (matter.type) {
        case "title-page": {
          if (matter.data?.title || title) {
            blocks.push({ type: "header", level: 1, content: txt(matter.data?.title || title), attrs: { align: "center" } });
          }
          if (matter.data?.subtitle) {
            blocks.push({ type: "header", level: 2, content: txt(matter.data.subtitle), attrs: { align: "center" } });
          }
          if (matter.data?.author) {
            blocks.push({ type: "paragraph", content: txt(matter.data.author), attrs: { align: "center" } });
          }
          break;
        }
        case "toc": {
          blocks.push({ type: "header", level: 2, content: txt("Table of Contents"), attrs: { align: "center" } });
          // Auto-generate TOC entries from main document titles
          let tocNum = 0;
          for (let i = 0; i < items.length; i++) {
            if (items[i].type === 'divider') {
              blocks.push({ type: "paragraph", content: txt(items[i].label || 'Untitled Section', { bold: true }) });
            } else {
              tocNum++;
              const doc = DocumentsService.getDocument(items[i].docId);
              if (doc) {
                blocks.push({ type: "paragraph", content: txt(`${tocNum}. ${doc.title || "Untitled"}`) });
              }
            }
          }
          break;
        }
        case "copyright":
        case "dedication":
        case "foreword":
        case "preface":
        case "acknowledgments":
        case "about-author": {
          blocks.push({ type: "header", level: 2, content: txt(matter.label || matter.type) });
          if (matter.data?.text) {
            // Split text by double newlines into paragraphs
            const paragraphs = matter.data.text.split(/\n\n+/);
            for (const p of paragraphs) {
              if (p.trim()) blocks.push({ type: "paragraph", content: txt(p.trim()) });
            }
          }
          break;
        }
        case "glossary": {
          blocks.push({ type: "header", level: 2, content: txt(matter.label || "Glossary") });

          // Collect entity IDs from document mentions
          const mentionedIds = new Set();
          for (const it of items) {
            const doc = DocumentsService.getDocument(it.docId);
            if (!doc?.sections) continue;
            for (const sec of doc.sections) {
              const html = sec.content || '';
              if (sec.items) {
                for (const li of sec.items) {
                  if (li.content) collectMentionIds(li.content, mentionedIds);
                }
              }
              collectMentionIds(html, mentionedIds);
            }
          }

          // Merge manual entity IDs
          for (const eid of (matter.data?.entityIds || [])) {
            mentionedIds.add(eid);
          }

          // Look up each entity, sort alphabetically, generate entries
          const entries = [];
          for (const eid of mentionedIds) {
            const ent = EntitiesService.getEntity(eid);
            if (!ent || ent.deleted_at) continue;
            const desc = ent.data?.description
              ? cheerio.load(ent.data.description).text().trim()
              : '';
            entries.push({ name: ent.name || 'Unnamed', description: desc });
          }
          entries.sort((a, b) => a.name.localeCompare(b.name));

          for (const entry of entries) {
            blocks.push({
              type: "paragraph",
              content: [
                { type: "text", value: entry.name, bold: true, italic: false, underline: false },
                ...(entry.description ? [{ type: "text", value: ` \u2014 ${entry.description}`, bold: false, italic: false, underline: false }] : []),
              ],
            });
          }

          if (entries.length === 0) {
            blocks.push({ type: "paragraph", content: txt("No glossary entries found.") });
          }
          break;
        }
        case "epigraph": {
          if (matter.data?.text) {
            blocks.push({ type: "paragraph", content: txt(matter.data.text, { italic: true }), attrs: { align: "center" } });
          }
          if (matter.data?.attribution) {
            blocks.push({ type: "paragraph", content: txt(`â€” ${matter.data.attribution}`), attrs: { align: "center" } });
          }
          break;
        }
        default:
          break;
      }
      return blocks;
    };

    // Front matter
    for (const fm of frontMatter) {
      const blocks = generateMatterBlocks(fm);
      for (const b of blocks) mergedAst.children.push(b);
      if (blocks.length > 0) {
        mergedAst.children.push({ type: "compile-break", breakType: "page" });
      }
    }

    // Chapter numbering helper
    const chapterNumbering = (formatting || {}).chapterNumbering || "none";
    const useTitle = chapterNumbering === "title" || chapterNumbering.endsWith("-title");
    const numberMode = chapterNumbering.replace(/-title$/, "");
    const sceneBreakStyle = (formatting || {}).sceneBreakStyle;

    const formatChapterNumber = (n) => {
      const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
        "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty",
        "Twenty-One", "Twenty-Two", "Twenty-Three", "Twenty-Four", "Twenty-Five"];
      const toRoman = (num) => {
        const vals = [1000, 900, 500, 400, 100, 90, 50, 40, 10, 9, 5, 4, 1];
        const syms = ["M", "CM", "D", "CD", "C", "XC", "L", "XL", "X", "IX", "V", "IV", "I"];
        let r = "";
        for (let i = 0; i < vals.length; i++) { while (num >= vals[i]) { r += syms[i]; num -= vals[i]; } }
        return r;
      };
      switch (numberMode) {
        case "chapter-decimal": return `Chapter ${n}`;
        case "chapter-word": return `Chapter ${words[n] || n}`;
        case "roman": return toRoman(n);
        case "decimal": return `${n}`;
        case "part-word": return `Part ${words[n] || n}`;
        default: return null;
      }
    };

    // Main items
    let chapterNum = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const breakBefore = item.breakBefore;

      // Insert break before this item (except the first, unless front matter preceded)
      if (i > 0 || frontMatter.length > 0) {
        const brk = breakBefore || "page";
        if (brk !== "none") {
          const breakNode = { type: "compile-break", breakType: brk };
          if (brk === "scene" && sceneBreakStyle) breakNode.sceneGlyph = sceneBreakStyle;
          mergedAst.children.push(breakNode);
        }
      }

      // Section divider â€” render as centered heading, skip chapter numbering
      if (item.type === 'divider') {
        mergedAst.children.push({ type: "header", level: 1, content: txt(item.label || 'Untitled Section'), attrs: { align: "center" } });
        continue;
      }

      const { docId } = item;

      // Insert chapter heading (number, title, or both)
      if (chapterNumbering !== "none") {
        chapterNum++;
        const doc = DocumentsService.getDocument(docId);
        const docTitle = doc?.title || "Untitled";
        const numberLabel = formatChapterNumber(chapterNum);

        let heading;
        if (chapterNumbering === "title") {
          heading = docTitle;
        } else if (useTitle && numberLabel) {
          heading = `${numberLabel}: ${docTitle}`;
        } else {
          heading = numberLabel;
        }

        if (heading) {
          mergedAst.children.push({ type: "header", level: 2, content: [{ type: "text", value: heading, bold: false, italic: false, underline: false }], attrs: { align: "center" } });
        }
      }

      appendDoc(docId, item.contentSource);
    }

    // Back matter
    for (const bm of backMatter) {
      mergedAst.children.push({ type: "compile-break", breakType: "page" });
      const blocks = generateMatterBlocks(bm);
      for (const b of blocks) mergedAst.children.push(b);
    }

    // Show save dialog
    const filter = FORMAT_FILTERS[format];
    if (!filter) return { ok: false, error: `Unknown format: ${format}` };

    const defaultName = sanitizeFilename(title);
    const result = await dialog.showSaveDialog(window, {
      title: `Compile as ${filter.name}`,
      defaultPath: `${defaultName}.${filter.extensions[0]}`,
      filters: [filter],
    });

    if (result.canceled || !result.filePath) {
      return { ok: false, error: "canceled" };
    }

    let filePath = result.filePath;

    if (format === "docx") {
      await resolveMediaBase64(mergedAst, opts.filesRoot);
      const buffer = await docxFormat.exportToBuffer(mergedAst, { filesRoot: opts.filesRoot });
      fs.writeFileSync(filePath, buffer);
    } else {
      const needsMediaFolder = format === "html" || format === "md";
      const hasMedia = needsMediaFolder && mergedAst.children.some(
        (b) => ["image", "audio"].includes(b.type) && b.srcPath
      );

      if (needsMediaFolder && hasMedia) {
        const parentDir = path.dirname(filePath);
        const ext = path.extname(filePath);
        const baseName = path.basename(filePath, ext);
        const wrapperDir = path.join(parentDir, sanitizeFilename(baseName));
        if (!fs.existsSync(wrapperDir)) {
          fs.mkdirSync(wrapperDir, { recursive: true });
        }
        filePath = path.join(wrapperDir, `${sanitizeFilename(baseName)}${ext}`);
      }

      if (needsMediaFolder) {
        await exportMediaFiles(mergedAst, filePath, opts.filesRoot);
      }

      let content;
      if (format === "html") content = htmlFormat.exportToString(mergedAst);
      else if (format === "md") content = mdFormat.exportToString(mergedAst);
      else content = txtFormat.exportToString(mergedAst);

      fs.writeFileSync(filePath, content, "utf-8");
    }

    return { ok: true, filePath };
  } catch (error) {
    console.error("[ExportService] compileDocuments error:", error);
    return { ok: false, error: error.message || "Compile failed" };
  }
}

function sanitizeFilename(name) {
  return String(name || "Untitled")
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "")
    .trim() || "Untitled";
}

module.exports = {
  exportDocument,
  compileDocuments,
  checkDocumentMedia,
  SUPPORTED_FORMATS,
};
