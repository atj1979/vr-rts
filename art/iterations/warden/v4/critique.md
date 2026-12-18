# Warden `v4` Critique (Iterating -> `v5`)

Rendered from `src/assets/warden/build.ts` (`v4`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Crowned reliquary sentinel helm with thick beveled wing-fins, T-visor, layered hip fauld armor, dorsal spine cowl, rotating spoked halo, and twin tapered relic lances read unmistakably as a legendary Hero unit. |
| Surface Detail & Texture | 4 | Warm antique-gold bronze looks regal in neutral poses; a single small edge on the left crown fin still catches a brief white specular glint during the forward combat lean in `attack - lumen`. |
| Rig & Motion | 5 | Heroic forward combat lean + twin lance thrust + halo surge in `attack - lumen`, and solemn kneeling collapse in `death - lumen`. |
| Scale & Readability | 5 | Tallest, grandest unit silhouette on the mesa; luminous halo and twin lances read instantly from `gameplay - ingame` and `lod1`. |
| Budget Compliance | 5 | `lod0: 2392` (`900..2800`), `lod1: 632` (`260..750`), `2` draw calls, `9` bones, `1` influence/vertex. |

## Targets for `v5` (Final Polish)
- Tune satin antique-bronze patina (`roughness: 0.42`, `metalness: 0.40`) to eliminate the final specular glint during the angled `attack` lean.
- Add luminous gilded leading-edge trim along the swept winged mantle shoulders, trim `lod1` cleanly under `600` tris, and render full studio/in-game stills + `turntable.webm` for final approval.
