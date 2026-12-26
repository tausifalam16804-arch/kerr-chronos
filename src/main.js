/**
 * KERR-CHRONOS Main Application Controller
 * Includes Beginner-Friendly Simple/Pro Toggle & Real-Physics Time Machine Mode
 */

import { KerrRenderer } from './engine/renderer.js';
import { RelativisticAudio } from './engine/audio.js';
import { GeodesicLab } from './ui/geodesicLab.js';
import {
  kerrTelemetry,
  binaryMergerState,
  timeDilationGravity,
  timeDilationVelocity,
  wormholeTimeOffset,
  formatEarthEra,
  formatTimeRatio,
} from './physics/kerr.js';

const $ = (id) => document.getElementById(id);
const START_YEAR = 2026;
const SEC_PER_YEAR = 365.25 * 86400;

const state = {
  mode: 0, // 0 = Kerr, 1 = Wormhole, 2 = Binary Merger, 3 = Time Machine
  uiMode: 'simple', // 'simple' | 'pro'
  spin: 0.998,
  doppler: 1.0,
  diskTemp: 1.08,
  diskDensity: 1.1,
  exposure: 1.05,
  bloom: 0.72,
  rayQuality: 1.0,
  showDisk: true,
  showErgo: false,
  showJets: true,
  showOrders: false,
  throat: 2.2,
  wormholeGlow: 0.85,
  paused: false,
  labOpen: false,

  // Time Machine state
  tmMethod: 'gravity', // 'gravity' | 'velocity' | 'wormhole'
  tmRunning: false,
  tmGrav: 0.65,
  tmBeta: 0.99,
  tmTripYears: 20,
  tmWBeta: 0.95,
  tmShipSec: 0,
  tmEarthSec: 0,
};

let renderer;
let audio;
let lab;
let simTime = 0;
let binTime = 0;
let lastNow = performance.now();
let dragging = false;
let lastX = 0;
let lastY = 0;
let uiTimer = 0;

function formatHMS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

function formatYear(year) {
  if (year >= 1e6) return `${(year / 1e6).toFixed(2)}M AD`;
  if (year >= 10000) return `${Math.round(year).toLocaleString()} AD`;
  return `${Math.floor(year)} AD`;
}

function init() {
  const glCanvas = $('gl-canvas');
  try {
    renderer = new KerrRenderer(glCanvas);
  } catch (err) {
    const banner = $('webgl-error');
    banner.hidden = false;
    banner.textContent = `Could not initialize WebGL2 renderer: ${err.message}`;
    return;
  }

  audio = new RelativisticAudio();
  lab = new GeodesicLab($('geo-canvas'), $('embed-canvas'), $('gw-canvas'));

  bindEvents(glCanvas);
  applyPreset('gargantua', false);
  updateModeUI();
  updateTMUI();
  requestAnimationFrame(frame);
}

function getEffectiveRenderMode() {
  if (state.mode !== 3) return state.mode;
  if (state.tmMethod === 'velocity') return 3;
  if (state.tmMethod === 'wormhole') return 1;
  return 0; // Black Hole gravity time dilation
}

function setMode(mode, clearPresets = true) {
  state.mode = mode;
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.mode) === mode);
  });
  if (clearPresets) {
    document.querySelectorAll('.preset-btn').forEach((btn) => btn.classList.remove('active'));
  }

  if (mode === 2) {
    binTime = 0.0;
    renderer.cam.targetDist = 28.0;
    renderer.cam.targetTheta = 0.92;
    renderer.cam.targetRoll = 0.0;
    renderer.autoOrbit = true;
    $('tog-orbit').classList.add('active');
  } else if (mode === 1) {
    renderer.cam.targetL = 11.5;
    renderer.cam.lookYaw = 0.0;
    renderer.cam.lookPitch = 0.0;
  } else if (mode === 3) {
    // Closing lab in Time Machine keeps cockpit super clean
    if (state.labOpen) {
      state.labOpen = false;
      $('lab-dock').hidden = true;
      $('btn-lab').classList.remove('active');
    }
    syncTMCamera();
  } else {
    renderer.cam.targetRoll = 0.08;
  }
  updateModeUI();
}

function syncTMCamera() {
  if (state.tmMethod === 'gravity') {
    const g = timeDilationGravity(state.tmGrav, 1.0, state.spin);
    state.showDisk = true;
    state.showErgo = true;
    state.showJets = true;
    renderer.cam.targetDist = g.camDist;
    renderer.cam.targetTheta = 1.44;
    renderer.cam.targetRoll = 0.07;
  } else if (state.tmMethod === 'velocity') {
    renderer.cam.targetDist = 20.0;
    renderer.cam.targetTheta = 1.57;
    renderer.cam.targetPhi = 0.0;
    renderer.cam.targetRoll = 0.0;
  } else {
    renderer.cam.targetL = 9.5;
    renderer.cam.lookYaw = 0.0;
    renderer.cam.lookPitch = 0.0;
  }
  syncControlsFromState();
}

function setTMMethod(method) {
  state.tmMethod = method;
  state.tmRunning = false;
  document.querySelectorAll('.tm-method-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tmm === method);
  });
  $('tm-ctrl-gravity').hidden = method !== 'gravity';
  $('tm-ctrl-velocity').hidden = method !== 'velocity';
  $('tm-ctrl-wormhole').hidden = method !== 'wormhole';

  const badge = $('tm-badge');
  const explain = $('tm-explain');
  if (method === 'gravity') {
    badge.className = 'science-badge real';
    badge.textContent = 'REAL PHYSICS · PROVEN';
    explain.innerHTML =
      '<strong>Future Travel via Gravity:</strong> Clocks tick slower near a heavy black hole. Wait 1 hour close to the edge and up to 7 years pass on Earth!';
  } else if (method === 'velocity') {
    badge.className = 'science-badge real';
    badge.textContent = 'REAL PHYSICS · PROVEN';
    explain.innerHTML =
      '<strong>Future Travel via Speed:</strong> Fly close to light speed (99%+ c) and watch stars bend into a bright blue ring ahead while Earth ages fast!';
  } else {
    badge.className = 'science-badge theory';
    badge.textContent = 'THEORETICAL ONLY';
    explain.innerHTML =
      '<strong>Past Travel Idea (Kip Thorne 1988):</strong> Move Mouth B on a fast trip so it ages slower than Mouth A. Needs exotic matter — not proven possible yet!';
  }
  updateTMUI();
  syncTMCamera();
}

function updateModeUI() {
  $('group-kerr').hidden = state.mode !== 0;
  $('group-wormhole').hidden = state.mode !== 1;
  $('group-binary').hidden = state.mode !== 2;
  $('group-tm').hidden = state.mode !== 3;
  $('tm-cockpit').hidden = state.mode !== 3;
  $('group-telemetry').hidden = state.mode !== 0;

  const subs = [
    state.uiMode === 'simple'
      ? 'SPINNING BLACK HOLE · REAL PHYSICS'
      : 'OUTGOING KERR-SCHILD · EXACT RK4',
    state.uiMode === 'simple'
      ? 'GALAXY PORTAL · TWO UNIVERSES'
      : 'MORRIS-THORNE TRAVERSABLE WORMHOLE',
    state.uiMode === 'simple'
      ? 'BLACK HOLE COLLISION · GRAVITY RIPPLES'
      : 'BINARY INSPIRAL · GW OBSERVATORY',
    state.uiMode === 'simple'
      ? 'TIME MACHINE · FUTURE & PAST THEORY'
      : 'RELATIVISTIC TIME DILATION & CTC LAB',
  ];
  $('metric-subtitle').textContent = subs[state.mode];
  $('embed-title').textContent =
    getEffectiveRenderMode() === 1
      ? 'Ellis Wormhole Catenoid Embedding'
      : 'Flamm Embedding & Frame-Drag Twist';
}

function updateTMUI() {
  const goBtn = $('btn-tm-run');
  goBtn.textContent = state.tmRunning ? '⏸ Pause Jump' : '▶ Start Time Jump';
  goBtn.classList.toggle('running', state.tmRunning);

  const g = timeDilationGravity(state.tmGrav, 1.0, state.spin);
  $('val-tm-grav').textContent = `${Math.round(state.tmGrav * 100)}%`;
  $('val-tm-r').textContent =
    g.rStaticEquiv < 2.001
      ? `${g.rStaticEquiv.toFixed(6)} M`
      : `${g.rStaticEquiv.toFixed(3)} M`;

  const v = timeDilationVelocity(state.tmBeta);
  $('val-tm-beta').textContent = `${(v.beta * 100).toFixed(2)}% c`;
  $('val-tm-gamma').textContent = `${v.gamma.toFixed(2)}×`;

  const wh = wormholeTimeOffset(state.tmTripYears, state.tmWBeta);
  $('val-tm-trip').textContent = `${state.tmTripYears} yrs`;
  $('val-tm-wbeta').textContent = `${(state.tmWBeta * 100).toFixed(1)}% c`;
  $('val-tm-moutha').textContent = `${Math.round(START_YEAR + wh.earthYears)} AD`;
  $('val-tm-mouthb').textContent = `${Math.round(START_YEAR + wh.mouthBYears)} AD`;

  if (state.tmMethod === 'gravity') {
    $('tm-ratio-pill').textContent = formatTimeRatio(g.factor);
    $('tm-ship-sub').textContent = 'Slow clock near black hole';
  } else if (state.tmMethod === 'velocity') {
    $('tm-ratio-pill').textContent = `${v.gamma.toFixed(1)}× faster on Earth`;
    $('tm-ship-sub').textContent = `Cruising at ${(v.beta * 100).toFixed(2)}% c`;
  } else {
    $('tm-ratio-pill').textContent = `Portal Gap: −${wh.offsetYears.toFixed(1)} yrs`;
    $('tm-ship-sub').textContent = 'Mouth B lags behind Earth';
  }

  const earthYear = START_YEAR + state.tmEarthSec / SEC_PER_YEAR;
  $('tm-ship-clock').textContent = formatHMS(state.tmShipSec);
  $('tm-earth-year').textContent = formatYear(earthYear);
  $('tm-earth-era').textContent = formatEarthEra(earthYear);
}

function applyPreset(name, setBtn = true) {
  if (setBtn) {
    document.querySelectorAll('.preset-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.preset === name);
    });
  }
  switch (name) {
    case 'gargantua':
      setMode(0, false);
      state.spin = 0.998;
      state.showDisk = true;
      state.showErgo = false;
      state.showJets = true;
      state.showOrders = false;
      state.doppler = 1.0;
      renderer.cam.targetDist = 23.5;
      renderer.cam.targetTheta = 1.42;
      renderer.cam.targetPhi = 0.0;
      renderer.cam.targetRoll = 0.1;
      break;
    case 'dshadow':
      setMode(0, false);
      state.spin = 0.998;
      state.showDisk = false;
      state.showErgo = true;
      state.showJets = false;
      state.showOrders = false;
      renderer.cam.targetDist = 17.5;
      renderer.cam.targetTheta = 1.56;
      renderer.cam.targetPhi = 0.0;
      renderer.cam.targetRoll = 0.0;
      break;
    case 'polar':
      setMode(0, false);
      state.spin = 0.92;
      state.showDisk = true;
      state.showErgo = false;
      state.showJets = true;
      state.showOrders = false;
      renderer.cam.targetDist = 26.0;
      renderer.cam.targetTheta = 0.24;
      renderer.cam.targetRoll = 0.0;
      break;
    case 'ergo':
      setMode(0, false);
      state.spin = 0.998;
      state.showDisk = true;
      state.showErgo = true;
      state.showJets = false;
      state.showOrders = false;
      renderer.cam.targetDist = 1.92;
      renderer.cam.targetTheta = 1.49;
      renderer.cam.targetRoll = 0.04;
      break;
    case 'schwarz':
      setMode(0, false);
      state.spin = 0.0;
      state.showDisk = true;
      state.showErgo = false;
      state.showJets = false;
      state.showOrders = false;
      renderer.cam.targetDist = 24.5;
      renderer.cam.targetTheta = 1.38;
      renderer.cam.targetRoll = 0.06;
      break;
    case 'retro':
      setMode(0, false);
      state.spin = -0.99;
      state.showDisk = true;
      state.showErgo = false;
      state.showJets = true;
      state.showOrders = false;
      renderer.cam.targetDist = 28.0;
      renderer.cam.targetTheta = 1.33;
      renderer.cam.targetRoll = 0.05;
      break;
    case 'transit':
      setMode(1, false);
      renderer.wormholeFly = true;
      $('tog-wfly').classList.add('active');
      renderer.cam.targetL = 10.5;
      break;
  }
  syncControlsFromState();
}

function syncControlsFromState() {
  $('ctrl-spin').value = state.spin;
  $('val-spin').textContent = (state.spin >= 0 ? '+' : '') + state.spin.toFixed(3);
  $('ctrl-doppler').value = state.doppler;
  $('val-doppler').textContent = state.doppler.toFixed(2);
  $('ctrl-temp').value = state.diskTemp;
  $('val-temp').textContent = state.diskTemp.toFixed(2);
  $('ctrl-density').value = state.diskDensity;
  $('val-density').textContent = state.diskDensity.toFixed(2);
  $('ctrl-exp').value = state.exposure;
  $('val-exp').textContent = state.exposure.toFixed(2);
  $('ctrl-bloom').value = state.bloom;
  $('val-bloom').textContent = state.bloom.toFixed(2);
  $('ctrl-qual').value = state.rayQuality;
  $('val-qual').textContent = state.rayQuality.toFixed(2);

  $('tog-disk').classList.toggle('active', state.showDisk);
  $('tog-ergo').classList.toggle('active', state.showErgo);
  $('tog-jets').classList.toggle('active', state.showJets);
  $('tog-orders').classList.toggle('active', state.showOrders);
}

function bindEvents(canvas) {
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    const rMode = getEffectiveRenderMode();
    if (rMode === 1 || rMode === 3) {
      renderer.cam.lookYaw -= dx * 0.0045;
      renderer.cam.lookPitch = Math.max(-1.2, Math.min(1.2, renderer.cam.lookPitch + dy * 0.0045));
    } else {
      renderer.cam.targetPhi -= dx * 0.0065;
      renderer.cam.targetTheta -= dy * 0.0055;
      renderer.autoOrbit = false;
      $('tog-orbit').classList.remove('active');
    }
  });
  const endDrag = () => {
    dragging = false;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (getEffectiveRenderMode() === 1) {
        renderer.wormholeFly = false;
        $('tog-wfly').classList.remove('active');
        renderer.cam.targetL = Math.max(-24, Math.min(24, renderer.cam.targetL - e.deltaY * 0.015));
      } else {
        renderer.cam.targetDist *= Math.exp(e.deltaY * 0.0009);
      }
    },
    { passive: false }
  );

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      state.paused = !state.paused;
      $('tog-pause').classList.toggle('active', state.paused);
      return;
    }
    renderer.keys.add(e.code);
  });
  window.addEventListener('keyup', (e) => renderer.keys.delete(e.code));
  window.addEventListener('resize', () => renderer.resize());

  // Mode buttons
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => setMode(Number(btn.dataset.mode)));
  });

  // Preset buttons
  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
  });

  // Simple / Pro Toggle
  $('btn-ui-mode').addEventListener('click', (e) => {
    state.uiMode = state.uiMode === 'simple' ? 'pro' : 'simple';
    document.body.dataset.ui = state.uiMode;
    e.currentTarget.textContent = state.uiMode === 'simple' ? 'Simple' : 'Pro';
    e.currentTarget.classList.toggle('active', state.uiMode === 'simple');
    if (state.uiMode === 'simple' && state.labOpen) {
      state.labOpen = false;
      $('lab-dock').hidden = true;
      $('btn-lab').classList.remove('active');
    }
    updateModeUI();
  });

  // Topbar actions
  $('btn-controls').addEventListener('click', (e) => {
    $('control-drawer').classList.toggle('collapsed');
    e.currentTarget.classList.toggle('active');
  });
  $('btn-lab').addEventListener('click', (e) => {
    state.labOpen = !state.labOpen;
    $('lab-dock').hidden = !state.labOpen;
    e.currentTarget.classList.toggle('active', state.labOpen);
  });
  $('btn-audio').addEventListener('click', (e) => {
    const on = audio.toggle();
    e.currentTarget.classList.toggle('active', on);
  });
  $('btn-snapshot').addEventListener('click', () => {
    const a = document.createElement('a');
    a.download = `kerr-chronos-${Date.now()}.png`;
    a.href = renderer.capturePNG();
    a.click();
  });
  $('btn-goto-tm').addEventListener('click', () => setMode(3));

  // Sliders
  const wireSlider = (id, labelId, fmt, fn) => {
    $(id).addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      $(labelId).textContent = fmt(v);
      fn(v);
    });
  };
  wireSlider('ctrl-spin', 'val-spin', (v) => (v >= 0 ? '+' : '') + v.toFixed(3), (v) => (state.spin = v));
  wireSlider('ctrl-doppler', 'val-doppler', (v) => v.toFixed(2), (v) => (state.doppler = v));
  wireSlider('ctrl-temp', 'val-temp', (v) => v.toFixed(2), (v) => (state.diskTemp = v));
  wireSlider('ctrl-density', 'val-density', (v) => v.toFixed(2), (v) => (state.diskDensity = v));
  wireSlider('ctrl-exp', 'val-exp', (v) => v.toFixed(2), (v) => (state.exposure = v));
  wireSlider('ctrl-bloom', 'val-bloom', (v) => v.toFixed(2), (v) => (state.bloom = v));
  wireSlider('ctrl-qual', 'val-qual', (v) => v.toFixed(2), (v) => (state.rayQuality = v));
  wireSlider('ctrl-res', 'val-res', (v) => `${v.toFixed(2)}×`, (v) => renderer.setRenderScale(v));
  wireSlider('ctrl-caml', 'val-caml', (v) => (v >= 0 ? '+' : '') + v.toFixed(1), (v) => {
    renderer.wormholeFly = false;
    $('tog-wfly').classList.remove('active');
    renderer.cam.targetL = v;
  });
  wireSlider('ctrl-throat', 'val-throat', (v) => v.toFixed(2), (v) => (state.throat = v));
  wireSlider('ctrl-wglow', 'val-wglow', (v) => v.toFixed(2), (v) => (state.wormholeGlow = v));

  // Time Machine sliders & buttons
  document.querySelectorAll('.tm-method-btn').forEach((btn) => {
    btn.addEventListener('click', () => setTMMethod(btn.dataset.tmm));
  });
  $('ctrl-tm-grav').addEventListener('input', (e) => {
    state.tmGrav = parseFloat(e.target.value);
    const g = timeDilationGravity(state.tmGrav, 1.0, state.spin);
    renderer.cam.targetDist = g.camDist;
    updateTMUI();
  });
  $('ctrl-tm-beta').addEventListener('input', (e) => {
    state.tmBeta = parseFloat(e.target.value);
    updateTMUI();
  });
  $('ctrl-tm-trip').addEventListener('input', (e) => {
    state.tmTripYears = parseInt(e.target.value, 10);
    updateTMUI();
  });
  $('ctrl-tm-wbeta').addEventListener('input', (e) => {
    state.tmWBeta = parseFloat(e.target.value);
    updateTMUI();
  });

  document.querySelectorAll('[data-tmdest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const dest = btn.dataset.tmdest;
      state.tmRunning = false;
      state.tmShipSec = 0;
      if (dest === '10') {
        state.tmGrav = 0.55;
        state.tmEarthSec = 10 * SEC_PER_YEAR;
      } else if (dest === '100') {
        state.tmGrav = 0.8;
        state.tmEarthSec = 100 * SEC_PER_YEAR;
      } else {
        // Miller's Planet: 1 hr = 7 yrs!
        state.tmGrav = 1.0;
        state.tmShipSec = 3600;
        state.tmEarthSec = 7 * SEC_PER_YEAR;
      }
      $('ctrl-tm-grav').value = state.tmGrav;
      syncTMCamera();
      updateTMUI();
    });
  });

  document.querySelectorAll('[data-tmspeed]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tmBeta = parseFloat(btn.dataset.tmspeed);
      $('ctrl-tm-beta').value = state.tmBeta;
      state.tmRunning = true;
      updateTMUI();
    });
  });

  $('btn-tm-run').addEventListener('click', () => {
    if (state.tmMethod === 'wormhole') {
      // Visually step through the wormhole portal!
      renderer.cam.targetL = renderer.cam.camL >= 0 ? -9.5 : 9.5;
      const wh = wormholeTimeOffset(state.tmTripYears, state.tmWBeta);
      state.tmEarthSec = Math.max(0, state.tmEarthSec - wh.offsetYears * SEC_PER_YEAR);
      updateTMUI();
      return;
    }
    state.tmRunning = !state.tmRunning;
    updateTMUI();
  });

  $('btn-tm-past').addEventListener('click', () => {
    renderer.cam.targetL = renderer.cam.camL >= 0 ? -9.5 : 9.5;
    const wh = wormholeTimeOffset(state.tmTripYears, state.tmWBeta);
    state.tmEarthSec = (wh.mouthBYears - wh.earthYears) * SEC_PER_YEAR;
    updateTMUI();
  });

  $('btn-tm-reset').addEventListener('click', () => {
    state.tmRunning = false;
    state.tmShipSec = 0;
    state.tmEarthSec = 0;
    if (state.tmMethod === 'wormhole') renderer.cam.targetL = 9.5;
    updateTMUI();
  });

  // Toggles
  const wireToggle = (id, key) => {
    $(id).addEventListener('click', (e) => {
      state[key] = !state[key];
      e.currentTarget.classList.toggle('active', state[key]);
    });
  };
  wireToggle('tog-disk', 'showDisk');
  wireToggle('tog-ergo', 'showErgo');
  wireToggle('tog-jets', 'showJets');
  wireToggle('tog-orders', 'showOrders');
  wireToggle('tog-pause', 'paused');

  $('tog-orbit').addEventListener('click', (e) => {
    renderer.autoOrbit = !renderer.autoOrbit;
    e.currentTarget.classList.toggle('active', renderer.autoOrbit);
  });
  $('tog-wfly').addEventListener('click', (e) => {
    renderer.wormholeFly = !renderer.wormholeFly;
    e.currentTarget.classList.toggle('active', renderer.wormholeFly);
  });
  $('btn-wjump').addEventListener('click', () => {
    renderer.wormholeFly = false;
    $('tog-wfly').classList.remove('active');
    renderer.cam.targetL = renderer.cam.camL >= 0 ? -10.5 : 10.5;
  });
  $('btn-bin-reset').addEventListener('click', () => {
    binTime = 0;
  });
}

function updateQuickStats(t, binState) {
  $('qs-fps').textContent = String(renderer.fps);
  if (state.mode === 0) {
    $('qs-l1').textContent = 'a/M';
    $('qs-v1').textContent = (state.spin >= 0 ? '+' : '') + state.spin.toFixed(3);
    $('qs-l2').textContent = 'r₊';
    $('qs-v2').textContent = `${t.rPlus.toFixed(3)}M`;
    $('qs-l3').textContent = 'ISCO';
    $('qs-v3').textContent = `${t.rIsco.toFixed(3)}M`;
    $('qs-l4').textContent = 'dτ/dt';
    $('qs-v4').textContent = t.lapse.toFixed(3);
  } else if (state.mode === 1) {
    $('qs-l1').textContent = 'Side';
    $('qs-v1').textContent = renderer.cam.camL >= 0 ? 'Univ A' : 'Univ B';
    $('qs-l2').textContent = 'l/M';
    $('qs-v2').textContent = (renderer.cam.camL >= 0 ? '+' : '') + renderer.cam.camL.toFixed(1);
    $('qs-l3').textContent = 'Size';
    $('qs-v3').textContent = `${state.throat.toFixed(1)}M`;
    $('qs-l4').textContent = 'Status';
    $('qs-v4').textContent = Math.abs(renderer.cam.camL) < 1.2 ? 'THROAT' : 'OPEN';
  } else if (state.mode === 2) {
    $('qs-l1').textContent = 'Stage';
    $('qs-v1').textContent = binState.stage;
    $('qs-l2').textContent = 'Sep';
    $('qs-v2').textContent = binState.merged ? 'MERGED' : `${binState.separation.toFixed(1)}M`;
    $('qs-l3').textContent = 'Freq';
    $('qs-v3').textContent = binState.gwFreq.toFixed(2);
    $('qs-l4').textContent = 'Amp';
    $('qs-v4').textContent = binState.amplitude.toFixed(2);
  } else {
    const earthYear = START_YEAR + state.tmEarthSec / SEC_PER_YEAR;
    $('qs-l1').textContent = 'Method';
    $('qs-v1').textContent =
      state.tmMethod === 'gravity' ? 'Gravity' : state.tmMethod === 'velocity' ? 'Light Spd' : 'Wormhole';
    $('qs-l2').textContent = 'Ship';
    $('qs-v2').textContent = formatHMS(state.tmShipSec);
    $('qs-l3').textContent = 'Earth';
    $('qs-v3').textContent = formatYear(earthYear);
    $('qs-l4').textContent = 'Type';
    $('qs-v4').textContent = state.tmMethod === 'wormhole' ? 'THEORY' : 'REAL';
  }
}

function updateTelemetry(basis, binState) {
  const t = kerrTelemetry(1.0, state.spin, basis.pos);
  $('tel-rplus').textContent = `${t.rPlus.toFixed(3)} M`;
  $('tel-rminus').textContent = `${t.rMinus.toFixed(3)} M`;
  $('tel-ergo').textContent = `${t.rErgoEq.toFixed(3)} M`;
  $('tel-rphp').textContent = `${t.rPhPrograde.toFixed(3)} M`;
  $('tel-rphm').textContent = `${t.rPhRetrograde.toFixed(3)} M`;
  $('tel-isco').textContent = `${t.rIsco.toFixed(3)} M`;
  $('tel-omega').textContent = t.omegaH.toFixed(3);
  $('tel-eff').textContent = `${(t.efficiency * 100).toFixed(1)}%`;
  $('tel-th').textContent = t.hawking.toFixed(4);
  $('tel-lapse').textContent = t.lapse.toFixed(3);

  updateQuickStats(t, binState);

  const showKerrAlerts = getEffectiveRenderMode() === 0;
  $('ergo-alert').hidden = !(showKerrAlerts && t.inErgosphere && !t.insideHorizon);
  $('horizon-alert').hidden = !(showKerrAlerts && t.insideHorizon);

  if (state.mode === 1) {
    $('ctrl-caml').value = renderer.cam.camL;
    $('val-caml').textContent = (renderer.cam.camL >= 0 ? '+' : '') + renderer.cam.camL.toFixed(1);
  }
  if (state.mode === 2) {
    $('val-bin-stage').textContent = binState.stage;
    $('val-bin-sep').textContent = binState.merged ? 'MERGED' : `${binState.separation.toFixed(2)} M`;
    $('val-bin-freq').textContent = binState.gwFreq.toFixed(2);
  }
  if (state.mode === 3) {
    updateTMUI();
  }

  const audioLapse =
    state.mode === 3 && state.tmMethod === 'gravity'
      ? Math.max(0.08, 1 - state.tmGrav * 0.9)
      : state.mode === 3 && state.tmMethod === 'velocity'
      ? Math.sqrt(Math.max(0.05, 1 - state.tmBeta * state.tmBeta))
      : t.lapse;

  audio.update({
    mode: state.mode,
    spin: state.spin,
    lapse: audioLapse,
    camL: renderer.cam.camL,
    binState,
  });
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastNow) * 0.001);
  lastNow = now;

  // Advance Time Machine clocks smoothly (scaled gently for exciting human-watchable jumps!)
  let timeRateVisual = 1.0;
  if (state.mode === 3 && state.tmRunning && !state.paused) {
    state.tmShipSec += dt;
    if (state.tmMethod === 'gravity') {
      const g = timeDilationGravity(state.tmGrav, 1.0, state.spin);
      // Scale display speed smoothly so user visibly sees years advance at high power
      const visualMult = Math.max(1.0, Math.min(800, 1 + state.tmGrav * 50));
      state.tmEarthSec += dt * g.factor * visualMult;
      timeRateVisual = 1.0 + state.tmGrav * 3.5;
    } else if (state.tmMethod === 'velocity') {
      const v = timeDilationVelocity(state.tmBeta);
      // 1 real sec at 99% c shows rapid year flyby (human-friendly demo multiplier)
      state.tmEarthSec += dt * v.gamma * 450000;
      timeRateVisual = 1.0 + state.tmBeta * 2.5;
    }
  }

  if (!state.paused) {
    simTime += dt * timeRateVisual;
    if (state.mode === 2) binTime += dt;
  }

  const renderMode = getEffectiveRenderMode();
  state.renderMode = renderMode;
  renderer.updateCamera(dt, renderMode === 3 ? 1 : renderMode, state.paused);
  const binState = binaryMergerState(binTime, 0.85, 16.0);
  const basis = renderer.render(state, simTime, binState);

  if (state.labOpen) {
    lab.drawGeodesics(renderMode, state.spin, state.throat);
    lab.drawEmbedding(renderMode, state.spin, simTime, state.throat);
    lab.drawGW(binState, state.mode === 2 ? binTime : 0);
  }

  uiTimer += dt;
  if (uiTimer >= 0.08) {
    uiTimer = 0;
    updateTelemetry(basis, binState);
  }

  requestAnimationFrame(frame);
}

window.addEventListener('DOMContentLoaded', init);
