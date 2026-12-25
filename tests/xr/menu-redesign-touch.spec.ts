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

test('iPhone touch command-slate menu: zero scroll across landscape and portrait', async ({ page }) => {
  await page.goto('/vr-rts/', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');

  // Landscape 844x390: Title Deck -> Campaign -> Skirmish -> Match -> Pause -> Remap
  await assertNoScroll(page, 'Landscape Title Deck');
  await frames(page, 4);

  await page.getByTestId('menu-campaign').tap();
  await assertNoScroll(page, 'Landscape Campaign');
  await frames(page, 4);
  await page.getByTestId('menu-back').tap();

  await page.getByTestId('menu-maps').tap();
  await assertNoScroll(page, 'Landscape Skirmish');
  await page.getByTestId('skirmish-shard-next').tap();
  await frames(page, 4);
  await page.getByTestId('skirmish-launch').tap();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'match');
  await frames(page, 4);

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

  // Portrait 390x844 check
  await page.setViewportSize({ width: 390, height: 844 });
  await frames(page, 3);
  await assertNoScroll(page, 'Portrait Remap Keys');
  await page.getByTestId('remap-back').tap();
  await page.getByTestId('controls-back').tap();
  await page.getByTestId('settings-back').tap();
  await assertNoScroll(page, 'Portrait Pause Deck');
  await frames(page, 3);
  await page.getByTestId('menu-main').tap();
  await page.waitForFunction(() => window.__glassreach?.getState?.().mode === 'menu');
  await assertNoScroll(page, 'Portrait Title Deck');
  await frames(page, 4);
});
