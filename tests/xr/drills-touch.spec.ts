import { devices, test, type CDPSession, type Page } from '@playwright/test';
import { frames, openGame } from './support.ts';
import {
  DRILL_QUERY,
  assertEarlyExit,
  flatDriver,
  placeHall,
  playAllDrills,
  touchDrag,
  type TouchFinger,
} from './drill-run.ts';

const { defaultBrowserType: _browser, ...iphone } = devices['iPhone 15'];
test.use({
  ...iphone,
  viewport: { width: 844, height: 390 },
  screen: { width: 844, height: 390 },
});

test('iPhone touch completes every drill and can leave early', async ({ page }) => {
  test.setTimeout(900_000);
  await page.addInitScript(() => {
    delete (Navigator.prototype as unknown as { xr?: unknown }).xr;
  });
  const finger = await connectFinger(page);
  await openGame(page, true, DRILL_QUERY);
  const tapAt = async (_page: Page, x: number, y: number) => {
    await finger.tap(x, y);
    await frames(page, 2);
  };
  await placeHall(page, 'armory', tapAt);
  await placeHall(page, 'waystation', tapAt);
  await placeHall(page, 'spire', tapAt);
  const motion = touchDrag(finger);
  const driver = flatDriver(tapAt, motion.drag, motion.release);
  await assertEarlyExit(page, driver);
  await playAllDrills(page, driver);
});

async function connectFinger(page: Page): Promise<TouchFinger> {
  const cdp = await page.context().newCDPSession(page);
  return new Finger(cdp);
}

class Finger implements TouchFinger {
  constructor(private readonly cdp: CDPSession) {}

  private send(type: string, points: [number, number][]) {
    return this.cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  }

  async down(x: number, y: number) {
    await this.send('touchStart', [[x, y]]);
  }

  async move(x: number, y: number) {
    await this.send('touchMove', [[x, y]]);
  }

  async up() {
    await this.send('touchEnd', []);
  }

  async tap(x: number, y: number) {
    // Queue the release with the press. Awaiting the press and then pausing lets a
    // slow SwiftShader frame hold the finger past 420 ms, which cancels placement.
    const down = this.send('touchStart', [[x, y]]);
    const up = this.send('touchEnd', []);
    await down;
    await up;
  }
}
