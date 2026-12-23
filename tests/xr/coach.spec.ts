import { expect, test, type Page } from '@playwright/test';
import { aim, enterVr, frames, mapToWorld, openGame, state, tap } from './support.ts';

test('desktop coach walks select, send, Armory, and Look', async ({ page }) => {
  await openGame(page, false, 'match&pauseAi=1&strike=1');
  let snap = await state(page);
  expect(snap.coach?.active).toBe(true);
  expect(snap.coach?.text).toContain('Select a Rigger');
  await expect(page.getByTestId('coach')).toBeVisible();
  await page.getByRole('button', { name: /^Riggers/ }).click();
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.step).toBe('command');
  expect(snap.coach?.text).toContain('Send them');

  const ground = await project(page, 18, 0.4, 16);
  await page.mouse.click(ground.x, ground.y, { button: 'right' });
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.step).toBe('armory');
  expect(snap.coach?.text).toContain('Raise an Armory');

  await page.getByTestId('dock-build.menu').click();
  await frames(page, 3);
  await page.getByTestId('dock-build.armory').click();
  await frames(page, 2);
  let placed = false;
  for (let attempt = 0; attempt < 2 && !placed; attempt++) {
    if (attempt > 0) await frames(page, 8);
    for (const [x, z] of openFootprints(await state(page))) {
      const spot = await project(page, x, 0.4, z);
      const tag = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName ?? 'none', [spot.x, spot.y]);
      if (tag !== 'CANVAS') continue;
      await page.mouse.click(spot.x, spot.y);
      await frames(page, 3);
      snap = await state(page);
      placed = snap.buildings.some((building) => building.owner === 0 && building.kind === 'armory');
      if (placed) break;
    }
  }
  expect(placed, 'an Armory footprint accepts the click').toBe(true);
  expect(snap.coach?.step).toBe('contact');
  expect(snap.coach?.text).toContain('Answer the contact');

  await page.getByTestId('alert-look').click();
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('glassreach.coach.v1'))).toBe('done');
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState: () => { orders: unknown[] } } }).__glassreach?.getState().orders.length);
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(1600);
});

async function project(page: import('@playwright/test').Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(({ x: mx, y: my, z: mz }) => (
    window as unknown as { __glassreach: { project: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.project(mx, my, mz), { x, y, z });
  expect(point, `project ${x},${z}`).toBeTruthy();
  return point!;
}

test('skip tip is remembered, and a harness match stays quiet', async ({ page }) => {
  await openGame(page);
  await page.getByTestId('coach-skip').click();
  await frames(page, 2);
  expect((await state(page)).coach?.active).toBe(false);
  await page.reload();
  await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState: () => { orders: unknown[] } } }).__glassreach?.getState().orders.length);
  expect((await state(page)).coach?.active).toBe(false);

  await openGame(page, true);
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(800);
});

test('vr wrist walks select, send, Armory, and Look', async ({ page }) => {
  await openGame(page, true, 'match&harness=1&coach=1&pauseAi=1&strike=1');
  await enterVr(page);
  expect((await state(page)).coach?.text).toContain('Select a Rigger');
  await pokeWrist(page, 'select.idle');
  expect((await state(page)).coach?.step).toBe('command');

  let sent = false;
  for (const [x, z] of [[18, 16], [16, 12], [14, 18]]) {
    await pokeGround(page, x, z);
    if ((await state(page)).coach?.step === 'armory') {
      sent = true;
      break;
    }
  }
  expect(sent, 'a trigger on the mesa sends the Couriers').toBe(true);

  await pokeWrist(page, 'order.stop');
  await pokeWrist(page, 'build.menu');
  await pokeWrist(page, 'build.armory');
  let placed = false;
  for (const [x, z] of openFootprints(await state(page))) {
    await pokeGround(page, x, z);
    const snap = await state(page);
    placed = snap.buildings.some((building) => building.owner === 0 && building.kind === 'armory');
    if (placed) {
      expect(snap.coach?.step).toBe('contact');
      break;
    }
  }
  expect(placed, 'the wrist places an Armory').toBe(true);
  await pokeWrist(page, 'alert.look');
  expect((await state(page)).coach?.active).toBe(false);
  await page.waitForTimeout(1400);
});

async function pokeWrist(page: Page, id: string): Promise<void> {
  let button: { position: number[]; normal: number[] } | undefined;
  for (let attempt = 0; attempt < 8 && !button; attempt++) {
    button = (await state(page)).wristButtons.find((item) => item.id === id);
    if (!button) await frames(page, 2);
  }
  expect(button, id).toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
}

/** Pads clear of Riggers and halls. Slow frames let the opening crew walk onto a fixed pad. */
function openFootprints(snap: Awaited<ReturnType<typeof state>>): [number, number][] {
  const blocked = [
    ...snap.orders.filter((unit) => unit.owner === 0).map((unit) => ({ x: unit.x, z: unit.z, r: 2.4 })),
    ...snap.buildings.filter((building) => building.owner === 0).map((building) => ({ x: building.cx + 1.5, z: building.cz + 1.5, r: 3.4 })),
  ];
  const spots: [number, number][] = [];
  for (let cx = 8; cx <= 28 && spots.length < 8; cx += 3) {
    for (let cz = 8; cz <= 28 && spots.length < 8; cz += 3) {
      const x = cx + 1.2;
      const z = cz + 1.2;
      if (blocked.some((item) => Math.hypot(item.x - x, item.z - z) < item.r)) continue;
      spots.push([x, z]);
    }
  }
  return spots;
}

async function pokeGround(page: Page, x: number, z: number): Promise<void> {
  const table = (await state(page)).table;
  const site = mapToWorld(table, x, 0.35, z);
  const eye = { x: site.x + 0.02, y: site.y + 0.18, z: site.z + 0.08 };
  await aim(page, 'right', site, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
}

test('vr skip tip clears the plaque', async ({ page }) => {
  await openGame(page, true, 'match&harness=1&coach=1');
  await enterVr(page);
  let snap = await state(page);
  expect(snap.coach?.active).toBe(true);
  expect(snap.coach?.text).toContain('Select a Rigger');
  const button = snap.wristButtons.find((item) => item.id === 'coach.skip');
  expect(button, 'wrist Skip tip').toBeTruthy();
  const eye = {
    x: button!.position[0] + button!.normal[0] * 0.16,
    y: button!.position[1] + button!.normal[1] * 0.16,
    z: button!.position[2] + button!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: button!.position[0], y: button!.position[1], z: button!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);
  await page.waitForTimeout(3200);
});
