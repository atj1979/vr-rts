import { expect, test } from '@playwright/test';
import { aim, enterVr, frames, openGame, state, tap } from './support.ts';

test.use({ video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } } });

test('vr field drills: point at bloom shows wrist button, poke enters open-air field drill', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await openGame(page, true, 'match&harness=1&pauseAi=1&reveal=1&map=shattered-mesa');
  await enterVr(page);
  await frames(page, 8);

  const snap = await state(page);
  const foundry = snap.buildings.find((b) => b.owner === 0 && b.kind === 'foundry' && b.buildLeft <= 0) as { world?: { x: number; y: number; z: number } } | undefined;
  expect(foundry?.world).toBeTruthy();

  // Point VR controller ray at a finished Foundry WITHOUT selecting it -> wrist exposes building drills
  const fw = foundry!.world!;
  await aim(page, 'right', { x: fw.x, y: fw.y, z: fw.z }, { x: fw.x, y: fw.y + 0.35, z: fw.z + 0.12 });
  await frames(page, 6);
  const hoveredHall = await state(page);
  expect(hoveredHall.wristButtons.some((b) => b.id === 'any' || b.id.startsWith('foundry-')), 'VR wrist should expose building drill button while pointing at finished Foundry').toBe(true);

  const bloom = snap.features?.find((f) => f.kind === 'bloom' && f.active) as { world?: { x: number; y: number; z: number } } | undefined;
  expect(bloom?.world).toBeTruthy();

  // Point VR controller ray directly at the bloom WITHOUT clicking
  const w = bloom!.world!;
  await aim(page, 'right', { x: w.x, y: w.y, z: w.z }, { x: w.x, y: w.y + 0.35, z: w.z + 0.12 });
  await frames(page, 6);

  const hovered = await state(page);
  expect(hovered.fieldTarget?.drillId).toBe('field-cut-bloom');
  const wristBtn = hovered.wristButtons.find((b) => b.id === 'field:field-cut-bloom');
  expect(wristBtn, 'VR wrist should expose Cut Overgrowth button while pointing at bloom').toBeTruthy();

  // Poke the contextual VR wrist drill button!
  const eye = {
    x: wristBtn!.position[0] + wristBtn!.normal[0] * 0.16,
    y: wristBtn!.position[1] + wristBtn!.normal[1] * 0.16,
    z: wristBtn!.position[2] + wristBtn!.normal[2] * 0.16,
  };
  await aim(page, 'right', { x: wristBtn!.position[0], y: wristBtn!.position[1], z: wristBtn!.position[2] }, eye);
  await tap(page, 'right', 'trigger');
  await expect.poll(async () => (await state(page)).trainingPhase, { timeout: 15_000 }).toBe('intro');
  await frames(page, 10);
  expect((await state(page)).training?.sceneId).toBe('field-cut-bloom');
  expect(errors).toEqual([]);
});
