# Foundry `v4` Critique (Iterating -> `v5`)

Rendered from `src/assets/foundry/build.ts` (`v4`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Massive leap over `v3`: open-bay glassworks layout immediately shows the rear blast furnace with twin chimneys & glowing cupola, overhead bridge crane pouring ladle, ingot molds, and quench bath trough. |
| Workshop / Drill Logic | 4 | All 3 Foundry VR drills (`foundry-pour`, `foundry-charge`, `foundry-quench`) are physically recognizable in the building. Crucible spout and pouring stream sit slightly off-center from the middle ingot mold (`front - lumen`), and left/right furnace mouths are partially tucked behind foreground stations. |
| Surface Detail & Texture | 4 | Warm brushed alloy (`#a3abb6`) reads 10x clearer than v3's near-black steel on both Lumen and Umbra. Rear furnace flanks (`right - lumen`) are still somewhat flat. |
| Scale & Readability | 4 | Pops cleanly on dark tabletop terrain (`gameplay - ingame`) with solid `lod1` parity. |
| Budget Compliance | 5 | `lod0: 1532` (limit `80..3200`), `lod1: 456` (limit `24..750`), `2` draw calls. |

## Targets for `v5`
- Align crane trolley, tilted pouring crucible spout, molten glass stream, and center ingot mold cradle (`z = 0.42`) along one crisp pouring line.
- Elevate and frame the 3 arched blast-furnace mouths with sculpted hearth lintels + add stacked raw shardglass billets beside the central mouth (`foundry-charge`).
- Enrich the quench trough with stepped stone curb walls, dual hanging glass blanks on the dip rail, and radiator fin pipes (`foundry-quench`), plus buttress ribs along the furnace flanks.
