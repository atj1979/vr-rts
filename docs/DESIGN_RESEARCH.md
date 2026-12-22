# Shattered Frontier design research

The setting on `main` is now the Shattered Frontier (Redline Corps, Varn Brood, Aegis Wardens). The notes below still describe the tabletop rules this theme sits on.

> **Locked Product Targets**: **Quest VR is #1 priority** (Desktop and Touch are 1 step down). Target **~8-minute** skirmish match arcs and **15–25 second** (20s default) training drills.

What a tabletop VR strategy game needs, checked against the match that is already on `main` (through the iPhone touch pass, `b95643b`). This is a design note for later slices. It does not change rules, controls, or art.

Sources are the public postmortems and hands-on writeups linked at the bottom: Brass Tactics (Hidden Path / Resolution), Final Assault (Phaser Lock), Little Cities, Townsmen VR, and Demeo (Resolution). Demeo is turn-based. It is here because it is the clearest tabletop-in-a-headset reference for scale, comfort, haptics, and session length.

## What the match already is

Glassreach is a waist-high glass mesa, not a world you walk through. In a headset the head is the camera. Grip or a fist slides and yaws the table; a second hand scales it. Scale is clamped between `0.012` and `0.09`, and the match starts at `0.04`, so one cell is about four centimeters. That is miniature scale: a Courier is a small figurine, a Foundry is something you can cover with a hand.

Commands go through one action layer (`src/input`). Desktop uses click, shift-click, box, and right-click. Touch (iPhone Safari has no immersive WebXR) turns a tap into select, a hold of about 0.42 seconds into a command, a two-finger tap into a command, a drag into a pan, a hold-then-drag into a box, and pinch or twist into zoom and orbit. Controllers point with a ray; hand tracking pinches, fists, and pokes. The same orders exist on all three: move, attack-move, gather, assist, stop, hold, focus-volley, retreat, call idle couriers, three control groups, Armory and Waystation placement, and training.

The desktop HUD (stocks, minimap, selection card, dock) is hidden while presenting (`#hud.vr`). The wrist panel is the headset UI: stocks, crew, groups, the context slots, drill choices, and one line of selection or toast text. Hall drills already teach with a ghost-hand example before the clock, and the match can pause while you drill.

Feedback that already exists: team-tinted selection rings, intent-colored cursor, order lines, short ground pings, bolts, beams, and shockwaves, a white flash on damage (`flash = 0.14`), and synthesized WebAudio on a single master bus (select, command, place, ready, gather, hit, prism, bastion, alarm, win, lose, drill). Umbra gathers, balances Fluxwell and Sunstone, claims a relic, raises an Armory, pushes a Waystation, and attack-moves once it has a squad.

## Tabletop readability and scale

Brass Tactics settled on units a couple of inches high, plastic-army scale, after trying a nation-sized map. Players had to be able to touch a unit. A turntable that grew until it passed through the body felt wrong; dragging a flat map with the hand felt better, and seeing the real floor through gaps in the board kept people anchored. Even on that small board, units got lost. A health bar over every figure was rejected because it killed the toy.

Final Assault kept the battlefield small on purpose, referenced train sets, and treated silhouette as the whole identification system. Their art director's test was the wartime one: you should tell a Panzer from a Tiger at a glance, at the scale the table is played. They dropped fog and resource gathering so the eye stayed on the toys.

Demeo lets you tilt and turn the board so a long sitting is not a crane-neck. Guidance from tabletop-XR writeups is the same: short labels, bold type, and maps that do not hide the miniatures. Little Cities scales one grid from an armchair up to room scale and draws catchment as a circle on the ground, not a spreadsheet.

Glassreach is already in that scale band, and the gallery loop (silhouette tags, team tint, LOD, real-scale inspect) is the right art process. The hole is attention, not size. Fog hides the far side. The minimap that shows idle couriers in yellow and relics as diamonds is an HTML canvas, and VR turns that column off. Damage is a number in the selection card (`72 / 72`), which the wrist panel flattens to a single truncated line. A player looking at their Foundry cannot see a fight on the far rim.

## Hand-based command

Brass Tactics tried a laser, a flashlight cone, a lollipop sphere, a hand sphere, and gaze. The laser lost because the wrist is a shaky, tiring pivot: a small tremor is a large miss at the far side of the board. What shipped was a ray from the eye through the hand, so the shoulder does the aiming, plus hold-trigger to gather units and release to send them. One continuous gesture, both hands, two squads at once. They knew it would be hard to teach.

Final Assault put the build menu on a clipboard in the off hand and let you grab a unit and drop it on a lane, or drag a path with the trigger. Lanes meant a dropped unit did something without a second order. Little Cities uses a wristwatch for status and bubbles in the palm for building. Hand tracking there is pinch to place, fist-drag to pan, and the distance between fists to zoom, with a stabilized cursor because fingers jitter, and a tutorial that shows the gesture shape. Townsmen is point, drag, and drop, including picking up a villager and setting them on a task. Demeo skips the cursor: you play cards and roll a die.

Glassreach should keep the grammar it has. Select and command are different actions, and touch already uses the long-press as the command, not as the selection. Replacing that with Brass Tactics' hold-to-select would break desktop, the phone, and every binding profile at once. The wrist ray is the thing Brass found shaky at distance; a shoulder ray is worth trying later as its own profile, not as a replacement. Contextual orders (gather nearest, engage, focus, retreat, call idle) are already the grouping layer Brass wanted. They need to be obvious, not redesigned.

## Comfort

Every reference that feels good moves the board, not the player. Brass found that dragging the map with the hand was calmer than moving it with a stick or a mouse, and that a flick of the wrist had to be enough to cross the board or arms got tired. Townsmen's grab-locomotion made some players ill when scale and turn happened in the same gesture; people who were fine in Brass Tactics were not fine there. Demeo added tilt so you are not looking straight down for a whole session.

Glassreach already does the comfortable part: no locomotion, no forced camera, grab and scale are separate bindings, scale cannot grow into a room. It does not tilt the mesa, and the only "take me there" order is `camera.home`, which looks at your Foundry. There is no snap toward a fight. A snap must move the table, never the head.

## Haptics

Demeo's PlayStation VR2 pass is the concrete lesson: a short pulse when you take damage, a longer one when you are downed, and a different trigger weight when you pick up a miniature versus a die. The point is not rumble decoration. The hand confirms the verb your eyes might have missed.

Glassreach never calls a haptic actuator. A grip grab, a pinch select, a command, a building finishing, and the under-attack alarm are silent in the hand. Touch has no `navigator.vibrate` pulse either. Desktop has nothing to pulse, and that is fine.

## Audio and feedback juice

Little Cities treats every menu pop as a physical click. Final Assault draws the path you dragged so the order is still there after your hand leaves. Brass kept the board looking like toys and used motion and sound instead of labels.

Glassreach's synthesizer is the right kind of audio (no samples, glass and brass tones) and the combat drawings are already doing the juice work up close: a bolt, a prism beam, a bastion ring, an order line from the unit to its goal. Two limits:

- Sound is not in the room. `Sfx` feeds one master gain. A hit on the left rim and a hit on the right rim are the same headphone image, so audio cannot point.
- The under-attack event is `{ type: 'underAttack', owner }` with no place. It is throttled to twelve seconds, plays `alarm()`, and writes the toast "Umbra is pressing the claim". The HTML toast is hidden in VR. The wrist line is easy to miss if you are not looking at your arm. The ground ping used for relics lasts `0.6` seconds and is a flat ring, which does not read from the far side of a four-centimeter grid.

## Pacing suited to VR

Final Assault started as a full RTS and cut it. Their description of the failure is the one to remember: too many buttons, then, after cutting the economy, too much waiting. They kept a single ticking currency, lanes that push on their own, and matches short enough that the headset stays on. Brass grouped units so you would not click every soldier. Demeo shows the legal actions as cards so you do not memorize a list, and it refuses to let one player stall the table.

Glassreach's economy is already narrower than a desktop RTS: three spendable stocks, two placeable halls, a crew cap, train times from 6 to 16 seconds, build times of 9 and 12. Contextual orders and "call idle couriers" are the anti-APM tools. The drills are allowed to pause the match, which is the right answer to Townsmen's failure (attention split across the whole island, and the efficient move is to pick up every worker by hand).

What is still desktop-shaped is the open length. A match ends when a Foundry dies, and nothing pushes that moment into a headset-length sitting. Umbra will eventually march, but a careful player can sit in macro for a long time. Do not answer that by raising click-speed. Answer it by making the front of the fight obvious and, later, by giving Umbra a temperament that arrives.

## Silhouettes and team color

Final Assault's whole unit-readability argument is silhouette at table distance. Glassreach already tints `team_color` amber for Lumen (`#e39b3a`) and violet for Umbra (`#7d6bff`), and the gallery rejects "weak silhouette" on purpose. Courier, Dart, and Rampart have been through that loop. Prism, Bastion, and Relic Warden read more by their effects (beam, splash, twin arcs) than by a reviewed silhouette pass.

Do not add a bar over every figure. Brass was right that it stops looking like a toy. A wound should change the miniature: a glass crack, a shorter stance, a dimmer team tint, visible when you glance, and a precise fraction only when that unit is selected.

## Diegetic HUD

Little Cities keeps status on the wrist and choices in the palm, and almost none of the city is a settings menu. Final Assault's clipboard is a thing you hold. Demeo uses cards, tags, and a die, with short copy, because headset resolution eats paragraphs.

The wrist panel is the right object. It is also crowded: stocks, crew, a menu button, three group pills, up to a grid of drill buttons, context slots with 13px subtitles, and a 48-character status line, painted on a panel `0.22` by `0.24` meters. That is a lot of type for a Quest framebuffer at arm's length. The desktop selection card can keep the sentence (`blurb`, queue, boost). The panel should stay a set of large verbs. Anything you must notice while looking at the mesa — a fight, an idle crew, a relic — belongs on the mesa, not in a second paragraph on the wrist.

## Onboarding

Townsmen introduces one system per island beat, with an advisor. Little Cities unlocks services in order and, for hands, shows the gesture because people do not hold a pinch the same way. Demeo's lesson is a clear goal, a linear first path, and the player choosing when to move on.

Glassreach already has the right teaching shape inside a hall: one sentence, a ghost of the action, Skip example, then Start, and nothing is scored before Start. The skirmish has none of that. Quick Start drops you on the mesa with a Foundry, four resources you have not been told apart, and fog. The desktop help blurb is hidden in VR with the rest of `.help`. The first match needs four beats in that same ghost style — select the Courier, send it to glass, raise an Armory, answer the first contact — and a way to skip that is remembered. Not a new mode with its own controls.

## AI opponents

Final Assault's lanes are a design substitute for an interesting opponent: there is always a front. Glassreach's Umbra is one script (`src/sim/ai.ts`): economy, a building order, then a squad attack-move, thinking about once a second. It is a legal opponent. It is not yet a readable one. It does not announce a push, it has no second temperament, and the only difficulty is the map seed. A later slice can add a cautious and a pressing Umbra on the map picker. The first slice should make the push visible even if the script stays the same.

## Session length

Final Assault aimed at short, sharp battles so the headset did not become a chore. Demeo is a board-game sitting and designed the chair ergonomics for it; a campaign can run long enough that comfort features are doing real work. Glassreach should pick the short end. One claim on a 40×40 mesa, decided by a Foundry, is a good single session if the player can see the fight and Umbra actually arrives. A clock on the wrist is not the feature. A match you can finish before your neck complains is.

## Prioritized gaps

Ordered by what a player feels in the first match. Each one is meant as its own small change on top of the current sim, view, wrist panel, and action layer. None of them replace a system.

1. **Contact flares on the mesa.** When Lumen takes damage, raise a tall glass flare at that cell and keep it up long enough to see from the other end of the table. Cluster nearby hits. Remember the cell on the `underAttack` event. Desktop and touch get a tappable "Look" chip that recenters the camera. In the headset, Look slides the table (the existing `camera.focus` path) and never moves the head. The wrist shows the same verb while a flare is up. This is the highest-impact hole: VR currently hides the minimap and the toast, and the alarm has no place.

2. **Wound readability on the figurine.** A damaged unit or hall shifts its team tint and grows a short glass crack as health falls. The selected unit keeps a precise count on the desktop card and the wrist line. No bar over the army.

3. **Haptics for the verbs you already have.** Pulse the controller that selected, commanded, grabbed, or confirmed a building, and a stronger pulse on the alarm. On a phone, one short vibration for the command and a double pulse for the alarm. No new actions.

4. **Positional audio.** Play hits, the alarm, and "building ready" from the cell, through a panner on the existing synthesizer, so a turned head still points at the fight. Keep the master volume and mute.

5. **First-skirmish coach.** Four beats, ghost example, skip, remembered, using the drill's pattern and the current actions. Desktop, ray, pinch, and touch all drive the same buttons.

6. **Idle-courier motes.** The minimap already paints an idle Courier yellow. Put a small mote over the figurine so the headset, which has no minimap, can see it. `select.idle` and `order.callIdle` already exist.

7. **An inlaid map on the near edge of the table.** A small plaque you can poke, same data as the HTML minimap, calling `camera.focus`. Restores what `#hud.vr .side` removed without putting the HTML HUD back in the headset.

8. **An optional shoulder-ray profile.** Eye through the hand, as Brass shipped, bound as another builtin next to Hand-tracking. Leave the wrist ray in place until that profile is proven. Do not change touch or desktop.

9. **A second Umbra temperament.** Cautious and pressing, chosen with the map. Same units, same buildings, different timing. The flare from item 1 is what makes either temperament readable.

10. **A short-claim pace.** Tune the existing assault so a typical loss or win lands in one headset sitting. Do this after the fight is visible. Do not add a click-speed economy.

## What not to change

- The action layer, the three builtin profiles, and the touch gesture table. New verbs are new actions with bindings, documented in `docs/CONTROLS.md`.
- Select-then-command. Brass's hold-to-select fights the phone gesture and the desktop right-click.
- Locomotion, forced camera motion, and scale that can leave the tabletop clamp.
- Team colors, faction names, resource names, unit roster, and the procedural art rule.
- Health bars on every unit, and long copy on the wrist panel.
- The hall-drill example. Later teaching should copy it.

## Sources

- Patrick Lipo, "Brass Tactics: Evolving classic RTS interactions for VR", Game Developer, parts [1](https://www.gamedeveloper.com/design/brass-tactics-evolving-classic-rts-interactions-for-vr---part-1), [2](https://www.gamedeveloper.com/design/brass-tactics-evolving-classic-rts-interactions-for-vr-part-2), and [3](https://www.gamedeveloper.com/design/brass-tactics-evolving-classic-rts-interactions-for-vr---part-3) (2018). Table scale, map dragging, why the laser lost, shoulder ray, hold-to-select.
- [Final Assault hands-on](https://venturebeat.com/ai/final-assault-hands-on-this-vr-strategy-games-simplicity-is-its-sweet-spot) (VentureBeat) and [TechRaptor's interview with Michael Daubert](https://techraptor.net/gaming/guides/final-assault-melds-history-into-vr-rts). Silhouette, cutting the button count, short sessions. [PAX South preview](https://pixelkin.org/2019/01/28/pax-south-2019-preview-wage-tabletop-vr-warfare-in-final-assault/) for the clipboard, lanes, and train-set scale.
- [Little Cities review](https://www.uploadvr.com/little-cities-review/) (UploadVR) and [Meta's hand-tracking note](https://www.meta.com/blog/a-new-way-to-play-little-cities-adds-hand-tracking-support-today/). Wrist status, palm choices, gesture clarity, seated play.
- [Townsmen VR review](https://www.uploadvr.com/townsmen-vr-review/) (UploadVR) and the [Steam thread on grab locomotion](https://steamcommunity.com/app/749960/discussions/2/1700542332322924973/). One-system-at-a-time teaching, and why simultaneous grab-scale-turn feels worse than Brass.
- [Demeo on PlayStation Blog](https://blog.playstation.com/2023/02/22/how-demeo-is-a-ps-vr2-tabletop-rpg-for-people-intimidated-of-tabletop-rpgs/) (haptics, cards instead of memorized lists) and [Push Square's PSVR2 review](https://www.pushsquare.com/reviews/psvr2/demeo) (table tilt, damage pulse). [Resolution's UX note](https://www.resolutiongames.com/blog/demeo-one-year-anniversary-a-look-at-the-evolving-uxui-of-demeo) for information architecture. Neck strain and type size: [UX for XR, tabletop](https://xrpatterns.pintsizedrobotninja.com/archives/2919).
