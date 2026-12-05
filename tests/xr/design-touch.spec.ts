import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { frames, openGame, playerUnits, state } from './support.ts';

/**
 * iPhone-profile proof for the design pass. navigator.xr is left installed here because the
 * harness page needs the emulator to boot; the gestures are still real touch events.
 */
const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
  video: { mode: 'on', size: { width: 844, height: 390 } },
});

test('touch: coach, lean, strike glance, vibration', async ({ page }) => {
  await page.addInitScript(() => {
    const calls: unknown[] = [];
    (window as unknown as { __vibes: unknown[] }).__vibes = calls;
    navigator.vibrate = ((pattern: VibratePattern) => {
      calls.push(pattern);
      return true;
    }) as typeof navigator.vibrate;
  });
  const cdp = await page.context().newCDPSession(page);
  const finger = new Finger(cdp);
  await openGame(page, true, 'match&coach=1');
  let snap = await state(page);
  expect(snap.coach?.step).toBe('select');
  const unit = playerUnits(snap)[0];
  expect(unit.screen).toBeTruthy();
  await finger.tap([unit.screen!.x, unit.screen!.y]);
  await frames(page, 3);
  snap = await state(page);
  expect(snap.coach?.step).toBe('command');

  const ground = await project(page, 11, 0.4, 16);
  await finger.down(ground);
  await pause(520);
  await finger.up();
  await frames(page, 4);
  snap = await state(page);
  expect(snap.coach?.active).toBe(false);
  const vibes = await page.evaluate(() => (window as unknown as { __vibes?: unknown[] }).__vibes?.length ?? 0);
  expect(vibes).toBeGreaterThan(0);

  const lean = await page.getByTestId('lean-step').boundingBox();
  expect(lean).toBeTruthy();
  await finger.tap([lean!.x + lean!.width / 2, lean!.y + lean!.height / 2]);
  await frames(page, 3);
  expect((await state(page)).table.lean ?? 0).toBeCloseTo(-0.34, 2);

  await page.evaluate(() => window.__glassreach?.exert?.());
  await frames(page, 3);
  snap = await state(page);
  expect(snap.beacon && snap.beacon.life > 0).toBe(true);
  const cam = snap.camera.target.slice();
  const chip = await page.getByTestId('strike-alert').boundingBox();
  expect(chip).toBeTruthy();
  await finger.tap([chip!.x + chip!.width / 2, chip!.y + chip!.height / 2]);
  await frames(page, 3);
  snap = await state(page);
  expect(Math.hypot(snap.camera.target[0] - cam[0], snap.camera.target[2] - cam[2])).toBeGreaterThan(0.05);
});

async function project(page: Page, x: number, y: number, z: number): Promise<[number, number]> {
  const point = await page.evaluate(({ x: mx, y: my, z: mz }) => (
    window as unknown as { __glassreach: { project: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.project(mx, my, mz), { x, y, z });
  expect(point, `project ${x},${z}`).toBeTruthy();
  return [point!.x, point!.y];
}

class Finger {
  constructor(private readonly cdp: CDPSession) {}
  private send(type: string, points: [number, number][]) {
    return this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  }
  async down(...points: [number, number][]) { await this.send('touchStart', points); }
  async up() { await this.send('touchEnd', []); }
  async tap(p: [number, number]) {
    await this.down(p);
    await pause(50);
    await this.up();
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
