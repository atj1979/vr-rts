# Prism `v4` Critique (Iterating -> `v5`)

Rendered from `src/assets/prism/build.ts` (`v4`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Forward prow aiming lens cowl, swept raked dorsal fin + twin tail stabilizer vanes, wide wingtip capacitor pods, and dual orbiting gyro rings form a super distinctive Tier-2 artillery craft from every angle. |
| Surface Detail & Texture | 4 | Brushed titanium-silver alloy (`#b5c1cf`, `roughness: 0.36`) reads cleanly across Lumen and Umbra with zero muddy shadows. |
| Rig & Motion | 4 | Stronger `attack` pitch and emitter convergence; at peak charge the expanding inner harmonic ring (`scale: 1.5`) nearly touches the top of the outrigger cannon housings. |
| Scale & Readability | 5 | Forward prow lens + twin forward spears + tall crystal spire make heading and role effortless to read in `top - lumen` and `gameplay - ingame`. |
| Budget Compliance | 5 | `lod0: 2580` (`900..2800`), `lod1: 576` (`260..750`), `2` draw calls, `10` bones, `1` influence/vertex. |

## Targets for `v5` (Final Polish)
- Raise `gyroInner` slightly (`+0.025m`) and tune its attack expansion so both orbital rings maintain clean clearance from the cannon housings throughout `attack`.
- Add final micro-accents on the upper crystal crown collar and outrigger struts, tune brushed pearl-titanium sheen, and render full studio/in-game stills + `turntable.webm` for final approval.
