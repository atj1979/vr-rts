# Courier v1 critique

Rendered from the procedural kiln-runner. Scores are 1–5 against `art/briefs/courier.md`.

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette readability at gameplay scale | 2 | From a meter away the figure is a warm dot on a stalk. The pontil and the side hoop drop out. Up close the mass is still a sphere, so the outline is a lollipop. |
| Role clarity | 3 | Hero shots show a pontil with a paddle and a hoop on the left. The hoop does not read as a cradle, and the gather still at 1.85 s does not show a load from the front three-quarter. |
| Faction style | 2 | Team color is a flat ball and a lamp slit. The glass plates are buried inside the sphere, and there are no conduits you can follow. Umbra turns the ball violet, which is a clear swap, and it still does not read as glass. |
| Originality | 4 | A flask on stilts with a chimney and a pontil is not an SCV, a probe, or a drone. |
| Polish and detail | 2 | The collar floats in the gap between flask and chimney. Legs are plain tubes. The hoop is a thin octagon. Surfaces are smooth primitives. |
| Animation read | 3 | Walk and run stride, and the gather crouch drops the pontil. The haul never appears in the front view. The build tap only lowers the paddle a little. Death folds the legs. |
| Budget compliance | 5 | LOD0 1700, LOD1 488, 2 draws, 15 bones, 2 influences, 512² textures, footprint 1×1. |

## Problems

- Glass plates are authored inside the flask, so they never catch light.
- The chimney, the floating ring, and the flask are three separate pieces with a gap.
- The cradle sits behind the flask, so a front three-quarter — the view you get at the table — hides the load even when `gather` scales it up.
- At tabletop scale the only surviving shape is the ball.

## Next version

- Squash the flask and seat glass plates on the outside of it.
- Hang a basket out to the model’s left, in front of the silhouette, and grow the shard inside it during gather.
- Bridge chimney to flask with a glass neck, and run conduits on the outside.
- Widen the build swing so the pontil tap reads in one frame.
