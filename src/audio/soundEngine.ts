"use client";

const STORAGE_VOLUME_KEY = "gambit.audio.volume";
const STORAGE_MUTED_KEY = "gambit.audio.muted";

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.7;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;

  private whiteNoise: AudioBuffer | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private brownNoise: AudioBuffer | null = null;

  private volume = 0.75;
  private muted = false;
  private listenersAttached = false;
  private hydrated = false;

  constructor() {
    this.hydrateFromStorage();
  }

  private hydrateFromStorage(): void {
    if (this.hydrated || typeof window === "undefined") return;
    this.hydrated = true;
    try {
      const savedVol = window.localStorage.getItem(STORAGE_VOLUME_KEY);
      if (savedVol !== null) {
        this.volume = clamp01(parseFloat(savedVol));
      }
      const savedMuted = window.localStorage.getItem(STORAGE_MUTED_KEY);
      if (savedMuted !== null) {
        this.muted = savedMuted === "true";
      }
    } catch {
      // ignore storage errors
    }
  }

  private persist(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_VOLUME_KEY, String(this.volume));
      window.localStorage.setItem(STORAGE_MUTED_KEY, String(this.muted));
    } catch {
      // ignore storage errors
    }
  }

  public attachUnlockListeners(): void {
    if (this.listenersAttached || typeof window === "undefined") return;
    this.listenersAttached = true;

    const handleGesture = () => {
      this.unlock();
      if (this.ctx && this.ctx.state === "running") {
        window.removeEventListener("pointerdown", handleGesture, true);
        window.removeEventListener("keydown", handleGesture, true);
      }
    };

    window.addEventListener("pointerdown", handleGesture, true);
    window.addEventListener("keydown", handleGesture, true);
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    this.hydrateFromStorage();

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      try {
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.setValueAtTime(-12, ctx.currentTime);
        compressor.knee.setValueAtTime(16, ctx.currentTime);
        compressor.ratio.setValueAtTime(6, ctx.currentTime);
        compressor.attack.setValueAtTime(0.003, ctx.currentTime);
        compressor.release.setValueAtTime(0.18, ctx.currentTime);

        const master = ctx.createGain();
        master.gain.setValueAtTime(this.muted ? 0 : this.volume, ctx.currentTime);

        compressor.connect(master);
        master.connect(ctx.destination);

        this.ctx = ctx;
        this.compressor = compressor;
        this.masterGain = master;
        this.initNoiseBuffers(ctx);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  /** Pre-generate white, pink, and brown noise buffers ONCE on init (zero GC during gameplay) */
  private initNoiseBuffers(ctx: AudioContext): void {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;

    // White noise
    const white = ctx.createBuffer(1, length, sampleRate);
    const wData = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      wData[i] = Math.random() * 2 - 1;
    }

    // Pink noise (Paul Kellet filter)
    const pink = ctx.createBuffer(1, length, sampleRate);
    const pData = pink.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < length; i++) {
      const w = wData[i];
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }

    // Brown noise (integrated low-rumble)
    const brown = ctx.createBuffer(1, length, sampleRate);
    const brData = brown.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      lastOut = (lastOut + 0.02 * wData[i]) / 1.02;
      brData[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
    }

    this.whiteNoise = white;
    this.pinkNoise = pink;
    this.brownNoise = brown;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {
        // ignore autoplay block
      });
    }
  }

  public getVolume(): number {
    this.hydrateFromStorage();
    return this.volume;
  }

  public isMuted(): boolean {
    this.hydrateFromStorage();
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = clamp01(v);
    if (this.volume > 0 && this.muted) {
      this.muted = false;
    }
    this.syncMasterGain();
    this.persist();
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    this.syncMasterGain();
    this.persist();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private syncMasterGain(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(
      this.muted ? 0 : this.volume,
      now,
      0.015
    );
  }

  // -------------------------------------------------------------------------
  // Synthesis primitives (all routed through compressor -> masterGain)
  // -------------------------------------------------------------------------

  private osc(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    attack = 0.004
  ): void {
    if (!this.ctx || !this.compressor) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, startFreq), startTime);
    if (endFreq !== startFreq) {
      o.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFreq),
        startTime + duration
      );
    }

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(attack, duration * 0.4));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    o.connect(g);
    g.connect(this.compressor);
    o.start(startTime);
    o.stop(startTime + duration + 0.02);
  }

  private noise(
    kind: "white" | "pink" | "brown",
    startTime: number,
    duration: number,
    peakGain: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd?: number,
    q = 1,
    attack = 0.004
  ): void {
    if (!this.ctx || !this.compressor) return;
    const buf =
      kind === "white"
        ? this.whiteNoise
        : kind === "pink"
        ? this.pinkNoise
        : this.brownNoise;
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, startTime);
    filter.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    if (freqEnd !== undefined && freqEnd !== freqStart) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, freqEnd),
        startTime + duration
      );
    }

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(attack, duration * 0.35));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.compressor);

    const offset = Math.random() * 1.1;
    src.start(startTime, offset, duration + 0.03);
  }

  // -------------------------------------------------------------------------
  // Public cue dispatcher
  // -------------------------------------------------------------------------

  public playSfx(cue: string, gain = 1): void {
    if (this.muted || this.volume <= 0.001) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const t = ctx.currentTime;
    const g = Math.max(0.05, Math.min(2.0, gain));

    switch (cue) {
      // ---- Calm surface cues ----
      case "move_wood": {
        // Warm wooden chess piece tap (body resonance + maple click)
        this.osc("triangle", 240, 92, t, 0.065, 0.36 * g, 0.002);
        this.osc("sine", 540, 210, t, 0.032, 0.16 * g, 0.001);
        this.noise("pink", t, 0.035, 0.24 * g, "bandpass", 1550, 900, 2.2, 0.001);
        break;
      }

      case "ui_tick": {
        this.osc("sine", 1120, 740, t, 0.028, 0.09 * g, 0.001);
        break;
      }

      case "check_alert": {
        this.osc("triangle", 587.33, 587.33, t, 0.14, 0.22 * g, 0.004);
        this.osc("triangle", 880, 880, t + 0.075, 0.22, 0.2 * g, 0.004);
        break;
      }

      case "victory_chord": {
        const notes = [261.63, 329.63, 392.0, 523.25];
        notes.forEach((freq, i) => {
          this.osc("triangle", freq, freq, t + i * 0.065, 0.72, 0.16 * g, 0.015);
          this.osc("sine", freq * 2, freq * 2, t + i * 0.065, 0.45, 0.05 * g, 0.02);
        });
        break;
      }

      case "defeat_chord": {
        const notes = [293.66, 261.63, 220.0];
        notes.forEach((freq, i) => {
          this.osc("triangle", freq, freq * 0.985, t + i * 0.11, 0.65, 0.16 * g, 0.015);
        });
        break;
      }

      // ---- Shared / Kinetic cues ----
      case "whoosh": {
        this.noise("pink", t, 0.28, 0.38 * g, "bandpass", 320, 1900, 1.4, 0.04);
        this.noise("white", t + 0.06, 0.22, 0.16 * g, "bandpass", 2200, 480, 1.8, 0.02);
        break;
      }

      case "dropkick_impact": {
        this.osc("sine", 160, 34, t, 0.34, 0.72 * g, 0.002);
        this.osc("sawtooth", 210, 48, t, 0.14, 0.25 * g, 0.002);
        this.noise("white", t, 0.19, 0.52 * g, "lowpass", 2800, 260, 1, 0.002);
        break;
      }

      case "bat_crack": {
        // Crisp wooden baseball bat crack + resonant ping
        this.osc("triangle", 980, 290, t, 0.07, 0.5 * g, 0.001);
        this.osc("sine", 1420, 620, t, 0.09, 0.34 * g, 0.001);
        this.noise("white", t, 0.085, 0.65 * g, "bandpass", 2400, 900, 1.6, 0.001);
        this.osc("sine", 140, 46, t, 0.16, 0.4 * g, 0.002);
        break;
      }

      case "homerun_twinkle": {
        const sparkle = [1046.5, 1318.5, 1567.98, 2093.0, 2637.0];
        sparkle.forEach((f, i) => {
          this.osc("sine", f, f * 1.03, t + i * 0.055, 0.28, 0.18 * g, 0.004);
        });
        break;
      }

      case "bonk_hollow": {
        // Classic cartoon hollow wooden bonk
        this.osc("sine", 210, 590, t, 0.07, 0.56 * g, 0.002);
        this.osc("sine", 590, 280, t + 0.065, 0.18, 0.46 * g, 0.003);
        this.osc("triangle", 820, 410, t, 0.09, 0.22 * g, 0.002);
        this.noise("pink", t, 0.05, 0.28 * g, "bandpass", 1200, 600, 3, 0.001);
        break;
      }

      case "pistol_shot": {
        this.noise("white", t, 0.14, 0.62 * g, "bandpass", 2600, 420, 0.9, 0.001);
        this.osc("sawtooth", 420, 65, t, 0.09, 0.42 * g, 0.001);
        this.osc("sine", 150, 42, t, 0.11, 0.45 * g, 0.001);
        break;
      }

      case "grenade_pin": {
        this.osc("sine", 2400, 3400, t, 0.05, 0.22 * g, 0.001);
        this.osc("triangle", 3800, 1900, t + 0.045, 0.07, 0.2 * g, 0.001);
        break;
      }

      case "grenade_bounce": {
        this.osc("triangle", 460, 220, t, 0.05, 0.26 * g, 0.001);
        this.osc("sine", 1450, 980, t, 0.04, 0.14 * g, 0.001);
        break;
      }

      case "explosion_big": {
        this.osc("sine", 115, 24, t, 0.78, 0.85 * g, 0.003);
        this.osc("sawtooth", 85, 22, t, 0.55, 0.32 * g, 0.004);
        this.noise("brown", t, 0.95, 0.78 * g, "lowpass", 1400, 120, 0.7, 0.003);
        this.noise("white", t, 0.34, 0.54 * g, "bandpass", 1900, 240, 0.8, 0.002);
        break;
      }

      case "explosion_chain": {
        for (let i = 0; i < 3; i++) {
          const dt = i * 0.16;
          this.osc("sine", 105 - i * 10, 24, t + dt, 0.48, 0.66 * g, 0.003);
          this.noise("brown", t + dt, 0.55, 0.62 * g, "lowpass", 1200, 140, 0.8, 0.003);
          this.noise("white", t + dt, 0.2, 0.38 * g, "bandpass", 1600, 320, 0.9, 0.002);
        }
        break;
      }

      // ---- Rook cues ----
      case "missile_lock": {
        for (let i = 0; i < 3; i++) {
          this.osc("square", 1320, 1320, t + i * 0.085, 0.048, 0.16 * g, 0.002);
        }
        this.osc("square", 1760, 1760, t + 0.27, 0.14, 0.2 * g, 0.002);
        break;
      }

      case "missile_launch": {
        this.noise("pink", t, 0.68, 0.55 * g, "bandpass", 750, 2400, 1.3, 0.03);
        this.noise("brown", t, 0.72, 0.45 * g, "lowpass", 420, 900, 0.8, 0.02);
        this.osc("sawtooth", 220, 580, t, 0.45, 0.16 * g, 0.04);
        break;
      }

      case "minigun_spin": {
        this.osc("sawtooth", 70, 310, t, 0.48, 0.22 * g, 0.04);
        this.osc("triangle", 140, 620, t, 0.48, 0.14 * g, 0.04);
        this.noise("pink", t, 0.46, 0.2 * g, "bandpass", 600, 1800, 2.2, 0.04);
        break;
      }

      case "minigun_brrrt": {
        // Rapid Gatling pulse burst
        for (let i = 0; i < 10; i++) {
          const dt = i * 0.042;
          this.osc("sawtooth", 145, 58, t + dt, 0.036, 0.36 * g, 0.001);
          this.noise("white", t + dt, 0.034, 0.46 * g, "bandpass", 2400, 650, 1.1, 0.001);
        }
        break;
      }

      case "tank_fire": {
        // Heavy armor-piercing cannon boom + breech ring
        this.osc("sine", 130, 26, t, 0.62, 0.86 * g, 0.002);
        this.osc("sawtooth", 190, 38, t, 0.24, 0.38 * g, 0.002);
        this.noise("brown", t, 0.75, 0.74 * g, "lowpass", 1600, 130, 0.9, 0.002);
        this.noise("white", t, 0.22, 0.56 * g, "highpass", 1100, 350, 0.8, 0.001);
        this.osc("triangle", 940, 620, t + 0.02, 0.28, 0.14 * g, 0.003);
        break;
      }

      case "anvil_fall": {
        // Classic descending whistle
        this.osc("sine", 1680, 280, t, 0.62, 0.26 * g, 0.015);
        this.osc("triangle", 1700, 290, t, 0.62, 0.08 * g, 0.015);
        break;
      }

      case "anvil_clang": {
        // Metallic iron anvil smash + ringing overtones
        this.osc("sine", 120, 32, t, 0.32, 0.75 * g, 0.002);
        this.noise("white", t, 0.18, 0.52 * g, "bandpass", 2200, 500, 1.2, 0.001);
        const partials = [740, 1185, 1790, 2610, 3420];
        partials.forEach((f, i) => {
          this.osc("square", f, f * 0.992, t, 0.65 - i * 0.08, (0.18 / (i + 1)) * g, 0.001);
        });
        break;
      }

      // ---- Knight cues ----
      case "suplex_slam": {
        this.osc("sine", 150, 25, t, 0.55, 0.88 * g, 0.002);
        this.osc("triangle", 260, 44, t, 0.24, 0.42 * g, 0.002);
        this.noise("brown", t, 0.52, 0.68 * g, "lowpass", 1100, 140, 0.9, 0.002);
        this.noise("white", t, 0.18, 0.42 * g, "bandpass", 1800, 320, 1.1, 0.001);
        break;
      }

      case "uppercut_flame": {
        this.osc("sawtooth", 180, 880, t, 0.34, 0.32 * g, 0.005);
        this.osc("sine", 140, 48, t, 0.22, 0.62 * g, 0.002);
        this.noise("pink", t, 0.42, 0.55 * g, "bandpass", 480, 2600, 1.1, 0.008);
        break;
      }

      case "shotgun_pump": {
        // Iconic ka-chk two-step metallic slide
        this.noise("white", t, 0.06, 0.34 * g, "bandpass", 2100, 1100, 2.5, 0.002);
        this.osc("triangle", 520, 310, t, 0.055, 0.22 * g, 0.001);
        this.noise("white", t + 0.11, 0.075, 0.42 * g, "bandpass", 2800, 1400, 2.2, 0.002);
        this.osc("triangle", 680, 420, t + 0.11, 0.065, 0.26 * g, 0.001);
        break;
      }

      case "shotgun_blast": {
        this.osc("sine", 145, 28, t, 0.42, 0.86 * g, 0.002);
        this.noise("white", t, 0.34, 0.76 * g, "lowpass", 4200, 280, 0.8, 0.001);
        this.noise("brown", t, 0.48, 0.62 * g, "lowpass", 950, 140, 0.8, 0.002);
        break;
      }

      case "roundhouse_whoosh": {
        this.noise("pink", t, 0.36, 0.46 * g, "bandpass", 260, 2400, 2.0, 0.03);
        this.osc("sine", 240, 620, t, 0.18, 0.2 * g, 0.02);
        this.osc("sine", 620, 160, t + 0.16, 0.2, 0.2 * g, 0.01);
        break;
      }

      // ---- Bishop cues ----
      case "sniper_shot": {
        // Thunderous Intervention-style crack + metallic tail
        this.osc("sine", 190, 28, t, 0.48, 0.88 * g, 0.001);
        this.osc("sawtooth", 920, 110, t, 0.12, 0.42 * g, 0.001);
        this.noise("white", t, 0.24, 0.78 * g, "highpass", 1400, 320, 0.7, 0.001);
        this.noise("brown", t, 0.65, 0.66 * g, "lowpass", 1300, 120, 0.8, 0.002);
        break;
      }

      case "hitmarker": {
        // Ultra-crisp classic MLG dual-tap tick!
        this.osc("triangle", 2650, 1500, t, 0.024, 0.52 * g, 0.001);
        this.noise("white", t, 0.022, 0.44 * g, "bandpass", 4200, 2600, 2.4, 0.001);
        this.osc("triangle", 3200, 1950, t + 0.028, 0.026, 0.42 * g, 0.001);
        break;
      }

      case "scope_beep": {
        this.osc("sine", 1980, 1980, t, 0.055, 0.22 * g, 0.002);
        this.osc("sine", 2970, 2970, t + 0.04, 0.045, 0.14 * g, 0.002);
        break;
      }

      case "shatter": {
        // Crystalline glass/marble shatter burst
        this.noise("white", t, 0.36, 0.56 * g, "highpass", 2800, 900, 1.2, 0.002);
        const shards = [2100, 2780, 3450, 4120, 4950, 3120];
        shards.forEach((f, i) => {
          this.osc("triangle", f, f * 0.78, t + i * 0.022, 0.14, 0.18 * g, 0.001);
        });
        break;
      }

      // ---- Queen cues ----
      case "anime_teleport": {
        // High-speed "shunpo" zip
        this.osc("sine", 320, 2600, t, 0.11, 0.34 * g, 0.002);
        this.noise("white", t, 0.14, 0.44 * g, "bandpass", 1200, 5200, 2.4, 0.002);
        this.osc("sine", 140, 45, t + 0.05, 0.14, 0.36 * g, 0.002);
        break;
      }

      case "anime_glint": {
        // Piercing red eye glint chime ("omae wa")
        this.osc("sine", 2349.32, 2380, t, 0.32, 0.32 * g, 0.002);
        this.osc("triangle", 3520, 3550, t, 0.24, 0.22 * g, 0.002);
        this.osc("sine", 1174.66, 1174.66, t, 0.38, 0.16 * g, 0.003);
        break;
      }

      case "katana_slash": {
        this.noise("white", t, 0.13, 0.44 * g, "bandpass", 4800, 1400, 2.2, 0.001);
        this.osc("sawtooth", 2400, 620, t, 0.11, 0.24 * g, 0.001);
        this.osc("sine", 3600, 1800, t, 0.15, 0.18 * g, 0.001);
        break;
      }

      case "katana_sheathe": {
        // Iconic crisp metallic "shing-click"
        this.osc("sine", 1850, 2950, t, 0.09, 0.22 * g, 0.002);
        this.osc("triangle", 3700, 3680, t + 0.08, 0.22, 0.3 * g, 0.001);
        this.noise("white", t + 0.075, 0.035, 0.32 * g, "bandpass", 5200, 3000, 3.0, 0.001);
        break;
      }

      case "laser_charge": {
        this.osc("sawtooth", 120, 1480, t, 0.85, 0.26 * g, 0.06);
        this.osc("sine", 240, 2960, t, 0.85, 0.18 * g, 0.06);
        this.noise("pink", t, 0.8, 0.2 * g, "bandpass", 400, 3200, 2.5, 0.05);
        break;
      }

      case "laser_beam": {
        this.osc("sawtooth", 96, 62, t, 0.85, 0.46 * g, 0.008);
        this.osc("square", 192, 124, t, 0.85, 0.22 * g, 0.008);
        this.osc("sine", 54, 34, t, 0.9, 0.68 * g, 0.006);
        this.noise("white", t, 0.82, 0.48 * g, "bandpass", 1800, 620, 1.2, 0.01);
        break;
      }

      case "smg_burst": {
        for (let i = 0; i < 6; i++) {
          const dt = i * 0.055;
          this.noise("white", t + dt, 0.045, 0.44 * g, "bandpass", 2800, 800, 1.1, 0.001);
          this.osc("sawtooth", 310, 85, t + dt, 0.04, 0.28 * g, 0.001);
        }
        break;
      }

      case "jet_flyby": {
        this.noise("pink", t, 0.9, 0.56 * g, "bandpass", 260, 2400, 1.4, 0.18);
        this.noise("brown", t + 0.25, 0.75, 0.52 * g, "lowpass", 1200, 180, 0.8, 0.08);
        this.osc("sawtooth", 420, 125, t, 0.88, 0.2 * g, 0.15);
        break;
      }

      case "blackhole_snap": {
        // Sharp golden finger snap + resonant ping
        this.noise("white", t, 0.04, 0.62 * g, "bandpass", 3400, 1400, 2.2, 0.001);
        this.osc("sine", 1568, 784, t, 0.18, 0.28 * g, 0.001);
        break;
      }

      case "blackhole_warp": {
        // Deep gravity warp bend
        this.osc("sine", 140, 38, t, 0.85, 0.58 * g, 0.08);
        this.osc("sawtooth", 72, 165, t, 0.85, 0.2 * g, 0.1);
        this.noise("brown", t, 0.88, 0.48 * g, "bandpass", 180, 740, 3.2, 0.08);
        break;
      }

      case "blackhole_collapse": {
        // Reverse-feel implosion into sub-bass drop
        this.osc("sine", 420, 24, t, 0.62, 0.86 * g, 0.004);
        this.osc("triangle", 880, 52, t, 0.32, 0.36 * g, 0.003);
        this.noise("white", t, 0.28, 0.52 * g, "lowpass", 3600, 160, 1.0, 0.002);
        break;
      }

      // ---- King cues ----
      case "briefcase_beep": {
        this.osc("square", 1480, 1480, t, 0.045, 0.18 * g, 0.001);
        this.osc("square", 1975, 1975, t + 0.065, 0.045, 0.18 * g, 0.001);
        break;
      }

      case "nuke_siren": {
        // Classic air-raid rising & falling siren
        this.osc("sawtooth", 340, 780, t, 0.46, 0.24 * g, 0.03);
        this.osc("sawtooth", 780, 360, t + 0.46, 0.46, 0.22 * g, 0.02);
        this.osc("triangle", 340, 780, t, 0.46, 0.16 * g, 0.03);
        break;
      }

      case "nuke_detonate": {
        // Colossal shockwave thunder
        this.osc("sine", 95, 20, t, 1.35, 0.95 * g, 0.003);
        this.osc("sawtooth", 68, 22, t, 0.9, 0.4 * g, 0.004);
        this.noise("brown", t, 1.5, 0.88 * g, "lowpass", 1800, 95, 0.7, 0.004);
        this.noise("white", t, 0.55, 0.65 * g, "bandpass", 2200, 180, 0.8, 0.002);
        break;
      }

      case "banhammer_slam": {
        // Golden gavel/hammer earth-shattering slam + bell seal
        this.osc("sine", 140, 24, t, 0.64, 0.9 * g, 0.002);
        this.noise("brown", t, 0.6, 0.72 * g, "lowpass", 1300, 140, 0.8, 0.002);
        this.osc("triangle", 523.25, 520, t, 0.72, 0.24 * g, 0.002);
        this.osc("sine", 1046.5, 1040, t, 0.68, 0.18 * g, 0.002);
        this.osc("sine", 1567.98, 1560, t, 0.52, 0.12 * g, 0.002);
        break;
      }

      // ---- Special Chess Move cues ----
      case "crown_pop": {
        this.osc("sine", 540, 1180, t, 0.09, 0.34 * g, 0.002);
        this.osc("triangle", 1620, 920, t + 0.11, 0.16, 0.22 * g, 0.002);
        this.osc("triangle", 1420, 840, t + 0.25, 0.12, 0.16 * g, 0.002);
        break;
      }

      case "promotion_beam": {
        const chord = [392.0, 493.88, 587.33, 783.99];
        chord.forEach((f, i) => {
          this.osc("sine", f, f * 1.5, t + i * 0.04, 0.75, 0.16 * g, 0.05);
        });
        this.noise("pink", t, 0.7, 0.2 * g, "bandpass", 600, 3200, 2.0, 0.08);
        break;
      }

      case "promotion_burst": {
        const chord = [523.25, 659.25, 783.99, 1046.5];
        chord.forEach((f) => {
          this.osc("triangle", f, f, t, 0.58, 0.2 * g, 0.004);
        });
        this.osc("sine", 140, 38, t, 0.32, 0.55 * g, 0.002);
        this.noise("white", t, 0.22, 0.32 * g, "highpass", 1800, 600, 1.0, 0.002);
        break;
      }

      case "slap_snipe": {
        // Crisp dramatic slap + stealth zap
        this.noise("white", t, 0.09, 0.7 * g, "bandpass", 2900, 900, 1.3, 0.001);
        this.osc("triangle", 760, 160, t, 0.08, 0.44 * g, 0.001);
        this.osc("sine", 160, 45, t, 0.14, 0.42 * g, 0.001);
        break;
      }

      default: {
        // Graceful fallback synth so unknown cues never fail silently
        this.osc("triangle", 420, 140, t, 0.14, 0.28 * g, 0.003);
        this.noise("pink", t, 0.09, 0.2 * g, "bandpass", 1400, 500, 1.5, 0.002);
        break;
      }
    }
  }
}

export const soundEngine = new ProceduralSoundEngine();

export function playSfx(cue: string, gain?: number): void {
  soundEngine.playSfx(cue, gain);
}
