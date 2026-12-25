import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const useHardwareGpu = !process.env.CI && process.env.XR_SWIFTSHADER !== '1';
const envWorkers = Number(process.env.XR_WORKERS);
const defaultLocalWorkers = useHardwareGpu
  ? Math.min(4, Math.max(2, Math.floor(os.cpus().length / 4)))
  : 2;
const localWorkers =
  Number.isFinite(envWorkers) && envWorkers >= 1
    ? Math.floor(envWorkers)
    : defaultLocalWorkers;

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  fullyParallel: !process.env.CI,
  workers: process.env.CI ? 1 : localWorkers,
  retries: process.env.CI ? 1 : 0,
  timeout: process.env.CI ? 180_000 : 90_000,
  outputDir: path.join(root, 'tests/xr/artifacts'),
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    viewport: { width: 1280, height: 720 },
    video: {
      mode: process.env.RECORD_VIDEOS ? 'on' : process.env.CI ? 'on-first-retry' : 'retain-on-failure',
      size: { width: 1280, height: 720 },
    },
    launchOptions: {
      args: useHardwareGpu
        ? ['--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist']
        : [
            '--use-gl=angle',
            '--use-angle=swiftshader',
            '--enable-webgl',
            '--ignore-gpu-blocklist',
            '--enable-unsafe-swiftshader',
          ],
    },
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5174 --strictPort',
    cwd: root,
    url: 'http://127.0.0.1:5174/vr-rts/',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
