# Dart `v5` Critique (Approved)

Rendered from `src/assets/dart/build.ts` (`v5`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `lod1_three-quarter-front_lumen_studio.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Hooded canopy brow (`three-quarter-front_lumen_studio.png`), recessed rear thruster shroud (`three-quarter-rear_lumen_studio.png`), seamless needle lance, and swept chevron vanes form a cohesive directional striker silhouette from every angle. |
| Surface Detail & Texture | 4 | Brushed `#9daab8` steel alloy (`roughness: 0.36`) removes wing-face glare hotspots while maintaining clear panel lining, team-color trim, and anodized accents across `lumen` and `umbra` themes. |
| Rig & Motion | 5 | `lod1` hip-to-ankle joints bridge cleanly with zero air gaps (`lod1_three-quarter-front_lumen_studio.png`), `walk`/`run` keep canopy optics level on targets, `attack` recoil + coil flare stay well framed, and `death` collapses low onto a side-slump clear of `y = 0`. |
| Scale & Readability | 5 | Leading-edge chevrons, glowing barrel spine, and slender `boundingRadius: 0.781` arrow form separate effortlessly from the dark arena tabletop (`gameplay_lumen_ingame.png`). |
| Budget Compliance | 5 | `lod0: 1576` (limit `1400..2800`), `lod1: 552` (limit `380..650`), `2` draw calls, `15` bones, `2` influences/vertex, `512x512` textures (`stats.json`). |

## Decision

All criteria score `>= 4` and every budget passes cleanly. Approve `v5` in `src/assets/approved.ts`.
