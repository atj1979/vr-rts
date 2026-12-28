import * as THREE from 'three';

/**
 * Procedural multi-part glass-and-brass props for all 8 building drills.
 * A `.glb` at the manifest path replaces the matching id when supplied.
 * Origin is the grab / seat point. Y-up, facing +Z, meters.
 */

import { getBrushedMetalPBR, getCrystalFacetPBR, getWoodBarkPBR } from '../render/pbr-surfaces.ts';
import { getBiomeMesoMaps } from '../render/detail-maps.ts';

const _mats = new Map<string, THREE.MeshStandardMaterial>();

function glass(
  color: string,
  emissive: string,
  opacity = 0.9,
  emissiveIntensity = 0.65,
): THREE.MeshStandardMaterial {
  const key = `g|${color}|${emissive}|${opacity}|${emissiveIntensity}`;
  const cached = _mats.get(key);
  if (cached) return cached;
  const crystal = getCrystalFacetPBR();
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity,
    ...(crystal ? { normalMap: crystal.normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: crystal.roughnessMap } : {}),
    roughness: crystal ? 0.42 : 0.14,
    metalness: 0.12,
    transparent: opacity < 1,
    opacity,
  });
  mat.userData.shared = true;
  _mats.set(key, mat);
  return mat;
}

function metal(color: string, roughness = 0.36, metalness = 0.78): THREE.MeshStandardMaterial {
  const key = `m|${color}|${roughness}|${metalness}`;
  const cached = _mats.get(key);
  if (cached) return cached;
  const lc = color.toLowerCase();
  const kind: 'brass' | 'iron' | 'steel' =
    lc.includes('c8') || lc.includes('d4') || lc.includes('b8') ? 'brass' : roughness > 0.4 ? 'iron' : 'steel';
  const pbr = getBrushedMetalPBR(kind);
  const mat = new THREE.MeshStandardMaterial({
    color,
    ...(pbr ? { map: pbr.map, normalMap: pbr.normalMap, normalScale: new THREE.Vector2(0.65, 0.65), roughnessMap: pbr.roughnessMap } : {}),
    roughness: pbr ? Math.min(0.95, roughness + 0.32) : roughness,
    metalness,
    emissive: '#140e08',
    emissiveIntensity: 0.18,
  });
  mat.userData.shared = true;
  _mats.set(key, mat);
  return mat;
}

function wood(color = '#634129'): THREE.MeshStandardMaterial {
  const key = `w|${color}`;
  const cached = _mats.get(key);
  if (cached) return cached;
  const pbr = getWoodBarkPBR('grip');
  const mat = new THREE.MeshStandardMaterial({
    color,
    ...(pbr ? { map: pbr.map, normalMap: pbr.normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughnessMap: pbr.roughnessMap } : {}),
    roughness: pbr ? 0.92 : 0.78,
    metalness: 0.05,
  });
  mat.userData.shared = true;
  _mats.set(key, mat);
  return mat;
}

function stone(color = '#3b3c42'): THREE.MeshStandardMaterial {
  const key = `s|${color}`;
  const cached = _mats.get(key);
  if (cached) return cached;
  const meso = typeof document !== 'undefined' ? getBiomeMesoMaps('quarry') : null;
  const mat = new THREE.MeshStandardMaterial({
    color,
    ...(meso ? { normalMap: meso.normal, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: meso.roughness } : {}),
    roughness: meso ? 0.96 : 0.88,
    metalness: 0.08,
  });
  mat.userData.shared = true;
  _mats.set(key, mat);
  return mat;
}

function mesh(
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  return m;
}

export function propTemplate(id: string): THREE.Group {
  const group = new THREE.Group();
  group.name = id;
  const add = (child: THREE.Object3D) => group.add(child);
  const brass = metal('#c89c52', 0.28, 0.85);
  const darkIron = metal('#33363d', 0.48, 0.78);
  const warmIron = metal('#4c453e', 0.44, 0.72);
  const lightSteel = metal('#8e949d', 0.32, 0.82);

  switch (id) {
    /* ─── FOUNDRY: Shape Glass Cylinders ───────────────────────── */
    case 'molten-gather': {
      // Brass blowpipe rod + wooden grip + glowing malleable glass bulb
      add(mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.24, 10), brass, 0, -0.02, 0));
      add(mesh(new THREE.CylinderGeometry(0.016, 0.015, 0.075, 10), wood('#59361f'), 0, -0.11, 0));
      add(mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.022, 10), darkIron, 0, 0.095, 0));
      // Clone material so `kiln` mode can smoothly shift orange -> glowing cyan
      const blobMat = new THREE.MeshStandardMaterial({
        color: '#ffba52',
        emissive: '#ff701c',
        emissiveIntensity: 1.05,
        roughness: 0.14,
        metalness: 0.1,
        transparent: true,
        opacity: 0.94,
      });
      const blob = mesh(new THREE.SphereGeometry(0.044, 16, 12), blobMat, 0, 0.13, 0);
      blob.userData.glowBlob = true;
      blob.name = 'glow-blob';
      add(blob);
      // Inner hot core visible while blowing
      const coreMat = new THREE.MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.65 });
      const core = mesh(new THREE.SphereGeometry(0.022, 10, 8), coreMat, 0, 0.13, 0);
      core.userData.glowCore = true;
      core.name = 'glow-core';
      add(core);
      break;
    }

    case 'cylinder-mold': {
      // Revolving open-top cast-iron & brass cylinder-forming mold
      add(mesh(new THREE.CylinderGeometry(0.125, 0.135, 0.03, 18), darkIron, 0, -0.065, 0));
      const spinner = new THREE.Group();
      spinner.name = 'mold-spinner';
      spinner.userData.spinner = true;
      spinner.add(mesh(new THREE.TorusGeometry(0.095, 0.014, 10, 22), brass, 0, -0.04, 0, Math.PI / 2));
      spinner.add(mesh(new THREE.TorusGeometry(0.095, 0.012, 10, 22), brass, 0, 0.04, 0, Math.PI / 2));
      spinner.add(mesh(new THREE.TorusGeometry(0.095, 0.013, 10, 22), warmIron, 0, 0.11, 0, Math.PI / 2));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        spinner.add(
          mesh(new THREE.BoxGeometry(0.018, 0.17, 0.022), darkIron, Math.cos(a) * 0.095, 0.035, Math.sin(a) * 0.095, 0, -a, 0),
        );
      }
      // Subtle glowing orange liner inside mold
      spinner.add(
        mesh(
          new THREE.CylinderGeometry(0.08, 0.08, 0.15, 16, 1, true),
          new THREE.MeshStandardMaterial({
            color: '#ff9640',
            emissive: '#ff5d14',
            emissiveIntensity: 0.72,
            transparent: true,
            opacity: 0.34,
            side: THREE.DoubleSide,
          }),
          0,
          0.035,
          0,
        ),
      );
      add(spinner);
      break;
    }

    case 'anneal-rack': {
      // Twin-pillar brass & iron annealing rack holding finished glass cylinders
      add(mesh(new THREE.BoxGeometry(0.24, 0.026, 0.16), darkIron, 0, -0.055, 0));
      add(mesh(new THREE.BoxGeometry(0.022, 0.15, 0.12), warmIron, -0.10, 0.02, 0));
      add(mesh(new THREE.BoxGeometry(0.022, 0.15, 0.12), warmIron, 0.10, 0.02, 0));
      add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), brass, 0, 0.04, -0.04, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.22, 8), brass, 0, 0.04, 0.04, 0, 0, Math.PI / 2));
      // Glowing cyan cradle pad
      add(mesh(new THREE.BoxGeometry(0.16, 0.014, 0.1), glass('#7ef0e4', '#2cb0a4', 0.68, 0.5), 0, -0.038, 0));
      break;
    }

    /* ─── FOUNDRY: Cast & Quench Ingots ────────────────────────── */
    case 'glass-ingot': {
      // Beveled glass bar + glowing molten core (morphs to cyan during quench)
      const bodyMat = new THREE.MeshStandardMaterial({
        color: '#ffba52',
        emissive: '#ff7018',
        emissiveIntensity: 0.95,
        roughness: 0.15,
        metalness: 0.14,
        transparent: true,
        opacity: 0.92,
      });
      const body = mesh(new THREE.BoxGeometry(0.17, 0.058, 0.078), bodyMat, 0, 0.015, 0);
      body.userData.glowBlob = true;
      add(body);
      const capMat = new THREE.MeshStandardMaterial({
        color: '#ffe8b8',
        emissive: '#ffa03c',
        emissiveIntensity: 0.75,
        roughness: 0.12,
        metalness: 0.08,
        transparent: true,
        opacity: 0.85,
      });
      const cap = mesh(new THREE.BoxGeometry(0.12, 0.018, 0.052), capMat, 0, 0.05, 0);
      cap.userData.glowBlob = true;
      add(cap);
      add(mesh(new THREE.BoxGeometry(0.018, 0.068, 0.086), brass, -0.065, 0.015, 0));
      add(mesh(new THREE.BoxGeometry(0.018, 0.068, 0.086), brass, 0.065, 0.015, 0));
      break;
    }

    case 'quench-trough': {
      // Basalt stone quench basin with hollow 4-rail brass rim + shimmering cyan water!
      add(mesh(new THREE.BoxGeometry(0.34, 0.032, 0.22), stone('#353942'), 0, -0.045, 0));
      add(mesh(new THREE.BoxGeometry(0.34, 0.088, 0.026), stone('#3d434d'), 0, 0.0, -0.097));
      add(mesh(new THREE.BoxGeometry(0.34, 0.088, 0.026), stone('#3d434d'), 0, 0.0, 0.097));
      add(mesh(new THREE.BoxGeometry(0.026, 0.088, 0.22), stone('#3d434d'), -0.157, 0.0, 0));
      add(mesh(new THREE.BoxGeometry(0.026, 0.088, 0.22), stone('#3d434d'), 0.157, 0.0, 0));
      // Open perimeter brass rim (leaves top wide open so cyan bath glows brightly!)
      add(mesh(new THREE.BoxGeometry(0.35, 0.014, 0.03), brass, 0, 0.046, -0.097));
      add(mesh(new THREE.BoxGeometry(0.35, 0.014, 0.03), brass, 0, 0.046, 0.097));
      add(mesh(new THREE.BoxGeometry(0.03, 0.014, 0.22), brass, -0.157, 0.046, 0));
      add(mesh(new THREE.BoxGeometry(0.03, 0.014, 0.22), brass, 0.157, 0.046, 0));
      // Bright recessed glowing quench water surface
      add(mesh(new THREE.BoxGeometry(0.285, 0.044, 0.165), glass('#4ef0ff', '#1ac4e8', 0.88, 0.85), 0, 0.016, 0));
      // Copper cooling manifold stubs on rear
      add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 8), brass, -0.09, 0.075, -0.105));
      add(mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.12, 8), brass, 0.09, 0.075, -0.105));
      break;
    }

    case 'cooling-rail': {
      // Elevated twin-rail brass drying rack supported on sturdy base column down to bench
      add(mesh(new THREE.BoxGeometry(0.24, 0.018, 0.14), darkIron, 0, -0.055, 0));
      add(mesh(new THREE.CylinderGeometry(0.022, 0.032, 0.24, 10), darkIron, 0, -0.18, 0));
      add(mesh(new THREE.BoxGeometry(0.22, 0.022, 0.14), brass, 0, -0.295, 0));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.11, 8), brass, -0.10, -0.005, -0.05));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.11, 8), brass, 0.10, -0.005, -0.05));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.11, 8), brass, -0.10, -0.005, 0.05));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.11, 8), brass, 0.10, -0.005, 0.05));
      add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.25, 10), lightSteel, 0, 0.042, -0.045, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.25, 10), lightSteel, 0, 0.042, 0.045, 0, 0, Math.PI / 2));
      add(mesh(new THREE.BoxGeometry(0.18, 0.008, 0.09), glass('#7ef0e4', '#39b0a8', 0.55, 0.5), 0, -0.042, 0));
      break;
    }

    /* ─── ARMORY: Assemble Glass Lance ─────────────────────────── */
    case 'lance-jig': {
      // Heavy iron-and-brass workbench cradle with 3 notched saddles
      add(mesh(new THREE.BoxGeometry(0.56, 0.032, 0.16), darkIron, 0, -0.045, 0));
      add(mesh(new THREE.BoxGeometry(0.58, 0.012, 0.018), brass, 0, -0.025, 0.072));
      add(mesh(new THREE.BoxGeometry(0.58, 0.012, 0.018), brass, 0, -0.025, -0.072));
      for (const sx of [-0.18, 0.0, 0.18]) {
        add(mesh(new THREE.BoxGeometry(0.032, 0.068, 0.11), warmIron, sx, -0.002, 0));
        add(mesh(new THREE.TorusGeometry(0.028, 0.006, 6, 12, Math.PI), brass, sx, 0.032, 0, 0, Math.PI / 2, Math.PI));
      }
      break;
    }

    case 'lance-shaft': {
      // Tapered walnut haft with brass ferrule & pommel ring
      add(mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.24, 10), wood('#6c4427'), 0, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.024, 10), brass, -0.06, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.024, 10), brass, 0.06, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.SphereGeometry(0.024, 10, 8), brass, -0.125, 0, 0));
      break;
    }

    case 'lance-collar': {
      // Sculpted ornate bronze cross-guard / locking collar
      add(mesh(new THREE.TorusGeometry(0.034, 0.01, 10, 16), brass, 0, 0, 0, 0, Math.PI / 2, 0));
      add(mesh(new THREE.BoxGeometry(0.026, 0.11, 0.026), brass, 0, 0, 0));
      add(mesh(new THREE.OctahedronGeometry(0.02, 0), glass('#9be7ff', '#3ca6e8', 0.88, 0.72), 0, 0.056, 0));
      add(mesh(new THREE.OctahedronGeometry(0.02, 0), glass('#9be7ff', '#3ca6e8', 0.88, 0.72), 0, -0.056, 0));
      break;
    }

    case 'lance-tip': {
      // Faceted glowing cyan crystal spearhead with brass socket ferrule
      add(mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.048, 10), brass, -0.075, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.ConeGeometry(0.032, 0.18, 6), glass('#b8f6ff', '#45d4ff', 0.92, 0.9), 0.03, 0, 0, 0, 0, -Math.PI / 2));
      add(mesh(new THREE.ConeGeometry(0.018, 0.12, 4), glass('#ffffff', '#94eeff', 0.85, 0.8), 0.045, 0, 0, 0, Math.PI / 4, -Math.PI / 2));
      break;
    }

    /* ─── ARMORY: Forge Armor Plates ───────────────────────────── */
    case 'horned-anvil': {
      // Bench-mounted blacksmith anvil with tapered horn resting flush on y = 0
      add(mesh(new THREE.BoxGeometry(0.32, 0.032, 0.17), darkIron, 0.01, 0.016, 0));
      add(mesh(new THREE.BoxGeometry(0.20, 0.068, 0.12), darkIron, 0.01, 0.066, 0));
      add(mesh(new THREE.BoxGeometry(0.38, 0.046, 0.165), warmIron, 0.02, 0.116, 0));
      // Tapered forging horn clearly visible pointing left
      add(mesh(new THREE.ConeGeometry(0.046, 0.18, 10), warmIron, -0.22, 0.116, 0, 0, 0, Math.PI / 2));
      // Polished steel face cap
      add(mesh(new THREE.BoxGeometry(0.36, 0.012, 0.15), lightSteel, 0.02, 0.142, 0));
      break;
    }

    case 'plate-hammer': {
      // Stout wood-and-brass smithing hammer with double-beveled iron head
      add(mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.24, 10), wood('#6b462a'), 0, -0.04, 0));
      add(mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.025, 10), brass, 0, 0.075, 0));
      add(mesh(new THREE.BoxGeometry(0.125, 0.058, 0.064), lightSteel, 0, 0.11, 0));
      add(mesh(new THREE.BoxGeometry(0.024, 0.064, 0.07), brass, -0.055, 0.11, 0));
      add(mesh(new THREE.BoxGeometry(0.024, 0.064, 0.07), brass, 0.055, 0.11, 0));
      break;
    }

    case 'anvil-plate': {
      // Curved laminated steel-and-glass bastion armor plate with hot glowing core
      add(mesh(new THREE.BoxGeometry(0.16, 0.022, 0.11), darkIron, 0, -0.008, 0));
      const plateMat = new THREE.MeshStandardMaterial({
        color: '#ff9b48',
        emissive: '#ff5216',
        emissiveIntensity: 0.92,
        roughness: 0.26,
        metalness: 0.45,
      });
      const plate = mesh(new THREE.BoxGeometry(0.135, 0.02, 0.088), plateMat, 0, 0.014, 0);
      plate.userData.hotPlate = true;
      plate.name = 'hot-plate';
      add(plate);
      add(mesh(new THREE.BoxGeometry(0.15, 0.01, 0.014), brass, 0, 0.022, 0.046));
      add(mesh(new THREE.BoxGeometry(0.15, 0.01, 0.014), brass, 0, 0.022, -0.046));
      break;
    }

    /* ─── WAYSTATION: Sort Glass & Flux Cargo ──────────────────── */
    case 'shard-crate': {
      // Slatted oak-and-brass crate visibly loaded with glowing cyan Shardglass crystals
      add(mesh(new THREE.BoxGeometry(0.135, 0.082, 0.135), wood('#4d6864'), 0, 0.042, 0));
      add(mesh(new THREE.BoxGeometry(0.144, 0.014, 0.144), brass, 0, 0.008, 0));
      add(mesh(new THREE.BoxGeometry(0.144, 0.014, 0.144), brass, 0, 0.078, 0));
      add(mesh(new THREE.OctahedronGeometry(0.036, 0), glass('#c8fff9', '#3ce8dc', 0.94, 0.85), 0, 0.114, 0));
      add(mesh(new THREE.OctahedronGeometry(0.022, 0), glass('#ffffff', '#7cf4ea', 0.85, 0.72), 0.036, 0.10, 0.024, 0.3, 0.5, -0.2));
      add(mesh(new THREE.OctahedronGeometry(0.02, 0), glass('#9ef8f0', '#38d8cc', 0.85, 0.72), -0.034, 0.10, -0.02, -0.2, 0.2, 0.35));
      break;
    }

    case 'flux-crate': {
      // Caged brass containment crate housing a glowing magenta Fluxwell orb
      add(mesh(new THREE.BoxGeometry(0.135, 0.082, 0.135), wood('#6c4266'), 0, 0.042, 0));
      add(mesh(new THREE.BoxGeometry(0.144, 0.014, 0.144), brass, 0, 0.008, 0));
      add(mesh(new THREE.BoxGeometry(0.144, 0.014, 0.144), brass, 0, 0.078, 0));
      add(mesh(new THREE.SphereGeometry(0.036, 12, 10), glass('#ffc4ee', '#ee48bc', 0.92, 0.8), 0, 0.114, 0));
      add(mesh(new THREE.TorusGeometry(0.042, 0.006, 6, 16), brass, 0, 0.114, 0, Math.PI / 3, 0.3, 0));
      break;
    }

    case 'sort-bin': {
      // Open-mouthed industrial sorting hopper chute with flared front lip & arch sign
      add(mesh(new THREE.BoxGeometry(0.22, 0.024, 0.19), darkIron, 0, -0.04, 0));
      add(mesh(new THREE.BoxGeometry(0.024, 0.13, 0.19), warmIron, -0.10, 0.025, 0));
      add(mesh(new THREE.BoxGeometry(0.024, 0.13, 0.19), warmIron, 0.10, 0.025, 0));
      add(mesh(new THREE.BoxGeometry(0.20, 0.13, 0.024), warmIron, 0, 0.025, -0.084));
      // Flared angled front lip
      add(mesh(new THREE.BoxGeometry(0.22, 0.06, 0.02), brass, 0, -0.008, 0.092, 0.35, 0, 0));
      // Arch sign bar overhead
      add(mesh(new THREE.BoxGeometry(0.018, 0.16, 0.018), brass, -0.095, 0.145, -0.065));
      add(mesh(new THREE.BoxGeometry(0.018, 0.16, 0.018), brass, 0.095, 0.145, -0.065));
      add(mesh(new THREE.BoxGeometry(0.21, 0.032, 0.022), darkIron, 0, 0.22, -0.065));
      const padMat = new THREE.MeshBasicMaterial({ color: '#7ef0e4', transparent: true, opacity: 0.65 });
      const pad = mesh(new THREE.BoxGeometry(0.16, 0.012, 0.13), padMat, 0, -0.022, 0.005);
      pad.name = 'bin-tint';
      add(pad);
      break;
    }

    /* ─── WAYSTATION: Prime Flux Manifold ──────────────────────── */
    case 'flux-lever': {
      // Chunky T-handle brass grip with glowing magenta pressure cap
      add(mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.15, 10), wood('#472c3d'), 0, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 10), brass, -0.072, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.024, 10), brass, 0.072, 0, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.SphereGeometry(0.032, 12, 10), glass('#ffc4ee', '#ff5cc8', 0.92, 0.9), 0, 0, 0));
      break;
    }

    case 'valve-stop': {
      // Brass pressure stop ring with indicator jewel
      add(mesh(new THREE.CylinderGeometry(0.056, 0.064, 0.026, 12), darkIron, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.TorusGeometry(0.052, 0.011, 8, 16), brass, 0, 0, 0.01));
      add(mesh(new THREE.SphereGeometry(0.02, 10, 8), glass('#ffc4ee', '#ff5cc8', 0.92, 0.8), 0, 0, 0.018));
      break;
    }

    /* ─── PRISM SPIRE: Focus Mirror Lenses ─────────────────────── */
    case 'prism-lens': {
      // Octagonal brass mirror frame holding gleaming angled cyan crystal lens
      add(mesh(new THREE.TorusGeometry(0.068, 0.014, 8, 8), brass, 0, 0.04, 0));
      add(mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.018, 8), glass('#d2faff', '#48e6ff', 0.82, 0.88), 0, 0.04, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.06, 8), brass, 0, -0.028, 0));
      add(mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.016, 8), darkIron, 0, -0.055, 0));
      break;
    }

    case 'lens-mount': {
      // Tripod brass optical gimbal ring with alignment notches
      add(mesh(new THREE.CylinderGeometry(0.065, 0.078, 0.022, 8), darkIron, 0, -0.04, 0));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        add(mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.065, 6), brass, Math.cos(a) * 0.048, -0.006, Math.sin(a) * 0.048, Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35));
      }
      add(mesh(new THREE.TorusGeometry(0.078, 0.009, 8, 16), brass, 0, 0.035, 0));
      add(mesh(new THREE.SphereGeometry(0.014, 8, 6), glass('#9af8ff', '#48dcff', 0.85, 0.7), 0, 0.115, 0));
      break;
    }

    /* ─── PRISM SPIRE: Load Condenser Cells ────────────────────── */
    case 'condenser-cell': {
      // Ribbed glowing cyan crystal capacitor battery with brass electrode caps
      add(mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.145, 12), glass('#c0faff', '#3ce2ff', 0.92, 0.9), 0, 0.04, 0));
      add(mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.022, 12), brass, 0, 0.11, 0));
      add(mesh(new THREE.CylinderGeometry(0.049, 0.049, 0.022, 12), brass, 0, -0.03, 0));
      add(mesh(new THREE.TorusGeometry(0.046, 0.006, 6, 14), lightSteel, 0, 0.04, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.025, 8), lightSteel, 0, 0.132, 0));
      break;
    }

    case 'condenser-cradle': {
      // Curved brass capacitor dock with twin contact prongs and glowing conduit base
      add(mesh(new THREE.CylinderGeometry(0.074, 0.088, 0.036, 10), darkIron, 0, -0.025, 0));
      add(mesh(new THREE.TorusGeometry(0.06, 0.01, 8, 16), brass, 0, 0.002, 0, Math.PI / 2));
      add(mesh(new THREE.BoxGeometry(0.016, 0.09, 0.016), brass, -0.064, 0.035, 0));
      add(mesh(new THREE.BoxGeometry(0.016, 0.09, 0.016), brass, 0.064, 0.035, 0));
      add(mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.012, 10), glass('#7ef0e4', '#26b8d4', 0.6, 0.55), 0, -0.004, 0));
      break;
    }

    case 'field-cutter': {
      // Frontier machete: wrapped grip, brass cross-guard, heavy curved steel blade + bright edge
      add(mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.11, 8), wood('#4d3320'), 0, 0, -0.08, Math.PI / 2));
      add(mesh(new THREE.BoxGeometry(0.056, 0.018, 0.016), brass, 0, 0, -0.02));
      add(mesh(new THREE.BoxGeometry(0.008, 0.036, 0.18), metal('#9ca8b8', 0.28, 0.85), 0, 0.004, 0.075, -0.05));
      add(mesh(new THREE.BoxGeometry(0.005, 0.012, 0.175), glass('#e2f6ff', '#8ee6ff', 0.75, 0.6), 0, -0.015, 0.075, -0.05));
      break;
    }

    case 'field-charge': {
      // Blocky satchel charge brick with brass straps and blinking amber/red beacon
      add(mesh(new THREE.BoxGeometry(0.09, 0.045, 0.065), darkIron, 0, 0, 0));
      add(mesh(new THREE.BoxGeometry(0.094, 0.05, 0.012), brass, 0, 0, -0.016));
      add(mesh(new THREE.BoxGeometry(0.094, 0.05, 0.012), brass, 0, 0, 0.016));
      add(mesh(new THREE.SphereGeometry(0.014, 8, 6), glass('#ff6a3d', '#ff3d1a', 0.95, 1.35), 0, 0.03, 0));
      break;
    }

    case 'field-scoop': {
      // Short excavation trowel/scoop with brass collar
      add(mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.12, 8), wood(), 0, 0.01, -0.05, Math.PI / 2.2));
      add(mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.024, 8), brass, 0, 0.002, 0.005, Math.PI / 2));
      add(mesh(new THREE.BoxGeometry(0.088, 0.014, 0.1), metal('#7c8694', 0.36, 0.72), 0, -0.012, 0.065, 0.18));
      break;
    }

    case 'field-collar': {
      // Flanged valve clamp ring with brass tightening lugs
      add(mesh(new THREE.TorusGeometry(0.068, 0.018, 8, 18), brass, 0, 0, 0, Math.PI / 2));
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        add(mesh(new THREE.BoxGeometry(0.022, 0.044, 0.022), darkIron, Math.cos(a) * 0.082, 0, Math.sin(a) * 0.082));
      }
      break;
    }

    case 'field-mallet': {
      // Heavy industrial seismic mallet head + braced handle
      add(mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.24, 8), wood(), 0, -0.05, 0));
      add(mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.13, 10), darkIron, 0, 0.075, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.018, 10), brass, -0.058, 0.075, 0, 0, 0, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.018, 10), brass, 0.058, 0.075, 0, 0, 0, Math.PI / 2));
      break;
    }

    case 'field-torch': {
      // Angled thermal torch / welder wand with glowing nozzle tip
      add(mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.14, 8), darkIron, 0, -0.01, -0.04, Math.PI / 2));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.08, 8), brass, 0, 0.012, 0.055, Math.PI / 2.6));
      add(mesh(new THREE.SphereGeometry(0.016, 8, 6), glass('#ffbe66', '#ff7a2a', 0.92, 1.3), 0, 0.028, 0.095));
      break;
    }

    case 'field-welder': {
      // Stick arc welder stinger: orange insulated grip, copper clamp jaw, gray flux rod + bright arc tip
      add(mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.12, 8), metal('#e86a24', 0.55, 0.2), 0, -0.01, -0.06, Math.PI / 2));
      add(mesh(new THREE.BoxGeometry(0.032, 0.026, 0.052), brass, 0, 0.008, 0.02));
      add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), metal('#8c96a2', 0.68, 0.35), 0, -0.012, 0.095, Math.PI / 2.4));
      add(mesh(new THREE.SphereGeometry(0.015, 8, 6), glass('#d8f8ff', '#58dcff', 1.0, 1.5), 0, -0.032, 0.172));
      break;
    }

    case 'field-lead': {
      // Splice jumper lead: glowing cyan connector plug + brass collar + short cable tail
      add(mesh(new THREE.SphereGeometry(0.036, 10, 8), glass('#7ef0e4', '#28e0d0', 0.95, 1.25), 0, 0, 0.03));
      add(mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.038, 10), brass, 0, 0, -0.015, Math.PI / 2));
      const cableCurve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0, -0.03),
        new THREE.Vector3(-0.045, -0.02, -0.085),
        new THREE.Vector3(-0.08, -0.05, -0.14),
      );
      add(mesh(new THREE.TubeGeometry(cableCurve, 8, 0.01, 6, false), darkIron));
      break;
    }

    default:
      add(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), warmIron));
      break;
  }
  return group;
}

/** Prefer a baked glTF when the registry loaded one. The geometry is shared — do not dispose it. */
export function spawnProp(id: string, baked: THREE.BufferGeometry | null): THREE.Group {
  if (!baked) return propTemplate(id);
  const group = new THREE.Group();
  group.name = id;
  const mat = new THREE.MeshStandardMaterial({
    color: '#f4efe4',
    roughness: 0.38,
    metalness: 0.32,
    emissive: '#3a2a18',
    emissiveIntensity: 0.18,
  });
  const body = new THREE.Mesh(baked, mat);
  body.userData.sharedGeometry = true;
  group.add(body);
  return group;
}

export function disposeTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (!mesh.userData.sharedGeometry) mesh.geometry?.dispose();
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const mat of mats) {
      if (!mat.userData.shared) mat.dispose();
    }
  });
}
