import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  createTournament,
  fetchAllPublicRecords,
  fetchTournamentEntries,
  fetchTournaments,
  incrementProfileStats,
  joinTournamentEntry,
  loadOrCreateProfile,
  registerAndSubmitTournamentLeg,
  sanitizeCraft,
  sanitizeRacerName,
  saveProfileCraft,
  signInWithGoogle,
  signOutUser,
  submitTrackRecord,
  updateTournamentStatus,
} from './firebase';
import {
  loadGhostReplay,
  loadLocalCraft,
  loadLocalDifficulty,
  loadLocalRacerName,
  loadLocalRecords,
  saveGhostReplay,
  saveLocalCraft,
  saveLocalDifficulty,
  saveLocalRacerName,
  saveLocalRecord,
} from './services/localRecords';
import { MultiplayerClient, type MultiplayerConnectionStatus } from './services/multiplayerClient';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TracksView } from './components/TracksView';
import { GarageView } from './components/GarageView';
import { MultiplayerView } from './components/MultiplayerView';
import { TournamentsView } from './components/TournamentsView';
import { RecordsView } from './components/RecordsView';
import { RaceViewport } from './components/RaceViewport';
import type {
  ActiveTab,
  GhostSample,
  MultiplayerRoomSummary,
  PlayerProfile,
  RaceDifficulty,
  RaceFinishEntry,
  RaceMode,
  RemoteRacerPacket,
  TournamentDoc,
  TrackId,
  TrackRecord,
  WatercraftConfig,
} from './types';

interface ActiveRaceSession {
  key: number;
  trackId: TrackId;
  mode: RaceMode;
  difficulty: RaceDifficulty;
  lapsOverride?: number;
  fillBots: boolean;
  waveEpochOffsetSec?: number;
  tournament?: TournamentDoc;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'tracks', label: 'Tracks' },
  { id: 'multiplayer', label: 'Multiplayer' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'garage', label: 'Garage' },
  { id: 'records', label: 'Records' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('tracks');

  // Auth & Profile
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [racerName, setRacerName] = useState<string>(() => loadLocalRacerName());
  const [craft, setCraft] = useState<WatercraftConfig>(() => loadLocalCraft());
  const [difficulty, setDifficulty] = useState<RaceDifficulty>(() => loadLocalDifficulty());
  const [authError, setAuthError] = useState<string | null>(null);

  const handleChangeDifficulty = (next: RaceDifficulty) => {
    setDifficulty(next);
    saveLocalDifficulty(next);
  };

  // Records & Tournaments
  const [cloudRecords, setCloudRecords] = useState<TrackRecord[]>([]);
  const [localRecords, setLocalRecords] = useState<TrackRecord[]>(() => loadLocalRecords());
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [tournaments, setTournaments] = useState<TournamentDoc[]>([]);
  const [tournamentsLoading, setTournamentsLoading] = useState(false);

  // Real-time WebSocket Multiplayer state
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  const remoteRacersRef = useRef<RemoteRacerPacket[]>([]);
  const [mpStatus, setMpStatus] = useState<MultiplayerConnectionStatus>('connecting');
  const [mpStatusReason, setMpStatusReason] = useState<string | null>(null);
  const [mpClientId, setMpClientId] = useState<string | null>(null);
  const [mpRooms, setMpRooms] = useState<MultiplayerRoomSummary[]>([]);
  const [currentRoom, setCurrentRoom] = useState<MultiplayerRoomSummary | null>(null);
  const [mpError, setMpError] = useState<string | null>(null);

  // Active 3D Race session
  const [raceSession, setRaceSession] = useState<ActiveRaceSession | null>(null);

  const localUserId = user?.uid ?? 'local_guest';

  // Merge cloud & local guest records cleanly (deduped by id)
  const mergedRecords = useMemo(() => {
    const map = new Map<string, TrackRecord>();
    for (const r of localRecords) {
      map.set(r.id, r);
    }
    for (const r of cloudRecords) {
      map.set(r.id, r);
    }
    return Array.from(map.values()).sort((a, b) => a.totalTimeMs - b.totalTimeMs);
  }, [cloudRecords, localRecords]);

  const refreshLeaderboards = useCallback(async () => {
    setRecordsLoading(true);
    try {
      const rows = await fetchAllPublicRecords();
      setCloudRecords(rows);
    } catch {
      // Keep local records visible if offline
    } finally {
      setRecordsLoading(false);
    }
  }, []);

  const refreshTournaments = useCallback(async () => {
    setTournamentsLoading(true);
    try {
      const list = await fetchTournaments();
      setTournaments(list);
    } catch {
      // Fail gracefully
    } finally {
      setTournamentsLoading(false);
    }
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void loadOrCreateProfile(nextUser, loadLocalCraft())
          .then((prof) => {
            setProfile(prof);
            setRacerName(prof.racerName);
            setCraft(prof.craft);
            saveLocalCraft(prof.craft);
            saveLocalRacerName(prof.racerName);
          })
          .catch(() => {
            // Keep local fallback
          });
      } else {
        setProfile(null);
      }
    });
    return unsub;
  }, []);

  // Load public leaderboards & tournaments once auth gate resolves
  useEffect(() => {
    if (!authReady) return;
    void refreshLeaderboards();
    void refreshTournaments();
  }, [authReady, refreshLeaderboards, refreshTournaments]);

  // Connect real-time WebSocket multiplayer client
  useEffect(() => {
    const client = new MultiplayerClient({
      onStatusChange: (status, cid, reason) => {
        setMpStatus(status);
        setMpClientId(cid);
        setMpStatusReason(reason ?? null);
      },
      onRoomsList: (list) => setMpRooms(list),
      onRoomUpdated: (room) => {
        setCurrentRoom(room);
        setMpError(null);
      },
      onRaceStarted: (room, waveEpochOffsetSec) => {
        setCurrentRoom(room);
        remoteRacersRef.current = [];
        setRaceSession({
          key: Date.now(),
          trackId: room.trackId,
          mode: 'multiplayer',
          difficulty: room.difficulty ?? 'pro',
          lapsOverride: room.laps,
          fillBots: room.fillBots,
          waveEpochOffsetSec,
        });
      },
      onRaceSnapshot: (racers) => {
        remoteRacersRef.current = racers;
      },
      onError: (message) => {
        setMpError(message);
        window.setTimeout(() => setMpError(null), 4000);
      },
    });
    mpClientRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      mpClientRef.current = null;
    };
  }, []);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign-in was cancelled.');
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
  };

  const handleSaveGarage = async (nextName: string, nextCraft: WatercraftConfig) => {
    const cleanName = sanitizeRacerName(nextName);
    const cleanCraft = sanitizeCraft(nextCraft);
    setRacerName(cleanName);
    setCraft(cleanCraft);
    saveLocalRacerName(cleanName);
    saveLocalCraft(cleanCraft);

    if (user) {
      await saveProfileCraft(user.uid, cleanName, cleanCraft);
      setProfile((prev) =>
        prev ? { ...prev, racerName: cleanName, craft: cleanCraft } : null
      );
    }
  };

  const handleStartSoloRace = (trackId: TrackId, mode: 'race' | 'time_trial') => {
    remoteRacersRef.current = [];
    setRaceSession({
      key: Date.now(),
      trackId,
      mode,
      difficulty,
      fillBots: mode === 'race',
    });
  };

  const handleStartTournamentLeg = (tournament: TournamentDoc, trackId: TrackId) => {
    remoteRacersRef.current = [];
    setRaceSession({
      key: Date.now(),
      trackId,
      mode: 'tournament',
      difficulty,
      fillBots: true,
      tournament,
    });
  };

  const handleRaceFinished = useCallback(
    async (results: RaceFinishEntry[], recordedGhost: GhostSample[]): Promise<{ newRecord: boolean }> => {
      if (!raceSession) return { newRecord: false };
      const localRes = results.find((r) => r.isLocal);
      if (!localRes) return { newRecord: false };

      const recordMode: 'race' | 'time_trial' =
        raceSession.mode === 'time_trial' ? 'time_trial' : 'race';
      const totalMs = Math.max(10000, Math.round(localRes.totalTimeMs));
      const bestLapMs = Math.max(3000, Math.round(localRes.bestLapMs || totalMs / 3));

      // Save local record & Time Trial Ghost replay immediately
      const localRecord: TrackRecord = {
        id: `${raceSession.trackId}_${recordMode}_${localUserId}`,
        uid: localUserId,
        racerName,
        trackId: raceSession.trackId,
        mode: recordMode,
        totalTimeMs: totalMs,
        bestLapMs,
        craftHull: craft.hullId,
        craftColor: craft.primaryColor,
        isPublic: true,
      };
      let newRecord = saveLocalRecord(localRecord);
      setLocalRecords(loadLocalRecords());

      if (raceSession.mode === 'time_trial' && newRecord && recordedGhost.length > 5) {
        saveGhostReplay(raceSession.trackId, recordedGhost);
      }

      // Sync verified record & tournament leg to Firestore if signed in
      if (user) {
        try {
          const cloudImproved = await submitTrackRecord({
            uid: user.uid,
            racerName,
            trackId: raceSession.trackId,
            mode: recordMode,
            totalTimeMs: totalMs,
            bestLapMs,
            craft,
          });
          newRecord = cloudImproved || newRecord;

          if (profile) {
            await incrementProfileStats(user.uid, localRes.position === 1, profile);
          }

          if (raceSession.mode === 'tournament' && raceSession.tournament) {
            await registerAndSubmitTournamentLeg({
              tournamentId: raceSession.tournament.id,
              uid: user.uid,
              racerName,
              craft,
              trackId: raceSession.trackId,
              position: localRes.position,
              totalTimeMs: totalMs,
              bestLapMs,
            });
            await refreshTournaments();
          }
          await refreshLeaderboards();
        } catch {
          // Local record remains preserved
        }
      }

      return { newRecord };
    },
    [raceSession, localUserId, racerName, craft, user, profile, refreshLeaderboards, refreshTournaments]
  );

  const activePersonalBestMs = useMemo(() => {
    if (!raceSession) return null;
    const modeKey = raceSession.mode === 'time_trial' ? 'time_trial' : 'race';
    const match = mergedRecords.find(
      (r) => r.trackId === raceSession.trackId && r.uid === localUserId && r.mode === modeKey
    );
    return match?.totalTimeMs ?? null;
  }, [raceSession, mergedRecords, localUserId]);

  const activeGhostSamples = useMemo(() => {
    if (!raceSession || raceSession.mode !== 'time_trial') return undefined;
    return loadGhostReplay(raceSession.trackId);
  }, [raceSession]);

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-[#09131c] text-slate-100 flex flex-col">
        {/* Strict 3-Zone Top Bar Contract */}
        <header className="sticky top-0 z-30 bg-[#09131c]/98 backdrop-blur-md border-b border-white/10 shadow-sm shadow-black/40">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single-element Brand Wordmark */}
            <button
              type="button"
              onClick={() => {
                setRaceSession(null);
                setActiveTab('tracks');
              }}
              className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              Crestline GP
            </button>

            {/* Zone 2: 5 Clean Single-Line Nav Links */}
            <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setRaceSession(null);
                      setActiveTab(item.id);
                    }}
                    className={`py-5 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'border-cyan-400 text-white'
                        : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: 1 Primary Action */}
            <div className="shrink-0">
              {user ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title="Sign out"
                  className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {racerName} · Sign out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>

          {/* Compact Mobile Nav Bar */}
          <div className="md:hidden border-t border-white/10 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRaceSession(null);
                  setActiveTab(item.id);
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === item.id
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {authError && (
          <div className="max-w-7xl mx-auto w-full px-5 sm:px-8 pt-4">
            <div className="bg-red-950/60 border border-red-400/30 rounded-lg px-4 py-2.5 text-xs text-red-200 flex items-center justify-between">
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="text-red-300 hover:text-white ml-4 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Canvas */}
        <main className="flex-1 max-w-7xl mx-auto w-full px-5 sm:px-8 py-8 sm:py-10">
          {activeTab === 'tracks' && (
            <TracksView
              craft={craft}
              racerName={racerName}
              difficulty={difficulty}
              onChangeDifficulty={handleChangeDifficulty}
              records={mergedRecords}
              localUserId={localUserId}
              onStartRace={handleStartSoloRace}
              onOpenGarage={() => setActiveTab('garage')}
            />
          )}

          {activeTab === 'multiplayer' && (
            <MultiplayerView
              status={mpStatus}
              statusReason={mpStatusReason}
              clientId={mpClientId}
              rooms={mpRooms}
              currentRoom={currentRoom}
              errorMsg={mpError}
              defaultDifficulty={difficulty}
              onRetryConnect={() => mpClientRef.current?.retry()}
              onPlaySolo={() => setActiveTab('tracks')}
              onCreateRoom={(params) =>
                mpClientRef.current?.createRoom({
                  ...params,
                  uid: localUserId,
                  racerName,
                  craft,
                })
              }
              onJoinRoom={(roomId) =>
                mpClientRef.current?.joinRoom({
                  roomId,
                  uid: localUserId,
                  racerName,
                  craft,
                })
              }
              onLeaveRoom={() => mpClientRef.current?.leaveRoom()}
              onToggleReady={(ready) => mpClientRef.current?.setReady(ready)}
              onUpdateRoomConfig={(cfg) => mpClientRef.current?.updateRoomConfig(cfg)}
              onStartRoomRace={() => mpClientRef.current?.startRace()}
            />
          )}

          {activeTab === 'tournaments' && (
            <TournamentsView
              tournaments={tournaments}
              loading={tournamentsLoading}
              signedIn={Boolean(user)}
              currentUid={user?.uid ?? null}
              onSignIn={() => void handleSignIn()}
              onCreateTournament={async (params) => {
                if (!user) return;
                await createTournament({
                  ...params,
                  hostUid: user.uid,
                  hostName: racerName,
                });
                await refreshTournaments();
              }}
              onLoadEntries={fetchTournamentEntries}
              onJoinTournament={async (tournamentId) => {
                if (!user) return;
                await joinTournamentEntry({
                  tournamentId,
                  uid: user.uid,
                  racerName,
                  craft,
                });
              }}
              onAdvanceStatus={async (tournamentId, status) => {
                await updateTournamentStatus(tournamentId, status);
                await refreshTournaments();
              }}
              onLaunchTournamentLeg={handleStartTournamentLeg}
            />
          )}

          {activeTab === 'garage' && (
            <GarageView
              craft={craft}
              racerName={racerName}
              signedIn={Boolean(user)}
              onSave={handleSaveGarage}
            />
          )}

          {activeTab === 'records' && (
            <RecordsView
              records={mergedRecords}
              localUserId={localUserId}
              loading={recordsLoading}
              onStartRace={handleStartSoloRace}
            />
          )}
        </main>

        <footer className="border-t border-white/10 py-6 mt-8">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
            <span>Crestline GP · Coastal Jet Ski Racing</span>
            <span>Keyboard: WASD/Arrows · Space Boost/Stunt · Shift Tuck · C Cam | Controller: L-Stick · RT Gas · LT Brake · RB/X Boost</span>
          </div>
        </footer>

        {/* Full-Viewport 3D Race Engine Overlay */}
        {raceSession && (
          <RaceViewport
            key={raceSession.key}
            trackId={raceSession.trackId}
            mode={raceSession.mode}
            difficulty={raceSession.difficulty}
            lapsOverride={raceSession.lapsOverride}
            tournamentTitle={raceSession.tournament?.title}
            localPlayerId={mpClientId ?? localUserId}
            localRacerName={racerName}
            localCraft={craft}
            fillBots={raceSession.fillBots}
            waveEpochOffsetSec={raceSession.waveEpochOffsetSec}
            ghostSamples={activeGhostSamples}
            personalBestMs={activePersonalBestMs}
            remoteRacersRef={remoteRacersRef}
            onSendNetworkState={
              raceSession.mode === 'multiplayer'
                ? (pkt) => mpClientRef.current?.sendPlayerState(pkt)
                : undefined
            }
            onRaceFinished={handleRaceFinished}
            onRematch={() =>
              setRaceSession((prev) => (prev ? { ...prev, key: Date.now() } : null))
            }
            onExit={() => setRaceSession(null)}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
