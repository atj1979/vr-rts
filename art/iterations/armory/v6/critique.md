# Armory `v6` Critique (Iterating -> `v7`)

Rendered from `src/assets/armory/build.ts` (`v6`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Standing-seam pitched rear roof, open front arched courtyard with interior knee-braces, twin rear chimneys, and armored buttresses form a commanding weaponsmith hall. |
| Workshop / Drill Logic | 5 | Central power-anvil + drop-hammer + tongs stand (`armory-hammer`), left upright lance rack (`armory-lance`), oil tempering bath with blade (`armory-temper`), and open right 3-shield bay (`armory-rack`) are all crystal-clear. |
| Surface Detail & Texture | 4 | Standing-seam roof battens dramatically reduced studio glare on `lod0`, though `lod1 - studio` drops the battens and still catches light brightly across the flat right roof slope. |
| Scale & Readability | 4 | Great 3/4 silhouette; adding a glowing ridge crest vent along the roof spine and glowing inlaid forge tracks around the anvil will elevate `top - lumen` and `gameplay - ingame`. |
| Budget Compliance | 5 | `lod0: 1438` (limit `80..3200`), `lod1: 610` (limit `24..750`), `2` draw calls. |

## Targets for `v7`
- Deepen satin gunmetal-slate roughness (`0.48`, `metalness: 0.34`, `#959fae`) and keep 2 lightweight roof battens on `lod1` so both LOD0 and LOD1 stay glare-free.
- Add a glowing ridge skylight louver along the roof spine + inlaid anvil floor guide bars to strengthen `top - lumen` and `gameplay - ingame` contrast.
