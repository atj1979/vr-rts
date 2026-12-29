import * as THREE from 'three';

export type ComfortGrade = 'S' | 'A' | 'B' | 'C' | 'F';

export interface ComfortScore {
  score: number;
  grade: ComfortGrade;
  label: string;
  color: string;
  targetFps: number;
  fps: number;
  avgMs: number;
  p95Ms: number;
  calls: number;
  triangles: number;
  simMs: number;
  presenting: boolean;
}

export function computeComfortScore(
  fps: number,
  avgMs: number,
  p95Ms: number,
  calls: number,
  triangles: number,
  simMs: number,
  presenting: boolean,
): ComfortScore {
  const targetFps = presenting ? 72 : 60;
  const budgetMs = 1000 / targetFps;
  const safeFps = Math.max(0, fps);
  const safeP95 = Math.max(0, p95Ms);
  const safeCalls = Math.max(0, calls);
  const safeSim = Math.max(0, simMs);

  const fpsPts = Math.max(0, Math.min(50, (safeFps / (targetFps * 0.95)) * 50));

  const p95Good = budgetMs * 1.15;
  const p95Bad = budgetMs * 2.6;
  const p95Pts =
    safeP95 <= p95Good
      ? 35
      : safeP95 >= p95Bad
        ? 0
        : ((p95Bad - safeP95) / (p95Bad - p95Good)) * 35;

  const dcLimit = presenting ? 220 : 350;
  const simLimit = presenting ? 5 : 8;
  const dcPts =
    safeCalls <= dcLimit * 0.65
      ? 10
      : safeCalls >= dcLimit * 1.85
        ? 0
        : ((dcLimit * 1.85 - safeCalls) / (dcLimit * 1.2)) * 10;
  const simPts =
    safeSim <= simLimit * 0.5
      ? 5
      : safeSim >= simLimit * 2.0
        ? 0
        : ((simLimit * 2.0 - safeSim) / (simLimit * 1.5)) * 5;

  const score = Math.round(Math.max(0, Math.min(100, fpsPts + p95Pts + dcPts + simPts)));
  let grade: ComfortGrade = 'F';
  let label = 'Bad';
  let color = '#ff5a5a';
  if (score >= 90) {
    grade = 'S';
    label = 'Smooth';
    color = '#7dff9b';
  } else if (score >= 75) {
    grade = 'A';
    label = 'Good';
    color = '#a8f07d';
  } else if (score >= 60) {
    grade = 'B';
    label = 'Caution';
    color = '#ffe066';
  } else if (score >= 40) {
    grade = 'C';
    label = 'Strained';
    color = '#ff9f43';
  }

  return {
    score,
    grade,
    label,
    color,
    targetFps,
    fps: Math.round(safeFps),
    avgMs: Math.round(avgMs * 10) / 10,
    p95Ms: Math.round(safeP95 * 10) / 10,
    calls: Math.round(safeCalls),
    triangles: Math.round(Math.max(0, triangles)),
    simMs: Math.round(safeSim * 10) / 10,
    presenting,
  };
}

/**
 * Lightweight rolling-window FPS & frame-time indicator rendered across every mode
 * (`menu`, `dev`, `gallery`, `match`, `sandbox`/drills):
 * - Flat-screen (desktop & touch): compact dark translucent pill at bottom-left.
 * - Quest VR (presenting): non-interactive peripheral 3D readout tracking the XR camera.
 */
export class FpsIndicator {
  readonly el: HTMLDivElement;
  readonly vrMesh: THREE.Mesh;
  currentFps = 0;
  currentMs = 0;
  currentP95Ms = 0;
  currentCalls = 0;
  currentTriangles = 0;

  private readonly vrCanvas: HTMLCanvasElement;
  private readonly vrCtx: CanvasRenderingContext2D | null;
  private readonly vrTex: THREE.CanvasTexture;
  private readonly headPos = new THREE.Vector3();
  private readonly headQuat = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3(0.28, 0.21, -0.92);

  private readonly sampleBuf = new Float32Array(90);
  private readonly sortBuf = new Float32Array(90);
  private sampleHead = 0;
  private sampleCount = 0;
  private prevTime = -1;
  private accumMs = 0;
  private frames = 0;
  private lastSignature = '';
  private qualityTier: 0 | 1 = 1;
  private slowWindows = 0;
  private fastWindows = 0;
  harnessEnabled = false;
  userVisible = true;
  onQualityChange: ((tier: 0 | 1) => void) | null = null;

  get summary(): { fps: number; ms: number; p95Ms: number; calls: number; triangles: number } {
    return {
      fps: this.currentFps,
      ms: Math.round(this.currentMs * 10) / 10,
      p95Ms: Math.round(this.currentP95Ms * 10) / 10,
      calls: this.currentCalls,
      triangles: this.currentTriangles,
    };
  }

  comfort(simMs: number, presenting: boolean): ComfortScore {
    return computeComfortScore(
      this.currentFps,
      this.currentMs,
      this.currentP95Ms,
      this.currentCalls,
      this.currentTriangles,
      simMs,
      presenting,
    );
  }

  constructor(mount: HTMLElement, world: THREE.Scene) {
    this.el = document.createElement('div');
    this.el.id = 'fps-badge';
    this.el.className = 'fps-badge';
    this.el.dataset.testid = 'fps-badge';
    this.el.textContent = '-- FPS';
    mount.appendChild(this.el);

    this.vrCanvas = document.createElement('canvas');
    this.vrCanvas.width = 256;
    this.vrCanvas.height = 64;
    this.vrCtx = this.vrCanvas.getContext('2d');
    this.vrTex = new THREE.CanvasTexture(this.vrCanvas);
    this.vrTex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({
      map: this.vrTex,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    this.vrMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.035), mat);
    this.vrMesh.name = 'fps-badge-vr';
    this.vrMesh.renderOrder = 999;
    this.vrMesh.visible = false;
    this.vrMesh.raycast = () => {};
    world.add(this.vrMesh);
    this.paintVr('-- FPS', '#9aa3ad');
  }

  tick(timeMs: number, renderer: THREE.WebGLRenderer): void {
    const presenting = renderer.xr.isPresenting;
    if (this.prevTime >= 0) {
      const rawMs = timeMs - this.prevTime;
      if (rawMs > 0 && rawMs < 1000) {
        this.accumMs += rawMs;
        this.frames += 1;
        this.sampleBuf[this.sampleHead] = rawMs;
        this.sampleHead = (this.sampleHead + 1) % this.sampleBuf.length;
        if (this.sampleCount < this.sampleBuf.length) this.sampleCount += 1;
      }
    }
    this.prevTime = timeMs;

    if (this.accumMs >= 380 && this.frames > 0) {
      this.currentMs = this.accumMs / this.frames;
      this.currentFps = Math.max(1, Math.round((this.frames * 1000) / this.accumMs));
      if (this.sampleCount > 0) {
        for (let i = 0; i < this.sampleCount; i++) this.sortBuf[i] = this.sampleBuf[i];
        const slice = this.sortBuf.subarray(0, this.sampleCount);
        slice.sort();
        const idx = Math.min(this.sampleCount - 1, Math.floor(this.sampleCount * 0.95));
        this.currentP95Ms = slice[idx];
      }
      this.currentCalls = renderer.info.render.calls;
      this.currentTriangles = renderer.info.render.triangles;
      this.accumMs = 0;
      this.frames = 0;
      this.syncReadout(presenting);
      if (!this.harnessEnabled && this.onQualityChange) {
        const slowLimit = presenting ? 18 : 24;
        if (this.currentMs > slowLimit) {
          this.slowWindows += 1;
          this.fastWindows = 0;
          if (this.qualityTier === 1 && this.slowWindows >= 4) {
            this.qualityTier = 0;
            this.onQualityChange(0);
          }
        } else if (this.currentMs < 14) {
          this.fastWindows += 1;
          this.slowWindows = 0;
          if (this.qualityTier === 0 && this.fastWindows >= 8) {
            this.qualityTier = 1;
            this.onQualityChange(1);
          }
        } else {
          this.slowWindows = 0;
          this.fastWindows = 0;
        }
      }
    }

    const hideDom = presenting || !this.userVisible;
    if (this.el.classList.contains('hidden') !== hideDom) {
      this.el.classList.toggle('hidden', hideDom);
    }
    this.vrMesh.visible = presenting && this.userVisible;
    if (presenting) {
      const cam = renderer.xr.getCamera();
      cam.getWorldPosition(this.headPos);
      cam.getWorldQuaternion(this.headQuat);
      this.vrMesh.position.copy(this.offset).applyQuaternion(this.headQuat).add(this.headPos);
      this.vrMesh.quaternion.copy(this.headQuat);
    }
  }

  private syncReadout(presenting: boolean): void {
    const fps = this.currentFps;
    const good = presenting ? 68 : 55;
    const warn = presenting ? 50 : 35;
    const color = fps >= good ? '#7dff9b' : fps >= warn ? '#ffe066' : '#ff6b6b';
    const label = `${fps} FPS`;
    const msText = `${this.currentMs.toFixed(1)}ms`;
    const dcText = `${this.currentCalls}dc`;
    const sig = `${label}|${msText}|${dcText}|${color}|${presenting ? 1 : 0}`;
    if (sig === this.lastSignature) return;
    this.lastSignature = sig;
    this.el.textContent = `${label} · ${msText} · ${dcText}`;
    this.el.style.color = color;
    this.paintVr(`${label} · ${dcText}`, color);
  }

  private paintVr(label: string, color: string): void {
    const ctx = this.vrCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, 256, 64);
    ctx.fillStyle = 'rgba(14, 17, 22, 0.78)';
    ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 252, 60);
    ctx.fillStyle = color;
    ctx.font = '700 32px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 34);
    this.vrTex.needsUpdate = true;
  }

  dispose(): void {
    this.el.remove();
    this.vrMesh.removeFromParent();
    this.vrMesh.geometry.dispose();
    (this.vrMesh.material as THREE.Material).dispose();
    this.vrTex.dispose();
  }
}
