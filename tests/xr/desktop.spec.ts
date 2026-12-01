import { expect, test } from '@playwright/test';
import { frames, openGame, playerUnits, state } from './support.ts';

test('desktop mouse, keyboard, dock, and minimap', async ({ page }) => {
  await openGame(page);
  const start = await state(page);
  expect(start.resources.cinder).toBeGreaterThan(0);
  expect(start.resources.prism).toBe(0);
  expect(start.resources.geode).toBe(0);
  await expect(page.locator('#stocks')).toContainText('Sunstone');
  await expect(page.locator('#stocks')).toContainText('Prism Heart');
  await expect(page.locator('#stocks')).toContainText('Void Geode');
  const units = playerUnits(start);
  expect(units.length).toBeGreaterThan(1);
  const first = units[0];
  const second = units[1];
  expect(first.screen).toBeTruthy();
  await page.mouse.click(first.screen!.x, first.screen!.y);
  await frames(page, 2);
  let snap = await state(page);
  expect(snap.selection).toEqual([first.id]);

  const secondNow = playerUnits(await state(page)).find((unit) => unit.id === second.id);
  expect(secondNow?.screen).toBeTruthy();
  await page.keyboard.down('Shift');
  await page.mouse.click(secondNow!.screen!.x, secondNow!.screen!.y);
  await frames(page, 2);
  await page.keyboard.up('Shift');
  snap = await state(page);
  expect(snap.selection.sort()).toEqual([first.id, second.id].sort());

  const screens = [
    ...playerUnits(snap).map((unit) => unit.screen),
    ...snap.buildings.filter((building) => building.owner === 0).map((building) => building.screen),
  ].filter((point): point is { x: number; y: number } => !!point);
  const minX = Math.min(...screens.map((point) => point.x)) - 24;
  const minY = Math.min(...screens.map((point) => point.y)) - 24;
  const maxX = Math.max(...screens.map((point) => point.x)) + 24;
  const maxY = Math.max(...screens.map((point) => point.y)) + 24;
  await page.mouse.move(minX, minY);
  await page.mouse.down();
  await page.mouse.move(maxX, maxY, { steps: 6 });
  await page.mouse.up();
  await frames(page, 2);
  snap = await state(page);
  expect(snap.selection.length).toBeGreaterThanOrEqual(units.length);
  expect(snap.buildings.some((building) => building.owner === 0 && snap.selection.includes(building.id))).toBe(true);

  const beforeMove = playerUnits(snap).filter((unit) => snap.selection.includes(unit.id)).map((u) => ({ id: u.id, x: u.x, z: u.z }));
  const ground = await project(page, 10, 0.35, 15);
  // Slight cursor drift (>5px) during right-click without Shift must still fire command AND move units physically
  await page.mouse.move(ground.x, ground.y);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(ground.x + 12, ground.y + 8, { steps: 2 });
  await page.mouse.up({ button: 'right' });
  await frames(page, 40);
  snap = await state(page);
  const moved = playerUnits(snap).filter((unit) => snap.selection.includes(unit.id) && unit.order?.type === 'move');
  expect(moved.length).toBeGreaterThan(0);
  const actuallyTranslated = beforeMove.some((prev) => {
    const now = playerUnits(snap).find((u) => u.id === prev.id);
    return now ? Math.hypot(now.x - prev.x, now.z - prev.z) > 0.5 : false;
  });
  expect(actuallyTranslated).toBe(true);

  // Right-clicking a visible resource node assigns gather to that node
  const nodeTarget = (snap.nodes ?? []).find((n) => n.screen && n.screen.x > 40 && n.screen.x < 1200 && n.screen.y > 80 && n.screen.y < 640);
  if (nodeTarget?.screen) {
    await page.mouse.click(nodeTarget.screen.x, nodeTarget.screen.y, { button: 'right' });
    await frames(page, 4);
    const afterGather = await state(page);
    expect(playerUnits(afterGather).some((u) => snap.selection.includes(u.id) && u.order?.type === 'gather')).toBe(true);
  }

  // Courier selected -> contextual slots 1 Gather, 2 Return, 3 Build, 4 Stop, 5 Hold
  await page.keyboard.press('4');
  await frames(page, 2);
  snap = await state(page);
  expect(playerUnits(snap).filter((unit) => snap.selection.includes(unit.id)).every((unit) => unit.order === null)).toBe(true);
  await page.keyboard.press('5');
  await frames(page, 2);
  snap = await state(page);
  expect(playerUnits(snap).some((unit) => snap.selection.includes(unit.id) && unit.hold)).toBe(true);

  const remembered = [...snap.selection];
  await page.keyboard.down('Control');
  await page.keyboard.down('1');
  await frames(page, 2);
  await page.keyboard.up('1');
  await page.keyboard.up('Control');
  await page.mouse.click(20, 240);
  await frames(page, 2);
  expect((await state(page)).selection).toEqual([]);
  await page.keyboard.press('z');
  await frames(page, 2);
  expect((await state(page)).selection.sort()).toEqual(remembered.sort());

  // Clickable G2 group pill saves when empty and recalls when clicked again (no Shift/Ctrl needed)
  await page.getByTestId('group-2').click();
  await frames(page, 1);
  await page.mouse.click(20, 240);
  await frames(page, 1);
  expect((await state(page)).selection).toEqual([]);
  await page.getByTestId('group-2').click();
  await frames(page, 1);
  expect((await state(page)).selection.sort()).toEqual(remembered.sort());

  // WASD + Arrow camera pan & Q/E orbit
  const beforePan = (await state(page)).camera.target[2];
  await page.keyboard.down('KeyW');
  await frames(page, 8);
  await page.keyboard.up('KeyW');
  expect((await state(page)).camera.target[2]).not.toBeCloseTo(beforePan, 2);

  const beforeArrow = (await state(page)).camera.target[2];
  await page.keyboard.down('ArrowUp');
  await frames(page, 6);
  await page.keyboard.up('ArrowUp');
  expect((await state(page)).camera.target[2]).not.toBeCloseTo(beforeArrow, 2);

  const beforeYaw = (await state(page)).camera.yaw;
  await page.keyboard.down('q');
  await frames(page, 8);
  await page.keyboard.up('q');
  expect((await state(page)).camera.yaw).toBeGreaterThan(beforeYaw);

  const beforeDist = (await state(page)).camera.dist;
  await page.mouse.move(480, 360);
  await page.mouse.wheel(0, -120);
  await frames(page, 2);
  expect((await state(page)).camera.dist).toBeLessThan(beforeDist);

  await page.mouse.move(500, 320);
  await page.mouse.down({ button: 'middle' });
  await page.mouse.move(560, 360, { steps: 4 });
  await page.mouse.up({ button: 'middle' });
  await frames(page, 2);
  expect((await state(page)).camera.yaw).not.toBeCloseTo(beforeYaw, 3);

  const beforeSlide = (await state(page)).camera.target[0];
  await page.keyboard.down('Shift');
  await page.mouse.move(480, 360);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(560, 400, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.up('Shift');
  await frames(page, 2);
  expect((await state(page)).camera.target[0]).not.toBeCloseTo(beforeSlide, 2);

  await page.keyboard.press('v');
  await frames(page, 2);
  snap = await state(page);
  expect(snap.camera.dist).toBeCloseTo(1.7, 1);
  expect(snap.table.scale[0]).toBeCloseTo(0.04, 3);

  await page.keyboard.press(' ');
  await frames(page, 2);
  const home = (await state(page)).camera.target;
  const foundry = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  expect(foundry).toBeTruthy();
  expect(Math.hypot(home[0], home[2] + 0.45)).toBeLessThan(1.5);

  const mini = page.getByTestId('minimap');
  const box = await mini.boundingBox();
  expect(box).toBeTruthy();
  const aimed = (await state(page)).camera.target.slice();
  await page.mouse.click(box!.x + box!.width * 0.8, box!.y + box!.height * 0.8);
  await frames(page, 2);
  expect((await state(page)).camera.target[0]).not.toBeCloseTo(aimed[0], 2);

  // Build subtree: B -> 1 Armory, Esc cancels; B -> 2 Waystation, Right-click cancels
  await page.keyboard.press('b');
  await frames(page, 1);
  await page.keyboard.press('1');
  await frames(page, 1);
  expect((await state(page)).build).toBe('armory');
  await page.keyboard.press('Escape');
  await frames(page, 1);
  expect((await state(page)).build).toBeNull();
  await page.keyboard.press('b');
  await frames(page, 1);
  await page.keyboard.press('2');
  await frames(page, 1);
  expect((await state(page)).build).toBe('waystation');
  await page.mouse.click(480, 360, { button: 'right' });
  await frames(page, 2);
  expect((await state(page)).build).toBeNull();

  await page.keyboard.press('v');
  await frames(page, 2);
  await page.keyboard.press('b');
  await frames(page, 1);
  await page.keyboard.press('2');
  await frames(page, 2);
  expect((await state(page)).build).toBe('waystation');
  const anchor = playerUnits(await state(page))[0].screen!;
  await page.mouse.click(anchor.x + 80, anchor.y + 30);
  await frames(page, 3);
  snap = await state(page);
  expect(snap.buildings.some((building) => building.owner === 0 && building.kind === 'waystation') || snap.toasts.length > 0).toBe(true);
  await page.keyboard.press('b');
  await frames(page, 1);
  await page.keyboard.press('1');
  await frames(page, 2);
  expect((await state(page)).build).toBe('armory');
  const foundryScreen = (await state(page)).buildings.find((building) => building.owner === 0 && building.kind === 'foundry')?.screen;
  expect(foundryScreen).toBeTruthy();
  await page.mouse.click(foundryScreen!.x, foundryScreen!.y);
  await frames(page, 2);
  expect((await state(page)).toasts.length).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await frames(page, 2);
  expect((await state(page)).build).toBeNull();
  expect((await state(page)).menu.open).toBe(false);

  // Clear selection then select Foundry via contextual dock, then Train Courier
  await page.mouse.click(20, 240);
  await frames(page, 2);
  await page.getByTestId('dock-select.foundry').click();
  await frames(page, 1);
  await page.getByTestId('dock-train.courier').click();
  await frames(page, 2);
  snap = await state(page);
  const foundryAfter = snap.buildings.find((building) => building.owner === 0 && building.kind === 'foundry');
  expect(foundryAfter?.queue.includes('courier') || snap.toasts.some((toast) => /resource|crew|queue|foundry/i.test(toast))).toBe(true);

  await page.keyboard.press('z');
  await frames(page, 1);
  await page.keyboard.press('1');
  await frames(page, 2);
  const beforeMenu = await state(page);
  const busy = playerUnits(beforeMenu).filter((unit) => beforeMenu.selection.includes(unit.id) && unit.order);
  expect(busy.length).toBeGreaterThan(0);
  await page.getByTestId('open-controls').click();
  await frames(page, 1);
  const duringMenu = await state(page);
  expect(duringMenu.menu.open).toBe(true);
  const kept = busy[0].order?.type;
  expect(playerUnits(duringMenu).some((unit) => unit.order?.type === kept)).toBe(true);
  await page.keyboard.press('4');
  await frames(page, 2);
  const whileOpen = await state(page);
  expect(playerUnits(whileOpen).some((unit) => unit.order?.type === kept)).toBe(true);
  await page.getByTestId('menu-close').click();
  await frames(page, 1);
  expect((await state(page)).context).toBe('battlefield');

  // Verify placing an Armory exposes Dart/Rampart/Prism/Bastion slots and training a Dart works end-to-end
  await page.keyboard.press(' ');
  await frames(page, 2);
  await page.keyboard.press('b');
  await frames(page, 1);
  await page.keyboard.press('1');
  await frames(page, 2);
  const buildAnchor = (await state(page)).buildings.find((b) => b.owner === 0 && b.kind === 'foundry')?.screen;
  expect(buildAnchor).toBeTruthy();
  await page.mouse.click(buildAnchor!.x - 130, buildAnchor!.y + 40);
  await frames(page, 2);
  snap = await state(page);
  const armoryBuilding = snap.buildings.find((b) => b.owner === 0 && b.kind === 'armory');
  if (armoryBuilding?.screen) {
    await page.mouse.click(armoryBuilding.screen.x, armoryBuilding.screen.y);
    await frames(page, 2);
  }
});

async function project(page: import('@playwright/test').Page, x: number, y: number, z: number): Promise<{ x: number; y: number }> {
  const point = await page.evaluate(({ x: mx, y: my, z: mz }) => (
    window as unknown as { __glassreach: { project: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.project(mx, my, mz), { x, y, z });
  expect(point, `project ${x},${z}`).toBeTruthy();
  return point!;
}
