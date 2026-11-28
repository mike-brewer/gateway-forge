const ProjectService = require("../services/projectService");
const TileService = require("../services/tileService");

const TILE_PROTOCOL_SCHEME = "gwf-tiles";
const TILE_PATH_RE = /^\/(\d+)\/(\d+)\/(\d+)(?:\.[A-Za-z0-9_-]+)?$/;

function parseTileRequest(urlString) {
  const url = new URL(urlString);
  const match = url.pathname.match(TILE_PATH_RE);
  if (!match) throw new Error("Invalid tile request path");

  const source = url.searchParams.get("source");
  if (!source) throw new Error("Missing tile source");

  return {
    z: Number(match[1]),
    x: Number(match[2]),
    y: Number(match[3]),
    source,
  };
}

function getCurrentProjectPath() {
  const project = ProjectService.getCurrentProject?.();
  return project?.projectPath || project?.path || null;
}

function createTileProtocolHandler() {
  return async (request) => {
    try {
      const projectPath = getCurrentProjectPath();
      if (!projectPath) {
        return new Response("No project is currently open.", { status: 404 });
      }

      const { source, x, y, z } = parseTileRequest(request.url);
      const result = await TileService.getTile(projectPath, source, z, x, y);
      if (!result?.ok || !result?.bytes) {
        return new Response(result?.error || "Tile unavailable", { status: 404 });
      }

      return new Response(result.bytes, {
        status: 200,
        headers: {
          "content-type": result.mime || "image/webp",
          "cache-control": "public, max-age=31536000, immutable",
        },
      });
    } catch (error) {
      return new Response(error?.message || "Invalid tile request", { status: 400 });
    }
  };
}

module.exports = {
  TILE_PROTOCOL_SCHEME,
  createTileProtocolHandler,
};