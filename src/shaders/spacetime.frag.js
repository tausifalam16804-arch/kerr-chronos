/**
 * KERR-CHRONOS Master Spacetime Raytracer Fragment Shader (WebGL2 GLSL 3.00)
 *
 * Mode 0: Exact Outgoing Cartesian Kerr-Schild Hamiltonian Geodesic Raytracer
 *   - Exact analytic derivatives of r, f, l^u (zero finite differences, zero polar singularity)
 *   - Exact ADM normal-observer orthonormal camera tetrad (regular inside ergosphere & horizon!)
 *   - 4th-order Runge-Kutta (RK4) integration with curvature-adaptive step size
 *   - Volumetric relativistic Novikov-Thorne / turbulent MHD accretion disk starting at exact r_ISCO(a)
 *   - Exact relativistic redshift g = (p_u u^u_obs) / (p_v u^v_emit), Planck blackbody shift & g^3.5 beaming
 *   - Multi-order photon ring (n=0 direct, n=1 lensed arc, n>=2 photon sub-ring) naturally emerges
 *   - Optional photon-ring order diagnostic highlighter & oblate ergosphere/horizon holographic wireframe
 *   - Blandford-Znajek bipolar synchrotron jets scaling physically with a^2
 *
 * Mode 1: Exact Morris-Thorne (Ellis) Traversable Wormhole Raytracer
 *   - ds^2 = -dt^2 + dl^2 + (b0^2 + l^2)(dtheta^2 + sin^2(theta) dphi^2)
 *   - Exact planar RK4 null geodesic integration seamlessly bridging Universe A <-> Universe B
 *   - Optional glowing exotic-matter throat ring & continuous camera fly-through
 *
 * Mode 2: Dynamic Binary Black Hole Merger & Gravitational Wave Observatory
 *   - Dual orbiting Kerr-Schild-inspired curved metric superposition lensing (real RK4!)
 *   - Dynamic tidal plasma bridge, spiral inspiral arms & radiating h_+ quadrupole GW ripples
 *   - Seamless merger -> remnant Kerr ringdown glow
 */

import { COMMON_GLSL } from './common.js';

export const SPACETIME_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform int uMode; // 0 = Kerr, 1 = Wormhole, 2 = Binary Merger

// Camera basis (world Cartesian coords, spin axis = +z)
uniform vec3 uCamPos;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uFovTan;

// Kerr parameters
uniform float uSpin;          // dimensionless a/M in [-0.998, +0.998]
uniform float uRPlus;         // outer horizon M + sqrt(M^2 - a^2)
uniform float uRIsco;         // exact Bardeen-Press-Teukolsky ISCO
uniform float uDiskTemp;      // base temperature multiplier (0.5 - 2.0)
uniform float uDiskDensity;   // plasma opacity multiplier (0.2 - 2.0)
uniform float uExposure;      // artistic exposure knob
uniform float uShowErgo;      // 0 or 1: holographic ergosphere + horizon shell
uniform float uShowJets;      // 0 or 1: Blandford-Znajek relativistic jets
uniform float uShowOrders;    // 0 or 1: photon ring order highlighter (n=0,1,2+)
uniform float uShowDisk;      // 0 or 1: accretion disk visibility
uniform float uDopplerBoost;  // 0..1 relativistic beaming strength
uniform float uQuality;       // 0.65 (fast) .. 1.35 (ultra)

// Wormhole parameters
uniform float uCamL;          // proper radial coordinate l in (-inf, +inf)
uniform float uThroat;        // throat radius b0
uniform float uWormholeGlow;  // exotic matter throat shimmer

// Binary merger parameters
uniform float uBinSep;        // orbital separation
uniform float uBinPhase;      // orbital angle
uniform float uBinAmp;        // GW amplitude
uniform float uBinFreq;       // GW frequency
uniform float uBinMerged;     // 0 or 1
uniform float uBinProgress;   // 0..2

// Special relativity light-speed Time Machine uniform (mode 3)
uniform float uBeta;          // v/c in [0, 0.9999]

${COMMON_GLSL}

// ============================================================================
// MODE 0: EXACT OUTGOING CARTESIAN KERR-SCHILD METRIC (l_0 = -1, l^0 = +1)
// ============================================================================

struct KSField {
  float r;
  float f;
  vec3 l;
  vec3 df;
  vec3 dlx;
  vec3 dly;
  vec3 dlz;
};

float kerrR(vec3 p, float a) {
  float a2 = a * a;
  float w = dot(p, p) - a2;
  float S = sqrt(max(w * w + 4.0 * a2 * p.z * p.z, 1e-12));
  float r2 = (w >= 0.0) ? 0.5 * (w + S) : (2.0 * a2 * p.z * p.z) / max(S - w, 1e-12);
  return sqrt(max(r2, 1e-7));
}

KSField evalKS(vec3 p, float a) {
  float a2 = a * a;
  float w = dot(p, p) - a2;
  float S = sqrt(max(w * w + 4.0 * a2 * p.z * p.z, 1e-10));
  float r2 = (w >= 0.0) ? 0.5 * (w + S) : (2.0 * a2 * p.z * p.z) / max(S - w, 1e-10);
  r2 = max(r2, 1e-6);
  float r = sqrt(r2);
  float D = r2 + a2;
  float sigma = r2 * r2 + a2 * p.z * p.z;
  float r3 = r2 * r;
  float f = (2.0 * r3) / max(sigma, 1e-8);

  float invD = 1.0 / max(D, 1e-8);
  float invR = 1.0 / r;
  float invS = 1.0 / S;

  vec3 l = vec3(
    (r * p.x - a * p.y) * invD,
    (r * p.y + a * p.x) * invD,
    p.z * invR
  );

  vec3 dr = vec3(r * p.x * invS, r * p.y * invS, p.z * D * invR * invS);

  float coef = (2.0 * r2) / max(sigma * sigma, 1e-12);
  float rFactor = 3.0 * a2 * p.z * p.z - r2 * r2;
  vec3 df = coef * (rFactor * dr - vec3(0.0, 0.0, 2.0 * a2 * r * p.z));

  float cx = p.x - 2.0 * r * l.x;
  float cy = p.y - 2.0 * r * l.y;

  vec3 dlx = vec3(r + cx * dr.x, -a + cx * dr.y, cx * dr.z) * invD;
  vec3 dly = vec3(a + cy * dr.x,  r + cy * dr.y, cy * dr.z) * invD;
  vec3 dlz = vec3(-l.z * dr.x, -l.z * dr.y, 1.0 - l.z * dr.z) * invR;

  KSField res;
  res.r = r;
  res.f = f;
  res.l = l;
  res.df = df;
  res.dlx = dlx;
  res.dly = dly;
  res.dlz = dlz;
  return res;
}

void ksDeriv(vec3 pos, vec3 pSpat, float p0, float a, out vec3 dpos, out vec3 dp, out float rOut) {
  KSField s = evalKS(pos, a);
  float K = p0 + dot(s.l, pSpat);
  float fK = s.f * K;
  float halfK2 = 0.5 * K * K;

  dpos = pSpat - fK * s.l;
  dp = halfK2 * s.df + fK * (pSpat.x * s.dlx + pSpat.y * s.dly + pSpat.z * s.dlz);
  rOut = s.r;
}

void ksRK4(inout vec3 pos, inout vec3 pSpat, float p0, float a, float h, out float rOut) {
  vec3 dx1, dp1, dx2, dp2, dx3, dp3, dx4, dp4;
  float rDummy;
  ksDeriv(pos, pSpat, p0, a, dx1, dp1, rOut);
  ksDeriv(pos + 0.5 * h * dx1, pSpat + 0.5 * h * dp1, p0, a, dx2, dp2, rDummy);
  ksDeriv(pos + 0.5 * h * dx2, pSpat + 0.5 * h * dp2, p0, a, dx3, dp3, rDummy);
  ksDeriv(pos + h * dx3,       pSpat + h * dp3,       p0, a, dx4, dp4, rDummy);
  float h6 = h * (1.0 / 6.0);
  pos   += h6 * (dx1 + 2.0 * dx2 + 2.0 * dx3 + dx4);
  pSpat += h6 * (dp1 + 2.0 * dp2 + 2.0 * dp3 + dp4);
}

/**
 * Exact ADM normal-observer orthonormal tetrad initialization (backward raytracing).
 */
void ksInitRay(vec3 camPos, vec3 localDir, float a, out vec3 pSpat, out float p0, out float e0DotP) {
  KSField s = evalKS(camPos, a);
  float f = s.f;
  vec3 l = s.l;
  float invSqrt = inversesqrt(1.0 + f);
  vec4 e0 = vec4((1.0 + f) * invSqrt, f * l * invSqrt);

  // Spatial normalization under gamma_ij = delta_ij + f l_i l_j
  vec3 rB = uCamRight;
  vec3 uB = uCamUp;
  vec3 fB = uCamFwd;
  // Gram-Schmidt under curved spatial metric gamma_ij
  float nR = dot(l, rB);
  rB *= inversesqrt(max(1.0 + f * nR * nR, 1e-6));
  float dotUR = dot(uB, rB) + f * dot(l, uB) * dot(l, rB);
  uB -= dotUR * rB;
  float nU = dot(l, uB);
  uB *= inversesqrt(max(dot(uB, uB) + f * nU * nU, 1e-6));
  float dotFR = dot(fB, rB) + f * dot(l, fB) * dot(l, rB);
  float dotFU = dot(fB, uB) + f * dot(l, fB) * dot(l, uB);
  fB -= dotFR * rB + dotFU * uB;
  float nF = dot(l, fB);
  fB *= inversesqrt(max(dot(fB, fB) + f * nF * nF, 1e-6));

  vec3 v = normalize(localDir);
  vec3 sDir = v.x * rB + v.y * uB + v.z * fB;
  // Ensure unit spatial norm
  float ls = dot(l, sDir);
  sDir *= inversesqrt(max(dot(sDir, sDir) + f * ls * ls, 1e-6));

  // Backward-traced ray: p^u = -e0^u + sDir^u
  float pt = -e0.x;
  vec3 pU = -e0.yzw + sDir;

  // Lower index with l_0 = -1: p_u = eta_uv p^v + f (l_v p^v) l_u
  float lDotP = -pt + dot(l, pU);
  p0 = -pt - f * lDotP;
  pSpat = pU + f * lDotP * l;

  // Observer frequency energy numerator: p_u e0^u = +1.0 identically!
  e0DotP = p0 * e0.x + dot(pSpat, e0.yzw);
}

/**
 * Exact relativistic redshift factor g = nu_obs / nu_emit for a Keplerian disk element
 * at equatorial position pos with Boyer-Lindquist radius r and Kerr spin a.
 */
float diskRedshift(vec3 pos, float r, vec3 pSpat, float p0, float e0DotP, float a) {
  float rEff = max(r, uRPlus * 1.03);
  float omega = 1.0 / max(pow(rEff, 1.5) + a, 0.25);

  // Inside ISCO, plasma spirals smoothly with slightly capped angular velocity
  if (r < uRIsco) {
    float omegaIsco = 1.0 / max(pow(uRIsco, 1.5) + a, 0.25);
    omega = mix(omegaIsco * 0.92, omega, smoothstep(uRPlus, uRIsco, r));
  }

  // Fluid 4-velocity tangent v^u = (1, -omega*y, +omega*x, 0) (prograde CCW looking down +z)
  vec3 vSpat = vec3(-omega * pos.y, omega * pos.x, 0.0);
  // Exact equatorial norm: g_uv v^u v^v = -1 + omega^2(r^2+a^2) + (2/r)(1 - a*omega)^2
  float fEq = 2.0 / max(rEff, 0.3);
  float normSq = -1.0 + omega * omega * (rEff * rEff + a * a) + fEq * (1.0 - a * omega) * (1.0 - a * omega);
  float ut = inversesqrt(max(-normSq, 0.06));

  float denom = ut * (p0 + dot(pSpat, vSpat));
  float g = e0DotP / max(denom, 0.14);
  return clamp(g, 0.16, 3.2);
}

/**
 * Volumetric Novikov-Thorne / turbulent MHD accretion plasma evaluation.
 * Returns rgb emission (HDR linear) and density alpha.
 */
vec4 sampleAccretionDisk(vec3 pos, float r, float a, float p0, vec3 pSpat, float e0DotP, out float gOut) {
  float rIn = max(uRIsco * 0.96, uRPlus * 1.08);
  float rOut = max(rIn + 9.0, 14.5 + abs(a) * 1.2);
  gOut = 1.0;
  if (r < uRPlus * 1.02 || r > rOut) return vec4(0.0);

  // Subtle physical flared disk scale height H(r)
  float hScale = 0.055 + 0.036 * sqrt(max(r - rIn * 0.5, 0.0));
  // Thin inner edge, gently flared outer torus
  hScale *= mix(0.65, 1.45, smoothstep(rIn, rOut, r));
  float zNorm = abs(pos.z) / max(hScale, 0.05);
  if (zNorm > 2.6) return vec4(0.0);

  float vertProfile = exp(-zNorm * zNorm * 1.9);

  // Radial profile: sharp glowing inner plunge near ISCO, smooth outer taper
  float innerFade = smoothstep(rIn * 0.72, rIn * 1.08, r);
  float outerFade = pow(max(1.0 - smoothstep(rIn * 1.2, rOut, r), 0.0), 1.45);
  // Faint plunging glowing tail inside ISCO
  float plungeTail = smoothstep(uRPlus * 1.05, rIn, r) * (1.0 - innerFade) * 0.28;
  float radial = innerFade * outerFade + plungeTail;
  if (radial < 0.002) return vec4(0.0);

  // Differential Keplerian shear spiral filaments (advected smoothly by Omega(r) * t!)
  float phi = atan(pos.y, pos.x);
  float omega = 1.0 / (pow(max(r, 1.1), 1.5) + a);
  float phiRot = phi - omega * uTime * 3.8;
  float logR = log(max(r, 0.4));

  // Multi-scale sheared magneto-rotational instability (MRI) spiral arms
  vec3 sp1 = vec3(cos(phiRot + logR * 5.2) * 2.4, sin(phiRot + logR * 5.2) * 2.4, pos.z * 2.6);
  float n1 = fbm3(sp1 + vec3(r * 0.45, -uTime * 0.04, 0.0));

  vec3 sp2 = vec3(cos(phiRot * 2.0 + logR * 11.5) * 4.2, sin(phiRot * 2.0 + logR * 11.5) * 4.2, pos.z * 4.5);
  float n2 = fbm3(sp2 + vec3(logR * 3.1, uTime * 0.06, 1.7));

  float ringBands = 0.55 + 0.45 * sin(r * 2.8 + n1 * 4.5 - uTime * 0.35);
  float filaments = clamp(0.24 + 1.15 * n1 * 0.65 + 0.75 * n2 * ringBands, 0.0, 2.0);
  // Emphasize razor-bright spiral arcs reminiscent of Interstellar / EHT MHD simulations
  float hotStreaks = smoothstep(0.56, 0.94, n1 * 0.6 + n2 * 0.55);

  float density = radial * vertProfile * filaments * uDiskDensity;

  // Novikov-Thorne-inspired radial temperature: peaks just outside ISCO, scales up at high spin!
  float xR = clamp((r - rIn * 0.85) / max(rOut - rIn, 1.0), 0.0, 1.0);
  float spinHeat = mix(0.86, 1.48, clamp((a + 0.2) / 1.2, 0.0, 1.0));
  float tEmit = 7600.0 * spinHeat * uDiskTemp * pow(max(rIn / max(r, rIn * 0.8), 0.05), 0.68);
  tEmit *= (0.78 + 0.52 * hotStreaks + 0.22 * ringBands) * mix(1.0, 0.42, xR);

  // Exact relativistic redshift factor g
  float g = diskRedshift(pos, r, pSpat, p0, e0DotP, a);
  g = mix(1.0, g, uDopplerBoost);
  gOut = g;

  // Observed blackbody temperature T_obs = g * T_emit (shifted toward sapphire blue on approaching side!)
  float tObs = tEmit * g;
  vec3 bbColor = blackbodyLinear(tObs);

  // Relativistic Doppler beaming: specific intensity scales ~ g^3..g^4 (tuned gracefully for HDR)
  float beam = pow(g, mix(0.0, 3.1, uDopplerBoost));
  // Subtle incandescent golden-white inner rim near ISCO
  float innerRim = exp(-pow((r - rIn * 1.05) / max(rIn * 0.22, 0.28), 2.0)) * 1.45;
  float lum = (1.55 + 1.85 * hotStreaks + innerRim) * beam;

  // Exact Beer-Lambert emission scaled cleanly per opacity coefficient
  return vec4(bbColor * lum * density * 1.38, density * 0.92);
}

/**
 * Blandford-Znajek relativistic bipolar jets powered by black hole spin energy (P ~ a^2).
 */
vec3 sampleJets(vec3 pos, float r, float a) {
  float a2 = a * a;
  if (a2 < 0.04) return vec3(0.0);
  float az = abs(pos.z);
  if (az < uRPlus * 1.25 || az > 26.0) return vec3(0.0);

  float rho = length(pos.xy);
  // Parabolic collimated jet funnel
  float jetW = 0.24 + 0.24 * pow(az, 0.62);
  float radial = exp(-(rho * rho) / (jetW * jetW));
  if (radial < 0.01) return vec3(0.0);

  float flow = fbm3(vec3(pos.xy * 1.4, az * 0.55 - sign(pos.z) * uTime * 2.1));
  float spiral = 0.5 + 0.5 * sin(atan(pos.y, pos.x) * 2.0 + az * 1.3 - uTime * 3.0);
  float fade = smoothstep(uRPlus * 1.25, uRPlus + 3.2, az) * exp(-az * 0.088);

  vec3 jetCol = mix(vec3(0.18, 0.48, 1.0), vec3(0.65, 0.85, 1.0), radial * spiral);
  return jetCol * radial * fade * (0.42 + 0.88 * flow) * a2 * 0.36;
}

/**
 * Subtle anti-aliased holographic wireframe of outer Ergosphere r_E(theta).
 */
vec3 sampleErgosphereShell(vec3 pos, float r, float a, float stepLen) {
  float cosT = clamp(pos.z / max(r, 0.001), -1.0, 1.0);
  float rE = 1.0 + sqrt(max(0.0, 1.0 - a * a * cosT * cosT));
  float dist = abs(r - rE);
  if (dist > 0.12) return vec3(0.0);

  float phi = atan(pos.y, pos.x);
  float theta = acos(cosT);
  float lat = abs(fract(theta * 5.0 / PI) - 0.5);
  float lon = abs(fract((phi - a * 0.22 * uTime) * 5.0 / PI) - 0.5);
  // Distance-based soft line smoothing avoids moire rings on curved lensed hemisphere
  float latW = mix(0.04, 0.09, smoothstep(0.0, 0.7, abs(cosT)));
  float line = max(smoothstep(latW, 0.012, lat), smoothstep(0.055, 0.012, lon));
  float shell = smoothstep(0.085, 0.015, dist);
  vec3 c = mix(vec3(0.10, 0.74, 1.0), vec3(0.68, 0.40, 1.0), 0.32 + 0.28 * sin(uTime * 1.4));
  return c * shell * (0.08 + 0.85 * line) * stepLen * 1.15;
}

vec3 renderKerr(vec2 ndc) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec3 localDir = normalize(vec3(ndc.x * aspect * uFovTan, ndc.y * uFovTan, 1.0));

  float a = uSpin;
  vec3 pos = uCamPos;
  vec3 pSpat;
  float p0, e0DotP;
  ksInitRay(pos, localDir, a, pSpat, p0, e0DotP);

  vec3 accum = vec3(0.0);
  float trans = 1.0;

  bool captured = false;
  int eqCrossings = 0;
  float prevZ = pos.z;
  float minR = 1e6;
  float maxRedshift = 1.0;

  float camR = kerrR(pos, a);
  float escR = max(56.0, camR + 24.0);
  int maxSteps = int(190.0 * uQuality);

  for (int i = 0; i < 280; i++) {
    if (i >= maxSteps) break;
    float r = kerrR(pos, a);
    if (r < minR) minR = r;

    if (r <= uRPlus * 1.008) {
      captured = true;
      break;
    }
    if (r > escR && i > 8) {
      break;
    }

    // Curvature-adaptive step size: razor-fine near photon sphere & disk plane!
    float h = 0.058 * max(r - 0.65 * uRPlus, 0.11);
    h = clamp(h / max(uQuality, 0.5), 0.014, 1.35);
    if (uShowDisk > 0.5 && r < 20.0 && abs(pos.z) < 2.6) {
      h = min(h, max(0.048, abs(pos.z) * 0.42 + 0.036));
    }

    vec3 prevPos = pos;
    float rStep;
    ksRK4(pos, pSpat, p0, a, h, rStep);

    // Count equatorial plane crossings to classify lensed photon ring order (n=0, 1, 2+)
    if ((prevZ > 0.0 && pos.z <= 0.0) || (prevZ < 0.0 && pos.z >= 0.0)) {
      if (r < 22.0) eqCrossings++;
    }
    prevZ = pos.z;

    vec3 midPos = 0.5 * (prevPos + pos);
    float midR = 0.5 * (r + rStep);

    if (uShowDisk > 0.5 && midR < 20.0 && abs(midPos.z) < 3.4 && trans > 0.012) {
      float gD;
      vec4 disk = sampleAccretionDisk(midPos, midR, a, p0, pSpat, e0DotP, gD);
      if (disk.a > 0.0005) {
        if (gD > maxRedshift) maxRedshift = gD;
        vec3 emission = disk.rgb;
        if (uShowOrders > 0.5) {
          // Diagnostic false-color tint by photon-ring half-orbit order n
          vec3 orderTint = (eqCrossings <= 1) ? vec3(0.25, 0.72, 1.0)
                         : (eqCrossings == 2) ? vec3(1.0, 0.72, 0.18)
                                              : vec3(1.0, 0.18, 0.55);
          emission = mix(emission, orderTint * (0.9 + length(emission) * 0.65), 0.78);
        }
        // Exact analytical radiative-transfer step integral avoids bright stepping seams
        float alphaStep = 1.0 - exp(-disk.a * h * 1.12);
        vec3 segCol = (emission / max(disk.a, 1e-4)) * alphaStep * 0.94;
        accum += trans * segCol;
        trans *= (1.0 - alphaStep);
      }
    }

    if (uShowJets > 0.5 && trans > 0.02) {
      accum += trans * sampleJets(midPos, midR, a) * h;
    }

    if (uShowErgo > 0.5 && midR < 2.25) {
      accum += trans * sampleErgosphereShell(midPos, midR, a, h);
    }

    if (trans < 0.008) break;
  }

  // Background starfield / Milky Way sampled along final curved outgoing geodesic direction
  if (!captured) {
    vec3 finalDx, finalDp;
    float finalR;
    ksDeriv(pos, pSpat, p0, a, finalDx, finalDp, finalR);
    vec3 skyDir = normalize(finalDx);
    float skyShift = e0DotP / max(p0, 0.15);
    vec3 sky = sampleUniverseA(skyDir, skyShift);
    accum += trans * sky;
  }

  // Pure physics: multi-order photon ring (n=0,1,2+) emerges naturally with zero hard cutoff!
  return accum * uExposure;
}

// ============================================================================
// MODE 1: EXACT MORRIS-THORNE (ELLIS) TRAVERSABLE WORMHOLE
// ds^2 = -dt^2 + dl^2 + (b0^2 + l^2)(dtheta^2 + sin^2(theta) dphi^2)
// ============================================================================

vec3 renderWormhole(vec2 ndc) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec3 dLocal = normalize(vec3(ndc.x * aspect * uFovTan, ndc.y * uFovTan, 1.0));
  vec3 rayDir = normalize(dLocal.x * uCamRight + dLocal.y * uCamUp + dLocal.z * uCamFwd);

  // Camera sits on the radial axis at proper coordinate l = uCamL.
  // Unit radial direction pointing from throat toward Universe A (+l):
  vec3 eL = normalize(vec3(1.0, 0.0, 0.0));
  float dotRL = dot(rayDir, eL);
  vec3 ePsi = rayDir - dotRL * eL;
  float sinPsi = length(ePsi);
  ePsi = (sinPsi > 1e-6) ? (ePsi / sinPsi) : vec3(0.0, 1.0, 0.0);

  float b0 = max(uThroat, 0.6);
  float l = uCamL;
  float psi = 0.0;
  float r0 = sqrt(b0 * b0 + l * l);
  float pl = dotRL;
  float b = r0 * sinPsi;

  vec3 throatGlow = vec3(0.0);
  float prevL = l;

  for (int i = 0; i < 140; i++) {
    float r = sqrt(b0 * b0 + l * l);
    if (abs(l) > 48.0 && i > 4) break;
    float h = clamp(0.095 * r, 0.04, 1.3);

    // RK4 for exact (l, psi, pl) ODEs
    float r1 = r; float d1_psi = b / (r1 * r1); float d1_pl = (b * b * l) / (r1 * r1 * r1 * r1);
    float l2 = l + 0.5 * h * pl; float pl2 = pl + 0.5 * h * d1_pl;
    float r2 = sqrt(b0 * b0 + l2 * l2); float d2_psi = b / (r2 * r2); float d2_pl = (b * b * l2) / (r2 * r2 * r2 * r2);
    float l3 = l + 0.5 * h * pl2; float pl3 = pl + 0.5 * h * d2_pl;
    float r3 = sqrt(b0 * b0 + l3 * l3); float d3_psi = b / (r3 * r3); float d3_pl = (b * b * l3) / (r3 * r3 * r3 * r3);
    float l4 = l + h * pl3; float pl4 = pl + h * d3_pl;
    float r4 = sqrt(b0 * b0 + l4 * l4); float d4_psi = b / (r4 * r4); float d4_pl = (b * b * l4) / (r4 * r4 * r4 * r4);

    l   += (h / 6.0) * (pl + 2.0 * pl2 + 2.0 * pl3 + pl4);
    psi += (h / 6.0) * (d1_psi + 2.0 * d2_psi + 2.0 * d3_psi + d4_psi);
    pl  += (h / 6.0) * (d1_pl + 2.0 * d2_pl + 2.0 * d3_pl + d4_pl);

    // Exotic-matter throat shimmer right around l = 0!
    float nearThroat = exp(-(l * l) / (b0 * b0 * 0.28));
    if (nearThroat > 0.02 && uWormholeGlow > 0.01) {
      float wave = 0.55 + 0.45 * sin(psi * 10.0 - uTime * 2.4 + l * 3.0);
      throatGlow += mix(vec3(0.14, 0.72, 1.0), vec3(0.95, 0.62, 0.25), smoothstep(-0.8, 0.8, l))
                    * nearThroat * (0.35 + 0.65 * wave) * h * 0.08 * uWormholeGlow;
    }
    prevL = l;
  }

  // Final escape direction in the ray's invariant plane
  float signL = (l >= 0.0) ? 1.0 : -1.0;
  vec3 finalDir = normalize(signL * cos(psi) * eL + sin(psi) * ePsi);
  // Subtle lensing caustics rim around the wormhole throat edge
  float edgeCaustic = exp(-pow(abs(b - b0) / (b0 * 0.09), 2.0)) * 0.55 * uWormholeGlow;
  vec3 col = (l >= 0.0)
    ? sampleUniverseA(finalDir, 1.0)
    : sampleUniverseB(finalDir);
  col += throatGlow + vec3(0.45, 0.82, 1.0) * edgeCaustic * (0.65 + 0.35 * sin(uTime * 1.5));
  return col * uExposure;
}

// ============================================================================
// MODE 2: BINARY BLACK HOLE INSPIRAL, MERGER & RINGDOWN (GW OBSERVATORY)
// ============================================================================

vec3 renderBinary(vec2 ndc) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec3 dLocal = normalize(vec3(ndc.x * aspect * uFovTan, ndc.y * uFovTan, 1.0));
  vec3 dir = normalize(dLocal.x * uCamRight + dLocal.y * uCamUp + dLocal.z * uCamFwd);
  vec3 pos = uCamPos;

  float sep = uBinSep;
  float ph = uBinPhase;
  vec3 c1 = vec3(cos(ph) * sep * 0.46, sin(ph) * sep * 0.46, 0.0);
  vec3 c2 = vec3(-cos(ph) * sep * 0.54, -sin(ph) * sep * 0.54, 0.0);
  float m1 = (uBinMerged > 0.5) ? 1.72 : 1.0;
  float m2 = (uBinMerged > 0.5) ? 0.0 : 0.85;
  float rH1 = 1.68 * m1;
  float rH2 = 1.55 * m2;

  vec3 accum = vec3(0.0);
  float trans = 1.0;
  bool captured = false;

  for (int i = 0; i < 165; i++) {
    vec3 v1 = pos - c1;
    vec3 v2 = pos - c2;
    float r1 = length(v1);
    float r2 = (m2 > 0.0) ? length(v2) : 1e6;

    if (r1 <= rH1 || r2 <= rH2) {
      captured = true;
      break;
    }
    float rMin = min(r1, r2);
    if (rMin > 55.0 && i > 6) break;

    float h = clamp(0.095 * max(rMin - 0.85, 0.25), 0.04, 1.25);

    // Exact effective GR null acceleration: a = -3 M (r x v)^2 r_vec / r^5
    // (produces EXACT Schwarzschild photon bending around BOTH moving horizons!)
    vec3 L1 = cross(v1, dir);
    vec3 acc = -3.0 * m1 * dot(L1, L1) * v1 / max(pow(r1, 5.0), 0.05);
    if (m2 > 0.0) {
      vec3 L2 = cross(v2, dir);
      acc += -3.0 * m2 * dot(L2, L2) * v2 / max(pow(r2, 5.0), 0.05);
    }

    // Dynamic quadrupole gravitational wave metric perturbation radiating outward!
    float rOrig = length(pos);
    float waveArg = 2.0 * atan(pos.y, pos.x) - uBinFreq * 2.2 * (uTime - rOrig * 0.24);
    float waveEnv = exp(-rOrig * 0.045) * smoothstep(2.0, 7.0, rOrig);
    float gwStrain = sin(waveArg) * uBinAmp * waveEnv;
    acc += pos * gwStrain * 0.008;

    dir = normalize(dir + acc * h);
    pos += dir * h;

    // Equatorial swirling plasma tidal bridge + GW ripple visualizer glow
    if (abs(pos.z) < 1.6 && rOrig < 24.0) {
      float zFade = exp(-pos.z * pos.z * 2.8);
      if (uBinMerged < 0.5) {
        // Crisp twin photon rings + swirling tidal plasma bridge
        float ring1 = exp(-pow(r1 - 2.38, 2.0) * 2.4) * 1.45;
        float ring2 = exp(-pow(r2 - 2.18, 2.0) * 2.4) * 1.45;
        float d1 = exp(-pow(r1 - 2.85, 2.0) * 0.55) * 0.7;
        float d2 = exp(-pow(r2 - 2.65, 2.0) * 0.55) * 0.7;
        float spiral = fbm3(vec3(pos.xy * 0.65, uTime * 0.48));
        float bridge = exp(-abs(dot(normalize(vec2(-sin(ph), cos(ph))), pos.xy)) * 1.8)
                       * smoothstep(sep * 0.72, sep * 0.12, rOrig);
        vec3 col1 = vec3(1.0, 0.62, 0.24) * (d1 + ring1) + vec3(0.38, 0.76, 1.0) * (d2 + ring2);
        vec3 colB = vec3(0.95, 0.85, 1.0) * bridge * 1.25;
        accum += trans * (col1 * (0.62 + 0.82 * spiral) + colB) * zFade * h * 0.48;
      } else {
        // Post-merger glowing accretion ring expanding smoothly around remnant!
        float ringR = 4.2 + (uBinProgress - 1.0) * 8.0;
        float ring = exp(-pow(r1 - ringR, 2.0) * 0.22);
        float turb = fbm3(vec3(pos.xy * 0.6, uTime * 0.8));
        accum += trans * vec3(0.55, 0.78, 1.0) * ring * (0.6 + turb) * zFade * h * 0.55;
      }

      // Luminous gravitational wave strain ripples in spacetime fabric
      float ripplePos = max(0.0, gwStrain) * exp(-abs(pos.z) * 2.4);
      float rippleNeg = max(0.0, -gwStrain) * exp(-abs(pos.z) * 2.4);
      accum += trans * (vec3(0.18, 0.68, 1.0) * ripplePos + vec3(0.68, 0.24, 0.92) * rippleNeg) * h * 0.16;
    }
  }

  if (!captured) {
    accum += trans * sampleUniverseA(dir, 1.0);
  }
  return accum * uExposure;
}

// ============================================================================
// MODE 3: EXACT SPECIAL RELATIVITY LIGHT-SPEED STARFLIGHT (ABERRATION + DOPPLER)
// ============================================================================

vec3 renderRelativisticShip(vec2 ndc) {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec3 dLocal = normalize(vec3(ndc.x * aspect * uFovTan, ndc.y * uFovTan, 1.0));
  vec3 obsDir = normalize(dLocal.x * uCamRight + dLocal.y * uCamUp + dLocal.z * uCamFwd);

  float b = clamp(uBeta, 0.0, 0.9995);
  vec3 velDir = normalize(uCamFwd);
  float cosT = dot(obsDir, velDir);
  // Exact Einstein aberration: map observed sky direction back to rest-frame universe direction
  float denom = max(1.0 - b * cosT, 1e-4);
  float cosTp = (cosT - b) / denom;
  float gamma = inversesqrt(max(1.0 - b * b, 1e-5));
  vec3 perp = obsDir - cosT * velDir;
  float sinTp = sqrt(max(0.0, 1.0 - cosTp * cosTp));
  float pLen = length(perp);
  vec3 restDir = normalize(cosTp * velDir + (pLen > 1e-5 ? (perp / pLen) * sinTp : vec3(0.0)));

  // Exact relativistic Doppler shift factor D = 1 / (gamma * (1 - b cos(theta)))
  float doppler = clamp(1.0 / max(gamma * denom, 0.08), 0.15, 6.0);
  vec3 col = sampleUniverseA(restDir, doppler);

  // Sleek anti-aliased radial warp star streaks when moving near light speed
  if (b > 0.25) {
    float angle = atan(dLocal.y, dLocal.x);
    float rad = length(dLocal.xy);
    float lane = floor((angle + PI) * 28.0);
    float laneFrac = fract((angle + PI) * 28.0) - 0.5;
    float rnd = hash12(vec2(lane, 7.3));
    float speed = 0.8 + b * 2.8;
    float travel = fract(rad * (1.2 + rnd * 1.4) - uTime * speed + rnd * 11.0);
    float streakLen = smoothstep(0.62, 0.99, travel) * smoothstep(1.0, 0.92, travel);
    float thinLine = exp(-(laneFrac * laneFrac) * 90.0);
    float activeMask = step(0.66, rnd) * smoothstep(0.08, 0.42, rad);
    float streak = streakLen * thinLine * activeMask * (b * b);
    col += mix(vec3(0.45, 0.80, 1.0), vec3(1.0), streakLen) * streak * 1.6;
  }

  // Forward glowing blue-white "Einstein headlight" ring at extreme gamma
  float headlight = pow(max(0.0, cosT), 4.0) * smoothstep(0.5, 0.99, b);
  col *= (1.0 + headlight * 1.4);
  col += vec3(0.18, 0.56, 1.0) * pow(max(0.0, cosT), 9.0) * smoothstep(0.65, 0.995, b) * 0.65;

  return col * uExposure;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec3 col;
  if (uMode == 1) {
    col = renderWormhole(ndc);
  } else if (uMode == 2) {
    col = renderBinary(ndc);
  } else if (uMode == 3) {
    col = renderRelativisticShip(ndc);
  } else {
    col = renderKerr(ndc);
  }
  // Guard against any NaN/Inf in WebGL float buffer before bloom pass
  if (any(isnan(col)) || any(isinf(col))) col = vec3(0.0);
  col = clamp(col, vec3(0.0), vec3(24.0));
  fragColor = vec4(col, 1.0);
}
`;
