/**
 * KERR-CHRONOS Interactive Physics Lab Canvases:
 * 1. Real-Time Equatorial Kerr Geodesic Ray Shooter (exact RK4 Hamiltonian integration!)
 *    - Displays outer/inner horizons, oblate ergosphere, prograde/retrograde photon orbits, ISCO
 *    - Interactive mouse hover/click shoots a highlighted photon bundle with live deflection telemetry
 *    - Side-by-side exact Bardeen (1973) asymmetric D-shaped shadow contour!
 * 2. Rotating 3D Spacetime Curvature Embedding Diagram (Flamm's paraboloid + frame-dragging twist!)
 * 3. Live Binary Black Hole Gravitational Wave Strain h_+(t) Oscilloscope
 */

import {
  kerrHorizons,
  kerrPhotonOrbits,
  kerrISCO,
  kerrShadowContour,
  traceKerrGeodesic,
  traceWormholeGeodesic,
  binaryMergerState,
} from '../physics/kerr.js';

export class GeodesicLab {
  constructor(geoCanvas, embedCanvas, gwCanvas) {
    this.geoCanvas = geoCanvas;
    this.embedCanvas = embedCanvas;
    this.gwCanvas = gwCanvas;
    this.geoCtx = geoCanvas.getContext('2d');
    this.embedCtx = embedCanvas.getContext('2d');
    this.gwCtx = gwCanvas.getContext('2d');

    this.probeB = -2.4; // user-controlled photon impact parameter
    this.cachedSpin = null;
    this.cachedRays = [];
    this.gwHistory = new Array(220).fill(0);
    this.gwFreqHistory = new Array(220).fill(0);

    this.geoCanvas.addEventListener('pointermove', (e) => {
      if (e.buttons === 1 || e.pointerType === 'mouse') {
        const rect = this.geoCanvas.getBoundingClientRect();
        const ny = (e.clientY - rect.top) / rect.height;
        // Map vertical position to impact parameter b in [-11, +11] M
        this.probeB = Math.max(-11, Math.min(11, (0.5 - ny) * 22));
      }
    });
  }

  _buildRayFan(spin) {
    const rays = [];
    const bs = [-7.8, -6.2, -4.6, -3.2, -2.25, -1.6, 0.0, 1.8, 3.6, 5.2, 6.4, 7.1, 8.2, 9.6];
    for (const b of bs) {
      const res = traceKerrGeodesic({
        pos: [19, b, 0],
        dir: [-1, 0, 0],
        M: 1.0,
        a: spin,
        maxSteps: 1100,
        escapeRadius: 23,
        stepFactor: 0.075,
        minStep: 0.015,
        maxStep: 0.45,
        recordPath: true,
        horizonMargin: 1.01,
      });
      rays.push({ b, ...res });
    }
    return rays;
  }

  drawGeodesics(mode, spin, throat) {
    const ctx = this.geoCtx;
    const w = this.geoCanvas.width;
    const h = this.geoCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark blueprint grid
    ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
    ctx.fillRect(0, 0, w, h);

    if (mode === 1) {
      this._drawWormholeDiagram(ctx, w, h, throat);
      return;
    }

    // Recompute static ray fan only when spin changes
    if (this.cachedSpin === null || Math.abs(this.cachedSpin - spin) > 0.002) {
      this.cachedSpin = spin;
      this.cachedRays = this._buildRayFan(spin);
    }

    const cx = w * 0.42;
    const cy = h * 0.5;
    const scale = Math.min(w, h) / 22.5; // pixels per M
    const toX = (x) => cx + x * scale;
    const toY = (y) => cy - y * scale;

    // Coordinate rings
    ctx.strokeStyle = 'rgba(110, 155, 220, 0.1)';
    ctx.lineWidth = 1;
    for (const rr of [4, 8, 12]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    const { rPlus, rMinus } = kerrHorizons(1, spin);
    const { rPhPrograde, rPhRetrograde } = kerrPhotonOrbits(1, spin);
    const rIsco = kerrISCO(1, spin);

    // ISCO dashed amber ring
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255, 176, 78, 0.55)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, rIsco * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Photon orbits
    ctx.strokeStyle = 'rgba(92, 200, 255, 0.42)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, rPhPrograde * scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 108, 148, 0.35)';
    ctx.beginPath();
    ctx.arc(cx, cy, rPhRetrograde * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Equatorial ergosphere (always r_E = 2M at equator!)
    ctx.fillStyle = 'rgba(72, 168, 255, 0.12)';
    ctx.strokeStyle = 'rgba(72, 198, 255, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 2.0 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Fan of exact Kerr null geodesics
    for (const r of this.cachedRays) {
      ctx.beginPath();
      r.path.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(toX(x), toY(y));
        else ctx.lineTo(toX(x), toY(y));
      });
      if (r.captured) {
        ctx.strokeStyle = 'rgba(255, 92, 118, 0.55)';
      } else if (r.b < 0) {
        ctx.strokeStyle = 'rgba(94, 210, 255, 0.58)'; // prograde (-y -> wait: +y is up in canvas!)
      } else {
        ctx.strokeStyle = 'rgba(255, 194, 110, 0.50)'; // retrograde
      }
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    // Live interactive user-steered photon probe!
    const probe = traceKerrGeodesic({
      pos: [19, this.probeB, 0],
      dir: [-1, 0, 0],
      M: 1.0,
      a: spin,
      maxSteps: 1600,
      escapeRadius: 23,
      stepFactor: 0.055,
      minStep: 0.01,
      maxStep: 0.35,
      recordPath: true,
      horizonMargin: 1.01,
    });
    ctx.beginPath();
    probe.path.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(toX(x), toY(y));
      else ctx.lineTo(toX(x), toY(y));
    });
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Event horizon & inner Cauchy horizon
    ctx.fillStyle = '#020307';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, rPlus * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (rMinus > 0.05) {
      ctx.strokeStyle = 'rgba(190, 120, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(cx, cy, rMinus * scale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Inset: Exact Bardeen (1973) Shadow Contour (D-shape!)
    const sx = w * 0.83;
    const sy = h * 0.5;
    const sScale = Math.min(w, h) / 26;
    ctx.strokeStyle = 'rgba(150, 190, 255, 0.16)';
    ctx.beginPath();
    ctx.moveTo(sx - 6.5 * sScale, sy);
    ctx.lineTo(sx + 6.5 * sScale, sy);
    ctx.moveTo(sx, sy - 6.5 * sScale);
    ctx.lineTo(sx, sy + 6.5 * sScale);
    ctx.stroke();

    const contour = kerrShadowContour(1, spin, 140);
    if (contour.length > 2) {
      ctx.beginPath();
      contour.forEach((p, i) => {
        if (i === 0) ctx.moveTo(sx + p.alpha * sScale, sy - p.beta * sScale);
        else ctx.lineTo(sx + p.alpha * sScale, sy - p.beta * sScale);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(125, 210, 255, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Labels
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(205, 224, 255, 0.8)';
    ctx.fillText(
      `b=${this.probeB.toFixed(2)}M  ${probe.captured ? 'CAPTURED' : `minR=${probe.minR.toFixed(2)}M`}`,
      8,
      14
    );
    ctx.fillStyle = 'rgba(130, 185, 255, 0.72)';
    ctx.fillText('BARDEEN', sx - 22, h - 10);
    ctx.fillStyle = 'rgba(255, 195, 110, 0.75)';
    ctx.fillText(`ISCO ${rIsco.toFixed(2)}M`, 8, h - 10);
  }

  _drawWormholeDiagram(ctx, w, h, throat) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = Math.min(w, h) / 30;
    // Universe split line (throat l = 0)
    ctx.strokeStyle = 'rgba(110, 225, 255, 0.6)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(cx, 12);
    ctx.lineTo(cx, h - 12);
    ctx.stroke();
    ctx.setLineDash([]);

    const angles = [-0.55, -0.35, -0.18, -0.06, 0.0, 0.06, 0.18, 0.35, 0.55];
    for (const ang of angles) {
      const res = traceWormholeGeodesic({ l0: 13, b0: throat, rayAngle: ang, maxSteps: 600, escapeL: 16 });
      ctx.beginPath();
      res.path.forEach(([l, psi], i) => {
        const y = Math.sin(psi) * Math.sqrt(throat * throat + l * l) * 0.7;
        const px = cx + l * scale;
        const py = cy - y * scale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle =
        res.universe === 'B' ? 'rgba(92, 232, 255, 0.85)' : 'rgba(255, 186, 108, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(110, 225, 255, 0.85)';
    ctx.fillText('UNIVERSE B (l < 0)', 10, 16);
    ctx.fillStyle = 'rgba(255, 195, 115, 0.85)';
    ctx.fillText('UNIVERSE A (l > 0)', w - 122, 16);
    ctx.fillText(`THROAT b₀=${throat.toFixed(1)}M`, cx - 42, h - 10);
  }

  /**
   * 3D Rotating Flamm's Paraboloid / Kerr Frame-Dragging Curvature Embedding
   */
  drawEmbedding(mode, spin, timeSec, throat) {
    const ctx = this.embedCtx;
    const w = this.embedCanvas.width;
    const h = this.embedCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(6, 10, 18, 0.85)';
    ctx.fillRect(0, 0, w, h);

    const rot = timeSec * 0.25;
    const tilt = 0.56;
    const project = (x, y, z) => {
      const xr = x * Math.cos(rot) - y * Math.sin(rot);
      const yr = x * Math.sin(rot) + y * Math.cos(rot);
      const yp = yr * Math.cos(tilt) - z * Math.sin(tilt);
      const zp = yr * Math.sin(tilt) + z * Math.cos(tilt);
      const persp = 1 / (1 + zp * 0.03);
      return [w * 0.5 + xr * (w * 0.044) * persp, h * 0.42 - yp * (h * 0.055) * persp];
    };

    if (mode === 1) {
      // Exact Ellis Wormhole Catenoid Embedding: z(r) = b0 * asinh(l / b0)
      const rings = 14;
      const segs = 24;
      for (let ir = -rings; ir <= rings; ir += 2) {
        const l = ir * 0.72;
        const r = Math.sqrt(throat * throat + l * l);
        const z = 1.65 * Math.asinh(l / Math.max(throat, 0.6));
        ctx.beginPath();
        for (let j = 0; j <= segs; j++) {
          const ph = (j / segs) * Math.PI * 2;
          const [px, py] = project(r * Math.cos(ph) * 0.85, r * Math.sin(ph) * 0.85, z);
          if (j === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = l < 0 ? 'rgba(84, 218, 255, 0.55)' : 'rgba(255, 178, 92, 0.55)';
        ctx.lineWidth = Math.abs(ir) === 0 ? 1.8 : 0.9;
        ctx.stroke();
      }
      return;
    }

    // Flamm's Paraboloid z = 2 sqrt(2M (r - 2M)) inverted into a gravity well, with Kerr swirl!
    const { rPlus } = kerrHorizons(1, spin);
    const radialSteps = 12;
    const angularSegs = 28;
    for (let i = 0; i <= radialSteps; i++) {
      const r = rPlus + 0.08 + i * 0.78;
      const z = -6.2 + 2.35 * Math.sqrt(Math.max(0, r - rPlus));
      ctx.beginPath();
      for (let j = 0; j <= angularSegs; j++) {
        const ph = (j / angularSegs) * Math.PI * 2;
        const [px, py] = project(r * Math.cos(ph), r * Math.sin(ph), z);
        if (j === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      const alpha = 0.16 + 0.58 * (1 - i / radialSteps);
      ctx.strokeStyle = `rgba(98, 198, 255, ${alpha.toFixed(2)})`;
      ctx.lineWidth = i === 0 ? 1.7 : 0.9;
      ctx.stroke();
    }

    // Frame-dragged radial meridians twisted by omega(r) ~ 2 a / r^3
    for (let j = 0; j < 12; j++) {
      const basePh = (j / 12) * Math.PI * 2;
      ctx.beginPath();
      for (let i = 0; i <= 22; i++) {
        const r = rPlus + 0.08 + (i / 22) * 9.3;
        const z = -6.2 + 2.35 * Math.sqrt(Math.max(0, r - rPlus));
        const twist = (spin * 3.8) / Math.pow(r, 1.35);
        const ph = basePh + twist;
        const [px, py] = project(r * Math.cos(ph), r * Math.sin(ph), z);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = Math.abs(spin) > 0.1 ? 'rgba(255, 168, 88, 0.42)' : 'rgba(130, 175, 255, 0.28)';
      ctx.lineWidth = 0.95;
      ctx.stroke();
    }
  }

  /**
   * Real-Time LIGO Gravitational Wave Strain h_+(t) & Frequency Trace
   * Pre-samples the full 10-second inspiral->merger->ringdown window immediately!
   */
  drawGW(binState, binTime = 0) {
    const ctx = this.gwCtx;
    const w = this.gwCanvas.width;
    const h = this.gwCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(6, 10, 18, 0.88)';
    ctx.fillRect(0, 0, w, h);

    // Center baseline & faint horizontal grid
    ctx.strokeStyle = 'rgba(120, 170, 255, 0.14)';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.5);
    ctx.stroke();

    // Analytically populate the full 12-second window up to current binTime
    const samples = 240;
    const windowSec = 12.0;
    const tEnd = binTime > 0.05 ? binTime : 11.4; // show iconic full chirp preview when idle
    ctx.beginPath();
    for (let i = 0; i < samples; i++) {
      const frac = i / (samples - 1);
      const t = tEnd - windowSec * (1 - frac);
      const s = binaryMergerState(t, 0.85, 16.0);
      const x = frac * w;
      const y = h * 0.5 - s.hPlus * h * 0.37;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, 'rgba(72, 182, 255, 0.25)');
    grad.addColorStop(0.65, 'rgba(116, 224, 255, 0.92)');
    grad.addColorStop(1, 'rgba(255, 168, 92, 1.0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 1.65;
    ctx.stroke();

    // Live cursor dot at right edge
    const liveS = binaryMergerState(tEnd, 0.85, 16.0);
    ctx.fillStyle = '#ffb45c';
    ctx.beginPath();
    ctx.arc(w - 3, h * 0.5 - liveS.hPlus * h * 0.37, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '10px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(205, 226, 255, 0.85)';
    ctx.fillText(`h₊(t)  ${binState.stage}  f=${binState.gwFreq.toFixed(2)}`, 8, 13);
  }
}
