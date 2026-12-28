import { devices, expect, test, type CDPSession, type Page } from '@playwright/test';
import { frames, openGame, playerUnits, state } from './support.ts';

/**
 * iPhone Safari has no immersive WebXR and no mouse. This runs the flat-screen game with a phone
 * viewport, real touch input (CDP touch events, which become touch pointer events), and
 * navigator.xr removed the way iOS leaves it. The recorded WebM is the proof video.
 */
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
  async cancel() { await this.send('touchCancel', []); }
  async tap(p: Pt) { const p1 = this.down(p); await pause(40); const p2 = this.up(); await Promise.all([p1, p2]); }
  async drag(from: Pt, to: Pt, steps = 8) {
    await this.down(from);
    for (let i = 1; i <= steps; i++) {
      await this.move([from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps]);
      await pause(25);
    }
    await this.up();
  }
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function project(page: Page, x: number, y: number, z: number): Promise<Pt> {
  const point = await page.evaluate(({ x: mx, y: my, z: mz }) => (
    window as unknown as { __glassreach: { project: (px: number, py: number, pz: number) => { x: number; y: number } | null } }
  ).__glassreach.project(mx, my, mz), { x, y, z });
  expect(point, `project ${x},${z}`).toBeTruthy();
  return [point!.x, point!.y];
}

/** The point must land on the game canvas, not on a HUD panel. */
async function expectOnCanvas(page: Page, [x, y]: Pt): Promise<void> {
  const tag = await page.evaluate(([px, py]) => document.elementFromPoint(px, py)?.tagName ?? 'none', [x, y]);
  expect(tag, `element at ${Math.round(x)},${Math.round(y)}`).toBe('CANVAS');
}

test('iPhone: no WebXR, touch select, command, pan, pinch, twist, box select', async ({ page }) => {
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const cdp = await page.context().newCDPSession(page);
  const finger = new Finger(cdp);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await openGame(page);
  expect(await page.evaluate(() => 'xr' in navigator)).toBe(false);
  // No dead "WEBXR NOT AVAILABLE" badge sitting on the dock.
  await expect(page.getByText(/webxr not available/i)).toHaveCount(0);
  await expect(page.locator('#help')).toContainText('Pinch');

  // Tap a courier: select. Re-read the screen point immediately before the tap.
  // On a slow runner a gathering courier walks off a stale projection and the tap hits ground.
  let snap = await state(page);
  const units = playerUnits(snap);
  expect(units.length).toBeGreaterThan(1);
  let picked: number | undefined;
  for (const unit of units) {
    const live = playerUnits(await state(page)).find((item) => item.id === unit.id);
    if (!live?.screen) continue;
    const point: Pt = [live.screen.x, live.screen.y];
    const tag = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? 'none', point);
    if (tag !== 'CANVAS') continue;
    await finger.tap(point);
    await frames(page, 3);
    snap = await state(page);
    if (snap.selection.length === 1 && units.some((item) => item.id === snap.selection[0])) {
      picked = snap.selection[0];
      break;
    }
  }
  expect(picked, 'a tap on a courier selects one of your units').toBeTruthy();

  // Hold on open ground and release: command (right click). The ring shows while held.
  const ground = await project(page, 10, 0.35, 15);
  await expectOnCanvas(page, ground);
  await finger.down(ground);
  await expect(page.locator('.touch-ring.on')).toHaveCount(1);
  await pause(120);
  await finger.up();
  await frames(page, 3);
  snap = await state(page);
  const holdOrder = playerUnits(snap).find((u) => u.id === picked)?.order;
  expect(holdOrder?.type).toBe('move');
  await expect(page.locator('.touch-ring.on')).toHaveCount(0);

  // Two-finger tap with the lift jitter that used to be read as a pinch: the fingers
  // spread a little, the midpoint drifts, and the lift is not instant. The order changes
  // and the camera stays put. A real pinch, later in this test, still zooms.
  const ground2 = await project(page, 18, 0.35, 12);
  await expectOnCanvas(page, ground2);
  const camTap = (await state(page)).camera;
  const left: Pt = [ground2[0] - 16, ground2[1]];
  const right: Pt = [ground2[0] + 16, ground2[1]];
  const pDown = finger.down(left, right);
  const pMove = finger.move([left[0] - 12, left[1] + 14], [right[0] + 12, right[1] + 14]);
  await pause(80);
  const pUp = finger.up();
  await Promise.all([pDown, pMove, pUp]);
  await expect.poll(async () => {
    const next = playerUnits(await state(page)).find((u) => u.id === picked)?.order ?? null;
    return next ? JSON.stringify(next) : JSON.stringify(holdOrder);
  }, { timeout: 8_000 }).not.toBe(JSON.stringify(holdOrder));
  snap = await state(page);
  const order = playerUnits(snap).find((u) => u.id === picked)?.order ?? null;
  expect(['move', 'gather', 'harvestFeature', 'attackFeature']).toContain(order?.type);
  expect(Math.abs(snap.camera.dist - camTap.dist)).toBeLessThan(0.02);
  expect(Math.abs(snap.camera.yaw - camTap.yaw)).toBeLessThan(0.02);
  expect(Math.hypot(snap.camera.target[0] - camTap.target[0], snap.camera.target[2] - camTap.target[2])).toBeLessThan(0.05);

  // One-finger drag pans the camera and leaves the selection alone.
  const camBefore = (await state(page)).camera;
  await finger.drag([560, 260], [360, 200]);
  await frames(page, 4);
  snap = await state(page);
  const moved = Math.hypot(snap.camera.target[0] - camBefore.target[0], snap.camera.target[2] - camBefore.target[2]);
  expect(moved).toBeGreaterThan(0.15);
  expect(snap.camera.dist).toBeCloseTo(camBefore.dist, 3);
  expect(snap.selection).toEqual([picked]);

  // Pinch out zooms in; pinch in zooms out.
  const d0 = snap.camera.dist;
  await finger.down([330, 200], [510, 200]);
  for (let i = 1; i <= 8; i++) { await finger.move([330 - i * 12, 200], [510 + i * 12, 200]); await pause(25); }
  await finger.up();
  await frames(page, 3);
  const d1 = (await state(page)).camera.dist;
  expect(d1).toBeLessThan(d0 * 0.75);
  await finger.down([240, 200], [600, 200]);
  for (let i = 1; i <= 8; i++) { await finger.move([240 + i * 14, 200], [600 - i * 14, 200]); await pause(25); }
  await finger.up();
  await frames(page, 3);
  expect((await state(page)).camera.dist).toBeGreaterThan(d1 * 1.4);

  // Twist orbits.
  const yaw0 = (await state(page)).camera.yaw;
  const cx = 422, cy = 200, r = 90;
  await finger.down([cx - r, cy], [cx + r, cy]);
  for (let i = 1; i <= 10; i++) {
    const a = (i * 0.07);
    await finger.move([cx - r * Math.cos(a), cy - r * Math.sin(a)], [cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    await pause(25);
  }
  await finger.up();
  await frames(page, 3);
  expect(Math.abs((await state(page)).camera.yaw - yaw0)).toBeGreaterThan(0.2);

  // Reset the view, then hold-and-drag to box select every player unit and building.
  await page.keyboard.press('v');
  await frames(page, 4);
  await finger.tap([700, 360]); // clear selection on empty ground
  await frames(page, 3);
  snap = await state(page);
  expect(snap.selection).toEqual([]);
  const points = [
    ...playerUnits(snap).map((u) => u.screen),
    ...snap.buildings.filter((b) => b.owner === 0).map((b) => b.screen),
  ].filter((p): p is { x: number; y: number } => !!p);
  const minX = Math.min(...points.map((p) => p.x)) - 24;
  const minY = Math.min(...points.map((p) => p.y)) - 24;
  const maxX = Math.max(...points.map((p) => p.x)) + 24;
  const maxY = Math.max(...points.map((p) => p.y)) + 24;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  // The padded corner can sit under the top bar. Walk it toward the units until it is on the mesa.
  let originX = minX;
  let originY = minY;
  for (let step = 0; step < 8; step++) {
    const tag = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? 'none', [originX, originY]);
    if (tag === 'CANVAS') break;
    originX += (midX - originX) * 0.35;
    originY += (midY - originY) * 0.35;
  }
  await expectOnCanvas(page, [originX, originY]);
  // Hold first (wait both wall time and >= 4 frames so armLong fires on slow CI runners), then move.
  await finger.down([originX, originY]);
  await pause(600);
  await frames(page, 4);
  await pause(120);
  for (let i = 1; i <= 8; i++) { await finger.move([originX + ((maxX - originX) * i) / 8, originY + ((maxY - originY) * i) / 8]); await pause(30); }
  await frames(page, 2);
  await expect(page.locator('#marquee')).toBeVisible();
  await finger.up();
  await frames(page, 3);
  snap = await state(page);
  expect(snap.selection.length).toBeGreaterThanOrEqual(units.length);
  expect(snap.buildings.some((b) => b.owner === 0 && snap.selection.includes(b.id))).toBe(true);

  // The HUD dock answers a finger too.
  await finger.tap([700, 360]);
  await frames(page, 3);
  await page.locator('.cmd', { hasText: 'Riggers' }).tap();
  await frames(page, 3);
  expect((await state(page)).selection.length).toBeGreaterThan(0);

  // iOS cancels touches when it grabs a gesture. The cancel must not click, and the next tap must still click.
  await finger.down([700, 360]);
  await finger.cancel();
  await frames(page, 3);
  expect((await state(page)).selection.length, 'a cancelled touch does not clear the selection').toBeGreaterThan(0);
  await finger.tap([700, 360]);
  await frames(page, 3);
  expect((await state(page)).selection, 'a tap after a cancelled touch still clicks').toEqual([]);

  expect(errors).toEqual([]);
});
