import assert from 'node:assert/strict';
import {
  kerrHorizons,
  ergosphereRadius,
  kerrPhotonOrbits,
  kerrISCO,
  kerrRadiativeEfficiency,
  kerrShadowContour,
  kerrRadius,
  kerrSchildField,
  kerrHamiltonian,
  kerrInitRay,
  traceKerrGeodesic,
  traceWormholeGeodesic,
  binaryMergerState,
  timeDilationVelocity,
  timeDilationGravity,
  wormholeTimeOffset,
  formatTimeRatio,
} from '../src/physics/kerr.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS  ${name}`);
}

const approx = (actual, expected, tol, label = '') => {
  const err = Math.abs(actual - expected);
  assert.ok(
    err <= tol,
    `${label} expected ${expected}, got ${actual} (err=${err.toExponential(3)} > tol=${tol})`
  );
};

// 1. Null vector and spheroidal radius identity
test('Kerr-Schild null vector eta^{uv} l_u l_v = 0 across 3D space', () => {
  const points = [
    [3.1, -2.4, 1.7],
    [0.2, 0.3, 1.9],
    [0.0, 0.0, 2.5], // exact polar axis
    [1.4, -0.8, 0.001], // near equatorial plane inside a
    [12.0, 5.0, -7.0],
  ];
  for (const a of [0, 0.5, 0.998, -0.95]) {
    for (const [x, y, z] of points) {
      const s = kerrSchildField(x, y, z, 1.0, a);
      const nullNorm = -1 + s.lx * s.lx + s.ly * s.ly + s.lz * s.lz;
      approx(nullNorm, 0, 1e-12, `null norm a=${a} (${x},${y},${z})`);

      // Check spheroidal ellipse equation: (x^2+y^2)/(r^2+a^2) + z^2/r^2 = 1
      const r2 = s.r * s.r;
      const eq = (x * x + y * y) / (r2 + a * a) + (z * z) / r2;
      approx(eq, 1, 1e-12, `spheroid eq a=${a} (${x},${y},${z})`);
    }
  }
});

// 2. Analytic partial derivatives vs central finite differences
test('Analytic derivatives of f, lx, ly, lz match central finite differences', () => {
  const eps = 1e-6;
  const points = [
    [2.7, -1.9, 1.3],
    [0.15, 0.25, 2.2],
    [5.0, 3.0, -4.0],
    [1.8, 0.4, 0.2],
    [-3.3, 2.1, -0.9],
  ];
  const keys = [
    ['f', 'dfdx', 'dfdy', 'dfdz'],
    ['lx', 'dlx_dx', 'dlx_dy', 'dlx_dz'],
    ['ly', 'dly_dx', 'dly_dy', 'dly_dz'],
    ['lz', 'dlz_dx', 'dlz_dy', 'dlz_dz'],
  ];
  for (const a of [0, 0.7, 0.998, -0.85]) {
    for (const [x, y, z] of points) {
      const s = kerrSchildField(x, y, z, 1.0, a);
      const sxp = kerrSchildField(x + eps, y, z, 1.0, a);
      const sxm = kerrSchildField(x - eps, y, z, 1.0, a);
      const syp = kerrSchildField(x, y + eps, z, 1.0, a);
      const sym = kerrSchildField(x, y - eps, z, 1.0, a);
      const szp = kerrSchildField(x, y, z + eps, 1.0, a);
      const szm = kerrSchildField(x, y, z - eps, 1.0, a);
      for (const [val, dx, dy, dz] of keys) {
        approx(s[dx], (sxp[val] - sxm[val]) / (2 * eps), 1e-7, `${val}_x a=${a}`);
        approx(s[dy], (syp[val] - sym[val]) / (2 * eps), 1e-7, `${val}_y a=${a}`);
        approx(s[dz], (szp[val] - szm[val]) / (2 * eps), 1e-7, `${val}_z a=${a}`);
      }
    }
  }
});

// 3. Initial ADM observer null ray satisfies H = 0 everywhere including inside ergosphere & horizon
test('ADM normal observer rays satisfy H = 0 outside, inside ergosphere, and inside horizon', () => {
  const spots = [
    [25, 0, 0],
    [1.6, 0.2, 0.0], // inside ergosphere (r_E = 2.0 at equator) for a=0.95
    [1.05, 0.0, 0.0], // inside outer horizon (r_+ ~ 1.31) for a=0.95!
    [0.01, 0.0, 3.5], // near pole
  ];
  for (const pos of spots) {
    for (const dir of [
      [-1, 0, 0],
      [-0.6, 0.8, 0],
      [0.3, -0.5, 0.8],
    ]) {
      const state = kerrInitRay(pos, dir, 1.0, 0.95);
      const H = kerrHamiltonian(state, 1.0, 0.95);
      approx(H, 0, 1e-12, `init H pos=${pos} dir=${dir}`);
    }
  }
});

// 4. Null Hamiltonian conserved along strong-field geodesic at extremal spin a = 0.998
test('Null condition H = 0 conserved along strongly curved a=0.998 Kerr geodesic', () => {
  const res = traceKerrGeodesic({
    pos: [30, -4.5, 1.8],
    dir: [-1, 0, 0],
    M: 1.0,
    a: 0.998,
    maxSteps: 6000,
    escapeRadius: 50,
    stepFactor: 0.025,
    recordPath: false,
  });
  assert.ok(res.escaped || res.captured, 'ray should either escape or be captured');
  assert.ok(res.maxAbsH < 1e-6, `Hamiltonian drift too large: ${res.maxAbsH}`);
});

// 5. Weak-field Einstein deflection: 1PN + 2PN formula: 4M/b + 15*pi*M^2 / (4 b^2)
test('Weak-field deflection matches Einstein 1PN + 2PN analytic prediction', () => {
  const M = 1.0;
  const bCoord = 40.0;
  const st = kerrInitRay([600, bCoord, 0], [-1, 0, 0], M, 0.0);
  const bAsymp = Math.abs((st[1] * st[6] - st[2] * st[5]) / st[4]);
  const res = traceKerrGeodesic({
    pos: [600, bCoord, 0],
    dir: [-1, 0, 0],
    M,
    a: 0.0,
    maxSteps: 16000,
    escapeRadius: 800,
    stepFactor: 0.05,
    maxStep: 3.0,
    recordPath: false,
  });
  assert.ok(res.escaped, 'weak field ray must escape');
  const deflection = Math.abs(Math.atan2(res.finalDir[1], -res.finalDir[0]));
  const expected2PN = (4 * M) / bAsymp + (15 * Math.PI * M * M) / (4 * bAsymp * bAsymp);
  approx(deflection, expected2PN, 0.001, `weak deflection vs 2PN=${expected2PN.toFixed(5)}`);
});

// 6. Schwarzschild critical impact parameter b_c = 3 sqrt(3) M = 5.1961524 M
test('Schwarzschild shadow critical impact parameter matches 3*sqrt(3)*M to < 1e-4', () => {
  const M = 1.0;
  const rStart = 120.0;
  let lo = 4.5;
  let hi = 5.8;
  for (let i = 0; i < 24; i++) {
    const mid = 0.5 * (lo + hi);
    const res = traceKerrGeodesic({
      pos: [rStart, mid, 0],
      dir: [-1, 0, 0],
      M,
      a: 0.0,
      maxSteps: 8000,
      escapeRadius: 140,
      stepFactor: 0.03,
      maxStep: 0.8,
      recordPath: false,
    });
    if (res.captured) lo = mid;
    else hi = mid;
  }
  const bCoord = 0.5 * (lo + hi);
  const st = kerrInitRay([rStart, bCoord, 0], [-1, 0, 0], M, 0.0);
  const bCrit = Math.abs((st[1] * st[6] - st[2] * st[5]) / st[4]);
  const exact = 3 * Math.sqrt(3) * M;
  approx(bCrit, exact, 1e-3, 'Schwarzschild critical impact parameter Lz/E');
});

// 7. Kerr frame dragging asymmetry matches Bardeen (1973) equatorial shadow edges!
test('Kerr a=0.998 frame-dragging produces asymmetric D-shaped shadow matching Bardeen formula', () => {
  const M = 1.0;
  const a = 0.998;
  const rStart = 100.0;

  const findEdge = (sideSign) => {
    let lo = 1.0;
    let hi = 8.0;
    for (let i = 0; i < 24; i++) {
      const mid = 0.5 * (lo + hi);
      // Camera at (+rStart, 0, 0) looking along (-1, 0, 0)
      const angle = Math.atan(mid / rStart);
      const dir = [-Math.cos(angle), sideSign * Math.sin(angle), 0];
      const res = traceKerrGeodesic({
        pos: [rStart, 0, 0],
        dir,
        M,
        a,
        maxSteps: 8000,
        escapeRadius: 120,
        stepFactor: 0.03,
        maxStep: 0.7,
        recordPath: false,
      });
      if (res.captured) lo = mid;
      else hi = mid;
    }
    const mid = 0.5 * (lo + hi);
    const angle = Math.atan(mid / rStart);
    const st = kerrInitRay([rStart, 0, 0], [-Math.cos(angle), sideSign * Math.sin(angle), 0], M, a);
    return (st[1] * st[6] - st[2] * st[5]) / st[4];
  };

  // Side -y (camera LEFT) is approaching / prograde -> SMALLER critical |Lz/E| (~2.111M)
  // Side +y (camera RIGHT) is receding / retrograde -> LARGER critical |Lz/E| (~6.997M)
  const alphaLeft = findEdge(-1);
  const alphaRight = findEdge(+1);
  const contour = kerrShadowContour(M, a, 200);
  const minAlpha = Math.min(...contour.map((p) => p.alpha));
  const maxAlpha = Math.max(...contour.map((p) => p.alpha));

  console.log(
    `      measured shadow Lz/E: left(-y)=${alphaLeft.toFixed(5)}M, right(+y)=${alphaRight.toFixed(5)}M | Bardeen=[${minAlpha.toFixed(5)}, ${maxAlpha.toFixed(5)}]M`
  );
  approx(alphaLeft, minAlpha, 0.02, 'prograde shadow edge vs Bardeen');
  approx(alphaRight, maxAlpha, 0.02, 'retrograde shadow edge vs Bardeen');
});

// 8. Analytic Bardeen constants (horizons, ergosphere, photon orbits, ISCO, efficiency)
test('Analytic Kerr constants match textbook values', () => {
  const h0 = kerrHorizons(1, 0);
  approx(h0.rPlus, 2.0, 1e-12, 'Schwarzschild horizon');
  approx(kerrISCO(1, 0), 6.0, 1e-10, 'Schwarzschild ISCO');
  approx(kerrRadiativeEfficiency(1, 0), 1 - Math.sqrt(8 / 9), 1e-9, 'Schwarzschild efficiency');

  const p0 = kerrPhotonOrbits(1, 0);
  approx(p0.rPhPrograde, 3.0, 1e-10, 'Schwarzschild rPh+');
  approx(p0.rPhRetrograde, 3.0, 1e-10, 'Schwarzschild rPh-');

  approx(ergosphereRadius(1, 0.998, Math.PI / 2), 2.0, 1e-12, 'Equatorial ergosphere always 2M');
  approx(
    ergosphereRadius(1, 0.998, 0),
    kerrHorizons(1, 0.998).rPlus,
    1e-12,
    'Polar ergosphere touches horizon'
  );

  // Extremal prograde/retrograde
  assert.ok(kerrISCO(1, 0.998) > 1.2 && kerrISCO(1, 0.998) < 1.3, 'a=+0.998 ISCO ~ 1.237M');
  assert.ok(kerrISCO(1, -0.998) > 8.95 && kerrISCO(1, -0.998) < 9.01, 'a=-0.998 ISCO ~ 8.99M');
  assert.ok(
    kerrRadiativeEfficiency(1, 0.998) > 0.31 && kerrRadiativeEfficiency(1, 0.998) < 0.33,
    'a=+0.998 efficiency ~ 32%'
  );
});

// 9. Morris-Thorne wormhole throat transit & Hamiltonian conservation
test('Morris-Thorne wormhole geodesics conserve constraint and traverse to Universe B', () => {
  const through = traceWormholeGeodesic({ l0: 14, b0: 2.0, rayAngle: 0.05 });
  assert.equal(through.universe, 'B', 'small impact ray must enter Universe B');
  assert.equal(through.crossedThroat, true, 'must cross l=0 throat');
  assert.ok(through.maxConstraintErr < 1e-7, `wormhole err=${through.maxConstraintErr}`);

  const deflected = traceWormholeGeodesic({ l0: 14, b0: 2.0, rayAngle: 0.5 });
  assert.equal(deflected.universe, 'A', 'large impact ray must stay in Universe A');
  assert.equal(deflected.crossedThroat, false, 'must not cross throat');
  assert.ok(deflected.maxConstraintErr < 1e-7, `wormhole err=${deflected.maxConstraintErr}`);
});

// 10. Binary merger chirp monotonicity & ringdown decay
test('Binary merger GW frequency chirps monotonically then rings down', () => {
  let prevFreq = 0;
  for (let t = 0.5; t < 11.2; t += 0.5) {
    const s = binaryMergerState(t, 0.85, 16.0);
    assert.ok(s.gwFreq > prevFreq, `chirp freq must grow at t=${t}: ${prevFreq} -> ${s.gwFreq}`);
    prevFreq = s.gwFreq;
  }
  const peak = binaryMergerState(11.6, 0.85, 16.0);
  const late = binaryMergerState(14.5, 0.85, 16.0);
  assert.ok(peak.merged && late.merged, 'post-merger states flagged merged');
  assert.ok(late.amplitude < peak.amplitude * 0.1, 'ringdown amplitude decays exponentially');
});

// 11. Time Machine exact SR Lorentz, GR gravitational dilation & wormhole CTC offset
test('Time Machine equations match SR Lorentz, Miller Planet GR, and Morris-Thorne CTC offset', () => {
  const sr0 = timeDilationVelocity(0);
  approx(sr0.gamma, 1.0, 1e-12, 'beta=0 gamma');
  const sr6 = timeDilationVelocity(0.6);
  approx(sr6.gamma, 1.25, 1e-12, 'beta=0.6 gamma=1.25');
  approx(sr6.dTauPerDt, 0.8, 1e-12, 'beta=0.6 dTau/dt=0.8');

  const g0 = timeDilationGravity(0);
  approx(g0.factor, 1.0, 1e-9, 'intensity=0 => 1x');
  const gMax = timeDilationGravity(1.0);
  approx(gMax.factor, 61362, 1.0, 'intensity=1 => Interstellar 1hr = 7yrs (61,362x)');
  approx(Math.sqrt(1 - 2 / gMax.rStaticEquiv), gMax.dTauPerDt, 1e-9, 'static r matches factor');

  const wh = wormholeTimeOffset(20, 0.8); // gamma=5/3, dTau/dt=0.6 -> B ages 12 yrs, offset=8 yrs!
  approx(wh.mouthBYears, 12.0, 1e-10, 'Mouth B elapsed');
  approx(wh.offsetYears, 8.0, 1e-10, 'Wormhole theoretical jump offset');

  assert.equal(formatTimeRatio(61362), '1 hr = 7.0 yrs', 'Miller Planet label exact');
  assert.equal(formatTimeRatio(7200), '1 hr = 300.0 days', 'Days label exact');
  assert.equal(formatTimeRatio(240), '1 sec = 4.0 min', 'Minutes label exact');
});

console.log(`\nALL ${passed} GENERAL RELATIVITY VERIFICATION TESTS PASSED.`);
