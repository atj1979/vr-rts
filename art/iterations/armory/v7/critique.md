# Armory `v7` Critique (Iterating -> `v8`)

Rendered from `src/assets/armory/build.ts` (`v7`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Open-front arched weaponsmith hall with rear standing-seam pitched roof, twin chimneys, and peaked Armory crest banner. |
| Workshop / Drill Logic | 5 | Every Armory drill station (power-anvil + drop-hammer + tongs, 4 upright glowing lances, oil bath + dipping blade, open 3-shield bay) is clearly legible from all angles. |
| Surface Detail & Texture | 5 | Deepened satin slate-steel (`#949eab`, `roughness: 0.48`) + standing-seam battens on both `lod0` and `lod1` completely eliminated roof specular glare. |
| Scale & Readability | 5 | Glowing ridge skylight spine and inlaid anvil floor tracks make `top - lumen` and `gameplay - ingame` sharp and faction-distinct. |
| Budget Compliance | 5 | `lod0: 1474` (limit `80..3200`), `lod1: 694` (limit `24..750`), `2` draw calls. |

## Targets for `v8` (Final Polish)
- Add twin glowing portal wall-sconces flanking the front entrance piers, beveled corner plinth anchor blocks, and a ridge rear finial, then render full 33-shot studio/in-game suite + `turntable.webm` for final approval.
