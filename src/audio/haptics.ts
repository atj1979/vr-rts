/** Short controller and phone pulses for orders the player already gave. No samples. */

export type HapticReason = 'select' | 'command' | 'place' | 'alarm' | 'ready' | 'hit' | 'detent' | 'tunnel';

export interface HapticPulse {
  reason: HapticReason;
  intensity: number;
  duration: number;
  hand?: 'left' | 'right';
}

const PATTERN: Record<HapticReason, { intensity: number; duration: number; gap: number }> = {
  select: { intensity: 0.22, duration: 16, gap: 40 },
  command: { intensity: 0.5, duration: 28, gap: 40 },
  place: { intensity: 0.65, duration: 40, gap: 40 },
  alarm: { intensity: 0.95, duration: 80, gap: 120 },
  ready: { intensity: 0.4, duration: 26, gap: 40 },
  hit: { intensity: 0.32, duration: 14, gap: 90 },
  detent: { intensity: 0.14, duration: 8, gap: 60 },
  tunnel: { intensity: 0.42, duration: 95, gap: 650 },
};

interface Rumbler {
  pulse?: (intensity: number, duration: number) => Promise<boolean>;
  playEffect?: (type: string, params: Record<string, number>) => Promise<unknown>;
}

export class Haptics {
  enabled = true;
  count = 0;
  last: HapticPulse | null = null;
  private lastAt: Partial<Record<HapticReason, number>> = {};

  constructor(private readonly session: () => XRSession | null) {}

  pulse(reason: HapticReason, hand?: 'left' | 'right' | 'either' | 'none'): boolean {
    if (!this.enabled) return false;
    const pattern = PATTERN[reason];
    const now = performance.now();
    if (now - (this.lastAt[reason] ?? -1000) < pattern.gap) return false;
    this.lastAt[reason] = now;
    this.count += 1;
    const targetHand = reason === 'alarm' || reason === 'ready' || !hand || hand === 'either' || hand === 'none' ? undefined : hand;
    this.last = { reason, intensity: pattern.intensity, duration: pattern.duration, hand: targetHand };
    this.buzz(pattern.intensity, pattern.duration, reason === 'alarm', targetHand);
    return true;
  }

  private buzz(intensity: number, duration: number, alarm: boolean, hand?: 'left' | 'right'): void {
    const session = this.session();
    if (session) {
      for (const source of session.inputSources) {
        if (hand && source.handedness !== hand) continue;
        const pad = source.gamepad as (Gamepad & { hapticActuators?: Rumbler[]; vibrationActuator?: Rumbler }) | null;
        if (!pad) continue;
        const actuator = pad.hapticActuators?.[0];
        try {
          if (actuator?.pulse) void actuator.pulse(intensity, duration);
          else if (pad.vibrationActuator?.playEffect) {
            void pad.vibrationActuator.playEffect('dual-rumble', {
              duration,
              strongMagnitude: intensity,
              weakMagnitude: intensity * 0.65,
            });
          }
        } catch {
          /* an emulator without a motor still records the pulse */
        }
      }
      return;
    }
    if (!coarsePointer() || typeof navigator.vibrate !== 'function') return;
    try {
      navigator.vibrate(alarm ? [duration, 36, duration] : duration);
    } catch {
      /* some browsers reject vibrate without a user gesture */
    }
  }
}

function coarsePointer(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
}
