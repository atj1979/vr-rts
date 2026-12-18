# Warden `v2` Critique (Iterating -> `v3`)

Rendered from `src/assets/warden/build.ts` (`v2`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 3 | Every floating air gap from v1 is bridged cleanly, and the silhouette reads strongly; however, the head blends into the neck like a single tall cone (`front - lumen`, `right - lumen`), and the wide tapered lance housings create bulky backward wedges on each elbow (`right - lumen`, `3/4 front`). |
| Surface Detail & Texture | 4 | Weathered antique-gold bronze and nested diamond relic heart look regal and distinct; hover plinth skirt would benefit from vertical gilded flute ribs for visual richness. |
| Rig & Motion | 4 | Kneeling `death - lumen` collapse and twin-lance `attack - lumen` pose read clearly and dramatically. |
| Scale & Readability | 4 | Tall haloed hero silhouette separates effortlessly from standard units at gameplay height. |
| Budget Compliance | 5 | `lod0: 2224` (`900..2800`), `lod1: 712` (`260..750`), `2` draw calls, `9` bones, `1` influence/vertex. |

## Targets for `v3`
- Replace the bulky triangular elbow wedges with sleek faceted vambrace sleeves + twin forward crescent guard prongs embracing each relic lance.
- Define a crisp silhouette break between neck gorget and helm: wider sculpted reliquary faceplate, sweeping winged brow crest, and glowing vertical optic slit so the head reads as a noble crowned sentinel rather than a continuous cone.
- Add fluted ceremonial armor ribs and glowing vertical energy slits around the hover plinth skirt, and trim LOD1 triangles comfortably under `600`.
