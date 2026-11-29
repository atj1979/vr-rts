# Courier `v8` Critique

Rendered from `src/assets/courier/build.ts` (`v8`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_gather-1.85_lumen.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, and `lod1_three-quarter-front_lumen_studio.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Sculpted armor boom sheath and twin extraction jaws look crisp on `tool` (`three-quarter-front_lumen_studio.png`), and rear crucible rib sits cleanly outside the dome (`three-quarter-rear_lumen_studio.png`). On `yoke`, the lower strut and radial bracket claws miss the rotated torus circumference plane (`ry = 0.6`), leaving the claws hovering inside the hoop opening. |
| Surface Detail & Texture | 5 | `#9ba7b4` steel armor, bronze accent rivets, forked sabatons, and glowing pincer chisel read crisply across all presets. |
| Rig & Motion | 3 | `anim_attack_lumen.png` differs only subtly from `idle`, and `anim_death_lumen.png` flips the chassis nose-down while a residual 2% scaled `load` tray box appears on the floor beside the toes. |
| Scale & Readability | 4 | `boundingRadius: 0.736`; silhouette separation is clear at all camera distances. |
| Budget Compliance | 5 | `lod0: 2632` (`1500..3000`), `lod1: 610` (`400..650`), `2` draw calls, `15` bones, `2` influences/vertex, `512x512` textures (`stats.json`). |

## Final Polish for `v9`

1. Weld both `yoke` support struts and all 3 capture bracket claws onto the exact `(cos 0.6, 1, -sin 0.6) * 0.12` circumference points of the carrier hoop so zero floating bracket gaps remain.
2. Shrink `hiddenLoad` floor-scale to `0.001` so unloaded clips leave zero stray floor geometry.
3. Upgrade `v9` animations: stabilize `head` pitch/yaw on `walk`/`run`, give `attack` a clear tool-slam lunge (`anim_attack_lumen.png`), and settle `death` into a heavy side-slump resting cleanly above `y = 0` (`anim_death_lumen.png`).
