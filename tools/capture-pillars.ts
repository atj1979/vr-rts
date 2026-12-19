import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

async function main(): Promise<void> {
  const outDir = path.resolve('art/iterations/pillars');
  await mkdir(outDir, { recursive: true });
  const port = 5196;
  const server = await createServer({
    configFile: path.resolve('vite.config.ts'),
    server: { host: '127.0.0.1', port, strictPort: true },
    logLevel: 'error',
  });
  await server.listen();
  const browser = await chromium.launch({
    headless: true,
    args: [
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--enable-unsafe-swiftshader',
    ],
  });
  const errors: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/vr-rts/`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState?: () => { mode: string } } }).__glassreach?.getState?.().mode === 'menu');
    await page.waitForTimeout(500);
    await page.getByTestId('menu-campaign').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(outDir, 'campaign-menu.png') });
    console.log('Saved campaign-menu.png');

    await page.getByTestId('campaign-trial-1').click();
    await page.waitForFunction(() => (window as unknown as { __glassreach?: { getState?: () => { mode: string } } }).__glassreach?.getState?.().mode === 'match');
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(outDir, 'trial-1-tabletop.png') });
    console.log('Saved trial-1-tabletop.png');

    // Place an Armory under construction to visually verify the upgraded timber/brass scaffold!
    await page.keyboard.press('b');
    await page.waitForTimeout(200);
    await page.getByTestId('dock-build.armory').click();
    await page.waitForTimeout(250);
    const pad = await page.evaluate(() => {
      const s = (window as unknown as { __glassreach: { getState: () => { pads?: { kind: string; screen?: { x: number; y: number } }[] } } }).__glassreach.getState();
      return s.pads?.find((p) => p.kind === 'armory')?.screen ?? null;
    });
    if (pad) {
      await page.mouse.click(pad.x, pad.y);
      await page.waitForTimeout(700);
    }
    await page.screenshot({ path: path.join(outDir, 'trial-1-scaffold.png') });
    console.log('Saved trial-1-scaffold.png');
  } finally {
    await browser.close();
    await server.close();
  }
  if (errors.length) console.warn('Errors:', errors);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
