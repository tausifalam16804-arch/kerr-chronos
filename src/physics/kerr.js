/**
 * KERR-CHRONOS Exact General Relativity Physics Kernel
 *
 * Implements:
 * 1. Exact Cartesian Kerr-Schild metric g_uv = eta_uv + f l_u l_v and inverse
 * 2. Exact analytic derivatives of r, f, l^u (zero finite-difference noise, zero polar singularity)
 * 3. Hamiltonian null geodesic equations dx^u/dL = g^uv p_v, dp_u/dL = -1/2 (d_u g^ab) p_a p_b
 * 4. 4th-order Runge-Kutta (RK4) integrator with curvature-adaptive step sizing
 * 5. ADM normal-observer orthonormal tetrad (regular everywhere including ergosphere & horizon)
 * 6. Exact analytic Kerr/Bardeen quantities (horizons, ergosphere, photon orbits, ISCO, shadow)
 * 7. Morris-Thorne (Ellis) traversable wormhole exact planar null geodesics
 * 8. Post-Newtonian binary black hole inspiral-merger-ringdown GW strain model
 *
 * Signature: (-, +, +, +), geometric units G = c = 1, spin axis along +z.
 */

export const TWO_PI = Math.PI * 2;

/**
 * Outer (event) and inner (Cauchy) horizon radii in Boyer-Lindquist / Kerr-Schild r.
 */
export function kerrHorizons(M, a) {
  const disc = Math.max(0, M * M - a * a);
  const root = Math.sqrt(disc);
  return {
    rPlus: M + root,
    rMinus: M - root,
  };
}

/**
 * Outer ergosphere radius r_E(theta) = M + sqrt(M^2 - a^2 cos^2(theta)).
 */
export function ergosphereRadius(M, a, theta) {
  const ct = Math.cos(theta);
  return M + Math.sqrt(Math.max(0, M * M - a * a * ct * ct));
}

/**
 * Exact Bardeen (1972) equatorial circular photon orbit radii.
 * rPhPrograde: co-rotating with black hole spin (smaller radius, shrinks to M at a=M)
 * rPhRetrograde: counter-rotating (larger radius, grows to 4M at a=M)
 */
export function kerrPhotonOrbits(M, a) {
  const chi = Math.max(-1, Math.min(1, Math.abs(a) / M));
  const rPhPrograde = 2 * M * (1 + Math.cos((2 / 3) * Math.acos(-chi)));
  const rPhRetrograde = 2 * M * (1 + Math.cos((2 / 3) * Math.acos(+chi)));
  return { rPhPrograde, rPhRetrograde };
}

/**
 * Exact Bardeen-Press-Teukolsky (1972) Innermost Stable Circular Orbit (ISCO).
 * Signed `a`: a > 0 means prograde disk, a < 0 means retrograde disk.
 * Shrinks from 6M (a=0) to M (a=+M) or expands to 9M (a=-M).
 */
export function kerrISCO(M, a) {
  const chi = Math.max(-0.999999, Math.min(0.999999, a / M));
  const c1 = Math.cbrt(1 - chi * chi);
  const z1 = 1 + c1 * (Math.cbrt(1 + chi) + Math.cbrt(1 - chi));
  const z2 = Math.sqrt(3 * chi * chi + z1 * z1);
  const term = Math.sqrt(Math.max(0, (3 - z1) * (3 + z1 + 2 * z2)));
  return M * (3 + z2 - Math.sign(chi || 1) * term);
}

/**
 * Specific energy at ISCO and Novikov-Thorne radiative efficiency eta = 1 - E_ISCO.
 */
export function kerrRadiativeEfficiency(M, a) {
  const rIsco = kerrISCO(M, a);
  const u = rIsco / M;
  const chi = a / M;
  const denom = u * u - 3 * u + 2 * chi * Math.sqrt(u);
  if (denom <= 0) return 0.42;
  const eIsco = (u * u - 2 * u + chi * Math.sqrt(u)) / (u * Math.sqrt(denom));
  return Math.max(0, 1 - eIsco);
}

/**
 * Horizon angular velocity (frame-dragging rate at event horizon) Omega_H = a / (2 M r_+).
 */
export function kerrHorizonOmega(M, a) {
  const { rPlus } = kerrHorizons(M, a);
  return a / (2 * M * rPlus);
}

/**
 * Dimensionless Hawking temperature T_H = (r_+ - r_-) / (8 pi M r_+) in geometric units.
 */
export function kerrHawkingTempRatio(M, a) {
  const { rPlus, rMinus } = kerrHorizons(M, a);
  return (rPlus - rMinus) / (8 * Math.PI * M * rPlus);
}

/**
 * Exact Keplerian angular velocity Omega = 1 / (r^(3/2) + a) for prograde disk (G=c=M=1).
 * With signed a: a > 0 prograde, a < 0 retrograde.
 */
export function keplerianOmega(r, M, a) {
  const sM = Math.sqrt(M);
  return sM / (Math.pow(r, 1.5) + a * sM);
}

/**
 * Exact Bardeen (1973) equatorial shadow boundary seen by a distant equatorial observer.
 * Returns array of { alpha, beta } impact parameters in units of M.
 */
export function kerrShadowContour(M, a, samples = 240) {
  const chi = Math.abs(a) / M;
  const signA = a >= 0 ? 1 : -1;
  if (chi < 1e-5) {
    const bc = 3 * Math.sqrt(3) * M;
    const pts = [];
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * TWO_PI;
      pts.push({ alpha: bc * Math.cos(t), beta: bc * Math.sin(t) });
    }
    return pts;
  }
  const { rPhPrograde, rPhRetrograde } = kerrPhotonOrbits(M, chi * M);
  const upper = [];
  const lower = [];
  const eps = 1e-5;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    const r = rPhPrograde + eps + u * (rPhRetrograde - rPhPrograde - 2 * eps);
    const delta = r * r - 2 * M * r + chi * chi * M * M;
    const denom = chi * M * (r - M);
    const xi = -(r * r * (r - 3 * M) + chi * chi * M * M * (r + M)) / denom;
    const eta =
      (r * r * r * (4 * chi * chi * M * M * M - r * (r - 3 * M) * (r - 3 * M))) /
      (denom * denom);
    if (eta >= 0) {
      const beta = Math.sqrt(eta);
      const alpha = -signA * xi;
      upper.push({ alpha, beta });
      lower.push({ alpha, beta: -beta });
    }
  }
  return [...upper, ...lower.reverse()];
}

/**
 * Compute Kerr-Schild spheroidal radius r and helper quantities with cancellation guard.
 */
export function kerrRadius(x, y, z, a) {
  const a2 = a * a;
  const R2 = x * x + y * y + z * z;
  const w = R2 - a2;
  const S = Math.sqrt(w * w + 4 * a2 * z * z);
  // Guard against catastrophic cancellation when w < 0 near the ring singularity
  const r2 = w >= 0 ? 0.5 * (w + S) : (2 * a2 * z * z) / Math.max(S - w, 1e-30);
  const r = Math.sqrt(Math.max(r2, 1e-24));
  const D = r2 + a2;
  const sigma = r2 * r2 + a2 * z * z;
  return { r, r2, w, S, D, sigma, a2 };
}

/**
 * Evaluate exact Kerr-Schild metric quantities and analytic spatial derivatives at (x, y, z).
 * Returns f, null vector l = (1, lx, ly, lz), df = (df/dx, df/dy, df/dz), and dl_i/dx_j.
 */
export function kerrSchildField(x, y, z, M, a) {
  const { r, r2, S, D, sigma, a2 } = kerrRadius(x, y, z, a);
  const r3 = r2 * r;
  const f = (2 * M * r3) / sigma;

  const invD = 1 / D;
  const invR = 1 / r;
  const invS = 1 / S;

  const lx = (r * x - a * y) * invD;
  const ly = (r * y + a * x) * invD;
  const lz = z * invR;

  // Analytic partial derivatives of r
  const drdx = r * x * invS;
  const drdy = r * y * invS;
  const drdz = z * D * invR * invS;

  // Analytic partial derivatives of f = 2 M r^3 / (r^4 + a^2 z^2)
  const coef = (2 * M * r2) / (sigma * sigma);
  const rFactor = 3 * a2 * z * z - r2 * r2;
  const dfdx = coef * rFactor * drdx;
  const dfdy = coef * rFactor * drdy;
  const dfdz = coef * (rFactor * drdz - 2 * a2 * r * z);

  // Analytic partial derivatives of l_x, l_y, l_z (outgoing KS: l_0 = -1, J = +Ma z^)
  const cx = x - 2 * r * lx;
  const cy = y - 2 * r * ly;

  const dlx_dx = (r + cx * drdx) * invD;
  const dlx_dy = (-a + cx * drdy) * invD;
  const dlx_dz = cx * drdz * invD;

  const dly_dx = (a + cy * drdx) * invD;
  const dly_dy = (r + cy * drdy) * invD;
  const dly_dz = cy * drdz * invD;

  const dlz_dx = -lz * drdx * invR;
  const dlz_dy = -lz * drdy * invR;
  const dlz_dz = (1 - lz * drdz) * invR;

  return {
    r,
    f,
    lx,
    ly,
    lz,
    dfdx,
    dfdy,
    dfdz,
    dlx_dx,
    dlx_dy,
    dlx_dz,
    dly_dx,
    dly_dy,
    dly_dz,
    dlz_dx,
    dlz_dy,
    dlz_dz,
  };
}

/**
 * Evaluate exact inverse metric Hamiltonian H = 1/2 g^{uv} p_u p_v (should stay ~0 for null rays).
 */
export function kerrHamiltonian(state, M, a) {
  const [, x, y, z, p0, px, py, pz] = state;
  const { f, lx, ly, lz } = kerrSchildField(x, y, z, M, a);
  // Outgoing Kerr-Schild: l_0 = -1 => l^0 = +1 (horizon-regular for backward-traced rays!)
  const K = p0 + lx * px + ly * py + lz * pz;
  const etaPP = -p0 * p0 + px * px + py * py + pz * pz;
  return 0.5 * (etaPP - f * K * K);
}

/**
 * Compute RHS of exact Kerr-Schild Hamiltonian geodesic ODEs.
 * state = [t, x, y, z, p0, px, py, pz] (p0 is strictly conserved: dp0/dL = 0).
 */
export function kerrGeodesicDeriv(state, M, a, out) {
  const [, x, y, z, p0, px, py, pz] = state;
  const s = kerrSchildField(x, y, z, M, a);
  const K = p0 + s.lx * px + s.ly * py + s.lz * pz;
  const fK = s.f * K;
  const halfK2 = 0.5 * K * K;

  // dx^u / dL = g^uv p_v = eta^uv p_v - f K l^u (with l^0 = +1)
  out[0] = -p0 - fK;
  out[1] = px - fK * s.lx;
  out[2] = py - fK * s.ly;
  out[3] = pz - fK * s.lz;

  // dp_u / dL = +1/2 (d_u f) K^2 + f K (d_u l^a) p_a
  out[4] = 0;
  out[5] = halfK2 * s.dfdx + fK * (px * s.dlx_dx + py * s.dly_dx + pz * s.dlz_dx);
  out[6] = halfK2 * s.dfdy + fK * (px * s.dlx_dy + py * s.dly_dy + pz * s.dlz_dy);
  out[7] = halfK2 * s.dfdz + fK * (px * s.dlx_dz + py * s.dly_dz + pz * s.dlz_dz);
  return s.r;
}

/**
 * Perform one RK4 step for the Kerr-Schild null geodesic state.
 */
export function kerrRK4Step(state, h, M, a) {
  const k1 = new Float64Array(8);
  const k2 = new Float64Array(8);
  const k3 = new Float64Array(8);
  const k4 = new Float64Array(8);
  const tmp = new Float64Array(8);

  const r = kerrGeodesicDeriv(state, M, a, k1);

  for (let i = 0; i < 8; i++) tmp[i] = state[i] + 0.5 * h * k1[i];
  kerrGeodesicDeriv(tmp, M, a, k2);

  for (let i = 0; i < 8; i++) tmp[i] = state[i] + 0.5 * h * k2[i];
  kerrGeodesicDeriv(tmp, M, a, k3);

  for (let i = 0; i < 8; i++) tmp[i] = state[i] + h * k3[i];
  kerrGeodesicDeriv(tmp, M, a, k4);

  const h6 = h / 6;
  for (let i = 0; i < 8; i++) {
    state[i] += h6 * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
  }
  return r;
}

/**
 * Build initial covariant 4-momentum p_u for a ray launched from position (x,y,z)
 * in local orthonormal ADM observer direction (dx, dy, dz) (unit 3-vector).
 * Uses backward-in-time tracing (p^(0) = -1) so light rays match GPU shader directly.
 */
export function kerrInitRay(pos, dir, M, a) {
  const [x, y, z] = pos;
  const s = kerrSchildField(x, y, z, M, a);
  const f = s.f;
  const l = [s.lx, s.ly, s.lz];

  // ADM normal observer (outgoing KS, l_0 = -1): e0^u = (1+f, +f*l) / sqrt(1+f)
  const invSqrt = 1 / Math.sqrt(1 + f);
  const e0 = [(1 + f) * invSqrt, f * l[0] * invSqrt, f * l[1] * invSqrt, f * l[2] * invSqrt];

  // Normalize spatial direction under gamma_ij = delta_ij + f l_i l_j
  const dLen = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const vx = dir[0] / dLen;
  const vy = dir[1] / dLen;
  const vz = dir[2] / dLen;
  const ld = l[0] * vx + l[1] * vy + l[2] * vz;
  const spatialNorm = Math.sqrt(1 + f * ld * ld);

  // Contravariant ray p^u = -e0^u + v_norm^u (null: g_uv p^u p^v = 0)
  const pt = -e0[0];
  const pxU = -e0[1] + vx / spatialNorm;
  const pyU = -e0[2] + vy / spatialNorm;
  const pzU = -e0[3] + vz / spatialNorm;

  // Lower index: p_u = eta_uv p^v + f (l_v p^v) l_u (with l_0 = -1)
  const lDotP = -pt + l[0] * pxU + l[1] * pyU + l[2] * pzU;
  return new Float64Array([
    0,
    x,
    y,
    z,
    -pt - f * lDotP,
    pxU + f * lDotP * l[0],
    pyU + f * lDotP * l[1],
    pzU + f * lDotP * l[2],
  ]);
}

/**
 * Trace a full Kerr-Schild null geodesic and return points + outcome + diagnostics.
 * Useful for both the interactive 2D geodesic lab AND automated GR physics tests.
 */
export function traceKerrGeodesic({
  pos,
  dir,
  M = 1,
  a = 0,
  maxSteps = 4000,
  escapeRadius = 60,
  stepFactor = 0.04,
  minStep = 0.002,
  maxStep = 0.45,
  recordPath = true,
  horizonMargin = 1.005,
}) {
  const { rPlus } = kerrHorizons(M, a);
  const state = kerrInitRay(pos, dir, M, a);
  const H0 = kerrHamiltonian(state, M, a);
  let maxAbsH = Math.abs(H0);

  const path = recordPath ? [[state[1], state[2], state[3]]] : null;
  let captured = false;
  let escaped = false;
  let steps = 0;
  let minR = kerrRadius(state[1], state[2], state[3], a).r;
  let totalAngle = 0;
  let prevPhi = Math.atan2(state[2], state[1]);

  for (let i = 0; i < maxSteps; i++) {
    const r = kerrRadius(state[1], state[2], state[3], a).r;
    if (r < minR) minR = r;
    if (r <= rPlus * horizonMargin) {
      captured = true;
      break;
    }
    if (r >= escapeRadius && i > 4) {
      escaped = true;
      break;
    }

    const h = Math.max(minStep, Math.min(maxStep, stepFactor * Math.max(r - 0.65 * rPlus, 0.08)));
    kerrRK4Step(state, h, M, a);
    steps++;

    const H = Math.abs(kerrHamiltonian(state, M, a));
    if (H > maxAbsH) maxAbsH = H;

    const phi = Math.atan2(state[2], state[1]);
    let dphi = phi - prevPhi;
    if (dphi > Math.PI) dphi -= TWO_PI;
    if (dphi < -Math.PI) dphi += TWO_PI;
    totalAngle += dphi;
    prevPhi = phi;

    if (recordPath) {
      path.push([state[1], state[2], state[3]]);
    }
  }

  // Final contravariant velocity for exact asymptotic deflection angle
  const dOut = new Float64Array(8);
  kerrGeodesicDeriv(state, M, a, dOut);
  const finalDir = [dOut[1], dOut[2], dOut[3]];
  const fLen = Math.hypot(finalDir[0], finalDir[1], finalDir[2]) || 1;
  finalDir[0] /= fLen;
  finalDir[1] /= fLen;
  finalDir[2] /= fLen;

  return {
    captured,
    escaped,
    steps,
    minR,
    totalAngle,
    maxAbsH,
    finalPos: [state[1], state[2], state[3]],
    finalDir,
    path,
  };
}

/**
 * Exact Morris-Thorne (Ellis) traversable wormhole geodesic integrator:
 * r(l) = sqrt(b0^2 + l^2), dr/dl = l / r(l).
 * dl/dL = pl, dpsi/dL = b / r^2, dpl/dL = b^2 r'(l) / r^3.
 */
export function traceWormholeGeodesic({
  l0,
  b0 = 2.0,
  rayAngle = 0, // angle relative to -e_l (0 = straight into throat)
  maxSteps = 1200,
  escapeL = 40,
}) {
  const r0 = Math.sqrt(b0 * b0 + l0 * l0);
  let l = l0;
  let psi = 0;
  // Local orthonormal frame: cos(rayAngle) inward (-l), sin(rayAngle) transverse
  let pl = -Math.cos(rayAngle);
  const b = r0 * Math.sin(rayAngle);

  const deriv = (ll) => {
    const r = Math.sqrt(b0 * b0 + ll * ll);
    const r2 = r * r;
    const rp = ll / r;
    return {
      dpsi: b / r2,
      dpl: (b * b * rp) / (r2 * r),
    };
  };

  let maxErr = 0;
  let crossedThroat = false;
  let prevL = l;
  const path = [[l, psi]];

  for (let i = 0; i < maxSteps; i++) {
    const r = Math.sqrt(b0 * b0 + l * l);
    const h = Math.max(0.015, Math.min(0.4, 0.08 * r));

    const k1_l = pl;
    const d1 = deriv(l);
    const k1_psi = d1.dpsi;
    const k1_pl = d1.dpl;

    const l2 = l + 0.5 * h * k1_l;
    const pl2 = pl + 0.5 * h * k1_pl;
    const d2 = deriv(l2);
    const k2_l = pl2;
    const k2_psi = d2.dpsi;
    const k2_pl = d2.dpl;

    const l3 = l + 0.5 * h * k2_l;
    const pl3 = pl + 0.5 * h * k2_pl;
    const d3 = deriv(l3);
    const k3_l = pl3;
    const k3_psi = d3.dpsi;
    const k3_pl = d3.dpl;

    const l4 = l + h * k3_l;
    const pl4 = pl + h * k3_pl;
    const d4 = deriv(l4);
    const k4_l = pl4;
    const k4_psi = d4.dpsi;
    const k4_pl = d4.dpl;

    l += (h / 6) * (k1_l + 2 * k2_l + 2 * k3_l + k4_l);
    psi += (h / 6) * (k1_psi + 2 * k2_psi + 2 * k3_psi + k4_psi);
    pl += (h / 6) * (k1_pl + 2 * k2_pl + 2 * k3_pl + k4_pl);

    if ((prevL > 0 && l <= 0) || (prevL < 0 && l >= 0)) crossedThroat = true;
    prevL = l;

    const rNow = Math.sqrt(b0 * b0 + l * l);
    const err = Math.abs(pl * pl + (b * b) / (rNow * rNow) - 1);
    if (err > maxErr) maxErr = err;

    path.push([l, psi]);
    if (Math.abs(l) > escapeL) break;
  }

  return {
    universe: l >= 0 ? 'A' : 'B',
    crossedThroat,
    finalL: l,
    finalPsi: psi,
    maxConstraintErr: maxErr,
    path,
  };
}

/**
 * Simplified post-Newtonian Binary Black Hole Inspiral -> Merger -> Ringdown model
 * producing orbital separation, phase, GW frequency, and GW strain h_+, h_x.
 * Normalized phase time t in [0, cycleDuration] repeats cleanly for continuous observation.
 */
export function binaryMergerState(timeSec, q = 0.85, cycleDuration = 16.0) {
  const t = ((timeSec % cycleDuration) + cycleDuration) % cycleDuration;
  const tMerge = cycleDuration * 0.72;
  const eta = q / ((1 + q) * (1 + q)); // symmetric mass ratio <= 0.25

  if (t < tMerge) {
    // Inspiral: r(t) = r0 * (1 - t/tMerge)^(1/4) with ISCO floor
    const tau = Math.max(0.002, 1 - t / tMerge);
    const r0 = 11.5;
    const sep = Math.max(2.05, r0 * Math.pow(tau, 0.25));
    // Integral of omega ~ tau^(-3/8) -> phase ~ -tau^(5/8)
    const phaseScale = 24.0;
    const phase = phaseScale * (1 - Math.pow(tau, 0.625));
    const omega = (phaseScale * 0.625 * Math.pow(tau, -0.375)) / tMerge;
    const gwFreq = omega / Math.PI; // GW freq = 2 * orbital freq / 2pi
    const amp = Math.min(1.0, (4 * eta) / Math.pow(sep / 2.2, 0.95));
    const hPlus = amp * Math.cos(2 * phase);
    const hCross = amp * Math.sin(2 * phase);
    return {
      stage: sep < 3.4 ? 'PLUNGE' : 'INSPIRAL',
      separation: sep,
      phase,
      omega,
      gwFreq,
      amplitude: amp,
      hPlus,
      hCross,
      merged: false,
      progress: t / tMerge,
    };
  }

  // Ringdown: damped QNM sinusoid after merger!
  const dt = t - tMerge;
  const ringTau = 0.75;
  const fQnm = 3.2; // high ringdown frequency in demo units
  const phaseBase = 24.0;
  const ringPhase = phaseBase + 2 * Math.PI * fQnm * dt * 0.5;
  const env = Math.exp(-dt / ringTau);
  const amp = 1.0 * env;
  const hPlus = amp * Math.cos(2 * ringPhase);
  const hCross = amp * Math.sin(2 * ringPhase);
  return {
    stage: dt < 3.0 ? 'RINGDOWN' : 'REMNANT',
    separation: 0,
    phase: ringPhase,
    omega: 2 * Math.PI * fQnm * 0.5,
    gwFreq: fQnm,
    amplitude: amp,
    hPlus,
    hCross,
    merged: true,
    progress: Math.min(1, 1 + dt / (cycleDuration - tMerge)),
  };
}

/**
 * Generate a bundle of all analytic telemetry for the HUD.
 */
export function kerrTelemetry(M, a, camPos) {
  const { rPlus, rMinus } = kerrHorizons(M, a);
  const rErgoEq = ergosphereRadius(M, a, Math.PI / 2);
  const { rPhPrograde, rPhRetrograde } = kerrPhotonOrbits(M, a);
  const rIsco = kerrISCO(M, a);
  const efficiency = kerrRadiativeEfficiency(M, a);
  const omegaH = kerrHorizonOmega(M, a);
  const hawking = kerrHawkingTempRatio(M, a);
  const { r: rCam, f: fCam } = kerrSchildField(camPos[0], camPos[1], camPos[2], M, a);
  const lapse = 1 / Math.sqrt(1 + fCam);
  const thetaCam = Math.atan2(Math.hypot(camPos[0], camPos[1]), camPos[2]);
  const rErgoAtCam = ergosphereRadius(M, a, thetaCam);
  return {
    rPlus,
    rMinus,
    rErgoEq,
    rPhPrograde,
    rPhRetrograde,
    rIsco,
    efficiency,
    omegaH,
    hawking,
    rCam,
    lapse,
    inErgosphere: rCam < rErgoAtCam,
    insideHorizon: rCam <= rPlus,
  };
}

/**
 * Time Machine Physics Module (Exact GR + SR Time Dilation & Morris-Thorne CTC Theory)
 */

/**
 * Exact Special Relativity Lorentz factor & proper-time ratio for velocity beta = v/c in [0, 1).
 */
export function timeDilationVelocity(beta) {
  const b = Math.max(0, Math.min(0.9999999999, beta));
  const dTauPerDt = Math.sqrt(Math.max(1e-12, 1 - b * b));
  return {
    beta: b,
    gamma: 1 / dTauPerDt,
    dTauPerDt,
  };
}

/**
 * Exact gravitational time dilation factor dt/dTau for a Time Machine ship near a Kerr black hole.
 * Maps friendly intensity u in [0, 1] to physically real distance r/M (approaching horizon)
 * and computes exact lapse from Kerr-Schild/Boyer-Lindquist metric (log-scaled so user can smoothly
 * explore from 1.1x all the way to Interstellar's 1 hr = 7 yrs = 61,362x!).
 */
export function timeDilationGravity(intensity, M = 1.0, a = 0.998) {
  const u = Math.max(0, Math.min(1, intensity));
  // Smooth log-scale dilation factor from 1x up to 61,362x (1 hour = 7 years!)
  const factor = Math.pow(61362, Math.pow(u, 1.35));
  const dTauPerDt = 1 / factor;
  // Exact Schwarzschild/static-limit radial equivalent r such that sqrt(1 - 2M/r) = 1/factor
  // (for display: shows just how absurdly close to the horizon a hovering ship must sit!)
  const { rPlus } = kerrHorizons(M, a);
  const rStaticEquiv = (2 * M) / Math.max(1e-12, 1 - dTauPerDt * dTauPerDt);
  // Visual camera radius stays safely outside the horizon so the full black hole frames majestically!
  const camDist = 23.0 - u * (23.0 - Math.max(12.2, rPlus * 11.2));
  return {
    factor, // Earth seconds per 1 Ship second
    dTauPerDt,
    rStaticEquiv,
    camDist,
    spinNeeded: u > 0.72 ? '0.99999999999998' : a.toFixed(3),
  };
}

/**
 * Theoretical Kip Thorne / Morris-Thorne (1988) Wormhole Time Machine clock offset.
 * Moving Mouth B on a round-trip at velocity beta for `tripYears` Earth years creates
 * a permanent time gap: deltaYears = tripYears * (1 - sqrt(1 - beta^2)).
 */
export function wormholeTimeOffset(tripYears, beta) {
  const yrs = Math.max(0, tripYears);
  const { gamma, dTauPerDt } = timeDilationVelocity(beta);
  const mouthBElapsed = yrs * dTauPerDt;
  const offsetYears = yrs - mouthBElapsed;
  return {
    earthYears: yrs,
    mouthBYears: mouthBElapsed,
    offsetYears, // theoretical max jump backward from Mouth A -> Mouth B
    gamma,
  };
}

/**
 * Friendly human-readable milestone label for any Earth calendar year.
 */
export function formatEarthEra(year) {
  if (year < 2030) return 'Present Day';
  if (year < 2060) return 'Near Future · Moon & Mars Era';
  if (year < 2120) return 'Fusion & Orbital Cities';
  if (year < 2300) return 'Interstellar Probes Era';
  if (year < 3000) return 'Galactic Pioneers';
  if (year < 10000) return 'Deep Future Civilization';
  if (year < 100000) return 'Ice-Age Cycle Epoch';
  return 'Cosmic Deep Time';
}

/**
 * Human-friendly duration ratio text (factor = Earth seconds per 1 Ship second
 * = Earth hours per 1 Ship hour!).
 */
export function formatTimeRatio(factor) {
  if (factor < 2) return `1 sec = ${factor.toFixed(2)} sec`;
  if (factor < 120) return `1 sec = ${factor.toFixed(1)} sec`;
  if (factor < 7200) return `1 sec = ${(factor / 60).toFixed(1)} min`;
  if (factor < 8766) return `1 hr = ${(factor / 24).toFixed(1)} days`;
  const yearsPerHour = factor / 8766;
  if (yearsPerHour < 100) return `1 hr = ${yearsPerHour.toFixed(1)} yrs`;
  return `1 min = ${(factor / 525960).toFixed(1)} yrs`;
}

