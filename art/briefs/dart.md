# Dart — design brief

The Dart is Lumen Foundry’s light skirmisher (`speed 4.5, range 4.6`). Built at the Armory, it darts along cliff ridges, kites heavy squads, and punches glass bolts downrange. Umbra Compact fields the same chassis tinted to its own team color.

This design is original to Glassreach. It is a striding glass-lance runner: a forward-tilted metal spine on reverse-bent legs, swept glass capacitor vanes, and a long cantilevered resonant lance projecting forward (`+Z`). It must not look like a generic hoverbike, airplane, or humanoid soldier.

## Silhouette

Readable at tabletop scale from a meter away (`1 cell = 1 m`, scaled down on the mesa). At that distance it must contrast sharply against the vertical **Courier** kiln and the wide, square **Rampart** bulwark:

- Long, forward-projecting horizontal line: the glowing lance + shroud extend from chest to well past the nose (`z ~ +0.85`).
- Swept-back angular stabilizer vanes / capacitor wings flaring behind the shoulders (`z ~ -0.35`), giving an arrow/dart taper in top-down and 3/4 views.
- Lean waist and spring-heeled digitigrade legs (thighs forward, shins angled back) so the stance reads fast even in a still `idle` frame.
- Feet on the ground (`y = 0`), origin under center of mass, facing **+Z**, Y-up.

## Role cues

- A full-length segmented resonant glass **lance** along the right/centerline with focusing rings (`attack` recoils the rails and flares/thrusts the lance tip; `muzzle` sits at the lance tip).
- Twin angled **capacitor fins** that carry glowing team glass strips along their edges.
- Compact armored optics/sensor cowl (`head`) tucked low between the shoulders, aiming down the lance axis.

## Faction style

Lumen Foundry: brushed dark slate hull plates, brass/warm metal accents, clear glowing amber glass lance core, vane inlays, and optic slit on a material named exactly `team_color`. Umbra Compact swaps `team_color` cleanly to violet (`#7d6bff`) while neutral armor plates preserve edge contrast.

## Attachment empties

| Empty | Use |
| --- | --- |
| `muzzle` | Focal tip of the glass lance (`[0, 0.44, 0.86]`). Bolt origin in combat. |
| `carry` | Dorsal pack mount (`[0, 0.44, -0.04]`). |
| `selection_ring` | Ground marker (`[0, 0.03, 0]`). |

## Budgets

| | |
| --- | --- |
| LOD0 triangles | 1,400–2,800 |
| LOD1 triangles | 380–650 |
| Textures | 512×512 authored on canvas. No external files. |
| Materials | `hull` + `team_color` (at most 2 draw calls per LOD) |
| Draw calls | <= 2 per LOD |
| Bones | <= 30 |
| Influences | <= 4 per vertex |
| Clips | `idle`, `walk`, `run`, `attack`, `death`, `build`, `gather`, `work` at 30 fps |
| Required motion | Crisp sprint stride (`walk`/`run`), visible lance recoil/thrust (`attack`), crouch-collapse (`death`). |

LOD nodes are `dart_lod0` and `dart_lod1`.

## Versions

Each pass (`dart@v1` … `dart@v5`) stays loadable in the catalog and Gallery. `src/assets/approved.ts` selects the match version.
