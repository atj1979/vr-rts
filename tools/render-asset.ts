import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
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
    const turntable = await page.evaluate(async () => {
      const urls = window.__studio?.turntable() ?? [];
      const jpegs: string[] = [];
      for (const url of urls) {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to decode turntable frame'));
          img.src = url;
        });
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        c.getContext('2d')?.drawImage(img, 0, 0);
        jpegs.push(c.toDataURL('image/jpeg', 0.92));
      }
      return { pngs: urls, jpegs };
    });
    const bin = findFfmpeg();
    if (bin === 'ffmpeg') {
      const frameDir = path.join(folder, '.frames');
      await mkdir(frameDir, { recursive: true });
      for (let i = 0; i < turntable.pngs.length; i++) {
        await writeFile(path.join(frameDir, `frame_${String(i).padStart(2, '0')}.png`), decodePng(turntable.pngs[i]));
      }
      await encodeWebm(bin, frameDir, path.join(folder, 'turntable.webm'), turntable.pngs.length);
      await rm(frameDir, { recursive: true, force: true });
    } else {
      await rm(path.join(folder, '.frames'), { recursive: true, force: true });
      await encodeWebmMjpeg(bin, folder, turntable.jpegs.map(decodePng), path.join(folder, 'turntable.webm'));
    }
    await writeFile(path.join(folder, 'stats.json'), `${JSON.stringify(plan.stats, null, 2)}\n`);
    console.log(`Wrote ${folder}`);
  } finally {
    await browser.close();
    server.httpServer?.closeAllConnections?.();
    await server.close();
  }
}

function decodePng(dataUrl: string): Buffer {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) throw new Error('Studio returned an empty frame');
  return Buffer.from(dataUrl.slice(comma + 1), 'base64');
}

function findFfmpeg(): string {
  const probe = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
  if (probe.status === 0) return 'ffmpeg';
  const cacheDir =
    process.platform === 'win32'
      ? path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'ms-playwright')
      : process.platform === 'darwin'
        ? path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
        : path.join(os.homedir(), '.cache', 'ms-playwright');
  if (existsSync(cacheDir)) {
    const dirs = readdirSync(cacheDir).filter((name) => name.startsWith('ffmpeg-')).sort().reverse();
    for (const dir of dirs) {
      const candidates =
        process.platform === 'win32'
          ? ['ffmpeg-win64.exe', 'ffmpeg.exe']
          : [process.arch === 'arm64' ? 'ffmpeg-linux-arm64' : 'ffmpeg-linux', 'ffmpeg-mac', 'ffmpeg'];
      for (const bin of candidates) {
        const full = path.join(cacheDir, dir, bin);
        if (existsSync(full)) return full;
      }
    }
  }
  return 'ffmpeg';
}

function runFfmpeg(bin: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

function encodeWebm(bin: string, frameDir: string, dest: string, count: number): Promise<void> {
  if (count < 2) return Promise.resolve();
  return runFfmpeg(bin, [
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
  ]);
}

async function encodeWebmMjpeg(bin: string, folder: string, frames: Buffer[], dest: string): Promise<void> {
  if (frames.length < 2) return;
  const streamPath = path.join(folder, '.turntable.mjpeg');
  await writeFile(streamPath, Buffer.concat(frames));
  try {
    await runFfmpeg(bin, [
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '12',
      '-c:v',
      'mjpeg',
      '-i',
      streamPath,
      '-c:v',
      'libvpx-vp9',
      '-pix_fmt',
      'yuv420p',
      '-b:v',
      '600k',
      dest,
    ]);
  } finally {
    await rm(streamPath, { force: true });
  }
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
