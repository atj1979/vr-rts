import * as THREE from 'three';

/**
 * Procedural stand-ins for training props. A `.glb` at the manifest path
 * replaces the matching id: pass its baked geometry to {@link spawnProp}.
 * Origin is the grab / seat point. Y-up, facing +Z, meters.
 */

const _glass = new Map<string, THREE.MeshStandardMaterial>();

function glass(color: string, emissive: string, opacity = 0.86): THREE.MeshStandardMaterial {
  const key = `${color}|${emissive}|${opacity}`;
  const cached = _glass.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    color,
    emissive,
    emissiveIntensity: 0.55,
    roughness: 0.16,
    metalness: 0.08,
    transparent: opacity < 1,
    opacity,
  });
  mat.userData.shared = true;
  _glass.set(key, mat);
  return mat;
}

function metal(color: string): THREE.MeshStandardMaterial {
  const key = `m|${color}`;
  const cached = _glass.get(key);
  if (cached) return cached;
  const mat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.4,
    metalness: 0.74,
    emissive: '#140e0a',
    emissiveIntensity: 0.2,
  });
  mat.userData.shared = true;
  _glass.set(key, mat);
  return mat;
}

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  return m;
}

export function propTemplate(id: string): THREE.Group {
  const group = new THREE.Group();
  group.name = id;
  const add = (child: THREE.Object3D) => group.add(child);
  switch (id) {
    case 'glass-ingot':
      add(mesh(new THREE.BoxGeometry(0.16, 0.07, 0.08), glass('#f0b15a', '#e39b3a'), 0, 0.02, 0));
      add(mesh(new THREE.BoxGeometry(0.1, 0.02, 0.05), glass('#ffe0a8', '#ffd089', 0.75), 0, 0.06, 0));
      break;
    case 'mold-cradle':
      add(mesh(new THREE.BoxGeometry(0.22, 0.03, 0.14), metal('#6d6256'), 0, -0.02, 0));
      add(mesh(new THREE.BoxGeometry(0.03, 0.08, 0.14), metal('#8a7b68'), -0.09, 0.02, 0));
      add(mesh(new THREE.BoxGeometry(0.03, 0.08, 0.14), metal('#8a7b68'), 0.09, 0.02, 0));
      add(mesh(new THREE.BoxGeometry(0.12, 0.015, 0.08), glass('#7ef0e4', '#3d8f86', 0.55), 0, 0.005, 0));
      break;
    case 'shard-billet':
      add(mesh(new THREE.OctahedronGeometry(0.07, 0), glass('#bffff6', '#7ef0e4'), 0, 0.05, 0));
      add(mesh(new THREE.OctahedronGeometry(0.035, 0), glass('#e8fffc', '#b8fff4', 0.7), 0.04, 0.08, 0.02));
      break;
    case 'furnace-mouth':
      add(mesh(new THREE.BoxGeometry(0.26, 0.18, 0.1), metal('#2a241c'), 0, 0.06, -0.02));
      add(mesh(new THREE.BoxGeometry(0.14, 0.1, 0.04), glass('#ff9a3c', '#ff6a1a', 0.95), 0, 0.07, 0.04));
      break;
    case 'glow-blank':
      add(mesh(new THREE.TorusGeometry(0.055, 0.02, 8, 16), glass('#fff1d2', '#ffb15a'), 0, 0.06, 0));
      add(mesh(new THREE.SphereGeometry(0.03, 8, 6), glass('#ffffff', '#ffd9a0', 0.8), 0, 0.06, 0));
      break;
    case 'quench-trough':
      add(mesh(new THREE.BoxGeometry(0.28, 0.06, 0.14), metal('#3d4a52'), 0, -0.01, 0));
      add(mesh(new THREE.BoxGeometry(0.24, 0.02, 0.1), glass('#8fd8ff', '#3aa0c8', 0.55), 0, 0.02, 0));
      break;
    case 'glass-lance':
      add(mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.34, 6), glass('#d7ecff', '#9ad7ff'), 0, 0.04, 0.02));
      group.children[0].rotation.x = Math.PI / 2;
      add(mesh(new THREE.SphereGeometry(0.025, 8, 6), metal('#c2b49a'), 0, 0.04, -0.16));
      break;
    case 'lance-socket':
      add(mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.03, 8), metal('#8d8474'), 0, 0, 0));
      add(mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 12), glass('#9ad7ff', '#5aa4d4', 0.8), 0, 0.02, 0));
      group.children[1].rotation.x = Math.PI / 2;
      break;
    case 'plate-hammer':
      add(mesh(new THREE.BoxGeometry(0.1, 0.05, 0.06), metal('#d9c7a4'), 0, 0.08, 0));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.16, 6), metal('#6a5340'), 0, 0.02, 0));
      break;
    case 'anvil-plate':
      add(mesh(new THREE.BoxGeometry(0.2, 0.05, 0.12), metal('#4a453e'), 0, -0.01, 0));
      add(mesh(new THREE.BoxGeometry(0.16, 0.015, 0.09), glass('#ffb07a', '#e39b3a', 0.9), 0, 0.025, 0));
      break;
    case 'glass-shield':
      add(mesh(new THREE.BoxGeometry(0.16, 0.2, 0.02), glass('#c9c2ff', '#7d6bff', 0.78), 0, 0.1, 0));
      add(mesh(new THREE.BoxGeometry(0.04, 0.08, 0.03), metal('#cbbd9a'), 0, 0.08, 0.015));
      break;
    case 'temper-blade':
      add(mesh(new THREE.BoxGeometry(0.04, 0.26, 0.015), glass('#ffcf8a', '#e3703a', 0.9), 0, 0.14, 0));
      add(mesh(new THREE.BoxGeometry(0.08, 0.025, 0.03), metal('#c2b49a'), 0, 0.02, 0));
      break;
    case 'oil-bath':
      add(mesh(new THREE.BoxGeometry(0.24, 0.07, 0.16), metal('#2b2622'), 0, -0.01, 0));
      add(mesh(new THREE.BoxGeometry(0.2, 0.02, 0.12), glass('#c49bff', '#6c49b8', 0.65), 0, 0.02, 0));
      break;
    case 'shield-peg':
      add(mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.22, 6), metal('#8a8172'), 0, 0.1, 0));
      add(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.08, 6), metal('#d9c7a4'), 0, 0.16, 0.03));
      group.children[1].rotation.x = Math.PI / 2;
      break;
    case 'courier-crate':
      add(mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), metal('#6b5338'), 0, 0.06, 0));
      add(mesh(new THREE.BoxGeometry(0.1, 0.02, 0.1), glass('#f0c27a', '#e39b3a', 0.85), 0, 0.13, 0));
      break;
    case 'shelf-slot':
      add(mesh(new THREE.BoxGeometry(0.2, 0.025, 0.16), metal('#5c5348'), 0, 0, 0));
      add(mesh(new THREE.BoxGeometry(0.16, 0.008, 0.12), glass('#7ef0e4', '#2f6e66', 0.45), 0, 0.02, 0));
      break;
    case 'shard-crate':
      add(mesh(new THREE.BoxGeometry(0.13, 0.11, 0.13), metal('#3d4f4c'), 0, 0.055, 0));
      add(mesh(new THREE.OctahedronGeometry(0.03, 0), glass('#d8fffb', '#7ef0e4'), 0, 0.12, 0));
      break;
    case 'flux-crate':
      add(mesh(new THREE.BoxGeometry(0.13, 0.11, 0.13), metal('#4a3148'), 0, 0.055, 0));
      add(mesh(new THREE.SphereGeometry(0.03, 8, 6), glass('#ffc2ea', '#ff7ad9', 0.85), 0, 0.12, 0));
      break;
    case 'sort-bin':
      add(mesh(new THREE.BoxGeometry(0.18, 0.04, 0.16), metal('#2c3038'), 0, -0.01, 0));
      add(mesh(new THREE.BoxGeometry(0.02, 0.1, 0.16), metal('#3a404a'), -0.08, 0.04, 0));
      add(mesh(new THREE.BoxGeometry(0.02, 0.1, 0.16), metal('#3a404a'), 0.08, 0.04, 0));
      add(mesh(new THREE.BoxGeometry(0.14, 0.08, 0.02), metal('#3a404a'), 0, 0.04, -0.07));
      add(mesh(new THREE.BoxGeometry(0.1, 0.012, 0.1), glass('#7ef0e4', '#1d6a62', 0.5), 0, 0.02, 0));
      break;
    case 'flux-lever':
      add(mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.2, 6), metal('#d7c4a4'), 0, 0.08, 0));
      add(mesh(new THREE.SphereGeometry(0.035, 8, 6), glass('#ff9adf', '#ff7ad9'), 0, 0.18, 0));
      break;
    case 'valve-stop':
      add(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.04, 10), metal('#3a3344'), 0, 0, 0));
      add(mesh(new THREE.TorusGeometry(0.05, 0.01, 6, 14), glass('#ff7ad9', '#c44b98', 0.85), 0, 0.03, 0));
      group.children[1].rotation.x = Math.PI / 2;
      break;
    default:
      add(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), metal('#9aa3ad')));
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
