import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Coins, Flame, Megaphone, Settings, Shield, Sparkles } from 'lucide-react';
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
  loadLocalEngineClass,
  loadLocalRacerName,
  loadLocalRecords,
  loadPlayerOptions,
  saveGhostReplay,
  saveLocalCraft,
  saveLocalDifficulty,
  saveLocalEngineClass,
  saveLocalRacerName,
  saveLocalRecord,
  savePlayerOptions,
} from './services/localRecords';
import {
  awardFreestyleSessionRewards,
  awardRaceRewards,
  claimDailyChallenge,
  computeLevelFromXp,
  grantStoreItem,
  isHullUnlocked,
  isTrackUnlocked,
  loadProgression,
  purchaseWithWaveCredits,
} from './services/progression';
import { checkoutStoreItem } from './services/storeService';
import { DEFAULT_ADMIN_STATUS, fetchVerifiedAdminRole } from './services/adminService';
import { MultiplayerClient, type MultiplayerConnectionStatus } from './services/multiplayerClient';
import { TRACKS } from './game/tracks';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TracksView } from './components/TracksView';
import { FreestyleView } from './components/FreestyleView';
import { ShopView } from './components/ShopView';
import { GarageView } from './components/GarageView';
import { MultiplayerView } from './components/MultiplayerView';
import { TournamentsView } from './components/TournamentsView';
import { RecordsView } from './components/RecordsView';
import { RaceViewport } from './components/RaceViewport';
import { OptionsModal } from './components/OptionsModal';
import type {
  ActiveTab,
  AdminRoleStatus,
  EngineClassId,
  GhostSample,
  MultiplayerRoomSummary,
  PlayerOptions,
  PlayerProfile,
  PlayerProgression,
  RaceDifficulty,
  RaceFinishEntry,
  RaceMode,
  RaceRewardBreakdown,
  RemoteRacerPacket,
  StoreItemId,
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
  engineClass: EngineClassId;
  lapsOverride?: number;
  fillBots: boolean;
  waveEpochOffsetSec?: number;
  tournament?: TournamentDoc;
}

const NAV_ITEMS: { id: ActiveTab; label: string }[] = [
  { id: 'tracks', label: 'Tracks' },
  { id: 'freestyle', label: 'Freestyle' },
  { id: 'shop', label: 'Pro Shop' },
  { id: 'multiplayer', label: 'Multiplayer' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'garage', label: 'Garage' },
  { id: 'records', label: 'Records' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('tracks');
  const [optionsOpen, setOptionsOpen] = useState(false);

  // Auth, Profile & Server-Verified Admin Role
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [adminStatus, setAdminStatus] = useState<AdminRoleStatus>(DEFAULT_ADMIN_STATUS);
  const [racerName, setRacerName] = useState<string>(() => loadLocalRacerName());
  const [craft, setCraft] = useState<WatercraftConfig>(() => loadLocalCraft());
  const [difficulty, setDifficulty] = useState<RaceDifficulty>(() => loadLocalDifficulty());
  const [engineClass, setEngineClass] = useState<EngineClassId>(() => loadLocalEngineClass());
  const [playerOptions, setPlayerOptions] = useState<PlayerOptions>(() => loadPlayerOptions());
  const [progression, setProgression] = useState<PlayerProgression>(() => loadProgression());
  const [rewardToast, setRewardToast] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState<string | null>(null);

  const isVerifiedAdmin = Boolean(adminStatus.isAdmin && adminStatus.verifiedByServer && user);
  const levelInfo = useMemo(() => computeLevelFromXp(progression.xp), [progression.xp]);

  const showRewardToast = useCallback((msg: string) => {
    setRewardToast(msg);
    window.setTimeout(() => setRewardToast(null), 4000);
  }, []);

  // Handle Stripe Checkout return query param if live Stripe is configured
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purchasedId = params.get('checkout_success') as StoreItemId | null;
    if (purchasedId) {
      setProgression((prev) => grantStoreItem(prev, purchasedId));
      showRewardToast('Pro Shop purchase complete! Your new unlock is ready.');
      const url = new URL(window.location.href);
      url.searchParams.delete('checkout_success');
      window.history.replaceState({}, '', url.toString());
    }
  }, [showRewardToast]);

  const handleChangeDifficulty = (next: RaceDifficulty) => {
    setDifficulty(next);
    saveLocalDifficulty(next);
  };

  const handleChangeEngineClass = (next: EngineClassId) => {
    setEngineClass(next);
    saveLocalEngineClass(next);
  };

  const handleChangePlayerOptions = (next: PlayerOptions) => {
    setPlayerOptions(next);
    savePlayerOptions(next);
  };

  const handleBuyWithCredits = (itemId: StoreItemId) => {
    const res = purchaseWithWaveCredits(progression, itemId, isVerifiedAdmin);
    if (res.ok) {
      setProgression(res.progression);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleBuyWithUsd = async (itemId: StoreItemId) => {
    const res = await checkoutStoreItem(itemId, user);
    if (res.mode === 'stripe' && res.checkoutUrl) {
      window.location.href = res.checkoutUrl;
      return { ok: true, message: res.message };
    }
    setProgression((prev) => grantStoreItem(prev, itemId));
    return { ok: true, message: res.message };
  };

  const handleClaimChallenge = (challengeId: string) => {
    const res = claimDailyChallenge(progression, challengeId, isVerifiedAdmin);
    if (res.ok) {
      setProgression(res.progression);
      showRewardToast(`Challenge Claimed! +${res.creditsEarned.toLocaleString()} WC · +${res.xpEarned} XP`);
    }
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

  // Auth Readiness Gate + Authoritative Server Admin Role Verification
  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      void fetchVerifiedAdminRole(nextUser).then((role) => {
        if (active) setAdminStatus(role);
      });

      if (nextUser) {
        void loadOrCreateProfile(nextUser, loadLocalCraft())
          .then((prof) => {
            if (!active) return;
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
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Fetch initial server announcement if present
  useEffect(() => {
    let mounted = true;
    void fetch('/api/announcement')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { announcement?: string | null } | null) => {
        if (mounted && data && typeof data.announcement === 'string') {
          setAnnouncement(data.announcement);
        }
      })
      .catch(() => {
        // Ignore offline server
      });
    return () => {
      mounted = false;
    };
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
          engineClass: room.engineClass ?? '150cc',
          lapsOverride: room.laps,
          fillBots: room.fillBots,
          waveEpochOffsetSec,
        });
      },
      onRaceSnapshot: (racers) => {
        remoteRacersRef.current = racers;
      },
      onAnnouncement: (msg) => {
        setAnnouncement(msg);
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
    const hullAllowed = isHullUnlocked(nextCraft.hullId, progression.ownedItems, isVerifiedAdmin);
    const guardedCraft = hullAllowed ? nextCraft : { ...nextCraft, hullId: 'viper' as const };
    const cleanCraft = sanitizeCraft(guardedCraft, isVerifiedAdmin);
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
    if (!isTrackUnlocked(trackId, progression.ownedItems, isVerifiedAdmin)) {
      setActiveTab('shop');
      showRewardToast('Unlock this Circuit in the Pro Shop using Wave Credits or Instant Pass!');
      return;
    }
    remoteRacersRef.current = [];
    setRaceSession({
      key: Date.now(),
      trackId,
      mode,
      difficulty,
      engineClass,
      fillBots: mode === 'race',
    });
  };

  const handleStartFreestyle = (trackId: TrackId) => {
    remoteRacersRef.current = [];
    setRaceSession({
      key: Date.now(),
      trackId,
      mode: 'freestyle',
      difficulty,
      engineClass,
      fillBots: false,
    });
  };

  const handleStartTournamentLeg = (tournament: TournamentDoc, trackId: TrackId) => {
    remoteRacersRef.current = [];
    setRaceSession({
      key: Date.now(),
      trackId,
      mode: 'tournament',
      difficulty,
      engineClass,
      fillBots: true,
      tournament,
    });
  };

  const handleNextCourse = useCallback(() => {
    setRaceSession((prev) => {
      if (!prev || prev.mode === 'multiplayer' || prev.mode === 'tournament') return null;
      const unlockedTracks = TRACKS.filter((t) =>
        isTrackUnlocked(t.id, progression.ownedItems, isVerifiedAdmin)
      );
      if (unlockedTracks.length === 0) return null;
      const idx = unlockedTracks.findIndex((t) => t.id === prev.trackId);
      const nextTrack = unlockedTracks[(idx + 1) % unlockedTracks.length];
      return {
        ...prev,
        key: Date.now(),
        trackId: nextTrack.id,
      };
    });
  }, [progression.ownedItems, isVerifiedAdmin]);

  const handleExitFreestyle = useCallback(
    (freestyleScore: number, stuntsLanded: number) => {
      if (freestyleScore > 0 || stuntsLanded > 0) {
        setProgression((prev) => {
          const { progression: next, creditsEarned, xpEarned } = awardFreestyleSessionRewards({
            current: prev,
            freestyleScore,
            stuntsLanded,
            isAdmin: isVerifiedAdmin,
          });
          if (creditsEarned > 0) {
            showRewardToast(
              `Freestyle Session Banked! +${creditsEarned.toLocaleString()} WC · +${xpEarned} XP`
            );
          }
          return next;
        });
      }
      setRaceSession(null);
    },
    [isVerifiedAdmin, showRewardToast]
  );

  const handleRaceFinished = useCallback(
    async (
      results: RaceFinishEntry[],
      recordedGhost: GhostSample[]
    ): Promise<{ newRecord: boolean; rewardBreakdown?: RaceRewardBreakdown }> => {
      if (!raceSession || raceSession.mode === 'freestyle') return { newRecord: false };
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

      // Compute & persist addictive Wave Credits, XP, Win Streak & Daily Challenge rewards
      let breakdown: RaceRewardBreakdown | undefined;
      setProgression((prev) => {
        const res = awardRaceRewards({
          current: prev,
          position: localRes.position,
          isTimeTrial: raceSession.mode === 'time_trial',
          engineClass: raceSession.engineClass,
          buoysCleared: localRes.buoysCleared,
          stuntsLanded: localRes.stuntsLanded,
          newRecord,
          isAdmin: isVerifiedAdmin,
        });
        breakdown = res.breakdown;
        return res.progression;
      });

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

      return { newRecord, rewardBreakdown: breakdown };
    },
    [
      raceSession,
      localUserId,
      racerName,
      craft,
      user,
      profile,
      isVerifiedAdmin,
      refreshLeaderboards,
      refreshTournaments,
    ]
  );

  const activePersonalBestMs = useMemo(() => {
    if (!raceSession || raceSession.mode === 'freestyle') return null;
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
      <div className="min-h-screen bg-[#09131c] text-slate-100 flex flex-col overflow-x-hidden">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-[#09131c]/98 backdrop-blur-md border-b border-white/10 shadow-sm shadow-black/40">
          <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-3 sm:gap-5">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => {
                setRaceSession(null);
                setActiveTab('tracks');
              }}
              className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
            >
              <span>Wave Run GP</span>
              {isVerifiedAdmin && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[10px] font-semibold">
                  <Shield className="w-3 h-3" />
                  <span>Admin</span>
                </span>
              )}
            </button>

            {/* Zone 2: Clean Single-Line Nav Links */}
            <nav className="hidden lg:flex items-center gap-5 text-sm font-medium">
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                const isShop = item.id === 'shop';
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
                        ? isShop
                          ? 'border-amber-400 text-amber-300'
                          : 'border-cyan-400 text-white'
                        : isShop
                          ? 'border-transparent text-amber-300/80 hover:text-amber-200'
                          : 'border-transparent text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </nav>

            {/* Zone 3: Wallet/Level Pill + Options + Auth */}
            <div className="shrink-0 flex items-center gap-2">
              <button
                type="button"
                data-testid="header-wallet-pill"
                onClick={() => {
                  setRaceSession(null);
                  setActiveTab('shop');
                }}
                title="Wave Credits & Driver Level — Open Pro Shop"
                className="hidden sm:inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0f1e2c] hover:bg-slate-800 border border-amber-400/30 text-xs font-semibold transition-colors cursor-pointer"
              >
                <span className="text-cyan-300 font-mono">Lv.{levelInfo.level}</span>
                <span className="text-white/20" aria-hidden="true">|</span>
                <span className="inline-flex items-center gap-1 text-amber-300 font-mono tabular-nums">
                  <Coins className="w-3.5 h-3.5 text-amber-400" />
                  <span>{progression.credits.toLocaleString()}</span>
                </span>
                {progression.winStreak > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-orange-400 font-mono">
                    <Flame className="w-3.5 h-3.5" />
                    <span>{progression.winStreak}</span>
                  </span>
                )}
              </button>

              <button
                type="button"
                aria-label="Open Options"
                data-testid="open-options-btn"
                onClick={() => setOptionsOpen(true)}
                className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-slate-200 transition-colors cursor-pointer"
                title="Options & Controls"
              >
                <Settings className="w-4 h-4" />
              </button>
              {user ? (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  title="Sign out"
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {racerName} · Sign out
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSignIn()}
                  className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>

          {/* Compact Tablet/Mobile Nav Bar */}
          <div className="lg:hidden border-t border-white/10 px-4 py-2 flex items-center justify-between gap-2 overflow-x-auto">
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
                    : item.id === 'shop'
                      ? 'text-amber-300'
                      : 'text-slate-400'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </header>

        {announcement && (
          <div className="bg-amber-500/15 border-b border-amber-400/30">
            <div className="max-w-7xl mx-auto px-5 sm:px-8 py-2 flex items-center justify-between gap-3 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <Megaphone className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{announcement}</span>
              </div>
              <button
                type="button"
                onClick={() => setAnnouncement(null)}
                className="text-amber-300/80 hover:text-white text-[11px] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {rewardToast && (
          <div className="bg-emerald-500/15 border-b border-emerald-400/35">
            <div className="max-w-7xl mx-auto px-5 sm:px-8 py-2 flex items-center justify-between gap-3 text-xs text-emerald-200 font-medium">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{rewardToast}</span>
              </div>
              <button
                type="button"
                onClick={() => setRewardToast(null)}
                className="text-emerald-300/80 hover:text-white text-[11px] cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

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
              engineClass={engineClass}
              progression={progression}
              isAdmin={isVerifiedAdmin}
              onChangeDifficulty={handleChangeDifficulty}
              onChangeEngineClass={handleChangeEngineClass}
              records={mergedRecords}
              localUserId={localUserId}
              onStartRace={handleStartSoloRace}
              onOpenGarage={() => setActiveTab('garage')}
              onOpenShop={() => setActiveTab('shop')}
              onClaimChallenge={handleClaimChallenge}
            />
          )}

          {activeTab === 'freestyle' && (
            <FreestyleView
              craft={craft}
              racerName={racerName}
              difficulty={difficulty}
              engineClass={engineClass}
              onChangeDifficulty={handleChangeDifficulty}
              onChangeEngineClass={handleChangeEngineClass}
              onStartFreestyle={handleStartFreestyle}
              onOpenGarage={() => setActiveTab('garage')}
            />
          )}

          {activeTab === 'shop' && (
            <ShopView
              progression={progression}
              isAdmin={isVerifiedAdmin}
              onBuyWithCredits={handleBuyWithCredits}
              onBuyWithUsd={handleBuyWithUsd}
              onClaimChallenge={handleClaimChallenge}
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
              defaultEngineClass={engineClass}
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
              isAdmin={isVerifiedAdmin}
              ownedItems={progression.ownedItems}
              onOpenShop={() => setActiveTab('shop')}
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
            <span>Wave Run GP · Coastal &amp; Freestyle Jet Ski Racing</span>
            <span>
              Keyboard: {playerOptions.controlScheme === 'left-handed' ? 'IJKL' : 'WASD'}/Arrows · Space Boost/Stunt · Shift Tuck · C Cam | Controller: L-Stick · RT Gas · LT Brake · RB/X Boost
            </span>
          </div>
        </footer>

        {/* Full-Viewport 3D Race / Freestyle Engine Overlay */}
        {raceSession && (
          <RaceViewport
            key={raceSession.key}
            trackId={raceSession.trackId}
            mode={raceSession.mode}
            difficulty={raceSession.difficulty}
            engineClass={raceSession.engineClass}
            playerOptions={playerOptions}
            onUpdateOptions={handleChangePlayerOptions}
            onOpenOptions={() => setOptionsOpen(true)}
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
            onExitFreestyle={handleExitFreestyle}
            onNextCourse={
              raceSession.mode === 'race' || raceSession.mode === 'time_trial'
                ? handleNextCourse
                : undefined
            }
            onRematch={() =>
              setRaceSession((prev) => (prev ? { ...prev, key: Date.now() } : null))
            }
            onExit={() => setRaceSession(null)}
          />
        )}

        {/* Player Options & Verified Admin Controls Modal */}
        <OptionsModal
          open={optionsOpen}
          options={playerOptions}
          onChange={handleChangePlayerOptions}
          onClose={() => setOptionsOpen(false)}
          adminStatus={adminStatus}
          user={user}
        />
      </div>
    </ErrorBoundary>
  );
}
