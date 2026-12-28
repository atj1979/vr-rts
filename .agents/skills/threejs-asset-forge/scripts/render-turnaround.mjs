#!/usr/bin/env node
/**
 * Parameterized Vite + Playwright WebGL turnaround capture CLI.
 * Serves any scratch `studio.html` rooted at the repo so `/src/assets/<id>/build.ts`
 * compiles live with zero build step, capturing all 9 turnaround views + optional poses.
 *
 * Usage:
 *   node .agents/skills/threejs-asset-forge/scripts/render-turnaround.mjs \
 *     --studio <path/to/studio.html> \
 *     --out <path/to/output-dir> \
 *     [--repo <repo-root>] \
 *     [--size 1024] \
 *     [--poses gather:045_front_right,build:045_front_right,attack:315_front_left]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

function printHelp() {
  console.log(`Usage:
  node render-turnaround.mjs --studio <studio.html> --out <out-dir> [options]

Options:
  --studio <file>   Path to studio.html implementing window.__studioReady & window.renderAngle(name, pose)
  --out <dir>       Output directory for rendered PNGs
  --repo <dir>      Repo root for Vite & node_modules resolution (default: process.cwd())
  --size <px>       Viewport width & height in pixels (default: 1024)
  --poses <list>    Comma-separated pose:angle pairs, e.g. gather:045_front_right,attack:315_front_left
  --help, -h        Show this help message`);
}

function parseArgs(argv) {
  const opts = {
    studio: '',
    out: '',
    repo: process.cwd(),
    size: 1024,
    poses: [],
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--studio') opts.studio = argv[++i] ?? '';
    else if (a === '--out') opts.out = argv[++i] ?? '';
    else if (a === '--repo') opts.repo = argv[++i] ?? process.cwd();
    else if (a === '--size') opts.size = Math.max(256, Number(argv[++i]) || 1024);
    else if (a === '--poses') {
      const raw = argv[++i] ?? '';
      opts.poses = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((pair) => {
          const [pose, angle = '045_front_right'] = pair.split(':');
          return [pose.trim(), angle.trim()];
        });
    } else {
      throw new Error(`Unknown option: ${a}`);
    }
  }
  return opts;
}

const opts = parseArgs(process.argv.slice(2));
if (opts.help) {
  printHelp();
  process.exit(0);
}
if (!opts.studio || !opts.out) {
  printHelp();
  console.error('\nError: --studio and --out are required.');
  process.exit(1);
}

const REPO = path.resolve(opts.repo);
const STUDIO_FILE = path.resolve(opts.studio);
const OUT_DIR = path.resolve(opts.out);

if (!fs.existsSync(STUDIO_FILE)) {
  console.error(`Error: studio file not found: ${STUDIO_FILE}`);
  process.exit(1);
}
fs.mkdirSync(OUT_DIR, { recursive: true });

const require = createRequire(path.join(REPO, 'package.json'));
const { createServer } = require('vite');
const { chromium } = require('@playwright/test');

const server = await createServer({
  root: REPO,
  configFile: false,
  server: { port: 0, host: '127.0.0.1' },
  plugins: [
    {
      name: 'serve-asset-forge-studio',
      configureServer(srv) {
        srv.middlewares.use('/__studio', async (req, res, next) => {
          try {
            const raw = fs.readFileSync(STUDIO_FILE, 'utf8');
            const html = await srv.transformIndexHtml(req.originalUrl || '/__studio', raw);
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(html);
          } catch (e) {
            next(e);
          }
        });
      },
    },
  ],
});

await server.listen();
const addr = server.httpServer.address();
const url = `http://127.0.0.1:${addr.port}/__studio`;

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: opts.size, height: opts.size }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => {
  console.error(`pageerror: ${e.message}`);
  errors.push(`pageerror: ${e.message}`);
});
page.on('console', (m) => {
  if (m.type() === 'error') {
    console.error(`console.error: ${m.text()}`);
    errors.push(`console.error: ${m.text()}`);
  }
});

try {
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__studioReady === true, { timeout: 20000 });

  const ANGLES = [
    '000_front',
    '045_front_right',
    '090_right',
    '135_back_right',
    '180_back',
    '225_back_left',
    '270_left',
    '315_front_left',
    'top_down',
  ];

  for (const name of ANGLES) {
    await page.evaluate((a) => window.renderAngle(a, 'turnaround'), name);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const out = path.join(OUT_DIR, `${name}.png`);
    await page.screenshot({ path: out });
    console.log(`saved ${out}`);
  }

  for (const [pose, angle] of opts.poses) {
    await page.evaluate(({ a, p }) => window.renderAngle(a, p), { a: angle, p: pose });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const out = path.join(OUT_DIR, `pose_${pose}.png`);
    await page.screenshot({ path: out });
    console.log(`saved ${out}`);
  }

  console.log(`Errors count: ${errors.length}`);
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.close();
  await server.close();
}
