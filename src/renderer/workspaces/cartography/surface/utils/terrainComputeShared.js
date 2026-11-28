import { buildPerm, fbm3 } from "./noise";

const DEFAULT_ENVIRONMENT_CONFIG = {
  overlayMode: 'none',
  overlayOpacity: 0.45,
  overlayLandOnly: false,
  moistureBias: 0.0,
  temperatureBias: 0.0,
  runoffGain: 1.0,
  erosionCoupling: 0.12,
  biomeBlend: 0.0,
  biomeColors: {
    tundra: '#b8c4c2',
    boreal: '#6e8c6e',
    temperate: '#529158',
    grassland: '#adb261',
    desert: '#d4bd7d',
    tropical: '#428f4d',
  },
};

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function resolveEnvironmentConfigForCompute(wc) {
  const env = wc?.environment ?? {};
  return {
    overlayMode: (typeof env.overlayMode === 'string' ? env.overlayMode : DEFAULT_ENVIRONMENT_CONFIG.overlayMode),
    overlayOpacity: Number.isFinite(env.overlayOpacity) ? env.overlayOpacity : DEFAULT_ENVIRONMENT_CONFIG.overlayOpacity,
    overlayLandOnly: typeof env.overlayLandOnly === 'boolean' ? env.overlayLandOnly : DEFAULT_ENVIRONMENT_CONFIG.overlayLandOnly,
    moistureBias: Number.isFinite(env.moistureBias) ? env.moistureBias : DEFAULT_ENVIRONMENT_CONFIG.moistureBias,
    temperatureBias: Number.isFinite(env.temperatureBias) ? env.temperatureBias : DEFAULT_ENVIRONMENT_CONFIG.temperatureBias,
    runoffGain: Number.isFinite(env.runoffGain) ? env.runoffGain : DEFAULT_ENVIRONMENT_CONFIG.runoffGain,
    erosionCoupling: Number.isFinite(env.erosionCoupling) ? env.erosionCoupling : DEFAULT_ENVIRONMENT_CONFIG.erosionCoupling,
    biomeBlend: Number.isFinite(env.biomeBlend) ? env.biomeBlend : DEFAULT_ENVIRONMENT_CONFIG.biomeBlend,
    biomeColors: {
      tundra: typeof env.biomeColors?.tundra === 'string' ? env.biomeColors.tundra : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.tundra,
      boreal: typeof env.biomeColors?.boreal === 'string' ? env.biomeColors.boreal : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.boreal,
      temperate: typeof env.biomeColors?.temperate === 'string' ? env.biomeColors.temperate : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.temperate,
      grassland: typeof env.biomeColors?.grassland === 'string' ? env.biomeColors.grassland : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.grassland,
      desert: typeof env.biomeColors?.desert === 'string' ? env.biomeColors.desert : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.desert,
      tropical: typeof env.biomeColors?.tropical === 'string' ? env.biomeColors.tropical : DEFAULT_ENVIRONMENT_CONFIG.biomeColors.tropical,
    },
  };
}

export function applyEnvironmentCouplingForCompute(heightField, rw, rh, waterLevel, envConfig) {
  const coupling = clamp01(envConfig.erosionCoupling ?? DEFAULT_ENVIRONMENT_CONFIG.erosionCoupling);
  if (coupling <= 0) return;

  const runoffGain = Math.max(0, envConfig.runoffGain ?? DEFAULT_ENVIRONMENT_CONFIG.runoffGain);
  const moistureBias = envConfig.moistureBias ?? DEFAULT_ENVIRONMENT_CONFIG.moistureBias;
  const temperatureBias = envConfig.temperatureBias ?? DEFAULT_ENVIRONMENT_CONFIG.temperatureBias;
  const out = new Float32Array(heightField.length);

  for (let y = 0; y < rh; y++) {
    const lat = Math.abs((y / Math.max(1, rh - 1)) * 2 - 1);
    for (let x = 0; x < rw; x++) {
      const idx = y * rw + x;
      const h = clamp01(heightField[idx]);
      const elevNorm = clamp01((h - waterLevel) / Math.max(1e-4, (1 - waterLevel)));

      const lx = Math.max(0, x - 1);
      const rx = Math.min(rw - 1, x + 1);
      const uy = Math.max(0, y - 1);
      const dy = Math.min(rh - 1, y + 1);
      const slopeX = Math.abs(heightField[y * rw + rx] - heightField[y * rw + lx]);
      const slopeY = Math.abs(heightField[dy * rw + x] - heightField[uy * rw + x]);
      const slope = Math.sqrt(slopeX * slopeX + slopeY * slopeY);

      const moisture = clamp01(0.56 + moistureBias + (1.0 - lat) * 0.18 - elevNorm * 0.34);
      const temperature = clamp01(0.9 + temperatureBias - lat * 0.75 - elevNorm * 0.35);
      const runoff = clamp01((Math.max(0, moisture - 0.22) * (0.4 + slope * 7.5) * runoffGain) * (0.85 + (1.0 - temperature) * 0.15));

      const erosion = runoff * slope * coupling * 0.08;
      out[idx] = clamp01(h - erosion);
    }
  }

  heightField.set(out);
}

export function encodeHeightFieldToPixels(heightField) {
  const pixels = new Uint8ClampedArray(heightField.length * 4);
  for (let i = 0; i < heightField.length; i++) {
    const h = clamp01(heightField[i]);
    const sc = h * 255.0;
    const hi = Math.floor(sc);
    const lo = Math.min(255, Math.round((sc - hi) * 255));
    const base = i * 4;
    pixels[base] = hi;
    pixels[base + 1] = lo;
    pixels[base + 2] = 0;
    pixels[base + 3] = 255;
  }
  return pixels;
}

export function computeWorldHeightmapPixels(layer) {
  const size = layer.size ?? { w: 2048, h: 2048 };
  const wc = layer.worldConfig ?? {};

  const seed = wc.seed ?? 42;
  const noiseScale = wc.noiseScale ?? 1.8;
  const octaves = wc.octaves ?? 6;
  const persistence = wc.persistence ?? 0.5;
  const lacunarity = wc.lacunarity ?? 2.0;
  const envConfig = resolveEnvironmentConfigForCompute(wc);
  const waterLevel = wc.waterLevel ?? 0.5;

  const rw = Math.min(4096, Math.max(256, size.w));
  const rh = Math.min(2048, Math.max(128, Math.round(rw / 2)));
  const perm = buildPerm(seed);
  const output = new Float32Array(rw * rh);
  const TWO_PI = Math.PI * 2;

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      const u = (px + 0.5) / rw;
      const v = (py + 0.5) / rh;
      const lon = u * TWO_PI;
      const lat = (v - 0.5) * Math.PI;
      const cosLat = Math.cos(lat);
      const sx = cosLat * Math.cos(lon);
      const sy = cosLat * Math.sin(lon);
      const sz = Math.sin(lat);
      output[py * rw + px] = fbm3(perm, sx * noiseScale, sy * noiseScale, sz * noiseScale, octaves, persistence, lacunarity);
    }
  }

  applyEnvironmentCouplingForCompute(output, rw, rh, waterLevel, envConfig);
  return { rw, rh, pixels: encodeHeightFieldToPixels(output) };
}

export function computePlanarWorldHeightmapPixels(layer) {
  const size = layer.size ?? { w: 2048, h: 2048 };
  const wc = layer.worldConfig ?? {};
  const seed = wc.seed ?? 42;
  const noiseScale = wc.noiseScale ?? 1.8;
  const octaves = wc.octaves ?? 6;
  const persistence = wc.persistence ?? 0.5;
  const lacunarity = wc.lacunarity ?? 2.0;
  const envConfig = resolveEnvironmentConfigForCompute(wc);
  const waterLevel = wc.waterLevel ?? 0.5;

  const rw = Math.min(4096, Math.max(256, size.w));
  const rh = Math.min(4096, Math.max(256, size.h));
  const perm = buildPerm(seed);
  const output = new Float32Array(rw * rh);
  const scaleX = noiseScale / rw;
  const scaleY = noiseScale / rh;

  for (let py = 0; py < rh; py++) {
    for (let px = 0; px < rw; px++) {
      output[py * rw + px] = fbm3(perm, (px + 0.5) * scaleX, (py + 0.5) * scaleY, 0, octaves, persistence, lacunarity);
    }
  }

  applyEnvironmentCouplingForCompute(output, rw, rh, waterLevel, envConfig);
  return { rw, rh, pixels: encodeHeightFieldToPixels(output) };
}
