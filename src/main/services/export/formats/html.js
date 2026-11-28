// src/main/services/export/formats/html.js
// HTML export/import via intermediate AST.

const cheerio = require("cheerio");
const { parseHtmlToInline } = require("../ast");

// ---------------------------------------------------------------------------
// Export: AST → HTML string
// ---------------------------------------------------------------------------

/**
 * Convert an AST document to a standalone HTML string.
 * @param {object} ast  The document AST
 * @returns {string}    Full HTML document string
 */
function exportToString(ast) {
  const fmt = ast.formatting || {};
  const fontFamily = fmt.fontFamily || ast.format?.fontFamily || "sans-serif";
  const fontSize = fmt.fontSize || ast.format?.fontSize || 14;
  const lineHeight = fmt.lineSpacing || "1.6";
  const textIndent = fmt.paragraphIndent ? `text-indent: ${fmt.paragraphIndent}in;` : "";
  const textAlign = fmt.textAlign ? `text-align: ${fmt.textAlign};` : "";
  const pageMargin = fmt.pageMargin ? `padding: 0 ${fmt.pageMargin}in;` : "padding: 0 20px;";

  let body = "";

  for (const block of ast.children || []) {
    body += blockToHtml(block);
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<title>${escapeHtml(ast.title || "Untitled")}</title>
<style>
  body {
    font-family: ${sanitizeFontFamily(fontFamily)};
    font-size: ${fontSize}px;
    max-width: 800px;
    margin: 20px auto;
    ${pageMargin}
    line-height: ${lineHeight};
    color: #222;
    ${textAlign}
  }
  h1, h2, h3, h4, h5, h6 { margin: 0.8em 0 0.4em 0; }
  p { margin: 0.4em 0; ${textIndent} }
  hr { border: none; border-top: 1px solid #ccc; margin: 1em 0; }
  table { border-collapse: collapse; width: 100%; margin: 0.8em 0; }
  th, td { border: 1px solid #ccc; padding: 6px 10px; text-align: left; }
  th { background: #f5f5f5; font-weight: bold; }
  img { max-width: 100%; height: auto; }
  ul, ol { margin: 0.4em 0; padding-left: 1.5em; }
</style>
</head>
<body>
${body}
</body>
</html>`;
}

function blockToHtml(block) {
  const align = block.attrs?.align || block.align;
  const indentStyle = block.indent ? ` style="margin-left: ${block.indent * 24}px; text-align: ${align || "left"}"` : (align && align !== "left" ? ` style="text-align: ${align}"` : "");

  switch (block.type) {
    case "paragraph": {
      const inner = inlineNodesToHtml(block.content);
      return `<p${indentStyle}>${inner || "&nbsp;"}</p>\n`;
    }

    case "header": {
      const level = Math.min(Math.max(block.level || 1, 1), 6);
      const inner = inlineNodesToHtml(block.content);
      return `<h${level}${indentStyle}>${inner}</h${level}>\n`;
    }

    case "list": {
      const items = (block.items || [])
        .map((item) => {
          const itemIndent = item.level ? ` style="margin-left: ${item.level * 20}px"` : "";
          return `<li${itemIndent}>${inlineNodesToHtml(item.content)}</li>`;
        })
        .join("\n");
      const tag = (block.items || []).some((i) => i.listType === "ordered") ? "ol" : "ul";
      return `<${tag}${indentStyle}>\n${items}\n</${tag}>\n`;
    }

    case "table": {
      const cols = block.columns || [];
      const rows = block.rows || [];
      let html = `<table${indentStyle}>\n<thead><tr>`;
      for (const col of cols) {
        html += `<th>${escapeHtml(col.name || "")}</th>`;
      }
      html += `</tr></thead>\n<tbody>\n`;
      for (const row of rows) {
        html += "<tr>";
        for (const col of cols) {
          html += `<td>${escapeHtml((row.cells || {})[col.id] || "")}</td>`;
        }
        html += "</tr>\n";
      }
      html += `</tbody>\n</table>\n`;
      return html;
    }

    case "image": {
      // Prefer companion file path (mediaSrc) for portability; fall back to base64 (DOCX) or srcPath
      const src = block.mediaSrc || block.base64 || block.srcPath || "";
      return `<figure${indentStyle}><img src="${escapeAttr(src)}" alt="" /></figure>\n`;
    }

    case "video": {
      // Build a clean embed URL from videoId / playlistId — avoid deprecated params
      const videoId = block.videoId;
      const playlistId = block.playlistId;
      const startParam = block.start ? `?start=${block.start}` : "";

      if (videoId) {
        const cleanEmbed = `https://www.youtube-nocookie.com/embed/${videoId}${startParam}`;
        return `<figure${indentStyle}><iframe src="${escapeAttr(cleanEmbed)}" referrerpolicy="strict-origin-when-cross-origin" style="width:100%;aspect-ratio:16/9;border:0" allowfullscreen></iframe></figure>\n`;
      }
      if (playlistId) {
        const cleanEmbed = `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(playlistId)}`;
        return `<figure${indentStyle}><iframe src="${escapeAttr(cleanEmbed)}" referrerpolicy="strict-origin-when-cross-origin" style="width:100%;aspect-ratio:16/9;border:0" allowfullscreen></iframe></figure>\n`;
      }
      // Fallback: if we have an embedUrl but no videoId, strip known bad params
      if (block.embedUrl) {
        const cleaned = cleanEmbedUrl(block.embedUrl);
        return `<figure${indentStyle}><iframe src="${escapeAttr(cleaned)}" referrerpolicy="strict-origin-when-cross-origin" style="width:100%;aspect-ratio:16/9;border:0" allowfullscreen></iframe></figure>\n`;
      }
      const url = block.url || "";
      return `<figure${indentStyle}><a href="${escapeAttr(url)}">${escapeHtml(url || "Video")}</a></figure>\n`;
    }

    case "audio": {
      // Prefer companion file path (mediaSrc) for portability; fall back to base64 or srcPath
      const src = block.mediaSrc || block.base64 || block.srcPath || "";
      return `<figure${indentStyle}><audio controls src="${escapeAttr(src)}"></audio></figure>\n`;
    }

    case "divider":
      return "<hr>\n";

    case "compile-break": {
      if (block.breakType === "page") return `<div style="page-break-before: always"></div>\n`;
      if (block.breakType === "section") return `<div style="page-break-before: always"></div>\n`;
      if (block.breakType === "scene") {
        const glyph = escapeHtml(block.sceneGlyph || "* * *");
        return `<p style="text-align: center; margin: 2em 0">${glyph}</p>\n`;
      }
      if (block.breakType === "blank") return `<br>\n<br>\n`;
      return "";
    }

    default:
      return "";
  }
}

function inlineNodesToHtml(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return "";

  let html = "";
  for (const node of nodes) {
    if (node.type === "linebreak") {
      html += "<br>";
      continue;
    }
    if (node.type === "link") {
      let inner = escapeHtml(node.value || "");
      inner = wrapFmt(inner, node);
      html += `<a href="${escapeAttr(node.href || "")}">${inner}</a>`;
      continue;
    }
    if (node.type === "text") {
      let inner = escapeHtml(node.value || "");
      inner = wrapFmt(inner, node);
      html += inner;
      continue;
    }
  }
  return html;
}

// ---------------------------------------------------------------------------
// Import: HTML string → AST
// ---------------------------------------------------------------------------

/**
 * Parse an HTML file string into a document AST.
 * @param {string|Buffer} input
 * @returns {object}  AST document node
 */
function importToAst(input) {
  const str = typeof input === "string" ? input : input.toString("utf-8");
  const $ = cheerio.load(str, { xml: false, decodeEntities: true });

  const title = $("title").text() || "Imported Document";

  const children = [];

  // Process body children (top-level block elements)
  $("body").children().each((_i, el) => {
    const blocks = elementToBlocks($, el);
    children.push(...blocks);
  });

  return {
    type: "document",
    title,
    format: {},
    children,
  };
}

function elementToBlocks($, el) {
  const tag = el.tagName?.toLowerCase();
  if (!tag) return [];

  const blocks = [];
  const indent = parseIndent($(el).css("margin-left"));
  const align = $(el).css("text-align") || "left";

  if (/^h[1-6]$/.test(tag)) {
    blocks.push({
      type: "header",
      level: parseInt(tag[1], 10),
      content: parseHtmlToInline($(el).html() || ""),
      indent,
      align,
    });
  } else if (tag === "p") {
    // Check if this <p> contains only a single special child (img, audio, or YouTube link)
    const children = $(el).contents();
    const img = $(el).find("img");
    const audio = $(el).find("audio");

    if (img.length === 1 && children.length === 1) {
      // <p><img src="..."></p>  → image section
      blocks.push({ type: "image", srcPath: img.attr("src") || "", base64: null, mime: null });
    } else if (audio.length === 1) {
      // <p><audio src="..."></p>  → audio section
      blocks.push({ type: "audio", srcPath: audio.attr("src") || "", base64: null, mime: null });
    } else {
      // Check if this paragraph is solely a YouTube link  →  video section
      const videoBlock = tryExtractYouTubeFromParagraph($, el);
      if (videoBlock) {
        blocks.push(videoBlock);
      } else {
        blocks.push({
          type: "paragraph",
          content: parseHtmlToInline($(el).html() || ""),
          indent,
          align,
        });
      }
    }
  } else if (tag === "ul" || tag === "ol") {
    const items = [];
    walkListItems($, el, tag === "ol" ? "ordered" : "unordered", 0, items);
    blocks.push({ type: "list", items, indent, align });
  } else if (tag === "table") {
    const columns = [];
    const rows = [];

    // Parse headers
    $(el).find("thead th, thead td").each((_i, th) => {
      const colId = `col-${_i}`;
      columns.push({ id: colId, name: $(th).text() || "", width: 140 });
    });

    // If no thead, try first row
    if (columns.length === 0) {
      $(el).find("tr").first().find("th, td").each((_i, td) => {
        const colId = `col-${_i}`;
        columns.push({ id: colId, name: $(td).text() || "", width: 140 });
      });
    }

    // Parse body rows
    const bodyRows = $(el).find("tbody tr");
    const rowsToProcess = bodyRows.length > 0 ? bodyRows : $(el).find("tr").slice(columns.length > 0 ? 1 : 0);

    rowsToProcess.each((_ri, tr) => {
      const cells = {};
      $(tr).find("td, th").each((_ci, td) => {
        const colId = columns[_ci]?.id || `col-${_ci}`;
        cells[colId] = $(td).text() || "";
      });
      rows.push({ id: `row-${_ri}`, cells });
    });

    blocks.push({ type: "table", columns, rows });
  } else if (tag === "hr") {
    blocks.push({ type: "divider" });
  } else if (tag === "figure") {
    const img = $(el).find("img");
    const iframe = $(el).find("iframe");
    const audio = $(el).find("audio");
    if (img.length) {
      blocks.push({ type: "image", srcPath: img.attr("src") || "", base64: null, mime: null });
    } else if (iframe.length) {
      const src = iframe.attr("src") || "";
      const videoBlock = urlToVideoBlock(src);
      if (videoBlock) {
        blocks.push(videoBlock);
      } else {
        // Non-YouTube iframe — store as video with raw URL
        blocks.push({ type: "video", url: src, embedUrl: src, videoId: null, playlistId: null, start: null });
      }
    } else if (audio.length) {
      blocks.push({ type: "audio", srcPath: audio.attr("src") || "", base64: null, mime: null });
    }
  } else if (tag === "img") {
    blocks.push({ type: "image", srcPath: $(el).attr("src") || "", base64: null, mime: null });
  } else if (tag === "iframe") {
    // Standalone iframe (not wrapped in <figure>)
    const src = $(el).attr("src") || "";
    const videoBlock = urlToVideoBlock(src);
    if (videoBlock) {
      blocks.push(videoBlock);
    }
  } else if (tag === "audio") {
    // Standalone <audio> tag
    blocks.push({ type: "audio", srcPath: $(el).attr("src") || "", base64: null, mime: null });
  } else if (tag === "div" || tag === "section" || tag === "article" || tag === "main") {
    // Recurse into container elements
    $(el).children().each((_i, child) => {
      blocks.push(...elementToBlocks($, child));
    });
  } else {
    // Fallback: treat as paragraph
    const html = $(el).html();
    if (html && html.trim()) {
      blocks.push({
        type: "paragraph",
        content: parseHtmlToInline(html),
        indent,
        align,
      });
    }
  }

  return blocks;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Recursively walk <li> children of a <ul>/<ol>, flattening nested lists
 * into a flat items array with correct level values.
 *
 * HTML structure from markdown-it for nested lists:
 *   <ul>
 *     <li>Item A
 *       <ul>
 *         <li>Nested B</li>
 *       </ul>
 *     </li>
 *   </ul>
 *
 * We need to extract:
 *   [{ content: "Item A", level: 0 }, { content: "Nested B", level: 1 }]
 */
function walkListItems($, listEl, listType, level, items) {
  $(listEl).children("li").each((_i, li) => {
    // Get only the direct text/inline content of this <li>,
    // excluding any nested <ul>/<ol>
    const $li = $(li);

    // Clone and remove nested lists to get just the text content
    const $clone = $li.clone();
    $clone.find("ul, ol").remove();
    const textHtml = $clone.html() || "";

    // Also check for margin-based indent (from our own HTML exports)
    const marginLevel = parseIndent($li.css("margin-left"));
    const effectiveLevel = level + marginLevel;

    if (textHtml.trim()) {
      items.push({
        content: parseHtmlToInline(textHtml),
        listType,
        level: effectiveLevel,
      });
    }

    // Recurse into any nested <ul> or <ol> inside this <li>
    $li.children("ul, ol").each((_j, nestedList) => {
      const nestedTag = nestedList.tagName?.toLowerCase();
      const nestedType = nestedTag === "ol" ? "ordered" : "unordered";
      walkListItems($, nestedList, nestedType, effectiveLevel + 1, items);
    });
  });
}

function wrapFmt(html, node) {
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

function sanitizeFontFamily(ff) {
  // Wrap in quotes if it contains spaces, strip dangerous chars
  const clean = String(ff).replace(/[;"'\\]/g, "");
  return clean.includes(" ") ? `"${clean}", sans-serif` : `${clean}, sans-serif`;
}

function parseIndent(marginLeft) {
  if (!marginLeft) return 0;
  const px = parseInt(marginLeft, 10);
  if (isNaN(px) || px <= 0) return 0;
  return Math.round(px / 24);
}

/**
 * Strip deprecated/problematic query params from a YouTube embed URL.
 */
function cleanEmbedUrl(embedUrl) {
  try {
    const url = new URL(embedUrl);
    url.searchParams.delete("modestbranding");
    url.searchParams.delete("rel");
    url.searchParams.delete("playsinline");
    return url.toString();
  } catch {
    return embedUrl;
  }
}

// YouTube URL patterns for detection during import
const YOUTUBE_HOSTS = [
  "youtube.com", "www.youtube.com", "m.youtube.com",
  "music.youtube.com", "youtu.be", "www.youtu.be",
  "youtube-nocookie.com", "www.youtube-nocookie.com",
];

/**
 * Check if a URL is a YouTube link. Returns a video block object or null.
 */
function urlToVideoBlock(href) {
  if (!href) return null;

  let url;
  try {
    url = new URL(href.includes("://") ? href : `https://${href}`);
  } catch {
    return null;
  }

  const host = url.hostname.replace(/^www\./, "").toLowerCase();
  if (!YOUTUBE_HOSTS.some((h) => host === h.replace(/^www\./, ""))) return null;

  const pathname = url.pathname || "/";
  const sp = url.searchParams;

  let videoId = null;
  let playlistId = sp.get("list") || null;
  let start = null;
  const t = sp.get("t") || sp.get("start");
  if (t && /^\d+$/.test(t)) start = Number(t);

  const isYouTubeDomain = host.endsWith("youtube.com") || host.endsWith("youtube-nocookie.com");

  // youtu.be/<id>
  if (host === "youtu.be") {
    const seg = pathname.split("/").filter(Boolean)[0];
    if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) videoId = seg;
  }

  // youtube.com/watch?v=<id>
  if (!videoId && isYouTubeDomain && pathname.startsWith("/watch")) {
    const v = sp.get("v");
    if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) videoId = v;
  }

  // youtube.com/shorts/<id>
  if (!videoId && isYouTubeDomain && pathname.startsWith("/shorts/")) {
    const seg = pathname.split("/").filter(Boolean)[1];
    if (seg && /^[a-zA-Z0-9_-]{11}$/.test(seg)) videoId = seg;
  }

  // youtube.com/embed/<id>  or  youtube-nocookie.com/embed/<id>
  if (!videoId && isYouTubeDomain && pathname.startsWith("/embed/")) {
    const seg = pathname.split("/").filter(Boolean)[1];
    if (seg && seg !== "videoseries" && /^[a-zA-Z0-9_-]{11}$/.test(seg)) videoId = seg;
  }

  if (!videoId && !playlistId) return null;

  // Build clean embed URL
  let embedUrl;
  if (videoId) {
    const embed = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
    if (start) embed.searchParams.set("start", String(start));
    embedUrl = embed.toString();
  } else {
    const embed = new URL("https://www.youtube-nocookie.com/embed/videoseries");
    embed.searchParams.set("list", playlistId);
    embedUrl = embed.toString();
  }

  return {
    type: "video",
    url: href,
    embedUrl,
    videoId,
    playlistId,
    start,
  };
}

/**
 * Check if a <p> element contains only a single YouTube link with optional label text.
 * Returns a video AST block or null.
 */
function tryExtractYouTubeFromParagraph($, el) {
  const anchors = $(el).find("a");
  if (anchors.length !== 1) return null;

  const a = anchors.first();
  const href = a.attr("href") || "";

  // Make sure there's no significant extra text content outside the link
  const fullText = $(el).text().trim();
  const linkText = a.text().trim();
  // Allow prefixes like "Video: " but the link text should be the bulk
  const extraText = fullText.replace(linkText, "").replace(/^video:\s*/i, "").trim();
  if (extraText.length > 0) return null;

  return urlToVideoBlock(href);
}

module.exports = {
  exportToString,
  importToAst,
};
