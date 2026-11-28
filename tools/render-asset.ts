import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { createServer } from 'vite';

interface ShotSpec {
  file: string;
  label: string;
  row: string;
  angle: string;
  team: string;
  lighting: string;
  clip: string;
  time: number;
  lod: number;
}

function readArgs(argv: string[]): { id: string; version: string } {
  let id = '';
  let version = '';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--version') version = argv[++i] ?? '';
    else if (!arg.startsWith('-')) id = arg;
  }
  return { id, version };
}

async function main(): Promise<void> {
  const { id, version } = readArgs(process.argv.slice(2));
  if (!id) {
    console.error('Usage: npm run render:asset -- <id> [--version vN]');
    process.exit(1);
  }
  const server = await createServer({
    configFile: path.resolve('vite.config.ts'),
    server: { host: '127.0.0.1', port: 5199, strictPort: true },
    logLevel: 'error',
  });
  await server.listen();
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 700, height: 720 } });
    page.on('pageerror', (err) => console.error('pageerror', err.message));
    const query = new URLSearchParams({ id });
    if (version) query.set('version', version);
    await page.goto(`http://127.0.0.1:5199/vr-rts/studio.html?${query}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__studio?.ready === true, undefined, { timeout: 30000 });
    const plan = await page.evaluate(() => {
      const studio = window.__studio;
      if (!studio) throw new Error('Studio did not start');
      return { ...studio.plan(), stats: studio.stats };
    });
    const folder = path.resolve('art', 'iterations', plan.id, plan.version);
    await mkdir(folder, { recursive: true });
    for (const shot of plan.shots as ShotSpec[]) {
      const dataUrl = await page.evaluate((spec) => window.__studio?.capture(spec) ?? '', shot);
      await writeFile(path.join(folder, shot.file), decodePng(dataUrl));
      console.log(shot.file);
    }
    const contact = await page.evaluate(async () => (await window.__studio?.contactSheet()) ?? '');
    await writeFile(path.join(folder, 'contact.png'), decodePng(contact));
    const frames = await page.evaluate(() => window.__studio?.turntable() ?? []);
    const frameDir = path.join(folder, '.frames');
    await mkdir(frameDir, { recursive: true });
    for (let i = 0; i < frames.length; i++) {
      await writeFile(path.join(frameDir, `frame_${String(i).padStart(2, '0')}.png`), decodePng(frames[i]));
    }
    await encodeWebm(frameDir, path.join(folder, 'turntable.webm'), frames.length);
    await rm(frameDir, { recursive: true, force: true });
    await writeFile(path.join(folder, 'stats.json'), `${JSON.stringify(plan.stats, null, 2)}\n`);
    console.log(`Wrote ${folder}`);
  } finally {
    await browser.close();
    await server.close();
  }
}

function decodePng(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('Studio returned an empty frame');
  return Buffer.from(dataUrl.slice(comma + 1), 'base64');
}

function encodeWebm(frameDir: string, dest: string, count: number): Promise<void> {
  if (count < 2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const child = spawn(
      'ffmpeg',
      [
        '-y',
        '-framerate',
        '12',
        '-i',
        path.join(frameDir, 'frame_%02d.png'),
        '-c:v',
        'libvpx-vp9',
        '-pix_fmt',
        'yuv420p',
        '-b:v',
        '600k',
        dest,
      ],
      { stdio: 'inherit' },
    );
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

declare global {
  interface Window {
    __studio?: {
      ready: boolean;
      stats: unknown;
      plan: () => { id: string; version: string; shots: ShotSpec[] };
      capture: (shot: ShotSpec) => string;
      contactSheet: () => Promise<string>;
      turntable: () => string[];
    };
  }
}

void main().catch((err) => {
  console.error(err);
  process.exit(1);
});
