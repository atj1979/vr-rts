# Waystation — design brief

Forward drop-off depot and lookout (`footprint 2×2`, `hp 540`) placed beside distant resource veins.

## Silhouette

Lean, asymmetrical `2×2 m` relay mast and unloading deck — compact enough to tuck next to cliff veins while its tall beacon spire stays readable through fog and terrain:

- Stepped `1.8 m` unloading pad with chamfered dock bumpers and glowing team drop-off ring (`carry` `[0, 0.35, 0.7]`).
- Cantilevered sorting gantry arm supporting a hoisted glowing cargo prism above the pad.
- Tall narrow bronze relay pylon rising to `y ~ 1.65 m` crowned with an open-cage glass beacon (`muzzle` `[0, 1.35, 0]`).

## Role cues

- Ground-level glowing drop-off ring and crate rails signal Courier hauling.
- High-contrast beacon spire marks outpost vision radius (`sight 10`).

## Budgets

| | |
| --- | --- |
| LOD0 triangles | 250–1,800 |
| LOD1 triangles | 80–450 |
| Draw calls | <= 2 per LOD (`hull` + `team_color`) |
| Footprint | `[2, 2]` |
| Versions | `v1`..`v3` (`APPROVED_WAYSTATION_VERSION` in `src/assets/approved.ts`) |
