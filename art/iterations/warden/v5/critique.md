# Warden `v5` Critique (Approved)

Rendered from `src/assets/warden/build.ts` (`v5`). Inspected `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `lod1_three-quarter-front_lumen_studio.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Tall crowned reliquary sentinel with zero air gaps across waist, gorget, and shoulder yokes; beveled wing-crest helm with T-visor, layered hip faulds, dorsal spine cowl, rotating spoked halo, flush shoulder emblems, and twin tapered relic lances establish an unmistakable legendary Hero silhouette. |
| Surface Detail & Texture | 5 | Burnished antique-gold bronze patina (`#bdb092`, `metalness: 0.39`, `roughness: 0.42`) eliminates all white specular hotspots (even during `attack` lean) while separating Warden visually from standard Lumen and Umbra hulls. |
| Rig & Motion | 5 | Heroic forward combat lean + twin lance convergence + halo expansion in `attack`, graceful hovering `idle`/`walk`/`run`, and solemn kneeling `death` collapse into the fluted plinth. |
| Scale & Readability | 5 | Grandest unit silhouette on the mesa; glowing twin lances, halo ring, and gilded fluted skirt read immediately at tabletop height (`gameplay_lumen_ingame.png`) and on `lod1`. |
| Budget Compliance | 5 | `lod0: 2416` (limit `900..2800`), `lod1: 556` (limit `260..750`), `2` draw calls, `9` bones, `1` influence/vertex, `512x512` textures (`stats.json`). |

## Decision

All criteria score `>= 4` and every budget passes cleanly. Approve `v5` in `src/assets/approved.ts`.
