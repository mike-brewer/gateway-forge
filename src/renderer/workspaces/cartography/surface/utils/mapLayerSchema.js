/**
 * mapLayerSchema.js
 *
 * Schema versioning and migration helpers for entity.data cartography fields.
 *
 * CURRENT_SCHEMA_VERSION is bumped whenever the on-disk shape of
 * `entity.data.mapLayers` (or anything under `entity.data` that the
 * cartography workspace owns) changes in a way that requires migration.
 *
 * Migrations are registered as plain functions keyed by target version.
 * `migrateEntityData(data)` should be called once when the entity is first
 * loaded into a workspace --- it returns a new `data` object (or the same
 * reference if no migration was needed) and sets
 * `data._cartographySchemaVersion` to `CURRENT_SCHEMA_VERSION`.
 */

const TERRAIN_MODEL_VERSION = 2;

const PHASE1_PRESET_DEFAULTS = {
  world: {
    shape: { macroScale: 0.12, macroWarp: 0.035, macroStrength: 0.48, continentCurve: 1.26, shelf: 0.34, ridgeScale: 0.95, ridgeStrength: 0.24, ridgeMask: 1.8, valleyStrength: 0.11, baseStrength: 0.72, normalize: 0.62, hypsometric: 1.08 },
    climate: { moistureSeed: 173, temperatureSeed: 541, drainageSeed: 911 },
    erosion: { thermalIterations: 2, talus: 0.014, erosionRate: 0.28, smoothIterations: 1, smoothStrength: 0.2, preserveDetails: 0.015 },
    render: { waterLevel: 0.48, reliefStrength: 0.34, reliefAmbient: 0.76 },
    noise: { scale: 0.0016, octaves: 7, persistence: 0.52, lacunarity: 2.0, peakBoost: 0.2 },
  },
  continent: {
    shape: { macroScale: 0.22, macroWarp: 0.055, macroStrength: 0.44, continentCurve: 1.14, shelf: 0.28, ridgeScale: 1.55, ridgeStrength: 0.3, ridgeMask: 1.45, valleyStrength: 0.14, baseStrength: 0.7, normalize: 0.56, hypsometric: 1.05 },
    climate: { moistureSeed: 223, temperatureSeed: 601, drainageSeed: 977 },
    erosion: { thermalIterations: 2, talus: 0.016, erosionRate: 0.33, smoothIterations: 1, smoothStrength: 0.18, preserveDetails: 0.012 },
    render: { waterLevel: 0.5, reliefStrength: 0.4, reliefAmbient: 0.73 },
    noise: { scale: 0.003, octaves: 8, persistence: 0.52, lacunarity: 2.1, peakBoost: 0.35 },
  },
  lake_land: {
    shape: { macroScale: 0.36, macroWarp: 0.085, macroStrength: 0.35, continentCurve: 0.94, shelf: 0.18, ridgeScale: 2.25, ridgeStrength: 0.38, ridgeMask: 1.2, valleyStrength: 0.2, baseStrength: 0.66, normalize: 0.48, hypsometric: 1.0 },
    climate: { moistureSeed: 317, temperatureSeed: 733, drainageSeed: 1201 },
    erosion: { thermalIterations: 3, talus: 0.02, erosionRate: 0.42, smoothIterations: 2, smoothStrength: 0.24, preserveDetails: 0.01 },
    render: { waterLevel: 0.43, reliefStrength: 0.46, reliefAmbient: 0.7 },
    noise: { scale: 0.0052, octaves: 8, persistence: 0.56, lacunarity: 2.18, peakBoost: 0.5 },
  },
};

function buildPhase1TerrainPatch(scalePreset = 'continent') {
  const key = PHASE1_PRESET_DEFAULTS[scalePreset] ? scalePreset : 'continent';
  const defaults = PHASE1_PRESET_DEFAULTS[key];
  return {
    terrainModelVersion: TERRAIN_MODEL_VERSION,
    terrainScalePreset: key,
    terrainPreset: key,
    terrainConfig: {
      shape: { ...defaults.shape },
      climate: { ...defaults.climate },
      erosion: { ...defaults.erosion },
      render: { ...defaults.render },
      noise: { ...defaults.noise },
    },
    terrainMacroScale: defaults.shape.macroScale,
    terrainMacroWarp: defaults.shape.macroWarp,
    terrainMacroStrength: defaults.shape.macroStrength,
    terrainContinentCurve: defaults.shape.continentCurve,
    terrainShelf: defaults.shape.shelf,
    terrainRidgeScale: defaults.shape.ridgeScale,
    terrainRidgeStrength: defaults.shape.ridgeStrength,
    terrainRidgeMask: defaults.shape.ridgeMask,
    terrainValleyStrength: defaults.shape.valleyStrength,
    terrainBaseStrength: defaults.shape.baseStrength,
    terrainNormalize: defaults.shape.normalize,
    terrainHypsometric: defaults.shape.hypsometric,
    terrainReliefStrength: defaults.render.reliefStrength,
    terrainReliefAmbient: defaults.render.reliefAmbient,
    noiseScale: defaults.noise.scale,
    noiseOctaves: defaults.noise.octaves,
    noisePersistence: defaults.noise.persistence,
    noiseLacunarity: defaults.noise.lacunarity,
    peakBoost: defaults.noise.peakBoost,
    waterLevel: defaults.render.waterLevel,
  };
}

export const CURRENT_SCHEMA_VERSION = 5;

// -- Migration registry -------------------------------------------------------
// Each key is the schema version that the migration *brings the data TO*.
// The migration receives the full `entity.data` object and must return
// a (possibly new) data object.

const migrations = {
  /**
   * v0 → v1 (initial)
   * - Ensure every layer has a deterministic `id` (defensive).
   * - Normalise landmass items: ensure `.itemId` is always present
   *   (older data may only have `.id`).
   * - Convert legacy `paintStrokes` color strings from bare hex to '#'-prefixed.
   * - Ensure `collection` arrays are never undefined (default to []).
   */
  1: (data) => {
    const layers = data.mapLayers;
    if (!Array.isArray(layers)) return data;

    let changed = false;
    const newLayers = layers.map((layer) => {
      let l = layer;
      let layerChanged = false;

      // -- Ensure layer has an id (very old data) --
      if (!l.id) {
        l = { ...l, id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` };
        layerChanged = true;
      }

      // -- Normalise procedural layers --
      if (l.type === 'procedural') {
        // Ensure landmass items always have .itemId
        if (Array.isArray(l.landmasses)) {
          const newLandmasses = l.landmasses.map((lm) => {
            if (!lm.itemId && lm.id) return { ...lm, itemId: lm.id };
            return lm;
          });
          if (newLandmasses !== l.landmasses) {
            l = { ...l, landmasses: newLandmasses };
            layerChanged = true;
          }
        }

        // Normalise paintStroke colors: '00ff00' → '#00ff00'
        if (Array.isArray(l.paintStrokes)) {
          const newStrokes = l.paintStrokes.map((s) => {
            if (s.color && typeof s.color === 'string' && !s.color.startsWith('#') && /^[0-9a-fA-F]{6}$/.test(s.color)) {
              return { ...s, color: `#${s.color}` };
            }
            return s;
          });
          l = { ...l, paintStrokes: newStrokes };
          layerChanged = true;
        }
      }

      // -- Ensure collection-based layers have a collection array --
      if (['location', 'road', 'region', 'stamp', 'text'].includes(l.type)) {
        if (!Array.isArray(l.collection)) {
          l = { ...l, collection: [] };
          layerChanged = true;
        }
      }

      if (layerChanged) changed = true;
      return l;
    });

    return changed ? { ...data, mapLayers: newLayers } : data;
  },

  /**
   * v1 → v2
   * - Upgrade procedural terrain layers to the new terrain model defaults.
   */
  2: (data) => {
    const layers = data.mapLayers;
    if (!Array.isArray(layers)) return data;

    let changed = false;
    const newLayers = layers.map((layer) => {
      if (layer.type !== 'procedural') return layer;

      const patch = {};
      if (!layer.terrainPreset) patch.terrainPreset = 'balanced';
      if (layer.terrainModelVersion == null) patch.terrainModelVersion = 1;
      if (layer.terrainReliefStrength == null) patch.terrainReliefStrength = 0.38;
      if (layer.terrainReliefAmbient == null) patch.terrainReliefAmbient = 0.76;

      if (Object.keys(patch).length === 0) return layer;
      changed = true;
      return { ...layer, ...patch };
    });

    return changed ? { ...data, mapLayers: newLayers } : data;
  },

  /**
   * v2 → v3
   * - Move procedural terrain to Phase 1 terrain model.
   * - Add first-class scale preset (`world`, `continent`, `lake_land`).
   * - Add grouped terrainConfig domains for forward compatibility.
   */
  3: (data) => {
    const layers = data.mapLayers;
    if (!Array.isArray(layers)) return data;

    let changed = false;
    const newLayers = layers.map((layer) => {
      if (layer.type !== 'procedural') return layer;

      const needsUpgrade =
        !layer.terrainConfig ||
        !layer.terrainScalePreset ||
        (layer.terrainModelVersion ?? 0) < TERRAIN_MODEL_VERSION;

      if (!needsUpgrade) return layer;

      const legacyPreset = layer.terrainPreset;
      const targetPreset =
        legacyPreset === 'earthlike' ? 'world' :
        legacyPreset === 'fantasy' ? 'lake_land' :
        legacyPreset === 'balanced' ? 'continent' :
        (layer.terrainScalePreset || 'continent');

      const patch = buildPhase1TerrainPatch(targetPreset);
      changed = true;
      return { ...layer, ...patch };
    });

    return changed ? { ...data, mapLayers: newLayers } : data;
  },

  /**
   * v3 → v4
   * - Add worldConfig defaults to every procedural layer.
   */
  4: (data) => {
    const layers = data.mapLayers;
    if (!Array.isArray(layers)) return data;

    let changed = false;
    const newLayers = layers.map((layer) => {
      if (layer.type !== 'procedural') return layer;
      if (layer.worldConfig) return layer; // already present
      changed = true;
      return {
        ...layer,
        worldConfig: {
          seed: 42,
          noiseScale: 1.8,
          octaves: 6,
          persistence: 0.5,
          lacunarity: 2.0,
          waterLevel: 0.5,
          appearanceMode: 'stylized',
          waterColor: '#2a5298',
          coastalColor: '#5b9bd5',
          deepWaterColor: '#18305a',
          landColor: '#7a9e5f',
          topographicHighLandColor: '#b49f74',
          coastalRange: 48,
          coastalStrength: 0.8,
          coastalFalloff: 3.0,
          environment: {
            overlayMode: 'none',
            overlayOpacity: 0.45,
            overlayLandOnly: false,
            moistureBias: 0,
            temperatureBias: 0,
            runoffGain: 1,
            erosionCoupling: 0.12,
            biomeBlend: 0,
            biomeColors: {
              tundra: '#b8c4c2',
              boreal: '#6e8c6e',
              temperate: '#529158',
              grassland: '#adb261',
              desert: '#d4bd7d',
              tropical: '#428f4d',
            },
          },
        },
      };
    });

    return changed ? { ...data, mapLayers: newLayers } : data;
  },

  /**
   * v4 → v5
   * - Add worldConfig.environment defaults for Phase 2 overlays/simulation coupling.
   */
  5: (data) => {
    const layers = data.mapLayers;
    if (!Array.isArray(layers)) return data;

    let changed = false;
    const newLayers = layers.map((layer) => {
      if (layer.type !== 'procedural') return layer;
      const wc = layer.worldConfig ?? {};
      const env = wc.environment ?? {};
      const hasLegacyIceFields = (
        Object.prototype.hasOwnProperty.call(env, 'iceCoverage') ||
        Object.prototype.hasOwnProperty.call(env, 'iceNoise') ||
        Object.prototype.hasOwnProperty.call(env, 'iceOpacity')
      );

      const nextEnv = {
        overlayMode: typeof env.overlayMode === 'string' ? env.overlayMode : 'none',
        overlayOpacity: Number.isFinite(env.overlayOpacity) ? env.overlayOpacity : 0.45,
        overlayLandOnly: typeof env.overlayLandOnly === 'boolean' ? env.overlayLandOnly : false,
        moistureBias: Number.isFinite(env.moistureBias) ? env.moistureBias : 0,
        temperatureBias: Number.isFinite(env.temperatureBias) ? env.temperatureBias : 0,
        runoffGain: Number.isFinite(env.runoffGain) ? env.runoffGain : 1,
        erosionCoupling: Number.isFinite(env.erosionCoupling) ? env.erosionCoupling : 0.12,
        biomeBlend: Number.isFinite(env.biomeBlend) ? env.biomeBlend : 0,
        biomeColors: {
          tundra:    typeof env.biomeColors?.tundra    === 'string' ? env.biomeColors.tundra    : '#b8c4c2',
          boreal:    typeof env.biomeColors?.boreal    === 'string' ? env.biomeColors.boreal    : '#6e8c6e',
          temperate: typeof env.biomeColors?.temperate === 'string' ? env.biomeColors.temperate : '#529158',
          grassland: typeof env.biomeColors?.grassland === 'string' ? env.biomeColors.grassland : '#adb261',
          desert:    typeof env.biomeColors?.desert    === 'string' ? env.biomeColors.desert    : '#d4bd7d',
          tropical:  typeof env.biomeColors?.tropical  === 'string' ? env.biomeColors.tropical  : '#428f4d',
        },
      };

      if (
        !hasLegacyIceFields &&
        env.overlayMode === nextEnv.overlayMode &&
        env.overlayOpacity === nextEnv.overlayOpacity &&
        env.overlayLandOnly === nextEnv.overlayLandOnly &&
        env.moistureBias === nextEnv.moistureBias &&
        env.temperatureBias === nextEnv.temperatureBias &&
        env.runoffGain === nextEnv.runoffGain &&
        env.erosionCoupling === nextEnv.erosionCoupling &&
        env.biomeBlend === nextEnv.biomeBlend &&
        JSON.stringify(env.biomeColors) === JSON.stringify(nextEnv.biomeColors)
      ) {
        return layer;
      }

      changed = true;
      return {
        ...layer,
        worldConfig: {
          ...wc,
          environment: nextEnv,
        },
      };
    });

    return changed ? { ...data, mapLayers: newLayers } : data;
  },
};

// -- Public API ----------------------------------------------------------------

/**
 * Returns the current schema version of the data, or 0 if unset.
 */
export function getSchemaVersion(data) {
  return data?._cartographySchemaVersion ?? 0;
}

/**
 * Run any needed migrations on `entity.data` and return the (possibly new)
 * data object with `_cartographySchemaVersion` stamped.
 *
 * Safe to call multiple times -- returns the same reference if already at
 * `CURRENT_SCHEMA_VERSION`.
 */
export function migrateEntityData(data) {
  if (!data) return data;

  let current = getSchemaVersion(data);
  if (current >= CURRENT_SCHEMA_VERSION) return data;

  let migrated = { ...data };
  while (current < CURRENT_SCHEMA_VERSION) {
    const target = current + 1;
    const fn = migrations[target];
    if (fn) {
      migrated = fn(migrated);
    }
    current = target;
  }

  migrated._cartographySchemaVersion = CURRENT_SCHEMA_VERSION;
  return migrated;
}
