# Waystation `v4` Critique (Iterating -> `v5`)

Rendered from `src/assets/waystation/build.ts` (`v4`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Transformational redesign from bare beacon pad into an unmistakable miniature courier logistics depot with crate shelves, sorting bins, flux tank, and open unloading deck. |
| Workshop / Drill Logic | 4 | All 3 Waystation VR drills (`waystation-crates`, `waystation-sort`, `waystation-valve`) are immediately recognizable. In `right - lumen`, however, the jib crane arm clips straight through the sloped awning roof. |
| Surface Detail & Texture | 4 | Clean brushed alloy with vivid crate/tank accents across Lumen and Umbra; sorting bins and valve manifold can be sculpted with richer flared funnels, cage ribs, and valve stops. |
| Scale & Readability | 4 | Reads distinctly as a compact 2x2 supply depot even from `gameplay - ingame`. |
| Budget Compliance | 5 | `lod0: 868` (limit `80..3200`), `lod1: 344` (limit `24..750`), `2` draw calls. |

## Targets for `v5`
- Mount the jib hoist arm cleanly ABOVE the awning roof from a collared swivel hub on the corner beacon mast so zero roof clipping occurs from any angle.
- Upgrade the dual sorting bins into flared funnel hoppers with an overhead twin-chute sorting sign arch (`waystation-sort`).
- Wrap the flux tank in a vertical 4-rib brass pressure cage with top gauge dome and sculpt twin upper/lower lever stops around the pump handle (`waystation-valve`).
