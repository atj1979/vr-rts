import { expect, test, type Page } from '@playwright/test';
import { aim, enterVr, frames, holdButton, openGame, state, tap } from './support.ts';

/**
 * Proof for one training drill per hall. IWER emulates a Meta Quest 3.
 * The drill clock is shortened with ?harness=1&trainingSeconds=5 so the proof finishes quickly,
 * while scoring and boost application use the full production rules.
 */

const QUERY = 'match&harness=1&trainingSeconds=12&clockOnVr=1&instantBuild=1';

test('foundry shape cylinders', async ({ page }) => {
  await runScene(page, { kind: 'foundry', sceneId: 'foundry-cylinder', persist: true, holdFrames: 18 });
});

test('armory assemble lance', async ({ page }) => {
  await runScene(page, { kind: 'armory', sceneId: 'armory-assemble', place: true });
});

test('waystation sort cargo', async ({ page }) => {
  await runScene(page, { kind: 'waystation', sceneId: 'waystation-sort', place: true });
});

test('spire focus lenses (vr sandbox)', async ({ page }) => {
  await page.goto('/vr-rts/?train=spire-align&harness=1&trainingSeconds=12&clockOnVr=1&iwer=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 4);
  await enterVr(page);
  await expect.poll(async () => (await state(page)).training?.anchor, { timeout: 15_000 }).toBe('vr');
  await frames(page, 10);
  await assertIntroFrozen(page, true);
  await pokeControl(page, 'start');
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 5_000 }).toBe('training');
  const marker = [0.22, 1.4, -0.1];
  await page.evaluate((pos) => {
    const ctrl = window.__iwer?.controllers.right;
    if (!ctrl) throw new Error('missing right iwer controller');
    ctrl.quaternion.set(0, 0, 0, 1);
    ctrl.position.set(pos[0], pos[1], pos[2]);
  }, marker);
  await frames(page, 3);
  const hands = (await state(page)).hands ?? [];
  const right = hands.find((hand) => hand.hand === 'right') ?? hands[hands.length - 1];
  const delta = [right.x - marker[0], right.y - marker[1], right.z - marker[2]];
  const toTracking = (world: number[]) => [world[0] - delta[0], world[1] - delta[1], world[2] - delta[2]];
  for (let i = 0; i < 4; i++) {
    const snap = await state(page);
    if ((snap.training?.score ?? 0) >= 30) break;
    const props = snap.training?.props ?? [];
    const piece = props.find((prop) => prop.role === 'grabbable' && prop.primary && !prop.held);
    const socket = props.find((prop) => prop.role === 'socket' && prop.primary);
    if (!piece || !socket) break;
    await dragGrip(page, toTracking([piece.x, piece.y, piece.z]), toTracking([socket.x, socket.y, socket.z]));
    await frames(page, 2);
  }
  await expect.poll(async () => (await state(page)).training?.score ?? 0, { timeout: 10_000 }).toBeGreaterThanOrEqual(30);
});

async function runScene(
  page: Page,
  job: { kind: 'foundry' | 'armory' | 'waystation'; sceneId: string; place?: boolean; persist?: boolean; holdFrames?: number },
): Promise<void> {
  await openGame(page, true, QUERY);
  await page.evaluate(() => localStorage.removeItem('glassreach.showExample'));
  await frames(page, 4);
  if (job.place) await placeHall(page, job.kind);
  await openScene(page, job.kind, job.sceneId);
  await frames(page, 4);
  await assertIntroFrozen(page, true, false);
  if (job.persist) {
    await page.locator('#example-toggle').click();
    await assertIntroFrozen(page, false, false);
    const stored = await page.evaluate(() => localStorage.getItem('glassreach.showExample'));
    expect(stored).toBe('0');
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await state(page)).trainingPhase).toBe('table');
    expect((await state(page)).context).toBe('battlefield');
    await openScene(page, job.kind, job.sceneId);
    await assertIntroFrozen(page, false, false);
    await page.locator('#example-toggle').click();
    await assertIntroFrozen(page, true, false);
  }
  await enterVr(page);
  await expect.poll(async () => (await state(page)).training?.anchor, { timeout: 15_000 }).toBe('vr');
  await frames(page, 10);
  await assertIntroFrozen(page, true, true);
  await pokeControl(page, 'toggle');
  await assertIntroFrozen(page, false);
  await pokeControl(page, 'start');
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 5_000 }).toBe('training');
  const clock = (await state(page)).training?.duration ?? 12;
  await expect
    .poll(async () => (await state(page)).training?.remaining ?? clock, { timeout: 5_000 })
    .toBeLessThan(clock);

  const marker = [0.22, 1.4, -0.1];
  await page.evaluate((pos) => {
    const ctrl = window.__iwer?.controllers.right;
    if (!ctrl) throw new Error('missing right iwer controller');
    ctrl.quaternion.set(0, 0, 0, 1);
    ctrl.position.set(pos[0], pos[1], pos[2]);
  }, marker);
  await frames(page, 3);
  const hands = (await state(page)).hands ?? [];
  const right = hands.find((hand) => hand.hand === 'right') ?? hands[hands.length - 1];
  expect(right, `grip was not sampled: ${JSON.stringify(hands)}`).toBeTruthy();
  const delta = [right.x - marker[0], right.y - marker[1], right.z - marker[2]];
  const toTracking = (world: number[]) => [world[0] - delta[0], world[1] - delta[1], world[2] - delta[2]];

  for (let i = 0; i < 6; i++) {
    const snap = await state(page);
    if ((snap.training?.score ?? 0) >= 30) break;
    if ((snap.training?.remaining ?? 0) < 0.6) break;
    const props = snap.training?.props ?? [];
    const piece = props.find((prop) => prop.role === 'grabbable' && prop.primary);
    const socket = props.find((prop) => prop.role === 'socket' && prop.primary);
    expect(piece && socket, `props missing on pass ${i}: ${JSON.stringify(props)}`).toBeTruthy();
    if (!piece || !socket) return;
    if (job.holdFrames) {
      // Multi-stage kiln drill: grab -> hold in mold until primary socket flips to anneal-rack -> drag to rack
      await dragGrip(page, toTracking([piece.x, piece.y, piece.z]), toTracking([socket.x, socket.y, socket.z]), job.holdFrames, true);
      const midSnap = await state(page);
      const rack = (midSnap.training?.props ?? []).find((prop) => prop.role === 'socket' && prop.primary);
      if (rack) {
        await dragGrip(page, toTracking([socket.x, socket.y, socket.z]), toTracking([rack.x, rack.y, rack.z]), 0, false);
      }
    } else {
      await dragGrip(page, toTracking([piece.x, piece.y, piece.z]), toTracking([socket.x, socket.y, socket.z]));
    }
    await frames(page, 2);
  }

  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 20_000 }).toBe('results');
  const snap = await state(page);
  expect(snap.training?.sceneId).toBe(job.sceneId);
  expect(snap.training?.score).toBeGreaterThanOrEqual(30);
  const boost = snap.boosts?.find((item) => item.buildingId === snap.training?.buildingId);
  expect(boost?.magnitude).toBeGreaterThanOrEqual(0.08);
  expect(boost?.remaining).toBeGreaterThan(80);
  expect(snap.pauseMatch).toBe(true);
}

async function openScene(page: Page, kind: string, sceneId: string): Promise<void> {
  await selectHall(page, kind);
  await page.locator(`[data-scene="${sceneId}"]`).click();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('intro');
  expect((await state(page)).context).toBe('scene');
}

async function assertIntroFrozen(page: Page, example: boolean, expectVrButtons = true): Promise<void> {
  const snap = await state(page);
  expect(snap.trainingPhase).toBe('intro');
  expect(snap.context).toBe('scene');
  expect(snap.training?.started).toBe(false);
  expect(snap.training?.exampleVisible).toBe(example);
  expect(snap.training?.showExample).toBe(example);
  expect(snap.training?.remaining).toBe(snap.training?.duration);
  if (expectVrButtons) {
    expect(snap.training?.buttons.some((button) => button.id === 'start')).toBe(true);
    expect(snap.training?.buttons.some((button) => button.id === 'toggle')).toBe(true);
  }
}

async function pokeControl(page: Page, id: 'start' | 'toggle'): Promise<void> {
  const button = (await state(page)).training?.buttons.find((item) => item.id === id) ?? null;
  expect(button, `missing ${id} button`).toBeTruthy();
  if (!button) return;
  await aim(page, 'right', button, { x: button.x, y: button.y, z: button.z + 0.25 });
  await tap(page, 'right', 'trigger');
}

async function dragGrip(
  page: Page,
  from: number[],
  to: number[],
  holdAtEndFrames = 0,
  keepHeld = false,
): Promise<void> {
  await page.evaluate((pos) => {
    const ctrl = window.__iwer?.controllers.right;
    if (!ctrl) throw new Error('missing right iwer controller');
    ctrl.position.set(pos[0], pos[1], pos[2]);
  }, from);
  await frames(page, 2);
  await holdButton(page, 'right', 'squeeze', 1);
  await frames(page, 2);
  const steps = 4;
  for (let s = 1; s <= steps; s++) {
    const t = s / steps;
    await page.evaluate(
      (pos) => window.__iwer?.controllers.right?.position.set(pos[0], pos[1], pos[2]),
      [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t],
    );
    await frames(page, 1);
  }
  if (holdAtEndFrames > 0) await frames(page, holdAtEndFrames);
  if (!keepHeld) {
    await holdButton(page, 'right', 'squeeze', 0);
    await frames(page, 2);
  }
}

async function placeHall(page: Page, kind: 'armory' | 'waystation'): Promise<void> {
  await page.locator('[data-action="build.menu"]').click();
  await page.locator(`[data-action="build.${kind}"]`).click();
  for (let attempt = 0; attempt < 8; attempt++) {
    const snap = await state(page);
    if (snap.buildings.some((building) => building.kind === kind && building.owner === 0 && building.finished)) return;
    const pad = snap.pads?.find((item) => item.kind === kind) ?? null;
    expect(pad?.screen, `no pad for ${kind}`).toBeTruthy();
    if (!pad?.screen) return;
    await page.mouse.click(pad.screen.x + (attempt % 3) * 12, pad.screen.y + Math.floor(attempt / 3) * 10);
    await frames(page, 4);
  }
  throw new Error(`could not place ${kind}`);
}

async function selectHall(page: Page, kind: string): Promise<void> {
  for (let attempt = 0; attempt < 6; attempt++) {
    const snap = await state(page);
    const building = snap.buildings.find((item) => item.kind === kind && item.owner === 0 && item.finished) ?? null;
    expect(building?.screen, `no screen point for ${kind}`).toBeTruthy();
    if (!building?.screen) return;
    await page.mouse.click(building.screen.x + (attempt - 2) * 8, building.screen.y + (attempt % 2) * 6);
    await frames(page, 3);
    if ((await state(page)).selection.includes(building.id)) return;
  }
  throw new Error(`could not select ${kind}`);
}
