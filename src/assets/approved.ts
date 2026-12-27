/** Active match iterations. Bump each after its passes score >= 4 against its brief. */
export const APPROVED_COURIER_VERSION = 'v9';
export const APPROVED_DART_VERSION = 'v5';
export const APPROVED_RAMPART_VERSION = 'v5';
export const APPROVED_PRISM_VERSION = 'v5';
export const APPROVED_BASTION_VERSION = 'v5';
export const APPROVED_WARDEN_VERSION = 'v5';
export const APPROVED_SKYDRONE_VERSION = 'v1';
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
