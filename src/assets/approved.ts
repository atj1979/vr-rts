/** Active match iterations. Bump each after its passes score >= 4 against its brief. */
export const APPROVED_COURIER_VERSION = 'v9';
export const APPROVED_DART_VERSION = 'v5';
export const APPROVED_RAMPART_VERSION = 'v5';

export type RiggedUnitKind = 'courier' | 'dart' | 'rampart';

export const APPROVED_UNIT_VERSION: Record<RiggedUnitKind, string> = {
  courier: APPROVED_COURIER_VERSION,
  dart: APPROVED_DART_VERSION,
  rampart: APPROVED_RAMPART_VERSION,
};
