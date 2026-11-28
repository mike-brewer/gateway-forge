import { useCallback, useEffect } from "react";
import * as PIXI from "pixi.js";

const api = window.api;

export const TILE_SIZE = 256;


export function tileKey(relFiles, z, x, y) {
  return `${relFiles}::${z}::${x}::${y}`;
};



export async function bufferToTexture(bytes, mime, padLeft = 0, padTop = 0, innerW, innerH) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const blob = new Blob([u8], { type: mime || "image/webp" });
  const bitmap = await createImageBitmap(blob);
  const source = new PIXI.ImageSource({
    resource: bitmap,
    scaleMode: 'linear',
    autoGenerateMipmaps: true,
  });

  // If padding was provided, use a frame to clip to the inner (non-bleed) area.
  if (padLeft || padTop || (innerW && innerW < bitmap.width) || (innerH && innerH < bitmap.height)) {
    const frame = new PIXI.Rectangle(padLeft, padTop, innerW ?? bitmap.width, innerH ?? bitmap.height);
    return new PIXI.Texture({ source, frame });
  }

  return new PIXI.Texture({ source });
};



export const useCacheInvalidator = (spriteCacheRef, textureCacheRef, inflightRef, metaCacheRef, dirtyRef) => useEffect(() => {
    const onInvalidate = (e) => {
        const relFiles = e.detail?.relFiles;

        // Remove matching sprites
        for (const [key, sprite] of spriteCacheRef.current) {
            if (!relFiles || key.startsWith(relFiles + "::")) {
                sprite?.destroy({ children: true });
                spriteCacheRef.current.delete(key);
            }
        }

        // Remove matching textures
        for (const [key, tex] of textureCacheRef.current) {
            if (!relFiles || key.startsWith(relFiles + "::")) {
                tex?.destroy(true);
                textureCacheRef.current.delete(key);
            }
        }

        // Clear inflight so they can be re-requested
        for (const key of inflightRef.current) {
            if (!relFiles || key.startsWith(relFiles + "::")) {
                inflightRef.current.delete(key);
            }
        }

        // Clear metadata so it's re-fetched
        if (relFiles) {
            metaCacheRef.current.delete(relFiles);
        } else {
            metaCacheRef.current.clear();
        }
        dirtyRef.current = true;
    };

    window.addEventListener("tiles:invalidate", onInvalidate);
    return () => window.removeEventListener("tiles:invalidate", onInvalidate);
}, [spriteCacheRef, textureCacheRef, inflightRef, metaCacheRef]);




export const useFetchTile = (textureCacheRef, inflightRef, destroyedRef, dirtyRef, textureManagerRef) => useCallback(async (relFiles, z, x, y) => {
    const key = tileKey(relFiles, z, x, y);
    if (textureCacheRef.current.has(key)) return;
    if (inflightRef.current.has(key)) return;

    inflightRef.current.add(key);

    try {
      const res = await api.tiles.get(relFiles, z, x, y);
      if (destroyedRef.current) return;
      if (!res?.ok) return;

      const texture = await bufferToTexture(res.bytes, res.mime, res.padLeft ?? 0, res.padTop ?? 0, res.innerW, res.innerH);
      if (destroyedRef.current) { texture.destroy(true); return; }

      textureCacheRef.current.set(key, texture);
      // Track in memory manager for LRU eviction
      textureManagerRef?.current?.track(key, texture);
      dirtyRef.current = true;  // new tile arrived, need to place sprite
    } catch (err) {
      console.warn("[CartographySurface] tile fetch error", key, err);
    } finally {
      inflightRef.current.delete(key);
    }
}, [textureCacheRef, inflightRef, destroyedRef, dirtyRef, textureManagerRef]);



export const useFetchMeta = (metaCacheRef, dirtyRef) => useCallback(async (relFiles) => {
    if (metaCacheRef.current.has(relFiles)) return metaCacheRef.current.get(relFiles);
    const res = await api.tiles.meta(relFiles);
    if (res?.ok) {
      const m = { width: res.width, height: res.height, maxZoom: res.maxZoom, tileSize: res.tileSize };
      metaCacheRef.current.set(relFiles, m);
      dirtyRef.current = true;  // metadata arrived, trigger tile placement
      return m;
    }
    return null;
}, [metaCacheRef, dirtyRef]);





export const useGetVisibleTiles = () => useCallback((meta, zoom, panX, panY, screenW, screenH) => {
    const { width: imgW, height: imgH, maxZoom } = meta;

    // Choose the best discrete zoom level for the current continuous zoom
    // z=0 means the entire image fits in one tile, z=max means ~1:1 pixels
    const z = Math.max(0, Math.min(maxZoom, Math.round(Math.log2(zoom * Math.max(imgW, imgH) / TILE_SIZE))));
    const tilesPerSide = Math.pow(2, z);

    // At this zoom, each tile covers this many source pixels:
    const srcPerTileX = imgW / tilesPerSide;
    const srcPerTileY = imgH / tilesPerSide;

    // Pixel size of one tile on screen
    const tileScreenW = srcPerTileX * zoom;
    const tileScreenH = srcPerTileY * zoom;

    // Visible bounds in source coordinates
    const srcLeft = -panX / zoom;
    const srcTop = -panY / zoom;
    const srcRight = srcLeft + screenW / zoom;
    const srcBottom = srcTop + screenH / zoom;

    // Tile index range
    const txMin = Math.max(0, Math.floor(srcLeft / srcPerTileX));
    const tyMin = Math.max(0, Math.floor(srcTop / srcPerTileY));
    const txMax = Math.min(tilesPerSide - 1, Math.floor(srcRight / srcPerTileX));
    const tyMax = Math.min(tilesPerSide - 1, Math.floor(srcBottom / srcPerTileY));

    const tiles = [];
    for (let ty = tyMin; ty <= tyMax; ty++) {
      for (let tx = txMin; tx <= txMax; tx++) {
        // Compute exact integer pixel boundaries in source image space
        // so adjacent tiles share the same edge with zero gap.
        const x0 = Math.round(tx * imgW / tilesPerSide);
        const y0 = Math.round(ty * imgH / tilesPerSide);
        const x1 = Math.round((tx + 1) * imgW / tilesPerSide);
        const y1 = Math.round((ty + 1) * imgH / tilesPerSide);
        tiles.push({
          z, x: tx, y: ty,
          screenX: x0,
          screenY: y0,
          screenW: x1 - x0,
          screenH: y1 - y0,
        });
      }
    }
    return { z, tiles, tileScreenW, tileScreenH };
}, []);
