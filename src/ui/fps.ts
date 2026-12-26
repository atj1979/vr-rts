import * as THREE from 'three';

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
  currentCalls = 0;
  currentTriangles = 0;

  private readonly vrCanvas: HTMLCanvasElement;
  private readonly vrCtx: CanvasRenderingContext2D | null;
  private readonly vrTex: THREE.CanvasTexture;
  private readonly headPos = new THREE.Vector3();
  private readonly headQuat = new THREE.Quaternion();
  private readonly offset = new THREE.Vector3(0.28, 0.21, -0.92);

  private prevTime = -1;
  private accumMs = 0;
  private frames = 0;
  private lastSignature = '';
  private qualityTier: 0 | 1 = 1;
  private slowWindows = 0;
  private fastWindows = 0;
  harnessEnabled = false;
  onQualityChange: ((tier: 0 | 1) => void) | null = null;

  get summary(): { fps: number; ms: number; calls: number; triangles: number } {
    return {
      fps: this.currentFps,
      ms: Math.round(this.currentMs * 10) / 10,
      calls: this.currentCalls,
      triangles: this.currentTriangles,
    };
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
      }
    }
    this.prevTime = timeMs;

    if (this.accumMs >= 380 && this.frames > 0) {
      this.currentMs = this.accumMs / this.frames;
      this.currentFps = Math.max(1, Math.round((this.frames * 1000) / this.accumMs));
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

    if (this.el.classList.contains('hidden') !== presenting) {
      this.el.classList.toggle('hidden', presenting);
    }
    this.vrMesh.visible = presenting;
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
