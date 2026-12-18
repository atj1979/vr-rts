# Bastion `v1` Critique (Iterating -> `v2`)

Rendered from `src/assets/bastion/build.ts` (`v1`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 2 | Unmistakably chunky heavy siege profile, but the torso, head, shoulders, and gauntlets are overly sharp right-angle cubes (`3/4 front`, `front`, `right`) — reads too blocky rather than crafted glass-and-brass siege plate. |
| Surface Detail & Texture | 2 | Dark metalness-heavy hull appears nearly charcoal-black (`3/4 front`, `gameplay - ingame`), swallowing form on the dark mesa. The flat orange rectangle on the chest with a hoop sticking out above it looks like a pasted tile rather than a recessed kiln furnace. |
| Rig & Motion | 3 | Attack wind-up lifts the siege fists nicely (`attack - lumen`), but `death - lumen` stays nearly upright with only a slight forward tilt instead of collapsing under its own weight. Legs read as thin bent pipes between boxy toes and pelvis. |
| Scale & Readability | 3 | Broad silhouette is distinct, yet dark hull values cause it to blend into dark terrain (`gameplay - ingame`). |
| Budget Compliance | 5 | `lod0: 1400` (limit `900..3000`), `lod1: 616` (limit `260..750`), `2` draw calls, `10` bones, `1` influence/vertex, `512x512` textures. |

## Targets for `v2`
- Brighten and warm the hull alloy (`#a4adb9`, lower metalness `0.56`) so beveled planes catch studio and tabletop light cleanly.
- Sculpt an angled fortress glacis chest with recessed glowing kiln core + armored grill ribs instead of a flat orange box.
- Replace boxy cube pauldrons, head, and forearms with multi-tiered beveled armor plates, sloped brow visor, and flanged octagonal ram gauntlets.
- Beef up the quad walker legs with armored thigh shields, knee caps, and splayed hydraulic anchor feet.
- Overhaul `death` clip into a clear heavy-mech collapse (pelvis drops, torso pitches forward, fists slump onto the ground).
