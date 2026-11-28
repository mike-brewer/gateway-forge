import { computePlanarWorldHeightmapPixels, computeWorldHeightmapPixels } from "./terrainComputeShared";

self.onmessage = (event) => {
  const { jobId, layerId, hmCk, mode, layer } = event.data ?? {};

  try {
    const result = mode === 'noise'
      ? computePlanarWorldHeightmapPixels(layer)
      : computeWorldHeightmapPixels(layer);

    self.postMessage({
      jobId,
      layerId,
      hmCk,
      mode,
      rw: result.rw,
      rh: result.rh,
      pixels: result.pixels.buffer,
    }, [result.pixels.buffer]);
  } catch (error) {
    self.postMessage({
      jobId,
      layerId,
      hmCk,
      mode,
      error: error?.message || String(error),
    });
  }
};
