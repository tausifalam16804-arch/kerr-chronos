/**
 * KERR-CHRONOS Relativistic Web Audio Synthesizer
 * - Deep harmonic accretion plasma drone scaled by Kerr spin & gravitational time dilation
 * - Real-time LIGO Binary Black Hole Chirp sonification directly driven by GW freq & amplitude
 * - Morris-Thorne Wormhole resonant portal chord when approaching throat l = 0
 */

export class RelativisticAudio {
  constructor() {
    this.ctx = null;
    this.enabled = false;
    this.master = null;
    this.droneOsc1 = null;
    this.droneOsc2 = null;
    this.droneFilter = null;
    this.droneGain = null;
    this.gwOsc = null;
    this.gwGain = null;
    this.noiseGain = null;
  }

  toggle() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      this._setupGraph();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.enabled ? 0.24 : 0.0, now, 0.25);
    return this.enabled;
  }

  _setupGraph() {
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.0;
    this.master.connect(ctx.destination);

    // Filtered low accretion drone
    this.droneFilter = ctx.createBiquadFilter();
    this.droneFilter.type = 'lowpass';
    this.droneFilter.frequency.value = 140;
    this.droneFilter.Q.value = 2.6;

    this.droneGain = ctx.createGain();
    this.droneGain.gain.value = 0.45;
    this.droneFilter.connect(this.droneGain);
    this.droneGain.connect(this.master);

    this.droneOsc1 = ctx.createOscillator();
    this.droneOsc1.type = 'sawtooth';
    this.droneOsc1.frequency.value = 46;
    this.droneOsc1.connect(this.droneFilter);
    this.droneOsc1.start();

    this.droneOsc2 = ctx.createOscillator();
    this.droneOsc2.type = 'triangle';
    this.droneOsc2.frequency.value = 69; // perfect fifth
    this.droneOsc2.connect(this.droneFilter);
    this.droneOsc2.start();

    // Subtle cosmic plasma noise hiss
    const bufLen = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 220;
    bp.Q.value = 0.9;
    this.noiseGain = ctx.createGain();
    this.noiseGain.gain.value = 0.14;
    noise.connect(bp);
    bp.connect(this.noiseGain);
    this.noiseGain.connect(this.master);
    noise.start();

    // Dedicated LIGO Gravitational Wave chirp oscillator!
    this.gwOsc = ctx.createOscillator();
    this.gwOsc.type = 'sine';
    this.gwOsc.frequency.value = 40;
    this.gwGain = ctx.createGain();
    this.gwGain.gain.value = 0.0;
    this.gwOsc.connect(this.gwGain);
    this.gwGain.connect(this.master);
    this.gwOsc.start();
  }

  update({ mode, spin, lapse, camL, binState }) {
    if (!this.ctx || !this.enabled) return;
    const now = this.ctx.currentTime;

    if (mode === 0) {
      // Gravitational redshift deepens pitch near horizon; spin adds frame-drag harmonic tension!
      const baseFreq = 38 + 34 * lapse + Math.abs(spin) * 18;
      this.droneOsc1.frequency.setTargetAtTime(baseFreq, now, 0.12);
      this.droneOsc2.frequency.setTargetAtTime(baseFreq * (1.498 + spin * 0.04), now, 0.12);
      this.droneFilter.frequency.setTargetAtTime(110 + (1 - lapse) * 280 + Math.abs(spin) * 120, now, 0.12);
      this.droneGain.gain.setTargetAtTime(0.45, now, 0.15);
      this.noiseGain.gain.setTargetAtTime(0.14 + (1 - lapse) * 0.16, now, 0.15);
      this.gwGain.gain.setTargetAtTime(0.0, now, 0.1);
    } else if (mode === 1) {
      // Wormhole: ethereal resonant swell peaks at throat l = 0!
      const throatProx = Math.exp(-(camL * camL) / 14);
      const baseFreq = 58 + throatProx * 48;
      this.droneOsc1.frequency.setTargetAtTime(baseFreq, now, 0.12);
      this.droneOsc2.frequency.setTargetAtTime(baseFreq * 1.5, now, 0.12);
      this.droneFilter.frequency.setTargetAtTime(160 + throatProx * 620, now, 0.1);
      this.droneGain.gain.setTargetAtTime(0.32 + throatProx * 0.25, now, 0.1);
      this.noiseGain.gain.setTargetAtTime(0.1 + throatProx * 0.18, now, 0.1);
      this.gwGain.gain.setTargetAtTime(0.0, now, 0.1);
    } else if (mode === 3) {
      // Time Machine resonant warp chord rising with dilation intensity
      const baseFreq = 52 + (1 - lapse) * 58;
      this.droneOsc1.frequency.setTargetAtTime(baseFreq, now, 0.14);
      this.droneOsc2.frequency.setTargetAtTime(baseFreq * 1.333, now, 0.14);
      this.droneFilter.frequency.setTargetAtTime(140 + (1 - lapse) * 520, now, 0.14);
      this.droneGain.gain.setTargetAtTime(0.36, now, 0.15);
      this.noiseGain.gain.setTargetAtTime(0.1 + (1 - lapse) * 0.2, now, 0.15);
      this.gwGain.gain.setTargetAtTime(0.0, now, 0.1);
    } else {
      // LIGO Binary Black Hole Chirp! Maps GW freq straight into audible 35..260 Hz band
      const fAud = Math.max(35, Math.min(280, 32 + binState.gwFreq * 62));
      this.gwOsc.frequency.setTargetAtTime(fAud, now, 0.04);
      this.gwGain.gain.setTargetAtTime(Math.min(0.65, binState.amplitude * 0.6), now, 0.05);
      this.droneOsc1.frequency.setTargetAtTime(36, now, 0.2);
      this.droneOsc2.frequency.setTargetAtTime(54, now, 0.2);
      this.droneFilter.frequency.setTargetAtTime(95 + binState.amplitude * 190, now, 0.1);
      this.droneGain.gain.setTargetAtTime(0.22, now, 0.2);
      this.noiseGain.gain.setTargetAtTime(0.08 + binState.amplitude * 0.14, now, 0.1);
    }
  }
}
