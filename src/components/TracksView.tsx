import React, { useEffect, useRef, useState } from 'react';
import { Play, Timer, Trophy, Waves } from 'lucide-react';
import { TRACKS, type TrackConfig } from '../game/tracks';
import {
  formatRaceTime,
  HULL_SPECS,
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
  records: TrackRecord[];
  localUserId: string;
  onStartRace: (trackId: TrackId, mode: 'race' | 'time_trial') => void;
  onOpenGarage: () => void;
}

export const TracksView: React.FC<TracksViewProps> = ({
  craft,
  racerName,
  records,
  localUserId,
  onStartRace,
  onOpenGarage,
}) => {
  const [selectedId, setSelectedId] = useState<TrackId>('dolphin-cove');

  const featured: TrackConfig = TRACKS.find((t) => t.id === selectedId) ?? TRACKS[0];

  const getTrackStats = (trackId: TrackId) => {
    const trackRecs = records.filter((r) => r.trackId === trackId);
    const topGlobal = trackRecs.length > 0 ? trackRecs[0] : null;
    const personal = trackRecs.find((r) => r.uid === localUserId) ?? null;
    return { topGlobal, personal, count: trackRecs.length };
  };

  const featuredStats = getTrackStats(featured.id);

  return (
    <div className="space-y-10">
      {/* Hero Featured Course Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 relative rounded-xl overflow-hidden border border-white/10 bg-[#0f1e2c] min-h-[340px]">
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
              <span>{featured.difficulty}</span>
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

        {/* Right Launch & Course Timing Panel */}
        <div className="lg:col-span-5 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 sm:p-7 flex flex-col justify-between gap-6">
          <div className="space-y-5">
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

            <div className="border-t border-white/10 pt-5 grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs text-slate-400">Track Record</div>
                <div className={`font-mono text-lg font-bold tabular-nums mt-1 ${featuredStats.topGlobal ? 'text-amber-400' : 'text-slate-300'}`}>
                  {featuredStats.topGlobal ? formatRaceTime(featuredStats.topGlobal.totalTimeMs) : '--:--.---'}
                </div>
                <div className="text-xs text-slate-400 mt-0.5 truncate">
                  {featuredStats.topGlobal ? featuredStats.topGlobal.racerName : `Par Target ${formatRaceTime(featured.parTimeMs)}`}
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

            <div className="border-t border-white/10 pt-4 text-xs text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{featured.laps} Laps</span>
              <span aria-hidden="true">·</span>
              <span>{featured.buoyCount} Slalom Buoys</span>
              <span aria-hidden="true">·</span>
              <span>{featured.rampIndices.length} Jump Ramps</span>
              <span aria-hidden="true">·</span>
              <span>{featured.weather}</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => onStartRace(featured.id, 'race')}
              className="w-full py-3 px-5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Start Championship Race</span>
            </button>
            <button
              type="button"
              onClick={() => onStartRace(featured.id, 'time_trial')}
              className="w-full py-2.5 px-5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-medium text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Timer className="w-4 h-4 text-cyan-400" />
              <span>Launch Time Trial & Ghost</span>
            </button>
          </div>
        </div>
      </section>

      {/* All 4 Circuits Selector Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-white">Championship Circuits</h2>
          <p className="text-sm text-slate-400">
            Pass red buoys on the right and yellow buoys on the left to build full 5-bar turbo power.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {TRACKS.map((track) => {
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
