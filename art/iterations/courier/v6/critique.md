# Courier `v6` Critique

Rendered from `src/assets/courier/build.ts` (`v6`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, and `gameplay_umbra_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Contoured meridian cage ribs hug the glowing crucible smoothly (`three-quarter-front_lumen_studio.png`), hip skirts soften the waist saddle, and hooded optic visor + rear louvers give unmistakable front/back orientation. Back belly still lacks a rear containment spine rib, and stovepipe legs/block feet look plain below the hip. |
| Surface Detail & Texture | 4 | `#96a1ad` brushed hull steel separates strongly across studio and `ingame` lighting (`gameplay_umbra_ingame.png`), with rich contrast against Umbra violet and Lumen gold cores. |
| Rig & Motion | 4 | Articulated waist, neck, and yoke align cleanly without clipping; gather/attack/death passes await final dynamic timing tuning. |
| Scale & Readability | 4 | `boundingRadius: 0.745`; basket hoop, molten orb, visor crown, and rear vents read smoothly across zoom levels. |
| Budget Compliance | 4 | `lod0: 2550` (`1500..3000`), `drawCalls: 2`, `15` bones, `512x512` textures (`stats.json`), though `lod1: 620` is approaching the `650` limit. |

## Targets for `v7`

1. Replace cylindrical stovepipes + plain spherical knees + rectangular brick feet with tapered thigh/shin armor plates, beveled knee greaves, rear ankle shock pistons, and splayed two-toe stabilizer sabatons.
2. Add a rear meridian spine rib (`ang = PI`) closing the crucible containment cage cleanly along the back view (`three-quarter-rear_lumen_studio.png`).
3. Trim minor non-silhouette trims from `lod1` to keep `lod1` safely around `480..540` triangles.
