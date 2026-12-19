import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, type Page } from 'playwright';
import { createServer } from 'vite';
import { SCENE_CATALOG } from '../src/training/catalog.ts';

async function waitFrames(page: Page, count = 6): Promise<void> {
  await page.evaluate(
    `new Promise((resolve) => { let left = ${count}; function step() { if (--left <= 0) resolve(); else requestAnimationFrame(step); } requestAnimationFrame(step); })`,
  );
}

async function main(): Promise<void> {
  const pass = process.argv[2] ?? 'pass1';
  const outDir = path.resolve('art/iterations/drills', pass);
  await mkdir(outDir, { recursive: true });
  const port = 5197;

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
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console: ${msg.text()}`);
    });

    for (const scene of SCENE_CATALOG) {
      const url = `http://127.0.0.1:${port}/vr-rts/?train=${scene.id}&freeplay=1`;
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForFunction(
        () => (window as unknown as { __glassreach?: { getState?: () => { mode: string; trainingPhase: string } } }).__glassreach?.getState?.().mode === 'sandbox',
        { timeout: 15_000 },
      );
      await page.waitForFunction(
        () => (window as unknown as { __glassreach?: { getState?: () => { trainingPhase: string } } }).__glassreach?.getState?.().trainingPhase === 'intro',
        { timeout: 10_000 },
      );
      // Wait for demo animation to advance visibly into mid-motion
      await page.waitForTimeout(1050);
      await waitFrames(page, 6);
      const introPath = path.join(outDir, `${scene.id}-intro.png`);
      await page.screenshot({ path: introPath });
      console.log(`Captured ${introPath}`);

      // Click Start and capture active play view
      await page.locator('#scene-start').click();
      await page.waitForFunction(
        () => (window as unknown as { __glassreach?: { getState?: () => { trainingPhase: string } } }).__glassreach?.getState?.().trainingPhase === 'training',
        { timeout: 10_000 },
      );
      await page.waitForTimeout(350);
      await waitFrames(page, 6);
      const playPath = path.join(outDir, `${scene.id}-play.png`);
      await page.screenshot({ path: playPath });
      console.log(`Captured ${playPath}`);
    }

    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }

  if (errors.length > 0) {
    console.warn(`Captured with ${errors.length} console/page errors:\n${errors.join('\n')}`);
  } else {
    console.log(`Clean capture of ${SCENE_CATALOG.length * 2} screenshots in ${outDir}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
