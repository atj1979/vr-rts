# Armory `v5` Critique (Iterating -> `v6`)

Rendered from `src/assets/armory/build.ts` (`v5`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Partial pitched rear roof + open front arched courtyard + peaked Armory chevron banner dramatically sharpen the military smithy silhouette. |
| Workshop / Drill Logic | 5 | All 4 Armory VR drills (`armory-hammer` horned anvil + hot plate, `armory-lance` 4 glowing lances, `armory-rack` open-frame 3-shield bay visible even from `right - lumen`, `armory-temper` oil bath + dipping blade) are clearly visible. |
| Surface Detail & Texture | 3 | The smooth right sloped roof panel catches stark white specular glare in `3/4 front` and `3/4 - umbra`; needs cast standing-seam roof ribs and higher roughness (`0.45`) plus rear exterior forge stonework/buttressing. |
| Scale & Readability | 5 | Strong distinct pitched-gable profile separates cleanly from Foundry and Waystation on the tabletop (`gameplay - ingame`). |
| Budget Compliance | 5 | `lod0: 1138` (limit `80..3200`), `lod1: 610` (limit `24..750`), `2` draw calls. |

## Targets for `v6`
- Add cast standing-seam roof ribs across both rear pitched roof slopes + raise roughness (`0.45`, `metalness: 0.38`) to completely eliminate the flat white specular glare hotspot.
- Add arched diagonal knee-braces inside the front smithy portal, heavy rear furnace buttresses & bellows manifold on the `-Z` wall, and a tool-tongs rack beside the central anvil.
