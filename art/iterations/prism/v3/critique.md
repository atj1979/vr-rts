# Prism `v3` Critique (Iterating -> `v4`)

Rendered from `src/assets/prism/build.ts` (`v3`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 4 | Exact rotated orbital spheres sit dead-center on the outer gyro ring, wing leading-edge strips and tip pods sit flush on the wings, and twin forward refractive cannons read cleanly. Rear dorsal fin in `right - lumen` still looks slightly rectangular/boxy. |
| Surface Detail & Texture | 4 | Crisp brushed titanium-silver hull with clean Lumen/Umbra separation; adding a front prow aiming optic on the hover deck will clarify forward directionality even further from top-down VR angles. |
| Rig & Motion | 4 | Grounded `death` pose and smooth orbital rings look solid; `attack` could push emitter recoil and harmonic ring flare further for stronger visual punch. |
| Scale & Readability | 4 | Clean silhouette at gameplay height (`gameplay - ingame`) and `lod1` parity is strong. |
| Budget Compliance | 5 | `lod0: 2432` (`900..2800`), `lod1: 532` (`260..750`), `2` draw calls, `10` bones, `1` influence/vertex. |

## Targets for `v4`
- Replace the boxy rear tail block with a sharp swept raked dorsal fin + twin angled tail stabilizer vanes flanking the glowing rear vernier nozzle.
- Add a sculpted forward prow lens cowl & glowing aiming crystal on the front rim of the hover deck so front-facing directionality is unmistakable in `top - lumen` and tabletop view.
- Punch up `attack` animation with visible emitter barrel convergence, harmonic ring expansion, and forward pitch.
