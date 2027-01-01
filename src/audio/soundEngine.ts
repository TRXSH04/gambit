"use client";

import type { AudioIntensityMode } from "@/types/kill";

const STORAGE_VOLUME_KEY = "gambit.audio.volume";
const STORAGE_MUTED_KEY = "gambit.audio.muted";
const STORAGE_INTENSITY_KEY = "gambit.audio.intensity";

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0.75;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function clampPan(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < -1 ? -1 : n > 1 ? 1 : n;
}

function isAudioIntensityMode(value: unknown): value is AudioIntensityMode {
  return value === "unhinged" || value === "balanced";
}

type AudioBus = "calm" | "chaos";

interface VoiceOptions {
  bus?: AudioBus;
  attack?: number;
  pan?: number;
  reverbBoost?: number;
}

class ProceduralSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;

  // Dual-bus architecture (created ONCE on init, zero GC during playback)
  private calmBus: GainNode | null = null;
  private chaosInput: GainNode | null = null;
  private subShelf: BiquadFilterNode | null = null;
  private presenceShelf: BiquadFilterNode | null = null;
  private shaper: WaveShaperNode | null = null;
  private chaosMakeup: GainNode | null = null;

  // Procedural Stereo Arena Reverb send/return
  private reverbSend: GainNode | null = null;
  private reverbDirectSend: GainNode | null = null;
  private reverbConvolver: ConvolverNode | null = null;
  private reverbReturnHPF: BiquadFilterNode | null = null;

  // Pre-generated static buffers & waveshaper curves (zero GC during gameplay)
  private whiteNoise: AudioBuffer | null = null;
  private pinkNoise: AudioBuffer | null = null;
  private brownNoise: AudioBuffer | null = null;
  private arenaImpulse: AudioBuffer | null = null;
  private unhingedCurve: Float32Array<ArrayBuffer> | null = null;
  private balancedCurve: Float32Array<ArrayBuffer> | null = null;

  private volume = 0.75;
  private muted = false;
  private intensity: AudioIntensityMode = "unhinged";
  private listenersAttached = false;
  private hydrated = false;
  private lastHapticAt = 0;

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
      const savedIntensity = window.localStorage.getItem(STORAGE_INTENSITY_KEY);
      if (isAudioIntensityMode(savedIntensity)) {
        this.intensity = savedIntensity;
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
      window.localStorage.setItem(STORAGE_INTENSITY_KEY, this.intensity);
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
        window.removeEventListener("touchstart", handleGesture, true);
        window.removeEventListener("keydown", handleGesture, true);
      }
    };

    window.addEventListener("pointerdown", handleGesture, true);
    window.addEventListener("touchstart", handleGesture, { capture: true, passive: true });
    window.addEventListener("keydown", handleGesture, true);
  }

  public vibrate(pattern: number | number[]): void {
    this.hydrateFromStorage();
    if (this.muted) return;
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      try {
        navigator.vibrate(pattern);
      } catch {
        // ignore vibration errors
      }
    }
  }

  private triggerCueHaptic(cue: string): void {
    if (this.muted || typeof performance === "undefined") return;
    const now = performance.now();
    if (now - this.lastHapticAt < 55) return;

    let pattern: number[] | null = null;
    switch (cue) {
      case "explosion_big":
      case "explosion_chain":
      case "nuke_detonate":
      case "laser_beam":
      case "blackhole_collapse":
      case "tank_fire":
        pattern = [45, 22, 85];
        break;
      case "bonk_hollow":
      case "anvil_clang":
      case "banhammer_slam":
      case "dropkick_impact":
      case "bat_crack":
      case "suplex_slam":
      case "uppercut_flame":
      case "shatter":
      case "promotion_burst":
        pattern = [34, 16, 52];
        break;
      case "hitmarker":
      case "sniper_shot":
      case "shotgun_blast":
      case "slap_snipe":
      case "crown_pop":
        pattern = [22, 12, 38];
        break;
      case "pistol_shot":
      case "minigun_brrrt":
      case "smg_burst":
        pattern = [15, 20, 15];
        break;
      case "katana_slash":
      case "katana_sheathe":
        pattern = [18, 26, 18, 26, 36];
        break;
      case "vine_boom":
      case "time_stop_drop":
      case "missile_lock":
      case "nuke_siren":
      case "mlg_airhorn":
        pattern = [22, 28, 30];
        break;
      default:
        return;
    }

    this.lastHapticAt = now;
    this.vibrate(pattern);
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
        const now = ctx.currentTime;

        // Pre-generate static noise buffers, 1.6s stereo arena IR, and asymmetric shaper curves ONCE
        this.initNoiseBuffers(ctx);

        // Master Brickwall Limiter (prevents browser clipping while hitting max loudness)
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.setValueAtTime(-2, now);
        limiter.knee.setValueAtTime(4, now);
        limiter.ratio.setValueAtTime(20, now);
        limiter.attack.setValueAtTime(0.001, now);
        limiter.release.setValueAtTime(0.12, now);

        const master = ctx.createGain();
        master.gain.setValueAtTime(this.muted ? 0 : this.volume, now);

        limiter.connect(master);
        master.connect(ctx.destination);

        // ---- CALM BUS (clean, polite, refined wooden chess audio) ----
        const calmBus = ctx.createGain();
        calmBus.connect(limiter);

        // ---- CHAOS BUS (sub-bass + presence + asymmetric overdrive + arena reverb) ----
        const chaosInput = ctx.createGain();

        const subShelf = ctx.createBiquadFilter();
        subShelf.type = "lowshelf";
        subShelf.frequency.setValueAtTime(90, now);

        const presenceShelf = ctx.createBiquadFilter();
        presenceShelf.type = "highshelf";
        presenceShelf.frequency.setValueAtTime(2800, now);

        const shaper = ctx.createWaveShaper();
        shaper.oversample = "2x";

        const chaosMakeup = ctx.createGain();

        // Crisp low-pass after overdrive: lets punch & clarity through while blocking harsh aliasing
        const chaosLPF = ctx.createBiquadFilter();
        chaosLPF.type = "lowpass";
        chaosLPF.frequency.setValueAtTime(4200, now);
        chaosLPF.Q.setValueAtTime(0.6, now);

        // Parallel Procedural Stereo Arena Reverb
        const reverbSend = ctx.createGain();
        const reverbDirectSend = ctx.createGain();
        reverbDirectSend.gain.setValueAtTime(1.0, now);

        const convolver = ctx.createConvolver();
        if (this.arenaImpulse) {
          convolver.buffer = this.arenaImpulse;
        }

        const reverbHPF = ctx.createBiquadFilter();
        reverbHPF.type = "highpass";
        reverbHPF.frequency.setValueAtTime(45, now);

        const reverbLPF = ctx.createBiquadFilter();
        reverbLPF.type = "lowpass";
        reverbLPF.frequency.setValueAtTime(3200, now);

        // Wire Chaos DSP chain
        chaosInput.connect(subShelf);
        subShelf.connect(presenceShelf);
        presenceShelf.connect(shaper);
        shaper.connect(chaosMakeup);
        chaosMakeup.connect(chaosLPF);
        chaosLPF.connect(limiter);

        // Wire Arena Reverb send/return
        chaosLPF.connect(reverbSend);
        reverbSend.connect(convolver);
        reverbDirectSend.connect(convolver);
        convolver.connect(reverbHPF);
        reverbHPF.connect(reverbLPF);
        reverbLPF.connect(limiter);

        this.ctx = ctx;
        this.masterLimiter = limiter;
        this.masterGain = master;
        this.calmBus = calmBus;
        this.chaosInput = chaosInput;
        this.subShelf = subShelf;
        this.presenceShelf = presenceShelf;
        this.shaper = shaper;
        this.chaosMakeup = chaosMakeup;
        this.reverbSend = reverbSend;
        this.reverbDirectSend = reverbDirectSend;
        this.reverbConvolver = convolver;
        this.reverbReturnHPF = reverbHPF;

        this.syncIntensityDSP(true);
      } catch {
        return null;
      }
    }
    return this.ctx;
  }

  /**
   * Pre-generate white/pink/brown noise buffers, 1.6s stereo stadium arena reverb IR,
   * and asymmetric WaveShaper overdrive curves ONCE on init (zero GC during gameplay).
   */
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

    // Lush 1.6s Stereo Arena Impulse Response (early stadium reflections + damped exponential tail)
    const irLength = Math.floor(sampleRate * 1.6);
    const impulse = ctx.createBuffer(2, irLength, sampleRate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    // Distinct stereo early reflection taps (ms -> gain) for wide arena sense
    const earlyL: Array<[number, number]> = [
      [0.014, 0.72],
      [0.029, 0.54],
      [0.047, 0.44],
      [0.073, 0.32],
    ];
    const earlyR: Array<[number, number]> = [
      [0.018, 0.70],
      [0.034, 0.52],
      [0.056, 0.42],
      [0.081, 0.30],
    ];

    let dampL = 0;
    let dampR = 0;
    for (let i = 0; i < irLength; i++) {
      const progress = i / irLength;
      // Exponential stadium tail with smooth initial bloom
      const bloom = i < sampleRate * 0.012 ? i / (sampleRate * 0.012) : 1;
      const decay = Math.exp(-progress * 4.4) * Math.pow(1 - progress, 1.35) * bloom;
      // Progressive high-frequency air absorption damping
      const lpAlpha = 0.22 + 0.56 * (1 - progress);
      const rawL = (Math.random() * 2 - 1) * decay;
      const rawR = (Math.random() * 2 - 1) * decay;
      dampL = dampL + lpAlpha * (rawL - dampL);
      dampR = dampR + lpAlpha * (rawR - dampR);
      left[i] = dampL * 0.62;
      right[i] = dampR * 0.62;
    }

    for (const [sec, amp] of earlyL) {
      const idx = Math.floor(sec * sampleRate);
      if (idx < irLength) left[idx] += amp;
    }
    for (const [sec, amp] of earlyR) {
      const idx = Math.floor(sec * sampleRate);
      if (idx < irLength) right[idx] += amp;
    }

    // Asymmetric smooth-clipping overdrive curves (zero DC offset at x=0)
    const curveSize = 2048;
    const unhinged = new Float32Array(curveSize);
    const balanced = new Float32Array(curveSize);
    const mid = (curveSize - 1) / 2;

    for (let i = 0; i < curveSize; i++) {
      const x = (i - mid) / mid; // -1 .. +1
      // Unhinged: punchy asymmetric analog/bass-boosted harmonic grit
      const uRaw =
        x >= 0
          ? Math.tanh(x * 3.55 + 0.18 * x * x)
          : Math.tanh(x * 2.65 - 0.1 * x * x);
      unhinged[i] = uRaw / Math.tanh(3.73);

      // Balanced: lighter musical warmth
      const bRaw =
        x >= 0 ? Math.tanh(x * 1.48) : Math.tanh(x * 1.32);
      balanced[i] = bRaw / Math.tanh(1.48);
    }
    unhinged[Math.floor(mid)] = 0;
    balanced[Math.floor(mid)] = 0;

    this.whiteNoise = white;
    this.pinkNoise = pink;
    this.brownNoise = brown;
    this.arenaImpulse = impulse;
    this.unhingedCurve = unhinged;
    this.balancedCurve = balanced;
  }

  private syncIntensityDSP(immediate = false): void {
    if (
      !this.ctx ||
      !this.calmBus ||
      !this.chaosInput ||
      !this.subShelf ||
      !this.presenceShelf ||
      !this.shaper ||
      !this.chaosMakeup ||
      !this.reverbSend
    ) {
      return;
    }

    const now = this.ctx.currentTime;
    const isUnhinged = this.intensity === "unhinged";

    // Calm Bus stays polite (~0.42 in unhinged so capture #1 erupts +10 dB hotter!)
    const calmTarget = isUnhinged ? 0.42 : 0.66;
    const chaosDrive = isUnhinged ? 1.65 : 1.04;
    const subDb = isUnhinged ? 10.5 : 5.5;
    const presDb = isUnhinged ? 0.0 : 0.0;
    const makeupTarget = isUnhinged ? 1.3 : 0.98;
    const wetTarget = isUnhinged ? 0.32 : 0.22;

    this.shaper.curve = isUnhinged ? this.unhingedCurve : this.balancedCurve;

    const applyParam = (param: AudioParam, value: number) => {
      param.cancelScheduledValues(now);
      if (immediate) {
        param.setValueAtTime(value, now);
      } else {
        param.setTargetAtTime(value, now, 0.02);
      }
    };

    applyParam(this.calmBus.gain, calmTarget);
    applyParam(this.chaosInput.gain, chaosDrive);
    applyParam(this.subShelf.gain, subDb);
    applyParam(this.presenceShelf.gain, presDb);
    applyParam(this.chaosMakeup.gain, makeupTarget);
    applyParam(this.reverbSend.gain, wetTarget);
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

  public getIntensity(): AudioIntensityMode {
    this.hydrateFromStorage();
    return this.intensity;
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

  public setIntensity(mode: AudioIntensityMode): void {
    this.intensity = isAudioIntensityMode(mode) ? mode : "unhinged";
    this.syncIntensityDSP(false);
    this.persist();
  }

  public toggleIntensity(): AudioIntensityMode {
    const next: AudioIntensityMode =
      this.intensity === "unhinged" ? "balanced" : "unhinged";
    this.setIntensity(next);
    return next;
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
  // Synthesis primitives (Dual-Bus + Stereo Panning + Arena Reverb boost)
  // -------------------------------------------------------------------------

  private connectToBus(node: AudioNode, opts?: VoiceOptions): void {
    if (!this.ctx) return;
    const bus = opts?.bus ?? "chaos";
    const target = bus === "calm" ? this.calmBus : this.chaosInput;
    if (!target) return;

    let outNode: AudioNode = node;
    const pan = opts?.pan ?? 0;
    if (pan !== 0 && typeof this.ctx.createStereoPanner === "function") {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(clampPan(pan), this.ctx.currentTime);
      node.connect(panner);
      outNode = panner;
    }

    outNode.connect(target);

    const reverbBoost = opts?.reverbBoost ?? 0;
    if (bus === "chaos" && reverbBoost > 0.001 && this.reverbDirectSend) {
      const extraSend = this.ctx.createGain();
      extraSend.gain.setValueAtTime(reverbBoost, this.ctx.currentTime);
      outNode.connect(extraSend);
      extraSend.connect(this.reverbDirectSend);
    }
  }

  private osc(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    opts?: VoiceOptions
  ): void {
    if (!this.ctx) return;
    const attack = opts?.attack ?? 0.003;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(16, startFreq), startTime);
    if (endFreq !== startFreq) {
      o.frequency.exponentialRampToValueAtTime(
        Math.max(16, endFreq),
        startTime + duration
      );
    }

    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(
      peakGain,
      startTime + Math.min(attack, duration * 0.4)
    );
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    o.connect(g);
    this.connectToBus(g, opts);
    o.start(startTime);
    o.stop(startTime + duration + 0.025);
  }

  /** FM brass/bell/warp voice for airhorns, cathedral anvils, and time-stop drops */
  private fmOsc(
    carrierType: OscillatorType,
    carrierStart: number,
    carrierEnd: number,
    modFreq: number,
    modDepth: number,
    startTime: number,
    duration: number,
    peakGain: number,
    opts?: VoiceOptions & {
      filterType?: BiquadFilterType;
      filterFreq?: number;
      filterQ?: number;
    }
  ): void {
    if (!this.ctx) return;
    const attack = opts?.attack ?? 0.004;
    const carrier = this.ctx.createOscillator();
    const mod = this.ctx.createOscillator();
    const modGain = this.ctx.createGain();
    const amp = this.ctx.createGain();

    carrier.type = carrierType;
    carrier.frequency.setValueAtTime(Math.max(18, carrierStart), startTime);
    if (carrierEnd !== carrierStart) {
      carrier.frequency.exponentialRampToValueAtTime(
        Math.max(18, carrierEnd),
        startTime + duration
      );
    }

    mod.type = "sine";
    mod.frequency.setValueAtTime(Math.max(10, modFreq), startTime);
    modGain.gain.setValueAtTime(modDepth, startTime);
    modGain.gain.exponentialRampToValueAtTime(
      Math.max(1, modDepth * 0.18),
      startTime + duration
    );

    amp.gain.setValueAtTime(0.0001, startTime);
    amp.gain.linearRampToValueAtTime(
      peakGain,
      startTime + Math.min(attack, duration * 0.3)
    );
    amp.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);

    if (opts?.filterType && opts.filterFreq) {
      const filt = this.ctx.createBiquadFilter();
      filt.type = opts.filterType;
      filt.frequency.setValueAtTime(opts.filterFreq, startTime);
      filt.Q.setValueAtTime(opts.filterQ ?? 2.0, startTime);
      carrier.connect(filt);
      filt.connect(amp);
    } else {
      carrier.connect(amp);
    }

    this.connectToBus(amp, opts);
    mod.start(startTime);
    carrier.start(startTime);
    mod.stop(startTime + duration + 0.03);
    carrier.stop(startTime + duration + 0.03);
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
    opts?: VoiceOptions
  ): void {
    if (!this.ctx) return;
    const buf =
      kind === "white"
        ? this.whiteNoise
        : kind === "pink"
        ? this.pinkNoise
        : this.brownNoise;
    if (!buf) return;

    const attack = opts?.attack ?? 0.003;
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
    g.gain.linearRampToValueAtTime(
      peakGain,
      startTime + Math.min(attack, duration * 0.35)
    );
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    this.connectToBus(g, opts);

    const offset = Math.random() * 1.1;
    src.start(startTime, offset, duration + 0.035);
  }

  // -------------------------------------------------------------------------
  // Public cue dispatcher
  // -------------------------------------------------------------------------

  public playSfx(cue: string, gain = 1): void {
    if (this.muted || this.volume <= 0.001) return;
    this.triggerCueHaptic(cue);
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const t = ctx.currentTime;
    const g = Math.max(0.05, Math.min(2.2, gain));

    switch (cue) {
      // =====================================================================
      // CALM BUS — 100% clean, polite, refined chess audio (ZERO spoilers!)
      // =====================================================================
      case "move_wood": {
        this.osc("triangle", 240, 92, t, 0.065, 0.36 * g, { bus: "calm", attack: 0.002 });
        this.osc("sine", 540, 210, t, 0.032, 0.16 * g, { bus: "calm", attack: 0.001 });
        this.noise("pink", t, 0.035, 0.24 * g, "bandpass", 1550, 900, 2.2, { bus: "calm", attack: 0.001 });
        break;
      }

      case "ui_tick": {
        this.osc("sine", 1120, 740, t, 0.028, 0.09 * g, { bus: "calm", attack: 0.001 });
        break;
      }

      case "check_alert": {
        this.osc("triangle", 587.33, 587.33, t, 0.14, 0.22 * g, { bus: "calm", attack: 0.004 });
        this.osc("triangle", 880, 880, t + 0.075, 0.22, 0.2 * g, { bus: "calm", attack: 0.004 });
        break;
      }

      case "victory_chord": {
        const notes = [261.63, 329.63, 392.0, 523.25];
        notes.forEach((freq, i) => {
          this.osc("triangle", freq, freq, t + i * 0.065, 0.72, 0.16 * g, { bus: "calm", attack: 0.015 });
          this.osc("sine", freq * 2, freq * 2, t + i * 0.065, 0.45, 0.05 * g, { bus: "calm", attack: 0.02 });
        });
        break;
      }

      case "defeat_chord": {
        const notes = [293.66, 261.63, 220.0];
        notes.forEach((freq, i) => {
          this.osc("triangle", freq, freq * 0.985, t + i * 0.11, 0.65, 0.16 * g, { bus: "calm", attack: 0.015 });
        });
        break;
      }

      // =====================================================================
      // NEW SIGNATURE UNHINGED CUES (CHAOS BUS)
      // =====================================================================
      case "vine_boom": {
        // Chest-rattling distorted 60Hz -> 24Hz sub-bass drop + punchy low-mid thud + cavernous dark hall tail
        this.osc("sine", 62, 24, t, 0.95, 1.15 * g, { attack: 0.002, reverbBoost: 0.45 });
        this.osc("triangle", 118, 36, t, 0.42, 0.92 * g, { attack: 0.001, reverbBoost: 0.5 });
        this.osc("sawtooth", 74, 26, t, 0.52, 0.58 * g, { attack: 0.002, pan: -0.25 });
        this.osc("sawtooth", 76, 25, t, 0.52, 0.58 * g, { attack: 0.002, pan: 0.25 });
        // Low-mid chest knock transient
        this.noise("brown", t, 1.1, 0.95 * g, "lowpass", 420, 75, 0.9, { attack: 0.002, reverbBoost: 0.55 });
        this.noise("pink", t, 0.22, 0.52 * g, "bandpass", 280, 95, 1.4, { attack: 0.001, reverbBoost: 0.4 });
        break;
      }

      case "mlg_airhorn": {
        // Iconic triple-stutter detuned FM brass airhorn (BWAA-BWA-BWA-BWAAAAAA!!)
        const pattern: Array<[number, number]> = [
          [0.0, 0.115],
          [0.135, 0.095],
          [0.25, 0.095],
          [0.365, 0.72],
        ];
        const voices: Array<{ detuneRatio: number; pan: number; type: OscillatorType }> = [
          { detuneRatio: 0.988, pan: -0.68, type: "sawtooth" },
          { detuneRatio: 1.0, pan: 0, type: "sawtooth" },
          { detuneRatio: 1.013, pan: 0.68, type: "square" },
        ];
        for (const [offset, dur] of pattern) {
          const st = t + offset;
          for (const v of voices) {
            // Classic airhorn pitch scoop ~402Hz -> 426Hz (G#4) with FM reed bite & horn formant
            this.fmOsc(
              v.type,
              400 * v.detuneRatio,
              426 * v.detuneRatio,
              213 * v.detuneRatio,
              155,
              st,
              dur,
              0.38 * g,
              {
                attack: 0.006,
                pan: v.pan,
                reverbBoost: 0.48,
                filterType: "peaking",
                filterFreq: 1180,
                filterQ: 2.2,
              }
            );
            // Upper brass overtone blaze
            this.osc(
              "sawtooth",
              802 * v.detuneRatio,
              852 * v.detuneRatio,
              st,
              dur * 0.92,
              0.22 * g,
              { attack: 0.006, pan: v.pan * 0.85, reverbBoost: 0.35 }
            );
          }
          // Horn air-burst spit on each stutter attack
          this.noise("white", st, 0.035, 0.34 * g, "bandpass", 2400, 1400, 1.8, { attack: 0.002 });
        }
        break;
      }

      case "time_stop_drop": {
        // JoJo ZA WARUDO downward sub-bass clock-gear warp + pitch-diving tape-stop + titanic sub slam
        // Decelerating stereo clock-gear clicks
        const ticks = [0.0, 0.042, 0.098, 0.175, 0.28];
        ticks.forEach((dt, i) => {
          const pitch = 2400 - i * 320;
          this.osc("square", pitch, pitch * 0.55, t + dt, 0.025, 0.36 * g, {
            attack: 0.001,
            pan: i % 2 === 0 ? -0.5 : 0.5,
            reverbBoost: 0.3,
          });
        });
        // Stereo FM pitch-diving tape-stop warp
        this.fmOsc("sawtooth", 760, 34, 190, 260, t, 0.56, 0.62 * g, {
          attack: 0.004,
          pan: -0.55,
          reverbBoost: 0.45,
          filterType: "lowpass",
          filterFreq: 2400,
          filterQ: 3.5,
        });
        this.fmOsc("sawtooth", 785, 32, 195, 280, t, 0.56, 0.62 * g, {
          attack: 0.004,
          pan: 0.55,
          reverbBoost: 0.45,
          filterType: "lowpass",
          filterFreq: 2400,
          filterQ: 3.5,
        });
        // Vacuum sweep + titanic sub-bass drop
        this.noise("pink", t, 0.62, 0.72 * g, "bandpass", 3200, 95, 2.8, {
          attack: 0.005,
          reverbBoost: 0.4,
        });
        this.osc("sine", 110, 20, t + 0.04, 0.92, 1.15 * g, {
          attack: 0.003,
          reverbBoost: 0.5,
        });
        this.noise("brown", t + 0.04, 0.88, 0.92 * g, "lowpass", 650, 65, 1.0, {
          attack: 0.003,
          reverbBoost: 0.45,
        });
        break;
      }

      // =====================================================================
      // SUPERCHARGED KILL CUES (ALL 45 ON CHAOS BUS)
      // =====================================================================
      case "whoosh": {
        this.noise("pink", t, 0.32, 0.68 * g, "bandpass", 280, 2600, 1.5, { attack: 0.025, pan: -0.45 });
        this.noise("white", t + 0.04, 0.26, 0.44 * g, "bandpass", 2800, 420, 1.8, { attack: 0.015, pan: 0.45 });
        this.osc("sine", 140, 52, t, 0.22, 0.48 * g, { attack: 0.01 });
        break;
      }

      case "dropkick_impact": {
        this.osc("sine", 145, 24, t, 0.56, 1.2 * g, { attack: 0.001, reverbBoost: 0.45 });
        this.osc("sawtooth", 140, 32, t, 0.28, 0.72 * g, { attack: 0.001, pan: -0.35 });
        this.osc("sawtooth", 148, 30, t, 0.28, 0.72 * g, { attack: 0.001, pan: 0.35 });
        this.noise("pink", t, 0.28, 0.85 * g, "lowpass", 1400, 140, 0.9, { attack: 0.001, reverbBoost: 0.35 });
        this.noise("brown", t, 0.55, 0.95 * g, "lowpass", 620, 65, 0.8, { attack: 0.002 });
        break;
      }

      case "bat_crack": {
        // Huge stadium home-run bat crack + booming wood slam + wide echo
        this.osc("triangle", 1180, 260, t, 0.085, 0.85 * g, { attack: 0.001, pan: -0.3, reverbBoost: 0.45 });
        this.osc("sine", 1680, 640, t, 0.12, 0.64 * g, { attack: 0.001, pan: 0.3, reverbBoost: 0.45 });
        this.noise("white", t, 0.11, 0.96 * g, "bandpass", 3200, 880, 1.4, { attack: 0.001, reverbBoost: 0.45 });
        this.osc("sine", 165, 38, t, 0.26, 0.85 * g, { attack: 0.001 });
        break;
      }

      case "homerun_twinkle": {
        const sparkle = [1046.5, 1318.5, 1567.98, 2093.0, 2637.0, 3135.96];
        sparkle.forEach((f, i) => {
          this.osc("sine", f, f * 1.04, t + i * 0.048, 0.36, 0.36 * g, {
            attack: 0.003,
            pan: (i % 2 === 0 ? -0.55 : 0.55),
            reverbBoost: 0.45,
          });
          this.osc("triangle", f * 2, f * 2.02, t + i * 0.048, 0.22, 0.16 * g, {
            attack: 0.003,
            pan: (i % 2 === 0 ? 0.55 : -0.55),
          });
        });
        break;
      }

      case "bonk_hollow": {
        // Hilariously massive bass-boosted reverberant hollow cartoon BONK + springy pitch bounce!
        this.osc("sine", 195, 650, t, 0.075, 0.95 * g, { attack: 0.001, reverbBoost: 0.6 });
        this.osc("sine", 650, 250, t + 0.07, 0.24, 0.88 * g, { attack: 0.002, reverbBoost: 0.6 });
        // Springy comic rebound bounce
        this.osc("sine", 260, 480, t + 0.14, 0.11, 0.52 * g, { attack: 0.002, pan: 0.35, reverbBoost: 0.45 });
        this.osc("triangle", 880, 390, t, 0.12, 0.54 * g, { attack: 0.001, pan: -0.35, reverbBoost: 0.5 });
        // Massive bass-boosted thud underneath
        this.osc("sine", 125, 28, t, 0.45, 1.05 * g, { attack: 0.001, reverbBoost: 0.4 });
        this.noise("pink", t, 0.075, 0.64 * g, "bandpass", 1350, 520, 2.6, { attack: 0.001, reverbBoost: 0.45 });
        break;
      }

      case "pistol_shot": {
        // Snappy loud sideways Glock crack + sharp slide snap + sub kick
        this.noise("white", t, 0.17, 0.96 * g, "bandpass", 3400, 380, 0.85, { attack: 0.001, pan: -0.2, reverbBoost: 0.35 });
        this.noise("pink", t, 0.22, 0.72 * g, "lowpass", 1800, 180, 0.9, { attack: 0.001, pan: 0.2, reverbBoost: 0.3 });
        this.osc("sawtooth", 520, 58, t, 0.11, 0.72 * g, { attack: 0.001 });
        this.osc("sine", 180, 36, t, 0.18, 0.86 * g, { attack: 0.001 });
        break;
      }

      case "grenade_pin": {
        this.osc("sine", 2600, 3900, t, 0.06, 0.48 * g, { attack: 0.001, pan: -0.3, reverbBoost: 0.25 });
        this.osc("triangle", 4200, 2100, t + 0.045, 0.09, 0.44 * g, { attack: 0.001, pan: 0.3, reverbBoost: 0.25 });
        this.noise("white", t + 0.04, 0.04, 0.42 * g, "highpass", 4200, 2600, 1.8, { attack: 0.001 });
        break;
      }

      case "grenade_bounce": {
        this.osc("triangle", 520, 210, t, 0.065, 0.52 * g, { attack: 0.001, reverbBoost: 0.25 });
        this.osc("sine", 1680, 1020, t, 0.055, 0.36 * g, { attack: 0.001, pan: 0.25 });
        this.noise("white", t, 0.03, 0.38 * g, "bandpass", 2800, 1200, 2.0, { attack: 0.001 });
        break;
      }

      case "explosion_big": {
        // Massive stereo blockbuster detonation + earth-shaking sub + debris roar
        this.osc("sine", 130, 20, t, 1.05, 1.15 * g, { attack: 0.001, reverbBoost: 0.5 });
        this.osc("sawtooth", 96, 20, t, 0.72, 0.66 * g, { attack: 0.002, pan: -0.35 });
        this.osc("sawtooth", 92, 21, t, 0.72, 0.66 * g, { attack: 0.002, pan: 0.35 });
        this.noise("white", t, 0.36, 0.96 * g, "bandpass", 2800, 220, 0.75, { attack: 0.001, pan: -0.4, reverbBoost: 0.5 });
        this.noise("pink", t + 0.015, 0.58, 0.88 * g, "lowpass", 2200, 160, 0.8, { attack: 0.002, pan: 0.4, reverbBoost: 0.5 });
        this.noise("brown", t, 1.25, 1.05 * g, "lowpass", 1500, 85, 0.7, { attack: 0.002, reverbBoost: 0.45 });
        break;
      }

      case "explosion_chain": {
        // Stereo rolling carpet-bombing barrage
        const pans = [-0.65, 0.65, -0.25, 0.25];
        for (let i = 0; i < 4; i++) {
          const dt = i * 0.14;
          const p = pans[i];
          this.osc("sine", 125 - i * 10, 20, t + dt, 0.65, 0.96 * g, { attack: 0.002, pan: p * 0.5, reverbBoost: 0.45 });
          this.osc("sawtooth", 86 - i * 6, 22, t + dt, 0.42, 0.52 * g, { attack: 0.002, pan: p });
          this.noise("brown", t + dt, 0.78, 0.92 * g, "lowpass", 1500, 100, 0.75, { attack: 0.002, pan: p, reverbBoost: 0.45 });
          this.noise("white", t + dt, 0.24, 0.76 * g, "bandpass", 2400, 280, 0.85, { attack: 0.001, pan: -p * 0.6 });
        }
        break;
      }

      // ---- Rook cues ----
      case "missile_lock": {
        for (let i = 0; i < 3; i++) {
          this.osc("square", 1420, 1420, t + i * 0.08, 0.052, 0.36 * g, {
            attack: 0.001,
            pan: i === 1 ? 0.35 : -0.35,
            reverbBoost: 0.25,
          });
        }
        this.osc("square", 1980, 1980, t + 0.25, 0.18, 0.44 * g, { attack: 0.001, reverbBoost: 0.35 });
        this.osc("sine", 990, 990, t + 0.25, 0.18, 0.34 * g, { attack: 0.001 });
        break;
      }

      case "missile_launch": {
        this.osc("sine", 150, 38, t, 0.45, 0.88 * g, { attack: 0.003, reverbBoost: 0.35 });
        this.noise("pink", t, 0.78, 0.88 * g, "bandpass", 700, 3200, 1.2, { attack: 0.02, pan: -0.4, reverbBoost: 0.4 });
        this.noise("white", t + 0.03, 0.65, 0.64 * g, "bandpass", 1800, 4200, 1.4, { attack: 0.03, pan: 0.4 });
        this.noise("brown", t, 0.85, 0.84 * g, "lowpass", 520, 1100, 0.8, { attack: 0.015 });
        this.osc("sawtooth", 210, 680, t, 0.52, 0.38 * g, { attack: 0.03 });
        break;
      }

      case "minigun_spin": {
        this.osc("sawtooth", 68, 380, t, 0.52, 0.48 * g, { attack: 0.03, pan: -0.3 });
        this.osc("triangle", 136, 760, t, 0.52, 0.34 * g, { attack: 0.03, pan: 0.3 });
        this.noise("pink", t, 0.5, 0.46 * g, "bandpass", 550, 2400, 2.0, { attack: 0.03, reverbBoost: 0.25 });
        break;
      }

      case "minigun_brrrt": {
        // Warthog A-10 style shredding BRRRRT pulse burst!
        this.osc("sawtooth", 72, 66, t, 0.46, 0.68 * g, { attack: 0.004, reverbBoost: 0.35 });
        for (let i = 0; i < 11; i++) {
          const dt = i * 0.038;
          const p = (i % 2 === 0 ? -0.45 : 0.45);
          this.osc("sawtooth", 175, 52, t + dt, 0.036, 0.66 * g, { attack: 0.001, pan: p });
          this.osc("sine", 110, 36, t + dt, 0.04, 0.62 * g, { attack: 0.001 });
          this.noise("white", t + dt, 0.036, 0.82 * g, "bandpass", 3100, 620, 1.0, { attack: 0.001, pan: -p });
        }
        break;
      }

      case "tank_fire": {
        // Deafening 120mm main battle tank cannon blast + breech clang + stadium boom
        this.osc("sine", 155, 22, t, 0.82, 1.15 * g, { attack: 0.001, reverbBoost: 0.5 });
        this.osc("sawtooth", 220, 32, t, 0.34, 0.72 * g, { attack: 0.001, pan: -0.35 });
        this.osc("sawtooth", 210, 34, t, 0.34, 0.72 * g, { attack: 0.001, pan: 0.35 });
        this.noise("brown", t, 0.95, 1.0 * g, "lowpass", 1900, 100, 0.8, { attack: 0.001, reverbBoost: 0.5 });
        this.noise("white", t, 0.28, 0.92 * g, "highpass", 1200, 320, 0.75, { attack: 0.001, reverbBoost: 0.45 });
        this.fmOsc("triangle", 980, 620, 420, 180, t + 0.02, 0.36, 0.34 * g, { attack: 0.002, reverbBoost: 0.4 });
        break;
      }

      case "anvil_fall": {
        this.osc("sine", 1950, 240, t, 0.64, 0.52 * g, { attack: 0.01, reverbBoost: 0.3 });
        this.osc("triangle", 1980, 248, t, 0.64, 0.26 * g, { attack: 0.01, pan: 0.35 });
        this.noise("pink", t, 0.62, 0.34 * g, "bandpass", 1800, 340, 2.2, { attack: 0.02 });
        break;
      }

      case "anvil_clang": {
        // Thunderous sub-slam + massive distorted cathedral-bell metallic ring!
        this.osc("sine", 140, 24, t, 0.58, 1.1 * g, { attack: 0.001, reverbBoost: 0.55 });
        this.noise("white", t, 0.22, 0.9 * g, "bandpass", 2800, 460, 1.1, { attack: 0.001, reverbBoost: 0.5 });
        const partials = [680, 1140, 1765, 2590, 3480, 4320];
        partials.forEach((f, i) => {
          const pan = (i % 2 === 0 ? -1 : 1) * (0.2 + i * 0.12);
          this.fmOsc("square", f, f * 0.992, f * 1.41, 140, t, 0.95 - i * 0.09, (0.42 / (i * 0.7 + 1)) * g, {
            attack: 0.001,
            pan,
            reverbBoost: 0.6,
          });
        });
        break;
      }

      // ---- Knight cues ----
      case "suplex_slam": {
        // Earth-cracking seismic wrestling mat slam!
        this.osc("sine", 175, 20, t, 0.78, 1.15 * g, { attack: 0.001, reverbBoost: 0.5 });
        this.osc("triangle", 310, 36, t, 0.34, 0.82 * g, { attack: 0.001, pan: -0.3 });
        this.osc("sawtooth", 145, 28, t, 0.42, 0.58 * g, { attack: 0.001, pan: 0.3 });
        this.noise("brown", t, 0.75, 0.98 * g, "lowpass", 1300, 100, 0.85, { attack: 0.001, reverbBoost: 0.5 });
        this.noise("white", t, 0.22, 0.84 * g, "bandpass", 2400, 260, 1.0, { attack: 0.001, reverbBoost: 0.4 });
        break;
      }

      case "uppercut_flame": {
        // Blazing arcade SHORYUKEN fire roar + punch crack
        this.osc("sawtooth", 170, 1080, t, 0.38, 0.62 * g, { attack: 0.003, pan: -0.4, reverbBoost: 0.4 });
        this.osc("sawtooth", 176, 1120, t, 0.38, 0.56 * g, { attack: 0.003, pan: 0.4, reverbBoost: 0.4 });
        this.osc("sine", 175, 38, t, 0.32, 0.96 * g, { attack: 0.001, reverbBoost: 0.35 });
        this.noise("pink", t, 0.52, 0.88 * g, "bandpass", 420, 3400, 1.0, { attack: 0.005, reverbBoost: 0.45 });
        this.noise("white", t, 0.16, 0.72 * g, "highpass", 1800, 700, 1.2, { attack: 0.001 });
        break;
      }

      case "shotgun_pump": {
        // Chunky metallic ka-CHK two-step rack
        this.noise("white", t, 0.065, 0.64 * g, "bandpass", 2400, 1100, 2.2, { attack: 0.001, pan: -0.25, reverbBoost: 0.25 });
        this.osc("triangle", 580, 310, t, 0.06, 0.46 * g, { attack: 0.001, pan: -0.25 });
        this.noise("white", t + 0.11, 0.085, 0.76 * g, "bandpass", 3200, 1300, 2.0, { attack: 0.001, pan: 0.25, reverbBoost: 0.3 });
        this.osc("triangle", 760, 420, t + 0.11, 0.075, 0.52 * g, { attack: 0.001, pan: 0.25 });
        break;
      }

      case "shotgun_blast": {
        // Point-blank 12-gauge thunder cannon!
        this.osc("sine", 175, 22, t, 0.58, 1.12 * g, { attack: 0.001, reverbBoost: 0.45 });
        this.osc("sawtooth", 240, 36, t, 0.24, 0.64 * g, { attack: 0.001 });
        this.noise("white", t, 0.38, 1.05 * g, "lowpass", 5400, 240, 0.75, { attack: 0.001, pan: -0.35, reverbBoost: 0.5 });
        this.noise("pink", t, 0.44, 0.92 * g, "lowpass", 3600, 180, 0.8, { attack: 0.001, pan: 0.35, reverbBoost: 0.5 });
        this.noise("brown", t, 0.65, 0.94 * g, "lowpass", 1100, 110, 0.8, { attack: 0.001 });
        break;
      }

      case "roundhouse_whoosh": {
        this.noise("pink", t, 0.42, 0.82 * g, "bandpass", 240, 3200, 1.8, { attack: 0.02, pan: -0.55, reverbBoost: 0.3 });
        this.noise("white", t + 0.08, 0.32, 0.56 * g, "bandpass", 2800, 380, 1.8, { attack: 0.015, pan: 0.55 });
        this.osc("sawtooth", 220, 740, t, 0.2, 0.42 * g, { attack: 0.015 });
        this.osc("sine", 740, 140, t + 0.16, 0.24, 0.46 * g, { attack: 0.008 });
        break;
      }

      // ---- Bishop cues ----
      case "sniper_shot": {
        // Deafening MW2 Intervention bass-cannon crack + whip transient + roaring stadium echo!
        this.osc("sine", 230, 22, t, 0.68, 1.18 * g, { attack: 0.001, reverbBoost: 0.65 });
        this.osc("sawtooth", 1250, 95, t, 0.14, 0.78 * g, { attack: 0.001, pan: -0.35, reverbBoost: 0.55 });
        this.osc("sawtooth", 1190, 90, t, 0.14, 0.78 * g, { attack: 0.001, pan: 0.35, reverbBoost: 0.55 });
        // Supersonic whip crack
        this.noise("white", t, 0.28, 1.05 * g, "highpass", 1600, 280, 0.7, { attack: 0.001, pan: -0.45, reverbBoost: 0.65 });
        this.noise("white", t + 0.012, 0.26, 0.92 * g, "bandpass", 3600, 480, 0.9, { attack: 0.001, pan: 0.45, reverbBoost: 0.65 });
        // Roaring stadium thunder tail
        this.noise("brown", t, 0.95, 0.98 * g, "lowpass", 1600, 95, 0.75, { attack: 0.002, reverbBoost: 0.6 });
        break;
      }

      case "hitmarker": {
        // Ear-splitting razor-sharp double-layered MLG tick + tight micro sub-punch!
        this.osc("triangle", 2850, 1520, t, 0.026, 0.92 * g, { attack: 0.001, pan: -0.25 });
        this.osc("square", 3150, 1780, t, 0.022, 0.48 * g, { attack: 0.001, pan: 0.25 });
        this.noise("white", t, 0.024, 0.86 * g, "bandpass", 4800, 2800, 2.2, { attack: 0.001 });
        // Second crisp slap 26ms later (classic MLG double-tick)
        this.osc("triangle", 3450, 2050, t + 0.026, 0.028, 0.82 * g, { attack: 0.001, pan: 0.25 });
        this.noise("white", t + 0.026, 0.024, 0.72 * g, "bandpass", 5200, 3100, 2.4, { attack: 0.001 });
        // Micro chest snap so it cuts cleanly through explosions
        this.osc("sine", 150, 52, t, 0.055, 0.56 * g, { attack: 0.001 });
        break;
      }

      case "scope_beep": {
        this.osc("sine", 2150, 2150, t, 0.06, 0.46 * g, { attack: 0.001, pan: -0.25, reverbBoost: 0.25 });
        this.osc("sine", 3225, 3225, t + 0.038, 0.055, 0.36 * g, { attack: 0.001, pan: 0.25, reverbBoost: 0.25 });
        break;
      }

      case "shatter": {
        // Heavy stone/marble crumble boom (zero high-pitch squeak!)
        this.osc("sine", 125, 24, t, 0.42, 1.05 * g, { attack: 0.001, reverbBoost: 0.45 });
        this.noise("brown", t, 0.52, 0.95 * g, "lowpass", 820, 95, 0.9, { attack: 0.001, pan: -0.4, reverbBoost: 0.45 });
        this.noise("pink", t + 0.015, 0.42, 0.72 * g, "lowpass", 1100, 160, 0.9, { attack: 0.001, pan: 0.4, reverbBoost: 0.4 });
        const shards = [280, 390, 510, 640, 440, 720, 330];
        shards.forEach((f, i) => {
          this.osc("triangle", f, f * 0.55, t + i * 0.022, 0.16, 0.32 * g, {
            attack: 0.001,
            pan: (i % 2 === 0 ? -0.65 : 0.65),
            reverbBoost: 0.35,
          });
        });
        break;
      }

      // ---- Queen cues ----
      case "anime_teleport": {
        // High-speed anime "shunpo" flash-step zip
        this.osc("sine", 280, 3100, t, 0.12, 0.64 * g, { attack: 0.001, pan: -0.5, reverbBoost: 0.35 });
        this.noise("white", t, 0.16, 0.78 * g, "bandpass", 1400, 6200, 2.2, { attack: 0.001, pan: 0.5, reverbBoost: 0.35 });
        this.osc("sine", 160, 34, t + 0.04, 0.22, 0.78 * g, { attack: 0.001 });
        break;
      }

      case "anime_glint": {
        // Piercing crimson anime eye-glint chime ("OMAE WA...")
        this.osc("sine", 2349.32, 2395, t, 0.42, 0.58 * g, { attack: 0.001, pan: -0.35, reverbBoost: 0.55 });
        this.osc("triangle", 3520, 3580, t, 0.32, 0.44 * g, { attack: 0.001, pan: 0.35, reverbBoost: 0.55 });
        this.osc("sine", 1174.66, 1174.66, t, 0.48, 0.36 * g, { attack: 0.002, reverbBoost: 0.45 });
        this.osc("sine", 95, 28, t, 0.36, 0.68 * g, { attack: 0.002 });
        break;
      }

      case "katana_slash": {
        // Razor-whip stereo neon katana slice
        const sweepPan = Math.random() > 0.5 ? 0.65 : -0.65;
        this.noise("white", t, 0.16, 0.86 * g, "bandpass", 5400, 1200, 2.0, { attack: 0.001, pan: sweepPan, reverbBoost: 0.45 });
        this.osc("sawtooth", 2900, 580, t, 0.13, 0.56 * g, { attack: 0.001, pan: -sweepPan, reverbBoost: 0.4 });
        this.osc("sine", 4100, 1950, t, 0.18, 0.42 * g, { attack: 0.001, pan: sweepPan * 0.5, reverbBoost: 0.45 });
        this.osc("sine", 165, 42, t, 0.12, 0.58 * g, { attack: 0.001 });
        break;
      }

      case "katana_sheathe": {
        // Iconic razor-sharp metallic "SHING-CLICK" echoing across the void!
        this.osc("sine", 1950, 3250, t, 0.1, 0.52 * g, { attack: 0.001, pan: -0.3, reverbBoost: 0.6 });
        this.fmOsc("triangle", 3850, 3820, 1925, 220, t + 0.078, 0.38, 0.66 * g, {
          attack: 0.001,
          pan: 0.3,
          reverbBoost: 0.65,
        });
        this.noise("white", t + 0.072, 0.045, 0.72 * g, "bandpass", 5800, 3000, 2.8, { attack: 0.001, reverbBoost: 0.55 });
        break;
      }

      case "laser_charge": {
        this.osc("sawtooth", 110, 1760, t, 0.88, 0.52 * g, { attack: 0.04, pan: -0.45, reverbBoost: 0.35 });
        this.osc("sawtooth", 114, 1810, t, 0.88, 0.52 * g, { attack: 0.04, pan: 0.45, reverbBoost: 0.35 });
        this.osc("sine", 220, 3520, t, 0.88, 0.38 * g, { attack: 0.04 });
        this.noise("pink", t, 0.85, 0.46 * g, "bandpass", 360, 4200, 2.4, { attack: 0.04, reverbBoost: 0.35 });
        break;
      }

      case "laser_beam": {
        // Orbital ion cannon sky-to-ground devastation!
        this.osc("sine", 68, 26, t, 1.1, 1.12 * g, { attack: 0.003, reverbBoost: 0.55 });
        this.fmOsc("sawtooth", 104, 58, 52, 95, t, 0.98, 0.78 * g, { attack: 0.004, pan: -0.5, reverbBoost: 0.5 });
        this.fmOsc("sawtooth", 108, 60, 54, 95, t, 0.98, 0.78 * g, { attack: 0.004, pan: 0.5, reverbBoost: 0.5 });
        this.osc("square", 210, 118, t, 0.95, 0.48 * g, { attack: 0.004 });
        this.noise("white", t, 0.96, 0.88 * g, "bandpass", 2400, 540, 1.0, { attack: 0.006, reverbBoost: 0.5 });
        break;
      }

      case "smg_burst": {
        for (let i = 0; i < 7; i++) {
          const dt = i * 0.048;
          const p = i % 2 === 0 ? -0.4 : 0.4;
          this.noise("white", t + dt, 0.048, 0.78 * g, "bandpass", 3200, 720, 1.0, { attack: 0.001, pan: p, reverbBoost: 0.25 });
          this.osc("sawtooth", 360, 74, t + dt, 0.044, 0.54 * g, { attack: 0.001, pan: -p });
          this.osc("sine", 140, 42, t + dt, 0.05, 0.52 * g, { attack: 0.001 });
        }
        break;
      }

      case "jet_flyby": {
        // Supersonic stereo Doppler jet roar
        this.noise("pink", t, 0.98, 0.92 * g, "bandpass", 240, 3200, 1.3, { attack: 0.14, pan: -0.6, reverbBoost: 0.45 });
        this.noise("white", t + 0.16, 0.78, 0.68 * g, "bandpass", 2800, 360, 1.5, { attack: 0.06, pan: 0.6, reverbBoost: 0.45 });
        this.noise("brown", t + 0.22, 0.85, 0.88 * g, "lowpass", 1400, 140, 0.8, { attack: 0.06 });
        this.osc("sawtooth", 480, 110, t, 0.95, 0.46 * g, { attack: 0.12, pan: 0.2 });
        break;
      }

      case "blackhole_snap": {
        // Iconic Thanos golden snap + reality-crack punch
        this.noise("white", t, 0.048, 0.98 * g, "bandpass", 3800, 1350, 2.0, { attack: 0.001, reverbBoost: 0.55 });
        this.osc("sine", 1660, 760, t, 0.24, 0.56 * g, { attack: 0.001, pan: -0.25, reverbBoost: 0.5 });
        this.osc("triangle", 2480, 1120, t, 0.18, 0.44 * g, { attack: 0.001, pan: 0.25, reverbBoost: 0.5 });
        this.osc("sine", 120, 30, t, 0.28, 0.78 * g, { attack: 0.001 });
        break;
      }

      case "blackhole_warp": {
        // Deep abyssal gravitational singularity bend
        this.osc("sine", 150, 32, t, 0.95, 0.95 * g, { attack: 0.06, reverbBoost: 0.45 });
        this.fmOsc("sawtooth", 68, 195, 34, 120, t, 0.92, 0.52 * g, { attack: 0.08, pan: -0.5, reverbBoost: 0.45 });
        this.fmOsc("sawtooth", 72, 188, 36, 120, t, 0.92, 0.52 * g, { attack: 0.08, pan: 0.5, reverbBoost: 0.45 });
        this.noise("brown", t, 0.96, 0.82 * g, "bandpass", 160, 920, 3.0, { attack: 0.06, reverbBoost: 0.45 });
        break;
      }

      case "blackhole_collapse": {
        // Violent blinding singularity implosion into titanic sub-drop
        this.osc("sine", 520, 20, t, 0.85, 1.15 * g, { attack: 0.002, reverbBoost: 0.6 });
        this.osc("sawtooth", 960, 36, t, 0.42, 0.66 * g, { attack: 0.002, pan: -0.4, reverbBoost: 0.5 });
        this.osc("triangle", 940, 42, t, 0.42, 0.66 * g, { attack: 0.002, pan: 0.4, reverbBoost: 0.5 });
        this.noise("white", t, 0.34, 0.94 * g, "lowpass", 4600, 130, 1.0, { attack: 0.001, reverbBoost: 0.55 });
        this.noise("brown", t, 0.92, 0.92 * g, "lowpass", 900, 75, 0.8, { attack: 0.002 });
        break;
      }

      // ---- King cues ----
      case "briefcase_beep": {
        this.osc("square", 1560, 1560, t, 0.05, 0.42 * g, { attack: 0.001, pan: -0.25, reverbBoost: 0.25 });
        this.osc("square", 2090, 2090, t + 0.065, 0.055, 0.44 * g, { attack: 0.001, pan: 0.25, reverbBoost: 0.25 });
        break;
      }

      case "nuke_siren": {
        // Piercing dual-detuned stereo air-raid klaxon echoing across the stadium!
        this.osc("sawtooth", 330, 820, t, 0.48, 0.54 * g, { attack: 0.02, pan: -0.55, reverbBoost: 0.6 });
        this.osc("sawtooth", 338, 836, t, 0.48, 0.54 * g, { attack: 0.02, pan: 0.55, reverbBoost: 0.6 });
        this.osc("square", 660, 1640, t, 0.48, 0.24 * g, { attack: 0.02, reverbBoost: 0.5 });
        this.osc("sawtooth", 820, 340, t + 0.48, 0.5, 0.52 * g, { attack: 0.015, pan: -0.55, reverbBoost: 0.6 });
        this.osc("sawtooth", 836, 348, t + 0.48, 0.5, 0.52 * g, { attack: 0.015, pan: 0.55, reverbBoost: 0.6 });
        break;
      }

      case "nuke_detonate": {
        // Blinding distorted bass-clipped sub-drop + 2.8s earth-shattering nuclear roar!
        this.osc("sine", 112, 18, t, 2.2, 1.25 * g, { attack: 0.002, reverbBoost: 0.7 });
        this.osc("sawtooth", 74, 19, t, 1.55, 0.78 * g, { attack: 0.003, pan: -0.4, reverbBoost: 0.55 });
        this.osc("sawtooth", 70, 20, t, 1.55, 0.78 * g, { attack: 0.003, pan: 0.4, reverbBoost: 0.55 });
        // Blinding shockwave crack
        this.noise("white", t, 0.68, 1.08 * g, "bandpass", 3200, 160, 0.75, { attack: 0.001, pan: -0.5, reverbBoost: 0.7 });
        this.noise("pink", t + 0.02, 1.45, 0.96 * g, "lowpass", 2400, 110, 0.8, { attack: 0.003, pan: 0.5, reverbBoost: 0.65 });
        // 2.8s earth-shattering nuclear stereo rumble
        this.noise("brown", t, 2.8, 1.15 * g, "lowpass", 1900, 72, 0.65, { attack: 0.003, pan: -0.25, reverbBoost: 0.6 });
        this.noise("brown", t + 0.03, 2.75, 1.05 * g, "lowpass", 1700, 68, 0.65, { attack: 0.004, pan: 0.25, reverbBoost: 0.6 });
        break;
      }

      case "banhammer_slam": {
        // Colossal gilded Ban-Hammer seismic slam + booming royal cathedral bell seal!
        this.osc("sine", 160, 20, t, 0.88, 1.18 * g, { attack: 0.001, reverbBoost: 0.6 });
        this.osc("sawtooth", 110, 26, t, 0.48, 0.68 * g, { attack: 0.002 });
        this.noise("brown", t, 0.86, 1.0 * g, "lowpass", 1500, 110, 0.8, { attack: 0.001, reverbBoost: 0.55 });
        this.noise("white", t, 0.24, 0.84 * g, "bandpass", 2600, 340, 1.0, { attack: 0.001, reverbBoost: 0.45 });
        // Royal golden judgment bells in stereo
        this.fmOsc("triangle", 523.25, 519, 261.6, 85, t, 1.05, 0.52 * g, { attack: 0.001, pan: -0.45, reverbBoost: 0.65 });
        this.fmOsc("sine", 1046.5, 1039, 523.2, 95, t, 0.92, 0.42 * g, { attack: 0.001, pan: 0.45, reverbBoost: 0.65 });
        this.osc("sine", 1567.98, 1558, t, 0.72, 0.3 * g, { attack: 0.001, reverbBoost: 0.6 });
        break;
      }

      // ---- Special Chess Move cues ----
      case "crown_pop": {
        this.osc("sine", 560, 1340, t, 0.1, 0.62 * g, { attack: 0.001, reverbBoost: 0.45 });
        this.osc("triangle", 1780, 940, t + 0.1, 0.2, 0.46 * g, { attack: 0.001, pan: -0.35, reverbBoost: 0.45 });
        this.osc("triangle", 1520, 860, t + 0.24, 0.16, 0.36 * g, { attack: 0.001, pan: 0.35, reverbBoost: 0.4 });
        this.noise("white", t, 0.04, 0.42 * g, "highpass", 3400, 1600, 1.5, { attack: 0.001 });
        break;
      }

      case "promotion_beam": {
        const chord = [392.0, 493.88, 587.33, 783.99];
        chord.forEach((f, i) => {
          const pan = -0.6 + i * 0.4;
          this.osc("sawtooth", f, f * 1.5, t + i * 0.035, 0.82, 0.3 * g, { attack: 0.04, pan, reverbBoost: 0.5 });
          this.osc("sine", f * 2, f * 3, t + i * 0.035, 0.78, 0.24 * g, { attack: 0.05, pan: -pan, reverbBoost: 0.5 });
        });
        this.osc("sine", 98, 147, t, 0.85, 0.62 * g, { attack: 0.05 });
        this.noise("pink", t, 0.78, 0.48 * g, "bandpass", 600, 4200, 1.8, { attack: 0.06, reverbBoost: 0.45 });
        break;
      }

      case "promotion_burst": {
        // Superhero landing shockwave + radiant triumphant royal chord!
        const chord = [523.25, 659.25, 783.99, 1046.5];
        chord.forEach((f, i) => {
          const pan = -0.6 + i * 0.4;
          this.osc("triangle", f, f, t, 0.78, 0.42 * g, { attack: 0.003, pan, reverbBoost: 0.55 });
          this.osc("sawtooth", f * 0.5, f * 0.5, t, 0.65, 0.24 * g, { attack: 0.003, pan: -pan, reverbBoost: 0.45 });
        });
        this.osc("sine", 165, 28, t, 0.52, 0.98 * g, { attack: 0.001, reverbBoost: 0.45 });
        this.noise("white", t, 0.28, 0.68 * g, "highpass", 1800, 520, 0.9, { attack: 0.001, reverbBoost: 0.45 });
        break;
      }

      case "slap_snipe": {
        // Ear-splitting dramatic slap + stealth bass snap!
        this.noise("white", t, 0.12, 1.05 * g, "bandpass", 3400, 820, 1.2, { attack: 0.001, pan: -0.3, reverbBoost: 0.5 });
        this.noise("white", t + 0.008, 0.1, 0.82 * g, "highpass", 2400, 900, 1.1, { attack: 0.001, pan: 0.3, reverbBoost: 0.5 });
        this.osc("triangle", 880, 150, t, 0.095, 0.78 * g, { attack: 0.001 });
        this.osc("sine", 190, 34, t, 0.24, 0.92 * g, { attack: 0.001, reverbBoost: 0.4 });
        break;
      }

      default: {
        this.osc("triangle", 460, 120, t, 0.18, 0.56 * g, { attack: 0.002, reverbBoost: 0.3 });
        this.osc("sine", 140, 38, t, 0.2, 0.68 * g, { attack: 0.002 });
        this.noise("pink", t, 0.12, 0.48 * g, "bandpass", 1600, 480, 1.4, { attack: 0.002 });
        break;
      }
    }
  }
}

export const soundEngine = new ProceduralSoundEngine();

export function playSfx(cue: string, gain?: number): void {
  soundEngine.playSfx(cue, gain);
}

export function vibrate(pattern: number | number[]): void {
  soundEngine.vibrate(pattern);
}
