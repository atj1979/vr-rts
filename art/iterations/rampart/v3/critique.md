# Rampart `v3` Critique

Rendered from `src/assets/rampart/build.ts` (`v3`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, `gameplay_umbra_ingame.png`, and `lod1_three-quarter-front_lumen_studio.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Negative chest yaw + right-shield thrust transforms `anim_attack_lumen.png` into an unmistakable heavy ram punch; shield-local construction keeps brow/chevron/plows sharp and aligned, while stepped layered pauldrons break up the side mass. |
| Surface Detail & Texture | 4 | `#96a0ac` forged steel separates crisply across lightings (`gameplay_umbra_ingame.png`). Minor flaws remain: chest core slightly peeks above top grille bar, shield center torus cuts through vertical T-glow slit, and the rear backpack (`three-quarter-rear_lumen_studio.png`) still shows a flat box face with an outward-protruding yellow strip. |
| Rig & Motion | 4 | `walk`, `run`, and `attack` read dynamically with visible hydraulic arm piston extension; `death` settles low onto its grounded edge (`anim_death_lumen.png`), though slightly deeper knee flex will plant the hull closer to ground. |
| Scale & Readability | 4 | Twin glowing shield crests, T-slits, pauldrons, and furnace stacks read solidly across all angles (`boundingRadius: 0.75`). |
| Budget Compliance | 5 | `lod0: 2548` (limit `1600..3000`), `lod1: 576` (limit `420..680`), `2` draw calls, `13` bones, `512x512` textures (`stats.json`). |

## Refinements for `v4`

1. Replace the overlapping shield boss `torus` with left/right flanking vertical clamp ribs + center armored stud cap so no metal ring intersects the vertical glowing shield emblem.
2. Add a sloped chest furnace brow plate & turret neck collar (`cyl`) enclosing the glowing core cleanly inside its cage ribs; sculpt chamfered ear-sensor cheek pods onto the turret helm.
3. Redesign the rear reactor backpack with recessed twin vertical heat-radiator louvers and angled manifold ducts bridging straight into both twin smokestacks (`three-quarter-rear_lumen_studio.png`).
4. Lower `pelvis` (`-0.25`) and deepen torso settle (`chest.x = 0.65`) in `death` for heavier grounded impact.
