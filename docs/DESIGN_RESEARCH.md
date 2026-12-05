# What makes a VR RTS feel good

Short design read for Glassreach, checked against the game as it stands (tabletop mesa, Lumen / Umbra, Couriers through Relic Warden, three input paths). Sources are the Brass Tactics Gamasutra series, the Skyworld UI deep dive, Final Assault and Townsmen VR reviews, the Demeo comfort notes, and the FDG paper *Rethinking Real-time Strategy Games for Virtual Reality*.

## Readability at tabletop scale

Brass Tactics and Final Assault both live or die on whether a fight is readable when the battlefield is a model on a table. Final Assault’s useful trick is a scale knob: large enough to watch a duel, small enough to see the whole front. Skyworld used a round table so one seated view plus a turn of the board covers the map.

Glassreach already draws team-tinted meshes, selection rings, health bars on hurt or selected units, order lines, and a desktop minimap. What is still hard to read from across the room is *where* something just went wrong. `underAttack` was a toast (“Umbra is pressing the claim”) with no position, so a player leaned over one vein could miss a fight on the far lip.

## Hand-based command

Brass Tactics landed on point-from-the-shoulder and hold-to-select, release-to-send. It feels like one gesture, but it is easy to command by accident and it fights a classic RTS select-then-order model. Skyworld kept the verbs few and let you grab a piece from a distance so nobody has to lean through the board.

Glassreach already has that distant point: trigger or pinch selects or commands, drag box-selects, and the same orders exist on mouse and on touch (tap, hold-to-command, two-finger tap). That scheme is the one players have learned. New orders should be new verbs on that scheme, not a second command grammar.

## Comfort and locomotion

Every one of these games moves the board, not the player. Brass Tactics found that dragging the map with your hand is calmer than sliding it with a stick. Demeo adds a tilt so a long session does not mean an hour of looking down. Two-hand scale is fine if it is occasional.

Glassreach grabs, yaws, and scales the mesa, and it never dollies the headset. It did not tip the table. On a flat board the near edge is in the lap and the far edge is a neck bend. A lean that stays on the table (the head does not move) is the missing comfort control, and it has to exist for a mouse and a finger too.

## Tactile feedback

Brass Tactics only kept cranks that felt good once audio and haptics were on them. Skyworld’s panels are chosen, then they stick to the hand until you let go, so the click is a physical release. Townsmen’s pleasure is the grab-and-drop itself.

Glassreach already has synthesized glass-and-brass tones for select, command, place, hits, and the alarm. Controllers and phones were silent in the hand. A pulse on those same moments, plus a visible rim flash so a desktop without a motor still gets the confirmation, is the gap. Haptics should be optional; some players get tired of buzz.

## Pacing and APM

Final Assault is a brisk lane fight and still made people queasy when the board was thrown around for an hour. Townsmen is the other pole: comfortable, and slow until the town is busy. VR hands cannot sustain StarCraft APM. Commands need to be chunky, and the match needs a length the player chose.

Glassreach is already the chunky kind of RTS: rallies, control groups, one Umbra opponent who thinks about once a second, drills that pause the match. The missing choice is how soon that opponent marches. A measured skirmish is the current game. A brisk one and a patient one let a session be a short sitting or a long claim without changing the rules.

## Silhouettes and team colors

Team color is a material, not a floating label. Lumen is amber, Umbra is violet, and the unit kinds already read differently (stilted Courier, lance Dart, plated Rampart, and the taller Prism, Bastion, and Warden). Health bars appear once a unit is hurt or selected, which keeps a healthy army from turning into a row of widgets. No change needed there for this pass.

## Information and diegesis

Skyworld’s rule was: which fact, by the most direct object, at a comfortable place, and only when the player asks. A book glued to the controller was tiring. A panel you summon and then park was not. Brass Tactics used a palm-up palette and kept prices on the objects.

Glassreach puts resources, build, train, and stop on a wrist panel, and keeps the desktop HUD for the flat game. The minimap is flat-only, which is acceptable because the whole mesa is the map once you scale it. What was not diegetic was the attack warning. A glass spire on the spot, a chip that looks there, and a wrist Glance button put that fact on the table.

## Onboarding

Townsmen’s campaign, taught by a small figure who can be dismissed, is why the sandbox is playable. A VR RTS that opens on a full base assumes mouse literacy the headset does not have.

Glassreach teaches hall drills with a ghost-hands example, and the flat help line states the touch verbs. The match itself started with no first action. A two-step coach — select a Courier, then send them — that clears when you do it, and that can be skipped, is enough. It should not block the pointer.

## AI and session length

Umbra already gathers, balances Flux and Sunstone, raises an Armory, defends the Foundry, and attack-moves once it has a squad. That is a real opponent, not a target dummy. It always marches on the same clock. Pace (brisk / measured / patient) is the session-length control: same opponent, different patience. Difficulty beyond that (personality, build-order variety) can wait.

## Gap analysis, in the order this pass should build

What is already in good shape: table grab / yaw / scale, three input paths, team-colored units, selection and health bars, order lines, wrist panel, chunky orders, fog, relics, the Relic Warden, hall drills, and a skirmish AI.

| Priority | Gap | Why it is first |
| --- | --- | --- |
| 1 | Diegetic strike beacon and a glance | You cannot answer a fight you cannot find. Highest cost of the missing information. |
| 2 | Haptics, with a visible confirmation and a mute | The audio is there; the hand is not. Confirms the orders players already give. |
| 3 | Table lean | Neck comfort for a long sit. Must not move the headset, and must work with mouse, touch, and a grab. |
| 4 | First-command coach | The match assumes you already know select-then-send. |
| 5 | Skirmish pace | Lets a session be short or long without a new ruleset. |

Explicitly left alone: the select-then-command grammar, faction colors, unit roster, biomes, the Relic Warden, navigation, and the asset pipeline.
