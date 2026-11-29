# Courier `v5` Critique

Rendered from `src/assets/courier/build.ts` (`v5`). Inspecting `stats.json`, `contact.png`, `three-quarter-front_lumen_studio.png`, `three-quarter-rear_lumen_studio.png`, `lod1_three-quarter-front_lumen_studio.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 3 | Metallic furnace cage rings (`collar`, `equator`, lower waist ring) anchor the glowing belly into an engineered vessel and pull the whole chassis together, though square rib tips jut slightly outside the dome curve; pelvis remains a raw rectangle cube and head cone lacks front/back directionality. |
| Surface Detail & Texture | 4 | Brushed `#939eaa` hull alloy separates strongly from `ingame` floors (`gameplay_lumen_ingame.png`) and copper accents give clean material variety; leg stovepipes and plain head cylinder still feel minimal next to Dart/Rampart `v5`. |
| Rig & Motion | 4 | Gait and gather basket hold pose well (`contact.png`), though `walk` head bob/look and `gather`/`attack` articulation await deeper pass polish. |
| Scale & Readability | 4 | Glowing furnace core, basket ring, and beacon stack read cleanly at tabletop scale (`boundingRadius: 0.745`). |
| Budget Compliance | 5 | `lod0: 2394` (`1500..3000`), `lod1: 576` (`400..650`), `2` draw calls, `15` bones, `512x512` textures (`stats.json`). |

## Targets for `v6`

1. Replace the raw rectangular pelvis brick with a faceted chamfered hip chassis, hip axle drum, and side hip armor skirts.
2. Add a directional forward sensor cowl + recessed glowing visor + rear chimney louver fins on `head` so front/back read distinctly from every angle.
3. Contour the vertical crucible ribs cleanly from collar ring -> equator ring -> waist ring so square rib ends never poke past the vessel curvature.
