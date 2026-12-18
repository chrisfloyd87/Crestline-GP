export type TrackId =
  | 'dolphin-cove'
  | 'drake-marina'
  | 'glacier-bay'
  | 'typhoon-atoll'
  | 'amazon-basin'
  | 'venice-canals'
  | 'prism-reef'
  | 'aegean-caldera';

export type CircuitId = 'pacific-cup' | 'world-tour';

export type RaceDifficulty = 'rookie' | 'pro' | 'champion';

export interface DifficultyConfig {
  id: RaceDifficulty;
  label: string;
  tagline: string;
  waveScale: number;
  botSkillScale: number;
  buoyMargin: number;
}

export const DIFFICULTY_PRESETS: Record<RaceDifficulty, DifficultyConfig> = {
  rookie: {
    id: 'rookie',
    label: 'Rookie',
    tagline: 'Calmer swells · Forgiving AI',
    waveScale: 0.72,
    botSkillScale: 0.84,
    buoyMargin: 2.4,
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    tagline: 'Authentic swells · Competitive AI',
    waveScale: 1.0,
    botSkillScale: 0.98,
    buoyMargin: 1.4,
  },
  champion: {
    id: 'champion',
    label: 'Champion',
    tagline: 'Heavy chop · Relentless AI',
    waveScale: 1.28,
    botSkillScale: 1.09,
    buoyMargin: 0.9,
  },
};

export type HullId = 'viper' | 'marlin' | 'titan' | 'phantom';

export type DecalStyle = 'stripe' | 'chevron' | 'wave' | 'carbon';

export type RaceMode = 'race' | 'time_trial' | 'multiplayer' | 'tournament';

export type ActiveTab = 'tracks' | 'multiplayer' | 'tournaments' | 'garage' | 'records';

export interface WatercraftConfig {
  hullId: HullId;
  primaryColor: string;
  accentColor: string;
  trimColor: string;
  decalStyle: DecalStyle;
  numberPlate: number;
  engineTune: number; // 1..5
  handlingTune: number; // 1..5
  stabilityTune: number; // 1..5
}

export interface HullSpec {
  id: HullId;
  name: string;
  archetype: string;
  description: string;
  topSpeed: number; // base stat 1..10
  acceleration: number; // 1..10
  handling: number; // 1..10
  stability: number; // 1..10
  length: number;
  beam: number;
  mass: number;
}

export interface PlayerProfile {
  uid: string;
  racerName: string;
  craft: WatercraftConfig;
  totalRaces: number;
  totalWins: number;
}

export interface TrackRecord {
  id: string;
  uid: string;
  racerName: string;
  trackId: TrackId;
  mode: 'race' | 'time_trial';
  totalTimeMs: number;
  bestLapMs: number;
  craftHull: HullId;
  craftColor: string;
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface TournamentDoc {
  id: string;
  title: string;
  hostUid: string;
  hostName: string;
  trackIds: TrackId[];
  status: 'open' | 'active' | 'completed';
  maxEntries: number;
  isPublic: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TournamentEntry {
  uid: string;
  racerName: string;
  craftHull: HullId;
  craftColor: string;
  points: number;
  totalTimeMs: number;
  bestLapMs: number;
  completedTracks: TrackId[];
  isPublic: boolean;
  updatedAt?: unknown;
}

export interface GhostSample {
  t: number; // elapsed seconds
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
}

export interface RaceFinishEntry {
  id: string;
  racerName: string;
  isLocal: boolean;
  isBot: boolean;
  craftHull: HullId;
  craftColor: string;
  position: number;
  totalTimeMs: number;
  bestLapMs: number;
  buoysCleared: number;
  stuntsLanded: number;
  finished: boolean;
}

export interface RaceTelemetry {
  phase: 'countdown' | 'racing' | 'finished';
  countdownValue: number;
  elapsedMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  speedKnots: number;
  speedKmh: number;
  turboLevel: number; // 0..5
  boostActive: boolean;
  airborne: boolean;
  airTimeMs: number;
  stuntBanner: string | null;
  buoyBanner: { text: string; kind: 'hit' | 'miss' | 'lap' } | null;
  nextBuoySide: 'left' | 'right' | null;
  nextBuoyDist: number;
  nextBuoyIndex: number;
  wrongWay: boolean;
  cameraMode: 'chase' | 'action' | 'cockpit';
  muted: boolean;
  gamepadConnected: boolean;
  gamepadName: string | null;
  minimapRacers: { id: string; x: number; z: number; isLocal: boolean; color: string }[];
  results: RaceFinishEntry[];
}

export interface MultiplayerPlayerInfo {
  clientId: string;
  uid: string;
  racerName: string;
  craft: WatercraftConfig;
  ready: boolean;
  isHost: boolean;
}

export interface MultiplayerRoomSummary {
  roomId: string;
  name: string;
  trackId: TrackId;
  laps: number;
  difficulty?: RaceDifficulty;
  status: 'lobby' | 'countdown' | 'racing' | 'finished';
  players: MultiplayerPlayerInfo[];
  maxPlayers: number;
  fillBots: boolean;
  hostId: string;
}

export interface RemoteRacerPacket {
  id: string;
  racerName: string;
  craft: WatercraftConfig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  lap: number;
  progress: number;
  turboLevel: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
}

export const HULL_SPECS: Record<HullId, HullSpec> = {
  viper: {
    id: 'viper',
    name: 'Viper S-800',
    archetype: 'All-Rounder',
    description: 'Balanced V-hull geometry tuned for responsive carving and predictable wave launches.',
    topSpeed: 7.8,
    acceleration: 8.2,
    handling: 8.0,
    stability: 7.8,
    length: 3.15,
    beam: 1.18,
    mass: 1.0,
  },
  marlin: {
    id: 'marlin',
    name: 'Marlin Slalom GT',
    archetype: 'Technical Carver',
    description: 'Deep-chine keels bite sharply through tight buoy gates with rapid mid-range punch.',
    topSpeed: 7.4,
    acceleration: 9.0,
    handling: 9.6,
    stability: 7.2,
    length: 2.95,
    beam: 1.12,
    mass: 0.9,
  },
  titan: {
    id: 'titan',
    name: 'Titan Offshore X',
    archetype: 'Heavy Wave-Crusher',
    description: 'Reinforced wide-beam hull slices through storm swells without losing composure.',
    topSpeed: 8.1,
    acceleration: 7.3,
    handling: 7.1,
    stability: 9.6,
    length: 3.4,
    beam: 1.32,
    mass: 1.24,
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom Hydro R',
    archetype: 'Top-Speed Prototype',
    description: 'Featherweight composite race shell delivering unmatched straight-line velocity and big air.',
    topSpeed: 9.6,
    acceleration: 8.6,
    handling: 7.6,
    stability: 6.4,
    length: 3.25,
    beam: 1.14,
    mass: 0.86,
  },
};

export const DEFAULT_CRAFT: WatercraftConfig = {
  hullId: 'viper',
  primaryColor: '#0ea5e9',
  accentColor: '#f59e0b',
  trimColor: '#f8fafc',
  decalStyle: 'chevron',
  numberPlate: 64,
  engineTune: 4,
  handlingTune: 3,
  stabilityTune: 3,
};

export const TUNING_BUDGET = 10;

export function formatRaceTime(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms) || ms <= 0) {
    return '--:--.---';
  }
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const millis = Math.floor(ms % 1000);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}
