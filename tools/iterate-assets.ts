import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { STRUCTURE_RIGS, UNIT_RIGS, loadShowcase, parseAssetId } from '../src/assets/catalog.ts';
import type { BuiltModel } from '../src/assets/rigkit.ts';
import { computeGroupBounds } from '../src/assets/structkit.ts';
import { assetCategory, BUILDING_KINDS } from '../src/sim/defs.ts';
import { renderJobs, type RenderJob, type RenderResult } from './render-asset.ts';

export interface AssetBudget {
  lod0: [number, number];
  lod1: [number, number];
  drawCalls: number;
  bones: number;
  influences: number;
}

export const CATEGORY_BUDGETS: Record<string, AssetBudget> = {
  courier: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  dart: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  rampart: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  prism: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  bastion: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  warden: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  skydrone: { lod0: [5000, 35000], lod1: [2000, 35000], drawCalls: 24, bones: 40, influences: 4 },
  buildings: { lod0: [80, 3200], lod1: [24, 750], drawCalls: 4, bones: 0, influences: 0 },
  resources: { lod0: [24, 1800], lod1: [16, 500], drawCalls: 4, bones: 0, influences: 0 },
  props: { lod0: [12, 700], lod1: [12, 300], drawCalls: 4, bones: 0, influences: 0 },
};

export interface AuditEntry {
  id: string;
  version: string;
  category: string;
  passed: boolean;
  issues: string[];
  stats: BuiltModel['stats'];
  bounds: { min: [number, number, number]; max: [number, number, number] };
}

export function budgetFor(id: string): AssetBudget {
  if (id in CATEGORY_BUDGETS) return CATEGORY_BUDGETS[id];
  const cat = assetCategory(id);
  return CATEGORY_BUDGETS[cat] ?? CATEGORY_BUDGETS.props;
}

/**
 * Validate a built asset in pure Node against triangle, draw-call,
 * footprint, LOD, attachment, and team-color contracts.
 */
export function auditModel(model: BuiltModel): AuditEntry {
  const { id, version, stats, footprint } = model;
  const budget = budgetFor(id);
  const category = id in CATEGORY_BUDGETS ? id : assetCategory(id);
  const issues: string[] = [];

  if (stats.triangles.lod0 < budget.lod0[0] || stats.triangles.lod0 > budget.lod0[1]) {
    issues.push(`lod0 triangles ${stats.triangles.lod0} outside [${budget.lod0[0]}, ${budget.lod0[1]}]`);
  }
  if (stats.triangles.lod1 < budget.lod1[0] || stats.triangles.lod1 > budget.lod1[1]) {
    issues.push(`lod1 triangles ${stats.triangles.lod1} outside [${budget.lod1[0]}, ${budget.lod1[1]}]`);
  }
  if (stats.drawCalls.lod0 > budget.drawCalls || stats.drawCalls.lod1 > budget.drawCalls) {
    issues.push(`drawCalls lod0=${stats.drawCalls.lod0}, lod1=${stats.drawCalls.lod1} exceeds ${budget.drawCalls}`);
  }
  if (stats.bones > budget.bones) {
    issues.push(`bones ${stats.bones} exceeds ${budget.bones}`);
  }
  if (stats.influencesPerVertex > budget.influences) {
    issues.push(`influences ${stats.influencesPerVertex} exceeds ${budget.influences}`);
  }

  const names = new Set<string>();
  let hasTeam = false;
  model.root.traverse((obj) => {
    names.add(obj.name);
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.name === 'team_color' || !!mesh.geometry?.getAttribute('teamMask')) hasTeam = true;
  });
  for (const req of ['muzzle', 'carry', 'selection_ring']) {
    if (!names.has(req)) issues.push(`missing attachment empty '${req}'`);
  }
  if (!names.has(`${id}_lod0`)) issues.push(`missing LOD0 group '${id}_lod0'`);
  if (!names.has(`${id}_lod1`)) issues.push(`missing LOD1 group '${id}_lod1'`);
  if ((category === 'buildings' || id in UNIT_RIGS) && !hasTeam) {
    issues.push('missing team_color mesh or teamMask attribute');
  }

  const lod0Node = model.root.getObjectByName(`${id}_lod0`) ?? model.root;
  const bounds = computeGroupBounds(lod0Node);
  if (bounds.min[1] < -0.15) {
    issues.push(`geometry sinks below ground plane (minY=${bounds.min[1]})`);
  }
  if (footprint[0] > 1 || footprint[1] > 1) {
    const spanX = bounds.max[0] - bounds.min[0];
    const spanZ = bounds.max[2] - bounds.min[2];
    if (spanX > footprint[0] + 0.55 || spanZ > footprint[1] + 0.55) {
      issues.push(`extent (${spanX.toFixed(2)}x${spanZ.toFixed(2)}) overflows ${footprint[0]}x${footprint[1]} footprint`);
    }
  }

  return { id, version, category, passed: issues.length === 0, issues, stats, bounds };
}

interface CliOpts {
  targets: string[];
  versions: string[];
  allUnits: boolean;
  allStructures: boolean;
  checkOnly: boolean;
  fast: boolean;
  force: boolean;
  reportPath: string;
}

function readArgs(argv: string[]): CliOpts {
  const targets: string[] = [];
  let versions: string[] = [];
  let allUnits = false;
  let allStructures = false;
  let checkOnly = false;
  let fast = false;
  let force = false;
  let reportPath = path.resolve('art', 'iterations', 'batch-report.md');

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--targets') {
      targets.push(...(argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean));
    } else if (arg === '--versions' || arg === '--version') {
      versions = (argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    } else if (arg === '--all-units') {
      allUnits = true;
    } else if (arg === '--all-structures') {
      allStructures = true;
    } else if (arg === '--all') {
      allUnits = true;
      allStructures = true;
    } else if (arg === '--check-only') {
      checkOnly = true;
    } else if (arg === '--fast') {
      fast = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--report') {
      reportPath = path.resolve(argv[++i] ?? 'art/iterations/batch-report.md');
    } else if (!arg.startsWith('-')) {
      targets.push(...arg.split(',').map((s) => s.trim()).filter(Boolean));
    }
  }
  return { targets, versions, allUnits, allStructures, checkOnly, fast, force, reportPath };
}

function expandTargets(opts: CliOpts): { id: string; version?: string; isLastOfGroup: boolean }[] {
  const list: { id: string; version?: string; isLastOfGroup: boolean }[] = [];
  const rawTargets = [...opts.targets];
  if (opts.allUnits) rawTargets.push(...Object.keys(UNIT_RIGS));
  if (opts.allStructures) rawTargets.push(...Object.keys(STRUCTURE_RIGS));
  if (!rawTargets.length) rawTargets.push(...Object.keys(UNIT_RIGS), ...Object.keys(STRUCTURE_RIGS));

  const seen = new Set<string>();
  for (const spec of rawTargets) {
    const parsed = parseAssetId(spec);
    if (parsed.version) {
      const key = `${parsed.base}@${parsed.version}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push({ id: parsed.base, version: parsed.version, isLastOfGroup: true });
      }
      continue;
    }
    const vList =
      opts.versions.length > 0
        ? opts.versions
        : parsed.base in UNIT_RIGS
          ? [...UNIT_RIGS[parsed.base as keyof typeof UNIT_RIGS].versions]
          : parsed.base in STRUCTURE_RIGS
            ? [...STRUCTURE_RIGS[parsed.base as keyof typeof STRUCTURE_RIGS].versions]
            : [undefined];
    vList.forEach((v, idx) => {
      const key = `${parsed.base}@${v ?? 'default'}`;
      if (seen.has(key)) return;
      seen.add(key);
      list.push({ id: parsed.base, version: v, isLastOfGroup: idx === vList.length - 1 });
    });
  }
  return list;
}

function formatReport(audits: AuditEntry[], results: RenderResult[], totalMs: number): string {
  const byKey = new Map(results.map((r) => [`${r.id}@${r.version}`, r]));
  const lines = [
    '# Asset Iteration Batch Report',
    '',
    `- Generated: ${new Date().toISOString()}`,
    `- Targets audited: ${audits.length} (${audits.filter((a) => a.passed).length} passed)`,
    `- Rendered: ${results.length} in ${(totalMs / 1000).toFixed(2)}s`,
    '',
    '| Asset | Version | Status | LOD0 Tris | LOD1 Tris | Draws | Bounds (m) | Shots | Render Time | Artifacts |',
    '| --- | --- | --- | ---: | ---: | ---: | --- | ---: | ---: | --- |',
  ];
  for (const a of audits) {
    const r = byKey.get(`${a.id}@${a.version}`);
    const spanX = (a.bounds.max[0] - a.bounds.min[0]).toFixed(2);
    const spanY = (a.bounds.max[1] - a.bounds.min[1]).toFixed(2);
    const spanZ = (a.bounds.max[2] - a.bounds.min[2]).toFixed(2);
    const status = a.passed ? 'PASS' : `FAIL: ${a.issues.join('; ')}`;
    const link = r ? `[contact](${a.id}/${a.version}/contact.png)` : 'audit-only';
    lines.push(
      `| ${a.id} | ${a.version} | ${status} | ${a.stats.triangles.lod0} | ${a.stats.triangles.lod1} | ${a.stats.drawCalls.lod0}/${a.stats.drawCalls.lod1} | ${spanX}x${spanY}x${spanZ} | ${r ? r.shotCount : '-'} | ${r ? `${(r.elapsedMs / 1000).toFixed(2)}s` : '-'} | ${link} |`,
    );
  }
  lines.push('');
  return lines.join('\n');
}

async function main(): Promise<void> {
  const tStart = performance.now();
  const opts = readArgs(process.argv.slice(2));
  const targets = expandTargets(opts);

  const audits: AuditEntry[] = [];
  for (const t of targets) {
    const model = await loadShowcase(t.id, t.version);
    const audit = auditModel(model);
    audits.push(audit);
    const icon = audit.passed ? 'OK  ' : 'FAIL';
    console.log(
      `${icon} ${audit.id}@${audit.version}  lod0=${audit.stats.triangles.lod0} lod1=${audit.stats.triangles.lod1} draws=${audit.stats.drawCalls.lod0}/${audit.stats.drawCalls.lod1}${audit.issues.length ? `  [${audit.issues.join(', ')}]` : ''}`,
    );
  }

  const failed = audits.filter((a) => !a.passed);
  if (failed.length && !opts.force) {
    console.error(`${failed.length} asset(s) failed budget audit (pass --force to render anyway).`);
    process.exit(1);
  }

  let results: RenderResult[] = [];
  if (!opts.checkOnly) {
    const jobs: RenderJob[] = targets.map((t) => {
      const fast = opts.fast || !t.isLastOfGroup;
      return {
        id: t.id,
        version: t.version,
        fast,
        stills: !fast,
        turntable: !fast,
      };
    });
    results = await renderJobs(jobs);
  }

  const totalMs = Math.round(performance.now() - tStart);
  if (!opts.checkOnly) {
    await mkdir(path.dirname(opts.reportPath), { recursive: true });
    await writeFile(opts.reportPath, formatReport(audits, results, totalMs));
    console.log(`Batch complete in ${(totalMs / 1000).toFixed(2)}s. Report: ${opts.reportPath}`);
  } else {
    console.log(`Headless asset audit passed (${audits.length} checks in ${totalMs}ms).`);
  }
}

const invokedDirectly =
  !!process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  void main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
