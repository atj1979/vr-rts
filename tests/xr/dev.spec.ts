import { expect, test } from '@playwright/test';
import { enterVr, frames, state } from './support.ts';

test('developer tools hub launches direct training drills, gallery, and debug match', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');

  // Front menu opens Developer Tools
  await page.getByTestId('menu-dev').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');
  await expect(page.getByTestId('dev-menu')).toBeVisible();

  // Hop directly into Armory Temper Blades drill without building placement
  await page.getByTestId('dev-train-armory-temper').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  let snap = await state(page);
  expect(snap.trainingPhase).toBe('intro');
  expect(snap.training?.sceneId).toBe('armory-temper');
  await expect(page.locator('#stocks')).toBeHidden();
  await expect(page.locator('#scene-start')).toBeVisible();

  // Start the drill, then return straight back to Dev Tools
  await page.locator('#scene-start').click();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('training');
  await page.getByTestId('sandbox-dev').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');

  // Gallery reachable from Dev Tools and returns to Dev Tools cleanly
  await page.getByTestId('dev-gallery').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'gallery');
  await page.getByTestId('gallery-dev').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'dev');

  // Debug skirmish launch applies custom seed & starts match
  await page.getByTestId('dev-seed').fill('2026');
  await page.getByTestId('dev-launch-match').click();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  snap = await state(page);
  expect(snap.buildings.length).toBeGreaterThanOrEqual(2);

  // URL deep-link straight into freeplay + skipIntro training sandbox
  await page.goto('/vr-rts/?train=foundry-pour&freeplay=1&skipIntro=1&iwer=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  snap = await state(page);
  expect(snap.training?.sceneId).toBe('foundry-pour');
  expect(snap.trainingPhase).toBe('training');
  await enterVr(page);
  await expect.poll(async () => (await state(page)).training?.anchor, { timeout: 15_000 }).toBe('vr');
  await frames(page, 4);
  expect(errors).toEqual([]);
});
