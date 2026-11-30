import { expect, test } from '@playwright/test';
import { above, aim, enterVr, frames, holdButton, mapToWorld, openGame, playerUnits, state, tap, tapUnit } from './support.ts';

test('vr controllers select, command, grab, and scale', async ({ page }) => {
  await openGame(page, true);
  await enterVr(page);
  let snap = await state(page);
  const [first, second] = playerUnits(snap);
  const table = () => snap.table;
  const world = (x: number, z: number) => mapToWorld(table(), x, 0.45, z);

  await tapUnit(page, first.id, 'trigger');
  snap = await state(page);
  expect(snap.selection).toContain(first.id);

  await holdButton(page, 'left', 'x-button', 1);
  await tapUnit(page, second.id, 'trigger');
  await holdButton(page, 'left', 'x-button', 0);
  snap = await state(page);
  expect(snap.selection).toEqual(expect.arrayContaining([first.id, second.id]));

  await page.keyboard.press('4');
  await frames(page, 2);
  expect(playerUnits(await state(page)).find((unit) => unit.id === first.id)?.order).toBeNull();
  await tap(page, 'right', 'a-button');
  snap = await state(page);
  expect(playerUnits(snap).find((unit) => unit.id === first.id)?.order?.type).toBe('gather');

  await page.keyboard.press('4');
  await frames(page, 2);
  const aimed = playerUnits(await state(page)).find((unit) => unit.id === first.id) ?? first;
  const point = world(aimed.x + 6, aimed.z + 4);
  await aim(page, 'right', point, above(point));
  await tap(page, 'right', 'trigger');
  snap = await state(page);
  const ordered = playerUnits(snap).find((unit) => unit.id === first.id)?.order?.type;
  expect(['move', 'gather', 'attack']).toContain(ordered);

  snap = await state(page);
  const live = playerUnits(snap);
  const foundry = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  const xs = [...live.map((unit) => unit.x), (foundry?.cx ?? 5) + 1.5];
  const zs = [...live.map((unit) => unit.z), (foundry?.cz ?? 5) + 1.5];
  const start = world(Math.min(...xs) - 1.5, Math.min(...zs) - 1.5);
  const end = world(Math.max(...xs) + 1.5, Math.max(...zs) + 1.5);
  await page.evaluate(async ({ from, to }) => {
    const controller = (window as unknown as { __iwer: { controllers: { right: { position: { set: (x: number, y: number, z: number) => void }; quaternion: { set: (x: number, y: number, z: number, w: number) => void }; updateButtonValue: (id: string, value: number) => void } } } }).__iwer.controllers.right;
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => { left -= 1; if (left <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    controller.quaternion.set(0, 0.7071067811865475, 0.7071067811865476, 0);
    controller.position.set(from.x, from.y + 0.4, from.z);
    await wait(2);
    controller.updateButtonValue('trigger', 1);
    await wait(2);
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      controller.position.set(from.x + (to.x - from.x) * t, from.y + 0.4, from.z + (to.z - from.z) * t);
      await wait(1);
    }
    controller.updateButtonValue('trigger', 0);
    await wait(3);
  }, { from: start, to: end });
  snap = await state(page);
  expect(snap.selection.length).toBeGreaterThanOrEqual(2);
  expect(snap.buildings.some((building) => building.owner === 0 && snap.selection.includes(building.id))).toBe(true);

  await page.keyboard.press('b');
  await frames(page, 2);
  await page.keyboard.press('1');
  await frames(page, 2);
  expect((await state(page)).build).toBe('armory');
  await tap(page, 'right', 'b-button');
  expect((await state(page)).build).toBeNull();

  const before = (await state(page)).table.position.slice();
  await aim(page, 'right', { x: 0.1, y: 1.1, z: -0.4 }, { x: 0.1, y: 1.25, z: -0.2 });
  await holdButton(page, 'right', 'squeeze', 1);
  await page.evaluate(() => {
    const controller = (window as unknown as { __iwer: { controllers: { right: { position: { x: number; y: number; z: number } } } } }).__iwer.controllers.right;
    controller.position.x += 0.12;
    controller.position.z -= 0.08;
  });
  await frames(page, 3);
  snap = await state(page);
  expect(Math.hypot(snap.table.position[0] - before[0], snap.table.position[2] - before[2])).toBeGreaterThan(0.05);
  const yawBefore = snap.table.quaternion.slice();
  await page.evaluate(() => {
    const controller = (window as unknown as { __iwer: { controllers: { right: { quaternion: { set: (x: number, y: number, z: number, w: number) => void } } } } }).__iwer.controllers.right;
    controller.quaternion.set(0, 0.38, 0, 0.925);
  });
  await frames(page, 3);
  snap = await state(page);
  expect(snap.table.quaternion[1]).not.toBeCloseTo(yawBefore[1], 2);
  await holdButton(page, 'right', 'squeeze', 0);

  await page.keyboard.press('v');
  await frames(page, 2);
  const scaleBefore = (await state(page)).table.scale[0];
  await page.evaluate(async () => {
    const device = (window as unknown as { __iwer: { controllers: Record<string, { position: { set: (x: number, y: number, z: number) => void }; updateButtonValue: (id: string, value: number) => void }> } }).__iwer;
    const wait = (n: number) => new Promise<void>((resolve) => {
      let left = n;
      const step = () => { left -= 1; if (left <= 0) resolve(); else requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
    device.controllers.left.position.set(-0.15, 1.2, -0.35);
    device.controllers.right.position.set(0.15, 1.2, -0.35);
    await wait(2);
    device.controllers.left.updateButtonValue('squeeze', 1);
    device.controllers.right.updateButtonValue('squeeze', 1);
    await wait(2);
    for (let i = 1; i <= 5; i++) {
      const spread = 0.15 + i * 0.04;
      device.controllers.left.position.set(-spread, 1.2, -0.35);
      device.controllers.right.position.set(spread, 1.2, -0.35);
      await wait(1);
    }
    await wait(2);
    device.controllers.left.updateButtonValue('squeeze', 0);
    device.controllers.right.updateButtonValue('squeeze', 0);
    await wait(2);
  });
  expect((await state(page)).table.scale[0]).toBeGreaterThan(scaleBefore + 0.004);

  const stickBefore = (await state(page)).table.position[2];
  await page.evaluate(() => {
    (window as unknown as { __iwer: { controllers: { left: { updateAxis: (id: string, type: string, value: number) => void } } } }).__iwer.controllers.left.updateAxis('thumbstick', 'y-axis', -1);
  });
  await frames(page, 8);
  await page.evaluate(() => {
    (window as unknown as { __iwer: { controllers: { left: { updateAxis: (id: string, type: string, value: number) => void } } } }).__iwer.controllers.left.updateAxis('thumbstick', 'y-axis', 0);
  });
  expect((await state(page)).table.position[2]).not.toBeCloseTo(stickBefore, 3);
});
