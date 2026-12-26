# KERR-CHRONOS

A zero-dependency, real-time **General Relativity Raytracer, Wormhole Simulator & Time Machine Observatory** built in WebGL2 GLSL + pure ES Modules.

## Modes

1. **Black Hole (Kerr Spinning Metric)** — Exact outgoing Cartesian Kerr-Schild Hamiltonian null geodesics (`a/M ∈ [-0.998, +0.998]`), asymmetric D-shaped shadow matching Bardeen (1973), Doppler beaming, Beer-Lambert volumetric Novikov-Thorne accretion disk starting at `r_ISCO(a)`, Blandford-Znajek bipolar jets (`P ∝ a²`), holographic ergosphere grid, and photon-ring order diagnostic (`n=0, 1, 2+`).
2. **Wormhole (Morris-Thorne / Ellis)** — Exact planar RK4 null geodesics (`r(l) = √(b₀² + l²)`) bridging two procedural galaxies so you can fly straight through the throat.
3. **Binary Merger (GW Observatory)** — Dynamic inspiral → merger → ringdown with twin photon rings, tidal plasma bridge, GW ripples, pre-seeded `h₊(t)` chirp oscilloscope, and Web Audio API LIGO chirp synthesis.
4. **Time Machine** — Three physics-grounded methods with live Twin Clocks (**Your Watch** vs **Earth Calendar**):
   - **Black Hole (Future, Proven):** Gravitational time dilation up to *Interstellar*'s `1 hr = 7.0 yrs` (`61,362×`).
   - **Light Speed (Future, Proven):** Special Relativity Lorentz dilation (`0% → 99.98% c`) with real Einstein aberration & Doppler headlight starflight shader.
   - **Wormhole (Past, Theoretical):** Kip Thorne / Morris-Thorne (1988) closed-timelike-curve clock offset (`Mouth A` vs `Mouth B`).

Includes a **`Simple` / `Pro`** toggle — `Simple` hides technical jargon for instant exploration, while `Pro` unlocks every shader control, the interactive **Geodesic & Flamm Embedding Lab**, and all 10 exact GR analytic telemetry readouts.

## Run Locally

```bash
node server.js
# Open http://127.0.0.1:4173
```

You can also host the static files directly on **GitHub Pages** (zero build step required).

## Automated Physics Verification (`11/11` Passed)

```bash
node tests/physics.test.js
```

Verified tests include:
- Null vector identity `η^μν l_μ l_ν = 0` (`< 1e-12`)
- Analytic derivatives vs central finite differences (`< 1e-7`)
- ADM normal observer `H = 0` outside, inside ergosphere, and inside horizon (`< 1e-12`)
- Strong-field `a = 0.998` Hamiltonian conservation (`< 1e-6`)
- Weak-field Einstein deflection matching `4M/b + 15πM²/(4b²)` (1PN + 2PN)
- Schwarzschild critical shadow `b_c = 3√3 M` (`5.196147` vs `5.196152`)
- Extremal Kerr `a = 0.998` D-shadow edges matching Bardeen (1973): `-2.11507 M` vs `-2.11087 M` (prograde), `+6.99667 M` vs `+6.99661 M` (retrograde)
- Morris-Thorne wormhole transit & constraint conservation (`< 1e-7`)
- Binary GW chirp frequency monotonicity & exponential ringdown decay
- Time Machine SR Lorentz `γ`, Miller's Planet ratio (`1 hr = 7.0 yrs`), and Morris-Thorne CTC offset
