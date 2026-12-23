# Shattered Frontier

A tabletop VR real-time strategy skirmish. The **Redline Corps** and a rival — the **Varn Brood** or the **Aegis Wardens** — contest six flat shard maps for **Crystal**, **Fuel**, and **Alloy**, contested relics, and the central **Fusion Core**. The battlefield is a diorama you can pick up, turn, and lean over.

Everything you see and hear is generated in the repo: three.js geometry, canvas textures, and WebAudio tones. No third-party models, textures, sounds, or font files. Hits, the contact alarm, and a finished hall play from that cell, so a turned head still points at them.

## Run

```bash
npm install
npm run dev
```

Open `http://localhost:5173/vr-rts/` (the Vite `base` is `/vr-rts/`, matching GitHub Pages).

```bash
npm test
npm run build
npm run preview
npm run test:xr
```

`npm run test:xr` runs the Playwright + IWER control suite (desktop, controllers, hands, wrist panel, remap) and records a WebM for each group under `tests/xr/artifacts/`.

`npm test` and `npm run build` both compile the AssemblyScript navigator before the simulation checks and the Vite bundle. The GitHub Actions runner does not need a separate toolchain install.

Production site, once Pages is pointed at Actions: <https://atj1979.github.io/vr-rts/>

## Desktop controls

| Input | Action |
| --- | --- |
| Left click | Select a unit or building. Click empty ground to clear. |
| Shift + click | Add or remove from the selection |
| Drag left | Box-select your units and buildings |
| Right click | Move, attack-move, gather, repair, or assist a construction. Combat units attack-move and escort. Riggers gather veins, claim relics, build, and repair. |
| B | Open the Build menu (**1** Armory, **2** Forward Outpost, **3** Auto-Turret). Left click confirms, right click or Esc cancels. |
| 1–5 | Context slots (train units, lock **Breach** / **Bulwark** doctrine, cast **Scan Flare** / **Overcharge**, or issue orders). Click a queued pill to cancel & refund. |
| T | Run a Corps workshop job on a selected Command Rig, Armory, Forward Outpost, or Auto-Turret (15–20s) |
| O | Arm a drop-pod beacon, then click the mesa to toss it |
| Y | Dive to trench-level on the selected squad, or pop back to commander view |
| U | Arm attack-arc draw, then drag a curve and release. Alt + right-drag also sketches an arc |
| K | Throw the Armory doctrine lever |
| J | Arm tether bridge tool, then click Anchor A → Anchor B to link a flank crossing (40 Crystal, 15 Fuel) |
| Tab | Cycle shard deck focus (Deck → Upper → Main → Under / lean-under underside hull view) |
| R | Arm doctrine signature power (**Rail Barrage** for Breach, **Aegis Dome** for Bulwark), then click/tap target |
| F | Focus volley on hovered or nearest visible enemy |
| Z / X / C (Ctrl+1–3 to overwrite) | Smart control groups (recall if saved, save if empty) |
| WASD / Arrow keys | Pan |
| Q / E | Orbit |
| Mouse wheel | Zoom |
| Middle drag | Turn the camera |
| Shift + right drag | Pan |
| Space | Look at your Command Rig |
| L | Look at the latest contact flare |
| G | Cycle the table lean (flat, a little, a lot) |
| [ / ] | Tip the table toward you, or back |
| V | Reset the table, the lean, and the camera |
| M, or Esc when not placing | Open the controls menu |
| Minimap click | Move the camera |

The bottom dock has the same build and train orders. Select a Command Rig or Armory and the dock names each unit with its Crystal, Fuel, Alloy, and crew. If training is blocked, the button says why. **Controls** remaps every action. Profiles are Default, Left-handed, Hand-tracking, and any Custom copies you save in the browser. The full binding list is [docs/CONTROLS.md](docs/CONTROLS.md).

## Phone and touch controls

iPhone Safari has no immersive WebXR, so on a phone Shattered Frontier runs as the flat-screen game and the **Enter VR** badge is hidden. Everything is playable by finger:

| Gesture | Action |
| --- | --- |
| Tap | Select a unit or building. Tap empty ground to clear. Confirms a placement. |
| Hold, then release | Command (move, attack-move, gather). Cancels a placement. A ring shows once the hold registers. |
| Two-finger tap | Same command, at the midpoint. A little spread, drift, or a slow lift still counts. |
| Drag | Pan the camera |
| Hold, then drag | Box-select |
| Pinch | Zoom |
| Twist two fingers | Orbit |
| Minimap tap | Move the camera |
| Beacon / Trench / Arc / Lever | Same Phase 2 actions as the desktop keys. Arc: tap **Arc**, drag the curve, lift to send. |

The HUD shrinks on landscape and portrait phones. Landscape is the better way to play. iOS silent mode mutes WebAudio, so flip the ring switch if there is no sound. `npm run test:xr` includes `tests/xr/touch.spec.ts`, which drives these gestures with an iPhone viewport and no `navigator.xr`, and records a WebM.

## VR controls

Enter VR with the on-page button. The session asks for `local-floor` and optional hand-tracking. Tested target: Meta Quest browser and any WebXR browser. Desktop mouse and keyboard stay available for development.

| Input | Action |
| --- | --- |
| Point + trigger | Select, box-select if you drag, or command the current selection |
| Grip (either hand) | Grab the table. One hand slides, yaws, and leans it with wrist pitch. Two hands slide, yaw, and scale, without leaning. |
| Fist (hand tracking) | Same grab as grip. All four fingertips in, index included. |
| Pinch (hand tracking) | Same as the trigger: thumb to index tip. |
| Poke | Index tip on a wrist or menu button |
| A / B or X / Y | Add the unit you are pointing at. While placing, either face button cancels. |
| Left stick | Pan the table |
| Right stick | Orbit and zoom the table |
| Thumbstick click | Dive to trench-level, or pop back to commander view |
| Wrist Beacon / Trench / Arc / Lever | Same Phase 2 actions as the side-rail buttons |
| Wrist panel & rim minimap | Resources, crew, groups, build/train/powers, queue cancel, lean, menu, and **Look**. A brass-framed inlaid minimap plaque on the near rim lets you poke or click to slide the table to any sector. Optional **Shoulder ray** aiming lives in Settings. |
| M, Esc, or the wrist Menu button | Controls. In the headset the remap panel floats in front of the table. |

Left-handed swaps the sticks and wears the panel on the right wrist. Hand-tracking drops the controller buttons and uses pinch, fist, and poke. Both are profiles in the controls menu.

The table sits about waist height. Scale is clamped so the mesa stays a tabletop, not a room.

## Corps workshop jobs

Select one finished structure of your own. The side panel and, in VR, the wrist panel offer **Workshop** (a random job) and the named jobs for that structure. **T** starts a random job. Esc ends the shift early. Enter, or a poke on the amber bar, leaves the results.

Each job is a snappy **15–20 second** first-person tactile shift. Before the clock starts, a ghost of two hands loops the action under a one-line instruction. **Skip example** hides that demo; **Show example** brings it back and replays it. The choice is remembered in this browser. A large **Start** button begins the shift. Until you poke Start (or press Enter), nothing is scored and the clock stays put. Partway through the shift, a second cradle or second kind of piece appears. The example toggle stays on the bench through the shift and the results. Desktop, iPhone, controllers, and hands all run the same eight jobs.

| Structure | Jobs |
| --- | --- |
| Command Rig | Shape billets, quench billets |
| Armory | Assemble rifle, strike plate |
| Forward Outpost | Sort crystal, prime fuel line |
| Auto-Turret | Seat barrels, charge cells |

Grip (controller), pinch, or a fist grabs. Releasing on the cradle scores. The trigger, or an extended fingertip, pokes Start, the example toggle, and Return. On the desktop, hold the left mouse button to drag a piece, and click the same buttons (or press Enter to start). Those are the named actions `scene.grab`, `scene.release`, `scene.poke`, `scene.start`, `scene.toggleExample`, and `scene.exit`. The wrist panel steps aside for the drill; the timer, score, and instruction sit on the bench.

**The match pauses while you work a workshop job.** The top-bar control switches that to “match runs” if you want the rival to keep playing in real time. The choice is remembered on this browser. Boost timers use match time, so they freeze while the match is paused.

Score is 10 points per placement. A light shift (under 20) grants nothing. From there the tiers are glint +8% (20), glow +14% (40), flare +20% (70), and beacon +26% (100). The boost lasts 90 match-seconds. Drilling the same hall again while it is still up adds a stack and 4 points of strength, capped at 3 stacks and +38%. Either way the crew rests 45 match-seconds before that hall can be drilled again.

| Structure | While the boost lasts |
| --- | --- |
| Command Rig | Riggers train faster, and gather a bit faster when this rig is the drop-off |
| Armory | Rifle Troopers and Bulwarks trained here keep extra hit points and damage until the boost ends |
| Forward Outpost | Riggers hauling here move faster while carrying, and can drop off from a little farther away |

A live boost glows on the building and shows as an icon on the stock line, the selection card, and the wrist panel.

## What this slice plays

- 40×40 rotationally symmetric flat shards (**Fracture**, **Twin Pylon**, **Caldera**, **Rime**, **Mirror**, **Terrace**), each with a distinct gameplay twist, cliffs, flora, fauna, dormant **Aegis Wardens**, and a contested central **Fusion Core** (+10% squad damage and periodic surges)
- **Crystal**, **Fuel**, and **Alloy** veins plus 1-off contested relics (**Rail Core**, **Siege Core**, **Ember Core**)
- The Command Rig trains Riggers and casts aimable **Scan Flare**. Forward Outposts drop off cargo and keep a **4.8m repair aura**. **Auto-Turrets** fire on their own. A finished Armory takes one permanent doctrine for the match, shared by a second Armory: **Breach** (Rifle Trooper +15% range/rate of fire and the Railgun Marksman) or **Bulwark** (Bulwark +20% HP/15% armor and the Siege Mech)
- Placement checks slope, occupancy, explored fog, and cost. Buildings finish on their own; Riggers assist construction and repair damaged units or structures
- Crew cap from finished buildings; queued units can be cancelled for a full refund
- Fog of war: unexplored, explored, visible. Enemy units hide outside vision. Buildings you have seen leave a ghost until you look again
- Zero-copy Wasm grid A*, Dijkstra flow fields, pairwise separation, and slide-along-walls movement
- Rival AI with three temperaments (**Scout**, **Balanced**, **Siege**) and three challenge levels (**Casual**, **Standard**, **Commander**). The rival is either the **Varn Brood** or the **Aegis Wardens**, locks a visible Breach or Bulwark doctrine, stages at its Forward Outpost, and telegraphs assault waves
- Procedural faction audio and combat VFX, per-hand haptics, 3D hover role cards, wound cracks, and an inspectable post-match diorama with a momentum sparkline

## What runs in Wasm

The hot numeric kernel is an AssemblyScript module (`src/wasm/assembly/nav.ts`), compiled by `asc` to `src/wasm/pkg/nav.wasm` during `npm run build` / `npm test`. `src/wasm/native.ts` is the typed wrapper.

In Wasm:

- Grid A* pathfinding
- Dijkstra flow fields and traces
- Fog decay and sight-circle stamps
- Pairwise separation
- Movement integration (waypoint steering, separation, blocked-cell slide)

Orders, combat, training, building placement, and the AI stay in TypeScript. If the module fails to compile or instantiate, the same functions in `src/sim/kernels.ts` run instead and the match still starts. The HUD corner reads `navigator · wasm` or `navigator · js`.

## Deploy

`.github/workflows/pages.yml` builds on pull requests and, on `main`, uploads `dist/` with `actions/upload-pages-artifact` and deploys it with `actions/deploy-pages`.

One manual step on the repository:

1. Settings → Pages → Build and deployment → Source: **GitHub Actions**.
2. Push to `main` (or run the workflow). The first deploy may ask a maintainer to approve the `github-pages` environment.

The Vite base is `/vr-rts/`. Do not change it unless the Pages URL changes.

## Asset swap

See [docs/ASSETS.md](docs/ASSETS.md). Drop a `.glb` at the manifest path and the loader uses it. Until then every id is a procedural mesh with the same attachments.

The Courier is a versioned procedural mesh (`courier@v1` …). The match uses the version named in `src/assets/approved.ts`. The main menu opens an asset gallery (`?gallery`) where those versions can be compared and reviewed. See [docs/ASSET_REVIEW.md](docs/ASSET_REVIEW.md).

```bash
npm run render:asset -- courier --version v4
npm run test:xr
```
