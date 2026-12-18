# Foundry `v6` Critique (Iterating -> `v7`)

Rendered from `src/assets/foundry/build.ts` (`v6`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Overhead diagonal truss bridge crane, service ladder, vaulted furnace arch ribs, elevated rear chimney catwalk, and boiler drums give the Foundry rich 360-degree industrial realism. |
| Workshop / Drill Logic | 5 | All 3 Foundry VR drills read unmistakably from front, 3/4, and top views, with clean logical circulation from furnace mouths to pouring cradle and quench bath. |
| Surface Detail & Texture | 5 | Balanced warm industrial steel (`#a2aab6`, `roughness: 0.44`) with zero harsh glare and crisp Lumen/Umbra separation. |
| Scale & Readability | 4 | Strong tabletop read; `lod1 - studio` currently drops the molten pour stream and A-frame diagonals, and adding a glowing central work-floor casting channel + trolley beacon will elevate `top - lumen` and `gameplay - ingame`. |
| Budget Compliance | 5 | `lod0: 2784` (limit `80..3200`), `lod1: 456` (limit `24..750`), `2` draw calls. |

## Targets for `v7`
- Add a glowing inlaid molten floor runner / hearth channel on the workshop deck + crane trolley status lantern to boost `top - lumen` and `gameplay - ingame` read.
- Include lightweight molten pour stream and A-frame diagonal braces in `lod1` (~540 tris) for full Quest VR silhouette parity.
