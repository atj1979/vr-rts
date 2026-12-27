# Turnaround Studio & Animation Theater Templates

Use the live Rigger B files as working reference implementations rather than duplicating boilerplate:

- **Builder reference:** [src/assets/rigger_b/build.ts](../../../src/assets/rigger_b/build.ts)
- **Animation rig reference:** [src/assets/rigger_b/animate.ts](../../../src/assets/rigger_b/animate.ts)
- **Animation Theater reference:** [dev/rigger-b.html](../../../dev/rigger-b.html)
- **Unit spec reference:** [tests/rigger-b.spec.ts](../../../tests/rigger-b.spec.ts)

---

## 1. Turnaround `studio.html` Contract (for `render-turnaround.mjs`)

Your scratch `studio.html` must:
1. Import `THREE`, `RoomEnvironment`, and `build<Asset>()` from `/src/assets/<id>/build.ts` (Vite compiles TS live via `srv.transformIndexHtml`).
2. Render into a `1024×1024` canvas (`preserveDrawingBuffer: true`, `devicePixelRatio: 1`).
3. Use neutral studio lighting (`THREE.NeutralToneMapping`, `exposure ~1.06`, `#dedad0` backdrop, `RoomEnvironment` at `0.85`, soft `HemisphereLight`, directional key/fill/rim with `shadow.bias = -0.0012`, `normalBias = 0.04`, `radius = 4`).
4. Dynamically ground the rig inside `renderAngle` with a broad contact disc + per-foot AO ellipses positioned at `box.min.y`.
5. Implement the 2-pass Sobel depth + normal ink composite (hiding shadow planes during Pass B and flattening `userData.isCrystal` normals to `#8080ff`).
6. Expose exactly:
   - `window.renderAngle = (name, pose = 'turnaround') => { ... return true; }`
     - Support all 9 angle names: `000_front`, `045_front_right`, `090_right`, `135_back_right`, `180_back`, `225_back_left`, `270_left`, `315_front_left`, `top_down`.
     - For `top_down`, use a high ~65–72° elevated zenith camera (e.g., `(0, 7.2, 2.38)` looking at `(0, 1.02, 0.04)`) rather than a pure 90° nadir so lower limbs/facade/front focal features stay readable.
     - Pull camera distance slightly back when `pose !== 'turnaround'` so extended weapons/cranes never clip the frame border.
   - `window.__studioReady = true;` after the initial frame renders.

---

## 2. Interactive `dev/<id>.html` Animation Theater Checklist

- **Dual-style cached rigs:** `rigs = { realistic: build({ style: 'realistic' }), illustrated: null }` — lazy-build the second style on toggle for fast load and zero-hitch A/B swaps (`R` key) without resetting camera orbit or current clip time.
- **Lighting presets:** `Studio Dark` (`#22262e` slate cyclorama + radial floor spot + softbox HDRI + `ACESFilmicToneMapping`) and `Desert Light` (`#ddd4c3` sunlit backdrop) in Realistic mode; `NeutralToneMapping` + `#dedad0` in Illustrated mode.
- **Practical FX lights:** Drive muzzle/weld point light, visor/core light, and explosion flash light from `evaluate<Id>Clip()`'s returned `FxState`.
- **Clip controls:** Organized buttons for `Locomotion`, `Tasks`, `Deaths` (5 variants) + `Turnaround` reference.
- **Timeline bar:** `Play / Pause` (`P`), `<input type="range">` scrubber with `cur / dur` readout, speed selector (`0.25×`, `0.5×`, `1×`, `1.5×`).
- **Treadmill grid:** Radial-faded floor grid whose `offset.y` advances at `(groundSpeed * dt / planeSize) * repeat` during moving locomotion clips so stance foot lock is visually verifiable.
- **Shadow planes kept at `y = 0`** during animated clips (only snapped to `box.min.y` in static `turnaround`) so lifted swing feet and airborne debris are visibly real.
- **Register in `vite.config.ts`** under `build.rollupOptions.input`.
