---
name: threejs-asset-forge
description: >-
  End-to-end pipeline for creating high-fidelity, dual-style (Illustrated &
  Realistic PBR), animation-ready Three.js units, buildings, vehicles, and props
  in Shattered Frontier. Use when the user asks to design or build a new 3D
  unit, building, or prop from concept art through 9-angle turnaround refs,
  iterative judge-scored Three.js modeling, procedural PBR materials, grounded
  IK/task/death animations, or an interactive 3D Animation Theater.
---

# Three.js Asset Forge

Reusable 5-phase runbook distilled from **Rigger B** ([build.ts](../../../src/assets/rigger_b/build.ts), [animate.ts](../../../src/assets/rigger_b/animate.ts), [rigger-b.html](../../../dev/rigger-b.html)).

## References & Helper Script

- **Judge rubric & subagent prompt:** [references/judge-rubric.md](./references/judge-rubric.md)
- **PBR, ink-pass & rigging lessons:** [references/pbr-and-rigging-patterns.md](./references/pbr-and-rigging-patterns.md)
- **Studio & Animation Theater contract:** [references/studio-and-theater-templates.md](./references/studio-and-theater-templates.md)
- **Turnaround capture CLI:** [scripts/render-turnaround.mjs](./scripts/render-turnaround.mjs)

---

## Phase 1 — Concept & 9-Angle Turnaround References

Skip straight to Phase 2 if canonical reference images already exist.

1. Generate **1 canonical hero concept sheet** (neutral studio or action hero + small task vignettes, no text labels) via `image-generator`.
2. Generate **9 consistent turnaround views** on a flat neutral studio backdrop (`#dcd8ce`), matching the canonical hero:
   - Horizontal ring: `000_front`, `045_front_right`, `090_right`, `135_back_right`, `180_back`, `225_back_left`, `270_left`, `315_front_left`
   - Elevated view: `top_down` (~65–72° forward zenith so front silhouette, limbs/doors, and roof/back payload all read clearly)
3. Judge every angle in parallel using 3 `concept-fidelity-judge` subagents (see [judge-rubric.md](./references/judge-rubric.md)). Re-generate failing angles with targeted feedback.
4. **Canonical tie-breaker:** If AI turnaround angles disagree on a countable feature (e.g., canister rows, turrets, windows), lock the **canonical hero concept sheet** as the single source of truth before modeling.

---

## Phase 2 — Node-Safe Dual-Style Three.js Builder (`src/assets/<id>/build.ts`)

1. Guard every canvas texture helper with `typeof document !== 'undefined'` so the builder runs cleanly in headless Node unit tests (`npm test`).
2. Expose a clean hierarchical rig API:
   - `root: THREE.Group`
   - `joints` (typed groups for every articulated part: pelvis/base, torso/turret, head/dish, limbs/cranes, spinning tools, fingers/claws, etc.)
   - `attachments: { muzzle, carry, selection_ring }` (match `ATTACHMENTS` in `src/sim/defs.ts` where applicable)
   - `updatePistons()` / dynamic linkages (name linkage groups `'piston'` so explosion clips can hide them cleanly)
   - `setPose(pose)` for static turnaround & task preview poses
   - `dispose()` freeing every generated texture, geometry, and material
3. Support `options?: { style?: 'illustrated' | 'realistic' }` (default `'illustrated'`):
   - **Illustrated:** Matte painted enamel, panel seams, rivets, edge chipping, calibrated pewter steel (see the **sRGB double-linearization fix** in [pbr-and-rigging-patterns.md](./references/pbr-and-rigging-patterns.md)).
   - **Realistic PBR:** Paired `map` + Sobel heightfield `normalMap` + `roughnessMap` + `metalnessMap`, `MeshPhysicalMaterial` wear contrast, brushed/heat-blued alloys, optical glass/lenses.

---

## Phase 3 — Iterative Build → Render → Judge → Refine Loop (Target `>= 90%`)

1. Set up a scratch `studio.html` implementing `window.__studioReady` and `window.renderAngle(name, pose)` per [studio-and-theater-templates.md](./references/studio-and-theater-templates.md).
2. Render all 9 angles (plus optional task poses) via Vite + Playwright WebGL:
   ```powershell
   node .agents/skills/threejs-asset-forge/scripts/render-turnaround.mjs `
     --studio <path/to/studio.html> `
     --out <path/to/passN> `
     --poses gather:045_front_right,build:045_front_right,attack:315_front_left
   ```
3. Visually inspect key renders with `read_file` to catch clipping, floating feet, blown highlights, or framing issues immediately.
4. Dispatch **all 9 renders in parallel** to 3 `concept-fidelity-judge` subagents:
   - **Judge A (Front):** `000_front`, `045_front_right`, `090_right`
   - **Judge B (Rear):** `135_back_right`, `180_back`, `225_back_left`
   - **Judge C (Left & Top):** `270_left`, `315_front_left`, `top_down`
5. Apply ranked fixes by point impact in `src/assets/<id>/build.ts` (and camera/grounding tweaks in `studio.html`). Repeat until **>= 90%** across target angles or honest procedural plateau. Report exact uninflated progression (`Pass 1 → Pass N`) per angle.

---

## Phase 4 — Animation Rig (`src/assets/<id>/animate.ts`)

1. Define typed metadata `RIGGER_B_CLIPS`-style (`name`, `label`, `category`, `duration`, `loop`, `groundSpeed`).
2. Snapshot rest transforms (`ensureRestSnapshot` / `resetToRest`) so switching out of any explosion/destruction clip cleanly restores original offsets and hidden linkage groups.
3. Implement `evaluate<Id>Clip(rig, clipName, timeSec) => FxState`:
   - **Units — Locomotion (`idle`, `walk`, `run`, `haul`):** Use `solveSagittalLegIK` / `solve3DLegIK`, `sampleFootCycle`, and `maxHipYForReach` from `src/assets/rigkit.ts` so stance feet plant flat on `y = 0` with zero sliding; set `groundSpeed = (2 * halfStride) / (duration * stanceFrac)`.
   - **Units & Buildings — Tasks:** Choreograph every real gameplay role (`gather`, `build`, `work`, `attack`, `produce`, `radar_sweep`, `fire`, `mini_drill`, etc.).
   - **5 Destruction / Death Variants (`death`, `death_2`, `death_3`, `death_4`, `death_explode`):** Use `impactFall` and world-space `ballisticOffset` from `src/assets/rigkit.ts`; hide `'piston'` linkages during scatter; ground-seat resting bodies flush to `y = 0`.
   - Return FX telemetry (`toolRpm`, `muzzleGlow`, `visorGlow`, `explodeFlash`) to drive practical lights & VFX.
4. Provide `build<Id>Clips(rig, fps = 24): THREE.AnimationClip[]` to bake standard Three.js clips for `AnimationMixer`.

---

## Phase 5 — Interactive 3D Animation Theater, Tests & Verification

1. Create `dev/<id>.html` (modeled on [rigger-b.html](../../../dev/rigger-b.html)) with:
   - `Realistic PBR` ↔ `Illustrated` live toggle (`R`), `Studio Dark` ↔ `Desert Light` backdrop, `Ink` toggle (`I`), `Turntable` (`Space`)
   - Category buttons for locomotion, tasks, and 5 deaths
   - Timeline bar (`Play / Pause`, scrubber, `0.25×`–`1.5×` speed)
   - Scrolling floor treadmill grid tied to `clip.groundSpeed`
   - Register `<id>: path.resolve(root, 'dev/<id>.html')` in `vite.config.ts`
2. Add `tests/<id>.spec.ts` (registered in `tools/run-tests.ts`) asserting:
   - Headless Node safety across both `'illustrated'` and `'realistic'` styles
   - All joints & attachments present with finite world matrices
   - All clips evaluate without NaNs, grounded IK sole contact, active task FX, 5 deaths settled on `y ≈ 0`, scatter + clean rest reset, and non-empty baked `AnimationClip[]`
3. Verify everything passes:
   ```powershell
   npm run check:assets; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm test; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; npm run build
   ```
4. Launch Vite dev server and delegate live visual verification in the `browser` subagent (zero console/page/WebGL errors, style toggle check, clip switch & explosion scatter check).

---

## Production Integration Note (Quest VR & Large Battles)

Hero rigs like Rigger B (~18k tris, ~290 meshes, `MeshPhysicalMaterial.transmission`) look amazing in **Showroom / First-Person Drills / Animation Theater**. Before spawning 30–150+ units on the RTS tabletop:
- Merge & atlas materials into **2 draw calls** (`hull` + `team_color`) sharing one `1024²` `albedo + normal + ORM` atlas bound to a single `SkinnedMesh` (LOD0 ~2.5k–4k tris) + merged LOD1 (~600–1k tris) for `InstancedMesh` batching.
- Replace `MeshPhysicalMaterial.transmission` with glossy `MeshStandardMaterial` (`roughness ~0.08`, strong `envMapIntensity`, subtle Fresnel/emissive) to avoid the extra full-scene stereo transmission pass in VR.
- Add `teamMask` trims so Lumen vs Umbra stay readable from tabletop height.
