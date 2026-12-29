/**
 * Lightweight zero-dependency inline SVG icon kit for Shattered Frontier's
 * desktop, mobile, and HUD command panels.
 */
import type { HudAction } from './context-commands.ts';

const PATHS: Record<string, string> = {
  // Resources
  shard: '<polygon points="12 2 20 7 20 17 12 22 4 17 4 7"/><polygon points="12 7 16 12 12 17 8 12" fill="currentColor" stroke="none" opacity="0.55"/>',
  flux: '<path d="M12 3s6 6.2 6 11a6 6 0 1 1-12 0c0-4.8 6-11 6-11z"/><path d="M9.5 14.5a2.5 2.5 0 0 0 5 0" opacity="0.6"/>',
  cinder: '<rect x="5" y="7" width="14" height="10" rx="2"/><path d="M8 10h8M8 14h5"/>',
  prism: '<polygon points="12 2 21 12 12 22 3 12"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>',
  geode: '<polygon points="7 3 17 3 22 10 17 21 7 21 2 10"/><path d="M7 3l5 9 5-9M2 10h20M12 12v9" opacity="0.65"/>',
  crew: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',

  // Units
  courier: '<circle cx="12" cy="9" r="3.5"/><path d="M6 20l3-6h6l3 6"/><path d="M16 11l5-3M19 6l2 4"/>',
  dart: '<path d="M4 13h11l5-3-1-2H9L6 10H4z"/><path d="M9 13l-1 6M13 13l2 4"/>',
  rampart: '<path d="M12 3l8 3v6c0 4.5-3.4 7.9-8 9-4.6-1.1-8-4.5-8-9V6z"/><path d="M12 7v10M8 11h8"/>',
  prism_u: '<path d="M3 13h14l4-3-2-2H8z"/><circle cx="12" cy="11" r="1.5" fill="currentColor" stroke="none"/><path d="M7 16l2 4M15 16l-1 4"/>',
  bastion: '<rect x="6" y="7" width="12" height="9" rx="2"/><path d="M3 9h3M18 9h3M9 16l-2 5M15 16l2 5M9 7V4M15 7V4"/>',
  warden: '<path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7z"/><circle cx="12" cy="11" r="3"/>',
  skydrone: '<circle cx="12" cy="12" r="3"/><path d="M4 7l5 3M20 7l-5 3M4 17l5-3M20 17l-5-3"/><circle cx="4" cy="7" r="1.5"/><circle cx="20" cy="7" r="1.5"/><circle cx="4" cy="17" r="1.5"/><circle cx="20" cy="17" r="1.5"/>',

  // Buildings
  foundry: '<path d="M3 20V9l6 3V7l6 3V5h6v15z"/><path d="M7 16h2M12 16h2M17 16h2"/>',
  armory: '<path d="M4 20V10l8-5 8 5v10z"/><path d="M9 20v-6h6v6M9 11h6"/>',
  waystation: '<path d="M12 3v18M6 9l6-4 6 4M5 17h14M8 13h8"/>',
  spire: '<path d="M10 21l1-13h2l1 13zM7 21h10M12 3v5M8 8h8"/>',

  // Orders & tactical actions
  gather: '<path d="M14 5l5 5-9 9H5v-5z"/><path d="M12 7l5 5"/>',
  return: '<path d="M9 14l-5-5 5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-2"/>',
  build: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.4-2.4z"/>',
  engage: '<path d="M5 19L19 5M14 5h5v5M5 5l5 5M14 14l5 5"/>',
  focus: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  retreat: '<path d="M15 6l-6 6 6 6M9 12h11"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1.5"/>',
  hold: '<path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/>',
  patrol: '<path d="M4 12a8 8 0 0 1 13.7-5.6L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-13.7 5.6L4 15"/><path d="M4 20v-5h5"/>',
  assist: '<path d="M12 5v14M5 12h14"/><circle cx="12" cy="12" r="8" opacity="0.5"/>',
  drill: '<path d="M13 2L4 14h7l-1 8 10-12h-7z"/>',
  cancel: '<path d="M6 6l12 12M18 6L6 18"/>',
  scan: '<circle cx="12" cy="12" r="8"/><path d="M12 12l5-5"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/>',
  overcharge: '<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>',
  kiln: '<path d="M12 3c2 4 6 5.5 6 10a6 6 0 1 1-12 0c0-3 2-5 3-7 1 2 2 2 3-3z"/>',

  // First-person weapons & tools
  orbital: '<circle cx="12" cy="12" r="8" opacity="0.65"/><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  laser: '<path d="M3 12h12M16 12l5-4M16 12l5 4M16 12h5"/><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none"/>',
  mortar: '<path d="M4 18c2-11 12-12 16-3"/><circle cx="20" cy="15" r="2" fill="currentColor" stroke="none"/><path d="M2 19h20" opacity="0.5"/>',
  power: '<polygon points="13 2 4 14 11 14 10 22 20 10 13 10 13 2"/>',
  trench: '<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.8"/>',
  beacon: '<path d="M12 21V11"/><circle cx="12" cy="8" r="3"/><path d="M6.5 5.5a8 8 0 0 1 11 0" opacity="0.65"/>',
  arc: '<path d="M4 18Q12 2 20 18"/><path d="M16 16l4 2-1-4"/>',
  bridge: '<path d="M3 15h18M5 15v-4M19 15v-4M5 11q7 5 14 0"/>',
  deck: '<path d="M12 4l9 5-9 5-9-5z"/><path d="M3 14l9 5 9-5" opacity="0.7"/>',
  tools: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  pause: '<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>',
  play: '<polygon points="7 5 19 12 7 19 7 5" fill="currentColor"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.8.8c0 1.7-2.3 2.2-2.3 3.7"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none"/>',
  obelisk: '<polygon points="12 2 16 8 15 21 9 21 8 8"/><line x1="12" y1="2" x2="12" y2="21" opacity="0.5"/>',
  group: '<rect x="4" y="5" width="7" height="6" rx="1"/><rect x="13" y="5" width="7" height="6" rx="1"/><rect x="4" y="13" width="7" height="6" rx="1"/><rect x="13" y="13" width="7" height="6" rx="1"/>',
};

export function hudIcon(key: string, className = 'sf-ico'): string {
  const body = PATHS[key] ?? PATHS.focus;
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

export function unitIconKey(kind: string): string {
  if (kind === 'prism') return 'prism_u';
  return PATHS[kind] ? kind : 'dart';
}

export function actionIconKey(action: HudAction): string {
  switch (action) {
    case 'build.menu':
    case 'build.cancel':
      return action === 'build.cancel' ? 'cancel' : 'build';
    case 'build.armory': return 'armory';
    case 'build.waystation': return 'waystation';
    case 'build.spire': return 'spire';
    case 'train.courier': return 'courier';
    case 'train.dart': return 'dart';
    case 'train.rampart': return 'rampart';
    case 'train.prism': return 'prism_u';
    case 'train.bastion': return 'bastion';
    case 'train.skydrone': return 'skydrone';
    case 'train.drill': return 'drill';
    case 'kiln.lance':
    case 'kiln.plate': return 'kiln';
    case 'order.gather': return 'gather';
    case 'order.return': return 'return';
    case 'order.engage': return 'engage';
    case 'order.focus': return 'focus';
    case 'order.retreat': return 'retreat';
    case 'order.stop': return 'stop';
    case 'order.hold': return 'hold';
    case 'order.patrol': return 'patrol';
    case 'order.assistSelected': return 'assist';
    case 'order.callIdle': return 'courier';
    case 'order.arc': return 'arc';
    case 'match.pause': return 'pause';
    case 'select.foundry': return 'foundry';
    case 'select.armory': return 'armory';
    case 'select.idle': return 'courier';
    case 'select.combat': return 'engage';
    case 'select.couriers': return 'courier';
    case 'menu.toggle': return 'menu';
    case 'power.scan': return 'scan';
    case 'power.overcharge': return 'overcharge';
    case 'queue.cancel': return 'cancel';
    case 'drop.beacon': return 'beacon';
    case 'camera.trench': return 'trench';
    case 'doctrine.lever': return 'tools';
    case 'doctrine.power': return 'power';
    case 'tether.bridge': return 'bridge';
    case 'level.focus': return 'deck';
    case 'fp.orbital': return 'orbital';
    case 'fp.laser': return 'laser';
    case 'fp.mortar': return 'mortar';
    case 'fp.spire': return 'spire';
    case 'fp.unit': return 'focus';
    case 'alert.look': return 'focus';
    case 'relic.look': return 'prism';
    default: return action.startsWith('group.') ? 'group' : 'focus';
  }
}
