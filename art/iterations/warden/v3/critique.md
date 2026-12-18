# Warden `v3` Critique (Iterating -> `v4`)

Rendered from `src/assets/warden/build.ts` (`v3`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Noble crowned sentinel helm with T-shaped reliquary visor, sleek tapered vambrace lances (zero elbow wedges), and fluted ceremonial hover skirt establish a true legendary Hero profile. |
| Surface Detail & Texture | 3 | Rich antique-gold bronze palette works well, but the thin swept brow horns catch a harsh pure-white specular glare hotspot at `3/4 front` and `3/4 - umbra`. Side/rear torso could use a dorsal reliquary spine housing and hip fauld armor plates. |
| Rig & Motion | 4 | Kneeling `death - lumen` is super expressive; `attack - lumen` can lean the torso and converge/thrust the twin lances more assertively. |
| Scale & Readability | 5 | Instantly unmistakable legendary hero silhouette from every angle including `gameplay - ingame` and `lod1`. |
| Budget Compliance | 5 | `lod0: 2320` (`900..2800`), `lod1: 632` (`260..750`), `2` draw calls, `9` bones, `1` influence/vertex. |

## Targets for `v4`
- Raise bronze roughness (`0.38`, `metalness: 0.44`) and sculpt thicker beveled crown wing-fins to eliminate the white specular flare hotspot on the helm.
- Add armored waist hip-fauld plates + dorsal spine reliquary cowl linking smoothly into the halo axle for rich side and 3/4-rear silhouette depth.
- Enhance `attack` clip with assertive forward lance thrust, subtle torso combat lean, and inner halo surge.
