# Dart `v3` Critique

Rendered from `src/assets/dart/build.ts` (`v3`). Inspecting `contact.png`, `three-quarter-front_lumen_studio.png`, `anim_walk_lumen.png`, `anim_death_lumen.png`, and `lod1_three-quarter-front_lumen_studio.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Lance barrel seam is now seamless into the needle muzzle (`three-quarter-front_lumen_studio.png`), anchored side guide rails frame the breech cleanly, and leading-edge chevrons hug the swept wings without gaps. Head sensor chin still sits as a slight orthogonal step under the canopy nose. |
| Surface Detail & Texture | 4 | Brushed `#98a5b3` gunmetal separates sharply from shadow and arena floor while ankle collars and knee plates add mechanical weight. Under-chest sternum armor and rear thruster exhaust petals would complete the rear/ventral silhouette. |
| Rig & Motion | 4 | `walk` stride and ankle/hip pistons read strong (`anim_walk_lumen.png`), and `death` collapses low with wings lowered (`anim_death_lumen.png`), though the lance tip grazes the floor plane and `vaneR` hovers slightly above the flank; `lod1` leg segments also show minor bone-end gaps. |
| Scale & Readability | 5 | Leading-edge chevrons, glowing barrel spine, and swept delta span read instantly at all angles and tabletop distance (`contact.png`). |
| Budget Compliance | 5 | `lod0: 1556`, `lod1: 428`, `2` draw calls, `15` bones, `2` influences/vertex, `512x512` textures (`stats.json`). |

## Refinements for `v4`

1. Sculpt a canted jet-canopy visor fairing on `head` and add cheek cowl bevels so the front nose profile tapers continuously without a blocky lower lip.
2. Add ventral sternum stabilizer keel under `chest` plus segmented thruster cowl petals around the rear tail exhaust.
3. Close minor leg cylinder joint gaps in `lod1` so lower-detail limb silhouettes stay unbroken at distance.
4. Keep the lance needle above `y = 0` in `death` with a slight roll/slump and deeper `vaneR` fold, and add level optic `head` counter-pitch during `walk`/`run`.
