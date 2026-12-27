import { listActions, registerAction } from '../src/input/actions.ts';
import {
  activeProfile,
  builtinProfiles,
  exportControlsJson,
  findConflicts,
  getControls,
  importControlsJson,
  inputKey,
  primaryHint,
  setActiveProfile,
} from '../src/input/profiles.ts';
import { emptySnapshot, InputRouter, type DeviceSnapshot, type PointerSample } from '../src/input/router.ts';

let failed = 0;

function check(cond: boolean, message: string): void {
  if (!cond) {
    failed++;
    console.error('FAIL', message);
  }
}

function hand(partial: Partial<PointerSample> = {}): PointerSample {
  return {
    index: 0,
    hand: 'right',
    rayOrigin: [0, 1.4, -0.4],
    rayDir: [0, -1, 0],
    position: [0, 1.4, -0.4],
    quaternion: [0, 0, 0, 1],
    trigger: false,
    triggerDown: false,
    triggerUp: false,
    grip: false,
    gripDown: false,
    gripUp: false,
    primary: false,
    primaryDown: false,
    primaryUp: false,
    secondary: false,
    secondaryDown: false,
    secondaryUp: false,
    stickX: 0,
    stickY: 0,
    stickClick: false,
    stickClickDown: false,
    stickClickUp: false,
    pinch: false,
    pinchDown: false,
    pinchUp: false,
    fist: false,
    fistDown: false,
    fistUp: false,
    poke: false,
    pokeDown: false,
    pokeUp: false,
    pokeSurface: null,
    pokeU: 0,
    pokeV: 0,
    ...partial,
  };
}

function frame(router: InputRouter, profileId: string, context: 'battlefield' | 'placement' | 'menu' | 'scene', snapshot: DeviceSnapshot) {
  const profile = builtinProfiles().find((item) => item.id === profileId) ?? builtinProfiles()[0];
  return router.update(snapshot, profile, context);
}

function withMouse(router: InputRouter, profileId: string, context: 'battlefield' | 'placement' | 'menu', mouse: Partial<DeviceSnapshot['mouse']>, keyboard: Partial<DeviceSnapshot['keyboard']> = {}) {
  const base = emptySnapshot();
  return frame(router, profileId, context, {
    ...base,
    keyboard: { ...base.keyboard, ...keyboard },
    mouse: { ...base.mouse, ...mouse },
  });
}

const ids = new Set(listActions().map((action) => action.id));
for (const profile of builtinProfiles()) {
  for (const layer of Object.values(profile.layers)) {
    for (const binding of layer) check(ids.has(binding.action), `${profile.id} binds a registered action (${binding.action})`);
  }
}

const required = ['select', 'select.add', 'select.box', 'command', 'pointer.use', 'slot.1', 'slot.2', 'slot.3', 'slot.4', 'slot.5', 'build.menu', 'build.confirm', 'build.cancel', 'group.save.1', 'group.smart.1', 'camera.pan.forward', 'camera.orbit.left', 'camera.zoom.in', 'camera.home', 'camera.reset', 'table.grab', 'table.scale', 'menu.toggle', 'ui.poke'];
const battlefield = builtinProfiles()[0].layers.battlefield;
for (const id of required) {
  check(battlefield.some((binding) => binding.action === id) || id === 'build.confirm' || id === 'build.cancel', `default battlefield covers ${id}`);
}
check(builtinProfiles()[0].layers.placement.some((binding) => binding.action === 'build.confirm'), 'placement confirms');
check(builtinProfiles()[0].layers.placement.some((binding) => binding.action === 'build.cancel' && binding.input.kind === 'controller'), 'placement cancels from a face button');
check(builtinProfiles()[0].layers.menu.some((binding) => binding.action === 'menu.close'), 'menu closes from the menu layer');
check(!builtinProfiles()[0].layers.menu.some((binding) => binding.action === 'slot.1'), 'menu layer does not fire contextual slots');

const left = builtinProfiles().find((profile) => profile.id === 'left-handed');
check(left?.wrist === 'right', 'left-handed profile wears the panel on the right wrist');
check(left?.name === 'Right KB · Left Mouse', 'left-handed profile displays clear handed name');
check(left?.layers.battlefield.some((binding) => binding.action === 'camera.pan.forward' && binding.input.kind === 'axis' && binding.input.hand === 'right'), 'left-handed pan sits on the right stick');
check(left?.layers.battlefield.some((binding) => binding.action === 'camera.pan.forward' && binding.input.kind === 'key' && binding.input.code === 'KeyI'), 'right-kb pan forward uses I');
check(left?.layers.battlefield.some((binding) => binding.action === 'camera.pan.back' && binding.input.kind === 'key' && binding.input.code === 'KeyK'), 'right-kb pan back uses K');
check(left?.layers.battlefield.some((binding) => binding.action === 'camera.pan.left' && binding.input.kind === 'key' && binding.input.code === 'KeyJ'), 'right-kb pan left uses J');
check(left?.layers.battlefield.some((binding) => binding.action === 'camera.pan.right' && binding.input.kind === 'key' && binding.input.code === 'KeyL'), 'right-kb pan right uses L');
check(left?.layers.battlefield.some((binding) => binding.action === 'slot.1' && binding.input.kind === 'key' && binding.input.code === 'Digit7'), 'right-kb slot 1 uses 7');
check(left?.layers.battlefield.some((binding) => binding.action === 'slot.5' && binding.input.kind === 'key' && binding.input.code === 'Minus'), 'right-kb slot 5 uses -');
check(left?.layers.battlefield.some((binding) => binding.action === 'group.smart.1' && binding.input.kind === 'key' && binding.input.code === 'Comma'), 'right-kb group 1 uses ,');
check(left?.layers.battlefield.some((binding) => binding.action === 'build.menu' && binding.input.kind === 'key' && binding.input.code === 'KeyN'), 'right-kb build menu uses N');
check(left?.layers.battlefield.some((binding) => binding.action === 'alert.look' && binding.input.kind === 'key' && binding.input.code === 'Equal'), 'right-kb alert look uses =');
check(left?.layers.menu.some((binding) => binding.action === 'menu.close' && binding.input.kind === 'key' && binding.input.code === 'Backspace'), 'right-kb menu closes with Backspace');
// Ensure ZERO duplicate key bindings inside right-kb battlefield layer
if (left) {
  const seenKeys = new Map<string, string>();
  for (const b of left.layers.battlefield) {
    if (b.input.kind !== 'key') continue;
    const k = inputKey(b.input);
    check(!seenKeys.has(k), `right-kb key conflict on ${k}: ${seenKeys.get(k)} vs ${b.action}`);
    seenKeys.set(k, b.action);
  }
}
// Ensure default left-kb primary hints are left-hand ergonomic and conflict-free
const def = builtinProfiles()[0];
check(def.name === 'Left KB · Right Mouse', 'default profile displays Left KB · Right Mouse');
check(primaryHint(def, 'battlefield', 'alert.look') === '`', 'default primary alert look is backquote');
check(primaryHint(def, 'battlefield', 'drop.beacon') === '6', 'default primary drop beacon is 6');
check(primaryHint(def, 'battlefield', 'order.arc') === 'N', 'default primary draw arc is N');
check(primaryHint(def, 'battlefield', 'order.patrol') === 'H', 'default primary patrol is H');
{
  const seenKeys = new Map<string, string>();
  for (const b of def.layers.battlefield) {
    if (b.input.kind !== 'key') continue;
    const k = inputKey(b.input);
    check(!seenKeys.has(k), `left-kb key conflict on ${k}: ${seenKeys.get(k)} vs ${b.action}`);
    seenKeys.set(k, b.action);
  }
}
const hands = builtinProfiles().find((profile) => profile.id === 'hand-tracking');
check(!hands?.layers.battlefield.some((binding) => binding.input.kind === 'controller'), 'hand-tracking profile has no controller buttons');
check(!!hands?.layers.battlefield.some((binding) => binding.action === 'pointer.use' && binding.input.kind === 'gesture' && binding.input.gesture === 'pinch' && binding.input.hand === 'right'), 'hand-tracking pinch on the right hand points');
check(!!hands?.layers.battlefield.some((binding) => binding.action === 'select.add' && binding.input.kind === 'gesture' && binding.input.hand === 'left'), 'hand-tracking pinch on the left hand adds');

const router = new InputRouter();
const pressed = withMouse(router, 'default', 'battlefield', {}, { down: ['KeyB'], pressed: ['KeyB'] });
check(pressed.pulses.some((pulse) => pulse.action === 'build.menu'), 'B opens the build menu');
const blocked = withMouse(router, 'default', 'menu', {}, { down: ['KeyB'], pressed: ['KeyB'] });
check(!blocked.pulses.some((pulse) => pulse.action === 'build.menu'), 'B does nothing while the menu layer is active');
const wasd = withMouse(router, 'default', 'battlefield', {}, { down: ['KeyW'] });
check(wasd.holding.some((pulse) => pulse.action === 'camera.pan.forward'), 'W pans the camera forward');
const rightDrift = new InputRouter();
withMouse(rightDrift, 'default', 'battlefield', { x: 100, y: 100, right: true, rightDown: true });
withMouse(rightDrift, 'default', 'battlefield', { x: 112, y: 109, right: true });
const rightUp = withMouse(rightDrift, 'default', 'battlefield', { x: 112, y: 109, right: false, rightUp: true });
check(rightUp.pulses.some((pulse) => pulse.action === 'command'), 'right-click command still fires despite slight cursor drift without Shift');

const click = new InputRouter();
withMouse(click, 'default', 'battlefield', { x: 10, y: 10, left: true, leftDown: true });
const clicked = withMouse(click, 'default', 'battlefield', { x: 12, y: 11, left: false, leftUp: true });
check(clicked.pulses.some((pulse) => pulse.action === 'select'), 'left click selects');
check(!clicked.pulses.some((pulse) => pulse.action === 'select.box'), 'a click is not a box');

const drag = new InputRouter();
withMouse(drag, 'default', 'battlefield', { x: 0, y: 0, left: true, leftDown: true });
const dragging = withMouse(drag, 'default', 'battlefield', { x: 40, y: 30, left: true });
check(!!dragging.marquee && dragging.marquee.w > 10, 'a left drag previews the box');
const boxed = withMouse(drag, 'default', 'battlefield', { x: 48, y: 36, left: false, leftUp: true });
check(boxed.pulses.some((pulse) => pulse.action === 'select.box'), 'left drag box-selects');
check(!boxed.pulses.some((pulse) => pulse.action === 'select'), 'a drag does not also click');

const add = new InputRouter();
withMouse(add, 'default', 'battlefield', { x: 4, y: 4, left: true, leftDown: true }, { shift: true });
const added = withMouse(add, 'default', 'battlefield', { x: 5, y: 4, leftUp: true }, { shift: true });
check(added.pulses.some((pulse) => pulse.action === 'select.add'), 'shift click adds');
const shifted = withMouse(add, 'default', 'battlefield', {}, { down: ['ShiftLeft'], shift: true });
check(shifted.holding.some((pulse) => pulse.action === 'select.modifier'), 'holding shift is the additive modifier');

const place = new InputRouter();
const base = emptySnapshot();
const confirm = frame(place, 'default', 'placement', { ...base, xr: [hand({ trigger: false, triggerUp: true })] });
// trigger click is an up edge after a down. Seed the gesture first.
const placeRouter = new InputRouter();
frame(placeRouter, 'default', 'placement', { ...emptySnapshot(), xr: [hand({ trigger: true, triggerDown: true })] });
const confirmed = frame(placeRouter, 'default', 'placement', { ...emptySnapshot(), xr: [hand({ trigger: false, triggerUp: true })] });
check(confirmed.pulses.some((pulse) => pulse.action === 'build.confirm'), 'trigger click confirms placement');
check(!confirmed.pulses.some((pulse) => pulse.action === 'pointer.use'), 'placement layer does not run the battlefield pointer');
void confirm;

const cancelRouter = new InputRouter();
const cancelled = frame(cancelRouter, 'default', 'placement', { ...emptySnapshot(), xr: [hand({ secondary: true, secondaryDown: true })] });
check(cancelled.pulses.some((pulse) => pulse.action === 'build.cancel'), 'B/Y cancels placement');

const grabRouter = new InputRouter();
const grabbing = frame(grabRouter, 'default', 'battlefield', { ...emptySnapshot(), xr: [hand({ grip: true, index: 0, hand: 'left' }), hand({ grip: true, index: 1, hand: 'right' })] });
check(grabbing.holding.filter((pulse) => pulse.action === 'table.grab').length === 2, 'both grips grab');
check(grabbing.holding.filter((pulse) => pulse.action === 'table.scale').length === 2, 'both grips scale');

const pinchRouter = new InputRouter();
frame(pinchRouter, 'default', 'battlefield', { ...emptySnapshot(), xr: [hand({ pinch: true, pinchDown: true })] });
const pinched = frame(pinchRouter, 'default', 'battlefield', { ...emptySnapshot(), xr: [hand({ pinch: false, pinchUp: true })] });
check(pinched.pulses.some((pulse) => pulse.action === 'pointer.use'), 'pinch click uses the pointer');

const uiRouter = new InputRouter();
frame(uiRouter, 'default', 'battlefield', {
  ...emptySnapshot(),
  xr: [hand({ pinch: true, pinchDown: true, hoveringUi: true, rayOrigin: [0, 1.4, -0.4], rayDir: [0, -0.4, -0.9] })],
});
const uiHold = frame(uiRouter, 'default', 'battlefield', {
  ...emptySnapshot(),
  xr: [hand({ pinch: true, hoveringUi: true, rayOrigin: [0.08, 1.44, -0.4], rayDir: [0.12, -0.35, -0.92] })],
});
check(!uiHold.xrMarquee, 'wrist UI hover drag does not start an xr marquee box');
const uiRelease = frame(uiRouter, 'default', 'battlefield', {
  ...emptySnapshot(),
  xr: [hand({ pinch: false, pinchUp: true, hoveringUi: true, rayOrigin: [0.08, 1.44, -0.4], rayDir: [0.12, -0.35, -0.92] })],
});
check(uiRelease.pulses.some((pulse) => pulse.action === 'pointer.use'), 'wrist UI pinch release fires pointer.use even with hand drift');
check(!uiRelease.pulses.some((pulse) => pulse.action === 'select.box'), 'wrist UI pinch release does not fire select.box');

const sceneRouter = new InputRouter();
const gripHold = frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ grip: true, gripDown: true })] });
check(gripHold.holding.some((pulse) => pulse.action === 'scene.grab'), 'scene grip hold grabs');
check(!gripHold.pulses.some((pulse) => pulse.action === 'scene.release'), 'scene.release does not fire on grip press');
const gripDrop = frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ grip: false, gripUp: true })] });
check(gripDrop.pulses.some((pulse) => pulse.action === 'scene.release'), 'scene.release fires on grip release');

frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ pinch: true, pinchDown: true, rayOrigin: [0, 1.4, -0.4], rayDir: [0, -1, 0] })] });
const pinchDrag = frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ pinch: true, rayOrigin: [0.3, 1.4, -0.4], rayDir: [0, -1, 0] })] });
check(pinchDrag.holding.some((pulse) => pulse.action === 'scene.grab'), 'scene pinch hold grabs while moving');
const pinchDrop = frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ pinch: false, pinchUp: true, rayOrigin: [0.3, 1.4, -0.4], rayDir: [0, -1, 0] })] });
check(pinchDrop.pulses.some((pulse) => pulse.action === 'scene.release'), 'scene.release fires on pinch release even after moving');
check(primaryHint(builtinProfiles()[0], 'battlefield', 'camera.pan.forward', true).includes('stick'), 'VR hint prefers XR binding');

const saved = exportControlsJson();
setActiveProfile('left-handed');
check(activeProfile().id === 'left-handed', 'the active profile switches');
const custom = getControls();
check(custom.profiles.some((profile) => profile.id === 'left-handed'), 'store lists the left-handed profile');
const roundTrip = importControlsJson(saved);
check(roundTrip.ok, 'profiles import from JSON');
check(activeProfile().id === 'default', 'import restores the active profile');

const sceneDesktop = new InputRouter();
withMouse(sceneDesktop, 'default', 'scene', { x: 100, y: 120, left: true, leftDown: true });
const sceneDragMove = withMouse(sceneDesktop, 'default', 'scene', { x: 140, y: 120, ndcX: 0.2, ndcY: 0, left: true });
const desktopGrab = sceneDragMove.holding.find((pulse) => pulse.action === 'scene.grab');
check(!!desktopGrab && desktopGrab.pointer?.startScreenX === 100 && desktopGrab.pointer?.startScreenY === 120, 'desktop drag holds scene.grab with start coordinates');
const sceneDragDrop = withMouse(sceneDesktop, 'default', 'scene', { x: 140, y: 120, ndcX: 0.2, ndcY: 0, left: false, leftUp: true });
check(sceneDragDrop.pulses.some((pulse) => pulse.action === 'scene.release'), 'desktop drag release fires scene.release');

frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ fist: true, fistDown: true })] });
const fistHold = frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ fist: true })] });
check(fistHold.holding.some((pulse) => pulse.action === 'scene.grab'), 'fist hold grabs in scene');
const fistDrop = frame(sceneRouter, 'default', 'scene', { ...emptySnapshot(), xr: [hand({ fist: false, fistUp: true })] });
check(fistDrop.pulses.some((pulse) => pulse.action === 'scene.release'), 'fist release fires scene.release');

const poked = frame(sceneRouter, 'default', 'scene', {
  ...emptySnapshot(),
  xr: [hand({ poke: true, pokeDown: true, pokeSurface: 'scene', pokeTarget: 'start' })],
});
check(poked.pulses.some((pulse) => pulse.action === 'scene.poke' && pulse.pointer?.surface === 'scene' && pulse.pointer?.target === 'start'), 'hand poke forwards scene button target');

const sceneStartKey = withMouse(sceneRouter, 'default', 'scene', {}, { down: ['Enter'], pressed: ['Enter'] });
check(sceneStartKey.pulses.some((pulse) => pulse.action === 'scene.start'), 'Enter emits scene.start in scene context');
const sceneExitKey = withMouse(sceneRouter, 'default', 'scene', {}, { down: ['Escape'], pressed: ['Escape'] });
check(sceneExitKey.pulses.some((pulse) => pulse.action === 'scene.exit'), 'Escape emits scene.exit in scene context');
const drillKey = withMouse(sceneRouter, 'default', 'battlefield', {}, { down: ['KeyT'], pressed: ['KeyT'] });
check(drillKey.pulses.some((pulse) => pulse.action === 'train.drill'), 'T emits train.drill on battlefield');
const lookKey = withMouse(new InputRouter(), 'default', 'battlefield', {}, { down: ['KeyL'], pressed: ['KeyL'] });
check(lookKey.pulses.some((pulse) => pulse.action === 'alert.look'), 'L looks at a contact');
const leanKey = withMouse(new InputRouter(), 'default', 'battlefield', {}, { down: ['KeyG'], pressed: ['KeyG'] });
check(leanKey.pulses.some((pulse) => pulse.action === 'table.tilt.step'), 'G cycles the table lean');
const tip = withMouse(new InputRouter(), 'default', 'battlefield', {}, { down: ['BracketLeft'] });
check(tip.holding.some((pulse) => pulse.action === 'table.tilt.near'), 'left bracket holds the near-edge tip');
check(builtinProfiles()[0].layers.placement.some((binding) => binding.action === 'alert.look'), 'L still looks while placing');

const backquoteLook = withMouse(new InputRouter(), 'default', 'battlefield', {}, { down: ['Backquote'], pressed: ['Backquote'] });
check(backquoteLook.pulses.some((pulse) => pulse.action === 'alert.look'), 'backquote looks at a contact on default layout');

// Verify swapMouseButtons flips physical left/right cleanly (including marquee box & placement)
const swapRouter = new InputRouter();
swapRouter.swapMouseButtons = true;
withMouse(swapRouter, 'left-handed', 'battlefield', { x: 10, y: 10, right: true, rightDown: true });
const swapSel = withMouse(swapRouter, 'left-handed', 'battlefield', { x: 11, y: 11, right: false, rightUp: true });
check(swapSel.pulses.some((p) => p.action === 'select'), 'swapped physical right click selects');
withMouse(swapRouter, 'left-handed', 'battlefield', { x: 0, y: 0, right: true, rightDown: true });
const swapDrag = withMouse(swapRouter, 'left-handed', 'battlefield', { x: 42, y: 28, right: true });
check(!!swapDrag.marquee && swapDrag.marquee.w > 10, 'swapped physical right drag previews marquee box');
const swapBox = withMouse(swapRouter, 'left-handed', 'battlefield', { x: 48, y: 36, right: false, rightUp: true });
check(swapBox.pulses.some((p) => p.action === 'select.box'), 'swapped physical right drag box-selects');
withMouse(swapRouter, 'left-handed', 'battlefield', { x: 10, y: 10, left: true, leftDown: true });
const swapCmd = withMouse(swapRouter, 'left-handed', 'battlefield', { x: 10, y: 10, left: false, leftUp: true });
check(swapCmd.pulses.some((p) => p.action === 'command'), 'swapped physical left click commands');
withMouse(swapRouter, 'left-handed', 'placement', { x: 10, y: 10, right: true, rightDown: true });
const swapConfirm = withMouse(swapRouter, 'left-handed', 'placement', { x: 10, y: 10, right: false, rightUp: true });
check(swapConfirm.pulses.some((p) => p.action === 'build.confirm'), 'swapped physical right click confirms placement');
withMouse(swapRouter, 'left-handed', 'placement', { x: 10, y: 10, left: true, leftDown: true });
const swapCancel = withMouse(swapRouter, 'left-handed', 'placement', { x: 10, y: 10, left: false, leftUp: true });
check(swapCancel.pulses.some((p) => p.action === 'build.cancel'), 'swapped physical left click cancels placement');

const conflict = findConflicts(builtinProfiles()[0].layers.battlefield, { kind: 'key', code: 'KeyB', gesture: 'press' }, 'order.stop');
check(conflict.some((binding) => binding.action === 'build.menu'), 'rebinding B onto Stop reports the Build menu conflict');
check(inputKey({ kind: 'key', code: 'KeyB', gesture: 'press' }) !== inputKey({ kind: 'key', code: 'KeyB', gesture: 'hold' }), 'hold and press are different bindings');

registerAction(
  { id: 'drill.extra', label: 'Extra Drill', group: 'Train', kind: 'instant', contexts: ['battlefield'] },
  [{ context: 'battlefield', input: { kind: 'key', code: 'KeyP', gesture: 'press' } }],
);
check(listActions().some((action) => action.id === 'drill.extra'), 'a mode can register an action');
check(getControls().profiles[0].layers.battlefield.some((binding) => binding.action === 'drill.extra'), 'the registered default binding is merged');

if (failed) {
  console.error(`${failed} binding check(s) failed`);
  process.exit(1);
}
console.log('binding checks passed');
