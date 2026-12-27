import type { FpMode, OrdnanceMode } from './combat/fp-combat.ts';

export interface GlassreachHook {
  getState: () => unknown;
  project?: (x: number, y: number, z: number) => { x: number; y: number } | null;
  /** Desktop screen point of a world-space position. Training props are already in world space. */
  projectWorld?: (x: number, y: number, z: number) => { x: number; y: number } | null;
  /** Harness only. Moves the match clock forward without changing rules. */
  advance?: (seconds: number) => void;
  /** Harness / debug hook for first-person direct fire combat & tabletop ordnance. */
  fp?: {
    state: () => unknown;
    enter: (m: FpMode) => boolean;
    exit: () => void;
    fire: () => void;
    secondary: () => void;
    armOrdnance: (k: OrdnanceMode | null) => void;
  };
}

export interface IwerController {
  position: { set: (x: number, y: number, z: number) => void; x: number; y: number; z: number };
  quaternion: { set: (x: number, y: number, z: number, w: number) => void };
  updateButtonValue: (id: string, value: number) => void;
}

export interface IwerDevice {
  position: { set: (x: number, y: number, z: number) => void };
  stereoEnabled: boolean;
  controllers: { left?: IwerController; right?: IwerController };
  installRuntime: (options?: { forceInstall?: boolean }) => void;
}

declare global {
  interface Window {
    __glassreach?: GlassreachHook;
    __iwer?: IwerDevice;
  }
}
