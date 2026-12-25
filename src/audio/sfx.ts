import type { BuildingKind } from '../sim/defs.ts';
import type { DrillMode } from '../training/catalog.ts';
import type { FieldAudioCue, FieldDrillId } from '../training/field-catalog.ts';
import type { FactionSkin, WeaponVoice } from '../theme/frontier.ts';

/** Where a cue sits on the mesa, and where that point is in the room. */
export interface CuePlace {
  x: number;
  y: number;
  z: number;
  cellX: number;
  cellZ: number;
}

/** The last placed cue, and which ear it is in. Positive side is the right ear. */
export interface Heard {
  kind: 'hit' | 'alarm' | 'ready';
  x: number;
  z: number;
  side: number;
}

/**
 * Listener-relative side of a source. Positive means the source is to the right.
 * `forward` is the direction the head looks, `up` is the head's up.
 */
export function earSide(
  ear: readonly [number, number, number],
  forward: readonly [number, number, number],
  up: readonly [number, number, number],
  source: readonly [number, number, number],
): number {
  let rx = forward[1] * up[2] - forward[2] * up[1];
  let ry = forward[2] * up[0] - forward[0] * up[2];
  let rz = forward[0] * up[1] - forward[1] * up[0];
  const scale = Math.hypot(rx, ry, rz) || 1;
  rx /= scale;
  ry /= scale;
  rz /= scale;
  return (source[0] - ear[0]) * rx + (source[1] - ear[1]) * ry + (source[2] - ear[2]) * rz;
}

/** Synthesized glass-and-brass cues. No samples. */
export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private lastHit = 0;
  private lastBeam = 0;
  private lastSiege = 0;
  private lastGather = 0;
  private volume = 0.75;
  private muted = false;
  private ear: [number, number, number] = [0, 0, 0];
  private look: [number, number, number] = [0, 0, -1];
  private headUp: [number, number, number] = [0, 1, 0];
  private cue: { kind: Heard['kind']; x: number; z: number; at: [number, number, number] } | null = null;
  private side = 0;
  private ambOscs: OscillatorNode[] = [];
  private ambMasterGain: GainNode | null = null;
  private ambNoiseFilter: BiquadFilterNode | null = null;
  private ambNoiseGain: GainNode | null = null;
  private trenchActive = false;
  private tensionGain: GainNode | null = null;
  private tensionLevel = 0;
  private pulseAccum = 0;
  private pulseStep = 0;
  private calmAccum = 0;
  private calmStep = 0;
  private duckUntil = 0;
  private biomeId = 'shattered-mesa';
  private noiseBuf: AudioBuffer | null = null;
  private wsGain: GainNode | null = null;
  private wsOscA: OscillatorNode | null = null;
  private wsOscB: OscillatorNode | null = null;
  private wsNoiseFilter: BiquadFilterNode | null = null;
  private wsNoiseGain: GainNode | null = null;

  setOutput(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.master) {
      this.master.gain.value = this.muted ? 0 : this.volume * 0.3;
    }
  }

  /** The last hit, alarm, or finished hall, heard from its cell. */
  get heard(): Heard | null {
    if (!this.cue) return null;
    return { kind: this.cue.kind, x: this.cue.x, z: this.cue.z, side: this.side };
  }

  /**
   * Park the listener on the head. Desktop uses the orbit camera. A headset uses the
   * same camera once the pose is applied, so turning still points at the cue.
   */
  follow(
    px: number, py: number, pz: number,
    fx: number, fy: number, fz: number,
    ux: number, uy: number, uz: number,
  ): void {
    this.ear = [px, py, pz];
    this.look = [fx, fy, fz];
    this.headUp = [ux, uy, uz];
    this.side = this.cue ? earSide(this.ear, this.look, this.headUp, this.cue.at) : 0;
    const listener = this.ctx?.listener;
    if (!listener) return;
    const set = (param: AudioParam | undefined, value: number, legacy: () => void) => {
      if (param) param.value = value;
      else legacy();
    };
    set(listener.positionX, px, () => listener.setPosition(px, py, pz));
    if (listener.positionX) {
      listener.positionY.value = py;
      listener.positionZ.value = pz;
      listener.forwardX.value = fx;
      listener.forwardY.value = fy;
      listener.forwardZ.value = fz;
      listener.upX.value = ux;
      listener.upY.value = uy;
      listener.upZ.value = uz;
    } else {
      listener.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  resume(): void {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx) {
      const ctx = new Ctx();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : this.volume * 0.3;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.master = master;
      const nLen = Math.floor(ctx.sampleRate * 0.25);
      const nBuf = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nData = nBuf.getChannelData(0);
      for (let i = 0; i < nLen; i++) nData[i] = Math.random() * 2 - 1;
      this.noiseBuf = nBuf;
      this.ambient(ctx, master);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  select(): void {
    this.tone(860, 0.05, 'sine', 0.08);
    this.tone(1280, 0.04, 'triangle', 0.04);
  }

  command(): void {
    this.tone(440, 0.09, 'triangle', 0.1, 700);
  }

  place(): void {
    this.tone(220, 0.12, 'sine', 0.08, 330);
    this.tone(660, 0.1, 'triangle', 0.05);
  }

  ready(place?: CuePlace, owner: 0 | 1 = 0): void {
    const bus = this.bus(place, 'ready');
    if (owner === 0) {
      this.tone(523, 0.08, 'sine', 0.08, undefined, 0, bus);
      this.tone(659, 0.1, 'sine', 0.07, undefined, 0, bus);
      this.tone(784, 0.14, 'triangle', 0.06, undefined, 0, bus);
    } else {
      this.tone(392, 0.09, 'triangle', 0.065, undefined, 0, bus);
      this.tone(466, 0.11, 'triangle', 0.055, undefined, 0, bus);
      this.tone(587, 0.15, 'sine', 0.05, undefined, 0, bus);
    }
  }

  beaconToss(): void {
    this.tone(520, 0.08, 'triangle', 0.07, 780);
    this.tone(240, 0.12, 'sine', 0.05, 160);
  }

  dropImpact(place?: CuePlace): void {
    const bus = this.bus(place, 'ready');
    this.noise(0.16, 180, 0.09, bus);
    this.tone(72, 0.22, 'sine', 0.12, 38, 0, bus);
    this.tone(140, 0.18, 'triangle', 0.06, 60, 0.04, bus);
    this.noise(0.28, 900, 0.04, bus);
  }

  leverClunk(place?: CuePlace): void {
    const bus = this.bus(place, 'ready');
    this.tone(180, 0.07, 'square', 0.08, 90, 0, bus);
    this.tone(420, 0.05, 'triangle', 0.05, 220, 0.03, bus);
    this.noise(0.06, 1400, 0.04, bus);
  }

  trenchDive(): void {
    this.tone(310, 0.14, 'sine', 0.06, 180);
    this.tone(620, 0.1, 'triangle', 0.04, 420);
  }

  tetherLock(place?: CuePlace): void {
    const bus = this.bus(place, 'ready');
    this.tone(420, 0.09, 'triangle', 0.08, 760, 0, bus);
    this.tone(840, 0.14, 'sine', 0.07, 980, 0.05, bus);
    this.noise(0.05, 1600, 0.04, bus);
  }

  deckShift(): void {
    this.tone(260, 0.11, 'sine', 0.05, 390);
  }

  tunnelRumble(place?: CuePlace): void {
    const bus = this.bus(place, 'alarm');
    this.tone(68, 0.38, 'sawtooth', 0.06, 46, 0, bus);
    this.noise(0.32, 160, 0.08, bus);
  }

  railBarrage(place?: CuePlace): void {
    const bus = this.bus(place, 'ready');
    this.tone(1180, 0.14, 'sawtooth', 0.08, 190, 0, bus);
    this.tone(92, 0.34, 'sine', 0.14, 34, 0.06, bus);
    this.noise(0.28, 320, 0.09, bus);
  }

  aegisDome(place?: CuePlace): void {
    const bus = this.bus(place, 'ready');
    this.tone(330, 0.28, 'sine', 0.07, 440, 0, bus);
    this.tone(495, 0.34, 'triangle', 0.055, 660, 0.04, bus);
  }

  relicSpawn(place?: CuePlace): void {
    const bus = this.bus(place, 'ready');
    [587, 740, 880, 1175].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.07, undefined, i * 0.06, bus));
  }

  gather(): void {
    const now = performance.now();
    if (now - this.lastGather < 180) return;
    this.lastGather = now;
    this.tone(1400, 0.04, 'sine', 0.04, 1800);
  }

  /** Ballistic crack, rail snap, bio spit, crystal beam, siege thump, or a plate clang. */
  shot(place: CuePlace | undefined, voice: WeaponVoice): void {
    if (voice === 'rail' || voice === 'crystal') this.prismBeam(place, voice);
    else if (voice === 'siege' || voice === 'melee') this.bastionImpact(place, voice);
    else this.hit(place, voice);
  }

  hit(place?: CuePlace, voice: 0 | 1 | WeaponVoice = 'ballistic'): void {
    const now = performance.now();
    if (now - this.lastHit < 90) return;
    this.lastHit = now;
    const bus = this.bus(place, 'hit');
    const v = coerceVoice(voice, 'ballistic');
    if (v === 'bio') {
      // Varn Brood: wet spit and a low chitter
      this.noise(0.07, 480, 0.05, bus);
      this.tone(186, 0.09, 'sine', 0.04, 90, 0, bus);
      this.tone(640, 0.04, 'triangle', 0.02, 420, 0.03, bus);
      return;
    }
    if (v === 'crystal') {
      this.tone(880, 0.08, 'sine', 0.04, 1320, 0, bus);
      this.tone(1320, 0.1, 'triangle', 0.03, 1760, 0.02, bus);
      return;
    }
    // Redline Corps: crisp ballistic crack and a short radio tick
    this.noise(0.03, 2200, 0.055, bus);
    this.tone(340, 0.045, 'square', 0.03, 140, 0, bus);
    this.tone(1480, 0.03, 'sine', 0.02, undefined, 0.02, bus);
  }

  prismBeam(place?: CuePlace, voice: 0 | 1 | WeaponVoice = 'rail'): void {
    const now = performance.now();
    if (now - this.lastBeam < 120) return;
    this.lastBeam = now;
    const bus = this.bus(place, 'hit');
    const v = coerceVoice(voice, 'rail');
    if (v === 'bio') {
      this.noise(0.09, 360, 0.05, bus);
      this.tone(220, 0.12, 'sawtooth', 0.035, 110, 0, bus);
      return;
    }
    if (v === 'crystal') {
      // Aegis Wardens: resonant harmonic lance
      this.tone(523, 0.16, 'sine', 0.05, 784, 0, bus);
      this.tone(1046, 0.14, 'triangle', 0.035, 1568, 0, bus);
      return;
    }
    // Redline railgun: supersonic crack into a metallic ring
    this.noise(0.025, 3200, 0.06, bus);
    this.tone(2100, 0.06, 'square', 0.04, 420, 0, bus);
    this.tone(880, 0.12, 'sine', 0.03, 220, 0.02, bus);
  }

  bastionImpact(place?: CuePlace, voice: 0 | 1 | WeaponVoice = 'siege'): void {
    const now = performance.now();
    if (now - this.lastSiege < 140) return;
    this.lastSiege = now;
    const bus = this.bus(place, 'hit');
    const v = coerceVoice(voice, 'siege');
    if (v === 'bio') {
      // Brood burrow thump
      this.tone(70, 0.2, 'sine', 0.07, 40, 0, bus);
      this.noise(0.12, 180, 0.05, bus);
      return;
    }
    if (v === 'crystal') {
      this.tone(196, 0.18, 'triangle', 0.06, 98, 0, bus);
      this.tone(784, 0.12, 'sine', 0.03, 392, 0.04, bus);
      return;
    }
    if (v === 'melee') {
      this.tone(210, 0.08, 'square', 0.045, 90, 0, bus);
      this.noise(0.05, 900, 0.04, bus);
      return;
    }
    // Redline siege mech: industrial shock
    this.tone(110, 0.2, 'triangle', 0.08, 48, 0, bus);
    this.noise(0.12, 380, 0.06, bus);
  }

  alarm(place?: CuePlace): void {
    const bus = this.bus(place, 'alarm');
    this.tone(320, 0.16, 'sawtooth', 0.06, 180, 0, bus);
    this.tone(480, 0.18, 'triangle', 0.04, undefined, 0, bus);
  }

  /** Incoming rival wave. Varn chitters and thumps; Aegis rings a harmonic alarm. */
  rivalHorn(place: CuePlace | undefined, skin: FactionSkin): void {
    const bus = this.bus(place, 'alarm');
    if (!this.ctx || !this.master) return;
    this.duck(1.8);
    const dest = bus ?? this.master;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = skin === 'aegis' ? 1400 : 520;
    filter.connect(dest);
    if (skin === 'aegis') {
      this.tone(220, 0.4, 'sine', 0.06, 330, 0, filter);
      this.tone(440, 0.46, 'triangle', 0.04, 660, 0.12, filter);
      this.tone(880, 0.3, 'sine', 0.03, 880, 0.24, filter);
      return;
    }
    this.tone(92, 0.4, 'sine', 0.07, 70, 0, filter);
    this.tone(180, 0.12, 'triangle', 0.03, 240, 0.08, filter);
    this.tone(420, 0.06, 'square', 0.02, 610, 0.16, filter);
    this.noise(0.22, 240, 0.04, filter);
    this.tone(78, 0.5, 'sine', 0.06, 60, 0.28, filter);
  }

  /** @deprecated use rivalHorn. Kept so older call sites still sound the brood. */
  umbraHorn(place?: CuePlace): void {
    this.rivalHorn(place, 'varn');
  }

  win(): void {
    this.duck(2.0);
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.08, undefined, i * 0.08));
  }

  lose(): void {
    this.duck(2.0);
    [392, 349, 311, 220].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.07, undefined, i * 0.1));
  }

  private duck(sec: number): void {
    if (!this.ctx) return;
    this.duckUntil = Math.max(this.duckUntil, this.ctx.currentTime + sec);
  }

  private swell(freq: number, dur: number, peak: number): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t);
    amp.gain.setValueAtTime(0.0005, t);
    amp.gain.linearRampToValueAtTime(Math.max(0.001, peak), t + 0.35);
    amp.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  /**
   * Subtle continuous workshop ambience matched to the active building interior.
   * Pass `null` when exiting a drill back to the tabletop.
   */
  setWorkshopAmbience(kind: BuildingKind | null): void {
    this.resume();
    if (!this.ctx || !this.master) return;
    if (!this.wsGain) {
      this.wsGain = this.ctx.createGain();
      this.wsGain.gain.value = 0;
      this.wsGain.connect(this.master);

      this.wsOscA = this.ctx.createOscillator();
      this.wsOscB = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.045;
      this.wsOscA.type = 'sine';
      this.wsOscB.type = 'triangle';
      this.wsOscA.connect(oscGain);
      this.wsOscB.connect(oscGain);
      oscGain.connect(this.wsGain);
      this.wsOscA.start();
      this.wsOscB.start();

      if (this.noiseBuf) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        src.loop = true;
        this.wsNoiseFilter = this.ctx.createBiquadFilter();
        this.wsNoiseFilter.type = 'bandpass';
        this.wsNoiseFilter.Q.value = 1.6;
        this.wsNoiseGain = this.ctx.createGain();
        this.wsNoiseGain.gain.value = 0.05;
        src.connect(this.wsNoiseFilter);
        this.wsNoiseFilter.connect(this.wsNoiseGain);
        this.wsNoiseGain.connect(this.wsGain);
        src.start();
      }
    }
    const t = this.ctx.currentTime;
    if (!kind) {
      this.wsGain.gain.setTargetAtTime(0, t, 0.14);
      return;
    }
    const cfg =
      kind === 'foundry'
        ? { fA: 68, fB: 102, nf: 145, nq: 0.9, ng: 0.09, level: 0.55 }
        : kind === 'armory'
          ? { fA: 110, fB: 165, nf: 320, nq: 1.4, ng: 0.06, level: 0.45 }
          : kind === 'waystation'
            ? { fA: 92, fB: 184, nf: 480, nq: 2.2, ng: 0.035, level: 0.42 }
            : { fA: 528, fB: 792, nf: 1600, nq: 3.0, ng: 0.02, level: 0.3 };
    this.wsOscA?.frequency.setTargetAtTime(cfg.fA, t, 0.25);
    this.wsOscB?.frequency.setTargetAtTime(cfg.fB, t, 0.25);
    this.wsNoiseFilter?.frequency.setTargetAtTime(cfg.nf, t, 0.25);
    this.wsNoiseFilter?.Q.setTargetAtTime(cfg.nq, t, 0.25);
    this.wsNoiseGain?.gain.setTargetAtTime(cfg.ng, t, 0.25);
    this.wsGain.gain.setTargetAtTime(cfg.level, t, 0.25);
  }

  /** Outdoor field-drill ambience reusing the workshop bus (zero extra persistent audio nodes). */
  setFieldAmbience(drillId: FieldDrillId | null): void {
    this.resume();
    if (!this.ctx || !this.master) return;
    if (!drillId) {
      this.setWorkshopAmbience(null);
      return;
    }
    if (!this.wsGain) this.setWorkshopAmbience('foundry');
    if (!this.wsGain) return;
    const cfg =
      drillId === 'field-tap-vent'
        ? { fA: 82, fB: 123, nf: 2400, nq: 2.0, ng: 0.09, level: 0.44 }
        : drillId === 'field-seismic-stakes'
          ? { fA: 56, fB: 84, nf: 140, nq: 1.0, ng: 0.1, level: 0.46 }
          : drillId === 'field-cipher-relic' || drillId === 'field-splice-warden' || drillId === 'field-tune-dish'
            ? { fA: 294, fB: 441, nf: 1100, nq: 2.8, ng: 0.035, level: 0.36 }
            : { fA: 98, fB: 147, nf: 520, nq: 1.4, ng: 0.06, level: 0.34 };
    const t = this.ctx.currentTime;
    this.wsOscA?.frequency.setTargetAtTime(cfg.fA, t, 0.25);
    this.wsOscB?.frequency.setTargetAtTime(cfg.fB, t, 0.25);
    this.wsNoiseFilter?.frequency.setTargetAtTime(cfg.nf, t, 0.25);
    this.wsNoiseFilter?.Q.setTargetAtTime(cfg.nq, t, 0.25);
    this.wsNoiseGain?.gain.setTargetAtTime(cfg.ng, t, 0.25);
    this.wsGain.gain.setTargetAtTime(cfg.level, t, 0.25);
  }

  /** Distinct synthesized cues for all 10 environmental field drills. */
  fieldAction(cue: FieldAudioCue, combo = 1): void {
    const step = Math.min(10, Math.max(0, combo - 1));
    const mul = Math.pow(2, step / 12);
    switch (cue) {
      case 'slice':
        this.noise(0.08, 2800, 0.055);
        this.tone(920 * mul, 0.08, 'sawtooth', 0.035, 340);
        this.tone(1620, 0.05, 'sine', 0.025, 2240, 0.02);
        break;
      case 'charge':
        this.tone(420, 0.05, 'triangle', 0.05, 640);
        this.tone(1180, 0.045, 'square', 0.025, undefined, 0.04);
        this.tone(1480, 0.045, 'square', 0.025, undefined, 0.11);
        break;
      case 'detonate':
        this.tone(86, 0.36, 'sine', 0.14, 28);
        this.noise(0.32, 220, 0.11);
        this.noise(0.22, 1250, 0.055);
        break;
      case 'dig':
        this.noise(0.14, 640, 0.065);
        this.tone(360 * mul, 0.06, 'triangle', 0.04, 520 * mul);
        this.tone(1280 * mul, 0.07, 'sine', 0.03, undefined, 0.05);
        break;
      case 'valve':
        this.noise(0.24, 2600, 0.07);
        this.tone(240 * mul, 0.14, 'triangle', 0.045, 420 * mul);
        break;
      case 'cipher':
        this.tone(523.25 * mul, 0.14, 'sine', 0.055);
        this.tone(659.25 * mul, 0.18, 'triangle', 0.04, undefined, 0.04);
        this.tone(1046.5 * mul, 0.22, 'sine', 0.03, undefined, 0.08);
        break;
      case 'splice':
        this.noise(0.06, 3400, 0.045);
        this.tone(440, 0.07, 'sawtooth', 0.03, 980);
        this.tone(880 * mul, 0.14, 'sine', 0.05, 1320 * mul, 0.05);
        break;
      case 'rivet':
        this.noise(0.07, 2200, 0.05);
        this.tone(1420, 0.04, 'square', 0.03, 380);
        this.tone(560, 0.08, 'triangle', 0.04, 220, 0.05);
        break;
      case 'weld':
        this.noise(0.16, 3600, 0.06);
        this.tone(280, 0.09, 'sawtooth', 0.032, 620);
        this.tone(840 * mul, 0.1, 'triangle', 0.04, undefined, 0.06);
        break;
      case 'stake':
        this.tone(104, 0.18, 'triangle', 0.1, 44);
        this.noise(0.12, 320, 0.07);
        this.tone(620, 0.06, 'square', 0.025, 290);
        break;
      case 'dish':
        this.tone(740 * mul, 0.09, 'sine', 0.045, 1480 * mul);
        this.tone(1480 * mul, 0.12, 'triangle', 0.03, 1960 * mul, 0.06);
        break;
    }
  }

  /** Soft filtered iris swoosh on entering or leaving a workshop drill. */
  drillDive(entering: boolean): void {
    this.resume();
    if (entering) {
      this.noise(0.28, 620, 0.055);
      this.tone(240, 0.24, 'sine', 0.045, 520);
      this.tone(360, 0.22, 'triangle', 0.03, 740, 0.05);
    } else {
      this.noise(0.24, 980, 0.045);
      this.tone(540, 0.2, 'sine', 0.04, 280);
      this.tone(720, 0.16, 'triangle', 0.028, 420, 0.04);
    }
  }

  drillGrab(mode?: DrillMode): void {
    if (mode === 'strike') {
      // Heavy timber/iron hammer heft
      this.tone(175, 0.06, 'triangle', 0.065, 110);
      this.noise(0.03, 900, 0.028);
    } else if (mode === 'quench') {
      // Metal tongs clink
      this.tone(1180, 0.045, 'triangle', 0.04, 920);
      this.tone(2120, 0.035, 'sine', 0.02);
    } else if (mode === 'assemble') {
      // Crisp brass latch click
      this.tone(680, 0.035, 'square', 0.025, 940);
      this.tone(1020, 0.04, 'triangle', 0.035, undefined, 0.015);
    } else if (mode === 'sort') {
      // Wooden crate pickup thump
      this.tone(240, 0.055, 'triangle', 0.055, 320);
    } else if (mode === 'pump') {
      // Brass valve handle grip
      this.tone(310, 0.045, 'triangle', 0.045, 420);
    } else if (mode === 'align' || mode === 'sequence') {
      // Crystalline optical/cell chime
      this.tone(860, 0.055, 'sine', 0.045, 1240);
    } else {
      this.tone(520, 0.04, 'triangle', 0.05, 740);
    }
  }

  /** Distinct mid-stage ready signal (steam hiss for quench, blown shimmer for kiln). */
  drillReady(mode?: DrillMode): void {
    if (mode === 'quench') {
      this.noise(0.32, 3200, 0.085);
      this.tone(820, 0.2, 'sine', 0.045, 460);
    } else if (mode === 'kiln') {
      this.tone(420, 0.16, 'sine', 0.05, 840);
      this.tone(630, 0.18, 'triangle', 0.035, 1260, 0.04);
      this.noise(0.18, 1800, 0.04);
    } else {
      this.tone(720, 0.09, 'sine', 0.05, 1080);
    }
  }

  drillPlace(combo = 1, mode?: DrillMode): void {
    const step = Math.min(10, Math.max(0, combo - 1));
    const mul = Math.pow(2, step / 12);
    if (mode === 'strike') {
      // Resonant blacksmith anvil clang + spark hiss
      this.tone(680 * (0.96 + (step % 4) * 0.03), 0.16, 'triangle', 0.08);
      this.tone(1140 * (0.96 + (step % 4) * 0.03), 0.14, 'square', 0.03);
      this.tone(1920, 0.09, 'sine', 0.025);
      this.noise(0.06, 2600, 0.045);
    } else if (mode === 'kiln') {
      // Hollow blown glass cylinder ring
      this.tone(540 * mul, 0.16, 'sine', 0.06, 560 * mul);
      this.tone(1080 * mul, 0.12, 'triangle', 0.035);
      this.noise(0.08, 1900, 0.025);
    } else if (mode === 'quench') {
      // Crisp tempered crystalline chime + steam puff
      this.noise(0.16, 2900, 0.05);
      this.tone(920 * mul, 0.14, 'sine', 0.055, 1380 * mul);
      this.tone(1840 * mul, 0.1, 'triangle', 0.025, undefined, 0.03);
    } else if (mode === 'assemble') {
      // Mechanical brass snap + lock chord
      this.tone(360, 0.04, 'square', 0.035, 180);
      this.tone(740 * mul, 0.09, 'triangle', 0.055, 980 * mul, 0.025);
      if (combo % 3 === 0) {
        this.tone(1110, 0.2, 'sine', 0.045, undefined, 0.05);
        this.tone(1480, 0.24, 'triangle', 0.03, undefined, 0.09);
      }
    } else if (mode === 'sort') {
      // Wooden crate drop + falling chute whoosh + confirmation ping
      this.tone(190, 0.07, 'triangle', 0.06, 110);
      this.noise(0.11, 760, 0.04);
      this.tone(820 * mul, 0.07, 'sine', 0.045, 1120 * mul, 0.04);
    } else if (mode === 'pump') {
      // Hydraulic flux hiss + rising manifold pitch
      this.noise(0.14, 1500, 0.055);
      this.tone(240 * mul, 0.1, 'sawtooth', 0.03, 420 * mul);
      this.tone(480 * mul, 0.08, 'sine', 0.035, 640 * mul, 0.03);
    } else if (mode === 'align') {
      // Pure mirror ping + humming laser-lock chord
      this.tone(880 * mul, 0.16, 'sine', 0.055);
      this.tone(1320 * mul, 0.2, 'triangle', 0.035, undefined, 0.03);
      this.tone(1760 * mul, 0.22, 'sine', 0.025, undefined, 0.06);
    } else if (mode === 'sequence') {
      // Capacitor charge lock
      this.tone(380 * mul, 0.08, 'sawtooth', 0.028, 760 * mul);
      this.tone(760 * mul, 0.11, 'sine', 0.045, 1140 * mul, 0.03);
    } else {
      this.tone(760 * mul, 0.06, 'sine', 0.065, 1120 * mul);
      this.tone(1140 * mul, 0.055, 'triangle', 0.035);
    }
  }

  drillMiss(mode?: DrillMode): void {
    if (mode === 'sort') {
      // Wooden rejection clonk
      this.tone(155, 0.09, 'square', 0.04, 85);
      this.tone(110, 0.08, 'triangle', 0.04, 70, 0.05);
    } else {
      this.tone(180, 0.07, 'sine', 0.04, 90);
    }
  }

  drillDone(mode?: DrillMode): void {
    const base = mode === 'align' || mode === 'sequence' ? 523.25 : mode === 'strike' ? 392 : 440;
    this.tone(base, 0.12, 'sine', 0.06);
    this.tone(base * 1.25, 0.14, 'triangle', 0.05, undefined, 0.06);
    this.tone(base * 1.5, 0.18, 'sine', 0.05, undefined, 0.12);
    this.tone(base * 2, 0.24, 'triangle', 0.04, undefined, 0.18);
  }

  /** Hits, the alarm, and a finished hall go through a panner. Everything else stays on the master bus. */
  private bus(place: CuePlace | undefined, kind: Heard['kind']): AudioNode | null {
    this.resume();
    if (!this.master || !this.ctx) return null;
    if (!place) return this.master;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 0.5;
    panner.maxDistance = 8;
    panner.rolloffFactor = 0.7;
    panner.coneInnerAngle = 360;
    panner.coneOuterGain = 1;
    panner.positionX.value = place.x;
    panner.positionY.value = place.y;
    panner.positionZ.value = place.z;
    panner.connect(this.master);
    window.setTimeout(() => {
      try {
        panner.disconnect();
      } catch {
        /* already disconnected */
      }
    }, 650);
    this.cue = { kind, x: place.cellX, z: place.cellZ, at: [place.x, place.y, place.z] };
    this.side = earSide(this.ear, this.look, this.headUp, this.cue.at);
    return panner;
  }

  private tone(freq: number, dur: number, type: OscillatorType, gain: number, slide?: number, delay = 0, dest?: AudioNode | null): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slide), t + dur);
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(amp);
    amp.connect(dest ?? this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private noise(dur: number, freq: number, gain: number, dest?: AudioNode | null): void {
    if (!this.ctx || !this.master || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = freq;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(amp);
    amp.connect(dest ?? this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  setBiome(mapId: string): void {
    this.biomeId = mapId;
    if (!this.ctx || !this.ambOscs.length) return;
    const freqs = this.biomeFreqs(mapId);
    const t = this.ctx.currentTime;
    this.ambOscs.forEach((osc, i) => {
      osc.frequency.setTargetAtTime(freqs[i] ?? 110, t, 0.35);
    });
    if (this.ambNoiseFilter && this.ambNoiseGain) {
      const bed = this.biomeBed(mapId);
      const q = this.trenchActive ? Math.max(0.65, bed.q * 0.7) : bed.q;
      const gain = this.trenchActive ? bed.gain * 2.15 : bed.gain;
      this.ambNoiseFilter.type = bed.type;
      this.ambNoiseFilter.frequency.setTargetAtTime(bed.freq, t, 0.4);
      this.ambNoiseFilter.Q.setTargetAtTime(q, t, 0.4);
      this.ambNoiseGain.gain.setTargetAtTime(gain, t, 0.4);
    }
  }

  /** Shift ambient wind/rumble bed when diving between tabletop overview and human-scale Trench Zoom. */
  setTrenchScale(inTrench: boolean): void {
    this.trenchActive = inTrench;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.ambMasterGain) {
      this.ambMasterGain.gain.setTargetAtTime(inTrench ? 0.052 : 0.035, t, 0.45);
    }
    if (this.ambNoiseFilter && this.ambNoiseGain) {
      const bed = this.biomeBed(this.biomeId);
      this.ambNoiseFilter.Q.setTargetAtTime(inTrench ? Math.max(0.65, bed.q * 0.7) : bed.q, t, 0.45);
      this.ambNoiseGain.gain.setTargetAtTime(inTrench ? bed.gain * 2.15 : bed.gain, t, 0.45);
    }
  }

  /** Ramp subtle low-end battle tension (0 = calm, 1 = active clash / contested Obelisk / Foundry siege). */
  setTension(level: number): void {
    const clamped = Math.max(0, Math.min(1, level));
    this.tensionLevel = clamped;
    if (!this.ctx || !this.tensionGain) return;
    this.tensionGain.gain.setTargetAtTime(clamped * 0.045, this.ctx.currentTime, 0.4);
  }

  /**
   * Advance the procedural adaptive soundtrack:
   * - Calm (tension <= 0.35): gentle biome-tuned harmonic swells breathing during economy building.
   * - Combat (tension > 0.35): glass-marimba & muted tabletop drum pulse scaling with clash intensity.
   * Ducks cleanly during horn/victory/defeat stingers.
   */
  tick(dt: number): void {
    if (this.muted || !this.ctx || !this.master || this.ctx.state !== 'running') {
      this.pulseAccum = 0;
      this.calmAccum = 0;
      return;
    }
    if (this.ctx.currentTime < this.duckUntil) return;
    const clampedDt = Math.min(0.1, dt);
    if (this.tensionLevel <= 0.35) {
      this.pulseAccum = 0;
      this.calmAccum += clampedDt;
      if (this.calmAccum >= 3.4) {
        this.calmAccum -= 3.4;
        const [root, fifth] = this.biomeFreqs(this.biomeId);
        const ratios = [1, 1.5, 2, 1.25];
        const mul = ratios[this.calmStep++ % ratios.length];
        const calmScale = 1 - this.tensionLevel / 0.35;
        this.swell(root * 2 * mul * 0.5, 2.4, 0.014 * Math.max(0.2, calmScale));
        this.swell(fifth * mul, 2.1, 0.008 * Math.max(0.2, calmScale));
      }
      return;
    }
    this.calmAccum = 0;
    const intensity = Math.min(1, (this.tensionLevel - 0.35) / 0.65);
    const stepInterval = 0.48 - intensity * 0.16;
    this.pulseAccum += clampedDt;
    if (this.pulseAccum < stepInterval) return;
    this.pulseAccum -= stepInterval;

    const step = this.pulseStep++ % 8;
    const [root] = this.biomeFreqs(this.biomeId);
    // Warm muted tabletop drum on strong beats (and syncopated pulse at climax)
    if (step === 0 || step === 4 || (intensity > 0.65 && (step === 2 || step === 6))) {
      const strong = step === 0 || step === 4;
      this.tone(strong ? 82 : 68, strong ? 0.12 : 0.08, 'triangle', (strong ? 0.032 : 0.018) * (0.55 + intensity * 0.45), 42);
    }
    // Delicate glass-marimba motif derived from the active biome harmonic series
    const motif = [2, 0, 3, 2.5, 0, 4, 3, 2.5];
    const ratio = motif[step];
    if (ratio && (intensity > 0.35 || step === 0 || step === 3 || step === 5)) {
      const freq = root * ratio;
      this.tone(freq, 0.095, 'sine', 0.014 * (0.5 + intensity * 0.5));
      if (intensity > 0.6) {
        this.tone(freq * 1.5, 0.06, 'triangle', 0.007 * intensity);
      }
    }
  }

  private biomeFreqs(mapId: string): [number, number, number] {
    if (mapId === 'twin-spires') return [130.8, 196.0, 293.7];
    if (mapId === 'sun-basin') return [98.0, 146.8, 196.0];
    if (mapId === 'frost-rift') return [146.8, 220.0, 329.6];
    if (mapId === 'mirror-atoll') return [164.8, 246.9, 370.0];
    if (mapId === 'stepped-quarry') return [116.5, 174.6, 261.6];
    return [110, 164.8, 220];
  }

  private biomeBed(mapId: string): { type: BiquadFilterType; freq: number; q: number; gain: number } {
    if (mapId === 'sun-basin') return { type: 'lowpass', freq: 165, q: 0.9, gain: 0.018 };
    if (mapId === 'frost-rift') return { type: 'bandpass', freq: 1650, q: 3.2, gain: 0.008 };
    if (mapId === 'twin-spires') return { type: 'bandpass', freq: 290, q: 2.8, gain: 0.012 };
    if (mapId === 'mirror-atoll') return { type: 'bandpass', freq: 620, q: 0.85, gain: 0.01 };
    if (mapId === 'stepped-quarry') return { type: 'bandpass', freq: 340, q: 2.0, gain: 0.011 };
    return { type: 'bandpass', freq: 430, q: 1.5, gain: 0.01 };
  }

  private ambient(ctx: AudioContext, master: GainNode): void {
    const amp = ctx.createGain();
    amp.gain.value = this.trenchActive ? 0.052 : 0.035;
    amp.connect(master);
    this.ambMasterGain = amp;
    this.ambOscs = [];
    const freqs = this.biomeFreqs(this.biomeId);
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.4 : 0.18;
      osc.connect(g);
      g.connect(amp);
      osc.start();
      this.ambOscs.push(osc);
    });
    // Gentle biome surface ambience bed (filtered noise — wind, caldera rumble, frost shimmer, or lagoon wash)
    const bedLen = Math.floor(ctx.sampleRate * 2);
    const bedBuf = ctx.createBuffer(1, bedLen, ctx.sampleRate);
    const bedData = bedBuf.getChannelData(0);
    for (let i = 0; i < bedLen; i++) bedData[i] = Math.random() * 2 - 1;
    const bedSrc = ctx.createBufferSource();
    bedSrc.buffer = bedBuf;
    bedSrc.loop = true;
    const bedFilter = ctx.createBiquadFilter();
    const bedCfg = this.biomeBed(this.biomeId);
    bedFilter.type = bedCfg.type;
    bedFilter.frequency.value = bedCfg.freq;
    bedFilter.Q.value = bedCfg.q;
    const bedGain = ctx.createGain();
    bedGain.gain.value = bedCfg.gain;
    bedSrc.connect(bedFilter);
    bedFilter.connect(bedGain);
    bedGain.connect(master);
    bedSrc.start();
    this.ambNoiseFilter = bedFilter;
    this.ambNoiseGain = bedGain;

    const tOsc = ctx.createOscillator();
    tOsc.type = 'triangle';
    tOsc.frequency.value = 73.4;
    const tGain = ctx.createGain();
    tGain.gain.value = 0;
    tOsc.connect(tGain);
    tGain.connect(master);
    tOsc.start();
    this.tensionGain = tGain;
  }
}

function coerceVoice(value: 0 | 1 | WeaponVoice, whenPlayer: WeaponVoice): WeaponVoice {
  if (value === 0) return whenPlayer;
  if (value === 1) return 'bio';
  return value;
}
