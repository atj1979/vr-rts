import { expect, test } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

test('iPhone touch environment: Caldera magma & Rime ice with human-scale Trench Zoom', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  for (const [id, floor] of [['sun-basin', 'magma'], ['frost-rift', 'ice']] as const) {
    await openGame(page, true, `match&harness=1&pauseAi=1&reveal=1&map=${id}`);
    await frames(page, 6);
    expect((await state(page)).env?.hasSkyDome).toBe(true);
    expect((await state(page)).env?.surfaceFloorKind).toBe(floor);

    await page.getByTestId('trench-toggle').tap();
    await frames(page, 26);
    const trench = await state(page);
    expect(trench.env?.microScatterCount ?? 0).toBeGreaterThan(0);
    expect(trench.perf?.calls ?? 999).toBeLessThan(340);
  }
  expect(errors).toEqual([]);
});
