/**
 * KERR-CHRONOS WebGL2 Engine
 * - Automatic RGBA16F / RGBA8 HDR FBO setup with safe fallback
 * - Multi-pass bloom pyramid (extract -> tight blur -> wide blur -> ACES composite)
 * - Exact spherical orbit + smooth inertia + preset easing + WASD free-flight
 * - Dynamic resolution scaling for responsive 60 FPS performance
 * - Snapshot PNG export
 */

import { FULLSCREEN_VERT } from '../shaders/common.js';
import { SPACETIME_FRAG } from '../shaders/spacetime.frag.js';
import { BLOOM_EXTRACT_FRAG, BLUR_FRAG, COMPOSITE_FRAG } from '../shaders/post.js';
import { kerrHorizons, kerrISCO } from '../physics/kerr.js';

function compileShader(gl, type, src, label) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || 'unknown error';
    gl.deleteShader(sh);
    throw new Error(`Shader compile error [${label}]: ${info}`);
  }
  return sh;
}

function createProgram(gl, vertSrc, fragSrc, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertSrc, `${label}.vert`);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragSrc, `${label}.frag`);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) || 'unknown error';
    gl.deleteProgram(prog);
    throw new Error(`Program link error [${label}]: ${info}`);
  }
  return prog;
}

function getUniforms(gl, prog, names) {
  const map = {};
  for (const n of names) {
    map[n] = gl.getUniformLocation(prog, n);
  }
  return map;
}

function createRenderTarget(gl, w, h, useFloat) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const internalFormat = useFloat ? gl.RGBA16F : gl.RGBA8;
  const type = useFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, w, h, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  if (!ok) {
    gl.deleteFramebuffer(fbo);
    gl.deleteTexture(tex);
    return null;
  }
  return { fbo, tex, w, h };
}

function destroyTarget(gl, rt) {
  if (!rt) return;
  gl.deleteFramebuffer(rt.fbo);
  gl.deleteTexture(rt.tex);
}

function vecNorm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function vecCross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export class KerrRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is required to run KERR-CHRONOS.');
    }
    this.gl = gl;
    this.contextLost = false;
    this._lastRenderArgs = null;

    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this._initGL();
      this.resize(true);
    });

    this._initGL();
    this.resize();
  }

  _initGL() {
    const gl = this.gl;
    // Enable floating-point HDR render targets if available
    const floatExt = gl.getExtension('EXT_color_buffer_float');
    const halfExt = gl.getExtension('EXT_color_buffer_half_float');
    this.useFloat = Boolean(floatExt || halfExt);
    this.glInfo = {
      renderer: gl.getParameter(gl.RENDERER),
      hdrFloat: this.useFloat,
    };

    // Fullscreen triangle VAO
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // Compile shader programs
    this.progSpace = createProgram(gl, FULLSCREEN_VERT, SPACETIME_FRAG, 'spacetime');
    this.progExtract = createProgram(gl, FULLSCREEN_VERT, BLOOM_EXTRACT_FRAG, 'bloomExtract');
    this.progBlur = createProgram(gl, FULLSCREEN_VERT, BLUR_FRAG, 'blur');
    this.progComp = createProgram(gl, FULLSCREEN_VERT, COMPOSITE_FRAG, 'composite');

    this.uSpace = getUniforms(gl, this.progSpace, [
      'uResolution',
      'uTime',
      'uMode',
      'uCamPos',
      'uCamRight',
      'uCamUp',
      'uCamFwd',
      'uFovTan',
      'uSpin',
      'uRPlus',
      'uRIsco',
      'uDiskTemp',
      'uDiskDensity',
      'uExposure',
      'uShowErgo',
      'uShowJets',
      'uShowOrders',
      'uShowDisk',
      'uDopplerBoost',
      'uQuality',
      'uCamL',
      'uThroat',
      'uWormholeGlow',
      'uBinSep',
      'uBinPhase',
      'uBinAmp',
      'uBinFreq',
      'uBinMerged',
      'uBinProgress',
      'uBeta',
    ]);
    this.uExtract = getUniforms(gl, this.progExtract, ['uTex', 'uThreshold']);
    this.uBlur = getUniforms(gl, this.progBlur, ['uTex', 'uDir']);
    this.uComp = getUniforms(gl, this.progComp, [
      'uScene',
      'uBloomTight',
      'uBloomWide',
      'uBloomStrength',
      'uChroma',
      'uTime',
    ]);

    // Render targets
    this.rtScene = null;
    this.rtTightA = null;
    this.rtTightB = null;
    this.rtWideA = null;
    this.rtWideB = null;
    this.renderW = 0;
    this.renderH = 0;
    if (!this.renderScale) this.renderScale = 0.85;

    if (!this.cam) {
      this.cam = {
        dist: 24.5,
        phi: 0.0,
        theta: 1.41, // slightly above equatorial plane like Gargantua!
        roll: 0.08,
        fovDeg: 46,
        targetDist: 24.5,
        targetPhi: 0.0,
        targetTheta: 1.41,
        targetRoll: 0.08,
        // Wormhole proper coordinate
        camL: 11.5,
        targetL: 11.5,
        lookYaw: 0.0,
        lookPitch: 0.0,
      };
      this.autoOrbit = true;
      this.wormholeFly = false;
      this.keys = new Set();
      this.fps = 60;
      this._frameCount = 0;
      this._fpsTime = performance.now();
    }
  }

  resize(force = false) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const cssW = Math.max(200, Math.floor(rect.width || window.innerWidth));
    const cssH = Math.max(200, Math.floor(rect.height || window.innerHeight));

    const dispW = Math.floor(cssW * dpr);
    const dispH = Math.floor(cssH * dpr);
    if (this.canvas.width !== dispW || this.canvas.height !== dispH) {
      this.canvas.width = dispW;
      this.canvas.height = dispH;
    }

    const rw = Math.max(180, Math.floor(cssW * this.renderScale));
    const rh = Math.max(120, Math.floor(cssH * this.renderScale));
    if (!force && rw === this.renderW && rh === this.renderH && this.rtScene) return;

    this.renderW = rw;
    this.renderH = rh;
    const gl = this.gl;
    destroyTarget(gl, this.rtScene);
    destroyTarget(gl, this.rtTightA);
    destroyTarget(gl, this.rtTightB);
    destroyTarget(gl, this.rtWideA);
    destroyTarget(gl, this.rtWideB);

    const make = (w, h) =>
      createRenderTarget(gl, Math.max(1, w), Math.max(1, h), this.useFloat) ||
      createRenderTarget(gl, Math.max(1, w), Math.max(1, h), false);

    this.rtScene = make(rw, rh);
    const tw = Math.max(64, rw >> 1);
    const th = Math.max(64, rh >> 1);
    this.rtTightA = make(tw, th);
    this.rtTightB = make(tw, th);
    const ww = Math.max(32, rw >> 2);
    const wh = Math.max(32, rh >> 2);
    this.rtWideA = make(ww, wh);
    this.rtWideB = make(ww, wh);
  }

  setRenderScale(scale) {
    this.renderScale = Math.max(0.4, Math.min(1.25, scale));
    this.resize(true);
  }

  /**
   * Compute world-space camera position & orthonormal basis vectors.
   */
  getCameraBasis(mode) {
    if (mode === 1 || mode === 3) {
      // Wormhole or Light-Speed starflight: forward along -x plus user yaw/pitch
      const yaw = this.cam.lookYaw;
      const pitch = this.cam.lookPitch;
      const fwd = vecNorm([
        -Math.cos(pitch) * Math.cos(yaw),
        Math.cos(pitch) * Math.sin(yaw),
        Math.sin(pitch),
      ]);
      const upRef = [0, 0, 1];
      const right = vecNorm(vecCross(fwd, upRef));
      const up = vecNorm(vecCross(right, fwd));
      return {
        pos: [this.cam.camL, 0, 0],
        right,
        up,
        fwd,
      };
    }

    const r = this.cam.dist;
    const st = Math.sin(this.cam.theta);
    const ct = Math.cos(this.cam.theta);
    const cp = Math.cos(this.cam.phi);
    const sp = Math.sin(this.cam.phi);
    const pos = [r * st * cp, r * st * sp, r * ct];
    const fwd = vecNorm([-pos[0], -pos[1], -pos[2]]);
    let worldUp = [0, 0, 1];
    if (Math.abs(fwd[2]) > 0.99) worldUp = [0, 1, 0];
    let right = vecNorm(vecCross(fwd, worldUp));
    let up = vecNorm(vecCross(right, fwd));

    // Apply subtle cinematic Dutch roll (Gargantua horizon tilt!)
    const cr = Math.cos(this.cam.roll);
    const sr = Math.sin(this.cam.roll);
    const rolledRight = [
      right[0] * cr + up[0] * sr,
      right[1] * cr + up[1] * sr,
      right[2] * cr + up[2] * sr,
    ];
    const rolledUp = [
      up[0] * cr - right[0] * sr,
      up[1] * cr - right[1] * sr,
      up[2] * cr - right[2] * sr,
    ];
    return { pos, right: rolledRight, up: rolledUp, fwd };
  }

  updateCamera(dt, mode, simPaused) {
    // Keyboard controls
    const orbitSpeed = 1.1 * dt;
    const zoomSpeed = 10.0 * dt;
    if (mode === 1) {
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.cam.targetL -= 7.5 * dt;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.cam.targetL += 7.5 * dt;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.cam.lookYaw -= orbitSpeed;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.cam.lookYaw += orbitSpeed;
      this.cam.targetL = Math.max(-24, Math.min(24, this.cam.targetL));
      if (this.wormholeFly && !simPaused) {
        this.cam.targetL = Math.sin(performance.now() * 0.00028) * 11.5;
      }
      this.cam.camL += (this.cam.targetL - this.cam.camL) * Math.min(1, dt * 6);
    } else {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.cam.targetPhi -= orbitSpeed;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.cam.targetPhi += orbitSpeed;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) this.cam.targetTheta -= orbitSpeed * 0.7;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) this.cam.targetTheta += orbitSpeed * 0.7;
      if (this.keys.has('KeyQ')) this.cam.targetDist += zoomSpeed;
      if (this.keys.has('KeyE')) this.cam.targetDist -= zoomSpeed;

      if (this.autoOrbit && !simPaused) {
        this.cam.targetPhi += dt * (mode === 2 ? 0.07 : 0.085);
      }

      this.cam.targetTheta = Math.max(0.06, Math.min(Math.PI - 0.06, this.cam.targetTheta));
      this.cam.targetDist = Math.max(1.85, Math.min(48, this.cam.targetDist));

      const k = Math.min(1, dt * 7.5);
      this.cam.dist += (this.cam.targetDist - this.cam.dist) * k;
      this.cam.phi += (this.cam.targetPhi - this.cam.phi) * k;
      this.cam.theta += (this.cam.targetTheta - this.cam.theta) * k;
      this.cam.roll += (this.cam.targetRoll - this.cam.roll) * k;
    }
  }

  render(state, simTime, binState) {
    const gl = this.gl;
    if (this.contextLost || gl.isContextLost()) {
      return this.getCameraBasis(state.renderMode !== undefined ? state.renderMode : state.mode);
    }
    this._lastRenderArgs = [state, simTime, binState];
    this.resize();
    const renderMode = state.renderMode !== undefined ? state.renderMode : state.mode;
    const basis = this.getCameraBasis(renderMode);
    const { rPlus } = kerrHorizons(1.0, state.spin);
    const rIsco = kerrISCO(1.0, state.spin);

    gl.bindVertexArray(this.vao);

    // 1. Spacetime geodesic raytracing pass -> rtScene (HDR)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtScene.fbo);
    gl.viewport(0, 0, this.rtScene.w, this.rtScene.h);
    gl.useProgram(this.progSpace);
    gl.uniform2f(this.uSpace.uResolution, this.rtScene.w, this.rtScene.h);
    gl.uniform1f(this.uSpace.uTime, simTime);
    gl.uniform1i(this.uSpace.uMode, renderMode);
    gl.uniform3fv(this.uSpace.uCamPos, basis.pos);
    gl.uniform3fv(this.uSpace.uCamRight, basis.right);
    gl.uniform3fv(this.uSpace.uCamUp, basis.up);
    gl.uniform3fv(this.uSpace.uCamFwd, basis.fwd);
    gl.uniform1f(this.uSpace.uFovTan, Math.tan((this.cam.fovDeg * Math.PI) / 360));

    gl.uniform1f(this.uSpace.uSpin, state.spin);
    gl.uniform1f(this.uSpace.uRPlus, rPlus);
    gl.uniform1f(this.uSpace.uRIsco, rIsco);
    gl.uniform1f(this.uSpace.uDiskTemp, state.diskTemp);
    gl.uniform1f(this.uSpace.uDiskDensity, state.diskDensity);
    gl.uniform1f(this.uSpace.uExposure, state.exposure);
    gl.uniform1f(this.uSpace.uShowErgo, state.showErgo ? 1 : 0);
    gl.uniform1f(this.uSpace.uShowJets, state.showJets ? 1 : 0);
    gl.uniform1f(this.uSpace.uShowOrders, state.showOrders ? 1 : 0);
    gl.uniform1f(this.uSpace.uShowDisk, state.showDisk ? 1 : 0);
    gl.uniform1f(this.uSpace.uDopplerBoost, state.doppler);
    gl.uniform1f(this.uSpace.uQuality, state.rayQuality);

    gl.uniform1f(this.uSpace.uCamL, this.cam.camL);
    gl.uniform1f(this.uSpace.uThroat, state.throat);
    gl.uniform1f(this.uSpace.uWormholeGlow, state.wormholeGlow);

    gl.uniform1f(this.uSpace.uBinSep, binState.separation);
    gl.uniform1f(this.uSpace.uBinPhase, binState.phase);
    gl.uniform1f(this.uSpace.uBinAmp, binState.amplitude);
    gl.uniform1f(this.uSpace.uBinFreq, binState.gwFreq);
    gl.uniform1f(this.uSpace.uBinMerged, binState.merged ? 1 : 0);
    gl.uniform1f(this.uSpace.uBinProgress, binState.progress);
    gl.uniform1f(this.uSpace.uBeta, state.tmBeta || 0);

    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. Bright-pass bloom extract -> rtTightA
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.rtTightA.fbo);
    gl.viewport(0, 0, this.rtTightA.w, this.rtTightA.h);
    gl.useProgram(this.progExtract);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rtScene.tex);
    gl.uniform1i(this.uExtract.uTex, 0);
    gl.uniform1f(this.uExtract.uThreshold, 0.85);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 3. Separable Gaussian blur: tight pass
    gl.useProgram(this.progBlur);
    gl.uniform1i(this.uBlur.uTex, 0);
    this._blurPass(this.rtTightA, this.rtTightB, 1.35, 0);
    this._blurPass(this.rtTightB, this.rtTightA, 0, 1.35);

    // 4. Downsample & wider blur pass -> rtWideA
    this._blurPass(this.rtTightA, this.rtWideA, 1.8, 0);
    this._blurPass(this.rtWideA, this.rtWideB, 0, 1.8);
    this._blurPass(this.rtWideB, this.rtWideA, 2.8, 0);
    this._blurPass(this.rtWideA, this.rtWideB, 0, 2.8);

    // 5. Composite + ACES Filmic tone mapping -> screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.progComp);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.rtScene.tex);
    gl.uniform1i(this.uComp.uScene, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.rtTightA.tex);
    gl.uniform1i(this.uComp.uBloomTight, 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.rtWideB.tex);
    gl.uniform1i(this.uComp.uBloomWide, 2);
    gl.uniform1f(this.uComp.uBloomStrength, state.bloom);
    gl.uniform1f(this.uComp.uChroma, 0.55);
    gl.uniform1f(this.uComp.uTime, simTime);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindVertexArray(null);

    // FPS tracking
    this._frameCount++;
    const now = performance.now();
    if (now - this._fpsTime >= 450) {
      this.fps = Math.round((this._frameCount * 1000) / (now - this._fpsTime));
      this._frameCount = 0;
      this._fpsTime = now;
    }

    return basis;
  }

  _blurPass(src, dst, dx, dy) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.w, dst.h);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform2f(this.uBlur.uDir, dx / src.w, dy / src.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  capturePNG() {
    if (this._lastRenderArgs && !this.contextLost && !this.gl.isContextLost()) {
      this.render(...this._lastRenderArgs);
    }
    return this.canvas.toDataURL('image/png');
  }
}
