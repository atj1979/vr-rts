import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { STRUCTURE_RIGS, UNIT_RIGS } from '../src/assets/catalog.ts';

export interface ShotSpec {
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

export interface RenderJob {
  id: string;
  version?: string;
  fast: boolean;
  stills: boolean;
  turntable: boolean;
}

export interface RenderResult {
  id: string;
  version: string;
  folder: string;
  stats: Record<string, unknown>;
  elapsedMs: number;
  shotCount: number;
}

function readArgs(argv: string[]): {
  ids: string[];
  versions: string[];
  all: boolean;
  fast: boolean;
  stills: boolean;
  turntable: boolean | null;
  fullLast: boolean;
} {
  const ids: string[] = [];
  let versions: string[] = [];
  let all = false;
  let fast = false;
  let stills = false;
  let turntable: boolean | null = null;
  let fullLast = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--version' || arg === '--versions') {
      const val = argv[++i] ?? '';
      versions = val.split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--all') {
      all = true;
    } else if (arg === '--fast') {
      fast = true;
    } else if (arg === '--stills') {
      stills = true;
    } else if (arg === '--no-turntable') {
      turntable = false;
    } else if (arg === '--turntable') {
      turntable = true;
    } else if (arg === '--full-last') {
      fullLast = true;
    } else if (!arg.startsWith('-')) {
      for (const item of arg.split(',').map((s) => s.trim()).filter(Boolean)) ids.push(item);
    }
  }
  return { ids, versions, all, fast, stills, turntable, fullLast };
}

/**
 * Render one or more `(id, version)` asset jobs inside a single reused
 * Vite dev server + single Chromium + single WebGL context.
 */
export async function renderJobs(jobs: RenderJob[], port = 5199): Promise<RenderResult[]> {
  if (!jobs.length) return [];
  const server = await createServer({
    configFile: path.resolve('vite.config.ts'),
    server: { host: '127.0.0.1', port, strictPort: true },
    logLevel: 'error',
  });
  await server.listen();
  const browser = await chromium.launch({
    headless: true,
    args: ['--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const bin = jobs.some((j) => j.turntable) ? findFfmpeg() : 'ffmpeg';
  const results: RenderResult[] = [];

  try {
    const page = await browser.newPage({ viewport: { width: 700, height: 720 } });
    page.on('pageerror', (err) => console.error('pageerror', err.message));
    const first = jobs[0];
    const query = new URLSearchParams({ id: first.id });
    if (first.version) query.set('version', first.version);
    await page.goto(`http://127.0.0.1:${port}/vr-rts/studio.html?${query}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__studio?.ready === true, undefined, { timeout: 30000 });

    for (let idx = 0; idx < jobs.length; idx++) {
      const job = jobs[idx];
      const t0 = performance.now();
      const loaded =
        idx === 0
          ? await page.evaluate((fast) => {
              const studio = window.__studio;
              if (!studio) throw new Error('Studio did not start');
              return { ...studio.plan(fast), stats: studio.stats };
            }, job.fast)
          : await page.evaluate(
              ({ id, version, fast }) => {
                const studio = window.__studio;
                if (!studio) throw new Error('Studio unavailable');
                return studio.load(id, version, fast);
              },
              { id: job.id, version: job.version, fast: job.fast },
            );

      const folder = path.resolve('art', 'iterations', loaded.id, loaded.version);
      await mkdir(folder, { recursive: true });
      const shots = loaded.shots as ShotSpec[];
      for (const shot of shots) {
        const dataUrl = await page.evaluate((spec) => window.__studio?.capture(spec) ?? '', shot);
        if (job.stills) {
          await writeFile(path.join(folder, shot.file), decodeDataUrl(dataUrl));
        }
      }
      const contact = await page.evaluate(async () => (await window.__studio?.contactSheet()) ?? '');
      await writeFile(path.join(folder, 'contact.png'), decodeDataUrl(contact));

      if (job.turntable) {
        const urls = await page.evaluate(() => window.__studio?.turntable() ?? []);
        const buffers = urls.map(decodeDataUrl);
        const isJpeg = urls[0]?.startsWith('data:image/jpeg') ?? false;
        if (isJpeg) {
          await rm(path.join(folder, '.frames'), { recursive: true, force: true });
          await encodeWebmMjpeg(bin, folder, buffers, path.join(folder, 'turntable.webm'));
        } else if (bin === 'ffmpeg') {
          const frameDir = path.join(folder, '.frames');
          await mkdir(frameDir, { recursive: true });
          for (let i = 0; i < buffers.length; i++) {
            await writeFile(path.join(frameDir, `frame_${String(i).padStart(2, '0')}.png`), buffers[i]);
          }
          await encodeWebmPng(bin, frameDir, path.join(folder, 'turntable.webm'), buffers.length);
          await rm(frameDir, { recursive: true, force: true });
        } else {
          await encodeWebmMjpeg(bin, folder, buffers, path.join(folder, 'turntable.webm'));
        }
      }

      await writeFile(path.join(folder, 'stats.json'), `${JSON.stringify(loaded.stats, null, 2)}\n`);
      const elapsedMs = Math.round(performance.now() - t0);
      results.push({
        id: loaded.id,
        version: loaded.version,
        folder,
        stats: loaded.stats as Record<string, unknown>,
        elapsedMs,
        shotCount: shots.length,
      });
      console.log(
        `${loaded.id}@${loaded.version} (${job.fast ? 'fast' : 'full'}, ${shots.length} shots${job.turntable ? ' + turntable' : ''}) in ${(elapsedMs / 1000).toFixed(2)}s -> ${folder}`,
      );
    }
  } finally {
    await browser.close();
    server.httpServer?.closeAllConnections?.();
    await server.close();
  }
  return results;
}

function decodeDataUrl(dataUrl: string): Buffer {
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
    const child = spawn(bin, args, { stdio: 'ignore' });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg exited ${code}`))));
  });
}

function encodeWebmPng(bin: string, frameDir: string, dest: string, count: number): Promise<void> {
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
      plan: (fast?: boolean) => { id: string; version: string; shots: ShotSpec[] };
      load: (id: string, version?: string, fast?: boolean) => Promise<{ id: string; version: string; stats: unknown; shots: ShotSpec[] }>;
      capture: (shot: ShotSpec) => string;
      contactSheet: () => Promise<string>;
      turntable: () => string[];
    };
  }
}

async function cli(): Promise<void> {
  const args = readArgs(process.argv.slice(2));
  if (!args.ids.length) {
    console.error('Usage: npm run render:asset -- <id[,id2]> [--version vN | --versions v1,v2 | --all] [--fast] [--full-last] [--no-turntable]');
    process.exit(1);
  }
  const jobs: RenderJob[] = [];
  for (const id of args.ids) {
    let list = args.versions;
    if (args.all && id in UNIT_RIGS) {
      list = [...UNIT_RIGS[id as keyof typeof UNIT_RIGS].versions];
    } else if (args.all && id in STRUCTURE_RIGS) {
      list = [...STRUCTURE_RIGS[id as keyof typeof STRUCTURE_RIGS].versions];
    }
    const targetVersions = list.length ? list : [undefined];
    targetVersions.forEach((version, i) => {
      const isLast = i === targetVersions.length - 1;
      const fast = args.fullLast ? !isLast : args.fast;
      const stills = args.stills || !fast;
      const turntable = args.turntable !== null ? args.turntable : !fast;
      jobs.push({ id, version, fast, stills, turntable });
    });
  }
  await renderJobs(jobs);
}

const invokedDirectly =
  !!process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  void cli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
