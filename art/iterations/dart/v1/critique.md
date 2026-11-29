# Dart `v1` Critique

Rendered from `src/assets/dart/build.ts` (`v1` blockout). Inspecting `contact.png`, `anim_attack_lumen.png`, `anim_death_lumen.png`, and `gameplay_lumen_ingame.png`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 2 | Long forward lance reads, but dorsal square visor block and bulky flat rectangular vanes break the aerodynamic arrow taper; at gameplay distance it reads as a square T-bar rather than a needle striker. |
| Surface Detail & Texture | 2 | Near-black `hullDark` armor crushes together under `ingame` lighting (`gameplay_lumen_ingame.png`); flat boxy vanes lack aerodynamic ribbing or crisp bevel strips. |
| Rig & Motion | 2 | `attack` pushes `coil` rings excessively forward (`anim_attack_lumen.png`) and punches through the dorsal guide bar; `death` pitches `chest` forward so the nose plunges into the floor while legs jut awkwardly upward (`anim_death_lumen.png`). |
| Scale & Readability | 3 | `boundingRadius: 0.762` fills the `1x1` cell well, and the team-colored lance shaft separates from terrain, though rear chassis and wings read too dark from tabletop altitude. |
| Budget Compliance | 5 | `lod0: 2108` tris, `lod1: 544` tris, `2` draw calls, `15` bones, `2` influences/vertex, `512x512` textures (`stats.json`). |

## Defects to Fix in `v2`

1. Replace the square rectangular vanes (`vaneL`/`vaneR`) with swept tapered aero-blades angled tightly toward `-Z` and trim each blade with visible `team_color` bevel strips so top/gameplay views read as a streamlined arrowhead.
2. Sculpt a low-profile wedge sensor fairing (`head`) faired cleanly into the upper carapace instead of the boxy brick block, and slim/raise the dorsal rail cleanly clear of the sliding `coil` rings.
3. Taper the lance tip into a true sharp needle muzzle without a bulging tip cone.
4. Lift hull base albedo (`#6e767e` -> `#858f99`) and add dorsal spine team highlights so `gameplay_lumen_ingame.png` shows full silhouette separation instead of just an isolated barrel.
5. Rework `death` animation to collapse hips/knees low and pitch/roll the chassis laterally to rest flat above `y = 0`, and tune `attack` `coil` travel + recoil crouch so it stays framed cleanly.
