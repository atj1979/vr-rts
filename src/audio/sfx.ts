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
  private ambNoiseFilter: BiquadFilterNode | null = null;
  private ambNoiseGain: GainNode | null = null;
  private tensionGain: GainNode | null = null;
  private tensionLevel = 0;
  private pulseAccum = 0;
  private pulseStep = 0;
  private biomeId = 'shattered-mesa';
  private noiseBuf: AudioBuffer | null = null;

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

  hit(place?: CuePlace, owner: 0 | 1 = 0): void {
    const now = performance.now();
    if (now - this.lastHit < 90) return;
    this.lastHit = now;
    const bus = this.bus(place, 'hit');
    if (owner === 0) {
      // Lumen: bright crisp glass-brass tap
      this.noise(0.045, 1180, 0.048, bus);
      this.tone(265, 0.055, 'triangle', 0.036, 185, 0, bus);
    } else {
      // Umbra: darker hollow obsidian crack
      this.noise(0.055, 620, 0.042, bus);
      this.tone(142, 0.068, 'sawtooth', 0.028, 92, 0, bus);
    }
  }

  prismBeam(place?: CuePlace, owner: 0 | 1 = 0): void {
    const now = performance.now();
    if (now - this.lastBeam < 120) return;
    this.lastBeam = now;
    const bus = this.bus(place, 'hit');
    if (owner === 0) {
      // Lumen: bright glass-harp major fifth shimmer
      this.tone(1140, 0.14, 'triangle', 0.055, 660, 0, bus);
      this.tone(1710, 0.11, 'sine', 0.035, 990, 0, bus);
    } else {
      // Umbra: darker obsidian crystal resonance
      this.tone(740, 0.15, 'sawtooth', 0.042, 415, 0, bus);
      this.tone(1110, 0.12, 'triangle', 0.03, 590, 0, bus);
    }
  }

  bastionImpact(place?: CuePlace, owner: 0 | 1 = 0): void {
    const now = performance.now();
    if (now - this.lastSiege < 140) return;
    this.lastSiege = now;
    const bus = this.bus(place, 'hit');
    if (owner === 0) {
      // Lumen: heavy brass-anvil shock thump
      this.tone(128, 0.21, 'triangle', 0.08, 56, 0, bus);
      this.noise(0.13, 420, 0.058, bus);
    } else {
      // Umbra: deep seismic obsidian slam
      this.tone(92, 0.24, 'sawtooth', 0.072, 38, 0, bus);
      this.noise(0.15, 240, 0.058, bus);
    }
  }

  alarm(place?: CuePlace): void {
    const bus = this.bus(place, 'alarm');
    this.tone(320, 0.16, 'sawtooth', 0.06, 180, 0, bus);
    this.tone(480, 0.18, 'triangle', 0.04, undefined, 0, bus);
  }

  win(): void {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'sine', 0.08, undefined, i * 0.08));
  }

  lose(): void {
    [392, 349, 311, 220].forEach((f, i) => this.tone(f, 0.28, 'triangle', 0.07, undefined, i * 0.1));
  }

  drillGrab(): void {
    this.tone(520, 0.04, 'triangle', 0.05, 740);
  }

  drillPlace(combo = 1): void {
    const step = Math.min(10, Math.max(0, combo - 1));
    const mul = Math.pow(2, step / 12);
    this.tone(760 * mul, 0.06, 'sine', 0.065, 1120 * mul);
    this.tone(1140 * mul, 0.055, 'triangle', 0.035);
  }

  drillMiss(): void {
    this.tone(180, 0.07, 'sine', 0.04, 90);
  }

  drillDone(): void {
    this.tone(440, 0.1, 'sine', 0.06);
    this.tone(660, 0.14, 'triangle', 0.05, undefined, 0.06);
    this.tone(880, 0.18, 'sine', 0.04, undefined, 0.12);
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
      this.ambNoiseFilter.type = bed.type;
      this.ambNoiseFilter.frequency.setTargetAtTime(bed.freq, t, 0.4);
      this.ambNoiseFilter.Q.setTargetAtTime(bed.q, t, 0.4);
      this.ambNoiseGain.gain.setTargetAtTime(bed.gain, t, 0.4);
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
   * Advance the procedural battle-climax music pulse.
   * Silent when calm (tension <= 0.35), muted, or paused; plays a subtle biome-tuned
   * glass-marimba & low-drum rhythm during clashes, Obelisk contests, and sieges.
   */
  tick(dt: number): void {
    if (this.tensionLevel <= 0.35 || this.muted || !this.ctx || !this.master || this.ctx.state !== 'running') {
      this.pulseAccum = 0;
      return;
    }
    const intensity = Math.min(1, (this.tensionLevel - 0.35) / 0.65);
    const stepInterval = 0.48 - intensity * 0.16;
    this.pulseAccum += Math.min(0.1, dt);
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
    amp.gain.value = 0.035;
    amp.connect(master);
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
