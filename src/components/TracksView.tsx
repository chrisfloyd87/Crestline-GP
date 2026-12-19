import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Coins,
  Flame,
  Gauge,
  Gift,
  Lock,
  Play,
  ShoppingBag,
  Sparkles,
  Timer,
  Trophy,
  Waves,
  Zap,
} from 'lucide-react';
import { CIRCUITS, TRACKS, type TrackConfig } from '../game/tracks';
import {
  getCircuitStoreItemId,
  getStoreItemById,
  isCircuitUnlocked,
} from '../services/progression';
import {
  DIFFICULTY_PRESETS,
  ENGINE_CLASS_PRESETS,
  formatRaceTime,
  HULL_SPECS,
  type CircuitId,
  type EngineClassId,
  type PlayerProgression,
  type RaceDifficulty,
  type TrackId,
  type TrackRecord,
  type WatercraftConfig,
} from '../types';

interface TrackPreviewImageProps {
  src: string;
  alt: string;
  fallbackTitle?: string;
  compact?: boolean;
  className?: string;
}

const TrackPreviewImage: React.FC<TrackPreviewImageProps> = ({
  src,
  alt,
  fallbackTitle,
  compact = false,
  className = '',
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-cyan-900 via-[#0f1e2c] to-slate-950 flex flex-col items-center justify-center p-6 text-center">
        <Waves className={compact ? 'w-8 h-8 text-cyan-400' : 'w-12 h-12 text-cyan-400 mb-3'} />
        {fallbackTitle && (
          <div className="font-display text-2xl font-bold text-white">{fallbackTitle}</div>
        )}
      </div>
    );
  }

  return (
    <>
      <div
        aria-hidden="true"
        className={`absolute inset-0 bg-gradient-to-br from-[#122c42] via-[#0d1f30] to-[#09131c] transition-opacity duration-300 ${
          loaded ? 'opacity-0 pointer-events-none' : 'opacity-100 animate-pulse'
        }`}
      />
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
        className={`w-full h-full object-cover transition-opacity duration-300 ${
          loaded ? 'opacity-100' : 'opacity-0'
        } ${className}`}
      />
    </>
  );
};

interface TracksViewProps {
  craft: WatercraftConfig;
  racerName: string;
  difficulty: RaceDifficulty;
  engineClass: EngineClassId;
  progression: PlayerProgression;
  isAdmin: boolean;
  onChangeDifficulty: (diff: RaceDifficulty) => void;
  onChangeEngineClass: (cc: EngineClassId) => void;
  records: TrackRecord[];
  localUserId: string;
  onStartRace: (trackId: TrackId, mode: 'race' | 'time_trial') => void;
  onOpenGarage: () => void;
  onOpenShop: () => void;
  onClaimChallenge: (challengeId: string) => void;
}

const DIFFICULTY_ORDER: RaceDifficulty[] = ['rookie', 'pro', 'champion'];
const ENGINE_CLASS_ORDER: EngineClassId[] = ['50cc', '150cc', '250cc'];

export const TracksView: React.FC<TracksViewProps> = ({
  craft,
  racerName,
  difficulty,
  engineClass,
  progression,
  isAdmin,
  onChangeDifficulty,
  onChangeEngineClass,
  records,
  localUserId,
  onStartRace,
  onOpenGarage,
  onOpenShop,
  onClaimChallenge,
}) => {
  const [selectedCircuit, setSelectedCircuit] = useState<CircuitId>('pacific-cup');
  const [selectedId, setSelectedId] = useState<TrackId>('dolphin-cove');

  const circuitTracks = TRACKS.filter((t) => t.circuit === selectedCircuit);
  const featured: TrackConfig = TRACKS.find((t) => t.id === selectedId) ?? circuitTracks[0] ?? TRACKS[0];
  const activeCircuitInfo = CIRCUITS.find((c) => c.id === selectedCircuit) ?? CIRCUITS[0];
  const activeCircuitUnlocked = isCircuitUnlocked(selectedCircuit, progression.ownedItems, isAdmin);
  const activeCircuitStoreId = getCircuitStoreItemId(selectedCircuit);
  const activeCircuitStoreItem = activeCircuitStoreId ? getStoreItemById(activeCircuitStoreId) : undefined;

  const handleSelectCircuit = (cid: CircuitId) => {
    setSelectedCircuit(cid);
    const first = TRACKS.find((t) => t.circuit === cid);
    if (first) setSelectedId(first.id);
  };

  const getTrackStats = (trackId: TrackId) => {
    const trackRecs = records.filter((r) => r.trackId === trackId);
    const topGlobal = trackRecs.length > 0 ? trackRecs[0] : null;
    const personal = trackRecs.find((r) => r.uid === localUserId) ?? null;
    return { topGlobal, personal, count: trackRecs.length };
  };

  const featuredStats = getTrackStats(featured.id);
  const diffPreset = DIFFICULTY_PRESETS[difficulty];
  const ccPreset = ENGINE_CLASS_PRESETS[engineClass];

  return (
    <div className="space-y-8">
      {/* 3-Circuit Switcher Bar (Pacific Cup FREE, World Tour & Horizon Frontiers Earnable/Purchasable) */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {CIRCUITS.map((circ) => {
          const active = circ.id === selectedCircuit;
          const isNew = circ.id === 'horizon-frontiers';
          const isWorld = circ.id === 'world-tour';
          const unlocked = isCircuitUnlocked(circ.id, progression.ownedItems, isAdmin);
          const storeId = getCircuitStoreItemId(circ.id);
          const storeItem = storeId ? getStoreItemById(storeId) : undefined;
          return (
            <button
              key={circ.id}
              type="button"
              onClick={() => handleSelectCircuit(circ.id)}
              className={`text-left rounded-xl p-4 sm:p-5 border transition-all cursor-pointer flex items-start justify-between gap-3 ${
                active
                  ? isNew
                    ? 'bg-gradient-to-r from-[#13253a] via-[#17283c] to-[#112031] border-amber-400/80 ring-1 ring-amber-400/35'
                    : isWorld
                      ? 'bg-gradient-to-r from-[#13253a] via-[#1b1f3b] to-[#13253a] border-fuchsia-400/80 ring-1 ring-fuchsia-400/35'
                      : 'bg-[#0f1e2c] border-cyan-400 ring-1 ring-cyan-400/35'
                  : 'bg-[#0c1824] border-white/10 hover:border-white/25'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="font-display text-base sm:text-lg font-bold text-white leading-tight">
                    {circ.name}
                  </span>
                  {!unlocked ? (
                    <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  ) : isNew ? (
                    <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : null}
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">{circ.subtitle}</p>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap shrink-0 ${
                  !unlocked
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                    : isNew
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-400/35'
                      : isWorld
                        ? 'bg-fuchsia-500/20 text-fuchsia-300 border border-fuchsia-400/35'
                        : 'bg-cyan-500/15 text-cyan-300 border border-cyan-400/30'
                }`}
              >
                {unlocked
                  ? circ.badge
                  : storeItem?.priceCredits
                    ? `${storeItem.priceCredits.toLocaleString()} WC · $${storeItem.priceUsd.toFixed(2)}`
                    : 'Pro Shop'}
              </span>
            </button>
          );
        })}
      </section>

      {/* Compact Daily Challenges & Win Streak Strip */}
      <section className="bg-[#0f1e2c]/90 border border-white/10 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-xs">
            <span className="font-display font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Trophy className="w-3.5 h-3.5 text-amber-400" />
              <span>Daily Challenges</span>
            </span>
            {progression.winStreak > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 font-bold">
                <Flame className="w-3 h-3" />
                <span>{progression.winStreak} Win Streak (+{Math.min(100, (progression.winStreak - 1) * 25)}% WC)</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenShop}
            className="text-xs font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1.5 cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5" />
            <span>{progression.credits.toLocaleString()} WC · Pro Shop →</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {progression.dailyChallenges.map((c) => {
            const pct = Math.min(100, Math.round((c.progress / c.target) * 100));
            const canClaim = !c.claimed && c.progress >= c.target;
            return (
              <div
                key={c.id}
                className="rounded-lg bg-[#09131c] border border-white/10 px-3.5 py-2.5 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-100 truncate">{c.title}</span>
                    <span className="font-mono text-[11px] text-cyan-300 tabular-nums shrink-0">
                      {c.progress}/{c.target}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        c.claimed ? 'bg-emerald-400' : canClaim ? 'bg-amber-400' : 'bg-cyan-400'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
                {c.claimed ? (
                  <span className="text-[10px] font-bold text-emerald-400 flex items-center gap-0.5 shrink-0">
                    <Check className="w-3 h-3" />
                    Done
                  </span>
                ) : canClaim ? (
                  <button
                    type="button"
                    onClick={() => onClaimChallenge(c.id)}
                    className="px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Gift className="w-3 h-3" />
                    <span>+{c.rewardCredits}</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-mono text-amber-300/90 font-semibold shrink-0">
                    +{c.rewardCredits} WC
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Hero Featured Course Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-white/10 bg-[#0f1e2c] min-h-[360px]">
          <TrackPreviewImage
            src={featured.imageUrl}
            alt={`${featured.name} jet ski circuit`}
            fallbackTitle={featured.name}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#09131c]/95 via-[#09131c]/35 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-8">
            <div className="text-xs font-medium text-cyan-300 flex flex-wrap items-center gap-2">
              <span>{featured.region}</span>
              <span aria-hidden="true">·</span>
              <span>{featured.difficulty} Course</span>
              <span aria-hidden="true">·</span>
              <span>{featured.swellLabel}</span>
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mt-1.5 [text-wrap:balance]">
              {featured.name}
            </h1>
            <p className="text-sm text-slate-300 mt-2 max-w-xl leading-relaxed">
              {featured.description}
            </p>
          </div>
        </div>

        {/* Right Launch, Engine CC, Difficulty & Course Timing Panel */}
        <div className="lg:col-span-5 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 sm:p-7 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <div className="text-xs font-medium text-slate-400">Selected Watercraft</div>
              <div className="mt-1 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-4 h-4 rounded-sm shrink-0 border border-white/20"
                    style={{ backgroundColor: craft.primaryColor }}
                  />
                  <div className="truncate">
                    <span className="font-display text-lg font-bold text-white">
                      {HULL_SPECS[craft.hullId].name}
                    </span>
                    <span className="text-xs text-slate-400 ml-2">#{craft.numberPlate} · {racerName}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenGarage}
                  className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Customize
                </button>
              </div>
            </div>

            {/* Engine CC Class Selector (50cc / 150cc / 250cc) */}
            <div className="border-t border-white/10 pt-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span>Engine Class</span>
                </span>
                <span className="text-[11px] text-slate-400">{ccPreset.tagline}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-[#09131c] p-1 rounded-lg border border-white/10" role="group" aria-label="Engine Class">
                {ENGINE_CLASS_ORDER.map((cc) => {
                  const preset = ENGINE_CLASS_PRESETS[cc];
                  const active = engineClass === cc;
                  return (
                    <button
                      key={cc}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeEngineClass(cc)}
                      className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? cc === '250cc'
                            ? 'bg-fuchsia-500 text-slate-950'
                            : cc === '150cc'
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Adjustable Race Difficulty Selector (applies to every course) */}
            <div className="border-t border-white/10 pt-3.5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300 flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Race Difficulty</span>
                </span>
                <span className="text-[11px] text-slate-400">{diffPreset.tagline}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-[#09131c] p-1 rounded-lg border border-white/10" role="group" aria-label="Race Difficulty">
                {DIFFICULTY_ORDER.map((id) => {
                  const p = DIFFICULTY_PRESETS[id];
                  const active = difficulty === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChangeDifficulty(id)}
                      className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? id === 'champion'
                            ? 'bg-amber-500 text-slate-950'
                            : id === 'pro'
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-emerald-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-white/10 pt-3.5 grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-400">Track Record</div>
                <div className={`font-mono text-lg font-bold tabular-nums mt-1 ${featuredStats.topGlobal ? 'text-amber-400' : 'text-slate-300'}`}>
                  {featuredStats.topGlobal ? formatRaceTime(featuredStats.topGlobal.totalTimeMs) : '--:--.---'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 truncate">
                  {featuredStats.topGlobal ? featuredStats.topGlobal.racerName : 'No record posted yet'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-400">Personal Record</div>
                <div className="font-mono text-lg font-bold text-white tabular-nums mt-1">
                  {featuredStats.personal ? formatRaceTime(featuredStats.personal.totalTimeMs) : '--:--.---'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {featuredStats.personal ? `Best Lap ${formatRaceTime(featuredStats.personal.bestLapMs)}` : 'No time set yet'}
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 pt-3 text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{featured.laps} Laps</span>
              <span aria-hidden="true">·</span>
              <span>{featured.buoyCount} Slalom Buoys</span>
              <span aria-hidden="true">·</span>
              <span>{featured.rampIndices.length} Jump Ramps</span>
              <span aria-hidden="true">·</span>
              <span>
                Par <strong className="font-mono text-slate-200" data-testid="featured-par-target">{formatRaceTime(featured.parTimeMs)}</strong>
              </span>
            </div>
          </div>

          <div className="space-y-2.5">
            {activeCircuitUnlocked ? (
              <>
                <button
                  type="button"
                  data-testid="start-race-btn"
                  onClick={() => onStartRace(featured.id, 'race')}
                  className="w-full py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start {engineClass} {diffPreset.label} Race</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartRace(featured.id, 'time_trial')}
                  className="w-full py-2.5 px-5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Timer className="w-4 h-4 text-cyan-400" />
                  <span>Launch Time Trial &amp; Ghost</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="unlock-circuit-btn"
                  onClick={onOpenShop}
                  className="w-full py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock className="w-4 h-4" />
                  <span>
                    Unlock {activeCircuitInfo.name} ·{' '}
                    {activeCircuitStoreItem?.priceCredits
                      ? `${activeCircuitStoreItem.priceCredits.toLocaleString()} WC or $${activeCircuitStoreItem.priceUsd.toFixed(2)}`
                      : 'Pro Shop'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="w-full py-2.5 px-5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-medium text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Open Pro Shop (Or Get All-Access Pass)</span>
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Active Circuit Course Selector Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-white">{activeCircuitInfo.name}</h2>
          <p className="text-sm text-slate-400">
            Pass red buoys on the right and yellow buoys on the left to build full 5-bar turbo power.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {circuitTracks.map((track) => {
            const isSelected = track.id === selectedId;
            const stats = getTrackStats(track.id);
            return (
              <div
                key={track.id}
                onClick={() => setSelectedId(track.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedId(track.id);
                  }
                }}
                className={`group rounded-xl overflow-hidden bg-[#0f1e2c] border transition-colors cursor-pointer flex flex-col ${
                  isSelected
                    ? 'border-cyan-400 ring-1 ring-cyan-400/40'
                    : 'border-white/10 hover:border-white/25'
                }`}
              >
                <div className="relative aspect-16/9 overflow-hidden bg-[#0c1b29]">
                  <TrackPreviewImage
                    src={track.imageUrl}
                    alt={track.name}
                    compact
                    className="group-hover:scale-105 transition-[opacity,transform] duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#09131c]/85 via-transparent to-transparent" />
                  <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs text-slate-200">
                    <span>{track.difficulty}</span>
                    <span>{track.swellLabel}</span>
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-white">{track.name}</h3>
                    <div className="text-xs text-slate-400 mt-1">
                      {track.region} · {track.laps} Laps
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/10 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400 flex items-center gap-1">
                        <Trophy className="w-3.5 h-3.5 text-amber-400" />
                        Top Time
                      </span>
                      <span className="font-mono font-semibold text-amber-300 tabular-nums">
                        {stats.topGlobal ? formatRaceTime(stats.topGlobal.totalTimeMs) : '--:--.---'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Your PB</span>
                      <span className="font-mono text-slate-200 tabular-nums">
                        {stats.personal ? formatRaceTime(stats.personal.totalTimeMs) : '--:--.---'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
