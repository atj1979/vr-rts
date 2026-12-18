# Prism `v1` Critique (Iterating -> `v2`)

Rendered from `src/assets/prism/build.ts` (`v1`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 3 | Clear hover-pedestal crystal spire silhouette with twin emitters, but the floating apex cone reads like a tacked-on arrowhead (`3/4 front`, `front`, `right`) and the lower crystal point hovers above the pedestal without a structural cradle. |
| Surface Detail & Texture | 3 | Clean silver/glass contrast on Lumen and Umbra, but inner gyro torus faces fall almost black in shadow (`front`, `right`) and the rear tail counterweight reads like a plain rectangular block. |
| Rig & Motion | 3 | Gyro rings clip right through the twin emitter housings (`front`, `3/4 front`). In `death - lumen`, tilting the whole hover pedestal sideways pushes one edge awkwardly off the ground plane. |
| Scale & Readability | 3 | Recognizable at tabletop distance (`gameplay - ingame`), though wider swept fins and stronger focusing lenses on the forward prongs would separate it further from Dart. |
| Budget Compliance | 5 | `lod0: 1956` (limit `900..2800`), `lod1: 494` (limit `260..750`), `2` draw calls, `10` bones, `1` influence/vertex, `512x512` textures. |

## Targets for `v2`
- Replace the tacked-on apex cone with an integrated faceted prism crown cradle + brass collar framing the central crystal.
- Add curved tripod cradle struts connecting the hover pedestal cleanly to the crystal's lower waist so nothing looks accidentally disconnected.
- Re-angle and widen the orbital gyro rings so they orbit clear of the twin emitter prongs with zero clipping.
- Sculpt the rear rudder & engine cowl as a tapered finned tail stabilizer instead of a boxy block.
- Fix the `death` animation so the pedestal settles flat on the mesa while the crystal collapses and rings tilt down.
