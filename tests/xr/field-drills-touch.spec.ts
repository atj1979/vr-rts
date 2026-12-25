import { expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone touch field drills: splice warden & cut overgrowth open-air arenas', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await openGame(page, true, 'match&harness=1&pauseAi=1&reveal=1&map=frost-rift');
  await frames(page, 4);

  const snap = await state(page);
  const bloom = snap.features?.find((f) => f.kind === 'bloom' && f.active) as { screen?: { x: number; y: number } } | undefined;
  expect(bloom?.screen).toBeTruthy();

  await page.touchscreen.tap(bloom!.screen!.x, bloom!.screen!.y);
  await frames(page, 4);
  await expect(page.getByTestId('field-drill-btn')).toBeVisible();
  await page.getByTestId('field-drill-btn').tap();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('intro');
  await frames(page, 8);
  await page.locator('#scene-start').tap();
  await expect.poll(async () => (await state(page)).trainingPhase).toBe('training');
  await frames(page, 10);

  await page.goto('/vr-rts/?train=field-splice-warden&freeplay=1&skipIntro=1', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'sandbox');
  await frames(page, 8);
  expect(errors).toEqual([]);
});
