import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const DEFAULT_BIOMES = ['shattered-mesa', 'twin-spires', 'sun-basin', 'frost-rift'] as const;
const DEFAULT_ASSETS = ['bloom', 'beetle', 'dormant-warden', 'prism', 'bastion', 'warden'] as const;

interface SnapArgs {
  biomes: string[];
  assets: string[];
  outDir: string;
}

function parseArgs(argv: string[]): SnapArgs {
  let biomes: string[] = [...DEFAULT_BIOMES];
  let assets: string[] = [...DEFAULT_ASSETS];
  let outDir = path.resolve('tests/xr/artifacts/snaps');
  let onlyBiomes = false;
  let onlyAssets = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--biomes') onlyBiomes = true;
    else if (arg === '--assets') onlyAssets = true;
    else if (arg.startsWith('--ids=')) {
      assets = arg.slice(6).split(',').map((s) => s.trim()).filter(Boolean);
      onlyAssets = true;
    } else if (arg.startsWith('--maps=')) {
      biomes = arg.slice(7).split(',').map((s) => s.trim()).filter(Boolean);
      onlyBiomes = true;
    } else if (arg.startsWith('--out=')) {
      outDir = path.resolve(arg.slice(6));
    }
  }

  if (onlyBiomes && !onlyAssets) assets = [];
  if (onlyAssets && !onlyBiomes) biomes = [];
  return { biomes, assets, outDir };
}

function decodeDataUrl(url: string): Buffer {
  const comma = url.indexOf(',');
  if (comma < 0) throw new Error('Malformed data URL');
  return Buffer.from(url.slice(comma + 1), 'base64');
}

async function waitFrames(page: import('playwright').Page, count = 8): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const tick = () => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    count,
  );
}

async function main(): Promise<void> {
  const { biomes, assets, outDir } = parseArgs(process.argv.slice(2));
  await mkdir(outDir, { recursive: true });
  const tStart = performance.now();
  const port = 5198;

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

  const written: string[] = [];

  try {
    if (biomes.length) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      page.on('pageerror', (err) => console.error('[match pageerror]', err.message));
      for (const mapId of biomes) {
        const url = `http://127.0.0.1:${port}/vr-rts/?match=1&map=${encodeURIComponent(mapId)}&reveal=1&pauseAi=1`;
        await page.goto(url, { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => Boolean((window as unknown as { __glassreach?: unknown }).__glassreach), undefined, {
          timeout: 30_000,
        });
        await waitFrames(page, 10);
        const out = path.join(outDir, `match-${mapId}.png`);
        await page.screenshot({ path: out });
        written.push(out);
        console.log(`snap: ${path.relative(process.cwd(), out)}`);
      }
      await page.close();
    }

    if (assets.length) {
      const page = await browser.newPage({ viewport: { width: 700, height: 720 } });
      page.on('pageerror', (err) => console.error('[studio pageerror]', err.message));
      const first = assets[0];
      await page.goto(`http://127.0.0.1:${port}/vr-rts/studio.html?id=${encodeURIComponent(first)}`, {
        waitUntil: 'networkidle',
      });
      await page.waitForFunction(() => (window as unknown as { __studio?: { ready?: boolean } }).__studio?.ready === true, undefined, {
        timeout: 30_000,
      });

      for (let i = 0; i < assets.length; i++) {
        const id = assets[i];
        const loaded =
          i === 0
            ? await page.evaluate(() => {
                const studio = (window as unknown as { __studio: { plan(fast: boolean): { shots: unknown[] } } }).__studio;
                return studio.plan(true);
              })
            : await page.evaluate((assetId) => {
                const studio = (window as unknown as { __studio: { load(id: string, version: undefined, fast: boolean): Promise<{ shots: unknown[] }> } }).__studio;
                return studio.load(assetId, undefined, true);
              }, id);

        for (const shot of loaded.shots) {
          await page.evaluate((spec) => {
            const studio = (window as unknown as { __studio: { capture(s: unknown): string } }).__studio;
            return studio.capture(spec);
          }, shot);
        }
        const contact = await page.evaluate(async () => {
          const studio = (window as unknown as { __studio: { contactSheet(): Promise<string> } }).__studio;
          return studio.contactSheet();
        });
        const out = path.join(outDir, `asset-${id}.png`);
        await writeFile(out, decodeDataUrl(contact));
        written.push(out);
        console.log(`snap: ${path.relative(process.cwd(), out)}`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }

  const elapsed = ((performance.now() - tStart) / 1000).toFixed(1);
  console.log(`Captured ${written.length} snapshots in ${elapsed}s -> ${path.relative(process.cwd(), outDir)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
