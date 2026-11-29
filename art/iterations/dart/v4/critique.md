# Dart `v4` Critique

Rendered from `src/assets/dart/build.ts` (`v4`). Inspecting `stats.json`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_death_lumen.png`, `lod1_three-quarter-front_lumen_studio.png`, and `gameplay_umbra_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Tapered barrel-to-needle lance, swept chevron wings, and ventral sternum keel give strong directional predation. Minor blemishes: rear spherical thruster bead pokes proud behind the exhaust shroud (`three-quarter-rear_lumen_studio.png`), and front visor lip slightly overhangs the lower brow rather than nesting underneath a sleek canopy hood. |
| Surface Detail & Texture | 4 | Brushed slate alloy (`#9ba8b6`) and Umbra violet team trim read well across lightings; slightly lowering hull gloss (`roughness: 0.36`) will tame specular glare hotspots visible on flat tilted wings in `anim_death_lumen.png`. |
| Rig & Motion | 4 | `death` slump rests low with clear lance tip clearance (`anim_death_lumen.png`) and `walk` keeps canopy optics level. Only structural gap left is `lod1` hip-to-pelvis axle and shin-to-ankle contact (`lod1_three-quarter-front_lumen_studio.png`). |
| Scale & Readability | 4 | Crisp `gameplay_umbra_ingame.png` silhouette at tabletop zoom (`boundingRadius: 0.778`); widening the leading-edge team bevel slightly sharpens far-camera faction contrast. |
| Budget Compliance | 5 | `lod0: 1616`, `lod1: 500`, `2` draw calls, `15` bones, `2` influences/vertex, `512x512` textures (`stats.json`). |

## Final Polish for `v5`

1. Replace the proud rear sphere bead with a recessed chamfered thruster shroud enclosing a flush glowing plasma disc, keeping tail finlets crisp along the spine.
2. Nest the `head` optic visor cleanly under an overhanging tapered raptor brow cap so no stepped chin block breaks the nose line.
3. Add a compact `lod1` pelvis hip axle and extend `lod1` shin length flush into the ankle cuff so zero air gaps appear at LOD transition.
4. Soften hull roughness slightly (`0.30 -> 0.36`) to eliminate wing flat-glare whiteouts and slightly widen the leading-edge team stripe (`+12%` chord) for razor gameplay clarity.
