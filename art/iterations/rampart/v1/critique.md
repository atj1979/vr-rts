# Rampart `v1` Critique

Rendered from `src/assets/rampart/build.ts` (`v1` blockout). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 2 | `chest` reads as a rectangular crate with a spherical belly and flat shoebox head; front shields look like speaker doors with four plain puck studs; rear torso (`three-quarter-rear_lumen_studio.png`) is a flat vertical box wall. |
| Surface Detail & Texture | 2 | Dark `#6e767e` high-metalness hull crushes to near-black under `ingame` lighting (`gameplay_lumen_ingame.png`); shoulder armor caps are detached bevel wedges floating at the corners. |
| Rig & Motion | 2 | `attack` pose at `t = 0.50` shows almost no discernible lunge or shield ram relative to `idle` (`anim_attack_lumen.png`); `death` topples forward rigidly like a falling crate (`anim_death_lumen.png`). |
| Scale & Readability | 3 | Front chest core reads brightly when facing camera, but `top` and rear silhouettes lack glowing faction ridges (`gameplay_lumen_ingame.png`) and shoulder/shield profile feels narrower than heavy siege role requires. |
| Budget Compliance | 4 | `lod0: 2584` tris (getting tight against the `3000` ceiling due to sphere segments on `core` and knee joints), `lod1: 508`, `2` draw calls, `13` bones, `512x512` textures (`stats.json`). |

## Defects to Fix in `v2`

1. Replace the square crate `chest` + `head` with faceted angled bastion slopes (`taperBox` shoulder pauldrons, sloped front sternum cowls, chamfered rear reactor pack with twin furnace vent slats, and recessed visor turret cowl).
2. Redesign `shieldL`/`shieldR` as heavy beveled Aegis siege plates (`taperBox` canted forward/inward with recessed team energy window bars + lower ramming edge + articulated hydraulic arm struts), replacing the four speaker puck studs.
3. Lift hull armor to brushed forged steel-grey (`#8a949e`, `metalness: 0.58`) with upper crest/pauldron team trims so `top` and `gameplay` views separate boldly on the dark floor.
4. Overhaul `attack` with a braced forward shield-ram + shoulder punch peak tuned around `t = 0.45..0.55` (clear crouch, hip twist, shield converge), and rework `death` to buckle knees wide and drop torso onto shields naturally above `y = 0`.
5. Trim redundant sphere segments on `core` and leg joints so `lod0` drops comfortably into `~1850..2200` tris while sharply increasing silhouette craft.
