# Foundry `v5` Critique (Iterating -> `v6`)

Rendered from `src/assets/foundry/build.ts` (`v5`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Aligned overhead gantry crane, crucible spout pouring molten glass directly into the center ingot mold, arched blast-furnace mouths, and raised cupola/chimneys create an unmistakable miniature glassworks silhouette. |
| Workshop / Drill Logic | 5 | Every Foundry drill (`foundry-pour`, `foundry-charge` staged billets, `foundry-quench` dual suspended blanks in cooling bath) reads clearly from front, 3/4, and top views. |
| Surface Detail & Texture | 4 | Clean warm industrial alloy; bridge crane beam is still a single plain horizontal bar, and the rear blast-furnace wall/chimneys would benefit from an elevated maintenance catwalk, truss bracing, and rear boiler drums. |
| Scale & Readability | 5 | Instantly recognizable at `gameplay - ingame` distance and cleanly represented on `lod1`. |
| Budget Compliance | 5 | `lod0: 1916` (limit `80..3200`), `lod1: 456` (limit `24..750`), `2` draw calls. |

## Targets for `v6`
- Add diagonal truss web bracing along the overhead pouring crane bridge + ladder rungs up the side A-frame column so crew access makes architectural sense.
- Add an elevated rear furnace catwalk bridge joining the twin chimneys behind the central cupola + rear boiler pressure drums and arched exhaust grates for rich back/3/4-rear craft.
- Shift flank buttresses cleanly clear of the A-frame diagonal struts.
