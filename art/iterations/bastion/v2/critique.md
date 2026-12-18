# Bastion `v2` Critique (Iterating -> `v3`)

Rendered from `src/assets/bastion/build.ts` (`v2`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 3 | Octagonal ram gauntlets and heavy quad walker legs look much stronger, but the chest glacis reads like a tall flat rectangular wall (`front - lumen`) that buries the turret head and visor behind the upper collar. Slight gap visible between torso sides and shoulder blocks. |
| Surface Detail & Texture | 4 | Warm slate-steel hull (`#a4aeb9`) dramatically improved readability on dark tabletop terrain (`gameplay - ingame`), and the kiln grate chest is far superior to v1's flat box. |
| Rig & Motion | 4 | Dramatic heavy-mech collapse in `death - lumen` and forceful twin-fist slam windup in `attack - lumen`. |
| Scale & Readability | 3 | Pops nicely at tabletop distance, though burying the head visor reduces front-facing directional read. |
| Budget Compliance | 5 | `lod0: 1948` (`900..3000`), `lod1: 540` (`260..750`), `2` draw calls, `10` bones, `1` influence/vertex. |

## Targets for `v3`
- Reshape the torso into a broad, aggressively sloped fortress wedge (tapered inward at the waist and beveled back at the upper brow) so it stops looking like a vertical wall.
- Elevate and bring forward the armored turret head with a wide luminous cyclops visor slit, beveled brow cowl, and armored cheek plates so Bastion's face reads unmistakably from `front` and `3/4 front`.
- Add heavy armored shoulder bridge hinges connecting torso cleanly into stepped curved pauldrons (eliminating the side daylight gap).
