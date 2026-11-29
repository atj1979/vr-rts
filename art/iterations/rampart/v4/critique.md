# Rampart `v4` Critique

Rendered from `src/assets/rampart/build.ts` (`v4`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, `gameplay_lumen_ingame.png`, and `lod1_three-quarter-front_lumen_studio.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Heavy chest hearth brow, neck turret collar, chamfered ear sensor pods, and angled rear reactor manifold bridges unite the colossus silhouette cleanly (`three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`). |
| Surface Detail & Texture | 4 | Shield clamp ribs frame the glowing vertical chevron without ring intersections, and `#9ba5b1` brushed steel reads starkly across both lighting presets. Rear heat-radiator slots still poke 5mm past their bezel frames rather than nesting behind iron louvers. |
| Rig & Motion | 5 | `anim_attack_lumen.png` punches forcefully forward with counter-pivoted shield twist and hip surge; `anim_death_lumen.png` slams down realistically onto grounded shields and splayed knees. |
| Scale & Readability | 5 | Bold dual shield crests, pauldrons, turret visor, and rear vent slits separate cleanly on dark ground (`gameplay_lumen_ingame.png`, `boundingRadius: 0.749`). |
| Budget Compliance | 4 | `lod0: 2376` (`1600..3000`), `drawCalls: 2`, `13` bones, `512x512` textures (`stats.json`), though `lod1: 664` sits close to the `680` upper bound. |

## Final Polish for `v5`

1. Recess the rear reactor heat-radiator core behind horizontal iron louver slats (`three-quarter-rear_lumen_studio.png`) and tuck the horizontal Aegis shield slit cleanly flush against the brow seam.
2. Simplify non-silhouette manifold bridges in `lod1` so `lod1` drops comfortably into `~540..590` tris well inside `420..680`.
