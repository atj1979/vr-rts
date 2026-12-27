import { expect, test } from '@playwright/test';
import { frames } from './support.ts';

test.use({
  viewport: { width: 844, height: 390 },
  hasTouch: true,
  isMobile: true,
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

const ACTIVE_CARD = '.menu:not(.hidden) .slate-card, .controls-menu:not(.hidden) .slate-card';

async function assertNoScroll(page: import('@playwright/test').Page, label: string): Promise<void> {
  const card = page.locator(ACTIVE_CARD).first();
  await expect(card, label).toBeVisible();
  const metrics = await card.evaluate((el) => ({
    sh: el.scrollHeight,
    ch: el.clientHeight,
    sw: el.scrollWidth,
    cw: el.clientWidth,
  }));
  expect(metrics.sh, `${label} vertical scroll`).toBeLessThanOrEqual(metrics.ch + 2);
  expect(metrics.sw, `${label} horizontal scroll`).toBeLessThanOrEqual(metrics.cw + 2);
}

test('iPhone touch command-slate menu: zero scroll in landscape, rotate gate in portrait', async ({ page }) => {
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');

  const rotateGate = page.getByTestId('rotate-gate');
  await expect(rotateGate).toBeHidden();

  // Landscape 844x390: Title Deck -> Campaign -> Skirmish -> Match -> Pause -> Remap
  await assertNoScroll(page, 'Landscape Title Deck');
  await frames(page, 4);

  await page.getByTestId('menu-campaign').tap();
  await assertNoScroll(page, 'Landscape Campaign');
  await frames(page, 4);

  // First touch gesture auto-enters fullscreen with a persistent top-left Exit Fullscreen button
  const fsBtn = page.getByTestId('mobile-fullscreen-btn');
  await expect(fsBtn).toBeVisible();
  await expect(fsBtn).toContainText('Exit Fullscreen');
  const fsState = await page.evaluate(() => (window.__glassreach?.getState?.() as { fullscreen?: { active: boolean } })?.fullscreen);
  expect(fsState?.active).toBe(true);
  const fsBox = await fsBtn.boundingBox();
  expect(fsBox).toBeTruthy();
  expect(fsBox!.x).toBeLessThanOrEqual(24);
  expect(fsBox!.y).toBeLessThanOrEqual(24);

  await page.getByTestId('menu-back').tap();

  await page.getByTestId('menu-maps').tap();
  await assertNoScroll(page, 'Landscape Skirmish');
  await page.getByTestId('skirmish-shard-next').tap();
  await frames(page, 4);
  await page.getByTestId('skirmish-launch').tap();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  await frames(page, 4);

  // Ensure top-left Exit Fullscreen button does NOT overlap the match topbar
  const matchFsBox = await fsBtn.boundingBox();
  const topbarBox = await page.locator('.topbar').boundingBox();
  expect(matchFsBox).toBeTruthy();
  expect(topbarBox).toBeTruthy();
  const overlapsTopbar =
    matchFsBox!.x < topbarBox!.x + topbarBox!.width &&
    matchFsBox!.x + matchFsBox!.width > topbarBox!.x &&
    matchFsBox!.y < topbarBox!.y + topbarBox!.height &&
    matchFsBox!.y + matchFsBox!.height > topbarBox!.y;
  expect(overlapsTopbar, `Exit Fullscreen button ${JSON.stringify(matchFsBox)} must not overlap .topbar ${JSON.stringify(topbarBox)}`).toBe(false);

  // Explicit exit switches to Fullscreen and stays exited after another tap; tapping button re-enters
  await fsBtn.tap();
  await frames(page, 2);
  await expect(fsBtn).toContainText('Fullscreen');
  expect(await page.evaluate(() => (window.__glassreach?.getState?.() as { fullscreen?: { active: boolean; userExited: boolean } })?.fullscreen)).toMatchObject({
    active: false,
    userExited: true,
  });
  await page.getByTestId('open-controls').tap();
  await assertNoScroll(page, 'Landscape Pause Deck');
  expect(await page.evaluate(() => (window.__glassreach?.getState?.() as { fullscreen?: { active: boolean } })?.fullscreen?.active)).toBe(false);
  await fsBtn.tap();
  await frames(page, 2);
  await expect(fsBtn).toContainText('Exit Fullscreen');
  expect(await page.evaluate(() => (window.__glassreach?.getState?.() as { fullscreen?: { active: boolean } })?.fullscreen?.active)).toBe(true);
  await page.getByTestId('menu-close').tap();
  await frames(page, 2);

  // Portrait check: exit fullscreen first (Chromium blocks resizing a fullscreen window),
  // then verify Rotate to Landscape gate blocks portrait play; rotating back dismisses it
  await fsBtn.tap();
  await frames(page, 2);
  await page.setViewportSize({ width: 390, height: 844 });
  await frames(page, 3);
  await expect(rotateGate).toBeVisible();
  await expect(rotateGate).toContainText('Rotate to Landscape');
  await page.setViewportSize({ width: 844, height: 390 });
  await frames(page, 3);
  await expect(rotateGate).toBeHidden();

  await page.getByTestId('open-controls').tap();
  await assertNoScroll(page, 'Landscape Pause Deck');
  await frames(page, 3);
  await page.getByTestId('pause-settings').tap();
  await assertNoScroll(page, 'Landscape Settings Hub');
  await frames(page, 3);
  await page.getByTestId('settings-controls').tap();
  await assertNoScroll(page, 'Landscape Controls');
  await frames(page, 3);
  await page.getByTestId('controls-remap').tap();
  await assertNoScroll(page, 'Landscape Remap Keys');
  await expect(page.locator('[data-testid="action-list"] > button')).toHaveCount(4);
  await frames(page, 4);
  await page.getByTestId('remap-next').tap();
  await assertNoScroll(page, 'Landscape Remap Keys Page 2');
  await frames(page, 3);
  await page.getByTestId('remap-back').tap();
  await page.getByTestId('controls-back').tap();
  await page.getByTestId('settings-back').tap();
  await page.getByTestId('menu-main').tap();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await assertNoScroll(page, 'Landscape Title Deck Return');
  await frames(page, 4);
});
