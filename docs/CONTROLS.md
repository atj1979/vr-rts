# Shattered Frontier controls

Every game function is a named **action**. Devices never drive the match directly: a keyboard key, mouse gesture, controller button, stick axis, or hand gesture is a **binding**, and the active **profile** plus the active **context** decides which action that input runs.

The contexts are:

| Context | When it is active |
| --- | --- |
| `battlefield` | Playing, nothing is being placed, the menu is closed |
| `placement` | An Armory, Forward Outpost, or Auto-Turret ghost is up |
| `menu` | The controls menu is open, or the match is over |

Switching profile or context replaces the whole binding set. Layers do not fall through.

## Audit

"Before" is the behavior on `main` before this change. The result column is what the automated checks cover now.

| Control | Expected | Before | Fix | Result |
| --- | --- | --- | --- | --- |
| Left click | Select the unit or building under the cursor. Empty ground clears the selection. | Worked, but the handler read the mouse button itself. | Binding `select` / `select.add`. | Pass — `tests/xr/desktop.spec.ts` |
| Shift + click | Add or remove that entity. | Worked only if Shift was still down on the sample frame. | Shift is its own hold binding, `select.modifier`, and Shift+click is `select.add`. | Pass — desktop spec |
| Left drag | Box-select your units and buildings. | Desktop included buildings. | Same behavior, action `select.box`. | Pass — desktop spec |
| Right click | Move, attack, gather, or assist. | Worked. | Action `command`. | Pass — desktop spec |
| B / N | Start or leave Armory / Waystation placement. | Worked. | Actions `build.armory`, `build.waystation`. | Pass — desktop spec |
| Left click while placing | Confirm the pad. | Worked on desktop. | Placement layer binds left click to `build.confirm`. | Pass — desktop spec |
| Right click or Esc while placing | Cancel the ghost. | Worked on desktop. Esc on the battlefield also cleared the selection, which the table did not ask for. | Placement layer: right click and Esc are `build.cancel`. Battlefield Esc opens the menu. | Pass — desktop spec |
| C / D / F and the dock | Train Rigger, Rifle Trooper, Bulwark. Failures must be visible. | Keys and dock called `train` and toasted on desktop. | Actions `train.courier`, `train.dart`, `train.rampart`. The dock and the wrist show the cost and the reason. The side card shows the queue. Letter keys C/D/F were already taken, so the live keys are slots 1–5. | Pass — `tests/xr/make.spec.ts` |
| S / H | Stop, or hold. | Worked, including while a future menu would have wanted them ignored. | Actions `order.stop`, `order.hold`. The menu layer does not bind them. | Pass — desktop spec |
| 1–3 / Ctrl+1–3 | Recall or save a control group. | Worked for groups 1–3. | Actions `group.recall.N` and `group.save.N`. | Pass — desktop spec |
| Arrow keys | Pan. | Worked. Left and right did not call `preventDefault`. | Hold actions `camera.pan.*`. All four arrows are prevented. | Pass — desktop spec |
| Q / E | Orbit. | Worked. | Hold actions `camera.orbit.left` / `right`. | Pass — desktop spec |
| Mouse wheel | Zoom. | Worked. | `camera.zoom.in` / `out`. | Pass — desktop spec |
| Middle drag | Turn the camera. | Worked. Shift+Alt+left drag also turned the camera and stole a box-select. | That chord is gone. Middle drag is `camera.orbit.pointer`. | Pass — desktop spec |
| Shift + right drag | Pan. | Worked. | `camera.pan.pointer`. | Pass — desktop spec |
| Space | Look at your Command Rig. | Worked. | `camera.home`. | Pass — desktop spec |
| V | Reset the table and the desktop camera. | Worked. | `camera.reset`. | Pass — desktop spec |
| Minimap click | Move the desktop camera. | Worked, and would also work with a menu open. | `camera.focus`. Ignored while the menu context is active. | Pass — desktop spec |
| Bottom dock | Same build, train, stop, and hold orders. | Worked. | Buttons emit the same actions as the keys. Hints follow the active profile. | Pass — desktop spec |
| VR trigger click | Select your unit, or command the selection. | Worked when the ray hit. | Action `pointer.use`. | Pass — `tests/xr/controllers.spec.ts` |
| VR trigger drag | Box-select. | Missed buildings. | `select.box` over units and buildings. | Pass — controllers spec |
| A/X or B/Y | Add the aimed entity. | Only counted while the face button was still down on the trigger-release frame, so a tap did nothing by itself. | A face-button click is `select.add`. Holding one is `select.modifier` for the next trigger. | Pass — controllers spec |
| Grip, one hand | Slide and yaw the table. | Slide only. Yaw was missing. | `table.grab` applies the hand's translation and yaw. | Pass — controllers spec |
| Grip, two hands | Slide, yaw, and scale. | Scale worked. | `table.grab` plus `table.scale` on both hands. | Pass — controllers spec |
| Fist | Same as grip. | Ignored whenever the hand source also exposed a gamepad, which Quest and the emulator both do. A point pose (index out, other fingers in) was also treated as a fist. | Hands are sampled from joints whenever `inputSource.hand` is set. A fist requires the index to be curled too. | Pass — `tests/xr/hands.spec.ts` |
| Pinch | Same as the trigger. | Same gamepad bug. A curled point pose also suppressed the pinch. | Gesture binding `pinch`. A pinch button wins over a fist. | Pass — hands spec |
| Index poke on a wrist button | Activate that button. | Not implemented. | Gesture `poke` → `ui.poke`. | Pass — hands spec |
| Wrist point + trigger | Build, train, stop, hold. | The panel was easy to miss, and failure toasts were `display: none` in VR. | Double-sided panel, actions painted on the wrist, toast text drawn on the panel. | Pass — `tests/xr/wrist.spec.ts` |
| VR placement confirm | Trigger on the mesa confirms. | Trigger confirmed, including when you were trying to hit a wrist button. | `build.confirm` runs the wrist button when the ray hits the panel, otherwise places. | Pass — controllers and wrist specs |
| VR placement cancel | A distinct cancel. | None. | B/Y and A/X click, the wrist Cancel button, and Esc. | Pass — controllers spec (B) and wrist spec (Cancel) |
| Control groups | Save and recall. | Desktop only, and not remappable. | Named actions. Default bindings stay on 1–3. They can be moved onto a controller in the menu. | Pass — desktop spec |
| Not enough resources | A visible reason. | Toasted on desktop. Hidden in VR. | The sim still returns `Not enough resources.` The HUD and the wrist panel both show `note()`. | Pass — `tests/sim.spec.ts` for the reason string; desktop spec for a placement toast on the HUD |
| Crew cap | A visible reason. | Same toast hole in VR. The message existed (`Crew limit — an Armory or Forward Outpost raises it.`). | Same `note()` path. Filling the cap is covered without waiting out train times. | Pass — `tests/sim.spec.ts` |
| Input while a menu is open | Battlefield actions wait. | There was no menu. The end-of-match banner did not block the world. | Menu context. Esc / M / the Controls button / the wrist Menu button open it. Stop, select, and the rest do not run. The end-of-match banner uses the same context. | Pass — desktop spec and wrist spec |
| Left-handed use | Panel on the other wrist, sticks swapped. | The panel was always on the left controller. | Profile `left-handed` sets `wrist: "right"` and mirrors stick hands. | Pass — `tests/bindings.spec.ts` and `tests/xr/remap.spec.ts` |
| Sticks | Pan, orbit, and zoom from the thumbsticks. | Unbound. In the headset those actions move the table, because the view is your head. | Default: left stick pans, right stick orbits and zooms. | Pass — controllers spec (left stick pans the table) |

## Touch (phones)

Touch is not a remappable input kind. `DesktopControls` (`src/input/desktop.ts`) turns finger gestures into the same mouse edges the router already reads, so the default desktop bindings apply unchanged:

| Gesture | Becomes |
| --- | --- |
| Tap | left click (`select`, `build.confirm`, `scene.poke`) |
| Hold ≥ 420 ms, release | right click (`command`, `build.cancel`) |
| Two-finger tap | right click at the midpoint |
| Hold ≥ 420 ms, then drag | left drag (`select.box`) |
| One-finger drag | camera pan (not a binding; applied by `Match.applyTouchCamera`) |
| Pinch / twist / two-finger drag | camera zoom / orbit / pan |

A two-finger tap still commands when the lift is a little slow, or the fingers spread or drift a little before they come up. That jitter is not a pinch. A wider spread zooms, a two-finger drag pans, and a twist orbits, and those are not commands.

In a training scene (`context === 'scene'`) one finger is the left mouse button, so grab and release work by dragging. **Exit** on the drill chrome leaves the intro, or ends an in-progress drill onto the results card. Remapping the mouse bindings changes what tap and hold do. The camera gestures stay fixed. `pointercancel` releases any held button, which iOS needs when it takes over a gesture.

## Making units

Select the structure, then press the unit on the dock (desktop and phone) or the wrist (headset). The Corps workshop job is the separate **Workshop** button on the side card. It does not queue a unit. **T** still starts a random job for the selected structure.

| Structure | Makes | How you open it |
| --- | --- | --- |
| Command Rig | Rigger | Click, tap, or point at the Command Rig, or press the **Command Rig** button (1 when nothing is selected) |
| Armory | Rifle Trooper, Bulwark, Railgun Marksman, Siege Mech | Same, once an Armory is finished. Until then the Armory button says to build one |

Each unit button shows the price in Crystal, Fuel, and Alloy, plus the crew it takes. If it cannot be queued, the button turns coral and says why, in the same words as the toast:

- `Need 30 Crystal.` (and Fuel or Alloy, when those are the shortage)
- `Crew limit — an Armory or Forward Outpost raises it.`
- `Needs a finished Armory.` or `Armory is still rising.`
- `Queue is full.`
- `Need a Rail Core.` or `Need a Siege Core.`
- `Choose a doctrine first.`
- `Breach Doctrine — rifle troops only. Bulwark units stay locked.`
- `Bulwark Doctrine — the fortified line only. Breach units stay locked.`

The strip above the dock, the selection card, and the bottom line of the wrist show the queue with seconds left and a filling bar. Keys 1–5 fire whatever button is in that slot. C, D, and F do not train: C is group 3, D pans, and F focuses.

A finished Armory does not offer every unit at once. Until you choose, slot 1 is **Breach** and slot 2 is **Bulwark**. The button says what that doctrine fields and what it locks. The choice is permanent for the match, and a second Armory shares it. After it, the closed line stays on the dock in coral with the reason. See [TECH_TREE.md](TECH_TREE.md).

`?harness=1` exposes `window.__glassreach.advance(seconds)` so a proof can finish a queue without waiting out the train time. It does nothing in a normal match. `?trainingSeconds=` and `?trainingScale=` shorten or speed the drill clock for those proofs; a normal match stays at twenty seconds and scale 1. `?paused=1` starts the match already paused, so a proof can Stop the opening crew before anyone picks up a load. The wrist Pause button still resumes it.

## First command

The first match, until you finish it or skip it, shows four lines: select a Rigger, send them, raise an Armory, then answer the contact with **Look**. Doing the action clears that line. **Skip tip** dismisses the rest. The choice is remembered in this browser (`glassreach.coach.v1`).

The line sits on the flat HUD. The same words are on a plaque along the near edge of the mesa, which is what a headset reads. The flat copy does not take pointer events. The headset hides it and shows **Skip tip** on the wrist panel instead.

A harness page stays quiet unless the URL asks for `coach=1`. `coach=0` hides the tip everywhere.

## Table lean

The mesa can tip toward you so a long match is not an hour of looking down. The headset never moves. Lean stays while you grab, yaw, or scale. `V` restores the resting lean: flat, or the drafting angle when that setting is on. `L` is still Look.

`G`, the side-panel **Lean** button, and the wrist **Lean** button cycle three stops: flat, the drafting angle (−0.22 rad, the “12°” in Settings), and a deeper read (−0.44 rad). Settings → **12° drafting-table tilt** starts the mesa already at −0.22 and cycles −0.22, −0.44, and −0.6. A one-hand grab pitches with the wrist and clicks as it crosses those stops. Two-hand grab still only slides, yaws, and scales.

| Path | How |
| --- | --- |
| Desktop | Hold `[` to tip the near edge up. Hold `]` to tip it back. `G`, or the side-panel **Lean** button, cycles the three stops. |
| Touch | Tap **Lean**. Tap, hold, drag, pinch, and twist are unchanged. |
| Headset | **Lean** on the wrist panel cycles the same three stops. A one-hand grab also tips the mesa with the wrist: pitch the controller, or the fist, and the near edge follows. |

The actions are `table.tilt.near`, `table.tilt.far`, and `table.tilt.step`.

## Phase 2 tactile interactions

`B` still opens Build. `T` still starts a workshop job. The four Phase 2 verbs use free keys and compact **Beacon / Trench / Arc / Lever** buttons on the side rail (desktop and iPhone) and the wrist (headset). Existing tap, hold, pan, box-select, pinch, and twist stay as they are.

### Drop-pod beacon

Needs a finished Armory, a locked doctrine, 25 Crystal, 20 Fuel, and spare crew. Breach drops three Rifle Troopers. Bulwark drops two Bulwarks. The beacon plants, a pod streaks in, and the squad lands after about a second. Cooldown is 42 seconds.

| Path | How |
| --- | --- |
| Desktop | `O` or **Beacon** arms the toss. The next click on the mesa shows the parabola and plants the beacon. Right click or Esc stows it. |
| Touch | Tap **Beacon**, then tap the landing cell. |
| Headset | **Beacon** on the wrist, or grab the lit beacon and toss. Point at the mesa; the arc preview follows the aim. Trigger or pinch tosses. |

Action: `drop.beacon`.

### Trench-level zoom

Dives from the commander tabletop to soldier eye-level on the selected squad (or the current hover / camera focus) and pops back without changing yaw.

| Path | How |
| --- | --- |
| Desktop | `Y` or **Trench**. Press again to return. After the dive, pan, orbit, and zoom still work. |
| Touch | Tap **Trench**. Tap, hold, drag, pinch, and twist stay the same. |
| Headset | Thumbstick click, both-hand pinch, **Trench** on the wrist, or `Y`. The table scales up and rises so the squad sits at eye height. The headset does not roll or tilt. After the dive, the table can still be moved. |

Action: `camera.trench`.

### Armory doctrine lever

A glowing lever sits on the near face of a finished Armory. Breach leans left (coral), Bulwark leans right (brass). The lock is still permanent for the match.

| Path | How |
| --- | --- |
| Desktop | Click the lever (left half Breach, right half Bulwark), or `K` / **Lever**. After the lock, the lever clunks and stays. |
| Touch | Tap the lever, or tap **Lever**. |
| Headset | Grip or fist the lever and pull, or point and trigger / pinch it. **Lever** on the wrist throws it the same way. |

Action: `doctrine.lever`. Dock slots **1** / **2** still lock Breach / Bulwark while the Armory is selected.

### Drawn attack arcs

With a squad selected, sketch a curve and release. Units attack-move along the waypoints. The trail fades as they advance. Right-click with a little drift still commands. Shift + right drag still pans. Left drag still box-selects unless **Arc** is armed.

| Path | How |
| --- | --- |
| Desktop | `U` or **Arc**, then drag the curve and release. Alt + right-drag also sketches an arc. |
| Touch | Tap **Draw Arc** (**Arc**), then drag across the mesa and lift. One-finger pan returns after the stroke. |
| Headset | With a squad selected, hold trigger or pinch on a selected unit and sweep the mesa, then release. **Arc** on the wrist arms the same draw. Trigger-drag that starts off the selection still box-selects. |

Action: `order.arc`.

Pass — `tests/phase2.spec.ts`, `tests/xr/phase2.spec.ts`, `tests/xr/phase2-touch.spec.ts`, and `tests/xr/phase2-vr.spec.ts`.

## Where sound sits

Hits, the contact alarm, and a finished hall are synthesized from the cell they belong to. The listener sits on the head: the orbit camera on a screen, the headset pose in VR. Turning toward the fight moves that cue into the front of the mix. Select, command, and the other interface tones stay unplaced. Master volume and mute still own the whole bus, including the placed cues. iOS silent mode still mutes WebAudio.

## Pulses

Select, command, placement, a finished hall, one of your hits, and the contact alarm each pulse the controller. On a phone the same moments use `navigator.vibrate` (a double pulse for the alarm). Desktop has no motor, so the screen rim flashes amber and, in a headset, the aim line brightens. Settings → **Pulse on orders** turns the pulse off. The rim and the aim line stay with the pulse, so turning it off turns those off too. No new battlefield binding.

## Contact flares

When Umbra damages something of yours, a glass column rises on that cell and stays up for about twelve seconds. Nearby blows share one column. The same cell is a coral diamond on the minimap. The first blow in a twelve-second window also plays the alarm and the toast "Umbra is pressing the claim". There is one Look chip and one `alert.look` action. Clicking the diamond is the existing minimap focus.

| Surface | How you look at the fight |
| --- | --- |
| Desktop | Click the **Look** chip, or press `L` (`alert.look`). The orbit camera recenters on the column. |
| Touch | Tap the **Look** chip. Same camera move as desktop. |
| VR | The column is on the mesa. The wrist panel shows **Look — Umbra pressing**. Point and trigger, pinch, or poke it. That slides the table so the cell sits in front of you. Your head does not move. |

`L` stays bound while a building ghost is up. It does nothing in the controls menu or during a drill. `?strike=1` forces one blow on your Foundry for tests. `?nick=1` also nicks one Courier so a figurine crack can be checked. A hall's glass shards stand just outside that column, so the column does not hide the wound. Pass — `tests/xr/alert.spec.ts` and `tests/xr/alert-touch.spec.ts`.

## Idle Couriers

A Courier with no order, no hold, and nothing in hand carries a small yellow mote above the figurine. The minimap already paints that Courier yellow. The mote is what a headset sees, because the headset hides the minimap. Stop clears the order. The mote comes up when the hands are empty; a Courier who already picked up a load keeps it until they deliver. A new order puts the mote away. No new binding.

## Binding schema

Stored in `localStorage` under `glassreach.controls.v1`. Export writes the same JSON.

```ts
interface ControlsFile {
  version: 1;
  activeProfileId: string;
  profiles: ControlProfile[];
}

interface ControlProfile {
  id: string;             // "default" | "left-handed" | "hand-tracking" | "custom-N"
  name: string;
  builtin: boolean;
  wrist: "left" | "right"; // which wrist wears the panel
  resetTo: string;        // builtin id used by Reset
  layers: {
    battlefield: Binding[];
    placement: Binding[];
    menu: Binding[];
  };
}

interface Binding {
  action: string;         // action id, for example "order.stop"
  input: InputSource;
}
```

`InputSource` is one of:

| kind | Fields | Meaning |
| --- | --- | --- |
| `key` | `code` (`KeyboardEvent.code`), `gesture` `press` or `hold`, optional `ctrl` `shift` `alt` `meta` | A key. Omitted modifiers mean they must be up. |
| `mouse` | `button` `left` `right` or `middle`, `gesture` `click` or `drag`, optional `shift` `ctrl` `alt` | Click is a press and release without leaving a 5px box. Drag is past that box. |
| `wheel` | `direction` `up` or `down` | One notch. The pulse `value` is the raw `deltaY`. |
| `controller` | `hand` `left` `right` or `either`, `control` `trigger` `grip` `primary` (`A`/`X`) or `secondary` (`B`/`Y`), `gesture` `click` `hold` or `drag` | WebXR `xr-standard` buttons. |
| `axis` | `hand` `left` or `right`, `axis` `stickX` or `stickY`, `sign` `1` or `-1` | Held while `stick * sign` is past 0.45. Pulse `value` is that deflection. |
| `gesture` | `hand`, `gesture` `pinch` `fist` or `poke`, `phase` `click` `hold` or `drag` | Hand tracking. Pinch is thumb to index, or the hand's select button. Fist is all four fingertips in. Poke is the index tip on a panel. |

Two actions may share one input on purpose. Grip hold is both `table.grab` and `table.scale`; scale runs only while both hands are grabbing. Rebinding an input that another action already uses opens a conflict: **Replace** moves it, **Keep** leaves the old one.

### Default profile, battlefield (also the keys that stay in placement)

| Action | Input |
| --- | --- |
| `select` | Left click |
| `select.add` | Shift + left click, A/X click, B/Y click |
| `select.box` | Left drag, trigger drag, pinch drag |
| `select.box.add` | Shift + left drag |
| `select.modifier` | Shift hold, A/X hold, B/Y hold |
| `command` | Right click |
| `pointer.use` | Trigger click, pinch click |
| `ui.poke` | Poke |
| `build.armory` / `build.waystation` | B / N |
| `slot.1`–`slot.5` | 1–5. With a Foundry selected, 1 queues a Courier. With an Armory selected, 1 is Dart and 2 is Rampart. |
| `train.courier` `train.dart` `train.rampart` `train.prism` `train.bastion` | Make buttons on the dock and the wrist. No default letter key. |
| `order.stop` / `order.hold` | S / H |
| `group.save.1`–`3` | Ctrl + 1–3 |
| `group.recall.1`–`3` | 1–3 |
| `camera.pan.forward` `back` `left` `right` | Arrow keys, and the left stick |
| `camera.orbit.left` / `right` | Q / E, and the right stick X |
| `camera.orbit.pointer` | Middle drag |
| `camera.pan.pointer` | Shift + right drag |
| `camera.zoom.in` / `out` | Wheel, and the right stick Y |
| `camera.home` / `camera.reset` | Space / V |
| `camera.trench` | Y |
| `drop.beacon` | O |
| `order.arc` | U, Alt + right drag |
| `doctrine.lever` | K |
| `alert.look` | L |
| `camera.focus` | Minimap (no device binding; the widget emits it) |
| `table.grab` / `table.scale` | Grip hold and fist hold |
| `menu.toggle` | M, and Esc while not placing |

Placement replaces the pointer verbs with `build.confirm` (left click, trigger click, pinch click) and `build.cancel` (right click, Esc, A/X click, B/Y click). The menu layer is only close, point, and poke: Esc, M, B/Y click, trigger click, pinch click, poke.

### Other builtin profiles

- **Left-handed.** Same bindings with left and right swapped, and the panel on the right wrist. Face buttons stay on `either` hand because both controllers have them.
- **Hand-tracking.** Keyboard and mouse stay. Controller buttons and sticks are removed. Right-hand pinch click is `pointer.use`, left-hand pinch click is `select.add`, either-hand pinch drag is `select.box`, fist hold grabs and scales, poke hits panels.

Custom profiles are copies. Reset restores that profile's `resetTo` builtin. New profiles are named Custom 1, Custom 2, …

## Registering an action from another mode

A training scene can add its own verb without editing the matcher. Call this while the page is starting, before or after the player opens the menu:

```ts
import { onAction, registerAction } from './input/index.ts';

registerAction(
  {
    id: 'train.drill',
    label: 'Start drill',
    group: 'Train',
    kind: 'instant', // or "hold"
    contexts: ['battlefield'],
  },
  [{ context: 'battlefield', input: { kind: 'key', code: 'KeyT', gesture: 'press' } }],
);

onAction('train.drill', () => {
  // your scene
});
```

`kind: "hold"` is invoked every frame while the binding is down. `kind: "instant"` is a single press. The optional defaults are inserted into builtin profiles that do not already bind that action, so a saved profile is not overwritten. The new row shows up in the remap list.

`emitAction('train.drill')` runs it from a button. The pulse may carry `hand`, `index`, `value`, `dx`, `dy`, `x`, `z`, and `pointer` (screen point, drag rect, or an XR ray).

## Remapping

Desktop: **Controls**, or M, or Esc when you are not placing.

1. Pick the profile (Prev / Next). New profile clones the current one.
2. Pick the layer tab: battlefield, placement, or menu. You are editing that layer, not necessarily the one the match is in.
3. Click the action, then press the new key, mouse button, controller button, stick direction, pinch, fist, or poke. Esc cancels the capture.
4. If that input already does something else, the panel names it. Replace moves the input. Keep leaves the old binding and does not add yours.
5. Reset restores the builtin that profile was made from. Export downloads `glassreach-controls.json`. Import reads that file back.

In the headset the same panel floats in front of the table. Open it from the wrist **Menu** button. Point the other hand at a row and pull the trigger (or pinch). While it says "press a control", the next button or gesture is the binding; poke **Cancel** or press Esc to back out. Replace and Keep are rows on the panel. The HTML panel is hidden while the session is presenting so it does not cover the mirror view.

## Asset gallery

The gallery is a separate mode (`?gallery`, or the front-menu button). It does not use the battlefield layer. While it is open, match bindings are suspended (`DesktopControls.enabled` and table grab are off) so the gallery can use the same canvas.

| Control | Expected | Result |
| --- | --- | --- |
| Left click a plaque, version, clip, tag, team, lod, approve, reject, export, or Menu | Activate that control | Pass — `tests/xr/gallery.spec.ts` pokes the VR equivalents |
| Left drag empty space | Orbit the room | Wired in the gallery. Not in the short proof video |
| Left drag the inspect courier | Tumble it | Pass — the grip proof also yaws the inspect mesh |
| Wheel | Scale the inspect mesh | Wired. Not in the proof video |
| Grip, or a pinch/fist while the hand is on the inspect mesh | Slide, yaw, and pitch it. Two hands scale it | Pass — gallery spec squeezes and moves the right controller |
| Trigger or pinch on a button | Same as a click | Pass — version, gather clip, and approve |
| Menu button | Return to the front menu | Wired |

The rays and grip flags the gallery reads are filled by the same sampler the match uses. They are not a second button parser.

## Training scenes

`scene.grab`, `scene.release`, `scene.poke`, `scene.start`, `scene.toggleExample`, and `scene.exit` are registered actions. Their default bindings live on the `scene` layer (grip, fist, and pinch hold to grab; trigger, poke, and left click to poke; `Escape` leaves). A training scene should call `registerAction` only if it needs a new id, then `onAction` to handle the pulse. It should not keep a second copy of `src/input/actions.ts`.

`scene.release` is bound to the release of the grab chord (grip click, pinch click, fist click). When grab and poke share the left mouse button, a click on a button is poke and a press on a prop is grab; the scene decides that from the hit.

Mouse and touch drag the prop on the bench face, a vertical plane through the stations. The same drag reaches the bench-height sockets and the raised ones: the third cradle in a sequence drill, and both the low and high stops on Pump valve. Headset controllers and hand tracking still move in 3D and are not flattened onto that plane.

The wrist **Hall drill** row lists every drill for the selected hall. After an Armory chooses Lance or Plate fire, **Fit lances**, **Strike plates**, **Rack shields**, and **Temper blades** all stay on the panel.

Leave early from the intro or while the drill is running:

| Path | How |
| --- | --- |
| Desktop | **Exit** on the drill chrome, or `Escape` (`scene.exit`). `Enter` still starts the drill and leaves the results card. |
| Touch | Tap **Exit** on the drill chrome. |
| Headset | The **Exit** plaque in the drill room. Point and pull the trigger, or poke it with the index finger. The amber **Return** bar still leaves the results card. |

From the intro, Exit returns to the match. During play, Exit ends the shift and shows the result, the same as `Escape`. From the results card, Exit, Return, `Enter`, or `Escape` leaves. The timer still ends the drill on its own.

Pass — `tests/xr/drills-desktop.spec.ts`, `tests/xr/drills-touch.spec.ts`, `tests/xr/drills-vr.spec.ts`, and `tests/xr/drills-hands.spec.ts`.

## Test hook

The test hook is read-only:

```ts
window.__glassreach.getState()
window.__glassreach.project(x, y, z) // desktop screen point of a map position
window.__glassreach.projectWorld(x, y, z) // desktop screen point of a world position, such as a training prop
```

`getState()` includes the selection, unit orders, buildings, control groups, table transform, desktop camera, resources, the active profile, every profile name, the context, the active profile's bindings, the placement ghost, the toast history, live contact flares (`alerts`), the menu capture state, and (while presenting) the wrist and menu button positions.

## Phase 3 floating shards, tether bridges, deck focus, and Brood tunnels

| Control | VR | Desktop | iPhone touch |
| --- | --- | --- | --- |
| Link tether bridge (`tether.bridge`) | Wrist **Bridge** + trigger Anchor A → Anchor B, or grip-pull Anchor A → B | `J` or **Bridge**, click Anchor A → B | Tap **Bridge**, tap Anchor A → B |
| Cycle deck focus (`level.focus`) | Wrist **Deck** (Deck → Upper → Main → Under) | `Tab` or **Deck** | Tap **Deck** |
| Lean under shard | Selecting **Under** tilts to `LEAN_UNDER` (`-0.96 rad`), or one-hand wrist pitch past `-0.60` | Selecting **Under** tilts to `-0.96 rad` and allows dipping orbit pitch below the rim | Tap **Deck** to **Under** |
| Brood tunneling alert | Dust trail, glowing underside green vein, audio rumble, and **nearest-hand haptic pulse** | Dust trail, underside vein, minimap trail + diamond, audio rumble | Dust trail, underside vein, minimap trail + diamond |

## Phase 4 doctrine signature powers

| Doctrine | Power (`doctrine.power`) | Effect | Controls |
| --- | --- | --- | --- |
| Breach | **Rail Barrage** (45 Crystal, 25 Fuel, 55s cooldown) | Orbital strike dealing 140 dmg to enemy units / 220 dmg to halls in 4.5m | VR wrist **Rail** + trigger; Desktop `R` / **Rail** + click; iPhone tap **Rail** + tap |
| Bulwark | **Aegis Dome** (45 Crystal, 25 Alloy, 55s cooldown) | 10s dome (6.5m): -35% incoming damage, +14 HP/s units, +28 HP/s halls | VR wrist **Dome** + trigger; Desktop `R` / **Dome** + click; iPhone tap **Dome** + tap |
