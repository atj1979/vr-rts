# Armory — design brief

Kiln-hall (`footprint 3×3`, `hp 820`) that forges Darts and Ramparts and raises the squad crew cap.

## Silhouette

Low, broad, unmistakable military forge-hall (`3×3 m`) — clearly wider and heavier-shouldered than the tall central Foundry spire:

- Heavy chamfered fortress baseplate (`2.65 m`) with armored corner bastions.
- Twin vaulted furnace bays flanking a wide central production bay facing `+Z` (`muzzle` `[0, 0.9, 1.3]`).
- Overhanging bronze gantry beam with glowing lance-tempering forge slits and shouldered exhaust stacks.
- Armored visor hood + radiant team-glass strip across the front bay arch.

## Role cues

- Heavy ribbed roof armor and paired forge bays signal combat unit forging.
- Open forward bay door + gantry beam cue training drills (`Fit lances`, `Strike plates`, `Rack shields`, `Temper blades`).

## Budgets

| | |
| --- | --- |
| LOD0 triangles | 400–2,400 |
| LOD1 triangles | 120–550 |
| Draw calls | <= 2 per LOD (`hull` + `team_color`) |
| Footprint | `[3, 3]` |
| Versions | `v1`..`v3` (`APPROVED_ARMORY_VERSION` in `src/assets/approved.ts`) |
