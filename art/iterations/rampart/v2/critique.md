# Rampart `v2` Critique

Rendered from `src/assets/rampart/build.ts` (`v2`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, `gameplay_lumen_ingame.png`, and `lod1_three-quarter-front_lumen_studio.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 3 | Multi-tiered shields, heavy furnace chest, broad pauldrons, and claw sabatons establish the heavy siege silhouette cleanly, though the chest furnace ring (`torus`) pokes upward past the front chest cornice like a handle, shoulder blocks look slab-sided from behind (`three-quarter-rear_lumen_studio.png`), and diagonal shield accents drift off-center along world Z rather than shield face normals. |
| Surface Detail & Texture | 3 | `#929ba6` forged steel reads cleanly in `ingame` lighting (`gameplay_lumen_ingame.png`), but flat rectangular yellow tiles on top of shoulders and shields read like thick glued slabs rather than recessed glowing inlays. |
| Rig & Motion | 2 | Positive `chest.y` (`+0.36`) in `attack` swung the `+X` right shoulder backward, cancelling `shieldRPos` forward thrust so `anim_attack_lumen.png` looks nearly indistinguishable from `idle`. `death` collapses lower cleanly, though right shield hovers slightly clear of floor. |
| Scale & Readability | 4 | `boundingRadius: 0.743` and glowing shield crests/core read clearly in `gameplay_lumen_ingame.png` across both themes. |
| Budget Compliance | 5 | `lod0: 2476` (limit `1600..3000`), `lod1: 552` (limit `420..680`), `2` draw calls, `13` bones, `512x512` textures (`stats.json`). |

## Fixes for `v3`

1. Invert `chest` yaw in `attack` (`ry = -smash * 0.42`) and add forward right-shield thrust (`+0.19 Z`, inward sweep `-0.35 Y`) so the right bastion ram bursts dramatically forward past the centerline at `t = 0.5`.
2. Transform shield plate, recessed glowing viewport slit, armored frame rails, and boss ring in shield-local coordinates before placing at `(sx, y, z)` so every shield trim aligns flush with zero normal drift.
3. Replace the oversized chest ring poking above the collar with sunken chest hearth collar bevels inside the chest cavity, and sculpt stepped layered pauldron bevels with thin slit light channels instead of flat yellow bricks.
4. Keep `lod0` ~`2050..2350` tris cleanly and deepen `death` crouch onto planted shield edge.
