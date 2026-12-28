/**
 * Catalog for all 10 Environmental Field Drills (pure TypeScript, no Three.js).
 * Kept separate from `catalog.ts` so the existing 8 building drills (2 per building) stay untouched.
 */
import type { MapId } from '../sim/defs.ts';

export type FieldDrillId =
  | 'field-cut-bloom'
  | 'field-plant-charges'
  | 'field-dig-cache'
  | 'field-tap-vent'
  | 'field-cipher-relic'
  | 'field-cipher-timing'
  | 'field-splice-warden'
  | 'field-pop-rivets'
  | 'field-weld-tether'
  | 'field-seismic-stakes'
  | 'field-tune-dish';

export type FieldMechanic =
  | 'slice'
  | 'charge'
  | 'dig'
  | 'valve'
  | 'cipher'
  | 'cipher-timing'
  | 'splice'
  | 'rivets'
  | 'weld'
  | 'stakes'
  | 'dish';

export type FieldAudioCue =
  | 'slice'
  | 'charge'
  | 'detonate'
  | 'dig'
  | 'valve'
  | 'cipher'
  | 'cipher-timing'
  | 'splice'
  | 'rivet'
  | 'weld'
  | 'stake'
  | 'dish';

export type FieldTargetKind = 'feature' | 'node' | 'obelisk' | 'tether' | 'tunnel' | 'landmark';

export interface FieldDrillMeta {
  id: FieldDrillId;
  title: string;
  mechanic: FieldMechanic;
  /** Short punchy field op duration in seconds. */
  duration: number;
  dragPlane: 'bench' | 'vertical' | 'tilted';
  instruction: string;
  escalation: string;
  rewardHint: string;
}

export interface FieldDrillTarget {
  drillId: FieldDrillId;
  title: string;
  targetKind: FieldTargetKind;
  targetId: number;
  label: string;
  x: number;
  z: number;
  cooldown: number;
}

export const FIELD_DRILL_COOLDOWN = 60;

export const FIELD_DRILL_CATALOG: readonly FieldDrillMeta[] = [
  {
    id: 'field-cut-bloom',
    title: 'Clear Brush',
    mechanic: 'slice',
    duration: 15,
    dragPlane: 'bench',
    instruction: 'Swat the 4 buzzing bugs, then grab the machete to hack the brush!',
    escalation: 'Hidden resource uncovered — swat bugs & hack the next thicket!',
    rewardHint: 'Uncovers random Crystal, Fuel, or Alloy vein + bonus stock',
  },
  {
    id: 'field-plant-charges',
    title: 'Plant Charges',
    mechanic: 'charge',
    duration: 15,
    dragPlane: 'tilted',
    instruction: 'Stick 3 breaching charges onto seams, then hit the plunger.',
    escalation: 'Seam cracked — plant and detonate for bonus yield!',
    rewardHint: 'Blasts open bonus vein + 40 Crystal / 20 Alloy',
  },
  {
    id: 'field-dig-cache',
    title: 'Excavate Cache',
    mechanic: 'dig',
    duration: 15,
    dragPlane: 'bench',
    instruction: 'Grab the scoop and sweep back & forth across the 3 dirt mounds to uncover the crystals.',
    escalation: 'Cache shining — clear every ridge for +25!',
    rewardHint: '+55 Crystal / +25 Fuel + 60s gather boost',
  },
  {
    id: 'field-tap-vent',
    title: 'Cap & Tap Vent',
    mechanic: 'valve',
    duration: 15,
    dragPlane: 'vertical',
    instruction: 'Clamp the collar onto the vent, then pump the valve.',
    escalation: 'Pressure building — keep pumping into the green!',
    rewardHint: '45s Fuel geyser (+4 Fuel/s)',
  },
  {
    id: 'field-cipher-relic',
    title: 'Cipher · Dial (A)',
    mechanic: 'cipher',
    duration: 15,
    dragPlane: 'vertical',
    instruction: 'Grab the active ring notch and turn it to the top gold arrow.',
    escalation: 'Vault unlocked — dial the next cipher channel fast!',
    rewardHint: 'Relic catalyst or +45% Core surge + 60 Crystal',
  },
  {
    id: 'field-cipher-timing',
    title: 'Cipher · Timing (B)',
    mechanic: 'cipher-timing',
    duration: 15,
    dragPlane: 'vertical',
    instruction: 'Tap or pinch when the spinning gold notch enters the top window!',
    escalation: 'Spinning faster — hit the 12 o’clock gold window!',
    rewardHint: 'Relic catalyst or +45% Core surge + 60 Crystal',
  },
  {
    id: 'field-splice-warden',
    title: 'Splice Warden',
    mechanic: 'splice',
    duration: 15,
    dragPlane: 'vertical',
    instruction: 'Connect cyan & gold leads to matching terminals, then slot core.',
    escalation: 'Chassis waking — finish the splice to claim it!',
    rewardHint: 'Wakes friendly Aegis Warden immediately',
  },
  {
    id: 'field-pop-rivets',
    title: 'Cut Bulkhead',
    mechanic: 'rivets',
    duration: 15,
    dragPlane: 'vertical',
    instruction: 'Torch off all 4 thermal rivets, then pull out the cell.',
    escalation: 'Hatch unlatched — haul the fusion cell free!',
    rewardHint: '+35 Alloy / +30 Fuel + -20s Doctrine cooldown',
  },
  {
    id: 'field-weld-tether',
    title: 'Weld Anchor',
    mechanic: 'weld',
    duration: 15,
    dragPlane: 'bench',
    instruction: 'Line up the anchor bracket flush, then weld the seam with the stick rod!',
    escalation: 'Anchor locked! Fit and weld the next bridge bracket for a clean bead!',
    rewardHint: 'Links Tether Bridge free + Crystal bonus (graded S/A/B/C)',
  },
  {
    id: 'field-seismic-stakes',
    title: 'Seal Breach',
    mechanic: 'stakes',
    duration: 15,
    dragPlane: 'bench',
    instruction: 'Grip the mallet and drive all 3 seismic stakes down.',
    escalation: 'Ground shaking — hammer every stake flush!',
    rewardHint: 'Collapses Brood Tunnel / clears pack + 45 Crystal',
  },
  {
    id: 'field-tune-dish',
    title: 'Tune Survey Dish',
    mechanic: 'dish',
    duration: 15,
    dragPlane: 'tilted',
    instruction: 'Tilt the dish until signal lights lock green.',
    escalation: 'Frequency hopping — lock the next orbital band!',
    rewardHint: '45s wide sector scan + 35 Crystal / 20 Fuel',
  },
];

export function fieldDrillMeta(id: string): FieldDrillMeta | undefined {
  return FIELD_DRILL_CATALOG.find((d) => d.id === id);
}

export function isFieldDrillId(id: string): id is FieldDrillId {
  return FIELD_DRILL_CATALOG.some((d) => d.id === id);
}

/** Map each shard's hero landmark props to a biome-native field engineering drill. */
export function drillForLandmark(mapId: MapId): FieldDrillId {
  if (mapId === 'sun-basin' || mapId === 'mirror-atoll') return 'field-tap-vent';
  if (mapId === 'shattered-mesa' || mapId === 'sandbox-mesa') return 'field-pop-rivets';
  return 'field-tune-dish';
}
