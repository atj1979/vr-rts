# Foundry — design brief

Central command hearth (`footprint 3×3`, `hp 1500`). Trains Couriers and receives Shardglass and Fluxwell deliveries. Losing it loses the mesa.

## Silhouette

Tall central glass crucible tower anchored on a wide stepped bronze-and-slate foundation (`3×3 m`). Must dominate the skyline against lower Armories and compact Waystations:

- Two-tier chamfered octagonal plinth spanning `2.7 m` wide, leaving perimeter clearance inside the `3×3` footprint.
- Four arched bronze buttress ribs sweeping up from the plinth corners to clasp a central glowing glass crucible (`y ~ 0.6–1.7 m`).
- Elevated containment ring collar + suspended glass resonance shard hovering above the stack (`y ~ 2.15 m`).
- Forward pouring apron (`+Z`) with glowing kiln troughs framing the courier drop-off zone.

## Role cues

- Central furnace core and vertical kiln slits glow hot team color (Lumen amber / Umbra violet).
- Wide forward hearth apron cues Courier delivery (`carry` point `[0, 0.4, 1.2]`).

## Budgets

| | |
| --- | --- |
| LOD0 triangles | 400–2,400 |
| LOD1 triangles | 120–550 |
| Draw calls | <= 2 per LOD (`hull` + `team_color`) |
| Footprint | `[3, 3]` |
| Versions | `v1`..`v3` (`APPROVED_FOUNDRY_VERSION` in `src/assets/approved.ts`) |
