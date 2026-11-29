# Rampart — design brief

The Rampart is Lumen Foundry’s walking bulwark (`hp 220, speed 2.05, damage 20, range 1.45, radius 0.48`). Built at the Armory, it absorbs volley fire, anchors choke points, and smashes targets up close. Umbra Compact fields the same chassis tinted to its own team color.

This design is original to Glassreach. It is a heavy siege bastion-walker: broad ceramic-metal carapace, dual armored fortress tower shields angled ahead (`+Z`), twin piston-driven siege legs, an inset pressurized glass hearth behind rib guards, and heavy crusher rams. It must not read as an enlarged Courier or a generic tank on tracks.

## Silhouette

Readable at tabletop scale (`1 cell = 1 m`) from a meter away:

- Broad and planted rather than tall or needle-like: armored shoulders + outward-splayed shield wings create a massive frontal silhouette (`~0.85m` wide, `~0.92m` tall).
- Distinct twin **bastion shield slabs** framing the chest in a subtle V-wedge (`+Z`) with glowing glass seams/viewports and bevelled armor lips.
- Thick hydraulic legs set wide (`x = ±0.24`), heavy three-toe/slab foot pads (`y = 0`), origin between feet, facing **+Z**, Y-up.
- Compact crowned furnace cowl + shoulder exhaust stacks behind the head slit so the back and top views also read like heavy armor.

## Role cues

- Heavy front **bulwark shields** with braced hydraulic arms (`idle` holds guards braced; `attack` winds one shield/ram arm back and slams forward; `walk` lumbers with clear weight shift).
- Pressurized **furnace core** visible between the shield leaves (`team_color` emits warm amber / Umbra violet through slotted vents).
- Vent stacks & heavy riveted carapace plates distinguishing thick armor (`hull` dark armor + bevel trim) from the fragile Courier kiln and fast Dart skimmer.

## Faction style

Dark weathered ceramic-metal carapace (`hull`) with riveted bevel seams, contrasted with glowing slotted `team_color` hearth windows, shield edge trim, optic visor bar, and ram cores. Switching to Umbra Compact (`#7d6bff`) clearly flags allegiance from every angle without turning the armor into solid purple plastic.

## Attachment empties

| Empty | Use |
| --- | --- |
| `muzzle` | Forward slam/discharge focus (`[0, 0.54, 0.64]`). |
| `carry` | Upper carapace mount (`[0, 0.52, -0.04]`). |
| `selection_ring` | Ground marker (`[0, 0.03, 0]`). |

## Budgets

| | |
| --- | --- |
| LOD0 triangles | 1,600–3,000 |
| LOD1 triangles | 420–680 |
| Textures | 512×512 authored on canvas. No external files. |
| Materials | `hull` + `team_color` (at most 2 draw calls per LOD) |
| Draw calls | <= 2 per LOD |
| Bones | <= 30 |
| Influences | <= 4 per vertex |
| Clips | `idle`, `walk`, `run`, `attack`, `death`, `build`, `gather`, `work` at 30 fps |
| Required motion | Heavy weight-shifting stomp (`walk`), braced shield guard (`idle`), forceful shield/maul smash (`attack`), heavy kneel/topple (`death`). |

LOD nodes are `rampart_lod0` and `rampart_lod1`.

## Versions

Each pass (`rampart@v1` … `rampart@v5`) stays loadable in the catalog and Gallery. `src/assets/approved.ts` selects the match version.
