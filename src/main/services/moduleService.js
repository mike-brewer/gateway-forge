// src/main/services/moduleService.js
// Handles exporting and importing .gwfm module files.
// A .gwfm file is a JSON archive containing entities, relations, documents,
// files metadata, type definitions, and optionally binary file data (base64).

const fs = require("fs");
const path = require("path");
const { dialog } = require("electron");
const EntitiesService = require("./entitiesService");
const RelationsService = require("./relationsService");
const DocumentsService = require("./documentService");
const FilesService = require("./filesService");
const TypesService = require("./typesService");
const ThemeService = require("./themeService");
const ProjectService = require("./projectService");

const GWFM_VERSION = 1;

// ─── helpers ───────────────────────────────────────────────────────────────

/**
 * Recursively collect child entity IDs via "contains" relations.
 */
function collectNestedEntityIds(entityId, allRelations) {
  const nested = new Set();
  const queue = [entityId];

  while (queue.length) {
    const current = queue.shift();
    for (const rel of allRelations) {
      if (
        rel.type === "contains" &&
        rel.source === current &&
        !rel.deleted_at &&
        !nested.has(rel.target)
      ) {
        nested.add(rel.target);
        queue.push(rel.target);
      }
    }
  }

  return nested;
}

/**
 * Collect all relations that touch ANY entity in the given set.
 */
function collectRelationsForEntities(entityIds, allRelations) {
  const entitySet = new Set(entityIds);
  return allRelations.filter(
    (r) =>
      !r.deleted_at &&
      (entitySet.has(r.source) || entitySet.has(r.target))
  );
}

/**
 * Collect entity IDs that sit on the other side of the given relations,
 * but aren't already in the entityIds set.
 */
function collectRelatedEntityIds(entityIds, relations) {
  const existing = new Set(entityIds);
  const additional = new Set();

  for (const rel of relations) {
    if (!existing.has(rel.source)) additional.add(rel.source);
    if (!existing.has(rel.target)) additional.add(rel.target);
  }

  return additional;
}

/**
 * Collect documents whose parent_id is in the entity set.
 */
function collectDocumentsForEntities(entityIds, allDocuments) {
  const entitySet = new Set(entityIds);
  return allDocuments.filter(
    (d) => !d.deleted_at && entitySet.has(d.parent_id)
  );
}

/**
 * Scan entity data blobs for file path references and return matching file records.
 * Also scans document sections for media file references.
 */
function collectFilesForEntities(entities, documents, allFiles) {
  const matchedPaths = new Set();

  // Build a lookup of known file paths — files use relFiles ("images/a.png")
  // and relProject ("files/images/a.png"). Entity data may reference either form.
  const knownPaths = new Set();
  for (const f of allFiles) {
    if (f.relFiles) knownPaths.add(f.relFiles);
    if (f.relProject) knownPaths.add(f.relProject);
    if (f.path) knownPaths.add(f.path);
  }

  function scanValue(val) {
    if (typeof val === "string" && knownPaths.has(val)) {
      matchedPaths.add(val);
    } else if (Array.isArray(val)) {
      val.forEach(scanValue);
    } else if (val && typeof val === "object") {
      Object.values(val).forEach(scanValue);
    }
  }

  for (const ent of entities) {
    if (ent.data) {
      try {
        const parsed = typeof ent.data === "string" ? JSON.parse(ent.data) : ent.data;
        scanValue(parsed);
      } catch {}
    }
  }

  // Also scan document sections for media references
  for (const doc of documents) {
    const sections = Array.isArray(doc.sections)
      ? doc.sections
      : typeof doc.sections === "string"
        ? (() => { try { return JSON.parse(doc.sections); } catch { return []; } })()
        : [];
    for (const sec of sections) {
      if (sec.srcPath && knownPaths.has(sec.srcPath)) {
        matchedPaths.add(sec.srcPath);
      }
      scanValue(sec);
    }
  }

  return allFiles.filter((f) =>
    matchedPaths.has(f.relFiles) || matchedPaths.has(f.relProject) || matchedPaths.has(f.path)
  );
}

/**
 * Collect the type definitions needed for the given entities and relations.
 */
function collectTypeDefs(entities, relations, allTypes) {
  const entityTypes = {};
  const relationTypes = {};

  const entTypeDefs = allTypes?.entity || {};
  const relTypeDefs = allTypes?.relation || {};

  for (const ent of entities) {
    if (ent.type && entTypeDefs[ent.type] && !entityTypes[ent.type]) {
      entityTypes[ent.type] = entTypeDefs[ent.type];
    }
  }

  for (const rel of relations) {
    if (rel.type && relTypeDefs[rel.type] && !relationTypes[rel.type]) {
      relationTypes[rel.type] = relTypeDefs[rel.type];
    }
  }

  return { entity: entityTypes, relation: relationTypes };
}


// ─── preview ───────────────────────────────────────────────────────────────

/**
 * Given user options, resolve what will be included in the module
 * and return a summary (no file written).
 *
 * @param {object} opts
 * @param {string[]} opts.entityIds         - root entity IDs selected by user
 * @param {boolean}  opts.includeNested     - include children via "contains" relations
 * @param {boolean}  opts.includeRelations  - include relations touching these entities
 * @param {boolean}  opts.includeRelated    - include entities on the other side of relations
 * @param {boolean}  opts.includeDocuments  - include documents for all resolved entities
 * @param {boolean}  opts.includeFiles      - include files referenced by resolved entities
 * @returns {{ entities, relations, documents, files, types }}
 */
function previewModule(opts = {}) {
  const {
    entityIds = [],
    includeNested = false,
    includeRelations = false,
    includeRelated = false,
    includeDocuments = false,
    includeFiles = false,
    themeIds = [],
    typeIds = null,
  } = opts;

  const cur = ProjectService.getCurrentProject();
  const projectPath = cur?.projectPath;
  if (!projectPath) throw new Error("No project is currently open");

  const allEntities = EntitiesService.getAllEntities(projectPath);
  const allRelations = RelationsService.getAllRelations(projectPath);
  const allDocuments = DocumentsService.getAllDocuments(projectPath);

  // 1. Start with selected entities
  const resolvedEntityIds = new Set(entityIds);

  // 2. Include nested children
  if (includeNested) {
    for (const id of entityIds) {
      const nested = collectNestedEntityIds(id, allRelations);
      nested.forEach((nid) => resolvedEntityIds.add(nid));
    }
  }

  // 3. Include relations
  let resolvedRelations = [];
  if (includeRelations) {
    resolvedRelations = collectRelationsForEntities(
      [...resolvedEntityIds],
      allRelations
    );

    // 4. Include entities on the other side of relations
    if (includeRelated) {
      const related = collectRelatedEntityIds(
        [...resolvedEntityIds],
        resolvedRelations
      );
      related.forEach((rid) => resolvedEntityIds.add(rid));

      // Re-collect relations to include ones touching newly added entities
      resolvedRelations = collectRelationsForEntities(
        [...resolvedEntityIds],
        allRelations
      );
    }
  }

  // Resolve entity objects
  const resolvedEntities = allEntities.filter(
    (e) => resolvedEntityIds.has(e.id) && !e.deleted_at
  );

  // 5. Include documents
  let resolvedDocs = [];
  if (includeDocuments) {
    resolvedDocs = collectDocumentsForEntities(
      [...resolvedEntityIds],
      allDocuments
    );
  }

  // 6. Include files
  let resolvedFiles = [];
  if (includeFiles) {
    const filesResult = FilesService.readFilesFlat(ProjectService);
    if (filesResult?.ok) {
      resolvedFiles = collectFilesForEntities(
        resolvedEntities,
        resolvedDocs,
        filesResult.items
      );
    }
  }

  // Collect type definitions
  const allTypes = projectPath ? TypesService.loadTypes(projectPath) : {};
  const types = collectTypeDefs(resolvedEntities, resolvedRelations, allTypes);

  // Merge user-selected additional types beyond those auto-collected from entities/relations
  const exportTypes = { entity: { ...types.entity }, relation: { ...types.relation } };
  if (typeIds) {
    for (const group of ["entity", "relation"]) {
      for (const tid of (typeIds[group] || [])) {
        if (allTypes?.[group]?.[tid] && !exportTypes[group][tid]) {
          exportTypes[group][tid] = allTypes[group][tid];
        }
      }
    }
  }

  // Collect selected custom themes (no built-ins)
  let themes = [];
  if (themeIds.length) {
    const themesState = ThemeService.loadThemes();
    themes = (themesState?.themes || []).filter(
      (t) => !t.buildIn && themeIds.includes(t.id)
    );
  }

  return {
    entities: resolvedEntities,
    relations: resolvedRelations,
    documents: resolvedDocs,
    files: resolvedFiles,
    types: exportTypes,
    themes,
  };
}


// ─── export ────────────────────────────────────────────────────────────────

/**
 * Export a module to a .gwfm file.
 *
 * @param {BrowserWindow} window
 * @param {string}        moduleName
 * @param {object}        opts        Same as previewModule opts
 * @returns {Promise<{ ok: boolean, filePath?: string, error?: string }>}
 */
async function exportModule(window, moduleName, opts = {}) {
  try {
    const preview = previewModule(opts);

    const cur = ProjectService.getCurrentProject();
    const filesRoot = cur?.projectPath
      ? path.join(cur.projectPath, "files")
      : null;

    // Embed file binary data as base64 if includeFiles
    const fileData = {};
    if (opts.includeFiles && filesRoot) {
      for (const file of preview.files) {
        const relPath = file.relFiles || file.path;
        const absPath = file.abs || path.join(filesRoot, relPath);
        if (fs.existsSync(absPath)) {
          const buf = fs.readFileSync(absPath);
          fileData[relPath] = buf.toString("base64");
        }
      }
    }

    const modulePayload = {
      version: GWFM_VERSION,
      name: moduleName || "Untitled Module",
      exportedAt: Date.now(),
      sourceProject: cur?.name || null,
      options: {
        includeNested: opts.includeNested || false,
        includeRelations: opts.includeRelations || false,
        includeRelated: opts.includeRelated || false,
        includeDocuments: opts.includeDocuments || false,
        includeFiles: opts.includeFiles || false,
      },
      types: preview.types,
      themes: preview.themes,
      entities: preview.entities,
      relations: preview.relations,
      documents: preview.documents,
      files: preview.files,
      fileData, // base64 encoded binary data keyed by relative path
    };

    // Show save dialog
    const safeName = (moduleName || "module").replace(/[^a-zA-Z0-9_\- ]/g, "_");
    const result = await dialog.showSaveDialog(window, {
      title: "Export Module",
      defaultPath: `${safeName}.gwfm`,
      filters: [{ name: "Gateway Forge Module", extensions: ["gwfm"] }],
    });

    if (result.canceled || !result.filePath) {
      return { ok: false, error: "canceled" };
    }

    fs.writeFileSync(result.filePath, JSON.stringify(modulePayload, null, 2), "utf-8");

    return { ok: true, filePath: result.filePath };
  } catch (err) {
    console.error("[ModuleService] exportModule error:", err);
    return { ok: false, error: err.message };
  }
}


// ─── import ────────────────────────────────────────────────────────────────

/**
 * Read a .gwfm file and return its parsed contents for preview.
 *
 * @param {BrowserWindow} window
 * @returns {Promise<{ ok: boolean, module?: object, error?: string }>}
 */
async function readModuleFile(window) {
  try {
    const result = await dialog.showOpenDialog(window, {
      title: "Import Module",
      filters: [{ name: "Gateway Forge Module", extensions: ["gwfm"] }],
      properties: ["openFile"],
    });

    if (result.canceled || !result.filePaths?.length) {
      return { ok: false, error: "canceled" };
    }

    const filePath = result.filePaths[0];
    const raw = fs.readFileSync(filePath, "utf-8");
    const modulePayload = JSON.parse(raw);

    return { ok: true, module: modulePayload };
  } catch (err) {
    console.error("[ModuleService] readModuleFile error:", err);
    return { ok: false, error: err.message };
  }
}

/**
 * Import a module into the current project.
 *
 * @param {object} modulePayload   - the parsed .gwfm content
 * @param {object} importOpts
 * @param {string} importOpts.conflictStrategy - "skip" | "overwrite" | "duplicate"
 * @param {boolean} importOpts.importEntities
 * @param {boolean} importOpts.importRelations
 * @param {boolean} importOpts.importDocuments
 * @param {boolean} importOpts.importFiles
 * @returns {{ ok: boolean, summary?: object, error?: string }}
 */
async function importModule(modulePayload, importOpts = {}) {
  try {
    const {
      conflictStrategy = "skip",
      importEntities = true,
      importRelations = true,
      importDocuments = true,
      importFiles = true,
    } = importOpts;

    const cur = ProjectService.getCurrentProject();
    const filesRoot = cur?.projectPath
      ? path.join(cur.projectPath, "files")
      : null;

    const summary = {
      entitiesImported: 0,
      entitiesSkipped: 0,
      relationsImported: 0,
      relationsSkipped: 0,
      documentsImported: 0,
      documentsSkipped: 0,
      filesImported: 0,
      filesSkipped: 0,
      themesAdded: 0,
      themesSkipped: 0,
      typesAdded: 0,
      typesMerged: 0,
    };

    // When duplicating, we remap old entity IDs → new IDs so that relations
    // and documents can reference the correct targets.
    const idRemap = new Map();

    // ── Import entities ──
    if (importEntities && modulePayload.entities?.length) {
      for (const entity of modulePayload.entities) {
        const existing = EntitiesService.getEntity(entity.id);

        if (existing) {
          if (conflictStrategy === "skip") {
            summary.entitiesSkipped++;
            continue;
          } else if (conflictStrategy === "overwrite") {
            EntitiesService.updateEntity(ProjectService, entity.id, {
              name: entity.name,
              type: entity.type,
              subtype: entity.subtype,
              data: entity.data,
            });
            summary.entitiesImported++;
          } else if (conflictStrategy === "duplicate") {
            // Create with a new ID and record the mapping
            const newId = require("crypto").randomUUID();
            idRemap.set(entity.id, newId);
            EntitiesService.createEntity(ProjectService, {
              ...entity,
              id: newId,
              name: `${entity.name} (imported)`,
            });
            summary.entitiesImported++;
          }
        } else {
          EntitiesService.createEntity(ProjectService, entity);
          summary.entitiesImported++;
        }
      }
    }

    // ── Import relations ──
    if (importRelations && modulePayload.relations?.length) {
      for (const relation of modulePayload.relations) {
        // Remap source/target if the referenced entities were duplicated
        const source = idRemap.get(relation.source) || relation.source;
        const target = idRemap.get(relation.target) || relation.target;
        const existing = RelationsService.getRelation(relation.id);

        if (existing) {
          if (conflictStrategy === "skip") {
            summary.relationsSkipped++;
            continue;
          } else if (conflictStrategy === "overwrite") {
            RelationsService.updateRelation(ProjectService, relation.id, {
              source,
              target,
              type: relation.type,
              subtype: relation.subtype,
              bidirectional: relation.bidirectional,
              data: relation.data,
            });
            summary.relationsImported++;
          } else {
            const newId = require("crypto").randomUUID();
            RelationsService.createRelation(ProjectService, {
              ...relation,
              id: newId,
              source,
              target,
            });
            summary.relationsImported++;
          }
        } else {
          RelationsService.createRelation(ProjectService, { ...relation, source, target });
          summary.relationsImported++;
        }
      }
    }

    // ── Import documents ──
    if (importDocuments && modulePayload.documents?.length) {
      for (const doc of modulePayload.documents) {
        // Remap parent_id if the parent entity was duplicated
        const parent_id = idRemap.get(doc.parent_id) || doc.parent_id;
        const existing = DocumentsService.getDocument(doc.id);

        if (existing) {
          if (conflictStrategy === "skip") {
            summary.documentsSkipped++;
            continue;
          } else if (conflictStrategy === "overwrite") {
            DocumentsService.updateDocument(ProjectService, doc.id, {
              title: doc.title,
              parent_id,
              parent_type: doc.parent_type,
              sections: doc.sections,
              format: doc.format,
              data: doc.data,
            });
            summary.documentsImported++;
          } else {
            const newId = require("crypto").randomUUID();
            DocumentsService.createDocument(ProjectService, {
              ...doc,
              id: newId,
              parent_id,
              title: `${doc.title} (imported)`,
            });
            summary.documentsImported++;
          }
        } else {
          DocumentsService.createDocument(ProjectService, { ...doc, parent_id });
          summary.documentsImported++;
        }
      }
    }

    // ── Import files ──
    if (importFiles && filesRoot && modulePayload.fileData) {
      for (const [relPath, base64Data] of Object.entries(modulePayload.fileData)) {
        const destPath = path.join(filesRoot, relPath);
        const destDir = path.dirname(destPath);

        if (fs.existsSync(destPath)) {
          if (conflictStrategy === "skip") {
            summary.filesSkipped++;
            continue;
          }
          // overwrite and duplicate both write the file
        }

        fs.mkdirSync(destDir, { recursive: true });
        const buffer = Buffer.from(base64Data, "base64");
        fs.writeFileSync(destPath, buffer);
        summary.filesImported++;
      }
    }

    // ── Merge themes into app-level themes ──
    if (modulePayload.themes?.length) {
      const current = ThemeService.loadThemes();
      const existingIds = new Set((current?.themes || []).map((t) => t.id));
      const toAdd = modulePayload.themes.filter((t) => !existingIds.has(t.id));
      summary.themesAdded = toAdd.length;
      summary.themesSkipped = modulePayload.themes.length - toAdd.length;
      if (toAdd.length) {
        ThemeService.updateThemes({ themes: [...(current?.themes || []), ...toAdd] });
      }
    }

    // ── Deep-merge types into project types ──
    if (modulePayload.types && cur?.projectPath) {
      const currentTypes = TypesService.loadTypes(cur.projectPath);
      const patch = { entity: {}, relation: {} };
      for (const group of ["entity", "relation"]) {
        const incoming = modulePayload.types[group] || {};
        const existing = currentTypes[group] || {};
        for (const [typeId, typeDef] of Object.entries(incoming)) {
          if (!existing[typeId]) {
            // New type — add wholesale
            patch[group][typeId] = typeDef;
            summary.typesAdded++;
          } else {
            // Existing type — add only missing subtypes
            const newSubtypes = {};
            for (const [subId, subDef] of Object.entries(typeDef.subtypes || {})) {
              if (!existing[typeId].subtypes?.[subId]) {
                newSubtypes[subId] = subDef;
              }
            }
            if (Object.keys(newSubtypes).length) {
              patch[group][typeId] = { subtypes: newSubtypes };
              summary.typesMerged++;
            }
          }
        }
      }
      if (summary.typesAdded || summary.typesMerged) {
        TypesService.updateTypes(cur.projectPath, patch);
      }
    }

    return { ok: true, summary };
  } catch (err) {
    console.error("[ModuleService] importModule error:", err);
    return { ok: false, error: err.message };
  }
}


module.exports = {
  previewModule,
  exportModule,
  readModuleFile,
  importModule,
};
