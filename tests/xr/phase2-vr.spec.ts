import { expect, test, type Page } from '@playwright/test';
import { mouseTap, placeHall } from './drill-run.ts';
import { advance, aim, enterVr, frames, holdButton, mapToWorld, openGame, playerUnits, state, tap, tapUnit } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1&reveal=1';

async function pokeWrist(page: Page, id: string): Promise<void> {
  const button = (await state(page)).wristButtons.find((item) => item.id === id);
  expect(button, `missing wrist button ${id}`).toBeTruthy();
  const target = { x: button!.position[0], y: button!.position[1], z: button!.position[2] };
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', target, eye);
  await tap(page, 'right', 'trigger');
}

test('vr phase 2: wrist lever, drop-pod beacon, trench zoom, and drawn attack arc', async ({ page }) => {
  await openGame(page, true, QUERY);
  await placeHall(page, 'armory', mouseTap);
  await enterVr(page);

  const wrist = (await state(page)).wristButtons;
  for (const id of ['drop.beacon', 'camera.trench', 'order.arc', 'doctrine.lever']) {
    expect(wrist.some((button) => button.id === id), `wrist missing ${id}`).toBe(true);
  }

  // 1. Armory doctrine lever (VR wrist button)
  await pokeWrist(page, 'doctrine.lever');
  await frames(page, 3);
  expect((await state(page)).kiln).toBe('lance');
  await pokeWrist(page, 'doctrine.lever');
  await frames(page, 2);
  expect((await state(page)).kiln).toBe('lance');
  expect((await state(page)).toasts.some((toast) => /already locked/i.test(toast))).toBe(true);

  // 2. Drop-pod reinforcement beacon (VR wrist + aim onto mesa + trigger)
  const before = playerUnits(await state(page)).length;
  await pokeWrist(page, 'drop.beacon');
  await frames(page, 2);
  expect((await state(page)).beaconArmed).toBe(true);
  const dropWorld = mapToWorld((await state(page)).table, 16, 0.3, 18);
  await aim(page, 'right', dropWorld, { x: dropWorld.x, y: dropWorld.y + 0.35, z: dropWorld.z + 0.15 });
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  expect((await state(page)).pendingDrops?.length ?? 0).toBeGreaterThan(0);
  await advance(page, 1.4);
  expect(playerUnits(await state(page)).length).toBeGreaterThan(before);
  expect((await state(page)).toasts.some((toast) => /Drop-pod landed/i.test(toast))).toBe(true);

  // 3. Trench-level zoom (VR wrist button + right thumbstick click)
  const scaleBefore = (await state(page)).table.scale[0];
  await pokeWrist(page, 'camera.trench');
  await frames(page, 18);
  expect((await state(page)).trench).toBe(true);
  expect((await state(page)).table.scale[0]).toBeGreaterThan(scaleBefore + 0.02);
  await pokeWrist(page, 'camera.trench');
  await frames(page, 20);
  expect((await state(page)).trench).toBe(false);

  await tap(page, 'right', 'thumbstick');
  await frames(page, 16);
  expect((await state(page)).trench).toBe(true);
  await tap(page, 'right', 'thumbstick');
  await frames(page, 20);
  expect((await state(page)).trench).toBe(false);

  // 4. Drawn attack arc (select dropped trooper, arm Arc on wrist, sweep curve, release)
  const trooper = playerUnits(await state(page)).find((unit) => unit.kind !== 'courier');
  expect(trooper, 'expected a dropped Rifle Trooper').toBeTruthy();
  await tapUnit(page, trooper!.id);
  await frames(page, 2);
  await pokeWrist(page, 'order.arc');
  await frames(page, 2);
  expect((await state(page)).arcArmed).toBe(true);
  const table = (await state(page)).table;
  const p1 = mapToWorld(table, 12, 0.3, 14);
  const p2 = mapToWorld(table, 18, 0.3, 16);
  const p3 = mapToWorld(table, 20, 0.3, 22);
  await aim(page, 'right', p1, { x: p1.x, y: p1.y + 0.35, z: p1.z + 0.15 });
  await holdButton(page, 'right', 'trigger', 1);
  await frames(page, 2);
  await aim(page, 'right', p2, { x: p2.x, y: p2.y + 0.35, z: p2.z + 0.15 });
  await frames(page, 2);
  await aim(page, 'right', p3, { x: p3.x, y: p3.y + 0.35, z: p3.z + 0.15 });
  await frames(page, 2);
  await holdButton(page, 'right', 'trigger', 0);
  await frames(page, 4);
  const ordered = playerUnits(await state(page)).filter((unit) => unit.kind !== 'courier' && unit.order?.type === 'move');
  expect(ordered.length).toBeGreaterThan(0);
});
