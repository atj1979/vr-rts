# Courier — design brief

The Courier is Lumen Foundry’s hauler. It gathers Shardglass and Fluxwell, carries a load back to a Foundry or Waystation, and taps a construction site to finish it faster. Umbra Compact fields the same chassis tinted to its own team color.

This design is original to Glassreach. It is a walking kiln: a glass crucible on a metal frame, a side cradle for the haul, and a glassworker’s pontil. It must not read as a StarCraft SCV, probe, or drone, and it must not use downloaded or third-party geometry, textures, or rigs.

## Silhouette

Readable at tabletop scale from about a meter away (the mesa is a diorama; the authored mesh is 1 m = 1 cell, then the table shrinks it). From that distance the figure is only a few dozen pixels tall, so the outline has to carry the identity.

- Taller than it is wide. A vertical chimney and lamp, not a low wedge and not a shield wall.
- Distinct from the Dart, which is a long horizontal glass lance, and from the Rampart, which is a wide low bulwark.
- Asymmetric: a cradle on the model’s left, a tool projecting forward on the right. The two sides must not collapse into one blob.
- Feet on the ground, origin at the feet, facing **+Z**, Y-up.

## Role cues

- A carrying apparatus (yoke / cradle) that reads even when empty.
- A visible load when the unit is carrying. The `gather` clip brings that load in from nothing as the tool lifts.
- A tool used for building: a pontil or kiln-iron, not a gun. The `build` clip taps with it.

## Faction style

Lumen Foundry: glass panels, light conduits, warm white metal, amber glow. Team color lives on a material named exactly `team_color` (glass, lamp, conduits, load). The hull stays a neutral metal so the silhouette survives a retint.

The same mesh is team-colored for Umbra Compact (violet `#7d6bff`). Umbra must still read as glass and light, not as a flat purple toy. Keep the team-colored area large enough that the faction swap is obvious at tabletop scale.

## Attachment empties

Model-space, meters. The game reads these names:

| Empty | Use |
| --- | --- |
| `carry` | Where the hauled crystal sits. The gather load and the in-match carry prop both use this point, in the cradle. |
| `selection_ring` | Ground ring under the feet. The match draws the selection marker here. |
| `muzzle` | Tip of the pontil. Couriers barely shoot; the empty exists so the shared combat path has an origin. |

## Budgets

| | |
| --- | --- |
| LOD0 triangles | 1,500–3,000 |
| LOD1 triangles | about 500 |
| Textures | 512×512, authored in code (canvas). No downloads. |
| Materials | A `team_color` material plus one hull material |
| Draw calls | At most 2 per LOD (one hull mesh, one team mesh). The other LOD is hidden. |
| Bones | At most 30 |
| Influences | At most 4 per vertex |
| Clips | `idle`, `walk`, `run`, `gather`, `build`, `work`, `death`, keyed at 30 fps. `attack` is optional. |
| Required motion | At least idle, walk, gather (load appears), and build. |

LOD nodes are named `courier_lod0` and `courier_lod1`. Desktop shows lod0. A WebXR session shows lod1.

## Versions

Each pass is `courier@v1` … `courier@vN` (five at most) and stays loadable. The one-line config in `src/assets/approved.ts` names the version the match uses.
