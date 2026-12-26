/**
 * HDR Post-Processing Pipeline Shaders for KERR-CHRONOS:
 * - Bright-pass bloom extraction
 * - Separable Gaussian blur pass (ping-pong pyramid)
 * - Final composite: multi-scale bloom + subtle anamorphic horizontal streak +
 *   ACES Filmic tone mapping + gentle vignette + micro-dither (zero banding!)
 */

export const BLOOM_EXTRACT_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform float uThreshold;

void main() {
  vec3 col = texture(uTex, vUv).rgb;
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  float knee = uThreshold * 0.5;
  float soft = clamp(lum - uThreshold + knee, 0.0, 2.0 * knee);
  soft = soft * soft / max(4.0 * knee, 1e-5);
  float contrib = max(soft, lum - uThreshold) / max(lum, 1e-5);
  fragColor = vec4(col * max(contrib, 0.0), 1.0);
}
`;

export const BLUR_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uTex;
uniform vec2 uDir; // (texelX * spread, 0) or (0, texelY * spread)

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  sum += texture(uTex, vUv + uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv - uDir * 1.384615).rgb * 0.316216;
  sum += texture(uTex, vUv + uDir * 3.230769).rgb * 0.070270;
  sum += texture(uTex, vUv - uDir * 3.230769).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uScene;
uniform sampler2D uBloomTight;
uniform sampler2D uBloomWide;
uniform float uBloomStrength;
uniform float uChroma;
uniform float uTime;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}

void main() {
  vec2 centered = vUv - 0.5;
  float r2 = dot(centered, centered);

  // Ultra-subtle optical chromatic aberration near edges
  vec2 offset = centered * r2 * uChroma * 0.012;
  vec3 scene = vec3(
    texture(uScene, vUv + offset).r,
    texture(uScene, vUv).g,
    texture(uScene, vUv - offset).b
  );

  vec3 bloomT = texture(uBloomTight, vUv).rgb;
  vec3 bloomW = texture(uBloomWide, vUv).rgb;

  // Anamorphic cinema horizontal flare sampled from wide bloom
  vec3 streak = vec3(0.0);
  for (int i = -3; i <= 3; i++) {
    streak += texture(uBloomWide, vUv + vec2(float(i) * 0.045, 0.0)).rgb;
  }
  streak *= (1.0 / 7.0) * vec3(0.75, 0.88, 1.15) * 0.22;

  vec3 col = scene + (bloomT * 0.65 + bloomW * 0.55 + streak) * uBloomStrength;

  // ACES Filmic tone mapping -> sRGB gamma
  col = acesFilm(col);
  col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

  // Subtle radial cinema vignette
  col *= smoothstep(0.95, 0.22, length(centered));

  // Interleaved gradient noise dither to prevent 8-bit banding in dark space
  col += (ign(gl_FragCoord.xy + fract(uTime) * 17.0) - 0.5) / 255.0;

  fragColor = vec4(col, 1.0);
}
`;
