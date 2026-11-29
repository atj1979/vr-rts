/**
 * Action bindings for Glassreach.
 *
 * Gameplay reads named actions, not device buttons. A training scene (or any
 * other mode) can add its own functions while the match is running:
 *
 * ```ts
 * import { onAction, registerAction } from './input/index.ts';
 *
 * registerAction(
 *   { id: 'train.drill', label: 'Start drill', group: 'Train', kind: 'instant', contexts: ['battlefield'] },
 *   [{ context: 'battlefield', input: { kind: 'key', code: 'KeyT', gesture: 'press' } }],
 * );
 * onAction('train.drill', () => { ... });
 * ```
 *
 * `registerAction` puts the id on the remap panel. Optional defaults are added
 * to builtin profiles that do not already bind that action. Profiles, layers,
 * and the active wrist are in `getControls()`.
 */
export {
  registerAction,
  getAction,
  listActions,
  type ActionDefinition,
  type ActionDefaults,
  type ActionKind,
  type ContextId,
} from './actions.ts';
export {
  addBinding,
  addDefaultBinding,
  activeProfile,
  bindingsFor,
  builtinProfiles,
  createCustomProfile,
  deleteProfile,
  exportControlsJson,
  findConflicts,
  getControls,
  importControlsJson,
  inputKey,
  inputLabel,
  loadControls,
  primaryHint,
  replaceBinding,
  resetProfile,
  saveControls,
  setActiveProfile,
  CONTEXTS,
  type Binding,
  type ControlProfile,
  type ControlsStore,
  type HandId,
  type InputSource,
  type WristHand,
} from './profiles.ts';
export {
  dispatchPulses,
  emitAction,
  emptySnapshot,
  InputRouter,
  onAction,
  type ActionFrame,
  type ActionPointer,
  type ActionPulse,
  type DeviceSnapshot,
  type PointerSample,
} from './router.ts';
