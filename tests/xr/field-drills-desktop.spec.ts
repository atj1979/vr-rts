import { expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

test.use({
  viewport: { width: 1280, height: 720 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 1280, height: 720 } },
});

test('desktop field drills: point at bloom, slice overgrowth, and deep-link biome arenas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await openGame(page, true, 'match&harness=1&pauseAi=1&reveal=1&map=shattered-mesa');
  await frames(page, 4);

  const snap = await state(page);
  const bloom = snap.features?.find((f) => f.kind === 'bloom' && f.active) as { screen?: { x: number; y: number } } | undefined;
  expect(bloom?.screen).toBeTruthy();

  // Hovering over bloom lights up the contextual Field Op button
  await page.mouse.move(bloom!.screen!.x, bloom!.screen!.y);
  await frames(page, 4);
  await expect(page.getByTestId('field-drill-btn')).toBeVisible();
  await expect(page.getByTestId('field-drill-btn')).toContainText(/Cut Overgrowth/i);

  // Launch the open-air field drill
  await page.getByTestId('field-drill-btn').click();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('intro');
  await frames(page, 8);
  await page.locator('#scene-start').click();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('training');
  await frames(page, 8);

  // Also preview 2 more distinct field mechanics in sandbox
  for (const id of ['field-cipher-relic', 'field-plant-charges', 'field-tap-vent']) {
    await page.goto(`/vr-rts/?train=${id}&freeplay=1&skipIntro=1`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
    await frames(page, 8);
    expect((await state(page)).training?.sceneId).toBe(id);
  }
  expect(errors).toEqual([]);
});
