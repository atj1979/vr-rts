/**
 * Prism B — High-detail dual-style (Illustrated & Realistic PBR), animation-ready
 * Three.js Railgun Marksman unit for Shattered Frontier (Pass 3 final sculpted polish).
 */
import * as THREE from 'three';
import {
  type ForgeUnitOptions,
  type ForgeUnitRig,
  type ForgeUnitStyle,
  addMesh,
  createPistonTracker,
  disposeForgeRig,
  extrudePoly,
  makeBevelArmor,
  makeCanvasTex,
  makeFacetedGeo,
  makeGlowTex,
  makeIllustratedPewter,
  makeRealisticEnamelPBR,
  makeRealisticHazardPBR,
  makeRealisticHosePBR,
  makeRealisticSteelPBR,
  mulberry32,
  normalizeBoxUV,
} from '../forge-kit.ts';

export interface PrismBJoints {
  pelvis: THREE.Group;
  waist: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  antenna: THREE.Group;
  backpack: THREE.Group;
  canisterR: THREE.Group;
  canisterL: THREE.Group;
  shoulderR: THREE.Group;
  upperArmR: THREE.Group;
  forearmR: THREE.Group;
  railgunR: THREE.Group;
  railSlide: THREE.Group;
  railCore: THREE.Group;
  shoulderL: THREE.Group;
  upperArmL: THREE.Group;
  forearmL: THREE.Group;
  handL: THREE.Group;
  thumbL_base: THREE.Group;
  thumbL_tip: THREE.Group;
  fingerL0_base: THREE.Group;
  fingerL0_tip: THREE.Group;
  fingerL1_base: THREE.Group;
  fingerL1_tip: THREE.Group;
  fingerL2_base: THREE.Group;
  fingerL2_tip: THREE.Group;
  fingerL3_base: THREE.Group;
  fingerL3_tip: THREE.Group;
  thighR: THREE.Group;
  shinR: THREE.Group;
  footR: THREE.Group;
  thighL: THREE.Group;
  shinL: THREE.Group;
  footL: THREE.Group;
  [key: string]: THREE.Object3D;
}

export interface PrismBFxMaterials {
  railCore: THREE.MeshStandardMaterial;
  railPlasma: THREE.MeshStandardMaterial;
  optic: THREE.MeshStandardMaterial;
  canisterCore: THREE.MeshStandardMaterial;
  canisterGlow: THREE.MeshStandardMaterial;
  chestLed: THREE.MeshStandardMaterial;
}

export type PrismBPose = 'turnaround' | 'idle' | 'deploy' | 'reload' | 'attack';
export type PrismBRig = ForgeUnitRig<PrismBJoints>;

/** Exact neutral leg geometry constants shared with animate.ts for grounded 2-bone IK. */
export const PRISM_B_LEG_GEOM = {
  hipOffsetY: -0.02,
  hipOffsetX: 0.38,
  hipRest: [0, 0, 0] as readonly [number, number, number],
  kneeRest: [0, -0.46, 0.17] as readonly [number, number, number],
  footRest: [0, -0.94, -0.01] as readonly [number, number, number],
  soleHeight: 0.092,
  halfToeForward: 0.29,
  halfHeelBack: 0.23,
};

/** High-detail weathered desert khaki-ivory enamel with crisp seams, rivets, grime streaks & chips. */
function makeWeatheredArmorTex(
  seed: number,
  topHex: string,
  midHex: string,
  botHex: string,
  grimeStrength = 0.26,
): THREE.Texture | null {
  return makeCanvasTex(512, (ctx, s) => {
    const rand = mulberry32(seed);
    const g = ctx.createLinearGradient(0, 0, 0, s);
    g.addColorStop(0.0, topHex);
    g.addColorStop(0.55, midHex);
    g.addColorStop(1.0, botHex);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    // Subtle dusty ochre & oil patina
    for (let i = 0; i < 200; i++) {
      const r = 16 + rand() * 48;
      const x = rand() * s;
      const y = rand() * s;
      const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      const tone = rand() > 0.45 ? '110,88,58' : '248,240,222';
      rg.addColorStop(0, `rgba(${tone},${0.045 + rand() * 0.045})`);
      rg.addColorStop(1, `rgba(${tone},0)`);
      ctx.fillStyle = rg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Fine vertical oil/rain weathering streaks
    for (let i = 0; i < 26; i++) {
      const x = rand() * s;
      const y = rand() * s * 0.5;
      const len = 40 + rand() * 180;
      const sg = ctx.createLinearGradient(x, y, x, y + len);
      sg.addColorStop(0, `rgba(52,42,28,${0.18 + rand() * 0.14})`);
      sg.addColorStop(1, 'rgba(52,42,28,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(x, y, 2 + rand() * 5, len);
    }

    // Crisp dark sepia inked outer panel border + chamfer light lip
    const inset = 18;
    ctx.strokeStyle = 'rgba(38,28,18,0.82)';
    ctx.lineWidth = 5;
    ctx.strokeRect(inset, inset, s - inset * 2, s - inset * 2);
    ctx.strokeStyle = 'rgba(255,248,230,0.42)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(inset + 5, inset + 5, s - (inset + 5) * 2, s - (inset + 5) * 2);

    // Inner recessed inspection hatch seam & horizontal cross-seam
    ctx.strokeStyle = 'rgba(38,28,18,0.52)';
    ctx.lineWidth = 3;
    ctx.strokeRect(s * 0.16, s * 0.16, s * 0.68, s * 0.68);
    ctx.beginPath();
    ctx.moveTo(s * 0.16, s * 0.66);
    ctx.lineTo(s * 0.84, s * 0.66);
    ctx.stroke();

    // Bolted steel rivets with subtle drop highlight
    const p = inset + 16;
    const pts = [p, s * 0.34, s * 0.66, s - p];
    for (const m of pts) {
      for (const e of [p, s - p]) {
        const list: [number, number][] = [[m, e]];
        if (m !== p && m !== s - p) list.push([e, m]);
        for (const [rx, ry] of list) {
          ctx.fillStyle = 'rgba(28,22,16,0.75)';
          ctx.beginPath(); ctx.arc(rx + 1, ry + 1.5, 5.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#5a5f68';
          ctx.beginPath(); ctx.arc(rx, ry, 5.0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = 'rgba(235,240,248,0.5)';
          ctx.beginPath(); ctx.arc(rx - 1.5, ry - 1.5, 2.0, 0, Math.PI * 2); ctx.fill();
        }
      }
    }

    // Crisp bare-steel paint chips & scratches concentrated along armor edges
    for (let i = 0; i < 180; i++) {
      const onEdge = rand() > 0.16;
      let x = rand() * s;
      let y = rand() * s;
      if (onEdge) {
        const side = Math.floor(rand() * 4);
        if (side === 0) x = inset + rand() * 24;
        else if (side === 1) x = s - inset - rand() * 24;
        else if (side === 2) y = inset + rand() * 24;
        else y = s - inset - rand() * 24;
      }
      ctx.fillStyle = rand() > 0.4 ? 'rgba(66,70,76,0.72)' : 'rgba(176,180,186,0.68)';
      ctx.fillRect(x, y, 3 + rand() * 13, 1.5 + rand() * 5);
    }

    // Bottom dusty grime / oil wash gradient
    const grime = ctx.createLinearGradient(0, s * 0.62, 0, s);
    grime.addColorStop(0, 'rgba(62,48,32,0)');
    grime.addColorStop(1, `rgba(62,48,32,${grimeStrength})`);
    ctx.fillStyle = grime;
    ctx.fillRect(0, s * 0.62, s, s * 0.38);
  });
}

/** Weathered industrial ochre-amber hazard stripes with dark bezel & edge chips. */
function makeWeatheredHazardTex(direction: 'backslash' | 'slash', bars = 4): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const rand = mulberry32(direction === 'backslash' ? 4401 : 4502);
    ctx.fillStyle = '#c99929';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#292622';
    const pitch = s / (bars * 0.62);
    const barW = pitch * 0.48;
    for (let x = -s; x < s * 2; x += pitch) {
      ctx.beginPath();
      if (direction === 'backslash') {
        ctx.moveTo(x, 0); ctx.lineTo(x + barW, 0);
        ctx.lineTo(x + barW + s * 0.85, s); ctx.lineTo(x + s * 0.85, s);
      } else {
        ctx.moveTo(x, s); ctx.lineTo(x + barW, s);
        ctx.lineTo(x + barW + s * 0.85, 0); ctx.lineTo(x + s * 0.85, 0);
      }
      ctx.closePath();
      ctx.fill();
    }
    // Paint scuffs & exposed primer/steel chipping
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = rand() > 0.42 ? 'rgba(130,126,118,0.52)' : 'rgba(54,48,40,0.48)';
      ctx.fillRect(rand() * s, rand() * s, 2 + rand() * 9, 1.5 + rand() * 4.5);
    }
    // Dust wash along lower border
    const grime = ctx.createLinearGradient(0, s * 0.55, 0, s);
    grime.addColorStop(0, 'rgba(48,38,26,0)');
    grime.addColorStop(1, 'rgba(48,38,26,0.28)');
    ctx.fillStyle = grime;
    ctx.fillRect(0, s * 0.55, s, s * 0.45);
    ctx.strokeStyle = 'rgba(28,24,18,0.86)';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, s - 8, s - 8);
  });
}

/** Rich electric cyan-white-to-violet energy core gradient texture. */
function makePlasmaGradientTex(): THREE.Texture | null {
  return makeCanvasTex(256, (ctx, s) => {
    const g = ctx.createLinearGradient(0, 0, s, 0);
    g.addColorStop(0.0, '#6c42f5');
    g.addColorStop(0.24, '#5a94ff');
    g.addColorStop(0.45, '#d6ffff');
    g.addColorStop(0.50, '#ffffff');
    g.addColorStop(0.55, '#d6ffff');
    g.addColorStop(0.76, '#5a94ff');
    g.addColorStop(1.0, '#6c42f5');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Crisp energetic cell bands
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let y = 16; y < s; y += 36) {
      ctx.fillRect(0, y, s, 10);
    }
  });
}

function makeMatSet(style: ForgeUnitStyle, texList: THREE.Texture[]) {
  const track = <T extends THREE.Texture | null>(t: T): T => {
    if (t) texList.push(t);
    return t;
  };
  const trackPBR = (s: {
    map: THREE.Texture | null;
    normalMap: THREE.Texture | null;
    roughnessMap: THREE.Texture | null;
    metalnessMap: THREE.Texture | null;
  }) => {
    track(s.map);
    track(s.normalMap);
    track(s.roughnessMap);
    track(s.metalnessMap);
    return s;
  };

  const plasmaTex = track(makePlasmaGradientTex());

  if (style === 'realistic') {
    const ivoryPBR = trackPBR(makeRealisticEnamelPBR(1101, '#dad1be', '#c7bda8', '#9e927c', '#989ea6'));
    const ivoryDarkPBR = trackPBR(makeRealisticEnamelPBR(1109, '#b8ae9b', '#a29682', '#7c7262', '#828892'));
    const hazSlashPBR = trackPBR(makeRealisticHazardPBR('slash', 4, '#c89828', '#25262a'));
    const hazBackPBR = trackPBR(makeRealisticHazardPBR('backslash', 4, '#c89828', '#25262a'));
    const slateSteelPBR = trackPBR(makeRealisticSteelPBR('#8b929c', false, 1707));
    const darkSlatePBR = trackPBR(makeRealisticSteelPBR('#5e6570', false, 1719));
    const barrelHeatPBR = trackPBR(makeRealisticSteelPBR('#7b8392', true, 1733));
    const hosePBR = trackPBR(makeRealisticHosePBR());

    return {
      armorIvory: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: ivoryPBR.map,
        normalMap: ivoryPBR.normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughnessMap: ivoryPBR.roughnessMap,
        metalnessMap: ivoryPBR.metalnessMap,
        roughness: ivoryPBR.roughnessMap ? 1.0 : 0.78,
        metalness: ivoryPBR.metalnessMap ? 1.0 : 0.08,
        clearcoat: 0.10,
        clearcoatRoughness: 0.62,
        envMapIntensity: 0.85,
      }),
      armorIvoryDark: new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: ivoryDarkPBR.map,
        normalMap: ivoryDarkPBR.normalMap,
        normalScale: new THREE.Vector2(0.90, 0.90),
        roughnessMap: ivoryDarkPBR.roughnessMap,
        metalnessMap: ivoryDarkPBR.metalnessMap,
        roughness: ivoryDarkPBR.roughnessMap ? 1.0 : 0.82,
        metalness: ivoryDarkPBR.metalnessMap ? 1.0 : 0.10,
        envMapIntensity: 0.80,
      }),
      hazardSlash: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: hazSlashPBR.map,
        normalMap: hazSlashPBR.normalMap,
        roughnessMap: hazSlashPBR.roughnessMap,
        metalnessMap: hazSlashPBR.metalnessMap,
        roughness: hazSlashPBR.roughnessMap ? 1.0 : 0.78,
        metalness: hazSlashPBR.metalnessMap ? 1.0 : 0.08,
        envMapIntensity: 0.80,
      }),
      hazardBack: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: hazBackPBR.map,
        normalMap: hazBackPBR.normalMap,
        roughnessMap: hazBackPBR.roughnessMap,
        metalnessMap: hazBackPBR.metalnessMap,
        roughness: hazBackPBR.roughnessMap ? 1.0 : 0.78,
        metalness: hazBackPBR.metalnessMap ? 1.0 : 0.08,
        envMapIntensity: 0.80,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: slateSteelPBR.map,
        normalMap: slateSteelPBR.normalMap,
        roughnessMap: slateSteelPBR.roughnessMap,
        roughness: slateSteelPBR.roughnessMap ? 1.0 : 0.42,
        metalness: 0.86,
        envMapIntensity: 1.05,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: darkSlatePBR.map,
        normalMap: darkSlatePBR.normalMap,
        roughnessMap: darkSlatePBR.roughnessMap,
        roughness: darkSlatePBR.roughnessMap ? 1.0 : 0.48,
        metalness: 0.82,
        envMapIntensity: 0.94,
      }),
      barrelHeat: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: barrelHeatPBR.map,
        normalMap: barrelHeatPBR.normalMap,
        roughnessMap: barrelHeatPBR.roughnessMap,
        roughness: barrelHeatPBR.roughnessMap ? 1.0 : 0.34,
        metalness: 0.92,
        envMapIntensity: 1.15,
      }),
      chromeRod: new THREE.MeshStandardMaterial({
        color: '#cfd6de',
        roughness: 0.18,
        metalness: 0.94,
        envMapIntensity: 1.2,
      }),
      hose: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: hosePBR.map,
        normalMap: hosePBR.normalMap,
        normalScale: new THREE.Vector2(1.5, 1.5),
        roughnessMap: hosePBR.roughnessMap,
        roughness: hosePBR.roughnessMap ? 1.0 : 0.68,
        metalness: 0.16,
        envMapIntensity: 0.65,
      }),
      hoseRib: new THREE.MeshStandardMaterial({
        color: '#4e545d',
        roughness: 0.56,
        metalness: 0.35,
      }),
      cavity: new THREE.MeshStandardMaterial({
        color: '#20242b',
        roughness: 0.88,
        metalness: 0.22,
      }),
      optic: new THREE.MeshStandardMaterial({
        color: '#e0ffff',
        map: track(makeGlowTex('#ffffff', '#2ceeff', '#096d92')),
        emissive: '#1fe8ff',
        emissiveIntensity: 2.35,
        roughness: 0.08,
        metalness: 0.06,
      }),
      chestLed: new THREE.MeshStandardMaterial({
        color: '#d4fcff',
        emissive: '#26e2ff',
        emissiveIntensity: 2.0,
        roughness: 0.12,
        metalness: 0.06,
      }),
      railCore: new THREE.MeshStandardMaterial({
        color: '#ffffff',
        map: plasmaTex,
        emissive: '#78f0ff',
        emissiveIntensity: 2.8,
        roughness: 0.08,
        metalness: 0.02,
      }),
      railPlasma: new THREE.MeshStandardMaterial({
        color: '#8868ff',
        map: plasmaTex,
        emissive: '#6e4cff',
        emissiveIntensity: 2.05,
        roughness: 0.10,
        metalness: 0.02,
        transparent: true,
        opacity: 0.60,
        depthWrite: false,
      }),
      canisterCore: new THREE.MeshStandardMaterial({
        color: '#f0ffff',
        map: plasmaTex,
        emissive: '#4cd8ff',
        emissiveIntensity: 2.45,
        roughness: 0.10,
        metalness: 0.04,
        flatShading: true,
      }),
      canisterGlow: new THREE.MeshPhysicalMaterial({
        color: '#7c5eff',
        emissive: '#734eff',
        emissiveIntensity: 1.55,
        roughness: 0.08,
        metalness: 0.02,
        transparent: true,
        opacity: 0.52,
        flatShading: true,
        depthWrite: false,
      }),
    };
  }

  // Illustrated mode (rich weathered desert khaki-ivory + crisp rivets/chips + vibrant cyan-violet energy)
  const ivoryTex = track(makeWeatheredArmorTex(1101, '#dad1be', '#c7bda8', '#9e927c', 0.30));
  const ivoryDarkTex = track(makeWeatheredArmorTex(1109, '#bcb29f', '#a69b86', '#817663', 0.34));
  const pewterBright = track(makeIllustratedPewter(707, '#bfc4cc'));
  const pewterDark = track(makeIllustratedPewter(719, '#9da3ad'));
  const hazSlashTex = track(makeWeatheredHazardTex('slash', 4));
  const hazBackTex = track(makeWeatheredHazardTex('backslash', 4));

  return {
    armorIvory: new THREE.MeshStandardMaterial({
      color: ivoryTex ? '#f8f5ef' : '#c7bda8',
      map: ivoryTex,
      roughness: 0.82,
      metalness: 0.06,
    }),
    armorIvoryDark: new THREE.MeshStandardMaterial({
      color: ivoryDarkTex ? '#f4f0e8' : '#a29682',
      map: ivoryDarkTex,
      roughness: 0.86,
      metalness: 0.08,
    }),
    hazardSlash: new THREE.MeshStandardMaterial({
      color: '#f2ece0',
      map: hazSlashTex,
      roughness: 0.80,
      metalness: 0.06,
    }),
    hazardBack: new THREE.MeshStandardMaterial({
      color: '#f2ece0',
      map: hazBackTex,
      roughness: 0.80,
      metalness: 0.06,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: pewterBright ? '#8c939d' : '#656d79',
      map: pewterBright,
      roughness: 0.56,
      metalness: 0.24,
    }),
    darkSteel: new THREE.MeshStandardMaterial({
      color: pewterDark ? '#6f757e' : '#4e5660',
      map: pewterDark,
      roughness: 0.62,
      metalness: 0.26,
    }),
    barrelHeat: new THREE.MeshStandardMaterial({
      color: pewterBright ? '#7e8797' : '#5b6474',
      map: pewterBright,
      roughness: 0.50,
      metalness: 0.28,
    }),
    chromeRod: new THREE.MeshStandardMaterial({
      color: '#c4cad2',
      roughness: 0.30,
      metalness: 0.50,
    }),
    hose: new THREE.MeshStandardMaterial({
      color: '#41454d',
      roughness: 0.78,
      metalness: 0.14,
    }),
    hoseRib: new THREE.MeshStandardMaterial({
      color: '#5a5f68',
      roughness: 0.64,
      metalness: 0.26,
    }),
    cavity: new THREE.MeshStandardMaterial({
      color: '#2c3138',
      roughness: 0.88,
      metalness: 0.12,
    }),
    optic: new THREE.MeshStandardMaterial({
      color: '#e2ffff',
      map: track(makeGlowTex('#ffffff', '#2ceeff', '#0c7fa6')),
      emissive: '#22e8ff',
      emissiveIntensity: 2.1,
      roughness: 0.14,
      metalness: 0.04,
    }),
    chestLed: new THREE.MeshStandardMaterial({
      color: '#cefcff',
      emissive: '#22e2ff',
      emissiveIntensity: 1.9,
      roughness: 0.16,
      metalness: 0.04,
    }),
    railCore: new THREE.MeshStandardMaterial({
      color: '#ffffff',
      map: plasmaTex,
      emissive: '#78f2ff',
      emissiveIntensity: 2.65,
      roughness: 0.12,
      metalness: 0.02,
    }),
    railPlasma: new THREE.MeshStandardMaterial({
      color: '#8868ff',
      map: plasmaTex,
      emissive: '#704eff',
      emissiveIntensity: 1.85,
      roughness: 0.14,
      metalness: 0.02,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    }),
    canisterCore: new THREE.MeshStandardMaterial({
      color: '#eeffff',
      map: plasmaTex,
      emissive: '#54dbff',
      emissiveIntensity: 2.25,
      roughness: 0.14,
      metalness: 0.04,
      flatShading: true,
    }),
    canisterGlow: new THREE.MeshStandardMaterial({
      color: '#7c5eff',
      emissive: '#734eff',
      emissiveIntensity: 1.38,
      roughness: 0.14,
      metalness: 0.02,
      transparent: true,
      opacity: 0.48,
      flatShading: true,
      depthWrite: false,
    }),
  };
}

/** Build a corrugated ribbed bellows hose with periodic torus ridges & flanged metal end-collars. */
function addRibbedTube(
  parent: THREE.Object3D,
  pts: [number, number, number][],
  radius: number,
  matCore: THREE.Material,
  matRib: THREE.Material,
  matClamp: THREE.Material,
  ribCount = 14,
): void {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, Math.max(18, ribCount * 2), radius, 10, false);
  const core = new THREE.Mesh(geo, matCore);
  core.castShadow = true;
  core.receiveShadow = true;
  parent.add(core);

  const ribGeo = new THREE.TorusGeometry(radius * 1.02, radius * 0.25, 6, 12);
  const clampGeo = new THREE.CylinderGeometry(radius * 1.38, radius * 1.38, radius * 1.15, 12);
  const up = new THREE.Vector3(0, 1, 0);
  const zAxis = new THREE.Vector3(0, 0, 1);

  for (let i = 1; i < ribCount; i++) {
    const t = i / ribCount;
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const rib = new THREE.Mesh(ribGeo, matRib);
    rib.position.copy(p);
    rib.quaternion.setFromUnitVectors(zAxis, tan);
    rib.castShadow = true;
    parent.add(rib);
  }
  for (const t of [0.02, 0.98]) {
    const p = curve.getPoint(t);
    const tan = curve.getTangent(t).normalize();
    const clamp = new THREE.Mesh(clampGeo, matClamp);
    clamp.position.copy(p);
    clamp.quaternion.setFromUnitVectors(up, tan);
    clamp.castShadow = true;
    parent.add(clamp);
  }
}

function addDrumJoint(
  parent: THREE.Object3D,
  r: number,
  w: number,
  matOuter: THREE.Material,
  matInner: THREE.Material,
  matCap: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): void {
  addMesh(parent, new THREE.CylinderGeometry(r, r, w, 18), matOuter, { x, y, z, rz: Math.PI / 2 });
  addMesh(parent, new THREE.CylinderGeometry(r * 0.78, r * 0.78, w + 0.02, 16), matInner, { x, y, z, rz: Math.PI / 2 });
  addMesh(parent, new THREE.CylinderGeometry(r * 0.42, r * 0.42, w + 0.036, 10), matCap, { x, y, z, rz: Math.PI / 2 });
  for (const s of [-1, 1] as const) {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      addMesh(
        parent,
        new THREE.CylinderGeometry(r * 0.075, r * 0.075, 0.018, 6),
        matCap,
        {
          x: x + s * (w * 0.5 + 0.010),
          y: y + Math.cos(a) * r * 0.60,
          z: z + Math.sin(a) * r * 0.60,
          rz: Math.PI / 2,
        },
      );
    }
  }
}

function makeHexArmorPlate(w: number, h: number, d: number, chamfer = 0.045, bevel = 0.018): THREE.BufferGeometry {
  const hw = w / 2 - bevel;
  const hh = h / 2 - bevel;
  const c = Math.min(chamfer, hw * 0.45, hh * 0.45);
  return normalizeBoxUV(
    extrudePoly(
      [
        [-hw + c, -hh],
        [hw - c, -hh],
        [hw, -hh + c],
        [hw, hh - c],
        [hw - c, hh],
        [-hw + c, hh],
        [-hw, hh - c],
        [-hw, -hh + c],
      ],
      d,
      bevel,
      1,
    ),
  );
}

/** Build a chunky, stout hexagonal Rail Core plasma canister (vivid cyan-white core -> violet glow). */
function buildHexCanister(mats: ReturnType<typeof makeMatSet>): THREE.Group {
  const g = new THREE.Group();
  const hexCapGeo = makeFacetedGeo(new THREE.CylinderGeometry(0.156, 0.156, 0.052, 6));
  const hexBevelGeo = makeFacetedGeo(new THREE.CylinderGeometry(0.130, 0.158, 0.030, 6));
  const hexCollarGeo = makeFacetedGeo(new THREE.CylinderGeometry(0.148, 0.148, 0.026, 6));
  const axialRodGeo = makeFacetedGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.20, 6));
  const coreGeo = makeFacetedGeo(new THREE.CylinderGeometry(0.106, 0.106, 0.19, 6));
  const sheathGeo = makeFacetedGeo(new THREE.CylinderGeometry(0.134, 0.134, 0.20, 6));

  addMesh(g, hexCapGeo, mats.armorIvory, { y: 0.026 });
  addMesh(g, hexCollarGeo, mats.darkSteel, { y: 0.064 });
  // Bright axial white-cyan filament + cyan hex core + vivid electric violet containment shell
  addMesh(g, axialRodGeo, mats.railCore, { y: 0.172, isCrystal: true, cast: false });
  addMesh(g, coreGeo, mats.canisterCore, { y: 0.172, isCrystal: true, cast: false });
  addMesh(g, sheathGeo, mats.canisterGlow, { y: 0.172, isCrystal: true, cast: false });
  for (const ry of [0.125, 0.172, 0.219]) {
    addMesh(g, makeFacetedGeo(new THREE.CylinderGeometry(0.126, 0.126, 0.014, 6)), mats.darkSteel, {
      y: ry,
      isCrystal: true,
      cast: false,
    });
  }
  // 6 sleek dark-slate vertical containment cage ribs
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rx = Math.sin(a) * 0.142;
    const rz = Math.cos(a) * 0.142;
    addMesh(g, new THREE.BoxGeometry(0.022, 0.205, 0.024), mats.darkSteel, { x: rx, y: 0.172, z: rz, ry: a });
  }
  addMesh(g, hexCollarGeo, mats.darkSteel, { y: 0.280 });
  addMesh(g, hexCapGeo, mats.armorIvory, { y: 0.316 });
  addMesh(g, hexBevelGeo, mats.steel, { y: 0.352 });
  addMesh(g, makeFacetedGeo(new THREE.CylinderGeometry(0.080, 0.090, 0.016, 6)), mats.cavity, { y: 0.366 });
  addMesh(g, makeFacetedGeo(new THREE.CylinderGeometry(0.052, 0.052, 0.018, 6)), mats.darkSteel, { y: 0.370 });
  return g;
}

export function buildPrismB(options?: ForgeUnitOptions): PrismBRig {
  const style: ForgeUnitStyle = options?.style ?? 'illustrated';
  const texList: THREE.Texture[] = [];
  const mats = makeMatSet(style, texList);

  const root = new THREE.Group();
  root.name = 'prism_b';

  const pistons = createPistonTracker(root, mats.darkSteel, mats.steel, mats.chromeRod);

  // =========================================================================
  // PELVIS
  // =========================================================================
  const pelvis = new THREE.Group();
  pelvis.name = 'pelvis';
  pelvis.position.set(0, 1.04, 0);
  root.add(pelvis);

  addMesh(pelvis, makeBevelArmor(0.52, 0.24, 0.38, 0.90, 0.024), mats.armorIvory, { y: 0.02, z: 0 });
  addMesh(pelvis, makeBevelArmor(0.28, 0.28, 0.33, 0.72, 0.020), mats.armorIvory, { y: -0.04, z: 0.09 });
  addMesh(pelvis, makeHexArmorPlate(0.15, 0.14, 0.04, 0.02, 0.012), mats.armorIvoryDark, { y: -0.04, z: 0.242 });
  addMesh(pelvis, new THREE.BoxGeometry(0.078, 0.095, 0.026), mats.cavity, { y: -0.04, z: 0.255 });
  for (let i = 0; i < 3; i++) {
    addMesh(pelvis, new THREE.BoxGeometry(0.070, 0.012, 0.020), mats.steel, { y: -0.07 + i * 0.03, z: 0.264 });
  }
  addMesh(pelvis, new THREE.BoxGeometry(0.24, 0.14, 0.27), mats.darkSteel, { y: -0.10, z: 0.01 });
  addMesh(pelvis, new THREE.CylinderGeometry(0.096, 0.096, 0.76, 16), mats.darkSteel, { y: -0.02, z: 0, rz: Math.PI / 2 });
  for (const s of [-1, 1] as const) {
    addMesh(pelvis, makeHexArmorPlate(0.115, 0.20, 0.32, 0.03, 0.016), mats.armorIvoryDark, { x: s * 0.28, y: 0.03, z: 0.0 });
    addDrumJoint(pelvis, 0.13, 0.10, mats.darkSteel, mats.steel, mats.armorIvoryDark, s * 0.32, -0.02, 0);
  }
  // Sculpted rear pelvis armor with central bolted vent notch
  addMesh(pelvis, makeHexArmorPlate(0.40, 0.21, 0.13, 0.038, 0.018), mats.armorIvoryDark, { y: 0.02, z: -0.185 });
  addMesh(pelvis, makeHexArmorPlate(0.16, 0.12, 0.045, 0.022, 0.010), mats.steel, { y: 0.02, z: -0.248 });
  addMesh(pelvis, new THREE.BoxGeometry(0.11, 0.075, 0.024), mats.cavity, { y: 0.02, z: -0.264 });
  for (let i = 0; i < 3; i++) {
    addMesh(pelvis, new THREE.BoxGeometry(0.10, 0.010, 0.018), mats.steel, { y: -0.004 + i * 0.024, z: -0.272 });
  }

  // =========================================================================
  // WAIST (Solid compact armored abdomen)
  // =========================================================================
  const waist = new THREE.Group();
  waist.name = 'waist';
  waist.position.set(0, 0.11, -0.01);
  pelvis.add(waist);

  addMesh(waist, new THREE.CylinderGeometry(0.19, 0.17, 0.18, 12), mats.darkSteel, { y: 0.08 });
  for (const vy of [0.035, 0.085, 0.135]) {
    addMesh(waist, makeHexArmorPlate(0.40, 0.036, 0.31, 0.04, 0.008), mats.steel, { y: vy });
  }
  addMesh(waist, makeBevelArmor(0.28, 0.15, 0.14, 0.85, 0.016), mats.armorIvoryDark, { y: 0.08, z: 0.12 });
  for (const s of [-1, 1] as const) {
    addRibbedTube(
      waist,
      [
        [s * 0.22, 0.00, -0.02],
        [s * 0.24, 0.08, -0.05],
        [s * 0.20, 0.16, -0.01],
      ],
      0.026,
      mats.hose,
      mats.hoseRib,
      mats.steel,
      5,
    );
  }
  const waistAnchorBL = pistons.makeAnchor(pelvis, 0.23, 0.06, -0.14, 0.028);
  const waistAnchorBR = pistons.makeAnchor(pelvis, -0.23, 0.06, -0.14, 0.028);

  // =========================================================================
  // TORSO
  // =========================================================================
  const torso = new THREE.Group();
  torso.name = 'torso';
  torso.position.set(0, 0.15, 0.01);
  waist.add(torso);

  const waistAnchorTL = pistons.makeAnchor(torso, 0.24, 0.07, -0.12, 0.028);
  const waistAnchorTR = pistons.makeAnchor(torso, -0.24, 0.07, -0.12, 0.028);
  pistons.createPiston(waistAnchorBL, waistAnchorTL, 0.032, 0.018);
  pistons.createPiston(waistAnchorBR, waistAnchorTR, 0.032, 0.018);

  addMesh(torso, new THREE.BoxGeometry(0.64, 0.42, 0.48), mats.darkSteel, { y: 0.22, z: -0.02 });
  // Bold sculpted hexagonal forward-canted chest prow
  addMesh(torso, makeBevelArmor(0.66, 0.34, 0.25, 1.10, 0.032), mats.armorIvory, { y: 0.26, z: 0.165, rx: -0.15 });
  addMesh(torso, makeHexArmorPlate(0.38, 0.19, 0.09, 0.045, 0.020), mats.armorIvory, { y: 0.27, z: 0.272, rx: -0.15 });
  addMesh(torso, new THREE.BoxGeometry(0.21, 0.078, 0.032), mats.cavity, { y: 0.24, z: 0.304, rx: -0.15 });
  for (let i = 0; i < 3; i++) {
    addMesh(torso, new THREE.BoxGeometry(0.19, 0.013, 0.024), mats.steel, { y: 0.218 + i * 0.022, z: 0.312, rx: -0.15 });
  }
  addMesh(torso, makeHexArmorPlate(0.58, 0.19, 0.29, 0.048, 0.024), mats.armorIvory, { y: 0.385, z: 0.11, rx: -0.26 });
  addMesh(torso, makeBevelArmor(0.40, 0.17, 0.23, 1.24, 0.020), mats.armorIvoryDark, { y: 0.08, z: 0.155, rx: 0.14 });
  addMesh(torso, new THREE.BoxGeometry(0.24, 0.082, 0.030), mats.cavity, { y: 0.085, z: 0.254, rx: 0.14 });
  for (let i = 0; i < 3; i++) {
    addMesh(torso, new THREE.BoxGeometry(0.22, 0.012, 0.022), mats.steel, { y: 0.064 + i * 0.022, z: 0.264, rx: 0.14 });
  }

  for (const s of [-1, 1] as const) {
    addMesh(torso, makeBevelArmor(0.20, 0.24, 0.45, 0.72, 0.022), mats.armorIvory, {
      x: s * 0.30,
      y: 0.425,
      z: -0.02,
      rz: -s * 0.18,
    });
    // Crisp glowing cyan collar indicator LEDs framed in beveled dark steel
    addMesh(torso, new THREE.BoxGeometry(0.084, 0.070, 0.048), mats.darkSteel, { x: s * 0.26, y: 0.38, z: 0.262, rx: -0.18 });
    addMesh(torso, new THREE.BoxGeometry(0.066, 0.052, 0.032), mats.cavity, { x: s * 0.26, y: 0.38, z: 0.278, rx: -0.18 });
    addMesh(torso, new THREE.BoxGeometry(0.048, 0.038, 0.026), mats.chestLed, {
      x: s * 0.26,
      y: 0.38,
      z: 0.290,
      rx: -0.18,
      isCrystal: true,
      cast: false,
    });
    addMesh(torso, makeHexArmorPlate(0.12, 0.30, 0.36, 0.035, 0.018), mats.armorIvoryDark, { x: s * 0.33, y: 0.20, z: -0.02 });
    addDrumJoint(torso, 0.16, 0.15, mats.darkSteel, mats.steel, mats.armorIvoryDark, s * 0.39, 0.31, -0.01);
  }
  addMesh(torso, new THREE.CylinderGeometry(0.15, 0.17, 0.10, 14), mats.cavity, { y: 0.42, z: 0.03 });
  addMesh(torso, new THREE.CylinderGeometry(0.085, 0.105, 0.12, 12), mats.darkSteel, { y: 0.45, z: 0.03 });

  // =========================================================================
  // HEAD (Low-hunkered sloped wedge hood + bezel-rimmed canonical triple optics)
  // =========================================================================
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.42, 0.06);
  torso.add(head);

  addMesh(head, new THREE.BoxGeometry(0.24, 0.195, 0.26), mats.darkSteel, { y: 0.102, z: -0.01 });
  // Sleek forward-sloping overhanging hood brow
  addMesh(head, makeHexArmorPlate(0.30, 0.085, 0.44, 0.044, 0.020), mats.armorIvory, { y: 0.212, z: 0.025, rx: 0.16 });
  addMesh(head, makeBevelArmor(0.24, 0.060, 0.34, 0.68, 0.016), mats.armorIvory, { y: 0.252, z: -0.03, rx: 0.18 });
  addMesh(head, new THREE.BoxGeometry(0.10, 0.018, 0.16), mats.darkSteel, { y: 0.280, z: -0.07, rx: 0.18 });
  // Hood cheeks + prominent recessed circular ear-drum housings
  for (const s of [-1, 1] as const) {
    addMesh(head, makeHexArmorPlate(0.058, 0.185, 0.35, 0.032, 0.015), mats.armorIvory, { x: s * 0.148, y: 0.12, z: 0.01 });
    addDrumJoint(head, 0.074, 0.062, mats.darkSteel, mats.steel, mats.armorIvoryDark, s * 0.185, 0.118, -0.03);
  }
  addMesh(head, makeHexArmorPlate(0.26, 0.185, 0.11, 0.035, 0.014), mats.armorIvoryDark, { y: 0.118, z: -0.155 });
  addMesh(head, new THREE.BoxGeometry(0.16, 0.072, 0.026), mats.cavity, { y: 0.118, z: -0.206 });
  for (let i = 0; i < 3; i++) {
    addMesh(head, new THREE.BoxGeometry(0.15, 0.010, 0.018), mats.steel, { y: 0.096 + i * 0.022, z: -0.214 });
  }
  addMesh(head, makeHexArmorPlate(0.22, 0.058, 0.25, 0.025, 0.012), mats.armorIvoryDark, { y: 0.014, z: 0.04 });

  // Deep recessed visor cavity
  addMesh(head, new THREE.BoxGeometry(0.23, 0.145, 0.06), mats.cavity, { y: 0.114, z: 0.125 });
  // Canonical hero concept triple-lens cyan cluster:
  // 1 LARGE upper-LEFT (viewer's left = -X, unit RIGHT), 2 smaller lower lenses clustered neatly!
  const addOpticLens = (x: number, y: number, r: number) => {
    addMesh(head, new THREE.CylinderGeometry(r * 1.38, r * 1.44, 0.042, 16), mats.darkSteel, { x, y, z: 0.145, rx: Math.PI / 2 });
    addMesh(head, new THREE.CylinderGeometry(r * 1.16, r * 1.20, 0.046, 16), mats.steel, { x, y, z: 0.152, rx: Math.PI / 2 });
    addMesh(head, new THREE.CylinderGeometry(r, r, 0.042, 16), mats.optic, {
      x,
      y,
      z: 0.160,
      rx: Math.PI / 2,
      isCrystal: true,
      cast: false,
    });
  };
  addOpticLens(-0.042, 0.128, 0.036);
  addOpticLens(0.052, 0.138, 0.020);
  addOpticLens(0.030, 0.082, 0.020);

  // Rangefinder antenna anchored cleanly on rear-LEFT (+X) shoulder/collar ridge to avoid canister tangent!
  const antenna = new THREE.Group();
  antenna.name = 'antenna';
  antenna.position.set(0.145, 0.22, -0.10);
  head.add(antenna);
  addMesh(antenna, new THREE.BoxGeometry(0.066, 0.074, 0.074), mats.darkSteel, { y: 0.02 });
  addMesh(antenna, new THREE.CylinderGeometry(0.020, 0.024, 0.065, 10), mats.steel, { y: 0.075, rx: -0.12 });
  // Slightly thicker tip so silhouette never breaks at studio distance
  addMesh(antenna, new THREE.CylinderGeometry(0.0085, 0.015, 0.40, 8), mats.darkSteel, { y: 0.27, z: -0.026, rx: -0.12 });
  addMesh(antenna, new THREE.CylinderGeometry(0.007, 0.011, 0.19, 8), mats.steel, { x: -0.032, y: 0.145, z: -0.034, rx: -0.20 });

  // =========================================================================
  // BACKPACK (Stout seated V-canisters + bulbous tucked downward-angled reactor pods)
  // =========================================================================
  const backpack = new THREE.Group();
  backpack.name = 'backpack';
  backpack.position.set(0, 0.25, -0.24);
  torso.add(backpack);

  addMesh(backpack, makeBevelArmor(0.50, 0.34, 0.24, 0.86, 0.024), mats.armorIvory, { y: 0.04, z: -0.05 });
  addMesh(backpack, makeHexArmorPlate(0.40, 0.24, 0.10, 0.035, 0.016), mats.armorIvoryDark, { y: 0.04, z: -0.165 });
  addMesh(backpack, new THREE.BoxGeometry(0.22, 0.18, 0.04), mats.cavity, { y: 0.04, z: -0.208 });
  for (let i = 0; i < 6; i++) {
    addMesh(backpack, new THREE.BoxGeometry(0.20, 0.014, 0.024), mats.steel, { y: -0.032 + i * 0.028, z: -0.222 });
  }
  // Compact tapered bulbous armored reactor manifold pods (tucked closer & angled 18 deg downward!)
  for (const s of [-1, 1] as const) {
    const pod = new THREE.Group();
    pod.position.set(s * 0.225, -0.075, -0.065);
    pod.rotation.set(0.32, s * 0.14, 0);
    // Wide tapered shroud housing
    addMesh(pod, new THREE.CylinderGeometry(0.118, 0.095, 0.18, 16), mats.steel, { rx: Math.PI / 2, z: -0.05 });
    addMesh(pod, new THREE.SphereGeometry(0.108, 14, 12), mats.armorIvoryDark, { z: -0.115 });
    addMesh(pod, new THREE.CylinderGeometry(0.082, 0.064, 0.07, 14), mats.darkSteel, { rx: Math.PI / 2, z: -0.165 });
    addMesh(pod, new THREE.CylinderGeometry(0.052, 0.052, 0.04, 12), mats.cavity, { rx: Math.PI / 2, z: -0.190 });
    backpack.add(pod);

    // Heavy beveled cradle collar deeply seating the hexagonal canisters into upper back!
    addMesh(backpack, makeHexArmorPlate(0.22, 0.16, 0.22, 0.035, 0.016), mats.darkSteel, {
      x: s * 0.23,
      y: 0.155,
      z: -0.045,
      rz: -s * 0.42,
      rx: -0.28,
    });
  }

  // Twin STOUT hexagonal Rail Core canisters flared clearly outward in hero V-shape!
  const canisterR = new THREE.Group();
  canisterR.name = 'canisterR';
  canisterR.position.set(-0.235, 0.145, -0.06);
  canisterR.rotation.set(-0.28, 0, 0.42);
  canisterR.add(buildHexCanister(mats));
  backpack.add(canisterR);

  const canisterL = new THREE.Group();
  canisterL.name = 'canisterL';
  canisterL.position.set(0.235, 0.145, -0.06);
  canisterL.rotation.set(-0.28, 0, -0.42);
  canisterL.add(buildHexCanister(mats));
  backpack.add(canisterL);

  // =========================================================================
  // RIGHT ARM (-X) & LONG TWIN-RAIL ELECTROMAGNETIC CANNON
  // =========================================================================
  const shoulderR = new THREE.Group();
  shoulderR.name = 'shoulderR';
  shoulderR.position.set(-0.48, 0.32, 0.0);
  torso.add(shoulderR);

  addMesh(shoulderR, makeBevelArmor(0.29, 0.26, 0.39, 0.76, 0.026), mats.armorIvory, { x: -0.08, y: 0.05, z: 0, rz: 0.28 });
  addMesh(shoulderR, makeHexArmorPlate(0.06, 0.19, 0.28, 0.026, 0.012), mats.armorIvoryDark, { x: -0.208, y: 0.04, z: 0, rz: 0.28 });
  addMesh(shoulderR, makeHexArmorPlate(0.045, 0.155, 0.225, 0.018, 0.008), mats.hazardSlash, { x: -0.226, y: 0.04, z: 0, rz: 0.28 });
  addMesh(shoulderR, makeHexArmorPlate(0.20, 0.046, 0.27, 0.02, 0.008), mats.armorIvoryDark, { x: -0.08, y: 0.186, z: 0, rz: 0.28 });
  addMesh(shoulderR, new THREE.BoxGeometry(0.14, 0.020, 0.06), mats.steel, { x: -0.08, y: 0.208, z: -0.04, rz: 0.28 });

  const upperArmR = new THREE.Group();
  upperArmR.name = 'upperArmR';
  upperArmR.position.set(-0.11, -0.06, 0.0);
  shoulderR.add(upperArmR);

  addMesh(upperArmR, new THREE.BoxGeometry(0.115, 0.28, 0.125), mats.darkSteel, { y: -0.14 });
  addMesh(upperArmR, makeHexArmorPlate(0.195, 0.21, 0.195, 0.03, 0.016), mats.armorIvory, { x: -0.01, y: -0.14, z: 0.01 });
  addDrumJoint(upperArmR, 0.098, 0.17, mats.darkSteel, mats.steel, mats.armorIvoryDark, 0, -0.31, 0);

  const forearmR = new THREE.Group();
  forearmR.name = 'forearmR';
  forearmR.position.set(0, -0.31, 0);
  upperArmR.add(forearmR);

  addMesh(forearmR, new THREE.BoxGeometry(0.12, 0.12, 0.28), mats.darkSteel, { y: -0.03, z: 0.12 });
  addMesh(forearmR, makeBevelArmor(0.195, 0.155, 0.24, 0.84, 0.018), mats.armorIvory, { x: -0.01, y: -0.02, z: 0.12 });
  addMesh(forearmR, new THREE.CylinderGeometry(0.058, 0.058, 0.072, 12), mats.steel, { y: -0.04, z: 0.26, rx: Math.PI / 2 });
  const handR = new THREE.Group();
  handR.position.set(-0.02, -0.07, 0.30);
  addMesh(handR, new THREE.BoxGeometry(0.098, 0.096, 0.088), mats.darkSteel, {});
  for (let i = 0; i < 4; i++) {
    addMesh(handR, new THREE.BoxGeometry(0.022, 0.022, 0.055), mats.steel, { x: -0.03, y: 0.032 - i * 0.022, z: 0.052 });
  }
  forearmR.add(handR);

  // Fuller slack deep U-loop twin ribbed umbilical hoses (clearly readable from 000, 090, 180, 270!)
  addRibbedTube(
    torso,
    [
      [-0.23, 0.16, -0.32],
      [-0.50, -0.04, -0.49],
      [-0.76, -0.32, -0.32],
      [-0.78, -0.28, 0.04],
      [-0.68, -0.08, 0.26],
    ],
    0.034,
    mats.hose,
    mats.hoseRib,
    mats.steel,
    20,
  );
  addRibbedTube(
    torso,
    [
      [-0.19, 0.12, -0.30],
      [-0.44, -0.14, -0.42],
      [-0.66, -0.38, -0.22],
      [-0.68, -0.32, 0.12],
      [-0.63, -0.09, 0.32],
    ],
    0.025,
    mats.hose,
    mats.hoseRib,
    mats.steel,
    18,
  );

  // LONG TWIN-RAIL ELECTROMAGNETIC CANNON
  const railgunR = new THREE.Group();
  railgunR.name = 'railgunR';
  railgunR.position.set(-0.04, -0.04, 0.30);
  forearmR.add(railgunR);

  addMesh(railgunR, makeHexArmorPlate(0.195, 0.245, 0.56, 0.032, 0.016), mats.darkSteel, { y: 0.01, z: -0.06 });
  addMesh(railgunR, makeHexArmorPlate(0.228, 0.155, 0.36, 0.025, 0.014), mats.steel, { y: 0.02, z: -0.03 });
  for (const s of [-1, 1] as const) {
    addMesh(railgunR, new THREE.BoxGeometry(0.022, 0.10, 0.22), mats.cavity, { x: s * 0.109, y: 0.015, z: -0.05 });
    for (let i = 0; i < 4; i++) {
      addMesh(railgunR, new THREE.BoxGeometry(0.024, 0.012, 0.20), mats.darkSteel, { x: s * 0.115, y: -0.018 + i * 0.022, z: -0.05 });
    }
    addMesh(railgunR, new THREE.CylinderGeometry(0.026, 0.026, 0.04, 10), mats.steel, { x: s * 0.122, y: 0.055, z: 0.11, rz: Math.PI / 2 });
  }
  addMesh(railgunR, new THREE.BoxGeometry(0.072, 0.14, 0.095), mats.darkSteel, { x: 0.02, y: -0.11, z: -0.02, rx: -0.24 });
  addMesh(railgunR, new THREE.CylinderGeometry(0.062, 0.068, 0.17, 14), mats.steel, { y: -0.01, z: -0.38, rx: Math.PI / 2 });
  addMesh(railgunR, new THREE.CylinderGeometry(0.044, 0.044, 0.05, 10), mats.cavity, { y: -0.01, z: -0.46, rx: Math.PI / 2 });
  addMesh(railgunR, new THREE.CylinderGeometry(0.074, 0.074, 0.36, 16), mats.darkSteel, { y: -0.15, z: 0.13, rx: Math.PI / 2 });
  for (const cz of [0.00, 0.13, 0.26]) {
    addMesh(railgunR, new THREE.CylinderGeometry(0.082, 0.082, 0.036, 16), mats.steel, { y: -0.15, z: cz, rx: Math.PI / 2 });
  }
  addMesh(railgunR, new THREE.BoxGeometry(0.078, 0.125, 0.088), mats.darkSteel, { y: -0.165, z: 0.42, rx: 0.22 });
  // Hooded tactical rail scope with lens bezel & adjustment dials
  addMesh(railgunR, new THREE.BoxGeometry(0.11, 0.042, 0.38), mats.steel, { y: 0.142, z: 0.05 });
  addMesh(railgunR, makeHexArmorPlate(0.134, 0.116, 0.28, 0.024, 0.014), mats.steel, { y: 0.205, z: 0.08 });
  addMesh(railgunR, new THREE.BoxGeometry(0.098, 0.078, 0.042), mats.darkSteel, { y: 0.205, z: 0.222 });
  addMesh(railgunR, new THREE.BoxGeometry(0.078, 0.056, 0.030), mats.cavity, { y: 0.205, z: 0.236 });
  addMesh(railgunR, new THREE.BoxGeometry(0.064, 0.044, 0.022), mats.optic, { y: 0.205, z: 0.244, isCrystal: true, cast: false });
  addMesh(railgunR, new THREE.CylinderGeometry(0.024, 0.024, 0.042, 10), mats.darkSteel, { x: -0.076, y: 0.205, z: 0.08, rz: Math.PI / 2 });
  addMesh(railgunR, makeHexArmorPlate(0.198, 0.268, 0.16, 0.026, 0.014), mats.steel, { y: 0.0, z: 0.26 });

  // RECOIL SLIDE ASSEMBLY (Solid beveled upper rail with recessed top groove — zero ladder holes!)
  const railSlide = new THREE.Group();
  railSlide.name = 'railSlide';
  railgunR.add(railSlide);

  const railLen = 1.18;
  const railCenterZ = 0.86;
  // Solid beveled upper rail beam + crisp recessed dark center groove (reads cleanly from 000 & top_down!)
  addMesh(railSlide, makeHexArmorPlate(0.128, 0.074, railLen, 0.018, 0.010), mats.barrelHeat, { y: 0.098, z: railCenterZ });
  addMesh(railSlide, new THREE.BoxGeometry(0.038, 0.012, railLen - 0.18), mats.cavity, { y: 0.132, z: railCenterZ - 0.02 });
  for (let i = 0; i < 6; i++) {
    addMesh(railSlide, new THREE.BoxGeometry(0.096, 0.014, 0.026), mats.steel, { y: 0.133, z: 0.44 + i * 0.16 });
  }
  // Lower beveled rail beam
  addMesh(railSlide, makeHexArmorPlate(0.128, 0.074, railLen, 0.018, 0.010), mats.barrelHeat, { y: -0.098, z: railCenterZ });
  addMesh(railSlide, new THREE.BoxGeometry(0.106, 0.022, railLen - 0.12), mats.darkSteel, { y: -0.128, z: railCenterZ - 0.02 });
  // Flush outer flank weathered hazard accent strips
  for (const s of [-1, 1] as const) {
    addMesh(railSlide, new THREE.BoxGeometry(0.010, 0.038, 0.22), mats.hazardBack, { x: s * 0.064, y: 0.098, z: 0.56 });
    addMesh(railSlide, new THREE.BoxGeometry(0.010, 0.038, 0.22), mats.hazardSlash, { x: s * 0.064, y: -0.098, z: 0.56 });
  }

  // Sleek inward-beveled forked muzzle tips
  const makeMuzzleTip = (ySign: 1 | -1) =>
    normalizeBoxUV(
      extrudePoly(
        [
          [-0.068, -ySign * 0.040],
          [0.088, -ySign * 0.022],
          [0.096, ySign * 0.014],
          [0.058, ySign * 0.048],
          [-0.068, ySign * 0.048],
        ],
        0.132,
        0.008,
        1,
      ),
    );
  addMesh(railSlide, makeMuzzleTip(1), mats.steel, { y: 0.098, z: 1.44, ry: -Math.PI / 2 });
  addMesh(railSlide, makeMuzzleTip(-1), mats.steel, { y: -0.098, z: 1.44, ry: -Math.PI / 2 });

  // 8 pairs of sculpted magnetic induction coil ribs lining the inner rail walls
  for (let i = 0; i < 8; i++) {
    const cz = 0.39 + i * 0.126;
    addMesh(railSlide, makeHexArmorPlate(0.094, 0.034, 0.046, 0.008, 0.004), mats.darkSteel, { y: 0.054, z: cz });
    addMesh(railSlide, makeHexArmorPlate(0.094, 0.034, 0.046, 0.008, 0.004), mats.darkSteel, { y: -0.054, z: cz });
  }

  // Continuous blazing Cyan-White Core + Luminous Electric Violet Plasma Ribbon (`isCrystal: true`)
  const railCore = new THREE.Group();
  railCore.name = 'railCore';
  railSlide.add(railCore);
  addMesh(railCore, new THREE.CylinderGeometry(0.022, 0.024, railLen - 0.10, 10), mats.railCore, {
    y: 0,
    z: railCenterZ - 0.04,
    rx: Math.PI / 2,
    isCrystal: true,
    cast: false,
  });
  addMesh(railCore, new THREE.BoxGeometry(0.072, 0.090, railLen - 0.12), mats.railPlasma, {
    y: 0,
    z: railCenterZ - 0.05,
    isCrystal: true,
    cast: false,
  });
  addMesh(railCore, new THREE.CylinderGeometry(0.054, 0.054, 0.10, 10), mats.railCore, {
    y: 0,
    z: 0.34,
    rx: Math.PI / 2,
    isCrystal: true,
    cast: false,
  });

  // =========================================================================
  // LEFT STABILIZING COUNTER-ARM (+X)
  // =========================================================================
  const shoulderL = new THREE.Group();
  shoulderL.name = 'shoulderL';
  shoulderL.position.set(0.48, 0.32, 0.0);
  torso.add(shoulderL);

  addMesh(shoulderL, makeBevelArmor(0.29, 0.26, 0.39, 0.76, 0.026), mats.armorIvory, { x: 0.08, y: 0.05, z: 0, rz: -0.28 });
  addMesh(shoulderL, makeHexArmorPlate(0.06, 0.19, 0.28, 0.026, 0.012), mats.armorIvoryDark, { x: 0.208, y: 0.04, z: 0, rz: -0.28 });
  // Flipped hazard slant `\` on outer left shoulder!
  addMesh(shoulderL, makeHexArmorPlate(0.045, 0.155, 0.225, 0.018, 0.008), mats.hazardSlash, { x: 0.226, y: 0.04, z: 0, rz: -0.28 });
  addMesh(shoulderL, makeHexArmorPlate(0.20, 0.046, 0.27, 0.02, 0.008), mats.armorIvoryDark, { x: 0.08, y: 0.186, z: 0, rz: -0.28 });
  addMesh(shoulderL, new THREE.BoxGeometry(0.14, 0.020, 0.06), mats.steel, { x: 0.08, y: 0.208, z: -0.04, rz: -0.28 });

  const upperArmL = new THREE.Group();
  upperArmL.name = 'upperArmL';
  upperArmL.position.set(0.11, -0.06, 0.0);
  shoulderL.add(upperArmL);

  addMesh(upperArmL, new THREE.BoxGeometry(0.112, 0.28, 0.120), mats.darkSteel, { y: -0.14 });
  addMesh(upperArmL, makeHexArmorPlate(0.190, 0.21, 0.190, 0.03, 0.016), mats.armorIvory, { x: 0.01, y: -0.14, z: 0.01 });
  addRibbedTube(
    upperArmL,
    [
      [0.086, -0.07, -0.025],
      [0.130, -0.17, -0.055],
      [0.118, -0.29, -0.045],
      [0.084, -0.37, -0.01],
    ],
    0.019,
    mats.hose,
    mats.hoseRib,
    mats.steel,
    9,
  );
  addDrumJoint(upperArmL, 0.095, 0.165, mats.darkSteel, mats.steel, mats.armorIvoryDark, 0, -0.31, 0);

  const forearmL = new THREE.Group();
  forearmL.name = 'forearmL';
  forearmL.position.set(0, -0.31, 0);
  upperArmL.add(forearmL);

  addMesh(forearmL, new THREE.BoxGeometry(0.105, 0.30, 0.115), mats.darkSteel, { y: -0.15 });
  addMesh(forearmL, makeBevelArmor(0.180, 0.26, 0.180, 0.78, 0.020), mats.armorIvory, { x: 0.01, y: -0.14, z: 0.01, rz: Math.PI });
  addMesh(forearmL, new THREE.CylinderGeometry(0.070, 0.064, 0.08, 12), mats.steel, { y: -0.31 });

  const handL = new THREE.Group();
  handL.name = 'handL';
  handL.position.set(0, -0.34, 0);
  forearmL.add(handL);

  addMesh(handL, makeHexArmorPlate(0.125, 0.11, 0.088, 0.02, 0.010), mats.darkSteel, { y: -0.05 });
  addMesh(handL, new THREE.BoxGeometry(0.100, 0.084, 0.030), mats.armorIvoryDark, { x: 0.024, y: -0.045, z: 0.038 });

  const fingerJoints: Record<string, THREE.Group> = {};
  const fZOffsets = [0.034, 0.011, -0.012, -0.035];
  for (let i = 0; i < 4; i++) {
    const base = new THREE.Group();
    base.name = `fingerL${i}_base`;
    base.position.set(0.036, -0.10, fZOffsets[i]!);
    base.rotation.z = -0.34;
    addMesh(base, new THREE.BoxGeometry(0.029, 0.075, 0.021), mats.steel, { y: -0.035 });
    const tip = new THREE.Group();
    tip.name = `fingerL${i}_tip`;
    tip.position.set(0, -0.068, 0);
    tip.rotation.z = -0.46;
    addMesh(tip, new THREE.BoxGeometry(0.024, 0.062, 0.018), mats.darkSteel, { y: -0.030 });
    base.add(tip);
    handL.add(base);
    fingerJoints[`fingerL${i}_base`] = base;
    fingerJoints[`fingerL${i}_tip`] = tip;
  }
  const thumbL_base = new THREE.Group();
  thumbL_base.name = 'thumbL_base';
  thumbL_base.position.set(-0.048, -0.058, 0.036);
  thumbL_base.rotation.set(0.26, 0, 0.56);
  addMesh(thumbL_base, new THREE.BoxGeometry(0.030, 0.064, 0.026), mats.steel, { y: -0.028 });
  const thumbL_tip = new THREE.Group();
  thumbL_tip.name = 'thumbL_tip';
  thumbL_tip.position.set(0, -0.056, 0);
  thumbL_tip.rotation.z = 0.42;
  addMesh(thumbL_tip, new THREE.BoxGeometry(0.024, 0.052, 0.022), mats.darkSteel, { y: -0.026 });
  thumbL_base.add(thumbL_tip);
  handL.add(thumbL_base);

  // =========================================================================
  // CHUNKY HYDRAULIC SNIPER LEGS (Wider A-stance, broad boots, thick hydraulic pistons)
  // =========================================================================
  const buildLeg = (side: -1 | 1) => {
    const suffix = side < 0 ? 'R' : 'L';
    const thigh = new THREE.Group();
    thigh.name = `thigh${suffix}`;
    thigh.position.set(side * PRISM_B_LEG_GEOM.hipOffsetX, PRISM_B_LEG_GEOM.hipOffsetY, 0);
    pelvis.add(thigh);

    const thighLen = Math.hypot(0.17, 0.46);
    const thighAng = -Math.atan2(0.17, 0.46);
    const thighCore = new THREE.Group();
    thighCore.position.set(0, -0.23, 0.085);
    thighCore.rotation.x = thighAng;
    addMesh(thighCore, new THREE.BoxGeometry(0.17, thighLen - 0.04, 0.18), mats.darkSteel, { y: 0 });
    addMesh(thighCore, makeBevelArmor(0.26, thighLen - 0.05, 0.265, 0.78, 0.026), mats.armorIvory, {
      x: side * 0.012,
      y: 0.02,
      z: 0.025,
    });
    addMesh(thighCore, makeHexArmorPlate(0.20, thighLen * 0.58, 0.065, 0.028, 0.014), mats.armorIvoryDark, {
      x: side * 0.012,
      y: 0.01,
      z: -0.108,
    });
    const hazMat = side < 0 ? mats.hazardSlash : mats.hazardBack;
    addMesh(thighCore, makeHexArmorPlate(0.178, 0.172, 0.022, 0.018, 0.006), mats.armorIvoryDark, {
      x: side * 0.012,
      y: 0.068,
      z: 0.154,
    });
    addMesh(thighCore, new THREE.BoxGeometry(0.152, 0.144, 0.018), hazMat, {
      x: side * 0.012,
      y: 0.068,
      z: 0.162,
    });
    thigh.add(thighCore);

    const shin = new THREE.Group();
    shin.name = `shin${suffix}`;
    shin.position.set(0, -0.46, 0.17);
    thigh.add(shin);

    addDrumJoint(shin, 0.132, 0.23, mats.darkSteel, mats.steel, mats.armorIvoryDark, 0, 0, 0);
    addMesh(shin, makeHexArmorPlate(0.205, 0.185, 0.115, 0.036, 0.018), mats.armorIvoryDark, { y: 0.03, z: 0.116, rx: 0.18 });
    addMesh(shin, new THREE.BoxGeometry(0.115, 0.068, 0.036), mats.steel, { y: 0.035, z: 0.172, rx: 0.18 });

    const shinLen = Math.hypot(0.18, 0.48);
    const shinAng = Math.atan2(0.18, 0.48);
    const shinCore = new THREE.Group();
    shinCore.position.set(0, -0.24, -0.09);
    shinCore.rotation.x = shinAng;
    addMesh(shinCore, new THREE.BoxGeometry(0.145, shinLen - 0.03, 0.155), mats.darkSteel, { y: 0 });
    addMesh(shinCore, makeBevelArmor(0.215, shinLen - 0.10, 0.215, 0.72, 0.024), mats.armorIvory, { y: 0.02, z: 0.035 });
    addMesh(shinCore, makeHexArmorPlate(0.205, 0.13, 0.20, 0.028, 0.014), mats.steel, { y: -shinLen * 0.34, z: 0.01 });
    shin.add(shinCore);

    const kneePistAnchor = pistons.makeAnchor(shin, 0, -0.10, -0.112, 0.038);

    const foot = new THREE.Group();
    foot.name = `foot${suffix}`;
    foot.position.set(0, -0.48, -0.18);
    shin.add(foot);

    addDrumJoint(foot, 0.084, 0.20, mats.darkSteel, mats.steel, mats.armorIvoryDark, 0, 0, 0);
    // Wider, chunkier armored boot chassis & twin splayed toes! (flat sole bottom at exact y = -0.092)
    addMesh(foot, makeHexArmorPlate(0.245, 0.105, 0.245, 0.032, 0.016), mats.armorIvoryDark, { y: -0.036, z: 0.02 });
    for (const ts of [-1, 1] as const) {
      addMesh(foot, makeHexArmorPlate(0.118, 0.082, 0.22, 0.024, 0.013), mats.armorIvory, {
        x: ts * 0.092,
        y: -0.049,
        z: 0.172,
        ry: ts * 0.18,
      });
      addMesh(foot, new THREE.BoxGeometry(0.124, 0.030, 0.225), mats.darkSteel, {
        x: ts * 0.092,
        y: -0.077,
        z: 0.172,
        ry: ts * 0.18,
      });
    }
    // Broad trapezoidal beveled heel spur bracket
    addMesh(foot, makeHexArmorPlate(0.185, 0.078, 0.175, 0.024, 0.014), mats.steel, { y: -0.051, z: -0.13 });
    addMesh(foot, new THREE.BoxGeometry(0.202, 0.028, 0.140), mats.darkSteel, { y: -0.078, z: -0.155 });
    const heelPistAnchor = pistons.makeAnchor(foot, 0, -0.030, -0.165, 0.034);
    // Thicker heavy dark-steel rear hydraulic sniper piston!
    pistons.createPiston(kneePistAnchor, heelPistAnchor, 0.044, 0.023);

    return { thigh, shin, foot };
  };

  const legR = buildLeg(-1);
  const legL = buildLeg(1);

  // =========================================================================
  // ATTACHMENTS
  // =========================================================================
  const muzzle = new THREE.Object3D();
  muzzle.name = 'muzzle';
  muzzle.position.set(0, 0, 1.48);
  railgunR.add(muzzle);

  const carry = new THREE.Object3D();
  carry.name = 'carry';
  carry.position.set(0, 0.22, 0.42);
  torso.add(carry);

  const selection_ring = new THREE.Object3D();
  selection_ring.name = 'selection_ring';
  selection_ring.position.set(0, 0.02, 0);
  root.add(selection_ring);

  const joints: PrismBJoints = {
    pelvis,
    waist,
    torso,
    head,
    antenna,
    backpack,
    canisterR,
    canisterL,
    shoulderR,
    upperArmR,
    forearmR,
    railgunR,
    railSlide,
    railCore,
    shoulderL,
    upperArmL,
    forearmL,
    handL,
    thumbL_base,
    thumbL_tip,
    fingerL0_base: fingerJoints.fingerL0_base!,
    fingerL0_tip: fingerJoints.fingerL0_tip!,
    fingerL1_base: fingerJoints.fingerL1_base!,
    fingerL1_tip: fingerJoints.fingerL1_tip!,
    fingerL2_base: fingerJoints.fingerL2_base!,
    fingerL2_tip: fingerJoints.fingerL2_tip!,
    fingerL3_base: fingerJoints.fingerL3_base!,
    fingerL3_tip: fingerJoints.fingerL3_tip!,
    thighR: legR.thigh,
    shinR: legR.shin,
    footR: legR.foot,
    thighL: legL.thigh,
    shinL: legL.shin,
    footL: legL.foot,
  };

  const fxMats: PrismBFxMaterials = {
    railCore: mats.railCore,
    railPlasma: mats.railPlasma,
    optic: mats.optic,
    canisterCore: mats.canisterCore,
    canisterGlow: mats.canisterGlow as THREE.MeshStandardMaterial,
    chestLed: mats.chestLed,
  };
  root.userData.fxMats = fxMats;

  const setPose = (pose: string) => {
    pelvis.position.set(0, 1.04, 0);
    pelvis.rotation.set(0, 0, 0);
    waist.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    head.rotation.set(0, 0, 0);
    canisterR.position.set(-0.235, 0.145, -0.06);
    canisterR.rotation.set(-0.28, 0, 0.42);
    canisterL.position.set(0.235, 0.145, -0.06);
    canisterL.rotation.set(-0.28, 0, -0.42);
    shoulderR.rotation.set(0, 0, 0);
    upperArmR.rotation.set(0, 0, 0);
    forearmR.rotation.set(0, 0, 0);
    railgunR.position.set(-0.04, -0.04, 0.30);
    railgunR.rotation.set(0, 0, 0);
    railSlide.position.set(0, 0, 0);
    shoulderL.rotation.set(0, 0, 0);
    upperArmL.rotation.set(0, 0, 0);
    forearmL.rotation.set(0, 0, 0);
    handL.rotation.set(0, 0, 0);
    legR.thigh.rotation.set(0, 0, 0);
    legR.shin.rotation.set(0, 0, 0);
    legR.foot.rotation.set(0, 0, 0);
    legL.thigh.rotation.set(0, 0, 0);
    legL.shin.rotation.set(0, 0, 0);
    legL.foot.rotation.set(0, 0, 0);

    if (pose === 'turnaround') {
      // Heroic wide planted A-stance + raised outward-splayed railgun carry (clears 225_back_left silhouette!)
      pelvis.position.set(0, 0.99, 0);
      torso.rotation.set(0.05, 0, 0);
      head.rotation.set(-0.03, 0, 0);
      shoulderR.rotation.set(-0.06, -0.26, -0.22);
      upperArmR.rotation.set(0.10, 0.04, -0.10);
      forearmR.rotation.set(0.12, -0.20, 0);
      railgunR.rotation.set(0.02, -0.08, 0);
      shoulderL.rotation.set(-0.04, 0.08, 0.20);
      upperArmL.rotation.set(-0.08, 0.0, 0.12);
      forearmL.rotation.set(-0.42, 0.0, -0.08);
      legR.thigh.rotation.set(-0.16, 0, -0.14);
      legR.shin.rotation.set(0.30, 0, 0);
      legR.foot.rotation.set(-0.14, -0.08, 0.14);
      legL.thigh.rotation.set(-0.16, 0, 0.14);
      legL.shin.rotation.set(0.30, 0, 0);
      legL.foot.rotation.set(-0.14, 0.08, -0.14);
    } else if (pose === 'deploy') {
      pelvis.position.set(0, 0.84, -0.06);
      torso.rotation.set(0.14, 0.30, 0);
      head.rotation.set(-0.10, -0.30, 0);
      shoulderR.rotation.set(-0.20, -0.22, -0.04);
      upperArmR.rotation.set(-0.12, 0, 0);
      forearmR.rotation.set(0.14, 0.12, 0);
      railgunR.rotation.set(-0.04, 0.06, 0);
      shoulderL.rotation.set(-0.62, 0.56, 0.12);
      upperArmL.rotation.set(-0.32, 0.24, -0.26);
      forearmL.rotation.set(-0.62, 0.42, 0.10);
      handL.rotation.set(0.0, 0.25, -0.45);
      legR.thigh.rotation.set(-0.56, 0, -0.15);
      legR.shin.rotation.set(1.00, 0, 0);
      legR.foot.rotation.set(-0.44, 0, 0.15);
      legL.thigh.rotation.set(-0.36, 0, 0.15);
      legL.shin.rotation.set(0.76, 0, 0);
      legL.foot.rotation.set(-0.40, 0, -0.15);
    } else if (pose === 'attack') {
      pelvis.position.set(0, 0.90, -0.08);
      torso.rotation.set(0.08, 0.32, 0);
      head.rotation.set(-0.04, -0.32, 0);
      shoulderR.rotation.set(-0.22, -0.20, -0.04);
      upperArmR.rotation.set(-0.16, 0, 0);
      forearmR.rotation.set(0.14, 0.10, 0);
      railgunR.rotation.set(-0.02, 0.08, 0);
      railSlide.position.set(0, 0, -0.07);
      shoulderL.rotation.set(-0.64, 0.58, 0.12);
      upperArmL.rotation.set(-0.34, 0.26, -0.26);
      forearmL.rotation.set(-0.56, 0.40, 0.08);
      legR.thigh.rotation.set(-0.46, 0, -0.13);
      legR.shin.rotation.set(0.80, 0, 0);
      legR.foot.rotation.set(-0.34, 0, 0.13);
      legL.thigh.rotation.set(-0.26, 0, 0.13);
      legL.shin.rotation.set(0.58, 0, 0);
      legL.foot.rotation.set(-0.32, 0, -0.13);
    } else if (pose === 'reload') {
      pelvis.position.set(0, 0.92, 0);
      torso.rotation.set(0.12, -0.18, 0);
      head.rotation.set(0.24, 0.14, 0);
      shoulderR.rotation.set(0.10, -0.16, -0.18);
      forearmR.rotation.set(0.42, -0.10, 0);
      shoulderL.rotation.set(-0.62, 0.28, 0.14);
      upperArmL.rotation.set(-0.28, 0.15, 0);
      forearmL.rotation.set(-0.52, -0.25, 0);
      canisterL.position.set(0.32, 0.34, -0.10);
      canisterL.rotation.set(-0.48, 0.2, -0.62);
      legR.thigh.rotation.set(-0.30, 0, -0.11);
      legR.shin.rotation.set(0.60, 0, 0);
      legR.foot.rotation.set(-0.30, 0, 0.11);
      legL.thigh.rotation.set(-0.30, 0, 0.11);
      legL.shin.rotation.set(0.60, 0, 0);
      legL.foot.rotation.set(-0.30, 0, -0.11);
    }

    pistons.updatePistons();
  };

  setPose('turnaround');

  return {
    id: 'prism_b',
    style,
    root,
    joints,
    attachments: { muzzle, carry, selection_ring },
    updatePistons: pistons.updatePistons,
    setPose,
    dispose: () => disposeForgeRig(root, texList),
  };
}
