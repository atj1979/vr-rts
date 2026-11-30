# Foundry `v3` Critique (Approved)

Rendered from `src/assets/foundry/build.ts` (`v3`). Inspecting `stats.json`, `contact.png`, `gameplay_lumen_studio.png`, and `turntable.webm`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Footprint | 5 | Stepped octagonal base, four angled buttresses, upper crown fins, and bronze containment halo create a commanding `3×3` command spire (`2.68×2.66×2.72m`). |
| Role Cues & Detail | 5 | Vertical kiln slits, cooling ducts, and lit guide lanterns framing the `+Z` hearth apron telegraph Courier drop-off at a glance. |
| Faction Contrast | 5 | Charcoal slate hull (`#59616a`), anodized bronze accents (`#c49652`), and emissive `team_color` core separate cleanly for both Lumen and Umbra. |
| Scale & Readability | 5 | Immediately distinct from lower Armory and compact Waystation at VR tabletop scale. |
| Budget Compliance | 5 | `lod0: 940`, `lod1: 308`, `2` draw calls (`stats.json`). |

## Decision

All criteria score `>= 4` and budgets pass. Approved as `APPROVED_FOUNDRY_VERSION = 'v3'` in `src/assets/approved.ts`.
