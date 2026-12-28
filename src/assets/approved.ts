/** Active match iterations. All 7 units now run the forged B-type Realistic PBR rigs. */
export const APPROVED_COURIER_VERSION = 'forge-b';
export const APPROVED_DART_VERSION = 'forge-b';
export const APPROVED_RAMPART_VERSION = 'forge-b';
export const APPROVED_PRISM_VERSION = 'forge-b';
export const APPROVED_BASTION_VERSION = 'forge-b';
export const APPROVED_WARDEN_VERSION = 'forge-b';
export const APPROVED_SKYDRONE_VERSION = 'forge-b';
export const APPROVED_FOUNDRY_VERSION = 'v8';
export const APPROVED_ARMORY_VERSION = 'v8';
export const APPROVED_WAYSTATION_VERSION = 'v8';
export const APPROVED_SPIRE_VERSION = 'v8';

export type RiggedUnitKind = 'courier' | 'dart' | 'rampart' | 'prism' | 'bastion' | 'warden' | 'skydrone';
export type StructureAssetKind = 'foundry' | 'armory' | 'waystation' | 'spire';

export const APPROVED_UNIT_VERSION: Record<RiggedUnitKind, string> = {
  courier: APPROVED_COURIER_VERSION,
  dart: APPROVED_DART_VERSION,
  rampart: APPROVED_RAMPART_VERSION,
  prism: APPROVED_PRISM_VERSION,
  bastion: APPROVED_BASTION_VERSION,
  warden: APPROVED_WARDEN_VERSION,
  skydrone: APPROVED_SKYDRONE_VERSION,
};

export const APPROVED_STRUCTURE_VERSION: Record<StructureAssetKind, string> = {
  foundry: APPROVED_FOUNDRY_VERSION,
  armory: APPROVED_ARMORY_VERSION,
  waystation: APPROVED_WAYSTATION_VERSION,
  spire: APPROVED_SPIRE_VERSION,
};
