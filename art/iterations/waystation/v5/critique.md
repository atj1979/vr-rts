# Waystation `v5` Critique (Iterating -> `v6`)

Rendered from `src/assets/waystation/build.ts` (`v5`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Elevated corner beacon mast + swivel jib crane with tie-wire completely fixed the roof clipping (`right - lumen`), giving the depot a crisp asymmetrical supply-station silhouette. |
| Workshop / Drill Logic | 4 | Crate shelves (`waystation-crates`) and caged flux tank + twin-stop pump lever (`waystation-valve`) look awesome; however, the solid funnel collar box on the left sorting bins (`waystation-sort`) accidentally covered up the glowing bin contents (`3/4 front`, `front - lumen`). |
| Surface Detail & Texture | 4 | Clean brushed alloy, X-braced rear shelving, and crisp brass cage around the flux tank; rear awning framing and pipe manifolds can be enriched further. |
| Scale & Readability | 4 | Very clear compact 2x2 depot silhouette; restoring bright open-mouthed sorting bins will boost left-wing visual balance at tabletop height. |
| Budget Compliance | 5 | `lod0: 1160` (limit `80..3200`), `lod1: 344` (limit `24..750`), `2` draw calls. |

## Targets for `v6`
- Rebuild the dual sorting bins as hollow 4-walled open hoppers exposing glowing sorted cargo/chutes inside, plus angled parcel slides feeding into them (`waystation-sort`).
- Add pitched awning rafters, rear shelter cladding struts, and overhead pressurized flux conduit piping linking the flux tank across the roof to the corner beacon spire.
