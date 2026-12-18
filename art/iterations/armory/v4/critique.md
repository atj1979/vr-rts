# Armory `v4` Critique (Iterating -> `v5`)

Rendered from `src/assets/armory/build.ts` (`v4`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Open-truss smithy courtyard with central horned power-anvil & rear twin chimneys is a huge upgrade over v3's closed black hut. |
| Workshop / Drill Logic | 3 | Central anvil (`armory-hammer`) and front-left oil bath (`armory-temper`) read clearly, but the solid right wall hides the shield rack (`armory-rack`) from `right - lumen`, and the left colonnade pillars partially obscure the 4 upright lances (`armory-lance`). |
| Surface Detail & Texture | 4 | Bright forged slate-steel reads cleanly on both Lumen and Umbra; front horizontal glowing bar cuts abruptly across the gable (`front - lumen`) instead of sitting harmoniously inside the pitched roof arch. |
| Scale & Readability | 4 | Strong tabletop silhouette (`gameplay - ingame`), though adding a partial pitched roof over the rear forge bay will separate its silhouette further from the Foundry's barrel vault. |
| Budget Compliance | 5 | `lod0: 994` (limit `80..3200`), `lod1: 506` (limit `24..750`), `2` draw calls. |

## Targets for `v5`
- Replace the solid right shield wall with an open-frame slatted armor display rack mounting 3 angled hexagonal shields visible from front, 3/4, top, AND right.
- Reposition and fan the 4 upright glowing glass lances cleanly inside the left rack + add a glowing tempered blade rising out of the front-left oil bath (`armory-temper`).
- Shelter the rear forge half under pitched slate roof panels while keeping the front anvil courtyard open-truss, and reshape the front glowing header into a peaked Armory chevron arch.
