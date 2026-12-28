import { expect, test, type Page } from '@playwright/test';
import { advance, aim, enterVr, frames, lookQuaternion, openGame, state, tap } from './support.ts';

/**
 * Headset proof. The wrist is the only panel, so the cost, the queue line,
 * and the block reason have to be on it.
 */
const QUERY = 'match&harness=1&pauseAi=1&instantBuild=1';
const DWELL = process.env.RECORD_VIDEOS ? 600 : 120;

test('VR: wrist shows the price, the queue, and the block', async ({ page }) => {
  test.setTimeout(process.env.CI ? 600_000 : 120_000);
  await openGame(page, true, QUERY);
  await enterVr(page);

  const foundry = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
  expect(foundry?.world).toBeTruthy();
  await aim(
    page,
    'right',
    foundry!.world!,
    { x: foundry!.world!.x, y: foundry!.world!.y + 0.4, z: foundry!.world!.z + 0.08 },
  );
  await tap(page, 'right', 'trigger');
  await frames(page, 4);
  let snap = await state(page);
  expect(snap.selection).toContain(foundry!.id);
  const courier = snap.slots?.find((slot) => slot.id === 'train.courier');
  expect(courier?.sub).toContain('Crystal');
  expect(courier?.sub).toContain('crew');
  expect(courier?.why ?? '').not.toContain('Crew');
  await lookAt(page, 'train.courier');
  await page.waitForTimeout(DWELL);

  await poke(page, 'train.courier');
  snap = await state(page);
  const hall = snap.buildings.find((b) => b.owner === 0 && b.kind === 'foundry');
  expect(hall?.queue).toContain('courier');
  await lookAt(page, 'train.courier');
  await page.waitForTimeout(DWELL);

  await fillCrew(page);
  await lookAt(page, 'train.courier');
  expect((await state(page)).slots?.find((slot) => slot.id === 'train.courier')?.why ?? '').toContain('Crew');
  await page.waitForTimeout(DWELL);

  await openGame(page, true, QUERY);
  await enterVr(page);
  // Park starting Couriers so Shardglass deliveries cannot refill the bank mid-assertion on slow CI CPUs.
  await poke(page, 'select.idle');
  await poke(page, 'order.stop');
  await poke(page, 'build.menu');
  await poke(page, 'build.armory');
  const pad = (await state(page)).pads?.find((item) => item.kind === 'armory');
  expect(pad?.world).toBeTruthy();
  await aim(
    page,
    'right',
    pad!.world!,
    { x: pad!.world!.x, y: pad!.world!.y + 0.45, z: pad!.world!.z + 0.05 },
  );
  await tap(page, 'right', 'trigger');
  await frames(page, 4);
  const armory = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'armory' && b.finished);
  expect(armory?.world).toBeTruthy();
  await aim(
    page,
    'right',
    armory!.world!,
    { x: armory!.world!.x, y: armory!.world!.y + 0.4, z: armory!.world!.z + 0.08 },
  );
  await tap(page, 'right', 'trigger');
  await frames(page, 4);
  await poke(page, 'kiln.lance');
  const priced = await state(page);
  expect(priced.slots?.find((slot) => slot.id === 'train.dart')?.sub).toContain('Fuel');
  expect(priced.slots?.find((slot) => slot.id === 'train.rampart')?.sub).toContain('Alloy');
  expect(priced.slots?.find((slot) => slot.id === 'train.prism')?.why ?? '').toContain('Rail Core');
  await lookAt(page, 'train.rampart');
  await page.waitForTimeout(DWELL);
  for (let n = 0; n < 14; n++) {
    let cur = await state(page);
    if (!cur.selection.includes(armory!.id)) {
      await selectArmory(page, armory!.world!);
      cur = await state(page);
    }
    const why = cur.slots?.find((slot) => slot.id === 'train.dart')?.why ?? '';
    if (/Crystal|Fuel/.test(why)) break;
    if (why.includes('Queue')) {
      await advance(page, 4);
      continue;
    }
    await poke(page, 'train.dart');
  }
  if (!(await state(page)).selection.includes(armory!.id)) await selectArmory(page, armory!.world!);
  await lookAt(page, 'train.dart');
  await expect.poll(async () => {
    let cur = await state(page);
    if (!cur.selection.includes(armory!.id)) {
      await selectArmory(page, armory!.world!);
      cur = await state(page);
    }
    return cur.slots?.find((slot) => slot.id === 'train.dart')?.why ?? '';
  }, { timeout: 8_000 }).toMatch(/Crystal|Fuel/);
  expect((await state(page)).buildings.find((b) => b.id === armory!.id)?.queue.join(' ')).toContain('dart');
  await page.waitForTimeout(DWELL);
});

async function selectArmory(page: Page, world: { x: number; y: number; z: number }): Promise<void> {
  await aim(page, 'right', world, { x: world.x, y: world.y + 0.4, z: world.z + 0.08 });
  await tap(page, 'right', 'trigger');
  await frames(page, 4);
}

async function fillCrew(page: Page): Promise<void> {
  for (let step = 0; step < 24; step++) {
    const why = (await state(page)).slots?.find((slot) => slot.id === 'train.courier')?.why ?? '';
    if (why.includes('Crew')) return;
    if (why.includes('Queue') || why.includes('Crystal')) {
      await advance(page, 6.5);
      continue;
    }
    await poke(page, 'train.courier');
  }
  throw new Error('crew cap never appeared on the wrist');
}

async function poke(page: Page, id: string): Promise<void> {
  const snap = await state(page);
  const button = snap.wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 1);
}

async function lookAt(page: Page, id: string): Promise<void> {
  const button = (await state(page)).wristButtons.find((item) => item.id === id);
  expect(button, id).toBeTruthy();
  const target = { x: button!.position[0], y: button!.position[1], z: button!.position[2] };
  const eye = {
    x: target.x + button!.normal[0] * 0.24,
    y: target.y + button!.normal[1] * 0.24,
    z: target.z + button!.normal[2] * 0.24,
  };
  const quaternion = lookQuaternion(eye, target);
  await page.evaluate(({ from, quaternion: q }) => {
    const device = (window as unknown as {
      __iwer: {
        position: { set: (x: number, y: number, z: number) => void };
        quaternion: { set: (x: number, y: number, z: number, w: number) => void };
      };
    }).__iwer;
    device.position.set(from.x, from.y, from.z);
    device.quaternion.set(q[0], q[1], q[2], q[3]);
  }, { from: eye, quaternion });
  await frames(page, 2);
}
