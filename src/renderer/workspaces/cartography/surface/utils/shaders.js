// shaders.js — GLSL shaders for procedural map layer rendering
//
// Vertex and fragment shaders used by the heightmap colorization filter.
// The vertex shader handles PixiJS filter coordinate transforms.
// The fragment shader reads a 16-bit encoded heightmap (RG channels)
// and colorizes it with smooth water/land gradients and anti-aliased coastlines.

export const PROC_FILTER_VERT = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vScreenPos;

uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

vec4 filterVertexPosition(void) {
    vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
    position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
    position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
    return vec4(position, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
    return aPosition * (uOutputFrame.zw * uInputSize.zw);
}

void main(void) {
    gl_Position = filterVertexPosition();
    vTextureCoord = filterTextureCoord();
    vScreenPos = uOutputFrame.xy + aPosition * uOutputFrame.zw;
}
`;

export const PROC_FILTER_FRAG = `
precision highp float;

in vec2 vTextureCoord;
in vec2 vScreenPos;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform sampler2D uPaintTex;
uniform float uWaterLevel;
uniform float uShowWater;
uniform float uHasPaint;
uniform float uMode;          // 0.0 = landmass, 1.0 = noise
uniform vec3 uWaterColor;
uniform vec3 uDeepWaterColor;
uniform vec3 uLandColor;
uniform vec3 uHighLandColor;
uniform vec4 uInputSize;
uniform vec2 uLightDir;
uniform vec4 uSpriteScreenRect;   // xy = sprite screen origin (can be negative), zw = sprite screen size
uniform float uReliefStrength;
uniform float uReliefAmbient;

// Dynamic land color stops (noise mode)
uniform float uLandStopCount;
uniform float uLandStopHeights[16];
uniform vec3  uLandStopColors[16];

// Decode 16-bit height
float decodeHeight(vec2 uv) {
    vec2 rg = texture(uTexture, uv).rg;
    return rg.r + rg.g / 255.0;
}

void main() {
    float h = decodeHeight(vTextureCoord);
    vec2 t = uInputSize.zw;

    // ---- 8-sample Sobel filter — smoother normals than a 4-sample cross ----
    float hTL = decodeHeight(vTextureCoord + vec2(-t.x,  t.y));
    float hT  = decodeHeight(vTextureCoord + vec2( 0.0,  t.y));
    float hTR = decodeHeight(vTextureCoord + vec2( t.x,  t.y));
    float hL  = decodeHeight(vTextureCoord + vec2(-t.x,  0.0));
    float hR  = decodeHeight(vTextureCoord + vec2( t.x,  0.0));
    float hBL = decodeHeight(vTextureCoord + vec2(-t.x, -t.y));
    float hB  = decodeHeight(vTextureCoord + vec2( 0.0, -t.y));
    float hBR = decodeHeight(vTextureCoord + vec2( t.x, -t.y));

    // Sobel gradients (cardinal weight 2x, diagonal 1x, sum = 8)
    float gx = ((-hTL - 2.0*hL - hBL) + (hTR + 2.0*hR + hBR)) / 8.0;
    float gy = ((-hTL - 2.0*hT - hTR) + (hBL + 2.0*hB + hBR)) / 8.0;

    // Normal — scale 120 gives visible relief on world-scale gentle slopes
    vec3 normal = normalize(vec3(gx * 120.0, gy * 120.0, 1.0));

    // NW directional light (classic cartographic illumination)
    vec3 lightDir = normalize(vec3(-0.6, -0.5, 0.8));
    float shade = dot(normal, lightDir);

    // Lambert diffuse + soft shadow on back-lit slopes (gives 3-D depth to ridges)
    float diff    = max(shade, 0.0);
    float shadow  = clamp(shade, -0.35, 0.0) * 0.45;
    float relief  = uReliefAmbient + (1.0 - uReliefAmbient) * diff + shadow;
    relief = mix(1.0, relief, uReliefStrength);

    // ---- Coastline AA (reuses already-sampled hR / hT) ----
    float fw = max(max(abs(hR - h), abs(hT - h)), 0.003);
    float edge = smoothstep(uWaterLevel - fw * 2.0, uWaterLevel + fw * 2.0, h);

    // ---- Water: depth gradient + specular highlight ----
    float waterDepth = uWaterLevel > 0.0 ? clamp(1.0 - h / uWaterLevel, 0.0, 1.0) : 0.0;
    vec3 waterCol = mix(uWaterColor, uDeepWaterColor, smoothstep(0.0, 0.65, waterDepth));
    vec3 halfDir  = normalize(lightDir + vec3(0.0, 0.0, 1.0));
    float spec    = pow(max(dot(normal, halfDir), 0.0), 48.0) * 0.25;
    waterCol += vec3(spec * (1.0 - edge));

    // ---- Land elevation (0 = shore, 1 = peak) ----
    float lt = uWaterLevel < 1.0 ? clamp((h - uWaterLevel) / (1.0 - uWaterLevel), 0.0, 1.0) : 0.0;

    // ---- Land coloring ----
    vec3 landCol;
    if (uMode > 0.5 && uLandStopCount >= 1.5) {
        // Noise mode: dynamic colour stops with smoothstep easing within each band.
        // Eliminates the hard linear ramp that appears as visible altitude layers.
        int stopCount = int(uLandStopCount + 0.5);
        landCol = uLandStopColors[0];
        for (int i = 1; i < 16; i++) {
            if (i >= stopCount) break;
            if (lt <= uLandStopHeights[i]) {
                float range = uLandStopHeights[i] - uLandStopHeights[i - 1];
                float raw = range > 0.0 ? (lt - uLandStopHeights[i - 1]) / range : 0.0;
                float s = raw * raw * (3.0 - 2.0 * raw);   // smoothstep — no visible bands
                landCol = mix(uLandStopColors[i - 1], uLandStopColors[i], s);
                break;
            }
            landCol = uLandStopColors[i];
        }
    } else {
        // Landmass mode: smooth two-colour gradient
        float s = lt * lt * (3.0 - 2.0 * lt);
        landCol = mix(uLandColor, uHighLandColor, s);
    }

    // Apply hillshade to land
    landCol *= relief;

    // ---- Paint overlay ----
    if (uHasPaint > 0.5) {
        vec2 paintUV = (vScreenPos - uSpriteScreenRect.xy) / uSpriteScreenRect.zw;
        vec4 paint = texture(uPaintTex, clamp(paintUV, 0.0, 1.0));
        if (paint.a > 0.01) {
            vec3 paintRGB = paint.rgb / paint.a;
            landCol = mix(landCol, paintRGB, paint.a);
        }
    }

    // ---- Composite ----
    vec3 color = mix(waterCol, landCol, edge);
    float alpha = uShowWater > 0.5 ? 1.0 : edge;
    finalColor = vec4(color * alpha, alpha);
}
`;

// ── World (equirectangular) filter variants ─────────────────────────────

const WORLD_GLSL_SHARED = `
precision highp float;

in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform float uWaterLevel;
uniform vec3  uWaterColor;
uniform vec3  uDeepWaterColor;
uniform vec3  uLandColor;
uniform vec3  uTopographicHighLandColor;
uniform float uCoastalRange;
uniform float uCoastalStrength;
uniform float uCoastalFalloff;
uniform vec3  uCoastalColor;
uniform float uEnvOverlayMode;
uniform float uEnvOverlayOpacity;
uniform float uEnvOverlayLandOnly;
uniform float uMoistureBias;
uniform float uTemperatureBias;
uniform float uRunoffGain;
uniform vec3  uBiomeTundra;
uniform vec3  uBiomeBoreal;
uniform vec3  uBiomeTemperate;
uniform vec3  uBiomeGrassland;
uniform vec3  uBiomeDesert;
uniform vec3  uBiomeTropical;
uniform float uBiomeBlend;
uniform vec4  uInputSize;

float decodeHeight(vec2 uv) {
    vec2 rg = texture(uTexture, uv).rg;
    return rg.r + rg.g / 255.0;
}

vec2 worldSampleUv(vec2 tc) {
    float texelX = uInputSize.z;
    float texelY = uInputSize.w;
    float x = fract(tc.x);
    x = x * (1.0 - texelX) + 0.5 * texelX;
    float y = clamp(tc.y, 0.5 * texelY, 1.0 - 0.5 * texelY);
    return vec2(x, y);
}

float coastalProximity(vec2 tc) {
    float proximity = 0.0;
    float rangePx = max(uCoastalRange, 1.0);
    const int STEPS = 12;

    for (int i = 1; i <= STEPS; i++) {
        float t = float(i) / float(STEPS);
        float d = t * rangePx;
        vec2 dx = vec2(d * uInputSize.z, 0.0);
        vec2 dy = vec2(0.0, d * uInputSize.w);
        float diag = 0.7071;
        vec2 dd = vec2(d * uInputSize.z * diag, d * uInputSize.w * diag);

        float hR  = decodeHeight(worldSampleUv(tc + dx));
        float hL  = decodeHeight(worldSampleUv(tc - dx));
        float hT  = decodeHeight(worldSampleUv(tc + dy));
        float hB  = decodeHeight(worldSampleUv(tc - dy));
        float hTR = decodeHeight(worldSampleUv(tc + dd));
        float hTL = decodeHeight(worldSampleUv(tc + vec2(-dd.x,  dd.y)));
        float hBR = decodeHeight(worldSampleUv(tc + vec2( dd.x, -dd.y)));
        float hBL = decodeHeight(worldSampleUv(tc - dd));

        float maxH = max(max(max(hR, hL), max(hT, hB)),
                         max(max(hTR, hTL), max(hBR, hBL)));
        float landHit = step(uWaterLevel, maxH);
        float weight = landHit * pow(1.0 - t, uCoastalFalloff);
        proximity = max(proximity, weight);
    }

    return clamp(proximity, 0.0, 1.0);
}

float coastEdge(float h, vec2 tc) {
    float hR = decodeHeight(worldSampleUv(tc + vec2(uInputSize.z, 0.0)));
    float hL = decodeHeight(worldSampleUv(tc - vec2(uInputSize.z, 0.0)));
    float hT = decodeHeight(worldSampleUv(tc + vec2(0.0, uInputSize.w)));
    float hB = decodeHeight(worldSampleUv(tc - vec2(0.0, uInputSize.w)));
    float grad = length(vec2(hR - hL, hT - hB)) * 0.5;
    float edgeWidth = max(grad * 2.0, uInputSize.z * 1.5);
    return smoothstep(uWaterLevel - edgeWidth, uWaterLevel + edgeWidth, h);
}

float elevationNorm(float h) {
    return clamp((h - uWaterLevel) / max(1.0 - uWaterLevel, 1e-4), 0.0, 1.0);
}

float latFactor(vec2 tc) {
    return abs(tc.y * 2.0 - 1.0);
}

float localSlope(float h, vec2 tc) {
    float hR = decodeHeight(worldSampleUv(tc + vec2(uInputSize.z, 0.0)));
    float hL = decodeHeight(worldSampleUv(tc - vec2(uInputSize.z, 0.0)));
    float hT = decodeHeight(worldSampleUv(tc + vec2(0.0, uInputSize.w)));
    float hB = decodeHeight(worldSampleUv(tc - vec2(0.0, uInputSize.w)));
    vec2 grad = vec2(hR - hL, hT - hB);
    return clamp(length(grad) * 12.0, 0.0, 1.0);
}

float moistureField(float h, vec2 tc) {
    float e = elevationNorm(h);
    float lat = latFactor(tc);
    return clamp(0.56 + uMoistureBias + (1.0 - lat) * 0.18 - e * 0.34, 0.0, 1.0);
}

float temperatureField(float h, vec2 tc) {
    float e = elevationNorm(h);
    float lat = latFactor(tc);
    return clamp(0.90 + uTemperatureBias - lat * 0.75 - e * 0.35, 0.0, 1.0);
}

float runoffField(float h, vec2 tc) {
    float m = moistureField(h, tc);
    float t = temperatureField(h, tc);
    float s = localSlope(h, tc);
    return clamp((max(0.0, m - 0.22) * (0.4 + s * 1.6) * max(uRunoffGain, 0.0)) * (0.85 + (1.0 - t) * 0.15), 0.0, 1.0);
}

vec3 biomeColor(float h, vec2 tc) {
    float m = moistureField(h, tc);
    float t = temperatureField(h, tc);

    vec3 coldBand = mix(uBiomeTundra, uBiomeBoreal, smoothstep(0.18, 0.5, m));
    vec3 midBand = mix(uBiomeGrassland, uBiomeTemperate, smoothstep(0.35, 0.75, m));
    vec3 warmBand = mix(uBiomeDesert, uBiomeTropical, smoothstep(0.28, 0.72, m));

    return mix(coldBand, mix(midBand, warmBand, smoothstep(0.58, 0.9, t)), smoothstep(0.3, 0.8, t));
}

vec3 environmentOverlayColor(float h, vec2 tc) {
    if (uEnvOverlayMode < 0.5) return vec3(0.0);
    if (uEnvOverlayMode < 1.5) {
        float m = moistureField(h, tc);
        return mix(vec3(0.75, 0.64, 0.45), vec3(0.15, 0.45, 0.82), m);
    }
    if (uEnvOverlayMode < 2.5) {
        float t = temperatureField(h, tc);
        return mix(vec3(0.20, 0.35, 0.80), vec3(0.92, 0.39, 0.18), t);
    }
    if (uEnvOverlayMode < 3.5) {
        float r = runoffField(h, tc);
        return mix(vec3(0.15, 0.17, 0.20), vec3(0.45, 0.78, 0.95), r);
    }
    return biomeColor(h, tc);
}

vec3 applyEnvironmentOverlay(vec3 baseColor, float h, vec2 tc) {
    vec3 color = baseColor;

    if (uEnvOverlayMode >= 0.5 && uEnvOverlayOpacity > 0.0) {
        vec3 overlay = environmentOverlayColor(h, tc);
        float landMask = uEnvOverlayLandOnly > 0.5 ? step(uWaterLevel, h) : 1.0;
        color = mix(color, overlay, clamp(uEnvOverlayOpacity, 0.0, 1.0) * landMask);
    }

    return color;
}
`;

const WORLD_STYLIZED_MAIN = `
void main() {
    vec2 uv = worldSampleUv(vTextureCoord);
    float h = decodeHeight(uv);
    float edge = coastEdge(h, vTextureCoord);
    float depth = clamp((uWaterLevel - h) / max(uWaterLevel, 1e-4), 0.0, 1.0);
    float coast = coastalProximity(vTextureCoord);
    float coastFactor = coast * clamp(uCoastalStrength, 0.0, 1.0);
    vec3 waterBase = mix(uWaterColor, uDeepWaterColor, depth);
    vec3 waterColor = mix(waterBase, uCoastalColor, coastFactor);
    vec3 color = mix(waterColor, uLandColor, edge);
    color = applyEnvironmentOverlay(color, h, vTextureCoord);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_HEIGHTMAP_MAIN = `
void main() {
    float h = decodeHeight(worldSampleUv(vTextureCoord));
    vec3 color = applyEnvironmentOverlay(vec3(h), h, vTextureCoord);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_POLITICAL_MAIN = `
void main() {
    vec2 uv = worldSampleUv(vTextureCoord);
    float h = decodeHeight(uv);
    float edge = coastEdge(h, vTextureCoord);
    float coast = coastalProximity(vTextureCoord) * clamp(uCoastalStrength, 0.0, 1.0);
    vec3 flatWater = mix(uWaterColor, uCoastalColor, coast * 0.8);
    vec3 land = uLandColor;
    vec3 color = mix(flatWater, land, edge);
    color = applyEnvironmentOverlay(color, h, vTextureCoord);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_TOPOGRAPHIC_MAIN = `
void main() {
    vec2 uv = worldSampleUv(vTextureCoord);
    float h = decodeHeight(uv);
    float edge = coastEdge(h, vTextureCoord);

    float depth = clamp((uWaterLevel - h) / max(uWaterLevel, 1e-4), 0.0, 1.0);
    float waterBand = floor(depth * 5.0) / 5.0;
    vec3 waterBase = mix(uWaterColor, uDeepWaterColor, waterBand);
    float coast = coastalProximity(vTextureCoord) * clamp(uCoastalStrength, 0.0, 1.0);
    vec3 waterColor = mix(waterBase, uCoastalColor, coast * 0.6);

    float lt = clamp((h - uWaterLevel) / max(1.0 - uWaterLevel, 1e-4), 0.0, 1.0);
    float landBand = floor(lt * 6.0) / 6.0;
    vec3 lowland = mix(uLandColor, uTopographicHighLandColor, landBand * 0.75);
    vec3 highland = mix(lowland, vec3(0.95, 0.95, 0.93), smoothstep(0.72, 1.0, lt));

    vec3 color = mix(waterColor, highland, edge);
    color = applyEnvironmentOverlay(color, h, vTextureCoord);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_ANTIQUE_MAIN = `
void main() {
    vec2 uv = worldSampleUv(vTextureCoord);
    float h = decodeHeight(uv);
    float edge = coastEdge(h, vTextureCoord);
    float depth = clamp((uWaterLevel - h) / max(uWaterLevel, 1e-4), 0.0, 1.0);
    float coast = coastalProximity(vTextureCoord) * clamp(uCoastalStrength, 0.0, 1.0);

    vec3 parchmentWater = mix(vec3(0.47, 0.56, 0.63), vec3(0.34, 0.42, 0.50), depth);
    parchmentWater = mix(parchmentWater, vec3(0.62, 0.69, 0.73), coast * 0.5);

    float lt = clamp((h - uWaterLevel) / max(1.0 - uWaterLevel, 1e-4), 0.0, 1.0);
    vec3 parchmentLand = mix(vec3(0.81, 0.72, 0.54), vec3(0.56, 0.45, 0.31), smoothstep(0.0, 1.0, lt));

    vec3 raw = mix(parchmentWater, parchmentLand, edge);
    float vignette = smoothstep(0.95, 0.25, distance(uv, vec2(0.5)));
    vec3 color = mix(raw * 0.82, raw, vignette);
    color = applyEnvironmentOverlay(color, h, vTextureCoord);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_MOISTURE_MAIN = `
void main() {
    float h = decodeHeight(worldSampleUv(vTextureCoord));
    float m = moistureField(h, vTextureCoord);
    vec3 color = mix(vec3(0.75, 0.64, 0.45), vec3(0.15, 0.45, 0.82), m);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_TEMPERATURE_MAIN = `
void main() {
    float h = decodeHeight(worldSampleUv(vTextureCoord));
    float t = temperatureField(h, vTextureCoord);
    vec3 color = mix(vec3(0.20, 0.35, 0.80), vec3(0.92, 0.39, 0.18), t);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_RUNOFF_MAIN = `
void main() {
    float h = decodeHeight(worldSampleUv(vTextureCoord));
    float r = runoffField(h, vTextureCoord);
    vec3 color = mix(vec3(0.15, 0.17, 0.20), vec3(0.45, 0.78, 0.95), r);
    finalColor = vec4(color, 1.0);
}
`;

const WORLD_BIOME_MAIN = `
void main() {
    float h = decodeHeight(worldSampleUv(vTextureCoord));
    vec3 biome = biomeColor(h, vTextureCoord);
    float relief = mix(1.0, clamp(elevationNorm(h) * 1.2 + 0.2, 0.0, 1.0), uBiomeBlend);
    vec3 color = biome * relief;
    color = applyEnvironmentOverlay(color, h, vTextureCoord);
    finalColor = vec4(color, 1.0);
}
`;

export const WORLD_STYLIZED_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_STYLIZED_MAIN}`;
export const WORLD_HEIGHTMAP_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_HEIGHTMAP_MAIN}`;
export const WORLD_POLITICAL_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_POLITICAL_MAIN}`;
export const WORLD_TOPOGRAPHIC_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_TOPOGRAPHIC_MAIN}`;
export const WORLD_ANTIQUE_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_ANTIQUE_MAIN}`;
export const WORLD_MOISTURE_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_MOISTURE_MAIN}`;
export const WORLD_TEMPERATURE_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_TEMPERATURE_MAIN}`;
export const WORLD_RUNOFF_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_RUNOFF_MAIN}`;
export const WORLD_BIOME_FILTER_FRAG = `${WORLD_GLSL_SHARED}\n${WORLD_BIOME_MAIN}`;

// Backward compatibility with existing imports.
export const WORLD_FILTER_FRAG = WORLD_STYLIZED_FILTER_FRAG;

export function normalizeWorldAppearanceMode(mode) {
    if (mode === 'physical') return 'stylized';
    if (mode === 'heightmap') return 'heightmap';
    if (mode === 'political') return 'political';
    if (mode === 'antique') return 'antique';
    if (mode === 'topographic') return 'topographic';
    if (mode === 'moisture') return 'moisture';
    if (mode === 'temperature') return 'temperature';
    if (mode === 'runoff') return 'runoff';
    if (mode === 'biome') return 'biome';
    return 'stylized';
}

export function getWorldFilterFragment(mode) {
    switch (normalizeWorldAppearanceMode(mode)) {
        case 'heightmap': return WORLD_HEIGHTMAP_FILTER_FRAG;
        case 'political': return WORLD_POLITICAL_FILTER_FRAG;
        case 'antique': return WORLD_ANTIQUE_FILTER_FRAG;
        case 'topographic': return WORLD_TOPOGRAPHIC_FILTER_FRAG;
        case 'moisture': return WORLD_MOISTURE_FILTER_FRAG;
        case 'temperature': return WORLD_TEMPERATURE_FILTER_FRAG;
        case 'runoff': return WORLD_RUNOFF_FILTER_FRAG;
        case 'biome': return WORLD_BIOME_FILTER_FRAG;
        case 'stylized':
        default:
            return WORLD_STYLIZED_FILTER_FRAG;
    }
}

export const DIFFUSION_THERMAL_FRAG = `
precision highp float;

in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uTalus;
uniform float uErosionRate;

float decodeHeight(vec2 uv) {
    vec2 rg = texture(uTexture, uv).rg;
    return rg.r + rg.g / 255.0;
}

vec4 encodeHeight(float h) {
    float clamped = clamp(h, 0.0, 1.0);
    float scaled = clamped * 255.0;
    float hi = floor(scaled);
    float lo = floor(fract(scaled) * 255.0 + 0.5);
    return vec4(hi / 255.0, lo / 255.0, 0.0, 1.0);
}

void main() {
    float h = decodeHeight(vTextureCoord);

    float hR = decodeHeight(vTextureCoord + vec2(uTexelSize.x, 0.0));
    float hL = decodeHeight(vTextureCoord - vec2(uTexelSize.x, 0.0));
    float hU = decodeHeight(vTextureCoord + vec2(0.0, uTexelSize.y));
    float hD = decodeHeight(vTextureCoord - vec2(0.0, uTexelSize.y));
    float hUR = decodeHeight(vTextureCoord + vec2(uTexelSize.x, uTexelSize.y));
    float hUL = decodeHeight(vTextureCoord + vec2(-uTexelSize.x, uTexelSize.y));
    float hDR = decodeHeight(vTextureCoord + vec2(uTexelSize.x, -uTexelSize.y));
    float hDL = decodeHeight(vTextureCoord + vec2(-uTexelSize.x, -uTexelSize.y));

    float outR = max(h - hR - uTalus, 0.0);
    float outL = max(h - hL - uTalus, 0.0);
    float outU = max(h - hU - uTalus, 0.0);
    float outD = max(h - hD - uTalus, 0.0);
    float outUR = max(h - hUR - uTalus, 0.0) * 0.7071;
    float outUL = max(h - hUL - uTalus, 0.0) * 0.7071;
    float outDR = max(h - hDR - uTalus, 0.0) * 0.7071;
    float outDL = max(h - hDL - uTalus, 0.0) * 0.7071;

    float inR = max(hR - h - uTalus, 0.0);
    float inL = max(hL - h - uTalus, 0.0);
    float inU = max(hU - h - uTalus, 0.0);
    float inD = max(hD - h - uTalus, 0.0);
    float inUR = max(hUR - h - uTalus, 0.0) * 0.7071;
    float inUL = max(hUL - h - uTalus, 0.0) * 0.7071;
    float inDR = max(hDR - h - uTalus, 0.0) * 0.7071;
    float inDL = max(hDL - h - uTalus, 0.0) * 0.7071;

    float influx = inR + inL + inU + inD + inUR + inUL + inDR + inDL;
    float outflux = outR + outL + outU + outD + outUR + outUL + outDR + outDL;
    float delta = (influx - outflux) * (uErosionRate * 0.16);
    finalColor = encodeHeight(h + delta);
}
`;

export const DIFFUSION_SMOOTH_FRAG = `
precision highp float;

in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec2 uTexelSize;
uniform float uSmoothStrength;
uniform float uPreserveDetails;

float decodeHeight(vec2 uv) {
    vec2 rg = texture(uTexture, uv).rg;
    return rg.r + rg.g / 255.0;
}

vec4 encodeHeight(float h) {
    float clamped = clamp(h, 0.0, 1.0);
    float scaled = clamped * 255.0;
    float hi = floor(scaled);
    float lo = floor(fract(scaled) * 255.0 + 0.5);
    return vec4(hi / 255.0, lo / 255.0, 0.0, 1.0);
}

void main() {
    float h = decodeHeight(vTextureCoord);
    float hR = decodeHeight(vTextureCoord + vec2(uTexelSize.x, 0.0));
    float hL = decodeHeight(vTextureCoord - vec2(uTexelSize.x, 0.0));
    float hU = decodeHeight(vTextureCoord + vec2(0.0, uTexelSize.y));
    float hD = decodeHeight(vTextureCoord - vec2(0.0, uTexelSize.y));

    float avg = (hR + hL + hU + hD) * 0.25;
    float localSlope = max(abs(hR - hL), abs(hU - hD));
    float flatness = 1.0 - smoothstep(uPreserveDetails, uPreserveDetails * 2.5, localSlope);
    float nextH = h + (avg - h) * uSmoothStrength * flatness;

    finalColor = encodeHeight(nextH);
}
`;
