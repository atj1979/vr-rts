export interface GlassreachHook {
  getState: () => unknown;
  project?: (x: number, y: number, z: number) => { x: number; y: number } | null;
  /** One scripted Umbra hit on the Lumen Foundry, so the strike spire can be tested. */
  exert?: () => { x: number; z: number; kind: string } | null;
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
