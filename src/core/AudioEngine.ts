import * as THREE from 'three';

/**
 * 100% Procedural Web Audio API synthesizer:
 * - Dynamic engine synth (propeller buzz vs jet turbine roar) following throttle & RPM
 * - Filtered white-noise wind that rises with airspeed
 * - Cockpit stall warning beep
 * - Boost ignition whoosh
 * - Ring pass harmonic chime, crash impact, UI hover/click sounds
 * - Subtle ambient atmospheric synth pad
 * - 3D positional PannerNode for nearest AI aircraft
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private musicGain: GainNode | null = null;
  private musicOscs: OscillatorNode[] = [];

  private aiPanner: PannerNode | null = null;
  private aiOsc: OscillatorNode | null = null;
  private aiGain: GainNode | null = null;

  private stallBeepTimer = 0;
  private wasBoosting = false;
  private muted = false;
  private masterVol = 0.72;
  private engineVol = 0.65;
  private musicVol = 0.45;
  private engineType: 'prop' | 'jet' = 'prop';

  public initOnGesture(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.masterVol;
    master.connect(ctx.destination);
    this.masterGain = master;

    // 1. Engine synth chain
    const eFilter = ctx.createBiquadFilter();
    eFilter.type = 'lowpass';
    eFilter.frequency.value = 340;
    const eGain = ctx.createGain();
    eGain.gain.value = 0.0001;
    eFilter.connect(eGain);
    eGain.connect(master);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 68;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 136;
    osc1.connect(eFilter);
    osc2.connect(eFilter);
    osc1.start();
    osc2.start();

    this.engineFilter = eFilter;
    this.engineGain = eGain;
    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;

    // 2. Wind filtered noise loop
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;

    const wFilter = ctx.createBiquadFilter();
    wFilter.type = 'bandpass';
    wFilter.frequency.value = 420;
    wFilter.Q.value = 0.8;

    const wGain = ctx.createGain();
    wGain.gain.value = 0.0001;

    noise.connect(wFilter);
    wFilter.connect(wGain);
    wGain.connect(master);
    noise.start();

    this.windFilter = wFilter;
    this.windGain = wGain;

    // 3. Ambient sky pad (warm major 9th chord at gentle volume)
    const mGain = ctx.createGain();
    mGain.gain.value = this.musicVol * 0.06;
    const mFilter = ctx.createBiquadFilter();
    mFilter.type = 'lowpass';
    mFilter.frequency.value = 680;
    mFilter.connect(mGain);
    mGain.connect(master);
    this.musicGain = mGain;

    const chord = [130.81, 196.0, 246.94, 293.66]; // C3, G3, B3, D4
    for (const freq of chord) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = freq;
      o.connect(mFilter);
      o.start();
      this.musicOscs.push(o);
    }

    // 4. 3D Positional audio for nearby AI aircraft
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 35;
    panner.maxDistance = 650;
    panner.rolloffFactor = 1.3;
    const aiGain = ctx.createGain();
    aiGain.gain.value = 0.05;
    const aiOsc = ctx.createOscillator();
    aiOsc.type = 'sawtooth';
    aiOsc.frequency.value = 92;
    const aiFilter = ctx.createBiquadFilter();
    aiFilter.type = 'lowpass';
    aiFilter.frequency.value = 260;

    aiOsc.connect(aiFilter);
    aiFilter.connect(aiGain);
    aiGain.connect(panner);
    panner.connect(master);
    aiOsc.start();

    this.aiPanner = panner;
    this.aiOsc = aiOsc;
    this.aiGain = aiGain;
  }

  public setVolumes(master: number, engine: number, music: number, muted = this.muted): void {
    this.masterVol = master;
    this.engineVol = engine;
    this.musicVol = music;
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : master, this.ctx.currentTime, 0.05);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(music * 0.065, this.ctx.currentTime, 0.1);
    }
  }

  public setMuted(muted: boolean): void {
    this.setVolumes(this.masterVol, this.engineVol, this.musicVol, muted);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setEngineType(type: 'prop' | 'jet'): void {
    this.engineType = type;
    if (this.engineOsc1 && this.engineOsc2) {
      this.engineOsc1.type = type === 'prop' ? 'sawtooth' : 'triangle';
      this.engineOsc2.type = type === 'prop' ? 'square' : 'sawtooth';
    }
  }

  public updateFlight(
    dt: number,
    active: boolean,
    throttle: number,
    speedMs: number,
    boosting: boolean,
    stalling: boolean,
    listenerPos: THREE.Vector3,
    listenerForward: THREE.Vector3,
    nearestAiPos: THREE.Vector3 | null
  ): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.windGain || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;

    if (!active) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.12);
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.12);
      if (this.aiGain) this.aiGain.gain.setTargetAtTime(0.0001, now, 0.12);
      return;
    }

    const rpm = 0.35 + throttle * 0.7 + (boosting ? 0.32 : 0) + Math.min(0.25, speedMs / 240);
    if (this.engineType === 'prop') {
      this.engineOsc1.frequency.setTargetAtTime(48 + rpm * 68, now, 0.05);
      this.engineOsc2.frequency.setTargetAtTime((48 + rpm * 68) * 1.98, now, 0.05);
      this.engineFilter.frequency.setTargetAtTime(220 + rpm * 420, now, 0.06);
    } else {
      this.engineOsc1.frequency.setTargetAtTime(110 + rpm * 165, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(230 + rpm * 340, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(380 + rpm * 1100, now, 0.06);
    }
    this.engineGain.gain.setTargetAtTime((0.06 + throttle * 0.09 + (boosting ? 0.05 : 0)) * this.engineVol, now, 0.06);

    // Wind rush scales quadratically with airspeed
    const speedNorm = Math.min(1.4, speedMs / 120);
    this.windFilter.frequency.setTargetAtTime(280 + speedNorm * 1250 + (boosting ? 400 : 0), now, 0.08);
    this.windGain.gain.setTargetAtTime(Math.min(0.22, speedNorm * speedNorm * 0.14) * this.engineVol, now, 0.08);

    // Boost ignition whoosh on rising edge
    if (boosting && !this.wasBoosting) {
      this.playBoostWhoosh();
    }
    this.wasBoosting = boosting;

    // Stall warning cockpit beep
    if (stalling) {
      this.stallBeepTimer -= dt;
      if (this.stallBeepTimer <= 0) {
        this.stallBeepTimer = 0.24;
        this.playTone(980, 0.09, 'square', 0.08);
      }
    } else {
      this.stallBeepTimer = 0;
    }

    // 3D Positional audio listener & nearest AI plane
    if (this.aiPanner && this.aiGain && nearestAiPos) {
      const listener = this.ctx.listener;
      if (listener.positionX) {
        listener.positionX.setTargetAtTime(listenerPos.x, now, 0.05);
        listener.positionY.setTargetAtTime(listenerPos.y, now, 0.05);
        listener.positionZ.setTargetAtTime(listenerPos.z, now, 0.05);
        listener.forwardX.setTargetAtTime(listenerForward.x, now, 0.05);
        listener.forwardY.setTargetAtTime(listenerForward.y, now, 0.05);
        listener.forwardZ.setTargetAtTime(listenerForward.z, now, 0.05);
      }
      this.aiPanner.positionX.setTargetAtTime(nearestAiPos.x, now, 0.05);
      this.aiPanner.positionY.setTargetAtTime(nearestAiPos.y, now, 0.05);
      this.aiPanner.positionZ.setTargetAtTime(nearestAiPos.z, now, 0.05);
      this.aiGain.gain.setTargetAtTime(0.08 * this.engineVol, now, 0.08);
    }
  }

  private playTone(freq: number, dur: number, type: OscillatorType, gainVal: number, slideTo?: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) {
      osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    }
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public playUiClick(): void {
    this.initOnGesture();
    this.playTone(680, 0.055, 'sine', 0.09, 920);
  }

  public playUiHover(): void {
    if (!this.ctx) return;
    this.playTone(520, 0.03, 'sine', 0.03, 580);
  }

  public playRingChime(combo = 1): void {
    const pitchMult = 1 + Math.min(8, combo) * 0.06;
    this.playTone(523.25 * pitchMult, 0.24, 'triangle', 0.16);
    setTimeout(() => this.playTone(783.99 * pitchMult, 0.32, 'sine', 0.14), 65);
  }

  public playBoostWhoosh(): void {
    this.playTone(180, 0.35, 'sawtooth', 0.09, 520);
  }

  public playRewindSound(): void {
    this.playTone(640, 0.32, 'sine', 0.12, 220);
  }

  public playCrashImpact(): void {
    this.playTone(120, 0.55, 'sawtooth', 0.24, 32);
    this.playTone(74, 0.65, 'triangle', 0.22, 26);
  }

  public playVictoryFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      setTimeout(() => this.playTone(n, 0.35, 'triangle', 0.15), i * 95);
    });
  }

  public dispose(): void {
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
