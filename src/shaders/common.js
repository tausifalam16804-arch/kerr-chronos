/**
 * Shared GLSL utilities for KERR-CHRONOS:
 * - Hash & 3D value noise / FBM for volumetric MHD plasma & nebulae
 * - Planck blackbody spectral radiation RGB fit (1000 K to 40,000 K)
 * - Dual procedural deep-space starfields & galaxies (Universe A & Universe B)
 * - Fullscreen vertex shader
 */

export const FULLSCREEN_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const COMMON_GLSL = `
const float PI = 3.14159265359;
const float TWO_PI = 6.28318530718;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec3 hash33(vec3 p3) {
  p3 = fract(p3 * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yxx) * p3.zyx);
}

float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);

  float n000 = hash13(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash13(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);
  return mix(nxy0, nxy1, f.z);
}

float fbm4(vec3 p) {
  float v = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 4; i++) {
    v += amp * noise3(p);
    p = p * 2.07 + vec3(13.1, 7.7, 5.3);
    amp *= 0.5;
  }
  return v;
}

float fbm3(vec3 p) {
  float v = 0.0;
  float amp = 0.52;
  for (int i = 0; i < 3; i++) {
    v += amp * noise3(p);
    p = p * 2.13 + vec3(9.2, 4.1, 11.7);
    amp *= 0.48;
  }
  return v;
}

/**
 * Analytic Planck Blackbody color approximation (linear sRGB) for T in Kelvin.
 * Extended cleanly to extreme blueshifted temperatures (> 30,000 K -> electric sapphire-white)
 * and extreme redshifted temperatures (< 1,500 K -> deep crimson-ember).
 */
vec3 blackbodyLinear(float tempK) {
  float t = clamp(tempK, 750.0, 42000.0) * 0.01;
  float r, g, b;

  if (t <= 66.0) {
    r = 1.0;
    g = clamp(0.39008157876 * log(max(t, 1.0)) - 0.63184144378, 0.0, 1.0);
    if (t <= 19.0) {
      b = 0.0;
    } else {
      b = clamp(0.54320678911 * log(max(t - 10.0, 1.0)) - 1.19625408914, 0.0, 1.0);
    }
  } else {
    r = clamp(1.29293618606 * pow(max(t - 60.0, 0.001), -0.1332047592), 0.0, 1.0);
    g = clamp(1.12989086090 * pow(max(t - 60.0, 0.001), -0.0755148492), 0.0, 1.0);
    b = 1.0;
  }

  // Push very cool temperatures into richer crimson ember instead of flat orange
  float cool = smoothstep(26.0, 8.0, t);
  vec3 srgb = vec3(r, g, b);
  srgb = mix(srgb, vec3(0.95, 0.16, 0.03), cool * 0.72);
  // Push ultra-hot Doppler-beamed plasma toward crisp sapphire-white
  float hot = smoothstep(140.0, 380.0, t);
  srgb = mix(srgb, vec3(0.68, 0.84, 1.0), hot * 0.55);

  return pow(max(srgb, vec3(0.0)), vec3(2.2));
}

/**
 * Procedural Voronoi-like crisp star layer on the unit sphere (zero seams!).
 */
vec3 starLayer(vec3 d, float scale, float density, float brightness) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  vec3 f = fract(p) - 0.5;
  vec3 rnd = hash33(cell);
  float pick = rnd.z;
  if (pick < density) return vec3(0.0);

  vec3 offset = (rnd - 0.5) * 0.72;
  float dist = length(f - offset);
  float size = mix(0.045, 0.13, fract(pick * 47.31));
  float star = smoothstep(size, 0.0, dist);
  star = star * star * star;

  // Physical stellar temperature distribution (O/B blue-white -> G yellow -> M red)
  float tempSel = fract(pick * 113.7);
  float starTemp = mix(2900.0, 16000.0, tempSel * tempSel);
  vec3 col = blackbodyLinear(starTemp);
  float mag = pow(max((pick - density) / (1.0 - density), 0.0), 1.8);
  return col * star * (0.4 + 2.4 * mag) * brightness;
}

/**
 * Universe A: Warm Gargantua-style Milky Way + Golden Carina Dust Nebula + Crisp Starfield
 */
vec3 sampleUniverseA(vec3 dir, float redshift) {
  vec3 d = normalize(dir);
  // Tilted galactic plane for rich cinematic composition
  vec3 gp = vec3(
    d.x * 0.92 - d.z * 0.39,
    d.y,
    d.x * 0.39 + d.z * 0.92
  );
  float band = exp(-abs(gp.z) * 5.8);
  float wideBand = exp(-abs(gp.z) * 2.1);

  float n1 = fbm4(gp * 3.1 + vec3(1.4, -2.1, 0.7));
  float n2 = fbm3(gp * 7.8 + vec3(n1 * 2.2));
  float dust = smoothstep(0.42, 0.76, fbm3(gp * 5.6 + vec3(4.2, -1.7, 2.9)));

  vec3 coreGlow = vec3(1.0, 0.74, 0.48) * pow(max(0.0, dot(gp, normalize(vec3(0.45, -0.78, 0.0)))), 5.0);
  vec3 neb = mix(vec3(0.035, 0.055, 0.13), vec3(0.42, 0.28, 0.19), n1) * wideBand * 0.55;
  neb += vec3(0.32, 0.22, 0.42) * smoothstep(0.45, 0.85, n2) * band * 0.42;
  neb += coreGlow * band * 0.75;
  neb *= (1.0 - 0.68 * dust * band);

  // Faint deep-space skyfloor
  vec3 bg = vec3(0.004, 0.006, 0.014) + neb * 0.65;

  // Multi-scale crisp stars (immune to stretching near black hole lensing!)
  vec3 stars = vec3(0.0);
  stars += starLayer(d, 58.0, 0.84, 1.35);
  stars += starLayer(d, 118.0, 0.87, 0.92);
  stars += starLayer(d, 210.0, 0.90, 0.58) * (0.6 + 0.8 * band);

  vec3 col = bg + stars;
  // Subtle gravitational frequency tint when far-lensed
  float gTint = clamp(redshift, 0.4, 2.0);
  col *= mix(vec3(1.25, 0.72, 0.48), vec3(0.78, 0.92, 1.25), smoothstep(0.65, 1.35, gTint));
  return col;
}

/**
 * Universe B (other side of Morris-Thorne Wormhole!): Cool Sapphire-Emerald Veil Nebula
 */
vec3 sampleUniverseB(vec3 dir) {
  vec3 d = normalize(dir);
  vec3 gp = vec3(
    d.x * 0.86 + d.z * 0.51,
    d.y,
    -d.x * 0.51 + d.z * 0.86
  );
  float band = exp(-abs(gp.z) * 4.2);
  float n1 = fbm4(gp * 2.8 + vec3(-3.2, 1.9, 2.1));
  float n2 = fbm3(gp * 6.5 + vec3(n1 * 2.6, 0.0, -1.3));
  float wisps = smoothstep(0.42, 0.82, n2);

  vec3 col = vec3(0.003, 0.010, 0.022);
  col += mix(vec3(0.04, 0.24, 0.38), vec3(0.09, 0.52, 0.46), n1) * band * 0.65;
  col += vec3(0.18, 0.56, 0.92) * wisps * band * 0.72;
  col += vec3(0.65, 0.25, 0.72) * smoothstep(0.55, 0.88, n1) * (1.0 - band) * 0.22;

  // Bright distant cyan-white giant nebula core on axis
  float giant = pow(max(0.0, dot(d, normalize(vec3(-0.72, 0.35, 0.25)))), 8.0);
  col += vec3(0.45, 0.82, 1.0) * giant * 0.85;

  col += starLayer(d, 52.0, 0.82, 1.45) * vec3(0.82, 0.95, 1.15);
  col += starLayer(d, 112.0, 0.86, 0.95);
  col += starLayer(d, 195.0, 0.89, 0.62);
  return col;
}
`;
