# Dart `v2` Critique

Rendered from `src/assets/dart/build.ts` (`v2`). Inspecting `contact.png`, `three-quarter-front_lumen_studio.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Swept V-wings and wedge visor transform `top` and `three-quarter-front` into an unmistakable dart-head striker; legs read agile and digitigrade. Remaining blemishes: flat stair-step cut where the barrel cylinder overhangs the muzzle cone, and twin upper lance rails stick out too far forward without support collars. |
| Surface Detail & Texture | 3 | `#94a0ad` steel hull separates well from the dark floor (`gameplay_lumen_ingame.png`), though the bright yellow wing strips float slightly loose near the wing roots and wing surfaces need recessed ribs/strakes. |
| Rig & Motion | 3 | `attack` framing and recoil read cleanly now (`anim_attack_lumen.png`), but in `death` (`anim_death_lumen.png`) wrong Z-roll signs on `vaneL`/`vaneR` swing the wingtips stiffly upward instead of drooping naturally onto the ground, and pelvis remains too high. |
| Scale & Readability | 4 | `gameplay_lumen_ingame.png` shows crisp delta wings + orange barrel chevron even from tabletop scale (`boundingRadius: 0.773`). |
| Budget Compliance | 5 | `lod0: 1528`, `lod1: 404`, `2` draw calls, `15` bones, `512x512` textures (`stats.json`), comfortably below caps (and plenty of triangle room to tighten LOD0/LOD1 details). |

## Defects to Fix in `v3`

1. Align the electromagnetic barrel and muzzle cone so the front cylinder face meets the needle base flush at the front accelerator ring (no flat step-down cylinder lip).
2. Anchor dual lance side shroud rails neatly between the breech and middle accelerator ring (`#2`), replacing floating forward cantilever rods, and add side breech cooling vents.
3. Seat the `team_color` wing ribbons flush inside/along the leading wing taper and add stepped shoulder strakes so wings attach organically into the chest carapace.
4. Fix `death` wing droop directions (`+Z` on `vaneL`, `-Z` on `vaneR` to drop toward the floor), lower pelvis settle closer to ground, and open hips slightly wider.
5. Add ankle damper cuffs / knee armor bevels and enrich `lod1` detail slightly toward ~470 tris (safe margin above the 380 tri floor).
