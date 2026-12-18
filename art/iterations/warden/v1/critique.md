# Warden `v1` Critique (Iterating -> `v2`)

Rendered from `src/assets/warden/build.ts` (`v1`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 2 | Dramatic dorsal halo and twin lances establish a heroic silhouette, but `front - lumen` and `right - lumen` expose obvious floating air gaps between the hover skirt, torso, head, and shoulder blades. |
| Surface Detail & Texture | 3 | Warm bronze tone differentiates the Relic Hero from Lumen and Umbra, yet the torso and head are plain boxy cubes with a cone perched on top (`front - lumen`, `right - lumen`) and blunt pipe sleeves on the lances. |
| Rig & Motion | 3 | Twin lance framing and halo are expressive, but `death - lumen` remains mostly upright with arms slightly dipped rather than collapsing into the hover plinth. |
| Scale & Readability | 4 | Tall silhouette (`boundingRadius: 0.938`), glowing halo, and twin forward spears read distinctly even from tabletop height (`gameplay - ingame`). |
| Budget Compliance | 5 | `lod0: 1760` (limit `900..2800`), `lod1: 556` (limit `260..750`), `2` draw calls, `9` bones, `1` influence/vertex, `512x512` textures. |

## Targets for `v2`
- Bridge every floating gap: add a sculpted fluted waist/spine column + glowing core conduit joining plinth to torso, a collared neck gorget joining torso to helm, and armored shoulder yokes connecting the swept mantle wings to the torso.
- Replace the plain cube torso and cube head with a regal layered filigree cuirass, chevron breastplate, and elongated faceted reliquary crown helm.
- Sculpt tapered forearm vambraces, focus fins, and multi-ringed twin relic lances instead of bare cylinders.
- Rework `death` so the hero visibly sinks into its plinth with halo tilting backward and arms slumping down.
