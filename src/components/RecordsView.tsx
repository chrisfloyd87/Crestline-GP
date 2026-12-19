import React, { useMemo, useState } from 'react';
import { Play, Timer, Trophy } from 'lucide-react';
import { CIRCUITS, TRACKS } from '../game/tracks';
import {
  formatRaceTime,
  HULL_SPECS,
  type CircuitId,
  type TrackId,
  type TrackRecord,
} from '../types';

interface RecordsViewProps {
  records: TrackRecord[];
  localUserId: string;
  loading: boolean;
  onStartRace: (trackId: TrackId, mode: 'race' | 'time_trial') => void;
}

export const RecordsView: React.FC<RecordsViewProps> = ({
  records,
  localUserId,
  loading,
  onStartRace,
}) => {
  const [circuitFilter, setCircuitFilter] = useState<'all' | CircuitId>('all');
  const [selectedTrack, setSelectedTrack] = useState<TrackId>('dolphin-cove');
  const [modeFilter, setModeFilter] = useState<'all' | 'race' | 'time_trial'>('all');

  const visibleTracks = useMemo(
    () => (circuitFilter === 'all' ? TRACKS : TRACKS.filter((t) => t.circuit === circuitFilter)),
    [circuitFilter]
  );

  const trackLeaderboard = useMemo(() => {
    return records
      .filter((r) => r.trackId === selectedTrack && (modeFilter === 'all' || r.mode === modeFilter))
      .sort((a, b) => a.totalTimeMs - b.totalTimeMs);
  }, [records, selectedTrack, modeFilter]);

  const personalByTrack = useMemo(() => {
    return visibleTracks.map((tr) => {
      const mine = records.filter((r) => r.trackId === tr.id && r.uid === localUserId);
      const bestRace = mine.find((r) => r.mode === 'race') ?? null;
      const bestTT = mine.find((r) => r.mode === 'time_trial') ?? null;
      const trackBest = records
        .filter((r) => r.trackId === tr.id)
        .sort((a, b) => a.totalTimeMs - b.totalTimeMs)[0] ?? null;
      return { track: tr, bestRace, bestTT, trackBest };
    });
  }, [visibleTracks, records, localUserId]);

  const currentTrackObj = TRACKS.find((t) => t.id === selectedTrack) ?? TRACKS[0];

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Top Times & Personal Records</h1>
          <p className="text-sm text-slate-400 mt-1">
            Official circuit timing boards across all {TRACKS.length} courses alongside your personal bests and fastest laps.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#0f1e2c] rounded-lg border border-white/10">
          <button
            type="button"
            onClick={() => setCircuitFilter('all')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
              circuitFilter === 'all' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            All {TRACKS.length} Courses
          </button>
          {CIRCUITS.map((c, idx) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCircuitFilter(c.id);
                const first = TRACKS.find((t) => t.circuit === c.id);
                if (first) setSelectedTrack(first.id);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                circuitFilter === c.id ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              Circuit {idx + 1}
            </button>
          ))}
        </div>
      </div>

      {/* Personal Records Summary Across Selected Circuits */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-white">Your Personal Records</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
          {personalByTrack.map(({ track, bestRace, bestTT, trackBest }) => (
            <div
              key={track.id}
              data-testid={`record-card-${track.id}`}
              className="bg-[#0f1e2c] border border-white/10 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="text-xs text-cyan-400 font-medium">{track.difficulty} · {track.swellLabel}</div>
                <h3 className="font-display text-lg font-bold text-white mt-0.5">{track.name}</h3>
              </div>

              <div className="space-y-2 text-xs border-t border-white/10 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Race PB</span>
                  <span className="font-mono font-semibold text-white tabular-nums">
                    {bestRace ? formatRaceTime(bestRace.totalTimeMs) : '--:--.---'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Time Trial PB</span>
                  <span className="font-mono font-semibold text-cyan-300 tabular-nums">
                    {bestTT ? formatRaceTime(bestTT.totalTimeMs) : '--:--.---'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Fastest Lap</span>
                  <span className="font-mono text-slate-300 tabular-nums">
                    {bestTT || bestRace
                      ? formatRaceTime(
                          Math.min(
                            bestTT?.bestLapMs ?? Infinity,
                            bestRace?.bestLapMs ?? Infinity
                          )
                        )
                      : '--:--.---'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-white/5">
                  <span className="text-slate-400">Global #1</span>
                  <span
                    data-testid={`record-global-${track.id}`}
                    className={`font-mono font-semibold tabular-nums ${trackBest ? 'text-amber-400' : 'text-slate-400'}`}
                  >
                    {trackBest ? formatRaceTime(trackBest.totalTimeMs) : '--:--.---'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Par Target</span>
                  <span
                    data-testid={`record-par-${track.id}`}
                    className="font-mono text-slate-400 tabular-nums"
                  >
                    {formatRaceTime(track.parTimeMs)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onStartRace(track.id, 'race')}
                  className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Race</span>
                </button>
                <button
                  type="button"
                  onClick={() => onStartRace(track.id, 'time_trial')}
                  className="py-2 px-3 rounded-lg bg-[#09131c] border border-white/15 hover:border-cyan-400 text-cyan-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Timer className="w-3.5 h-3.5" />
                  <span>Trial</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Global Top Times Per Race Leaderboard */}
      <section className="bg-[#0f1e2c] border border-white/10 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#09131c] rounded-lg border border-white/10">
            {TRACKS.map((tr) => (
              <button
                key={tr.id}
                type="button"
                onClick={() => setSelectedTrack(tr.id)}
                className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  selectedTrack === tr.id
                    ? 'bg-cyan-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tr.name}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#09131c] rounded-lg border border-white/10">
            {(
              [
                { id: 'all', label: 'All Modes' },
                { id: 'race', label: 'Race' },
                { id: 'time_trial', label: 'Time Trial' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setModeFilter(m.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  modeFilter === m.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-white">
              {currentTrackObj.name} — Top Times
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Course Par Benchmark: <span className="font-mono text-slate-200 tabular-nums">{formatRaceTime(currentTrackObj.parTimeMs)}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => onStartRace(selectedTrack, modeFilter === 'time_trial' ? 'time_trial' : 'race')}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs cursor-pointer"
          >
            Challenge This Track
          </button>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-400">Loading timing sheet...</div>
        ) : trackLeaderboard.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-white/10 rounded-lg space-y-2">
            <Trophy className="w-8 h-8 text-amber-400/70 mx-auto" />
            <div className="text-sm font-medium text-slate-200">No times posted for {currentTrackObj.name} yet</div>
            <p className="text-xs text-slate-400">
              Complete a race or time trial on this circuit to claim the #1 track record.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-2.5 pr-3 font-medium">Rank</th>
                  <th className="py-2.5 px-3 font-medium">Racer</th>
                  <th className="py-2.5 px-3 font-medium">Mode</th>
                  <th className="py-2.5 px-3 font-medium">Watercraft</th>
                  <th className="py-2.5 px-3 font-medium text-right">Best Lap</th>
                  <th className="py-2.5 pl-3 font-medium text-right">Total Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {trackLeaderboard.map((rec, idx) => (
                  <tr
                    key={rec.id}
                    className={rec.uid === localUserId ? 'bg-cyan-500/10 text-white' : 'text-slate-300'}
                  >
                    <td className="py-3 pr-3 font-display font-bold tabular-nums">
                      <span className={idx === 0 ? 'text-amber-400' : idx === 1 ? 'text-slate-200' : idx === 2 ? 'text-orange-400' : 'text-slate-400'}>
                        #{idx + 1}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-medium text-white flex items-center gap-2.5">
                      <span
                        className="w-2.5 h-2.5 rounded-xs shrink-0"
                        style={{ backgroundColor: rec.craftColor }}
                      />
                      <span>
                        {rec.racerName}
                        {rec.uid === localUserId ? ' (You)' : ''}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-400">
                      {rec.mode === 'time_trial' ? 'Time Trial' : 'Race'}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-300">
                      {HULL_SPECS[rec.craftHull].name}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-xs text-slate-400 tabular-nums">
                      {formatRaceTime(rec.bestLapMs)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono font-bold text-amber-300 tabular-nums">
                      {formatRaceTime(rec.totalTimeMs)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
