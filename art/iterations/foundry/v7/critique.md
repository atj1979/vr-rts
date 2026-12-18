# Foundry `v7` Critique (Iterating -> `v8`)

Rendered from `src/assets/foundry/build.ts` (`v7`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Iconic open-bay glassworks silhouette on both `lod0` and `lod1` (molten pour stream & A-frame braces preserved cleanly in `lod1`). |
| Workshop / Drill Logic | 5 | Glowing inlaid floor casting channel visually links the 3 furnace mouths to the pouring crucible, molds, and quench trough. |
| Surface Detail & Texture | 5 | Balanced brushed industrial alloy with zero glare across Lumen and Umbra. |
| Scale & Readability | 5 | Crane trolley lantern and glowing floor runner make `top - lumen` and `gameplay - ingame` read instantly. |
| Budget Compliance | 5 | `lod0: 2832` (limit `80..3200`), `lod1: 560` (limit `24..750`), `2` draw calls. |

## Targets for `v8` (Final Polish)
- Add corner foundation anchor lugs, chimney cap brackets, and glowing slag-drain floor grates flanking the furnace apron, then render full 33-shot studio/in-game suite + `turntable.webm` for final approval.
