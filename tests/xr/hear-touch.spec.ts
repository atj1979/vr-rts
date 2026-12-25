import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { frames, openGame, state } from './support.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure', size: { width: 844, height: 390 } },
});

type Pt = [number, number];

class Finger {
  constructor(private readonly cdp: CDPSession) {}
  private send(type: string, points: Pt[]) {
    return this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  }
  async down(...points: Pt[]) { await this.send('touchStart', points); }
  async move(...points: Pt[]) { await this.send('touchMove', points); }
  async up() { await this.send('touchEnd', []); }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test('iPhone twist moves the alarm between the ears', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const finger = new Finger(await page.context().newCDPSession(page));
  await openGame(page, false, 'match&pauseAi=1&strike=1');
  await expect.poll(async () => (await state(page)).hear?.kind).toBe('alarm');
  let snap = await state(page);
  const flare = snap.alerts?.[0];
  expect(flare, 'contact cell').toBeTruthy();
  expect(snap.hear?.x).toBeCloseTo(flare!.x, 1);
  expect(snap.hear?.z).toBeCloseTo(flare!.z, 1);
  const before = snap.hear!.side;
  const yaw0 = snap.camera.yaw;
  await page.waitForTimeout(1200);
  const cx = 422;
  const cy = 200;
  const r = 90;
  await finger.down([cx - r, cy], [cx + r, cy]);
  for (let i = 1; i <= 10; i++) {
    const a = i * 0.07;
    await finger.move([cx - r * Math.cos(a), cy - r * Math.sin(a)], [cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    await pause(25);
  }
  await finger.up();
  await frames(page, 4);
  snap = await state(page);
  expect(snap.hear?.kind).toBe('alarm');
  expect(Math.abs(snap.camera.yaw - yaw0)).toBeGreaterThan(0.15);
  expect(Math.abs(snap.hear!.side - before)).toBeGreaterThan(0.04);
  await page.waitForTimeout(1800);
});
