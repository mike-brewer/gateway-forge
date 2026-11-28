// src/main/services/filesService.js
const fs = require("fs");
const path = require("path");




const FILES_DIRNAME = "files";

// Maximum bytes returned to the renderer in a single files:read call (250 MB).
const MAX_READ_BYTES = 250 * 1024 * 1024;

// Extensions that must never be written into or imported into a project.
// These are executable / script types that could be weaponised when a project
// is shared and synced to collaborators.
const BLOCKED_EXTENSIONS = new Set([
  "exe", "bat", "cmd", "com", "msi", "pif", "scr",   // Windows executables
  "pkg", "dmg",                                         // macOS installers
  "deb", "rpm", "appimage",                             // Linux packages
  "sh", "bash", "zsh", "fish", "csh", "ksh", "command", // shell scripts
  "ps1", "psm1", "psd1",                               // PowerShell
  "vbs", "vbe", "wsf", "wsh", "hta",                   // Windows Script Host
]);

function assertSafeExtension(name) {
  const ext = extOf(String(name || ""));
  if (BLOCKED_EXTENSIONS.has(ext)) {
    throw new Error(`File type '.${ext}' is not allowed in project files`);
  }
}

// Verify that `absPath` (which must exist) resolves to a real path still
// under `rootAbs`. Prevents symlink-based escape from the files directory.
function assertUnderRoot(absPath, rootAbs) {
  try {
    const realTarget = fs.realpathSync(absPath);
    const realRoot   = fs.realpathSync(rootAbs);
    const rootWithSep = realRoot.endsWith(path.sep) ? realRoot : realRoot + path.sep;
    if (realTarget !== realRoot && !realTarget.startsWith(rootWithSep)) {
      throw new Error("Path resolves outside the project files directory");
    }
  } catch (e) {
    // realpathSync fails if path does not exist; that is fine for writes,
    // but for reads the stat guard above will already have caught it.
    if (e.code !== "ENOENT") throw e;
  }
}

// --- helpers ---
function requireCanEdit() {
  return;
}

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function requireProject(projectService) {
  const cur = projectService.getCurrentProject();
  if (!cur?.projectPath) throw new Error("No project open");
  return cur;
}

function getFilesRoot(projectPath) {
  return path.join(projectPath, FILES_DIRNAME);
}

function toPosix(p) {
  return String(p || "").replace(/\\/g, "/");
}

function isIgnoredName(name) {
  return name === ".DS_Store" || name === "Thumbs.db";
}

// Block traversal/absolute paths when using relFiles paths
function assertSafeRel(relPosix) {
  const rel = toPosix(relPosix || "");
  if (!rel || rel.startsWith("/") || /^[A-Za-z]:\//.test(rel)) {
    throw new Error("Invalid relative path (absolute not allowed)");
  }
  const parts = rel.split("/");
  if (parts.some((p) => p === "..")) {
    throw new Error("Invalid relative path ('..' not allowed)");
  }
  return rel;
}

function resolveAbsFromRelFiles(projectPath, relFilesPosix) {
  const safe = assertSafeRel(relFilesPosix);
  const segs = safe.split("/").filter(Boolean);
  return path.join(getFilesRoot(projectPath), ...segs);
}

// For folder creation / renames: names cannot contain slashes/backslashes
function assertSafeName(name) {
  const n = String(name || "").trim();
  if (!n) throw new Error("Invalid name (empty)");
  if (n === "." || n === "..") throw new Error("Invalid name");
  if (n.includes("/") || n.includes("\\")) throw new Error("Invalid name (no slashes)");
  // Optional: block control chars
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1F\x7F]/.test(n)) throw new Error("Invalid name (control characters)");
  return n;
}

function exists(absPath) {
  try {
    fs.accessSync(absPath);
    return true;
  } catch {
    return false;
  }
}

function statSafe(absPath) {
  try {
    return fs.statSync(absPath);
  } catch {
    return null;
  }
}

// --- file typing ---
function extOf(name) {
  const i = String(name || "").lastIndexOf(".");
  return i >= 0 ? name.slice(i + 1).toLowerCase() : "";
}

function kindFromExt(ext) {
  if (!ext) return "other";
  if (ext === "gif") return "gif";
  if (["png", "jpg", "jpeg", "webp", "bmp", "svg", "tiff", "avif"].includes(ext)) return "image";
  if (["mp4", "mov", "webm", "mkv", "avi", "m4v"].includes(ext)) return "video";
  if (["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"].includes(ext)) return "audio";
  if (["glb", "gltf", "fbx", "obj", "stl", "dae", "usdz"].includes(ext)) return "model3d";
  return "other";
}

function mimeFromExt(ext) {
  const map = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    svg: "image/svg+xml",
    bmp: "image/bmp",
    tiff: "image/tiff",
    avif: "image/avif",

    mp4: "video/mp4",
    mov: "video/quicktime",
    webm: "video/webm",
    mkv: "video/x-matroska",
    avi: "video/x-msvideo",
    m4v: "video/x-m4v",

    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    flac: "audio/flac",
    m4a: "audio/mp4",
    aac: "audio/aac",
    opus: "audio/opus",

    glb: "model/gltf-binary",
    gltf: "model/gltf+json",
    obj: "model/obj",
    stl: "model/stl",
    fbx: "application/octet-stream",
    dae: "model/vnd.collada+xml",
    usdz: "model/vnd.usdz+zip",
  };

  return map[ext] || "application/octet-stream";
}





function splitNameExt(name) {
  const n = String(name || "");
  const i = n.lastIndexOf(".");
  // treat ".env" and "no-ext" as no-ext
  if (i <= 0) return { base: n, ext: "" };
  return { base: n.slice(0, i), ext: n.slice(i) }; // ext includes dot
}

function joinNameExt(base, extWithDot) {
  return `${base}${extWithDot || ""}`;
}

// Builds candidate names: "name", "name 1", "name 2", ...
// For files: "base.ext", "base 1.ext", ...
function pickUniqueNameInDir(parentAbs, desiredName, opts = {}) {
  const {
    isFile = false,
    ignoreAbs = null,   // if provided, treat this one path as "not existing" (rename/move self)
    maxTries = 10000,
  } = opts;

  const desired = assertSafeName(desiredName);

  const { base, ext } = isFile ? splitNameExt(desired) : { base: desired, ext: "" };

  // try without suffix first
  for (let i = 0; i <= maxTries; i++) {
    const candidateBase = i === 0 ? base : `${base} ${i}`;
    const candidate = isFile ? joinNameExt(candidateBase, ext) : candidateBase;

    const candidateAbs = path.join(parentAbs, candidate);

    if (ignoreAbs && path.resolve(candidateAbs) === path.resolve(ignoreAbs)) {
      // if candidate equals the current path, it's allowed (no-op case handled elsewhere too)
      return candidate;
    }

    if (!exists(candidateAbs)) return candidate;
  }

  throw new Error("Could not find an available name");
}





function matchesKinds(kind, kinds) {
  if (!Array.isArray(kinds) || kinds.length === 0) return true;
  return kinds.includes(kind);
}

// --- copy helpers for EXDEV fallback ---
function copyFileSync(src, dst) {
  ensureDir(path.dirname(dst));
  fs.copyFileSync(src, dst);
}

function copyDirRecursiveSync(srcDir, dstDir) {
  ensureDir(dstDir);
  const resolvedSrc = path.resolve(srcDir);
  const resolvedDst = path.resolve(dstDir);
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const ent of entries) {
    const src = path.join(srcDir, ent.name);
    const dst = path.join(dstDir, ent.name);
    if (ent.isDirectory()) {
      // Guard: skip if the destination is the same as or inside the source,
      // which would cause infinite recursion.
      const rSrc = path.resolve(src);
      const rDst = path.resolve(dst);
      if (rDst === rSrc || rDst.startsWith(rSrc + path.sep)) continue;
      copyDirRecursiveSync(src, dst);
    } else {
      copyFileSync(src, dst);
    }
  }
}

function removeDirRecursiveSync(dir) {
  // Node 14+ supports rmSync
  fs.rmSync(dir, { recursive: true, force: true });
}

function renameWithFallback(srcAbs, dstAbs) {
  try {
    ensureDir(path.dirname(dstAbs));
    fs.renameSync(srcAbs, dstAbs);
  } catch (e) {
    // cross-device move
    if (e && e.code === "EXDEV") {
      const st = fs.statSync(srcAbs);
      if (st.isDirectory()) {
        copyDirRecursiveSync(srcAbs, dstAbs);
        removeDirRecursiveSync(srcAbs);
      } else {
        copyFileSync(srcAbs, dstAbs);
        fs.unlinkSync(srcAbs);
      }
      return;
    }
    throw e;
  }
}

// --- path helpers for mutations ---
function getRelProject(relFilesPosix) {
  const relFiles = toPosix(relFilesPosix);
  return toPosix(path.posix.join(FILES_DIRNAME, relFiles));
}

function buildEntryResult(projectPath, absPath, relFilesPosix) {
  const st = fs.statSync(absPath);
  const name = path.basename(absPath);
  const type = st.isDirectory() ? "dir" : "file";

  const base = {
    ok: true,
    id: toPosix(relFilesPosix),
    name,
    type,
    relFiles: toPosix(relFilesPosix),
    relProject: getRelProject(relFilesPosix),
    // abs intentionally omitted from IPC responses — leaks local filesystem layout
    mtime: Number(st.mtimeMs || 0),
  };

  if (type === "file") {
    const ext = extOf(name);
    base.ext = ext;
    base.kind = kindFromExt(ext);
    base.mime = mimeFromExt(ext);
    base.size = Number(st.size || 0);
  } else {
    base.children = [];
  }

  return base;
}

// --- core: read directory recursively ---
function readFilesTree(projectService, opts = {}) {
  const {
    includeHidden = false,
    includeStats = true,
    includeFiles = true,
    includeDirs = true,
    maxDepth = Infinity,
    kinds = null,
  } = opts;

  const { projectPath } = requireProject(projectService);
  const rootAbs = getFilesRoot(projectPath);
  ensureDir(rootAbs);

  const rootRelProject = FILES_DIRNAME; // "files"

  function walk(absDir, relDirFilesPosix, depth) {
    let entries;
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch {
      return [];
    }

    const out = [];

    for (const ent of entries) {
      const name = ent.name;
      if (!includeHidden && name.startsWith(".")) continue;
      if (isIgnoredName(name)) continue;

      const abs = path.join(absDir, name);
      const relFiles = relDirFilesPosix ? `${relDirFilesPosix}/${name}` : name;
      const relFilesPosix = toPosix(relFiles);

      const relProjectPosix = toPosix(path.posix.join(rootRelProject, relFilesPosix));

      let st = null;
      if (includeStats) {
        try {
          st = fs.statSync(abs);
        } catch {
          st = null;
        }
      }

      if (ent.isDirectory()) {
        if (!includeDirs) continue;

        const node = {
          id: relFilesPosix,
          name,
          type: "dir",
          relFiles: relFilesPosix,
          relProject: relProjectPosix,
          children: [],
        };

        if (st) node.mtime = Number(st.mtimeMs || 0);

        if (depth < maxDepth) {
          node.children = walk(abs, relFilesPosix, depth + 1);
          if (Array.isArray(kinds) && kinds.length && node.children.length === 0) {
            continue;
          }
        }

        out.push(node);
      } else {
        if (!includeFiles) continue;

        const ext = extOf(name);
        const kind = kindFromExt(ext);
        if (!matchesKinds(kind, kinds)) continue;

        const node = {
          id: relFilesPosix,
          name,
          type: "file",
          relFiles: relFilesPosix,
          relProject: relProjectPosix,
          ext,
          kind,
          mime: mimeFromExt(ext),
        };

        if (st) {
          node.size = Number(st.size || 0);
          node.mtime = Number(st.mtimeMs || 0);
        }

        out.push(node);
      }
    }

    out.sort((a, b) => {
      if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
      return (a.name || "").localeCompare(b.name || "");
    });

    return out;
  }

  return {
    ok: true,
    rootName: FILES_DIRNAME,
    rootRelProject,
    tree: walk(rootAbs, "", 0),
  };
}

function readFilesFlat(projectService, opts = {}) {
  const treeRes = readFilesTree(projectService, opts);
  if (!treeRes?.ok) return treeRes;

  const flat = [];
  function flatten(nodes) {
    for (const n of nodes) {
      if (n.type === "dir") {
        // Strip the children array so flat items don't carry duplicated subtree references
        const { children, ...dirWithoutChildren } = n;
        flat.push(dirWithoutChildren);
        if (Array.isArray(children)) flatten(children);
      } else {
        flat.push(n);
      }
    }
  }
  flatten(treeRes.tree);

  return {
    ok: true,
    rootName: treeRes.rootName,
    rootRelProject: treeRes.rootRelProject,
    items: flat,
  };
}

// --- read file bytes ---
// Input is relFiles (relative to <project>/files), e.g. "images/a.png"
function readFileBuffer(projectService, relFilesPosix) {
  const { projectPath } = requireProject(projectService);
  const abs = resolveAbsFromRelFiles(projectPath, relFilesPosix);

  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) throw new Error("Not a file");

    // Size cap — prevents OOM on huge files
    if (st.size > MAX_READ_BYTES) {
      throw new Error(`File is too large to read (${(st.size / 1024 / 1024).toFixed(1)} MB, max ${MAX_READ_BYTES / 1024 / 1024} MB)`);
    }

    // Symlink escape prevention — resolve real path and confirm it stays under root
    assertUnderRoot(abs, getFilesRoot(projectPath));

    const buf = fs.readFileSync(abs);

    const relFiles = toPosix(relFilesPosix);
    const relProject = getRelProject(relFiles);

    const name = path.basename(abs);
    const ext = extOf(name);

    return {
      ok: true,
      relFiles,
      relProject,
      // abs omitted — never send local filesystem paths to the renderer
      name,
      ext,
      kind: kindFromExt(ext),
      mime: mimeFromExt(ext),
      size: buf.length,
      mtime: Number(st.mtimeMs || 0),
      bytes: buf,
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

// --- NEW: create folder ---
// parentRelFilesPosix: "" means <project>/files root
function createFolder(projectService, parentRelFilesPosix = "", name) {
  requireCanEdit();
  const { projectPath } = requireProject(projectService);
  const rootAbs = getFilesRoot(projectPath);
  ensureDir(rootAbs);

  let parentAbs = rootAbs;
  let parentRel = "";
  if (parentRelFilesPosix && String(parentRelFilesPosix).trim()) {
    parentRel = assertSafeRel(parentRelFilesPosix);
    parentAbs = resolveAbsFromRelFiles(projectPath, parentRel);
  }

  const st = statSafe(parentAbs);
  if (!st || !st.isDirectory()) throw new Error("Parent folder does not exist");

  const uniqueName = pickUniqueNameInDir(parentAbs, name, { isFile: false });

  const newRelFiles = toPosix(parentRel ? `${parentRel}/${uniqueName}` : uniqueName);
  const newAbs = resolveAbsFromRelFiles(projectPath, newRelFiles);

  fs.mkdirSync(newAbs, { recursive: false });

  return buildEntryResult(projectPath, newAbs, newRelFiles);
}


// --- NEW: rename file/folder in place ---
function renameEntry(projectService, relFilesPosix, newName) {
  requireCanEdit();
  const { projectPath } = requireProject(projectService);

  const rel = assertSafeRel(relFilesPosix);
  const abs = resolveAbsFromRelFiles(projectPath, rel);

  const st = statSafe(abs);
  if (!st) throw new Error("Path does not exist");

  const isFile = st.isFile();

  // keep same parent
  const parentRel = toPosix(path.posix.dirname(rel));
  const parentRelNorm = parentRel === "." ? "" : parentRel;
  const parentAbs = parentRelNorm
    ? resolveAbsFromRelFiles(projectPath, parentRelNorm)
    : getFilesRoot(projectPath);

  // pick unique in the same directory, but don't count "self" as a collision
  const uniqueName = pickUniqueNameInDir(parentAbs, newName, {
    isFile,
    ignoreAbs: abs,
  });

  const dstRel = toPosix(parentRelNorm ? `${parentRelNorm}/${uniqueName}` : uniqueName);
  const dstAbs = resolveAbsFromRelFiles(projectPath, dstRel);

  if (abs === dstAbs) return buildEntryResult(projectPath, abs, rel);

  renameWithFallback(abs, dstAbs);

  return buildEntryResult(projectPath, dstAbs, dstRel);
}


// --- NEW: move (and optionally rename) file/folder ---
function moveEntry(projectService, relFilesPosix, newParentRelFilesPosix = "", newName = null) {
  requireCanEdit();
  const { projectPath } = requireProject(projectService);
  const rootAbs = getFilesRoot(projectPath);
  ensureDir(rootAbs);

  const rel = assertSafeRel(relFilesPosix);
  const srcAbs = resolveAbsFromRelFiles(projectPath, rel);

  const srcSt = statSafe(srcAbs);
  if (!srcSt) throw new Error("Path does not exist");

  const isFile = srcSt.isFile();

  let parentAbs = rootAbs;
  let parentRel = "";
  if (newParentRelFilesPosix && String(newParentRelFilesPosix).trim()) {
    parentRel = assertSafeRel(newParentRelFilesPosix);
    parentAbs = resolveAbsFromRelFiles(projectPath, parentRel);
  }

  const dstParentSt = statSafe(parentAbs);
  if (!dstParentSt || !dstParentSt.isDirectory()) throw new Error("Destination parent does not exist");

  const desiredName = newName ? assertSafeName(newName) : path.posix.basename(rel);

  // unique name in destination dir, ignoring "self" (important if moving within same dir)
  const uniqueName = pickUniqueNameInDir(parentAbs, desiredName, {
    isFile,
    ignoreAbs: srcAbs,
  });

  const dstRel = toPosix(parentRel ? `${parentRel}/${uniqueName}` : uniqueName);
  const dstAbs = resolveAbsFromRelFiles(projectPath, dstRel);

  if (srcAbs === dstAbs) return buildEntryResult(projectPath, srcAbs, rel);

  renameWithFallback(srcAbs, dstAbs);

  return buildEntryResult(projectPath, dstAbs, dstRel);
}


// --- NEW: delete file/folder ---
function deleteEntry(projectService, relFilesPosix) {
  requireCanEdit();
  const { projectPath } = requireProject(projectService);
  
  const rel = assertSafeRel(relFilesPosix);
  const abs = resolveAbsFromRelFiles(projectPath, rel);

  const st = statSafe(abs);
  if (!st) throw new Error("Path does not exist");

  if (st.isDirectory()) {
    removeDirRecursiveSync(abs);
  } else {
    fs.unlinkSync(abs);
  }

  return { ok: true, deleted: rel };
}


// --- NEW: import external files from disk into project files ---
function importFiles(projectService, absolutePaths, destRelFilesPosix = "") {
  console.log('[importFiles] called with', absolutePaths?.length, 'paths, dest:', JSON.stringify(destRelFilesPosix));
  requireCanEdit();
  const { projectPath } = requireProject(projectService);
  const rootAbs = getFilesRoot(projectPath);
  console.log('[importFiles] projectPath:', projectPath, 'filesRoot:', rootAbs);
  ensureDir(rootAbs);

  let parentAbs = rootAbs;
  let parentRel = "";
  if (destRelFilesPosix && String(destRelFilesPosix).trim()) {
    parentRel = assertSafeRel(destRelFilesPosix);
    parentAbs = resolveAbsFromRelFiles(projectPath, parentRel);
  }
  console.log('[importFiles] parentAbs:', parentAbs);

  const st = statSafe(parentAbs);
  if (!st || !st.isDirectory()) {
    console.error('[importFiles] Destination folder does not exist:', parentAbs);
    throw new Error("Destination folder does not exist");
  }

  const results = [];
  for (const srcAbs of absolutePaths) {
    try {
      console.log('[importFiles] processing:', srcAbs);
      const srcSt = fs.statSync(srcAbs);
      const srcName = path.basename(srcAbs);
      if (isIgnoredName(srcName)) { console.log('[importFiles] skipping ignored:', srcName); continue; }

      // Block dangerous/executable file types
      if (srcSt.isFile()) assertSafeExtension(srcName);

      const isFile = srcSt.isFile();
      const uniqueName = pickUniqueNameInDir(parentAbs, srcName, { isFile });
      const newRel = toPosix(parentRel ? `${parentRel}/${uniqueName}` : uniqueName);
      const dstAbs = resolveAbsFromRelFiles(projectPath, newRel);
      console.log('[importFiles] copying', srcAbs, '->', dstAbs, '(isFile:', isFile, ')');

      if (isFile) {
        copyFileSync(srcAbs, dstAbs);
      } else if (srcSt.isDirectory()) {
        copyDirRecursiveSync(srcAbs, dstAbs);
      } else {
        console.log('[importFiles] skipping non-file/non-dir:', srcAbs);
        continue;
      }

      const entry = buildEntryResult(projectPath, dstAbs, newRel);
      console.log('[importFiles] imported:', entry.relFiles);
      results.push(entry);
    } catch (err) {
      console.error('[importFiles] error for', srcAbs, ':', err.message);
      results.push({ ok: false, src: srcAbs, error: err.message });
    }
  }

  console.log('[importFiles] done, imported', results.length, 'items');
  return { ok: true, imported: results };
}


// --- NEW: write dropped files (bytes + name) into project files ---
function writeDroppedFiles(projectService, filesData, destRelFilesPosix = "") {
  console.log('[writeDroppedFiles] called with', filesData?.length, 'files, dest:', JSON.stringify(destRelFilesPosix));
  requireCanEdit();
  const { projectPath } = requireProject(projectService);
  const rootAbs = getFilesRoot(projectPath);
  ensureDir(rootAbs);

  let parentAbs = rootAbs;
  let parentRel = "";
  if (destRelFilesPosix && String(destRelFilesPosix).trim()) {
    parentRel = assertSafeRel(destRelFilesPosix);
    parentAbs = resolveAbsFromRelFiles(projectPath, parentRel);
  }

  const st = statSafe(parentAbs);
  if (!st || !st.isDirectory()) {
    throw new Error("Destination folder does not exist");
  }

  const results = [];
  for (const item of filesData) {
    try {
      const name = item.name;
      if (!name || isIgnoredName(name)) continue;

      // Block dangerous/executable file types
      assertSafeExtension(name);

      // Null/missing bytes guard
      if (item.bytes == null) {
        throw new Error(`No file data provided for '${name}'`);
      }

      // Size cap — works for plain Array, Buffer, TypedArray and any object with .length
      if (item.bytes.length > MAX_READ_BYTES) {
        throw new Error(`File is too large (${(item.bytes.length / 1024 / 1024).toFixed(1)} MB, max ${MAX_READ_BYTES / 1024 / 1024} MB)`);
      }

      const uniqueName = pickUniqueNameInDir(parentAbs, name, { isFile: true });
      const newRel = toPosix(parentRel ? `${parentRel}/${uniqueName}` : uniqueName);
      const dstAbs = resolveAbsFromRelFiles(projectPath, newRel);

      console.log('[writeDroppedFiles] writing', name, '->', dstAbs, '(', item.bytes?.length, 'bytes)');
      ensureDir(path.dirname(dstAbs));
      fs.writeFileSync(dstAbs, Buffer.from(item.bytes));

      const entry = buildEntryResult(projectPath, dstAbs, newRel);
      console.log('[writeDroppedFiles] wrote:', entry.relFiles);
      results.push(entry);
    } catch (err) {
      console.error('[writeDroppedFiles] error for', item.name, ':', err.message);
      results.push({ ok: false, name: item.name, error: err.message });
    }
  }

  console.log('[writeDroppedFiles] done, wrote', results.length, 'items');
  return { ok: true, imported: results };
}


module.exports = {
  readFilesTree,
  readFilesFlat,
  readFileBuffer,

  // new mutations
  createFolder,
  renameEntry,
  moveEntry,
  deleteEntry,
  importFiles,
  writeDroppedFiles,
};
