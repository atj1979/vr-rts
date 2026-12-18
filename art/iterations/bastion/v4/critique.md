# Bastion `v4` Critique (Iterating -> `v5`)

Rendered from `src/assets/bastion/build.ts` (`v4`). Inspected `contact.png` and `stats.json`.

## Scores (1–5)

| Criterion | Score | Notes |
| --- | --- | --- |
| Silhouette & Proportion | 5 | Commanding wide-stance quad-walker siege juggernaut with proud armored visor turret, sloped glacis chest, bridged shoulders, rear reactor drum, and octagonal ram gauntlets. |
| Surface Detail & Texture | 4 | Cast shoulder ribs framing the recessed team stripes, forward running lights, flank armor plates, and rear reactor core add rich craft from front, side, and top. One upper shoulder edge still picks up slight studio specular flare in `3/4 - umbra`. |
| Rig & Motion | 5 | Expressive twin-gauntlet windup (`attack - lumen`) and weighty heavy-mech knee/torso collapse (`death - lumen`). |
| Scale & Readability | 5 | Bright visor, recessed kiln furnace, shoulder accents, and glowing ram knuckles separate crisply on dark tabletop terrain (`gameplay - ingame`) and `lod1`. |
| Budget Compliance | 5 | `lod0: 2216` (`900..3000`), `lod1: 568` (`260..750`), `2` draw calls, `10` bones, `1` influence/vertex. |

## Targets for `v5` (Final Polish)
- Tune satin forged-steel roughness (`0.41`, `metalness: 0.42`) and slightly steepen the outer pauldron bevel to eliminate the last top-edge specular highlight in `3/4 - umbra`.
- Add sculpted brow crest fillet and forearm collar detail, then render full studio/in-game stills + `turntable.webm` for final approval.
