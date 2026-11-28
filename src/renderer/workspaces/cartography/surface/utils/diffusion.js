import * as PIXI from "pixi.js";
import {
  PROC_FILTER_VERT,
  DIFFUSION_THERMAL_FRAG,
  DIFFUSION_SMOOTH_FRAG,
} from "./shaders";

export const DEFAULT_DIFFUSION_SETTINGS = Object.freeze({
  enabled: false,
  thermalIterations: 48,
  talus: 0.003,
  erosionRate: 0.38,
  smoothIterations: 4,
  smoothStrength: 0.28,
  preserveDetails: 0.008,
});

export function getDiffusionSettings(layer) {
  const raw = layer?.diffusion || {};
  const isLegacyDefault =
    raw
    && raw.thermalIterations === 24
    && raw.talus === 0.018
    && raw.erosionRate === 0.22
    && raw.smoothIterations === 2
    && raw.smoothStrength === 0.18
    && raw.preserveDetails === 0.02;

  const normalized = isLegacyDefault
    ? { ...raw, ...DEFAULT_DIFFUSION_SETTINGS }
    : raw;

  return {
    enabled: normalized.enabled ?? DEFAULT_DIFFUSION_SETTINGS.enabled,
    thermalIterations: Math.max(0, Math.round(normalized.thermalIterations ?? DEFAULT_DIFFUSION_SETTINGS.thermalIterations)),
    talus: Math.max(0, normalized.talus ?? DEFAULT_DIFFUSION_SETTINGS.talus),
    erosionRate: Math.min(1, Math.max(0, normalized.erosionRate ?? DEFAULT_DIFFUSION_SETTINGS.erosionRate)),
    smoothIterations: Math.max(0, Math.round(normalized.smoothIterations ?? DEFAULT_DIFFUSION_SETTINGS.smoothIterations)),
    smoothStrength: Math.min(1, Math.max(0, normalized.smoothStrength ?? DEFAULT_DIFFUSION_SETTINGS.smoothStrength)),
    preserveDetails: Math.max(0.0001, normalized.preserveDetails ?? DEFAULT_DIFFUSION_SETTINGS.preserveDetails),
  };
}

function createDiffusionFilter(fragment, uniforms) {
  return new PIXI.Filter({
    glProgram: new PIXI.GlProgram({
      vertex: PROC_FILTER_VERT,
      fragment,
    }),
    resources: {
      diffusionUniforms: new PIXI.UniformGroup(uniforms),
    },
    padding: 0,
  });
}

function renderTextureToTarget(renderer, texture, width, height, target, filter = null) {
  const container = new PIXI.Container();
  const sprite = new PIXI.Sprite(texture);
  sprite.width = width;
  sprite.height = height;
  if (filter) sprite.filters = [filter];
  container.addChild(sprite);
  renderer.render({ container, target, clear: true });
  sprite.filters = null;
  container.destroy({ children: true });
}

export function applyTerrainDiffusion(app, texture, width, height, layer) {
  const settings = getDiffusionSettings(layer);
  const totalIterations = settings.thermalIterations + settings.smoothIterations;
  if (!settings.enabled || totalIterations <= 0 || !app?.renderer || !texture) {
    return texture;
  }

  let rtA = null;
  let rtB = null;
  let thermalFilter = null;
  let smoothFilter = null;

  try {
    rtA = PIXI.RenderTexture.create({ width, height, resolution: 1 });
    rtB = PIXI.RenderTexture.create({ width, height, resolution: 1 });

    renderTextureToTarget(app.renderer, texture, width, height, rtA);

    thermalFilter = settings.thermalIterations > 0
      ? createDiffusionFilter(DIFFUSION_THERMAL_FRAG, {
          uTexelSize: { value: new Float32Array([1 / width, 1 / height]), type: 'vec2<f32>' },
          uTalus: { value: settings.talus, type: 'f32' },
          uErosionRate: { value: settings.erosionRate, type: 'f32' },
        })
      : null;

    smoothFilter = settings.smoothIterations > 0
      ? createDiffusionFilter(DIFFUSION_SMOOTH_FRAG, {
          uTexelSize: { value: new Float32Array([1 / width, 1 / height]), type: 'vec2<f32>' },
          uSmoothStrength: { value: settings.smoothStrength, type: 'f32' },
          uPreserveDetails: { value: settings.preserveDetails, type: 'f32' },
        })
      : null;

    let read = rtA;
    let write = rtB;

    for (let i = 0; i < settings.thermalIterations; i++) {
      renderTextureToTarget(app.renderer, read, width, height, write, thermalFilter);
      [read, write] = [write, read];
    }

    for (let i = 0; i < settings.smoothIterations; i++) {
      renderTextureToTarget(app.renderer, read, width, height, write, smoothFilter);
      [read, write] = [write, read];
    }

    const finalTexture = read;
    const spareTexture = write;
    if (spareTexture && spareTexture !== finalTexture) {
      spareTexture.destroy(true);
    }

    thermalFilter?.destroy();
    smoothFilter?.destroy();
    return finalTexture;
  } catch (error) {
    console.warn('Terrain diffusion pass failed, using base heightmap texture.', error);
    try { rtA?.destroy(true); } catch {}
    try { rtB?.destroy(true); } catch {}
    try { thermalFilter?.destroy(); } catch {}
    try { smoothFilter?.destroy(); } catch {}
    return texture;
  }
}
