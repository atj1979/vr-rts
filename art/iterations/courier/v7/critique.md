# Courier `v7` Critique

Rendered from `src/assets/courier/build.ts` (`v7`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `lod1_three-quarter-front_lumen_studio.png`, and `anim_walk_lumen.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Sculpted thigh armor, beveled knee greaves, ankle pistons, and forked two-toe sabatons ground `walk` and `run` poses with clear mechanical articulation (`anim_walk_lumen.png`). Rear spine rib sits slightly inside the rear belly sphere (`-0.115`), and the inner cradle liner torus (`basketLiner`) floats disconnected in mid-air inside the hoop when empty. |
| Surface Detail & Texture | 4 | `#98a3af` brushed steel holds distinct specular definition across legs, collar ribs, and directional hood. The right extraction arm still reads as a thin pole with a single flat blade rather than a multi-part mechanical tool. |
| Rig & Motion | 4 | Knee greaves and ankle pistons track cleanly through deep `walk` stride (`anim_walk_lumen.png`); gather/attack/death choreography remains on `v4` timing and needs `v9` polish. |
| Scale & Readability | 4 | `boundingRadius: 0.746`; forked feet, crucible ribs, visor hood, and carrying ring separate clearly across camera distances. |
| Budget Compliance | 4 | `lod0: 2606` (`1500..3000`), `drawCalls: 2`, `15` bones, `512x512` textures (`stats.json`), though `lod1: 644` sits just 6 triangles below the `650` limit. |

## Targets for `v8`

1. Replace the floating `basketLiner` onion-ring inside `yoke` with anchored three-prong capture bracket jaws bolted to the containment hoop, plus a shoulder gimbal housing (`three-quarter-front_lumen_studio.png`).
2. Sculpt `tool` with an armored boom sheath, wrist hinge collar, twin angled extraction jaws, and recessed plasma chisel tip.
3. Shift the rear crucible containment spine rib outward `-0.025m` flush outside the rear belly surface (`three-quarter-rear_lumen_studio.png`) and trim minor non-silhouette trims in `lod1` down toward `~500..540` tris.
