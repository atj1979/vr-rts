# Armory `v8` Critique (Approved)

Rendered from `src/assets/armory/build.ts` (`v8`). Inspected `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `lod1_three-quarter-front_lumen_studio.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Commanding open-colonnade weaponsmith hall with standing-seam pitched rear roof, flush rear eaves, twin rear chimneys, peaked Armory crest finials, interior knee-braces, and glowing front portal sconces (`three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`). |
| Workshop / Drill Logic | 5 | All 4 Armory VR drills are unmistakably visible inside the sunlit courtyard: horned central power-anvil + glowing armor plate + overhead drop-hammer + tongs (`armory-hammer`), left vertical 4-lance rack (`armory-lance`), front-left tempering oil bath with dipping blade (`armory-temper`), and open-frame right 3-shield bay (`armory-rack`). |
| Surface Detail & Texture | 5 | Deepened satin gunmetal-slate (`#929ca9`, `roughness: 0.48`) + standing-seam battens on both `lod0` and `lod1` completely eliminate roof specular glare while framing vibrant Lumen/Umbra forge glow. |
| Scale & Readability | 5 | Glowing ridge skylight spine, peaked chevron gable, and inlaid anvil floor tracks separate immediately from Foundry at tabletop height (`gameplay_lumen_ingame.png`) and on `lod1`. |
| Budget Compliance | 5 | `lod0: 1578` (limit `80..3200`), `lod1: 694` (limit `24..750`), `2` draw calls, bounds `2.84x2.25x2.96m` inside `3x3` footprint (`stats.json`). |

## Decision

All criteria score `>= 4` and every budget passes cleanly. Approve `v8` in `src/assets/approved.ts`.
