// src/main/utils/shutdown.js
const EntitiesService = require("../services/entitiesService");
const RelationsService = require("../services/relationsService");
const DocumentService = require("../services/documentService");
const ProjectService = require("../services/projectService");

function flushAndCloseProject() {
  try {
    const cur = ProjectService.getCurrentProject();
    if (cur?.projectPath) {
      try { EntitiesService.flushNow(ProjectService); } catch (e) {
        console.warn("[Shutdown] entities flush skipped:", e?.message || e);
      }
      try { RelationsService.flushNow(ProjectService); } catch (e) {
        console.warn("[Shutdown] relations flush skipped:", e?.message || e);
      }
      try { DocumentService?.flushNow(ProjectService); } catch (e) {
        console.warn("[Shutdown] documents flush skipped:", e?.message || e);
      }
    }
  } catch (e) {
    console.warn("[Shutdown] pre-flush check failed:", e?.message || e);
  }

  try {
    ProjectService.closeCurrent();
  } catch (e) {
    console.warn("[Shutdown] closeCurrent failed:", e?.message || e);
  }
}

module.exports = { flushAndCloseProject };
