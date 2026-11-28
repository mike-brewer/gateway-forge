// src/main/services/export/formats/gwfd.js
// Gateway Forge Document (.gwfd) — custom JSON format
//
// Export: writes the raw document structure (sections, format, data, title).
//         Optionally includes a .media[] array with base64-encoded media files.
// Import: reads the JSON and returns sections/format/title directly (bypasses AST).

const fs = require("fs");
const path = require("path");

const GWFD_FORMAT = "gwfd";
const GWFD_VERSION = 1;

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------

/**
 * Build the GWFD JSON object from a plain document.
 * @param {object} doc           Plain document (id, title, sections, format, data)
 * @param {object} opts
 * @param {boolean} opts.includeMedia  Whether to embed media as base64
 * @param {string}  opts.filesRoot     Absolute path to the project's files/ directory
 * @returns {object}  The GWFD object ready to be serialized
 */
function buildGwfd(doc, opts = {}) {
  const gwfd = {
    _format: GWFD_FORMAT,
    _version: GWFD_VERSION,
    title: doc.title || "Untitled",
    sections: doc.sections || [],
    format: doc.format || {},
    data: doc.data || {},
  };

  if (opts.includeMedia && opts.filesRoot) {
    const media = [];
    const sections = Array.isArray(doc.sections) ? doc.sections : [];

    for (const section of sections) {
      // Video sections are YouTube links, not local files — skip
      if (!["image", "audio"].includes(section.type)) continue;
      if (!section.srcPath) continue;

      const absPath = path.join(opts.filesRoot, ...section.srcPath.split("/"));
      if (!fs.existsSync(absPath)) continue;

      try {
        const buf = fs.readFileSync(absPath);
        const ext = path.extname(section.srcPath).replace(".", "").toLowerCase();
        const mime = guessMime(ext);
        media.push({
          srcPath: section.srcPath,
          base64: `data:${mime};base64,${buf.toString("base64")}`,
        });
      } catch {
        // skip files we can't read
      }
    }

    if (media.length > 0) {
      gwfd.media = media;
    }
  }

  return gwfd;
}

/**
 * Serialize GWFD to a JSON string.
 */
function exportToString(doc, opts = {}) {
  const gwfd = buildGwfd(doc, opts);
  return JSON.stringify(gwfd, null, 2);
}

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------

/**
 * Parse a .gwfd JSON string/buffer and return { title, sections, format, data, media }.
 * On import, media entries should be written to the project's files/ dir,
 * and section srcPaths should be updated accordingly.
 *
 * @param {string|Buffer} input  The .gwfd file contents
 * @returns {object}  { title, sections, format, data, media: [{srcPath, base64}] }
 */
function importFromString(input) {
  const str = typeof input === "string" ? input : input.toString("utf-8");
  const gwfd = JSON.parse(str);

  if (gwfd._format !== GWFD_FORMAT) {
    throw new Error("Not a valid .gwfd file (missing _format field)");
  }

  return {
    title: gwfd.title || "Untitled",
    sections: Array.isArray(gwfd.sections) ? gwfd.sections : [],
    format: gwfd.format || {},
    data: gwfd.data || {},
    media: Array.isArray(gwfd.media) ? gwfd.media : [],
  };
}

/**
 * Write media entries from a GWFD import into the project's files/ directory.
 * Returns a map of { originalSrcPath → newSrcPath } for updating section references.
 *
 * @param {Array}  media       Array of { srcPath, base64 }
 * @param {string} filesRoot   Absolute path to the project's files/ directory
 * @returns {object}  Map of original→final srcPath
 */
function writeMediaFiles(media, filesRoot) {
  const pathMap = {};
  if (!Array.isArray(media) || !filesRoot) return pathMap;

  for (const entry of media) {
    if (!entry.srcPath || !entry.base64) continue;

    try {
      // Parse the base64 data URI
      const matches = entry.base64.match(/^data:[^;]+;base64,(.+)$/);
      if (!matches) continue;

      const buf = Buffer.from(matches[1], "base64");
      const targetPath = path.join(filesRoot, ...entry.srcPath.split("/"));

      // Ensure parent directory exists
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });

      // Avoid overwriting — if file exists, create a unique name
      let finalPath = targetPath;
      let finalSrcPath = entry.srcPath;
      if (fs.existsSync(targetPath)) {
        const ext = path.extname(targetPath);
        const base = path.basename(targetPath, ext);
        const dir = path.dirname(targetPath);
        let i = 1;
        while (fs.existsSync(finalPath)) {
          const newName = `${base} ${i}${ext}`;
          finalPath = path.join(dir, newName);
          const srcParts = entry.srcPath.split("/");
          srcParts[srcParts.length - 1] = newName;
          finalSrcPath = srcParts.join("/");
          i++;
        }
      }

      fs.writeFileSync(finalPath, buf);
      pathMap[entry.srcPath] = finalSrcPath;
    } catch {
      // skip failed writes
    }
  }

  return pathMap;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function guessMime(ext) {
  const map = {
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg",
    webp: "image/webp", gif: "image/gif", svg: "image/svg+xml",
    bmp: "image/bmp", tiff: "image/tiff", avif: "image/avif",
    mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm",
    mkv: "video/x-matroska", avi: "video/x-msvideo",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg",
    flac: "audio/flac", m4a: "audio/mp4", aac: "audio/aac",
  };
  return map[ext] || "application/octet-stream";
}

module.exports = {
  exportToString,
  importFromString,
  writeMediaFiles,
  buildGwfd,
  GWFD_FORMAT,
  GWFD_VERSION,
};
