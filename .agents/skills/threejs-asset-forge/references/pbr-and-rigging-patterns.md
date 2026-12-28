# Battle-Tested Three.js PBR, Ink & Rigging Patterns

Lessons discovered while taking **Rigger B** from `53.4%` → `84.4%` avg (peaking `90.0%`) and upgrading it to live **Realistic PBR** + 14 grounded animations.

## 1. sRGB Double-Linearization Fix (Avoid Crushed Pitch-Black Metal!)

When a `CanvasTexture` has `tex.colorSpace = THREE.SRGBColorSpace` and is multiplied by `material.color`, Three.js converts **both** to linear space (`pow(c, 2.2)`):
- `#706c65` texture (`~0.16` linear) × `#6b6760` material color (`~0.14` linear) = **`0.022` linear** (pitch black!).

**Fix:**
- Keep weathered pewter/steel canvas textures **bright** (base `#b9b4a9`, mottling `160–208`).
- Use higher `material.color` values (`matSteel: #c2bcb2`, `matDarkSteel: #90897e`) and moderate `metalness` (`0.18–0.28`) in **Illustrated** mode so bevels, cage beams, and joints stay crisp and readable.
- In **Realistic PBR** mode, set `color: '#ffffff'` whenever using a `map` + `roughnessMap` + `metalnessMap` so the maps drive exact linear albedo directly (multiply `roughness: 1.0, metalness: 1.0` when supplying full maps).

## 2. Clean Sobel Depth + Normal Concept-Art Ink Pass

- Render **Pass A** (shaded color) with ground shadow planes visible.
- Render **Pass B** (view-space normals via `MeshNormalMaterial` + `DepthTexture` attached to `normalRT`) with **all shadow/floor planes hidden** (`visible = false`) so the ground disc never produces a fake horizon outline arc.
- Temporarily swap translucent/faceted hero meshes (tagged `obj.userData.isCrystal = true`) to a constant flat normal (`new THREE.MeshBasicMaterial({ color: '#8080ff' })`) during Pass B so Sobel draws only crisp outer silhouettes and never dark radial wireframe lines across crystal apexes.
- Use warm dark charcoal-sepia ink (`#2a221c`) instead of harsh pure black (`#000000`).

## 3. Non-Indexed Flat Facets (Zero Star-Burst Caps)

Indexed `CylinderGeometry` / `ConeGeometry` vertices share normals around apexes, causing dark pinched star-burst shading on crystals and sharp faceted roofs. Convert them with:
```ts
function makeFacetedGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}
```
Pair with `flatShading: true`.

## 4. Procedural Realistic PBR Pipeline (`style: 'realistic'`)

- Generate a grayscale **height canvas** alongside color, then convert via Sobel gradient kernel into a tangent-space **`normalMap`** (`NoColorSpace`).
- Drive wear realism with paired **`roughnessMap`** and **`metalnessMap`**:
  - Matte dusty enamel: `roughness ~0.74–0.84` (`#c0c0c0–#d6d6d6`), `metalness ~0.03` (`#080808`).
  - Bare chipped steel edges & raised alloy rivets: `roughness ~0.22–0.30` (`#3f3f3f`), `metalness ~0.90` (`#e5e5e5`).
- Add subtle **thermal temper bands** (straw → violet → steel-blue) on plasma/exhaust barrels.
- Use a custom procedural **studio softbox HDRI** (`PMREMGenerator` over emissive panel planes: overhead softbox, warm key strip, cool fill strip, rim panel, warm bounce floor) with `THREE.ACESFilmicToneMapping` so brushed alloy, chrome hydraulic rods, and glass lenses catch realistic highlights.
- **VR Performance Note:** `MeshPhysicalMaterial.transmission` (used for the hero optical lens dome & quartz crystals in the standalone viewer) triggers a second full-scene render pass — remove/replace it before shipping 30–150+ units into Quest VR battles.

## 5. Grounded 2-Bone Leg IK & Clean World-Space Ballistic Deaths

- Reuse `solveSagittalLegIK`, `solve3DLegIK`, `sampleFootCycle`, `maxHipYForReach`, `impactFall`, and `ballisticOffset` from `src/assets/rigkit.ts`.
- Measure exact `SOLE_HEIGHT` from the foot mesh when level (`foot.rx = foot.rz = 0`). During heel-strike / toe-off pitch, add vertical clearance `Math.abs(Math.sin(foot.pitch)) * halfToeLen` so tilted toe/heel edges never dip underground.
- Match any treadmill scroll speed strictly to stance speed: `groundSpeed = (2 * halfStride) / (duration * stanceFrac)`.
- Snapshot rest `.position`, `.quaternion`, and `.scale` for every joint on first evaluation (`ensureRestSnapshot`) and reset cleanly before every clip — vital after `death_explode`.
- Apply `ballisticOffset` in **world space** (transforming back via `obj.parent.worldToLocal(...)`) so rotated parent bones never launch detached chunks underground.
- Name dynamic hydraulic piston groups `'piston'` so `death_explode` hides them once wreckage separates (no spiderwebbing stretched rods).
- For final resting death poses, shift `root.position.y -= box.min.y * settleFactor` so collapsed units lie flush on `y = 0`.
