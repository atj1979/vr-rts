import * as THREE from 'three';
import type { BuildingKind } from '../sim/defs.ts';

export interface WorkshopRoom {
  readonly group: THREE.Group;
  update(elapsed: number): void;
  dispose(): void;
}

/**
 * First-person architectural workshop interiors matching the redesigned `v8`
 * Foundry, Armory, Waystation, and Prism Spire buildings.
 *
 * Ergonomic invariants across all 4 rooms:
 * - Camera / player eyes: ~(0, 1.60, 0.14) facing -Z toward (0, 1.38, -0.60)
 * - Workbench surface: y = 1.18, x ∈ [-0.76, 0.76], z ∈ [-0.82, -0.22]
 * - Floating HUD panel sits at y = 1.94, z = -1.12 with unobstructed dark backdrop
 */
export function buildWorkshopRoom(kind: BuildingKind): WorkshopRoom {
  const group = new THREE.Group();
  group.name = `workshop-${kind}`;
  const animators: ((t: number) => void)[] = [];
  const geoCache = new Map<string, THREE.BufferGeometry>();

  const getBoxGeo = (w: number, h: number, d: number) => {
    const key = `b|${w}|${h}|${d}`;
    let g = geoCache.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      geoCache.set(key, g);
    }
    return g;
  };

  const getCylGeo = (rt: number, rb: number, h: number, seg: number) => {
    const key = `c|${rt}|${rb}|${h}|${seg}`;
    let g = geoCache.get(key);
    if (!g) {
      g = new THREE.CylinderGeometry(rt, rb, h, seg);
      geoCache.set(key, g);
    }
    return g;
  };

  const addBox = (
    parent: THREE.Object3D,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new THREE.Mesh(getBoxGeo(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  const addCyl = (
    parent: THREE.Object3D,
    rt: number,
    rb: number,
    h: number,
    seg: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    rx = 0,
    ry = 0,
    rz = 0,
  ) => {
    const m = new THREE.Mesh(getCylGeo(rt, rb, h, seg), mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    parent.add(m);
    return m;
  };

  const mat = (
    color: string,
    roughness = 0.72,
    metalness = 0.18,
    emissive = '#000000',
    emissiveIntensity = 0,
  ) =>
    new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
    });

  // Common floor disk/wall envelope ensures no void peeking in peripheral VR view
  const buildShell = (wallColor: string, floorColor: string, ceilColor: string) => {
    const floor = new THREE.Mesh(new THREE.CircleGeometry(3.4, 32), mat(floorColor, 0.9, 0.08));
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);

    const wallMat = new THREE.MeshStandardMaterial({
      color: wallColor,
      roughness: 0.9,
      metalness: 0.08,
      side: THREE.BackSide,
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.2, 3.6, 20, 1, true), wallMat);
    wall.position.y = 1.8;
    group.add(wall);

    const ceil = new THREE.Mesh(new THREE.CircleGeometry(3.25, 20), mat(ceilColor, 0.95, 0.05));
    ceil.rotation.x = Math.PI / 2;
    ceil.position.y = 3.2;
    group.add(ceil);
  };

  // Shared sturdy workbench base (top surface sits at y = 1.18)
  const buildBench = (topMat: THREE.Material, legMat: THREE.Material, trimMat: THREE.Material) => {
    // Bench top slab: center y=1.14, h=0.08 => top at 1.18
    addBox(group, 1.56, 0.08, 0.68, topMat, 0, 1.14, -0.52);
    // Front edge bevel trim
    addBox(group, 1.58, 0.024, 0.024, trimMat, 0, 1.158, -0.18);
    // Side/back lip rails (low enough never to block props)
    addBox(group, 1.56, 0.026, 0.022, trimMat, 0, 1.185, -0.855);
    // Four sturdy legs + lower stretcher shelf
    for (const lx of [-0.66, 0.66]) {
      for (const lz of [-0.26, -0.78]) {
        addBox(group, 0.085, 1.1, 0.085, legMat, lx, 0.55, lz);
      }
    }
    addBox(group, 1.38, 0.04, 0.54, legMat, 0, 0.36, -0.52);
    // Front modesty apron
    addBox(group, 1.28, 0.2, 0.04, legMat, 0, 1.0, -0.26);
  };

  if (kind === 'foundry') {
    buildShell('#231d19', '#191614', '#161311');
    const brick = mat('#4f3126', 0.88, 0.06);
    const darkBrick = mat('#36221b', 0.9, 0.06);
    const iron = mat('#2f3238', 0.48, 0.8);
    const brass = mat('#c89242', 0.32, 0.82);
    const benchStone = mat('#3a332f', 0.78, 0.16);
    const emberMat = mat('#ff8a2a', 0.2, 0.05, '#ff5a10', 1.35);

    buildBench(benchStone, iron, brass);

    // Glowing floor slag grates in front of furnaces
    for (const gx of [-0.85, 0, 0.85]) {
      const glow = mat('#ff6a1a', 0.35, 0.1, '#ff4800', 0.9);
      addBox(group, 0.42, 0.014, 0.36, glow, gx, 0.008, -1.25);
      for (let i = -2; i <= 2; i++) {
        addBox(group, 0.032, 0.022, 0.38, iron, gx + i * 0.08, 0.012, -1.25);
      }
    }

    // Rear arched twin blast-furnace wall (clean dark upper zone for HUD!)
    addBox(group, 3.6, 2.75, 0.36, brick, 0, 1.375, -1.72);
    addBox(group, 3.7, 0.18, 0.48, darkBrick, 0, 2.68, -1.68);
    // Brick pilasters dividing the furnace bays
    for (const px of [-1.42, -0.58, 0.58, 1.42]) {
      addBox(group, 0.22, 2.72, 0.46, darkBrick, px, 1.36, -1.62);
      addBox(group, 0.28, 0.08, 0.5, brass, px, 1.72, -1.59);
    }

    // Two glowing arched blast-furnace mouths flanking left & right
    const cores: THREE.MeshStandardMaterial[] = [];
    for (const fx of [-1.0, 1.0]) {
      const core = emberMat.clone();
      cores.push(core);
      // Hearth surround
      addBox(group, 0.62, 1.08, 0.24, darkBrick, fx, 0.82, -1.5);
      addBox(group, 0.52, 0.14, 0.28, iron, fx, 1.38, -1.48);
      // Glowing molten opening
      addBox(group, 0.42, 0.54, 0.08, core, fx, 1.04, -1.39);
      // Arch top rim + iron grate bars
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.04, 8, 16, Math.PI), iron);
      arch.position.set(fx, 1.3, -1.38);
      group.add(arch);
      for (const bx of [-0.12, 0, 0.12]) {
        addBox(group, 0.024, 0.56, 0.04, iron, fx + bx, 1.04, -1.35);
      }
      // Tall flue chimney pipe rising to ceiling
      addCyl(group, 0.15, 0.19, 1.3, 12, iron, fx, 2.15, -1.52);
      addCyl(group, 0.175, 0.175, 0.06, 12, brass, fx, 1.88, -1.52);
    }

    // Overhead riveted steel bridge crane beam + suspended hook (offset clear of HUD)
    addBox(group, 3.3, 0.14, 0.16, iron, 0, 2.52, -0.92);
    addBox(group, 3.3, 0.03, 0.19, brass, 0, 2.46, -0.92);
    addBox(group, 0.22, 0.12, 0.22, brass, -0.92, 2.42, -0.92);
    addCyl(group, 0.014, 0.014, 0.42, 8, iron, -0.92, 2.18, -0.92);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.013, 8, 12, Math.PI * 1.4), brass);
    hook.position.set(-0.92, 1.94, -0.92);
    hook.rotation.z = Math.PI * 0.7;
    group.add(hook);

    // Side raw shard-crystal bin on left pier
    addBox(group, 0.42, 0.68, 0.42, darkBrick, -1.16, 0.34, -0.68);
    const shardGlow = mat('#b8fff6', 0.18, 0.1, '#4ce8dc', 0.85);
    for (let i = 0; i < 4; i++) {
      const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.085 - i * 0.008, 0), shardGlow);
      crystal.position.set(-1.16 + (i - 1.5) * 0.06, 0.78 + (i % 2) * 0.04, -0.68 + (i % 2 - 0.5) * 0.08);
      crystal.rotation.set(i * 0.4, i * 0.7, 0.2);
      group.add(crystal);
    }

    // Lighting: warm roaring kiln glow + crisp cool skylight rim for cyan glass pop
    const hemi = new THREE.HemisphereLight('#d4e4f4', '#382214', 0.95);
    group.add(hemi);
    const kilnL = new THREE.PointLight('#ff8c38', 4.6, 5.2, 1.8);
    kilnL.position.set(-0.85, 1.55, -1.05);
    group.add(kilnL);
    const kilnR = new THREE.PointLight('#ffb066', 3.4, 5.0, 1.8);
    kilnR.position.set(0.85, 1.75, -0.8);
    group.add(kilnR);
    const key = new THREE.DirectionalLight('#d8f2ff', 0.95);
    key.position.set(0.6, 2.6, 1.2);
    group.add(key);

    animators.push((t) => {
      cores.forEach((c, idx) => {
        c.emissiveIntensity = 1.15 + Math.sin(t * 3.1 + idx * 1.7) * 0.28 + Math.sin(t * 7.3) * 0.08;
      });
      kilnL.intensity = 4.3 + Math.sin(t * 4.2) * 0.55;
    });
  } else if (kind === 'armory') {
    buildShell('#1e2228', '#22242a', '#181a1f');
    const stone = mat('#3f444d', 0.85, 0.1);
    const darkStone = mat('#2a2e36', 0.88, 0.1);
    const timber = mat('#5c3e26', 0.74, 0.08);
    const steel = mat('#7a828e', 0.34, 0.84);
    const iron = mat('#2f333a', 0.45, 0.8);
    const brass = mat('#c89c52', 0.3, 0.82);

    buildBench(timber, iron, brass);

    // Rear courtyard smithy wall + dark upper alcove framing HUD
    addBox(group, 3.8, 2.8, 0.28, darkStone, 0, 1.4, -1.78);
    addBox(group, 3.8, 0.16, 0.42, stone, 0, 2.55, -1.68);

    // Flanking stone colonnade pillars supporting pitched standing-seam rafters
    for (const px of [-1.25, 1.25]) {
      for (const pz of [-1.42, -0.35]) {
        addBox(group, 0.22, 2.55, 0.22, stone, px, 1.275, pz);
        addBox(group, 0.28, 0.12, 0.28, darkStone, px, 0.06, pz);
        addBox(group, 0.28, 0.1, 0.28, brass, px, 2.38, pz);
      }
      // Side beam running front-to-back
      addBox(group, 0.16, 0.16, 1.55, iron, px, 2.5, -0.88);
    }
    // Pitched rafters arching overhead
    for (const rz of [-1.38, -0.88, -0.38]) {
      addBox(group, 1.42, 0.09, 0.1, iron, -0.62, 2.68, rz, 0, 0, 0.26);
      addBox(group, 1.42, 0.09, 0.1, iron, 0.62, 2.68, rz, 0, 0, -0.26);
    }

    // Rear-left open forge ember hearth
    addBox(group, 0.72, 1.0, 0.46, stone, -0.92, 0.5, -1.46);
    const emberMat = mat('#ff8030', 0.25, 0.08, '#ff480a', 1.35);
    addBox(group, 0.52, 0.14, 0.3, emberMat, -0.92, 1.06, -1.44);
    // Forge hood + flue
    addCyl(group, 0.18, 0.42, 0.72, 4, iron, -0.92, 1.88, -1.46, 0, Math.PI / 4, 0);
    addCyl(group, 0.16, 0.18, 0.75, 10, iron, -0.92, 2.52, -1.46);

    // Wall-mounted faceted Glass Shields on left colonnade wall
    const shieldGlass = mat('#b6c8ff', 0.16, 0.16, '#5c8cff', 0.55);
    for (let i = 0; i < 2; i++) {
      const sz = -1.16 + i * 0.42;
      const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.15, 0.025, 6), shieldGlass);
      sh.rotation.z = Math.PI / 2;
      sh.position.set(-1.14, 1.62 - i * 0.06, sz);
      group.add(sh);
      const boss = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), brass);
      boss.position.set(-1.12, 1.62 - i * 0.06, sz);
      group.add(boss);
    }

    // Vertical Glass Lance fitting rack along rear-right colonnade
    addBox(group, 0.62, 0.08, 0.24, timber, 0.94, 0.76, -1.38);
    addBox(group, 0.62, 0.06, 0.2, timber, 0.94, 1.48, -1.38);
    addBox(group, 0.06, 1.56, 0.18, iron, 0.64, 0.78, -1.38);
    addBox(group, 0.06, 1.56, 0.18, iron, 1.24, 0.78, -1.38);
    const lanceGlass = mat('#c2f6ff', 0.12, 0.14, '#44d6ff', 0.85);
    for (let i = 0; i < 4; i++) {
      const lx = 0.74 + i * 0.135;
      addCyl(group, 0.012, 0.015, 1.38, 8, timber, lx, 1.15, -1.38);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.24, 6), lanceGlass);
      tip.position.set(lx, 1.94, -1.38);
      group.add(tip);
      addCyl(group, 0.022, 0.022, 0.04, 8, brass, lx, 1.79, -1.38);
    }

    // Rear-center overhead drop-hammer gantry archway
    addBox(group, 0.14, 1.55, 0.16, iron, -0.34, 1.78, -1.48);
    addBox(group, 0.14, 1.55, 0.16, iron, 0.34, 1.78, -1.48);
    addBox(group, 0.88, 0.16, 0.22, steel, 0, 2.46, -1.48);

    const hemi = new THREE.HemisphereLight('#e4eef8', '#302822', 1.0);
    group.add(hemi);
    const forgeL = new THREE.PointLight('#ff923e', 3.8, 5.0, 1.8);
    forgeL.position.set(-0.85, 1.48, -1.12);
    group.add(forgeL);
    const coolR = new THREE.PointLight('#90dcff', 2.4, 5.0, 1.8);
    coolR.position.set(0.92, 1.85, -0.95);
    group.add(coolR);
    const key = new THREE.DirectionalLight('#fff2e0', 1.05);
    key.position.set(0.4, 2.6, 1.2);
    group.add(key);

    animators.push((t) => {
      emberMat.emissiveIntensity = 1.15 + Math.sin(t * 3.8) * 0.26;
      forgeL.intensity = 3.6 + Math.sin(t * 4.5) * 0.45;
    });
  } else if (kind === 'waystation') {
    buildShell('#1c2028', '#24272d', '#151920');
    const conc = mat('#393e46', 0.88, 0.08);
    const steel = mat('#4e5864', 0.42, 0.78);
    const brass = mat('#c89c52', 0.3, 0.84);
    const yellowStripe = mat('#d6a234', 0.65, 0.12);
    const woodMat = mat('#66482b', 0.76, 0.06);
    const cyanGlass = mat('#b6fff7', 0.15, 0.12, '#40e8d8', 0.85);
    const fluxGlass = mat('#e868c4', 0.18, 0.14, '#c82ea0', 0.52);

    buildBench(conc, steel, brass);

    // Loading bay yellow hazard dock stripes on floor
    for (let i = -3; i <= 3; i++) {
      addBox(group, 0.16, 0.012, 0.08, yellowStripe, i * 0.38, 0.006, -1.04);
    }

    // Rear wall + cantilevered ribbed arched steel awning canopy
    addBox(group, 3.8, 2.8, 0.26, mat('#252b34', 0.9, 0.1), 0, 1.4, -1.78);
    for (const rx of [-1.25, -0.45, 0.45, 1.25]) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.036, 8, 20, Math.PI * 0.52), steel);
      rib.position.set(rx, 1.38, -0.35);
      rib.rotation.y = Math.PI / 2;
      group.add(rib);
    }
    addBox(group, 3.5, 0.08, 1.65, mat('#2c3540', 0.65, 0.45), 0, 2.58, -0.98);

    // Hanging warm depot work lanterns flanking center
    const lanternMat = mat('#ffe8b0', 0.2, 0.05, '#ffbe55', 1.2);
    for (const lx of [-0.95, 0.95]) {
      addCyl(group, 0.012, 0.012, 0.38, 6, steel, lx, 2.38, -0.78);
      addCyl(group, 0.06, 0.08, 0.1, 8, lanternMat, lx, 2.16, -0.78);
      addCyl(group, 0.1, 0.1, 0.025, 8, brass, lx, 2.22, -0.78);
    }

    // Rear-left: X-braced 3-tier industrial cargo shelving loaded with crates
    const shX = -0.98;
    const shZ = -1.42;
    for (const dx of [-0.38, 0.38]) {
      for (const dz of [-0.2, 0.2]) {
        addBox(group, 0.04, 2.0, 0.04, steel, shX + dx, 1.0, shZ + dz);
      }
    }
    for (const sy of [0.55, 1.15, 1.72]) {
      addBox(group, 0.82, 0.04, 0.44, steel, shX, sy, shZ);
      // Crates on each tier
      addBox(group, 0.22, 0.2, 0.22, woodMat, shX - 0.22, sy + 0.12, shZ);
      addBox(group, 0.14, 0.06, 0.14, sy === 1.15 ? fluxGlass : cyanGlass, shX - 0.22, sy + 0.25, shZ);
      addBox(group, 0.22, 0.18, 0.22, woodMat, shX + 0.18, sy + 0.11, shZ);
      addBox(group, 0.14, 0.06, 0.14, sy === 1.72 ? cyanGlass : fluxGlass, shX + 0.18, sy + 0.23, shZ);
    }

    // Rear-right: Pressurized brass-caged Glass Flux Accumulator Tank + conduit pipe
    const tkX = 0.98;
    const tkZ = -1.38;
    addCyl(group, 0.28, 0.31, 0.18, 16, steel, tkX, 0.09, tkZ);
    addCyl(group, 0.22, 0.22, 1.62, 18, fluxGlass, tkX, 1.0, tkZ);
    for (const ry of [0.35, 0.78, 1.22, 1.65]) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.022, 8, 18), brass);
      band.rotation.x = Math.PI / 2;
      band.position.set(tkX, ry, tkZ);
      group.add(band);
    }
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      addCyl(group, 0.014, 0.014, 1.64, 8, brass, tkX + Math.cos(a) * 0.235, 1.0, tkZ + Math.sin(a) * 0.235);
    }
    addCyl(group, 0.26, 0.24, 0.16, 16, steel, tkX, 1.88, tkZ);
    // Overhead brass conduit piping curving across depot roof
    addCyl(group, 0.04, 0.04, 1.95, 10, brass, 0, 2.42, -1.38, 0, 0, Math.PI / 2);
    addCyl(group, 0.04, 0.04, 0.56, 10, brass, tkX, 2.18, tkZ);

    const hemi = new THREE.HemisphereLight('#dce8f4', '#26242a', 1.0);
    group.add(hemi);
    const fluxL = new THREE.PointLight('#ff6cd0', 3.4, 5.2, 1.8);
    fluxL.position.set(0.85, 1.5, -1.0);
    group.add(fluxL);
    const cyanL = new THREE.PointLight('#64f2e8', 2.6, 5.0, 1.8);
    cyanL.position.set(-0.85, 1.65, -0.95);
    group.add(cyanL);
    const key = new THREE.DirectionalLight('#fff0d8', 1.0);
    key.position.set(0.2, 2.6, 1.2);
    group.add(key);

    animators.push((t) => {
      fluxGlass.emissiveIntensity = 0.78 + Math.sin(t * 2.7) * 0.24;
      fluxL.intensity = 3.1 + Math.sin(t * 2.7) * 0.5;
    });
  } else {
    // Prism Spire — Circular crenellated twilight watch-gallery & levitating prism crystal
    buildShell('#131b2b', '#202634', '#0e1626');
    const basalt = mat('#323a4a', 0.84, 0.12);
    const darkBasalt = mat('#232936', 0.88, 0.14);
    const brass = mat('#c8a256', 0.28, 0.86);
    const cyanPrism = mat('#7cefff', 0.16, 0.18, '#1ec4eb', 0.72);
    const innerCore = mat('#e8fdff', 0.1, 0.1, '#6eeaff', 0.92);

    buildBench(darkBasalt, basalt, brass);

    // Subtle glowing starlight horizon ring opening between battlements
    const horizonGlow = new THREE.Mesh(
      new THREE.CylinderGeometry(3.05, 3.05, 1.2, 24, 1, true),
      new THREE.MeshBasicMaterial({ color: '#1b3554', side: THREE.BackSide, transparent: true, opacity: 0.72 }),
    );
    horizonGlow.position.y = 1.65;
    group.add(horizonGlow);

    // Octagonal stone battlements around gallery perimeter
    const segs = 12;
    const rad = 2.05;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const x = Math.sin(a) * rad;
      const z = -Math.cos(a) * rad;
      const wall = addBox(group, 1.06, 0.92, 0.24, basalt, x, 0.46, z, 0, -a, 0);
      wall.castShadow = false;
      // Crenellation merlon on every block
      addBox(group, 0.44, 0.34, 0.26, darkBasalt, x, 1.08, z, 0, -a, 0);
      addBox(group, 0.48, 0.03, 0.28, brass, x, 1.25, z, 0, -a, 0);
    }

    // Symmetrical curved brass parabolic reflector arches framing the Spire crystal cleanly behind bench
    for (const side of [-1, 1]) {
      const arch = new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.032, 8, 24, Math.PI * 0.72), brass);
      arch.position.set(side * 1.18, 1.32, -1.78);
      arch.rotation.set(0, side * -0.35, side * 0.22);
      group.add(arch);
    }

    // Central elevated octagonal Prism Pedestal behind the workbench (z = -1.22)
    addCyl(group, 0.36, 0.44, 0.96, 8, basalt, 0, 0.48, -1.22);
    addCyl(group, 0.4, 0.38, 0.08, 8, brass, 0, 0.98, -1.22);
    addCyl(group, 0.26, 0.34, 0.32, 8, darkBasalt, 0, 1.16, -1.22);
    const haloRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.014, 8, 24), brass);
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.set(0, 1.38, -1.22);
    group.add(haloRing);

    // Levitating rotating faceted Spire Crystal directly aligned with lens laser beams!
    const crystalPivot = new THREE.Group();
    crystalPivot.position.set(0, 1.62, -1.22);
    const crystalOuter = new THREE.Mesh(new THREE.OctahedronGeometry(0.21, 0), cyanPrism);
    crystalOuter.scale.set(0.85, 1.48, 0.85);
    const crystalCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.1, 0), innerCore);
    crystalCore.scale.set(0.8, 1.4, 0.8);
    crystalPivot.add(crystalOuter, crystalCore);
    group.add(crystalPivot);

    // Orbiting fine brass gyroscope ring around crystal
    const gyro = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.012, 8, 28), brass);
    gyro.position.set(0, 1.62, -1.22);
    group.add(gyro);

    const hemi = new THREE.HemisphereLight('#a6d8ff', '#1a2232', 1.0);
    group.add(hemi);
    const prismL = new THREE.PointLight('#44e8ff', 4.4, 5.8, 1.8);
    prismL.position.set(0, 1.68, -1.0);
    group.add(prismL);
    const brassL = new THREE.PointLight('#ffd27a', 2.2, 4.6, 1.8);
    brassL.position.set(-0.8, 1.8, -0.4);
    group.add(brassL);
    const key = new THREE.DirectionalLight('#d8f4ff', 0.95);
    key.position.set(0.5, 2.5, 1.2);
    group.add(key);

    animators.push((t) => {
      crystalPivot.position.y = 1.62 + Math.sin(t * 2.1) * 0.035;
      crystalPivot.rotation.y = t * 0.65;
      gyro.rotation.x = Math.PI * 0.32 + Math.sin(t * 0.8) * 0.25;
      gyro.rotation.y = -t * 0.45;
      prismL.intensity = 4.1 + Math.sin(t * 3.0) * 0.45;
    });
  }

  return {
    group,
    update(elapsed: number) {
      for (const fn of animators) fn(elapsed);
    },
    dispose() {
      const disposedGeos = new Set<THREE.BufferGeometry>();
      const disposedMats = new Set<THREE.Material>();
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (mesh.geometry && !disposedGeos.has(mesh.geometry)) {
          disposedGeos.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m && !m.userData?.shared && !disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      });
      geoCache.clear();
    },
  };
}
