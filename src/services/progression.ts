import { getTrackById } from '../game/tracks';
import type {
  CircuitId,
  DailyChallenge,
  EngineClassId,
  HullId,
  PlayerProgression,
  RaceRewardBreakdown,
  StoreCatalogItem,
  StoreItemId,
  TrackId,
} from '../types';

const PROGRESSION_STORAGE_KEY = 'waverun_progression_v1';
const STARTER_CREDITS = 400;

export const STORE_CATALOG: StoreCatalogItem[] = [
  {
    id: 'pack-all-access',
    name: 'All-Access Pro Pass',
    tagline: 'Unlock every circuit, watercraft & 2× permanent earnings',
    description:
      'Instant lifetime access to Circuit 2 (World Tour), Circuit 3 (Horizon Frontiers), Phantom Hydro R prototype, Pro Neon Liveries, +2,500 Wave Credits, and a permanent 2× Credit & XP boost.',
    category: 'bundle',
    priceUsd: 9.99,
    priceCredits: null,
    creditsGrant: 2500,
    badge: 'BEST VALUE',
    includesItems: [
      'circuit-world-tour',
      'circuit-horizon-frontiers',
      'hull-phantom',
      'pack-neon-liveries',
    ],
  },
  {
    id: 'circuit-world-tour',
    name: 'Circuit 2 · World Tour Pass',
    tagline: '4 iconic global waterways + Freestyle arenas',
    description:
      'Unlocks Amazon Rapids, Venice Grand Canal, Prism Tideway (Rainbow Water), and Aegean Caldera across Championship, Time Trial, Multiplayer, and Freestyle modes.',
    category: 'circuit',
    priceUsd: 3.99,
    priceCredits: 1500,
    badge: '4 Courses',
    unlocksCircuit: 'world-tour',
  },
  {
    id: 'circuit-horizon-frontiers',
    name: 'Circuit 3 · Horizon Frontiers Pass',
    tagline: '3 signature exotic night & canyon circuits',
    description:
      'Unlocks Kyoto Lantern Bay, Red Sea Coral Canyon, and Bioluminescent Trench with custom glowing ocean shaders, slalom gates, and mega jump ramps.',
    category: 'circuit',
    priceUsd: 4.99,
    priceCredits: 2400,
    badge: 'NEW · 3 Courses',
    unlocksCircuit: 'horizon-frontiers',
  },
  {
    id: 'hull-phantom',
    name: 'Phantom Hydro R Prototype',
    tagline: '9.6 Top Speed featherweight carbon racer',
    description:
      'Unlocks the ultra-fast Phantom Hydro R hull in the Garage. Featherweight composite construction delivers unmatched straightaway velocity and huge ramp air.',
    category: 'watercraft',
    priceUsd: 2.49,
    priceCredits: 1200,
    badge: '9.6 Speed',
    unlocksHull: 'phantom',
  },
  {
    id: 'pack-neon-liveries',
    name: 'Pro Neon Livery & Paint Pack',
    tagline: 'Exclusive decals & 4 electric metallic hull finishes',
    description:
      'Unlocks Tidal Crest & Carbon Slash factory decals plus Cyber Magenta, Electric Lime, Solar Gold, and Aurora Violet hull paints in the Garage.',
    category: 'cosmetic',
    priceUsd: 1.99,
    priceCredits: 800,
    badge: 'Cosmetics',
  },
  {
    id: 'credits-pouch',
    name: '1,200 Wave Credits',
    tagline: 'Starter credit pouch for instant Garage & Circuit unlocks',
    description:
      'Adds 1,200 Wave Credits directly to your paddock balance — enough to unlock the Phantom Hydro R or Pro Neon Liveries immediately.',
    category: 'credits',
    priceUsd: 1.99,
    priceCredits: null,
    creditsGrant: 1200,
  },
  {
    id: 'credits-chest',
    name: '3,500 Wave Credits Chest',
    tagline: 'Championship credit chest with +45% bonus value',
    description:
      'Adds 3,500 Wave Credits directly to your paddock balance — enough to unlock multiple Circuits and Pro Garage upgrades.',
    category: 'credits',
    priceUsd: 4.99,
    priceCredits: null,
    creditsGrant: 3500,
    badge: '+45% Bonus',
  },
];

export const PRO_LIVERY_PRIMARY_SWATCHES = ['#d946ef', '#84cc16', '#facc15', '#8b5cf6'];
export const PRO_LIVERY_DECALS = ['wave', 'carbon'] as const;

export function getStoreItemById(id: StoreItemId): StoreCatalogItem | undefined {
  return STORE_CATALOG.find((item) => item.id === id);
}

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function generateDailyChallenges(dateKey: string): DailyChallenge[] {
  // Deterministic daily rotation based on date string
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) {
    hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  }

  const pool: Omit<DailyChallenge, 'progress' | 'claimed'>[] = [
    {
      id: `${dateKey}_buoys`,
      title: 'Slalom Precision',
      description: 'Clear 12 slalom buoys cleanly across any races',
      metric: 'buoys',
      target: 12,
      rewardCredits: 250,
      rewardXp: 180,
    },
    {
      id: `${dateKey}_stunts`,
      title: 'Big Air Showstopper',
      description: 'Land 3 mid-air ramp stunts in Race or Freestyle',
      metric: 'stunts',
      target: 3,
      rewardCredits: 320,
      rewardXp: 240,
    },
    {
      id: `${dateKey}_wins`,
      title: 'Podium Sovereign',
      description: 'Win 1 Championship race (1st place)',
      metric: 'wins',
      target: 1,
      rewardCredits: 400,
      rewardXp: 300,
    },
    {
      id: `${dateKey}_freestyle`,
      title: 'Lagoon Combo King',
      description: 'Score 3,000 stunt points in Freestyle Lagoon',
      metric: 'freestyle_score',
      target: 3000,
      rewardCredits: 300,
      rewardXp: 220,
    },
    {
      id: `${dateKey}_races`,
      title: 'Open Water Grinder',
      description: 'Complete 2 races in any CC class',
      metric: 'races',
      target: 2,
      rewardCredits: 280,
      rewardXp: 200,
    },
  ];

  // Always include 1 stunt/freestyle mission, 1 buoy/race mission, and 1 win mission
  const picks = [
    pool[hash % 2 === 0 ? 0 : 4],
    pool[hash % 2 === 0 ? 1 : 3],
    pool[2],
  ];

  return picks.map((c) => ({
    ...c,
    progress: 0,
    claimed: false,
  }));
}

export function xpNeededForLevel(level: number): number {
  return Math.round(280 + (level - 1) * 140 + Math.pow(Math.max(0, level - 1), 1.35) * 45);
}

export function computeLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  let lvl = 1;
  let remaining = Math.max(0, Math.floor(xp));
  while (lvl < 99) {
    const need = xpNeededForLevel(lvl);
    if (remaining < need) {
      return {
        level: lvl,
        currentLevelXp: remaining,
        nextLevelXp: need,
        progressPct: Math.min(100, Math.round((remaining / need) * 100)),
      };
    }
    remaining -= need;
    lvl += 1;
  }
  return { level: 99, currentLevelXp: remaining, nextLevelXp: 1, progressPct: 100 };
}

export function getRankTitle(level: number): string {
  if (level >= 25) return 'Wave Sovereign';
  if (level >= 15) return 'Tidal Legend';
  if (level >= 10) return 'Hydro Ace';
  if (level >= 6) return 'Slalom Specialist';
  if (level >= 3) return 'Wave Carver';
  return 'Coastal Rookie';
}

export function createDefaultProgression(): PlayerProgression {
  const dateKey = getTodayDateKey();
  return {
    credits: STARTER_CREDITS,
    xp: 0,
    level: 1,
    winStreak: 0,
    bestWinStreak: 0,
    totalRaces: 0,
    totalWins: 0,
    totalStunts: 0,
    totalBuoys: 0,
    ownedItems: [],
    dailyDateKey: dateKey,
    dailyChallenges: generateDailyChallenges(dateKey),
  };
}

export function loadProgression(): PlayerProgression {
  const today = getTodayDateKey();
  try {
    const raw = window.localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (!raw) return createDefaultProgression();
    const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
    const xp = Math.max(0, Number(parsed.xp) || 0);
    const { level } = computeLevelFromXp(xp);
    const sameDay = parsed.dailyDateKey === today && Array.isArray(parsed.dailyChallenges) && parsed.dailyChallenges.length === 3;
    return {
      credits: Math.max(0, Math.round(Number(parsed.credits ?? STARTER_CREDITS))),
      xp,
      level,
      winStreak: Math.max(0, Number(parsed.winStreak) || 0),
      bestWinStreak: Math.max(0, Number(parsed.bestWinStreak) || 0),
      totalRaces: Math.max(0, Number(parsed.totalRaces) || 0),
      totalWins: Math.max(0, Number(parsed.totalWins) || 0),
      totalStunts: Math.max(0, Number(parsed.totalStunts) || 0),
      totalBuoys: Math.max(0, Number(parsed.totalBuoys) || 0),
      ownedItems: Array.isArray(parsed.ownedItems) ? (parsed.ownedItems as StoreItemId[]) : [],
      dailyDateKey: today,
      dailyChallenges: sameDay
        ? (parsed.dailyChallenges as DailyChallenge[])
        : generateDailyChallenges(today),
    };
  } catch {
    return createDefaultProgression();
  }
}

export function saveProgression(prog: PlayerProgression): void {
  try {
    window.localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(prog));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasAllAccessPass(ownedItems: StoreItemId[], isAdmin: boolean): boolean {
  return isAdmin || ownedItems.includes('pack-all-access');
}

export function isItemOwned(itemId: StoreItemId, ownedItems: StoreItemId[], isAdmin: boolean): boolean {
  if (itemId === 'credits-pouch' || itemId === 'credits-chest') return false;
  if (isAdmin) return true;
  if (ownedItems.includes(itemId)) return true;
  if (ownedItems.includes('pack-all-access')) {
    const bundle = getStoreItemById('pack-all-access');
    if (bundle?.includesItems?.includes(itemId)) return true;
  }
  return false;
}

export function isCircuitUnlocked(circuitId: CircuitId, ownedItems: StoreItemId[], isAdmin: boolean): boolean {
  if (circuitId === 'pacific-cup' || isAdmin) return true;
  if (circuitId === 'world-tour') {
    return isItemOwned('circuit-world-tour', ownedItems, isAdmin);
  }
  if (circuitId === 'horizon-frontiers') {
    return isItemOwned('circuit-horizon-frontiers', ownedItems, isAdmin);
  }
  return true;
}

export function getCircuitStoreItemId(circuitId: CircuitId): StoreItemId | null {
  if (circuitId === 'world-tour') return 'circuit-world-tour';
  if (circuitId === 'horizon-frontiers') return 'circuit-horizon-frontiers';
  return null;
}

export function isTrackUnlocked(trackId: TrackId, ownedItems: StoreItemId[], isAdmin: boolean): boolean {
  const track = getTrackById(trackId);
  return isCircuitUnlocked(track.circuit, ownedItems, isAdmin);
}

export function isHullUnlocked(hullId: HullId, ownedItems: StoreItemId[], isAdmin: boolean): boolean {
  if (hullId === 'apex') return isAdmin;
  if (hullId === 'phantom') return isItemOwned('hull-phantom', ownedItems, isAdmin);
  return true;
}

export function isLiveryPackUnlocked(ownedItems: StoreItemId[], isAdmin: boolean): boolean {
  return isItemOwned('pack-neon-liveries', ownedItems, isAdmin);
}

export function grantStoreItem(
  current: PlayerProgression,
  itemId: StoreItemId
): PlayerProgression {
  const item = getStoreItemById(itemId);
  if (!item) return current;

  const owned = new Set<StoreItemId>(current.ownedItems);
  if (item.category !== 'credits') {
    owned.add(item.id);
    if (item.includesItems) {
      for (const inc of item.includesItems) {
        owned.add(inc);
      }
    }
  }

  const next: PlayerProgression = {
    ...current,
    credits: current.credits + (item.creditsGrant ?? 0),
    ownedItems: Array.from(owned),
  };
  saveProgression(next);
  return next;
}

export function purchaseWithWaveCredits(
  current: PlayerProgression,
  itemId: StoreItemId,
  isAdmin: boolean
): { ok: boolean; error?: string; progression: PlayerProgression } {
  const item = getStoreItemById(itemId);
  if (!item) return { ok: false, error: 'Item not found.', progression: current };
  if (isItemOwned(itemId, current.ownedItems, isAdmin)) {
    return { ok: false, error: 'Already unlocked!', progression: current };
  }
  if (item.priceCredits === null) {
    return { ok: false, error: 'This pack requires Pro Shop checkout.', progression: current };
  }
  if (current.credits < item.priceCredits) {
    return {
      ok: false,
      error: `Need ${(item.priceCredits - current.credits).toLocaleString()} more Wave Credits.`,
      progression: current,
    };
  }
  const deducted: PlayerProgression = {
    ...current,
    credits: current.credits - item.priceCredits,
  };
  const granted = grantStoreItem(deducted, itemId);
  return { ok: true, progression: granted };
}

export function claimDailyChallenge(
  current: PlayerProgression,
  challengeId: string,
  isAdmin: boolean
): { ok: boolean; progression: PlayerProgression; creditsEarned: number; xpEarned: number } {
  const target = current.dailyChallenges.find((c) => c.id === challengeId);
  if (!target || target.claimed || target.progress < target.target) {
    return { ok: false, progression: current, creditsEarned: 0, xpEarned: 0 };
  }
  const passMult = hasAllAccessPass(current.ownedItems, isAdmin) ? 2 : 1;
  const creditsEarned = target.rewardCredits * passMult;
  const xpEarned = target.rewardXp * passMult;
  const nextXp = current.xp + xpEarned;
  const { level } = computeLevelFromXp(nextXp);

  const next: PlayerProgression = {
    ...current,
    credits: current.credits + creditsEarned,
    xp: nextXp,
    level,
    dailyChallenges: current.dailyChallenges.map((c) =>
      c.id === challengeId ? { ...c, claimed: true } : c
    ),
  };
  saveProgression(next);
  return { ok: true, progression: next, creditsEarned, xpEarned };
}

export function awardRaceRewards(params: {
  current: PlayerProgression;
  position: number;
  isTimeTrial: boolean;
  engineClass: EngineClassId;
  buoysCleared: number;
  stuntsLanded: number;
  newRecord: boolean;
  isAdmin: boolean;
}): { progression: PlayerProgression; breakdown: RaceRewardBreakdown } {
  const { current, position, isTimeTrial, engineClass, buoysCleared, stuntsLanded, newRecord, isAdmin } = params;

  const wonRace = !isTimeTrial && position === 1;
  const nextWinStreak = wonRace ? current.winStreak + 1 : isTimeTrial ? current.winStreak : 0;
  const bestWinStreak = Math.max(current.bestWinStreak, nextWinStreak);

  const baseCredits = isTimeTrial
    ? 140
    : position === 1
      ? 260
      : position === 2
        ? 170
        : position === 3
          ? 120
          : 80;

  const ccMult = engineClass === '250cc' ? 1.55 : engineClass === '150cc' ? 1.2 : 1.0;
  const ccBonusCredits = Math.round(baseCredits * (ccMult - 1));
  const streakPct = wonRace ? Math.min(1.0, Math.max(0, nextWinStreak - 1) * 0.25) : 0;
  const streakBonusCredits = Math.round(baseCredits * streakPct);
  const buoyCredits = buoysCleared * 10;
  const stuntCredits = stuntsLanded * 40;
  const recordBonusCredits = newRecord ? 150 : 0;
  const passMultiplier = hasAllAccessPass(current.ownedItems, isAdmin) ? 2 : 1;

  const subtotal =
    baseCredits + ccBonusCredits + streakBonusCredits + buoyCredits + stuntCredits + recordBonusCredits;
  const totalCredits = subtotal * passMultiplier;
  const totalXp = Math.round((140 + buoysCleared * 6 + stuntsLanded * 28 + (wonRace ? 120 : 40)) * ccMult) * passMultiplier;

  const prevLevel = current.level;
  const nextXp = current.xp + totalXp;
  const { level: newLevel } = computeLevelFromXp(nextXp);

  // Advance daily challenges
  const completedChallengeTitles: string[] = [];
  const updatedChallenges = current.dailyChallenges.map((c) => {
    if (c.claimed) return c;
    let delta = 0;
    if (c.metric === 'buoys') delta = buoysCleared;
    else if (c.metric === 'stunts') delta = stuntsLanded;
    else if (c.metric === 'wins' && wonRace) delta = 1;
    else if (c.metric === 'races') delta = 1;

    const nextProgress = Math.min(c.target, c.progress + delta);
    if (c.progress < c.target && nextProgress >= c.target) {
      completedChallengeTitles.push(c.title);
    }
    return { ...c, progress: nextProgress };
  });

  const progression: PlayerProgression = {
    ...current,
    credits: current.credits + totalCredits,
    xp: nextXp,
    level: newLevel,
    winStreak: nextWinStreak,
    bestWinStreak,
    totalRaces: current.totalRaces + 1,
    totalWins: current.totalWins + (wonRace ? 1 : 0),
    totalStunts: current.totalStunts + stuntsLanded,
    totalBuoys: current.totalBuoys + buoysCleared,
    dailyChallenges: updatedChallenges,
  };
  saveProgression(progression);

  return {
    progression,
    breakdown: {
      baseCredits,
      ccBonusCredits,
      streakBonusCredits,
      buoyCredits,
      stuntCredits,
      recordBonusCredits,
      passMultiplier,
      totalCredits,
      totalXp,
      leveledUp: newLevel > prevLevel,
      newLevel,
      rankTitle: getRankTitle(newLevel),
      winStreak: nextWinStreak,
      completedChallengeTitles,
    },
  };
}

export function awardFreestyleSessionRewards(params: {
  current: PlayerProgression;
  freestyleScore: number;
  stuntsLanded: number;
  isAdmin: boolean;
}): { progression: PlayerProgression; creditsEarned: number; xpEarned: number } {
  const { current, freestyleScore, stuntsLanded, isAdmin } = params;
  if (freestyleScore <= 0 && stuntsLanded <= 0) {
    return { progression: current, creditsEarned: 0, xpEarned: 0 };
  }
  const passMult = hasAllAccessPass(current.ownedItems, isAdmin) ? 2 : 1;
  const creditsEarned = Math.min(600, Math.round(freestyleScore / 20) + stuntsLanded * 25) * passMult;
  const xpEarned = Math.min(450, Math.round(freestyleScore / 25) + stuntsLanded * 30) * passMult;
  const nextXp = current.xp + xpEarned;
  const { level } = computeLevelFromXp(nextXp);

  const updatedChallenges = current.dailyChallenges.map((c) => {
    if (c.claimed) return c;
    let delta = 0;
    if (c.metric === 'stunts') delta = stuntsLanded;
    else if (c.metric === 'freestyle_score') delta = freestyleScore;
    return { ...c, progress: Math.min(c.target, c.progress + delta) };
  });

  const next: PlayerProgression = {
    ...current,
    credits: current.credits + creditsEarned,
    xp: nextXp,
    level,
    totalStunts: current.totalStunts + stuntsLanded,
    dailyChallenges: updatedChallenges,
  };
  saveProgression(next);
  return { progression: next, creditsEarned, xpEarned };
}
