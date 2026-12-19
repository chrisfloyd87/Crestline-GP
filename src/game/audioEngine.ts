/**
 * 100% Procedural Web Audio API sound engine for Wave Run GP.
 * Synthesizes jet ski engine harmonics, airborne impeller cavitation,
 * water hull spray, wave splashdowns, buoy chimes, countdown tones,
 * and an optional procedural arcade synth soundtrack with independent volume controls.
 */
export interface AudioVolumeSettings {
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
}

export class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private sprayFilter: BiquadFilterNode | null = null;
  private sprayGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private musicStep = 0;

  private muted = false;
  private started = false;
  private masterVolume = 0.85;
  private sfxVolume = 0.9;
  private musicVolume = 0.45;

  public unlock(): void {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.36 * this.masterVolume;
      master.connect(ctx.destination);
      this.masterGain = master;

      const sfx = ctx.createGain();
      sfx.gain.value = this.sfxVolume;
      sfx.connect(master);
      this.sfxGain = sfx;

      const music = ctx.createGain();
      music.gain.value = this.musicVolume * 0.28;
      music.connect(master);
      this.musicGain = music;

      // Dual-oscillator watercraft engine (sawtooth + sub triangle through warm lowpass)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineFilter.Q.value = 2.4;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0.08;
      engineFilter.connect(engineGain);
      engineGain.connect(sfx);
      this.engineGain = engineGain;

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.value = 68;
      osc1.connect(engineFilter);
      osc1.start();
      this.engineOsc1 = osc1;

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 136;
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.55;
      osc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      osc2.start();
      this.engineOsc2 = osc2;

      // Continuous filtered white noise for water hull spray & wake hiss
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const whiteNoise = ctx.createBufferSource();
      whiteNoise.buffer = noiseBuffer;
      whiteNoise.loop = true;

      const sprayFilter = ctx.createBiquadFilter();
      sprayFilter.type = 'bandpass';
      sprayFilter.frequency.value = 900;
      sprayFilter.Q.value = 0.8;

      const sprayGain = ctx.createGain();
      sprayGain.gain.value = 0.02;

      whiteNoise.connect(sprayFilter);
      sprayFilter.connect(sprayGain);
      sprayGain.connect(sfx);
      whiteNoise.start();

      this.sprayFilter = sprayFilter;
      this.sprayGain = sprayGain;
      this.started = true;
      this.startProceduralMusic();
    } catch {
      // Audio unavailable in headless browser; fail silently
    }
  }

  private startProceduralMusic(): void {
    if (this.musicTimer !== null) return;
    // Upbeat coastal synthwave bassline/arpeggio at 128 BPM (8th notes ~234ms)
    const bassNotes = [110, 110, 130.81, 146.83, 98, 98, 110, 130.81];
    const arpNotes = [440, 523.25, 659.25, 587.33, 392, 493.88, 587.33, 659.25];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted || this.musicVolume <= 0.01) return;
      if (this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const step = this.musicStep % bassNotes.length;
      this.musicStep += 1;

      const bass = this.ctx.createOscillator();
      bass.type = 'triangle';
      bass.frequency.setValueAtTime(bassNotes[step], now);
      const bGain = this.ctx.createGain();
      bGain.gain.setValueAtTime(0.18, now);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      bass.connect(bGain);
      bGain.connect(this.musicGain);
      bass.start(now);
      bass.stop(now + 0.2);

      if (step % 2 === 0) {
        const arp = this.ctx.createOscillator();
        arp.type = 'sine';
        arp.frequency.setValueAtTime(arpNotes[step], now);
        const aGain = this.ctx.createGain();
        aGain.gain.setValueAtTime(0.075, now);
        aGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        arp.connect(aGain);
        aGain.connect(this.musicGain);
        arp.start(now);
        arp.stop(now + 0.23);
      }
    }, 234);
  }

  public setVolumes(volumes: Partial<AudioVolumeSettings>): void {
    if (typeof volumes.masterVolume === 'number') {
      this.masterVolume = Math.max(0, Math.min(1, volumes.masterVolume));
    }
    if (typeof volumes.sfxVolume === 'number') {
      this.sfxVolume = Math.max(0, Math.min(1, volumes.sfxVolume));
    }
    if (typeof volumes.musicVolume === 'number') {
      this.musicVolume = Math.max(0, Math.min(1, volumes.musicVolume));
    }
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.36 * this.masterVolume, now, 0.04);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
    }
    if (this.musicGain) {
      this.musicGain.gain.setTargetAtTime(this.musicVolume * 0.28, now, 0.04);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.36 * this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public updateCraft(speed: number, throttle: number, inWater: boolean, boostActive: boolean): void {
    if (!this.ctx || !this.engineOsc1 || !this.engineOsc2 || !this.engineGain || !this.sprayGain || !this.sprayFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1.4, speed / 38);
    // Impeller spins faster (cavitation) when airborne — classic Wave Race audio cue!
    const airRevBoost = !inWater && throttle > 0.1 ? 38 : 0;
    const boostPitch = boostActive ? 28 : 0;
    const baseFreq = 58 + speedNorm * 95 + throttle * 32 + airRevBoost + boostPitch;

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.06);
    const targetEngineVol = 0.065 + throttle * 0.09 + (boostActive ? 0.045 : 0);
    this.engineGain.gain.setTargetAtTime(targetEngineVol, now, 0.08);

    // Water spray volume drops instantly while airborne!
    const sprayVol = inWater ? 0.015 + Math.min(0.22, speedNorm * 0.19) : 0.008;
    const sprayFreq = inWater ? 650 + speedNorm * 1450 : 380;
    this.sprayGain.gain.setTargetAtTime(sprayVol, now, 0.05);
    this.sprayFilter.frequency.setTargetAtTime(sprayFreq, now, 0.06);
  }

  public playSplash(intensity: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const duration = 0.28 + intensity * 0.22;

    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.8);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1200 + intensity * 900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32 * Math.min(1, intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    src.start(now);
  }

  public playBuoyPass(turboLevel: number, buoyStreak = 1): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Ascending pentatonic chime scaled by turbo level + consecutive buoy combo streak!
    const freqs = [523.25, 587.33, 659.25, 783.99, 1046.5];
    const base = freqs[Math.max(0, Math.min(freqs.length - 1, turboLevel - 1))];
    const streakRatio = Math.min(1.38, 1 + Math.max(0, buoyStreak - 1) * 0.045);
    const f = base * streakRatio;

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.setValueAtTime(f * 1.25, now + 0.065);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  public playRampLaunch(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.26);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.31);
  }

  public playBuoyMiss(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.linearRampToValueAtTime(140, now + 0.18);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playCountdown(go: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(go ? 880 : 440, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (go ? 0.42 : 0.2));

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (go ? 0.44 : 0.22));
  }

  public playBoost(): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.32);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.37);
  }

  public playLapFanfare(isFinish: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = isFinish ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 739.99, 880];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.35);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.36);
    });
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.started = false;
  }
}
