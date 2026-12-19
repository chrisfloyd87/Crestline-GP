import type { TrackId } from '../types';

export type SoundtrackTheme = 'menu' | 'tropical' | 'harbor' | 'arctic' | 'storm';

const STORAGE_MUSIC_MUTED = 'crestline_gp_music_muted_v1';
const STORAGE_MASTER_MUTED = 'crestline_gp_master_muted_v1';

const MIDI_BASE = 440;
function midiToFreq(midi: number): number {
  return MIDI_BASE * Math.pow(2, (midi - 69) / 12);
}

interface ThemeScore {
  bpm: number;
  swing: number; // 0..0.14 sixteenth swing
  // 4 chords (1 per bar across a 4-bar / 64-step loop)
  chords: number[][];
  // 16-step bass pattern repeated per bar (offsets relative to chord root, or null for rest)
  bassPattern: (number | null)[];
  // 16-step chord comping accents (0 = rest, 1 = soft stab, 2 = accented stab)
  compPattern: number[];
  // 64-step primary lead melody (MIDI notes, null = rest, -1 = tie/sustain)
  leadA: (number | null)[];
  // 64-step B-section lead variation (alternates A -> B for 8-bar full chorus feel)
  leadB: (number | null)[];
  // 16-step sparkling arp intervals from current chord (indices into chord, null = rest)
  arpPattern: (number | null)[];
  // 16-step drum grooves
  kick: number[];
  snare: number[];
  hat: number[]; // 0 = off, 1 = closed, 2 = open
  perc: number[]; // 0 = off, 1 = shaker, 2 = low conga, 3 = high conga
  leadTimbre: 'brass' | 'synth' | 'bright';
}

/**
 * Authentic Wave Race 64-inspired coastal jazz-fusion & sunlit 90s arcade themes.
 * Uses major 7th / add9 / Mixolydian harmony, slap synth bass, Rhodes comps, and soaring brass leads.
 */
const THEME_SCORES: Record<SoundtrackTheme, ThemeScore> = {
  // Breezy sunlit Pacific Paddock title/menu theme (Fmaj7 -> Dm7 -> Bbmaj7 -> C9)
  menu: {
    bpm: 114,
    swing: 0.06,
    chords: [
      [53, 57, 60, 64, 67], // Fmaj9
      [50, 57, 60, 64, 67], // Dm9
      [46, 53, 57, 60, 62], // Bbmaj9
      [48, 55, 58, 62, 64], // C9
    ],
    bassPattern: [0, null, null, 0, null, 7, 10, null, 12, null, 7, null, 0, null, 5, 7],
    compPattern: [2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 0, 2, 0, 1, 0],
    leadA: [
      // Bar 1 (Fmaj9)
      72, null, 74, null, 76, null, 79, null, 77, null, 76, 74, 72, null, 69, null,
      // Bar 2 (Dm9)
      72, null, 74, null, 76, null, 81, null, 79, null, null, 76, 74, null, null, null,
      // Bar 3 (Bbmaj9)
      74, null, 76, null, 77, null, 81, null, 79, null, 77, 74, 72, null, 69, null,
      // Bar 4 (C9)
      70, null, 72, null, 74, null, 76, null, 79, null, 76, null, 74, null, null, null,
    ],
    leadB: [
      // Bar 5 (Fmaj9 - soaring octave lift)
      81, null, 79, null, 76, null, 79, null, 84, null, 81, 79, 76, null, 72, null,
      // Bar 6 (Dm9)
      74, null, 76, null, 79, null, 81, null, 84, null, null, 81, 79, null, 76, null,
      // Bar 7 (Bbmaj9)
      77, null, 79, null, 81, null, 84, null, 86, null, 84, 81, 79, null, 77, null,
      // Bar 8 (C9 turnaround)
      79, null, 76, null, 74, null, 72, null, 74, null, 76, 79, 81, null, 79, null,
    ],
    arpPattern: [0, 2, 3, 4, null, 2, 3, 4, 0, 2, 4, 3, null, 4, 2, 3],
    kick: [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 0, 1, 1, 1, 0, 2, 0, 1, 0, 1, 1, 1, 0, 2, 0],
    perc: [0, 1, 0, 2, 0, 1, 0, 3, 0, 1, 0, 2, 0, 1, 3, 0],
    leadTimbre: 'bright',
  },

  // Classic Dolphin Park / Sunny Beach sunlit arcade anthem (Cmaj7 -> Am7 -> Fmaj7 -> G13)
  tropical: {
    bpm: 132,
    swing: 0.04,
    chords: [
      [48, 55, 59, 62, 64], // Cmaj9
      [45, 52, 55, 59, 60], // Am9
      [53, 57, 60, 64, 67], // Fmaj9
      [55, 59, 62, 65, 69], // G13
    ],
    bassPattern: [0, null, 0, 7, null, 12, null, 7, 0, null, 10, 12, null, 7, 5, 7],
    compPattern: [2, 0, 1, 0, 0, 0, 2, 0, 0, 2, 0, 1, 0, 0, 2, 0],
    leadA: [
      // Bar 1 (Cmaj9) - iconic punchy upbeat arcade hook
      76, null, 79, null, 84, null, 83, null, 79, null, 76, 79, 81, null, 79, null,
      // Bar 2 (Am9)
      76, null, 74, null, 72, null, 76, null, 79, null, null, 76, 74, null, 72, null,
      // Bar 3 (Fmaj9)
      77, null, 81, null, 84, null, 86, null, 84, null, 81, 79, 77, null, 76, null,
      // Bar 4 (G13)
      79, null, 81, null, 83, null, 86, null, 88, null, 86, null, 83, null, 79, null,
    ],
    leadB: [
      // Bar 5 (Cmaj9 - soaring wave-crest chorus!)
      88, null, 86, null, 84, null, 79, null, 84, null, 86, 88, 91, null, 88, null,
      // Bar 6 (Am9)
      84, null, 81, null, 79, null, 81, null, 84, null, null, 79, 76, null, 79, null,
      // Bar 7 (Fmaj9)
      81, null, 84, null, 88, null, 86, null, 84, null, 81, 79, 81, null, 84, null,
      // Bar 8 (G13 exhilarating turnaround)
      86, null, 83, null, 79, null, 83, null, 86, null, 88, 91, 86, null, 83, null,
    ],
    arpPattern: [0, 2, 4, 2, 1, 3, 4, 2, 0, 2, 4, 3, 2, 4, 3, 1],
    kick: [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1],
    perc: [1, 0, 2, 1, 0, 3, 1, 0, 1, 2, 0, 1, 3, 0, 2, 1],
    leadTimbre: 'brass',
  },

  // Sunset Marina / Venice Canals funky golden-hour fusion (Ebmaj9 -> Cm9 -> Abmaj7 -> Bb13)
  harbor: {
    bpm: 126,
    swing: 0.08,
    chords: [
      [51, 55, 58, 62, 65], // Ebmaj9
      [48, 55, 58, 62, 63], // Cm9
      [44, 51, 55, 58, 60], // Abmaj9
      [46, 53, 56, 60, 62], // Bb9
    ],
    bassPattern: [0, null, 7, 0, null, 10, 12, null, 0, 7, null, 12, null, 10, 7, 5],
    compPattern: [2, 0, 0, 2, 0, 1, 0, 0, 2, 0, 0, 1, 0, 2, 0, 0],
    leadA: [
      // Bar 1 (Ebmaj9)
      79, null, 77, null, 75, null, 79, null, 82, null, 79, 77, 75, null, 70, null,
      // Bar 2 (Cm9)
      72, null, 75, null, 79, null, 82, null, 84, null, null, 82, 79, null, 75, null,
      // Bar 3 (Abmaj9)
      75, null, 77, null, 79, null, 84, null, 82, null, 79, 77, 75, null, 72, null,
      // Bar 4 (Bb9)
      74, null, 77, null, 79, null, 82, null, 86, null, 82, null, 77, null, 74, null,
    ],
    leadB: [
      // Bar 5 (Ebmaj9)
      86, null, 84, null, 82, null, 79, null, 82, null, 84, 86, 87, null, 82, null,
      // Bar 6 (Cm9)
      84, null, 82, null, 79, null, 75, null, 79, null, 82, null, 84, null, 79, null,
      // Bar 7 (Abmaj9)
      80, null, 82, null, 84, null, 87, null, 86, null, 84, 82, 80, null, 79, null,
      // Bar 8 (Bb9)
      82, null, 79, null, 77, null, 79, null, 82, null, 84, 86, 82, null, 77, null,
    ],
    arpPattern: [0, null, 2, 4, 1, null, 3, 4, 0, 2, null, 4, 3, 2, 1, null],
    kick: [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0],
    hat: [1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 2, 1],
    perc: [0, 1, 2, 0, 1, 0, 3, 1, 0, 1, 2, 0, 1, 3, 0, 2],
    leadTimbre: 'brass',
  },

  // Glacier Bay / Amazon Basin crystalline driving synth-rock (Dm9 -> Bbmaj7 -> Cmaj9 -> A7sus4)
  arctic: {
    bpm: 136,
    swing: 0.02,
    chords: [
      [50, 57, 60, 64, 65], // Dm9
      [46, 53, 57, 60, 62], // Bbmaj9
      [48, 55, 59, 62, 64], // Cmaj9
      [45, 52, 55, 62, 64], // A7sus4
    ],
    bassPattern: [0, 0, 12, 0, 7, 0, 10, 12, 0, 0, 12, 0, 7, 10, 12, 7],
    compPattern: [2, 0, 0, 1, 0, 0, 2, 0, 0, 0, 2, 0, 1, 0, 0, 1],
    leadA: [
      // Bar 1 (Dm9)
      74, null, 77, null, 81, null, 84, null, 81, null, 79, 77, 76, null, 74, null,
      // Bar 2 (Bbmaj9)
      77, null, 81, null, 86, null, 84, null, 81, null, null, 77, 74, null, 77, null,
      // Bar 3 (Cmaj9)
      79, null, 83, null, 86, null, 88, null, 86, null, 83, 79, 81, null, 79, null,
      // Bar 4 (A7sus4)
      81, null, 79, null, 76, null, 79, null, 81, null, 84, null, 81, null, 76, null,
    ],
    leadB: [
      // Bar 5 (Dm9 - crystalline high run)
      86, null, 84, null, 81, null, 86, null, 88, null, 86, 84, 81, null, 77, null,
      // Bar 6 (Bbmaj9)
      81, null, 86, null, 89, null, 88, null, 86, null, 81, null, 77, null, 81, null,
      // Bar 7 (Cmaj9)
      83, null, 86, null, 91, null, 88, null, 86, null, 83, 79, 83, null, 86, null,
      // Bar 8 (A7sus4)
      88, null, 86, null, 81, null, 79, null, 81, null, 84, 86, 88, null, 81, null,
    ],
    arpPattern: [0, 1, 2, 3, 4, 3, 2, 1, 0, 2, 4, 3, 2, 4, 3, 1],
    kick: [1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1],
    perc: [1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 1, 0],
    leadTimbre: 'synth',
  },

  // Typhoon Atoll urgent storm-front minor racing anthem (Em9 -> Cmaj7 -> Dadd9 -> B7)
  storm: {
    bpm: 142,
    swing: 0.0,
    chords: [
      [52, 55, 59, 62, 66], // Em9
      [48, 55, 59, 64, 67], // Cmaj7
      [50, 57, 62, 66, 69], // Dadd9
      [47, 54, 57, 63, 66], // B7
    ],
    bassPattern: [0, 0, 12, 0, 7, 0, 10, 7, 0, 0, 12, 0, 7, 10, 12, 14],
    compPattern: [2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 1, 1],
    leadA: [
      // Bar 1 (Em9)
      76, null, 79, null, 83, null, 86, null, 83, null, 81, 79, 78, null, 76, null,
      // Bar 2 (Cmaj7)
      79, null, 83, null, 88, null, 86, null, 83, null, 79, null, 76, null, 79, null,
      // Bar 3 (Dadd9)
      81, null, 86, null, 90, null, 88, null, 86, null, 83, 81, 78, null, 81, null,
      // Bar 4 (B7 dramatic turnaround)
      83, null, 81, null, 78, null, 75, null, 78, null, 81, null, 83, null, 87, null,
    ],
    leadB: [
      // Bar 5 (Em9 - high storm surge)
      88, null, 86, null, 83, null, 88, null, 91, null, 88, 86, 83, null, 79, null,
      // Bar 6 (Cmaj7)
      83, null, 88, null, 91, null, 90, null, 88, null, 83, null, 79, null, 83, null,
      // Bar 7 (Dadd9)
      86, null, 90, null, 93, null, 90, null, 88, null, 86, 83, 81, null, 86, null,
      // Bar 8 (B7)
      87, null, 83, null, 81, null, 78, null, 83, null, 87, 90, 91, null, 87, null,
    ],
    arpPattern: [0, 2, 4, 2, 0, 3, 4, 1, 0, 2, 4, 3, 1, 3, 4, 2],
    kick: [1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 1, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1],
    hat: [1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2, 2],
    perc: [1, 1, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 0, 1, 1],
    leadTimbre: 'brass',
  },
};

export function getThemeForTrack(trackId: TrackId): SoundtrackTheme {
  switch (trackId) {
    case 'dolphin-cove':
    case 'prism-reef':
    case 'aegean-caldera':
      return 'tropical';
    case 'drake-marina':
    case 'venice-canals':
      return 'harbor';
    case 'glacier-bay':
    case 'amazon-basin':
      return 'arctic';
    case 'typhoon-atoll':
      return 'storm';
    default:
      return 'tropical';
  }
}

function loadBoolPref(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // Ignore storage errors
  }
  return fallback;
}

function saveBoolPref(key: string, val: boolean): void {
  try {
    window.localStorage.setItem(key, val ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

type AudioStateListener = () => void;

/**
 * Shared procedural Web Audio hub & Wave Race 64-style multi-track sequencer.
 * Owns the single AudioContext and DynamicsCompressor so SFX and Music blend cleanly with zero clipping.
 */
class CrestlineSoundtrackEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private masterMuted = loadBoolPref(STORAGE_MASTER_MUTED, false);
  private musicMuted = loadBoolPref(STORAGE_MUSIC_MUTED, false);
  private paused = false;
  private duckLevel = 1.0;
  private duckRestoreTimer: number | null = null;

  private currentTheme: SoundtrackTheme = 'menu';
  private isPlaying = false;
  private isFinalLap = false;
  private currentStep = 0; // 0..127 (64 steps A + 64 steps B)
  private nextNoteTime = 0;
  private schedulerId: number | null = null;
  private listeners = new Set<AudioStateListener>();

  public subscribe(listener: AudioStateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitChange(): void {
    this.listeners.forEach((fn) => fn());
  }

  public ensureContext(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 18;
      comp.ratio.value = 4.5;
      comp.attack.value = 0.004;
      comp.release.value = 0.16;
      comp.connect(ctx.destination);
      this.compressor = comp;

      // Dedicated SFX bus
      const sfxBus = ctx.createGain();
      sfxBus.gain.value = this.masterMuted ? 0 : 0.42;
      sfxBus.connect(comp);
      this.sfxBus = sfxBus;

      // Dedicated Music bus with lowpass filter for smooth pause muffling
      const musicFilter = ctx.createBiquadFilter();
      musicFilter.type = 'lowpass';
      musicFilter.frequency.value = this.paused ? 460 : 18000;
      musicFilter.Q.value = 0.8;

      const musicBus = ctx.createGain();
      musicBus.gain.value = this.computeTargetMusicGain();
      musicFilter.connect(musicBus);
      musicBus.connect(comp);
      this.musicFilter = musicFilter;
      this.musicBus = musicBus;

      // Shared 2-second white noise buffer for drums & SFX
      const bufSize = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const ch = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = noiseBuf;

      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      // If a theme was already requested before user gesture unlock, start sequencer now
      if (this.isPlaying && this.schedulerId === null) {
        this.startSchedulerLoop();
      }
      return ctx;
    } catch {
      return null;
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }

  public getSfxDestination(): { ctx: AudioContext; destination: GainNode; noiseBuffer: AudioBuffer } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxBus || !this.noiseBuffer) return null;
    return { ctx, destination: this.sfxBus, noiseBuffer: this.noiseBuffer };
  }

  public isMasterMuted(): boolean {
    return this.masterMuted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setMasterMuted(muted: boolean): void {
    this.masterMuted = muted;
    saveBoolPref(STORAGE_MASTER_MUTED, muted);
    this.applyBusGains();
    this.emitChange();
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    saveBoolPref(STORAGE_MUSIC_MUTED, muted);
    this.applyBusGains();
    this.emitChange();
  }

  public toggleMasterMute(): boolean {
    this.unlock();
    this.setMasterMuted(!this.masterMuted);
    return this.masterMuted;
  }

  public toggleMusicMute(): boolean {
    this.unlock();
    this.setMusicMuted(!this.musicMuted);
    return this.musicMuted;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.applyBusGains();
    if (this.ctx && this.musicFilter) {
      const now = this.ctx.currentTime;
      this.musicFilter.frequency.setTargetAtTime(paused ? 460 : 18000, now, 0.08);
    }
  }

  public setFinalLap(finalLap: boolean): void {
    this.isFinalLap = finalLap;
  }

  public duckFor(durationSec: number, level = 0.2): void {
    this.duckLevel = level;
    this.applyBusGains();
    if (this.duckRestoreTimer !== null) {
      window.clearTimeout(this.duckRestoreTimer);
    }
    this.duckRestoreTimer = window.setTimeout(() => {
      this.duckLevel = 1.0;
      this.duckRestoreTimer = null;
      this.applyBusGains();
    }, Math.max(100, durationSec * 1000));
  }

  public playTheme(theme: SoundtrackTheme, resetPosition = false): void {
    const themeChanged = this.currentTheme !== theme;
    this.currentTheme = theme;
    if (theme === 'menu') {
      this.isFinalLap = false;
      this.paused = false;
    }
    if (themeChanged || resetPosition) {
      this.currentStep = 0;
    }
    this.isPlaying = true;
    this.applyBusGains();
    if (this.ctx && this.musicFilter) {
      this.musicFilter.frequency.setTargetAtTime(this.paused ? 460 : 18000, this.ctx.currentTime, 0.08);
    }
    if (this.ctx && this.schedulerId === null) {
      this.startSchedulerLoop();
    }
  }

  public stop(): void {
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
  }

  private computeTargetMusicGain(): number {
    if (this.masterMuted || this.musicMuted) return 0;
    const base = this.currentTheme === 'menu' ? 0.24 : 0.28;
    const pauseMul = this.paused ? 0.38 : 1.0;
    return base * pauseMul * this.duckLevel;
  }

  private applyBusGains(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.sfxBus) {
      this.sfxBus.gain.setTargetAtTime(this.masterMuted ? 0 : 0.44, now, 0.03);
    }
    if (this.musicBus) {
      this.musicBus.gain.setTargetAtTime(this.computeTargetMusicGain(), now, 0.06);
    }
  }

  private startSchedulerLoop(): void {
    if (!this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
    }
    this.schedulerId = window.setInterval(() => {
      this.schedulerTick();
    }, 25);
  }

  private schedulerTick(): void {
    if (!this.isPlaying || !this.ctx || !this.musicFilter) return;
    if (this.ctx.state !== 'running') {
      // Keep clock aligned while browser awaits first gesture unlock
      this.nextNoteTime = this.ctx.currentTime + 0.06;
      return;
    }

    const scheduleAheadTime = 0.12;
    // Prevent catch-up flood after tab switch
    if (this.nextNoteTime < this.ctx.currentTime - 0.2) {
      this.nextNoteTime = this.ctx.currentTime + 0.05;
    }

    while (this.nextNoteTime < this.ctx.currentTime + scheduleAheadTime) {
      this.scheduleStep(this.currentStep, this.nextNoteTime);
      this.advanceStep();
    }
  }

  private advanceStep(): void {
    const score = THEME_SCORES[this.currentTheme];
    const effectiveBpm = score.bpm * (this.isFinalLap && this.currentTheme !== 'menu' ? 1.085 : 1.0);
    const stepDuration = 60 / effectiveBpm / 4; // 16th note
    const isOddStep = this.currentStep % 2 === 1;
    const swingOffset = isOddStep ? -score.swing * stepDuration : score.swing * stepDuration;
    this.nextNoteTime += Math.max(0.05, stepDuration + swingOffset);
    this.currentStep = (this.currentStep + 1) % 128;
  }

  private scheduleStep(step128: number, time: number): void {
    if (!this.ctx || !this.musicFilter || this.masterMuted || this.musicMuted) return;

    const score = THEME_SCORES[this.currentTheme];
    const effectiveBpm = score.bpm * (this.isFinalLap && this.currentTheme !== 'menu' ? 1.085 : 1.0);
    const stepDur = 60 / effectiveBpm / 4;

    const step64 = step128 % 64;
    const isSectionB = step128 >= 64;
    const barIdx = Math.floor(step64 / 16) % 4;
    const stepInBar = step64 % 16;
    const chord = score.chords[barIdx];
    const chordRoot = chord[0];

    // 1. Slap / Funk Synth Bass
    const bassOffset = score.bassPattern[stepInBar];
    if (bassOffset !== null) {
      const bassMidi = chordRoot - 12 + bassOffset;
      this.triggerSlapBass(midiToFreq(bassMidi), time, stepDur * 1.45, stepInBar % 4 === 0 ? 0.34 : 0.26);
    }

    // 2. Sunny Rhodes / Electric Piano Chord Stabs
    const compAccent = score.compPattern[stepInBar];
    if (compAccent > 0) {
      const chordVel = compAccent === 2 ? 0.082 : 0.052;
      const chordLen = compAccent === 2 ? stepDur * 3.1 : stepDur * 1.8;
      this.triggerElectricPianoChord(chord, time, chordLen, chordVel);
    }

    // 3. Sparkling Coastal Arpeggio / Steel-Drum Shimmer
    const arpIdx = score.arpPattern[stepInBar];
    if (arpIdx !== null && (isSectionB || this.isFinalLap || this.currentTheme === 'menu' || this.currentTheme === 'arctic')) {
      const arpNote = chord[arpIdx % chord.length] + 12;
      const arpVol = this.isFinalLap ? 0.095 : 0.068;
      this.triggerMarimbaSparkle(midiToFreq(arpNote), time, stepDur * 1.15, arpVol);
    }

    // 4. Soaring Wave Race 64 Brass / Synth Lead
    const leadTrack = isSectionB ? score.leadB : score.leadA;
    const leadMidi = leadTrack[step64];
    if (leadMidi !== null) {
      // Calculate sustain length until next note or rest
      let holdSteps = 1.6;
      if (step64 + 1 < 64 && leadTrack[step64 + 1] === null) {
        holdSteps = 2.6;
      }
      const leadVol = this.currentTheme === 'menu' ? 0.13 : 0.165;
      this.triggerBrassLead(midiToFreq(leadMidi), time, stepDur * holdSteps, leadVol, score.leadTimbre);
      // Add euphoric upper-octave sparkle on Final Lap B-section!
      if (this.isFinalLap && this.currentTheme !== 'menu' && stepInBar % 4 === 0) {
        this.triggerMarimbaSparkle(midiToFreq(leadMidi + 12), time, stepDur * 1.8, 0.075);
      }
    }

    // 5. Crisp 90s Coastal Drum Kit
    if (score.kick[stepInBar]) {
      this.triggerKick(time, this.currentTheme === 'menu' ? 0.32 : 0.42);
    }
    if (score.snare[stepInBar]) {
      this.triggerSnare(time, this.currentTheme === 'menu' ? 0.2 : 0.28);
    }
    const hatHit = score.hat[stepInBar];
    if (hatHit > 0) {
      this.triggerHiHat(time, hatHit === 2, this.isFinalLap ? 0.11 : 0.085);
    }
    const percHit = score.perc[stepInBar];
    if (percHit === 1) {
      this.triggerShaker(time, 0.055);
    } else if (percHit === 2 || percHit === 3) {
      this.triggerConga(time, percHit === 3 ? 430 : 295, 0.11);
    }
  }

  private triggerSlapBass(freq: number, time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 4.6;
    filter.frequency.setValueAtTime(Math.min(2600, freq * 14), time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(190, freq * 2.4), time + 0.09);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    const saw = ctx.createOscillator();
    saw.type = 'sawtooth';
    saw.frequency.setValueAtTime(freq, time);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq * 0.5, time);
    const subGain = ctx.createGain();
    subGain.gain.value = 0.45;

    saw.connect(filter);
    sub.connect(subGain);
    subGain.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);

    saw.start(time);
    sub.start(time);
    saw.stop(time + dur + 0.02);
    sub.stop(time + dur + 0.02);
  }

  private triggerElectricPianoChord(midiNotes: number[], time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;

    const chordGain = ctx.createGain();
    chordGain.gain.setValueAtTime(0.001, time);
    chordGain.gain.linearRampToValueAtTime(vol, time + 0.012);
    chordGain.gain.exponentialRampToValueAtTime(vol * 0.45, time + dur * 0.5);
    chordGain.gain.exponentialRampToValueAtTime(0.001, time + dur);
    chordGain.connect(this.musicFilter);

    // Classic FM Rhodes bell transient + warm sine chord pad
    for (let i = 0; i < midiNotes.length; i++) {
      const f = midiToFreq(midiNotes[i]);
      const osc = ctx.createOscillator();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, time);
      osc.detune.setValueAtTime((i - 2) * 3.5, time);

      // Light FM tine modulator on upper voices
      if (i >= 2) {
        const mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(f * 3, time);
        const modGain = ctx.createGain();
        modGain.gain.setValueAtTime(f * 0.85, time);
        modGain.gain.exponentialRampToValueAtTime(1, time + 0.14);
        mod.connect(modGain);
        modGain.connect(osc.frequency);
        mod.start(time);
        mod.stop(time + dur + 0.02);
      }

      osc.connect(chordGain);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    }
  }

  private triggerBrassLead(
    freq: number,
    time: number,
    dur: number,
    vol: number,
    timbre: 'brass' | 'synth' | 'bright'
  ): void {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = timbre === 'brass' ? 2.4 : 1.6;
    const peakCut = timbre === 'bright' ? 4200 : timbre === 'synth' ? 3600 : 3000;
    filter.frequency.setValueAtTime(650, time);
    filter.frequency.linearRampToValueAtTime(peakCut, time + 0.032);
    filter.frequency.exponentialRampToValueAtTime(1400, time + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.018);
    gain.gain.setTargetAtTime(vol * 0.72, time + 0.05, 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq, time);
    osc1.detune.setValueAtTime(-6, time);

    const osc2 = ctx.createOscillator();
    osc2.type = timbre === 'bright' ? 'triangle' : 'sawtooth';
    osc2.frequency.setValueAtTime(freq, time);
    osc2.detune.setValueAtTime(6, time);

    // Subtle expressive vibrato on sustained notes
    if (dur > 0.18) {
      const vib = ctx.createOscillator();
      vib.frequency.setValueAtTime(5.8, time);
      const vibGain = ctx.createGain();
      vibGain.gain.setValueAtTime(0, time);
      vibGain.gain.linearRampToValueAtTime(freq * 0.009, time + 0.14);
      vib.connect(vibGain);
      vibGain.connect(osc1.frequency);
      vibGain.connect(osc2.frequency);
      vib.start(time);
      vib.stop(time + dur + 0.02);
    }

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicFilter);

    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + dur + 0.02);
    osc2.stop(time + dur + 0.02);
  }

  private triggerMarimbaSparkle(freq: number, time: number, dur: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const overtone = ctx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 2, time);
    const otGain = ctx.createGain();
    otGain.gain.setValueAtTime(0.32, time);
    otGain.gain.exponentialRampToValueAtTime(0.001, time + 0.06);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(gain);
    overtone.connect(otGain);
    otGain.connect(gain);
    gain.connect(this.musicFilter);

    osc.start(time);
    overtone.start(time);
    osc.stop(time + dur + 0.02);
    overtone.stop(time + dur + 0.02);
  }

  private triggerKick(time: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, time);
    osc.frequency.exponentialRampToValueAtTime(44, time + 0.075);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.16);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + 0.17);
  }

  private triggerSnare(time: number, vol: number): void {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer) return;
    const ctx = this.ctx;

    // Crisp noise crack
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100, time);
    bp.Q.value = 0.85;

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(vol, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.13);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.musicFilter);
    noise.start(time);
    noise.stop(time + 0.14);

    // Snappy drum body
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(205, time);
    body.frequency.exponentialRampToValueAtTime(118, time + 0.06);

    const bGain = ctx.createGain();
    bGain.gain.setValueAtTime(vol * 0.72, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.085);

    body.connect(bGain);
    bGain.connect(this.musicFilter);
    body.start(time);
    body.stop(time + 0.095);
  }

  private triggerHiHat(time: number, open: boolean, vol: number): void {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const dur = open ? 0.15 : 0.045;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(open ? 6800 : 8200, time);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    src.connect(hp);
    hp.connect(gain);
    gain.connect(this.musicFilter);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private triggerShaker(time: number, vol: number): void {
    if (!this.ctx || !this.musicFilter || !this.noiseBuffer) return;
    const ctx = this.ctx;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(5600, time);
    bp.Q.value = 2.0;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(vol, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.055);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.musicFilter);
    src.start(time);
    src.stop(time + 0.065);
  }

  private triggerConga(time: number, freq: number, vol: number): void {
    if (!this.ctx || !this.musicFilter) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 1.18, time);
    osc.frequency.exponentialRampToValueAtTime(freq, time + 0.045);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);

    osc.connect(gain);
    gain.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + 0.12);
  }
}

export const soundtrackEngine = new CrestlineSoundtrackEngine();
