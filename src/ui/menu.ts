import * as THREE from 'three';
import type { XrPointer } from '../input/xr.ts';

/** Desktop overlay and two world-space buttons so Developer tools is reachable in VR. */
export class FrontMenu {
  readonly root: HTMLElement;
  readonly group = new THREE.Group();
  onChoose: (mode: 'match' | 'dev') => void = () => {};
  private readonly buttons: THREE.Object3D[] = [];
  private readonly raycaster = new THREE.Raycaster();

  constructor(parent: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'menu';
    this.root.innerHTML = `
      <div class="menu-card">
        <div class="crest" aria-hidden="true"></div>
        <h1>Glassreach</h1>
        <p>Lumen Foundry and Umbra Compact contest a glass mesa for Shardglass and Fluxwell.</p>
        <div class="menu-actions">
          <button type="button" data-choose="match" data-testid="menu-match">Enter the mesa</button>
          <button type="button" data-choose="dev" data-testid="menu-dev">Developer tools</button>
        </div>
      </div>`;
    parent.appendChild(this.root);
    this.root.querySelectorAll('button').forEach((button) => {
      button.addEventListener('click', () => {
        const choice = button.getAttribute('data-choose');
        if (choice === 'match' || choice === 'dev') this.onChoose(choice);
      });
    });
    this.group.name = 'front-menu';
    this.buttons.push(this.makeButton('menu:match', 'Enter the mesa', -0.28, 1.22, -1.25));
    this.buttons.push(this.makeButton('menu:dev', 'Developer tools', 0.28, 1.22, -1.25));
  }

  setVisible(on: boolean): void {
    this.root.classList.toggle('hidden', !on);
    this.group.visible = on;
  }

  poke(pointers: readonly XrPointer[]): void {
    if (!this.group.visible) return;
    for (const pointer of pointers) {
      if (!pointer.down) continue;
      const id = this.hit(pointer.ray);
      if (id === 'menu:match') this.onChoose('match');
      if (id === 'menu:dev') this.onChoose('dev');
    }
  }

  click(ray: THREE.Ray): void {
    if (!this.group.visible) return;
    const id = this.hit(ray);
    if (id === 'menu:match') this.onChoose('match');
    if (id === 'menu:dev') this.onChoose('dev');
  }

  private hit(ray: THREE.Ray): string | null {
    this.raycaster.ray.copy(ray);
    const hit = this.raycaster.intersectObjects(this.buttons, true)[0];
    let obj: THREE.Object3D | null = hit?.object ?? null;
    while (obj) {
      if (typeof obj.userData.poke === 'string') return obj.userData.poke;
      obj = obj.parent;
    }
    return null;
  }

  private makeButton(id: string, label: string, x: number, y: number, z: number): THREE.Mesh {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#241c14';
      ctx.fillRect(0, 0, 512, 160);
      ctx.strokeStyle = '#e39b3a';
      ctx.lineWidth = 10;
      ctx.strokeRect(8, 8, 496, 144);
      ctx.fillStyle = '#f4efe4';
      ctx.font = '48px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 256, 80);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.16, 0.03),
      new THREE.MeshStandardMaterial({ map, roughness: 0.55, metalness: 0.15, emissive: '#e39b3a', emissiveIntensity: 0.18 }),
    );
    mesh.position.set(x, y, z);
    mesh.name = id;
    mesh.userData.poke = id;
    this.group.add(mesh);
    return mesh;
  }
}
