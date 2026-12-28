/**
 * Runs all Node unit specs concurrently with grouped deterministic output.
 */
import { spawn } from 'node:child_process';

const SPECS = [
  'tests/sim.spec.ts',
  'tests/phase2.spec.ts',
  'tests/phase3.spec.ts',
  'tests/phase4.spec.ts',
  'tests/environment.spec.ts',
  'tests/field-drills.spec.ts',
  'tests/nav-control-fixes.spec.ts',
  'tests/courier.spec.ts',
  'tests/rigger-b.spec.ts',
  'tests/unit-forge.spec.ts',
  'tests/resource-forge.spec.ts',
  'tests/forge-wiring.spec.ts',
  'tests/cemetery.spec.ts',
  'tests/bindings.spec.ts',
  'tests/touch-tap.spec.ts',
  'tests/ear.spec.ts',
  'tests/soundtrack.spec.ts',
  'tests/locomotion.spec.ts',
  'tests/deaths.spec.ts',
  'tests/large-map.spec.ts',
  'tests/stress-lab.spec.ts',
  'tests/vr-lod-polish.spec.ts',
  'tests/perf-wasm-instancing.spec.ts',
  'tests/skyscape-skydrone.spec.ts',
  'tests/fp-combat.spec.ts',
  'tests/mobile-fullscreen.spec.ts',
];

interface SpecResult {
  file: string;
  code: number;
  stdout: string;
  stderr: string;
  ms: number;
}

function runSpec(file: string): Promise<SpecResult> {
  const start = performance.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--experimental-strip-types', file], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += String(chunk); });
    child.stderr.on('data', (chunk) => { stderr += String(chunk); });
    child.on('close', (code) => {
      resolve({ file, code: code ?? 1, stdout, stderr, ms: Math.round(performance.now() - start) });
    });
  });
}

const t0 = performance.now();
const results = await Promise.all(SPECS.map(runSpec));
let failed = 0;
for (const r of results) {
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  if (r.code !== 0) {
    failed++;
    console.error(`FAIL ${r.file} (exit ${r.code}, ${r.ms}ms)`);
  }
}
const totalMs = Math.round(performance.now() - t0);
if (failed > 0) {
  console.error(`${failed}/${SPECS.length} unit spec(s) failed in ${totalMs}ms`);
  process.exit(1);
}
console.log(`All ${SPECS.length} unit specs passed in parallel (${totalMs}ms).`);
