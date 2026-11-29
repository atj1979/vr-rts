# Courier `v9` Critique (Approved)

Rendered from `src/assets/courier/build.ts` (`v9`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, `anim_gather-1.85_lumen.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Brushed titanium crucible cage (`collar`, `equator`, contoured ribs front & back), directional hooded optic visor + rear heat louvers, chamfered hip skirts, armored greave legs with 2-toe sabatons, extraction pincer boom, and welded 3-claw cradle hoop unify every angle (`three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`). |
| Surface Detail & Texture | 5 | `#9da9b6` alloy shell and anodized amber/violet accents read crisply across `studio` and `ingame` lighting without flat panel float or blown highlights. |
| Rig & Motion | 5 | `walk`/`run` stabilize optics while swinging yoke inertia cleanly; `gather` captures crystals securely inside welded hoop brackets (`anim_gather-1.85_lumen.png`); `attack` slams the pincer tool forcefully downward (`anim_attack_lumen.png`); `death` collapses solidly onto knees/flank with zero leftover floor artifacts (`anim_death_lumen.png`). |
| Scale & Readability | 5 | Balanced `boundingRadius: 0.736`; team core, chimney beacon, pincers, and cradle hoop separate effortlessly at tabletop altitude (`gameplay_lumen_ingame.png`). |
| Budget Compliance | 5 | `lod0: 2620` (`1500..3000`), `lod1: 610` (`400..650`), `2` draw calls, `15` bones, `2` influences/vertex, `512x512` textures (`stats.json`). |

## Decision

All criteria score `>= 4` (all `5/5`) and every budget passes cleanly. Approve `v9` in `src/assets/approved.ts`.
