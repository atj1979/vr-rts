# Foundry `v8` Critique (Approved)

Rendered from `src/assets/foundry/build.ts` (`v8`). Inspected `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `lod1_three-quarter-front_lumen_studio.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Open-bay glassworks silhouette combining a twin-chimney vaulted blast furnace + glowing cupola behind an open truss bridge-crane casting floor, corner anchor bumpers, chimney cross-crowns, rear boiler drums, and an elevated chimney catwalk (`three-quarter-rear_lumen_studio.png`). |
| Workshop / Drill Logic | 5 | Every Foundry VR drill lives physically inside the building: 3 arched furnace mouths + staged shardglass billets (`foundry-charge`), aligned tilting molten crucible pouring directly into 3 glowing ingot mold cradles (`foundry-pour`), and a recessed quench trough with dual suspended cooling blanks (`foundry-quench`). |
| Surface Detail & Texture | 5 | Satin brushed industrial steel (`#9da6b2`, `roughness: 0.46`) with crisp Lumen/Umbra glow separation, glowing floor casting channel, slag grates, and zero harsh specular glare. |
| Scale & Readability | 5 | Reads effortlessly from tabletop VR height (`gameplay_lumen_ingame.png`), top-down (`top_lumen_studio.png`), and `lod1` (preserving the molten pour stream and A-frame crane at `560` tris). |
| Budget Compliance | 5 | `lod0: 2952` (limit `80..3200`), `lod1: 560` (limit `24..750`), `2` draw calls, bounds `2.82x2.56x2.99m` inside `3x3` footprint (`stats.json`). |

## Decision

All criteria score `>= 4` and every budget passes cleanly. Approve `v8` in `src/assets/approved.ts`.
