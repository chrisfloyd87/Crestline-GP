import {
  DEFAULT_CRAFT,
  DEFAULT_PLAYER_OPTIONS,
  type EngineClassId,
  type GhostSample,
  type PlayerOptions,
  type RaceDifficulty,
  type TrackId,
  type TrackRecord,
  type WatercraftConfig,
} from '../types';

const CRAFT_KEY = 'waverun_craft_v1';
const LEGACY_CRAFT_KEY = 'crestline_craft_v1';
const NAME_KEY = 'waverun_name_v1';
const LEGACY_NAME_KEY = 'crestline_name_v1';
const DIFFICULTY_KEY = 'waverun_difficulty_v1';
const LEGACY_DIFFICULTY_KEY = 'crestline_difficulty_v1';
const ENGINE_CLASS_KEY = 'waverun_engine_class_v1';
const OPTIONS_KEY = 'waverun_options_v1';
const RECORDS_KEY = 'waverun_local_records_v1';
const LEGACY_RECORDS_KEY = 'crestline_local_records_v1';
const GHOST_PREFIX = 'waverun_ghost_v1_';
const LEGACY_GHOST_PREFIX = 'crestline_ghost_v1_';

function readWithFallback(key: string, legacyKey: string): string | null {
  try {
    return localStorage.getItem(key) ?? localStorage.getItem(legacyKey);
  } catch {
    return null;
  }
}

export function loadLocalDifficulty(): RaceDifficulty {
  const raw = readWithFallback(DIFFICULTY_KEY, LEGACY_DIFFICULTY_KEY);
  if (raw === 'rookie' || raw === 'pro' || raw === 'champion') return raw;
  return 'pro';
}

export function saveLocalDifficulty(diff: RaceDifficulty): void {
  try {
    localStorage.setItem(DIFFICULTY_KEY, diff);
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalEngineClass(): EngineClassId {
  try {
    const raw = localStorage.getItem(ENGINE_CLASS_KEY);
    if (raw === '50cc' || raw === '150cc' || raw === '250cc') return raw;
    return '150cc';
  } catch {
    return '150cc';
  }
}

export function saveLocalEngineClass(engineClass: EngineClassId): void {
  try {
    localStorage.setItem(ENGINE_CLASS_KEY, engineClass);
  } catch {
    // Ignore storage errors
  }
}

export function loadPlayerOptions(): PlayerOptions {
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (!raw) return DEFAULT_PLAYER_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<PlayerOptions>;
    return {
      ...DEFAULT_PLAYER_OPTIONS,
      ...parsed,
      steeringSensitivity: Math.max(
        0.5,
        Math.min(1.8, Number(parsed.steeringSensitivity ?? DEFAULT_PLAYER_OPTIONS.steeringSensitivity))
      ),
      hudScale: [0.85, 1.0, 1.15].includes(Number(parsed.hudScale))
        ? Number(parsed.hudScale)
        : DEFAULT_PLAYER_OPTIONS.hudScale,
      hudOpacity: Math.max(0.5, Math.min(1.0, Number(parsed.hudOpacity ?? DEFAULT_PLAYER_OPTIONS.hudOpacity))),
      masterVolume: Math.max(0, Math.min(1, Number(parsed.masterVolume ?? DEFAULT_PLAYER_OPTIONS.masterVolume))),
      sfxVolume: Math.max(0, Math.min(1, Number(parsed.sfxVolume ?? DEFAULT_PLAYER_OPTIONS.sfxVolume))),
      musicVolume: Math.max(0, Math.min(1, Number(parsed.musicVolume ?? DEFAULT_PLAYER_OPTIONS.musicVolume))),
    };
  } catch {
    return DEFAULT_PLAYER_OPTIONS;
  }
}

export function savePlayerOptions(options: PlayerOptions): void {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalCraft(): WatercraftConfig {
  try {
    const raw = readWithFallback(CRAFT_KEY, LEGACY_CRAFT_KEY);
    if (!raw) return DEFAULT_CRAFT;
    return { ...DEFAULT_CRAFT, ...(JSON.parse(raw) as Partial<WatercraftConfig>) };
  } catch {
    return DEFAULT_CRAFT;
  }
}

export function saveLocalCraft(craft: WatercraftConfig): void {
  try {
    localStorage.setItem(CRAFT_KEY, JSON.stringify(craft));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalRacerName(): string {
  return readWithFallback(NAME_KEY, LEGACY_NAME_KEY) || 'Wave Rider';
}

export function saveLocalRacerName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.trim().slice(0, 24) || 'Wave Rider');
  } catch {
    // Ignore
  }
}

export function loadLocalRecords(): TrackRecord[] {
  try {
    const raw = readWithFallback(RECORDS_KEY, LEGACY_RECORDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TrackRecord[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalRecord(record: TrackRecord): boolean {
  const existing = loadLocalRecords();
  const idx = existing.findIndex((r) => r.trackId === record.trackId && r.mode === record.mode);
  if (idx >= 0) {
    const prev = existing[idx];
    const improvedTotal = record.totalTimeMs < prev.totalTimeMs;
    const improvedLap = record.bestLapMs < prev.bestLapMs;
    if (!improvedTotal && !improvedLap) return false;
    existing[idx] = {
      ...record,
      totalTimeMs: improvedTotal ? record.totalTimeMs : prev.totalTimeMs,
      bestLapMs: improvedLap ? record.bestLapMs : prev.bestLapMs,
    };
  } else {
    existing.push(record);
  }
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(existing));
  } catch {
    // Ignore
  }
  return true;
}

export function loadGhostReplay(trackId: TrackId): GhostSample[] {
  try {
    const raw = readWithFallback(`${GHOST_PREFIX}${trackId}`, `${LEGACY_GHOST_PREFIX}${trackId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GhostSample[]) : [];
  } catch {
    return [];
  }
}

export function saveGhostReplay(trackId: TrackId, samples: GhostSample[]): void {
  if (samples.length < 5) return;
  try {
    const compact = samples.map((s) => ({
      t: Math.round(s.t * 100) / 100,
      x: Math.round(s.x * 100) / 100,
      y: Math.round(s.y * 100) / 100,
      z: Math.round(s.z * 100) / 100,
      yaw: Math.round(s.yaw * 1000) / 1000,
      pitch: Math.round(s.pitch * 1000) / 1000,
      roll: Math.round(s.roll * 1000) / 1000,
    }));
    localStorage.setItem(`${GHOST_PREFIX}${trackId}`, JSON.stringify(compact));
  } catch {
    // Ignore quota limits
  }
}
