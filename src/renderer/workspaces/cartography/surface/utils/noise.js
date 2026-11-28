// noise.js — Seeded Perlin noise + Fractal Brownian Motion (FBM)
//
// Usage:
//   const perm = buildPerm(seed);          // build once, reuse
//   const v    = fbm(perm, x, y, ...);     // returns approx -1 … 1

// ── helpers ──────────────────────────────────────────────────────────────

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp  = (a, b, t) => a + t * (b - a);

function grad2(hash, x, y) {
  const h = hash & 3;
  const u = h < 2 ? x : y;
  const v = h < 2 ? y : x;
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
}

// ── seeded permutation table ──────────────────────────────────────────────

/**
 * Build a 512-element permutation table from an integer seed.
 * The same seed always produces the same table (deterministic).
 */
export function buildPerm(seed = 0) {
  const arr = Array.from({ length: 256 }, (_, i) => i);

  // Xorshift32 seeded RNG (fast, good enough for shuffling)
  let s = (seed | 0) || 1; // ensure non-zero
  const rng = () => {
    s ^= s << 13;
    s ^= s >> 17;
    s ^= s << 5;
    return (s >>> 0) / 0x100000000;
  };

  // Fisher-Yates shuffle
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }

  // Double the table so we never need to mask indices in perlin2
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = arr[i & 255];
  return perm;
}

// ── 2-D Perlin noise ─────────────────────────────────────────────────────

/**
 * Classic 2-D Perlin noise.
 * Returns a value in roughly (-0.7, 0.7) — divide by 0.7 to normalize to (-1, 1).
 */
export function perlin2(perm, x, y) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  x -= Math.floor(x);
  y -= Math.floor(y);
  const u = fade(x);
  const v = fade(y);

  const a  = perm[X]     + Y;
  const b  = perm[X + 1] + Y;

  return lerp(
    lerp(grad2(perm[a],     x,     y    ), grad2(perm[b],     x - 1, y    ), u),
    lerp(grad2(perm[a + 1], x,     y - 1), grad2(perm[b + 1], x - 1, y - 1), u),
    v,
  );
}

// ── Fractal Brownian Motion ───────────────────────────────────────────────

/**
 * Sum multiple octaves of Perlin noise (FBM / "fractal brownian motion").
 *
 * @param {Uint8Array} perm        - Permutation table from buildPerm()
 * @param {number}     x           - World x coordinate (multiply by scale before calling)
 * @param {number}     y           - World y coordinate
 * @param {number}     octaves     - Number of noise layers (default 6)
 * @param {number}     persistence - Amplitude falloff per octave (default 0.5)
 * @param {number}     lacunarity  - Frequency growth per octave (default 2.0)
 * @returns {number} Normalized value in [0, 1]
 */
export function fbm(perm, x, y, octaves = 6, persistence = 0.5, lacunarity = 2.0) {
  let value     = 0;
  let amplitude = 1;
  let frequency = 1;
  let maxAmp    = 0;

  for (let i = 0; i < octaves; i++) {
    // Raw perlin is ~(-0.7, 0.7); divide by 0.7 to keep amplitude honest
    value    += (perlin2(perm, x * frequency, y * frequency) / 0.7) * amplitude;
    maxAmp   += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }

  // Remap from (-maxAmp, maxAmp) → [0, 1]
  return (value / maxAmp + 1) * 0.5;
}

// ── Ridged Multifractal ───────────────────────────────────────────────────

/**
 * Ridged multifractal noise — produces sharp mountain ridges and valleys.
 *
 * Takes the absolute value of Perlin noise and inverts it so that
 * zero-crossings become sharp peaks. Each octave's weight is modulated
 * by the previous octave to create natural-looking erosion detail.
 *
 * @param {Uint8Array} perm        - Permutation table from buildPerm()
 * @param {number}     x           - World x coordinate
 * @param {number}     y           - World y coordinate
 * @param {number}     octaves     - Number of noise layers (default 6)
 * @param {number}     persistence - Amplitude falloff per octave (default 0.5)
 * @param {number}     lacunarity  - Frequency growth per octave (default 2.0)
 * @returns {number} Normalized value in [0, 1]
 */
export function ridgedFbm(perm, x, y, octaves = 6, persistence = 0.5, lacunarity = 2.0) {
  let value     = 0;
  let amplitude = 1;
  let frequency = 1;
  let maxAmp    = 0;
  let weight    = 1; // previous-octave weight for natural erosion detail

  for (let i = 0; i < octaves; i++) {
    // Raw perlin → absolute → invert: zero-crossings become sharp ridges
    const raw    = perlin2(perm, x * frequency, y * frequency) / 0.7;
    let   signal = 1.0 - Math.abs(raw);
    signal *= signal;            // square for sharper peaks
    signal *= weight;            // weight by previous octave
    weight  = Math.min(1, Math.max(0, signal * 2)); // clamp for next octave

    value    += signal * amplitude;
    maxAmp   += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }

  return value / maxAmp; // already in [0, 1] range
}

// ── 3-D Perlin noise ─────────────────────────────────────────────────────

/**
 * 3-D gradient function used by perlin3.
 * Uses the standard 16-direction gradient table (Ken Perlin's reference impl).
 */
function grad3(hash, x, y, z) {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : (h === 12 || h === 14 ? x : z);
  return ((h & 1) ? -u : u) + ((h & 2) ? -v : v);
}

/**
 * Classic 3-D Perlin noise.
 * Returns a value in roughly (-0.7, 0.7).
 *
 * @param {Uint8Array} perm - Permutation table from buildPerm()
 * @param {number} x
 * @param {number} y
 * @param {number} z
 */
export function perlin3(perm, x, y, z) {
  const X = Math.floor(x) & 255;
  const Y = Math.floor(y) & 255;
  const Z = Math.floor(z) & 255;
  x -= Math.floor(x);
  y -= Math.floor(y);
  z -= Math.floor(z);
  const u = fade(x), v = fade(y), w = fade(z);
  const A  = perm[X]     + Y;
  const AA = perm[A]     + Z;
  const AB = perm[A + 1] + Z;
  const B  = perm[X + 1] + Y;
  const BA = perm[B]     + Z;
  const BB = perm[B + 1] + Z;
  return lerp(
    lerp(
      lerp(grad3(perm[AA],     x,     y,     z    ), grad3(perm[BA],     x - 1, y,     z    ), u),
      lerp(grad3(perm[AB],     x,     y - 1, z    ), grad3(perm[BB],     x - 1, y - 1, z    ), u),
      v,
    ),
    lerp(
      lerp(grad3(perm[AA + 1], x,     y,     z - 1), grad3(perm[BA + 1], x - 1, y,     z - 1), u),
      lerp(grad3(perm[AB + 1], x,     y - 1, z - 1), grad3(perm[BB + 1], x - 1, y - 1, z - 1), u),
      v,
    ),
    w,
  );
}

/**
 * 3-D Fractal Brownian Motion — used for seamlessly-wrapping sphere noise.
 * Sampling points lie on a unit sphere, so the noise wraps perfectly in all
 * directions with no seams (ideal for equirectangular world maps).
 *
 * @param {Uint8Array} perm        - Permutation table from buildPerm()
 * @param {number}     x           - Sphere-surface x coordinate
 * @param {number}     y           - Sphere-surface y coordinate
 * @param {number}     z           - Sphere-surface z coordinate
 * @param {number}     octaves     - Number of noise layers (default 6)
 * @param {number}     persistence - Amplitude falloff per octave (default 0.5)
 * @param {number}     lacunarity  - Frequency growth per octave (default 2.0)
 * @returns {number} Normalized value in [0, 1]
 */
export function fbm3(perm, x, y, z, octaves = 6, persistence = 0.5, lacunarity = 2.0) {
  let value = 0, amplitude = 1, frequency = 1, maxAmp = 0;
  for (let i = 0; i < octaves; i++) {
    value    += (perlin3(perm, x * frequency, y * frequency, z * frequency) / 0.7) * amplitude;
    maxAmp   += amplitude;
    amplitude *= persistence;
    frequency *= lacunarity;
  }
  return (value / maxAmp + 1) * 0.5;
}

// ── Domain-Warped FBM ─────────────────────────────────────────────────────

/**
 * FBM with domain warping — feeds the output of one noise field back into
 * the coordinates of another, creating erosion-like swirling patterns.
 *
 * @param {Uint8Array} perm         - Primary permutation table
 * @param {number}     x            - World x coordinate
 * @param {number}     y            - World y coordinate
 * @param {number}     octaves      - FBM octaves (default 6)
 * @param {number}     persistence  - Amplitude falloff (default 0.5)
 * @param {number}     lacunarity   - Frequency growth (default 2.0)
 * @param {number}     warpStrength - How much the domain is distorted (default 0.4)
 * @param {Uint8Array} [warpPerm]   - Separate perm for warp fields (falls back to offset sampling)
 * @returns {number} Normalized value in [0, 1]
 */
export function warpedFbm(perm, x, y, octaves = 6, persistence = 0.5, lacunarity = 2.0, warpStrength = 0.4, warpPerm) {
  const wp = warpPerm || perm;
  // First warp pass: low-frequency noise displaces the coordinate space
  const qx = fbm(wp, x,       y,       octaves, persistence, lacunarity);
  const qy = fbm(wp, x + 5.2, y + 1.3, octaves, persistence, lacunarity);

  // Second warp pass for extra complexity
  const rx = fbm(wp, x + qx * warpStrength * 4 + 1.7, y + qy * warpStrength * 4 + 9.2, octaves, persistence, lacunarity);
  const ry = fbm(wp, x + qx * warpStrength * 4 + 8.3, y + qy * warpStrength * 4 + 2.8, octaves, persistence, lacunarity);

  // Final sample at warped coordinates
  return fbm(perm, x + rx * warpStrength * 4, y + ry * warpStrength * 4, octaves, persistence, lacunarity);
}
