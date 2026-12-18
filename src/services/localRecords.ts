import {
  DEFAULT_CRAFT,
  type GhostSample,
  type RaceDifficulty,
  type TrackId,
  type TrackRecord,
  type WatercraftConfig,
} from '../types';

const CRAFT_KEY = 'crestline_craft_v1';
const NAME_KEY = 'crestline_name_v1';
const DIFFICULTY_KEY = 'crestline_difficulty_v1';
const RECORDS_KEY = 'crestline_local_records_v1';
const GHOST_PREFIX = 'crestline_ghost_v1_';

export function loadLocalDifficulty(): RaceDifficulty {
  try {
    const raw = localStorage.getItem(DIFFICULTY_KEY);
    if (raw === 'rookie' || raw === 'pro' || raw === 'champion') return raw;
    return 'pro';
  } catch {
    return 'pro';
  }
}

export function saveLocalDifficulty(diff: RaceDifficulty): void {
  try {
    localStorage.setItem(DIFFICULTY_KEY, diff);
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalCraft(): WatercraftConfig {
  try {
    const raw = localStorage.getItem(CRAFT_KEY);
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
  try {
    return localStorage.getItem(NAME_KEY) || 'Wave Rider';
  } catch {
    return 'Wave Rider';
  }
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
    const raw = localStorage.getItem(RECORDS_KEY);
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
    const raw = localStorage.getItem(`${GHOST_PREFIX}${trackId}`);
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
    // Store compact rounded numbers to stay well under localStorage limits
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
