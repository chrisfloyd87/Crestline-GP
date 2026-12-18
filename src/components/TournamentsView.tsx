import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Play, Plus, Trophy } from 'lucide-react';
import { getTrackById, TRACKS } from '../game/tracks';
import {
  formatRaceTime,
  HULL_SPECS,
  type TournamentDoc,
  type TournamentEntry,
  type TrackId,
} from '../types';

interface TournamentsViewProps {
  tournaments: TournamentDoc[];
  loading: boolean;
  signedIn: boolean;
  currentUid: string | null;
  onSignIn: () => void;
  onCreateTournament: (params: { title: string; trackIds: TrackId[]; maxEntries: number }) => Promise<void>;
  onLoadEntries: (tournamentId: string) => Promise<TournamentEntry[]>;
  onJoinTournament: (tournamentId: string) => Promise<void>;
  onAdvanceStatus: (tournamentId: string, status: 'active' | 'completed') => Promise<void>;
  onLaunchTournamentLeg: (tournament: TournamentDoc, trackId: TrackId) => void;
}

export const TournamentsView: React.FC<TournamentsViewProps> = ({
  tournaments,
  loading,
  signedIn,
  currentUid,
  onSignIn,
  onCreateTournament,
  onLoadEntries,
  onJoinTournament,
  onAdvanceStatus,
  onLaunchTournamentLeg,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [entries, setEntries] = useState<TournamentEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('Pacific Grand Prix Cup');
  const [selectedTracks, setSelectedTracks] = useState<TrackId[]>([
    'dolphin-cove',
    'drake-marina',
    'glacier-bay',
  ]);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);

  const activeTournament =
    tournaments.find((t) => t.id === selectedId) ?? (tournaments.length > 0 ? tournaments[0] : null);

  useEffect(() => {
    if (!activeTournament) {
      setEntries([]);
      return;
    }
    setEntriesLoading(true);
    void onLoadEntries(activeTournament.id)
      .then((rows) => setEntries(rows))
      .finally(() => setEntriesLoading(false));
  }, [activeTournament?.id, onLoadEntries]);

  const toggleTrackSelection = (id: TrackId) => {
    setSelectedTracks((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((t) => t !== id) : prev;
      }
      return [...prev, id].slice(0, 4);
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signedIn) {
      onSignIn();
      return;
    }
    setCreating(true);
    try {
      await onCreateTournament({
        title: title.trim() || 'Pacific Grand Prix Cup',
        trackIds: selectedTracks,
        maxEntries: 16,
      });
      setShowCreate(false);
    } finally {
      setCreating(false);
    }
  };

  const handleJoin = async () => {
    if (!activeTournament) return;
    if (!signedIn) {
      onSignIn();
      return;
    }
    setJoining(true);
    try {
      await onJoinTournament(activeTournament.id);
      const updated = await onLoadEntries(activeTournament.id);
      setEntries(updated);
    } finally {
      setJoining(false);
    }
  };

  const myEntry = currentUid ? entries.find((e) => e.uid === currentUid) ?? null : null;
  const isHost = activeTournament && currentUid ? activeTournament.hostUid === currentUid : false;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Online Tournaments</h1>
          <p className="text-sm text-slate-400 mt-1">
            Compete across multi-circuit Grand Prix cups. Complete each leg to score championship points and climb live standings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (signedIn ? setShowCreate((v) => !v) : onSignIn())}
          className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>{showCreate ? 'Close Form' : 'Create Tournament'}</span>
        </button>
      </div>

      {/* Create Tournament Drawer */}
      {showCreate && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="bg-[#0f1e2c] border border-cyan-400/30 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-white">Host New Online Cup</h2>
            <span className="text-xs text-slate-400">Select 1 to 4 circuits</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <label htmlFor="cup-title" className="block text-xs font-medium text-slate-400 mb-1.5">
                Tournament Title
              </label>
              <input
                id="cup-title"
                type="text"
                minLength={3}
                maxLength={48}
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09131c] border border-white/15 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-1.5">Cup Circuits</div>
              <div className="grid grid-cols-2 gap-2">
                {TRACKS.map((tr) => {
                  const chosen = selectedTracks.includes(tr.id);
                  return (
                    <button
                      key={tr.id}
                      type="button"
                      onClick={() => toggleTrackSelection(tr.id)}
                      className={`px-3 py-2 rounded-lg text-xs font-medium text-left border transition-colors cursor-pointer ${
                        chosen
                          ? 'bg-cyan-500/20 border-cyan-400 text-white'
                          : 'bg-[#09131c] border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {tr.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-lg border border-white/15 text-slate-300 text-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-semibold text-sm cursor-pointer"
            >
              {creating ? 'Publishing...' : 'Publish Tournament'}
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Tournament List & Selected Cup Standings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <section className="lg:col-span-5 space-y-3">
          <div className="text-xs font-medium text-slate-400">Active & Completed Cups</div>
          {loading ? (
            <div className="bg-[#0f1e2c] border border-white/10 rounded-xl p-6 text-sm text-slate-400">
              Loading online tournaments...
            </div>
          ) : tournaments.length === 0 ? (
            <div className="bg-[#0f1e2c] border border-white/10 rounded-xl p-8 text-center space-y-3">
              <Trophy className="w-8 h-8 text-amber-400 mx-auto" />
              <div className="text-sm font-semibold text-white">No online tournaments yet</div>
              <p className="text-xs text-slate-400">
                Sign in with Google and launch the first Crestline GP online tournament cup.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {tournaments.map((cup) => {
                const selected = activeTournament?.id === cup.id;
                return (
                  <button
                    key={cup.id}
                    type="button"
                    onClick={() => setSelectedId(cup.id)}
                    className={`w-full text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#122536] border-cyan-400'
                        : 'bg-[#0f1e2c] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                      <span>Host · {cup.hostName}</span>
                      <span
                        className={
                          cup.status === 'completed'
                            ? 'text-slate-400 font-medium'
                            : cup.status === 'active'
                              ? 'text-emerald-400 font-semibold'
                              : 'text-amber-400 font-semibold'
                        }
                      >
                        {cup.status === 'open' ? 'Open Entry' : cup.status === 'active' ? 'In Progress' : 'Completed'}
                      </span>
                    </div>
                    <div className="font-display text-lg font-bold text-white mt-1">{cup.title}</div>
                    <div className="text-xs text-slate-400 mt-1.5">
                      {cup.trackIds.map((id) => getTrackById(id).name).join(' · ')}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Selected Tournament Bracket / Legs & Standings */}
        <section className="lg:col-span-7 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 sm:p-7 space-y-6">
          {!activeTournament ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Select a tournament cup to view circuit legs and live standings.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
                <div>
                  <div className="text-xs text-cyan-400 font-medium">
                    Hosted by {activeTournament.hostName} · {activeTournament.trackIds.length} Circuit Legs
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white mt-1">
                    {activeTournament.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeTournament.status !== 'completed' && !myEntry && (
                    <button
                      type="button"
                      disabled={joining}
                      onClick={() => void handleJoin()}
                      className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
                    >
                      {joining ? 'Joining...' : 'Enter Tournament'}
                    </button>
                  )}
                  {isHost && activeTournament.status === 'open' && (
                    <button
                      type="button"
                      onClick={() => void onAdvanceStatus(activeTournament.id, 'active')}
                      className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium cursor-pointer"
                    >
                      Start Cup
                    </button>
                  )}
                  {isHost && activeTournament.status !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => void onAdvanceStatus(activeTournament.id, 'completed')}
                      className="px-3.5 py-2 rounded-lg border border-white/15 hover:bg-white/5 text-slate-300 text-xs font-medium cursor-pointer"
                    >
                      Finalize Cup
                    </button>
                  )}
                </div>
              </div>

              {/* Cup Circuit Legs */}
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-slate-400">Circuit Legs</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {activeTournament.trackIds.map((tId, idx) => {
                    const tr = getTrackById(tId);
                    const done = myEntry?.completedTracks.includes(tId) ?? false;
                    return (
                      <div
                        key={tId}
                        className="bg-[#09131c] border border-white/10 rounded-lg p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs text-slate-400">Leg {idx + 1}</div>
                          <div className="font-display text-sm font-bold text-white truncate flex items-center gap-1.5">
                            <span>{tr.name}</span>
                            {done && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          </div>
                        </div>
                        {activeTournament.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() =>
                              signedIn
                                ? onLaunchTournamentLeg(activeTournament, tId)
                                : onSignIn()
                            }
                            className="px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>{done ? 'Improve' : 'Race Leg'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cup Standings Leaderboard */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>Live Standings</span>
                  <span className="font-mono tabular-nums">{entries.length} Competitors</span>
                </div>

                {entriesLoading ? (
                  <div className="text-xs text-slate-400 py-4">Loading standings...</div>
                ) : entries.length === 0 ? (
                  <div className="text-xs text-slate-400 py-6 text-center border border-dashed border-white/10 rounded-lg">
                    No racers entered yet. Enter the tournament and run a leg to post the opening benchmark.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-white/10 text-xs text-slate-400">
                          <th className="py-2 pr-3 font-medium">Rank</th>
                          <th className="py-2 px-3 font-medium">Racer</th>
                          <th className="py-2 px-3 font-medium">Legs</th>
                          <th className="py-2 px-3 font-medium text-right">Points</th>
                          <th className="py-2 pl-3 font-medium text-right">Cumul. Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {entries.map((entry, idx) => (
                          <tr
                            key={entry.uid}
                            className={entry.uid === currentUid ? 'bg-cyan-500/10 text-white' : 'text-slate-300'}
                          >
                            <td className="py-2.5 pr-3 font-display font-bold tabular-nums">
                              {idx === 0 ? (
                                <span className="text-amber-400 flex items-center gap-1">
                                  <Award className="w-4 h-4" /> 1
                                </span>
                              ) : (
                                idx + 1
                              )}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-medium text-white">{entry.racerName}</div>
                              <div className="text-[11px] text-slate-400">
                                {HULL_SPECS[entry.craftHull].name}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-slate-300">
                              {entry.completedTracks.length}/{activeTournament.trackIds.length}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-400 tabular-nums">
                              {entry.points}
                            </td>
                            <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums">
                              {entry.totalTimeMs > 0 ? formatRaceTime(entry.totalTimeMs) : '--:--.---'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
