# Prism `v2` Critique (Iterating -> `v3`)

Rendered from `src/assets/prism/build.ts` (`v2`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Huge leap: integrated faceted crystal spire framed by 3 brass ribs, structural tripod cradle anchoring the core, zero ring-to-cannon clipping, and clear twin outrigger emitters. |
| Surface Detail & Texture | 3 | Brighter titanium-silver alloy reads much cleaner, but 2 orbital spheres float detached from the tilted outer gyro ring (`front - lumen`, `3/4 - umbra`), and the glowing wing edge bars float slightly off the swept stabilizer fins. |
| Rig & Motion | 4 | Grounded `death - lumen` collapse looks convincing and clean. |
| Scale & Readability | 4 | Strong readability from `3/4`, `top`, and `gameplay - ingame`. Rear dorsal stabilizer fin looks small/sideways in `right - lumen`. |
| Budget Compliance | 5 | `lod0: 2180` (`900..2800`), `lod1: 532` (`260..750`), `2` draw calls, `10` bones, `1` influence/vertex. |

## Targets for `v3`
- Compute exact rotated Euler coordinates for the 4 orbital gyro spheres so every harmonic bead sits dead-center on the tilted outer torus ring with zero floating gaps.
- Seat wing leading-edge luminous trim flush into the swept stabilizer fins and add sculpted wingtip capacitor pods.
- Sculpt a bold raked dorsal tail stabilizer blade + glowing rear vernier thruster clearly visible in side and top profiles.
