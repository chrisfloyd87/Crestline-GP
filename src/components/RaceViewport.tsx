import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronUp,
  Coins,
  Flag,
  Flame,
  Gamepad2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { JetSkiRaceEngine } from '../game/sceneEngine';
import { buildFreestyleTrackData, buildTrackData, getTrackById } from '../game/tracks';
import {
  DIFFICULTY_PRESETS,
  ENGINE_CLASS_PRESETS,
  formatRaceTime,
  formatSplitDelta,
  HULL_SPECS,
  type EngineClassId,
  type GhostSample,
  type PlayerOptions,
  type RaceDifficulty,
  type RaceFinishEntry,
  type RaceMode,
  type RaceRewardBreakdown,
  type RaceTelemetry,
  type RemoteRacerPacket,
  type TrackId,
  type WatercraftConfig,
} from '../types';

interface RaceViewportProps {
  trackId: TrackId;
  mode: RaceMode;
  difficulty: RaceDifficulty;
  engineClass: EngineClassId;
  playerOptions: PlayerOptions;
  onUpdateOptions?: (next: PlayerOptions) => void;
  onOpenOptions?: () => void;
  lapsOverride?: number;
  tournamentTitle?: string;
  localPlayerId: string;
  localRacerName: string;
  localCraft: WatercraftConfig;
  fillBots: boolean;
  waveEpochOffsetSec?: number;
  ghostSamples?: GhostSample[];
  personalBestMs?: number | null;
  remoteRacersRef: React.MutableRefObject<RemoteRacerPacket[]>;
  onSendNetworkState?: (packet: RemoteRacerPacket) => void;
  onRaceFinished: (
    results: RaceFinishEntry[],
    recordedGhost: GhostSample[]
  ) => Promise<{ newRecord: boolean; rewardBreakdown?: RaceRewardBreakdown }>;
  onExitFreestyle?: (freestyleScore: number, stuntsLanded: number) => void;
  onNextCourse?: () => void;
  onRematch: () => void;
  onExit: () => void;
}

const ORDINAL = (n: number) => {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
};

interface ViewportModeState {
  isTouchUi: boolean;
  isLandscapeMobile: boolean;
}

function detectViewportMode(): ViewportModeState {
  if (typeof window === 'undefined') {
    return { isTouchUi: false, isLandscapeMobile: false };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  const isLandscapeMobile = w > h && h <= 520 && w <= 1024;
  const isTouchUi = coarse || w < 768 || isLandscapeMobile;
  return { isTouchUi, isLandscapeMobile };
}

export const RaceViewport: React.FC<RaceViewportProps> = ({
  trackId,
  mode,
  difficulty,
  engineClass,
  playerOptions,
  onUpdateOptions,
  onOpenOptions,
  lapsOverride,
  tournamentTitle,
  localPlayerId,
  localRacerName,
  localCraft,
  fillBots,
  waveEpochOffsetSec,
  ghostSamples,
  personalBestMs,
  remoteRacersRef,
  onSendNetworkState,
  onRaceFinished,
  onExitFreestyle,
  onNextCourse,
  onRematch,
  onExit,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<JetSkiRaceEngine | null>(null);
  const onFinishRef = useRef(onRaceFinished);
  const onSendRef = useRef(onSendNetworkState);
  onFinishRef.current = onRaceFinished;
  onSendRef.current = onSendNetworkState;

  const isFreestyle = mode === 'freestyle';
  const track = useMemo(() => getTrackById(trackId), [trackId]);
  const trackGeom = useMemo(
    () => (isFreestyle ? buildFreestyleTrackData() : buildTrackData(track)),
    [track, isFreestyle]
  );

  const [telemetry, setTelemetry] = useState<RaceTelemetry>({
    phase: isFreestyle ? 'racing' : 'countdown',
    countdownValue: isFreestyle ? 0 : 3,
    elapsedMs: 0,
    currentLapMs: 0,
    bestLapMs: null,
    splitDeltaMs: null,
    lap: 1,
    totalLaps: isFreestyle ? 0 : (lapsOverride ?? track.laps),
    position: 1,
    totalRacers: mode === 'time_trial' || isFreestyle ? 1 : fillBots ? 4 : 1,
    speedKnots: 0,
    speedKmh: 0,
    turboLevel: isFreestyle ? 5 : 1,
    boostActive: false,
    airborne: false,
    airTimeMs: 0,
    bestAirTimeMs: 0,
    stuntsLanded: 0,
    freestyleScore: 0,
    freestyleCombo: 1,
    buoyStreak: 0,
    stuntBanner: null,
    buoyBanner: null,
    nextBuoySide: isFreestyle ? null : (trackGeom.buoys[0]?.side ?? null),
    nextBuoyDist: 0,
    nextBuoyIndex: 0,
    wrongWay: false,
    cameraMode: playerOptions.defaultCamera,
    muted: false,
    gamepadConnected: false,
    gamepadName: null,
    rapierActive: false,
    engineClass,
    minimapRacers: [],
    results: [],
  });

  const [paused, setPaused] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [rewardBreakdown, setRewardBreakdown] = useState<RaceRewardBreakdown | null>(null);
  const [savingRecord, setSavingRecord] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  // Mobile / tablet touch controls state with independent multi-touch pointer tracking
  const [viewportMode, setViewportMode] = useState<ViewportModeState>(detectViewportMode);
  const { isTouchUi, isLandscapeMobile } = viewportMode;
  const [autoGas, setAutoGas] = useState<boolean>(playerOptions.autoGas);
  const [steerUiValue, setSteerUiValue] = useState<number>(0);
  const [tuckPressed, setTuckPressed] = useState<boolean>(false);
  const [brakePressed, setBrakePressed] = useState<boolean>(false);
  const [manualGasPressed, setManualGasPressed] = useState<boolean>(false);
  const [boostPressed, setBoostPressed] = useState<boolean>(false);

  const steerPadRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);
  const gasPointerIdRef = useRef<number | null>(null);
  const brakePointerIdRef = useRef<number | null>(null);
  const tuckPointerIdRef = useRef<number | null>(null);
  const boostPointerIdRef = useRef<number | null>(null);

  // Keep local autoGas in sync when player changes it from Options modal
  useEffect(() => {
    setAutoGas(playerOptions.autoGas);
  }, [playerOptions.autoGas]);

  useEffect(() => {
    const updateViewportMode = () => setViewportMode(detectViewportMode());
    window.addEventListener('resize', updateViewportMode);
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', updateViewportMode);
    return () => {
      window.removeEventListener('resize', updateViewportMode);
      mq?.removeEventListener?.('change', updateViewportMode);
    };
  }, []);

  // Keep Auto-Gas synchronized with the engine (only active when mobile touch UI is active)
  useEffect(() => {
    engineRef.current?.setTouchControl({
      autoGas: isTouchUi && autoGas,
      ...(isTouchUi && autoGas ? { throttle: 0 } : {}),
    });
  }, [isTouchUi, autoGas]);

  // Live apply player options (audio volumes, sensitivity, graphics DPR, control scheme)
  useEffect(() => {
    engineRef.current?.applyPlayerOptions(playerOptions);
  }, [playerOptions]);

  const togglePause = () => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  };

  const togglePauseRef = useRef(togglePause);
  togglePauseRef.current = togglePause;

  const handleToggleAutoGas = () => {
    setAutoGas((prev) => {
      const next = !prev;
      if (onUpdateOptions) {
        onUpdateOptions({ ...playerOptions, autoGas: next });
      }
      return next;
    });
  };

  useEffect(() => {
    if (webglError) return;
    const prevOverflow = document.body.style.overflow;
    const prevScrollY = window.scrollY;
    document.body.style.overflow = 'hidden';
    window.scrollTo(0, 0);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.scrollTo(0, prevScrollY);
    };
  }, [webglError]);

  // Mount WebGL racing engine once per race session (or on manual retry)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    setWebglError(null);
    let engine: JetSkiRaceEngine | null = null;
    try {
      engine = new JetSkiRaceEngine({
        container,
        trackId,
        mode,
        difficulty,
        engineClass,
        playerOptions,
        personalBestMs,
        lapsOverride,
        localPlayerId,
        localRacerName,
        localCraft,
        fillBots,
        waveEpochOffsetSec,
        ghostSamples,
        onTelemetry: (t) => setTelemetry(t),
        onFinish: (results, recordedGhost) => {
          setSavingRecord(true);
          void onFinishRef.current(results, recordedGhost)
            .then((res) => {
              setIsNewRecord(res.newRecord);
              if (res.rewardBreakdown) setRewardBreakdown(res.rewardBreakdown);
            })
            .finally(() => setSavingRecord(false));
        },
        onSendNetworkState: (pkt) => {
          onSendRef.current?.(pkt);
        },
        onTogglePause: () => {
          togglePauseRef.current();
        },
      });
      engineRef.current = engine;
      if (detectViewportMode().isTouchUi && autoGas) {
        engine.setTouchControl({ autoGas: true });
      }
    } catch (err) {
      engineRef.current = null;
      const detail = err instanceof Error ? err.message : 'Unable to initialize WebGL context.';
      setWebglError(detail);
      const handleEsc = (e: KeyboardEvent) => {
        if (e.code === 'Escape') onExit();
      };
      window.addEventListener('keydown', handleEsc);
      return () => {
        window.removeEventListener('keydown', handleEsc);
      };
    }

    // Sync incoming remote multiplayer packets into the 3D engine at 20Hz
    const syncInterval = window.setInterval(() => {
      if (remoteRacersRef.current.length > 0) {
        engine?.updateRemoteRacers(remoteRacersRef.current);
      }
    }, 50);

    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        togglePauseRef.current();
      } else if (e.code === 'KeyH') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKey);

    return () => {
      window.clearInterval(syncInterval);
      window.removeEventListener('keydown', handleGlobalKey);
      engine?.dispose();
      engineRef.current = null;
    };
    // Intentionally scoped to race session parameters so UI state updates never recreate WebGL
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackId, mode, engineClass, lapsOverride, retryKey]);

  const updateSteerFromClientX = (clientX: number) => {
    const el = steerPadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const center = rect.left + rect.width * 0.5;
    const half = Math.max(1, rect.width * 0.44);
    const raw = Math.max(-1, Math.min(1, (clientX - center) / half));
    const val = Math.abs(raw) < 0.08 ? 0 : raw;
    setSteerUiValue(val);
    engineRef.current?.setTouchControl({ steer: val });
  };

  const resetSteerPad = () => {
    steerPointerIdRef.current = null;
    setSteerUiValue(0);
    engineRef.current?.setTouchControl({ steer: 0 });
  };

  // Precompute normalized SVG path for live course minimap
  const minimapData = useMemo(() => {
    const { minX, maxX, minZ, maxZ } = trackGeom.bounds;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const pad = 12;
    const mapW = 148;
    const mapH = 112;
    const scale = Math.min((mapW - pad * 2) / spanX, (mapH - pad * 2) / spanZ);
    const offsetX = (mapW - spanX * scale) / 2;
    const offsetZ = (mapH - spanZ * scale) / 2;

    const project = (x: number, z: number) => ({
      px: offsetX + (x - minX) * scale,
      py: offsetZ + (z - minZ) * scale,
    });

    const pts = trackGeom.samples
      .filter((_, i) => i % 3 === 0)
      .map((s) => {
        const { px, py } = project(s.x, s.z);
        return `${px.toFixed(1)},${py.toFixed(1)}`;
      })
      .join(' ');

    return { mapW, mapH, pts, project };
  }, [trackGeom]);

  const localFinish = telemetry.results.find((r) => r.isLocal);
  const hudScale = isLandscapeMobile ? Math.min(playerOptions.hudScale, 0.9) : playerOptions.hudScale;
  const hudOpacity = playerOptions.hudOpacity;
  const leftHanded = playerOptions.controlScheme === 'left-handed';
  const splitDeltaText = formatSplitDelta(telemetry.splitDeltaMs);

  if (webglError) {
    return (
      <div
        data-testid="race-webgl-fallback"
        className="fixed inset-x-0 top-28 md:top-16 bottom-0 z-20 bg-[#09131c]/95 backdrop-blur-sm flex items-center justify-center p-6"
      >
        <div ref={mountRef} className="hidden" />
        <div className="max-w-lg w-full bg-[#0f1e2c] border border-white/15 rounded-xl p-7 text-center space-y-4 shadow-2xl">
          <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
          <div>
            <div className="text-xs font-medium text-cyan-400">
              {track.name} ·{' '}
              {isFreestyle
                ? 'Freestyle Stunt Lagoon'
                : mode === 'time_trial'
                  ? 'Time Trial'
                  : mode === 'tournament'
                    ? 'Tournament'
                    : 'Championship Race'}{' '}
              · {ENGINE_CLASS_PRESETS[engineClass].label}
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-1">
              3D Race Viewport Unavailable
            </h2>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            WebGL could not be initialized in this browser session, so the 3D water engine could not start. Enable hardware acceleration or try a WebGL2-capable browser, or continue using the navigation menus above.
          </p>
          <div className="text-xs font-mono text-slate-400 bg-[#09131c] border border-white/10 rounded-lg px-3 py-2 break-words">
            {webglError}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRetryKey((k) => k + 1)}
              className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-sm font-semibold flex items-center gap-2 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Retry 3D Engine</span>
            </button>
            <button
              type="button"
              onClick={onExit}
              className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer"
            >
              Return to Menu
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-40 bg-[#09131c] select-none overflow-hidden">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={mountRef} className="relative z-0 w-full h-full pointer-events-none" />

      {/* Top-Left Telemetry (Compact in Mobile Landscape) */}
      <div
        data-testid="hud-top-left"
        style={{
          opacity: hudOpacity,
          transform: `scale(${hudScale})`,
          transformOrigin: 'top left',
        }}
        className={`pointer-events-none absolute z-10 flex flex-col ${
          isLandscapeMobile ? 'top-2 left-2 gap-1' : 'top-4 left-4 gap-2'
        }`}
      >
        {isFreestyle ? (
          <div
            className={`bg-[#09131c]/82 border border-white/15 rounded-lg flex items-baseline ${
              isLandscapeMobile ? 'px-2.5 py-1.5 gap-3' : 'px-4 py-2.5 gap-5'
            }`}
          >
            <div>
              <div className="text-[10px] font-medium text-cyan-300 flex items-center gap-1">
                <Flame className="w-3 h-3" />
                <span>Stunt Score</span>
              </div>
              <div
                className={`font-display font-bold text-amber-400 tabular-nums leading-tight ${
                  isLandscapeMobile ? 'text-lg' : 'text-2xl'
                }`}
              >
                {telemetry.freestyleScore.toLocaleString()}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-medium text-slate-400">Combo</div>
              <div
                className={`font-display font-bold text-cyan-300 tabular-nums leading-tight ${
                  isLandscapeMobile ? 'text-lg' : 'text-2xl'
                }`}
              >
                x{telemetry.freestyleCombo}
              </div>
            </div>
            {!isLandscapeMobile && (
              <div className="hidden sm:block pl-2 border-l border-white/10">
                <div className="text-[11px] font-medium text-slate-400">Freestyle Lagoon</div>
                <div className="text-xs text-slate-300">
                  {track.name} ·{' '}
                  <span className="text-amber-300 font-semibold">
                    {ENGINE_CLASS_PRESETS[engineClass].label}
                  </span>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            className={`bg-[#09131c]/82 border border-white/15 rounded-lg flex items-baseline ${
              isLandscapeMobile ? 'px-2.5 py-1.5 gap-3' : 'px-4 py-2.5 gap-5'
            }`}
          >
            {mode !== 'time_trial' && (
              <div>
                <div className="text-[10px] font-medium text-slate-400">Pos</div>
                <div
                  className={`font-display font-bold text-amber-400 tabular-nums leading-tight ${
                    isLandscapeMobile ? 'text-lg' : 'text-2xl'
                  }`}
                >
                  {ORDINAL(telemetry.position)}
                  <span className="text-xs text-slate-400 font-medium">/{telemetry.totalRacers}</span>
                </div>
              </div>
            )}
            <div>
              <div className="text-[10px] font-medium text-slate-400">Lap</div>
              <div
                className={`font-display font-bold text-white tabular-nums leading-tight ${
                  isLandscapeMobile ? 'text-lg' : 'text-2xl'
                }`}
              >
                {telemetry.lap}
                <span className="text-xs text-slate-400 font-medium">/{telemetry.totalLaps}</span>
              </div>
            </div>
            {!isLandscapeMobile && (
              <div className="hidden sm:block pl-2 border-l border-white/10">
                <div className="text-[11px] font-medium text-slate-400">{track.name}</div>
                <div className="text-xs text-slate-300">
                  {tournamentTitle
                    ? tournamentTitle
                    : mode === 'time_trial'
                      ? 'Time Trial'
                      : mode === 'multiplayer'
                        ? 'Online GP'
                        : 'Championship'}{' '}
                  ·{' '}
                  <span className="text-amber-300 font-semibold">
                    {ENGINE_CLASS_PRESETS[engineClass].label}
                  </span>{' '}
                  ·{' '}
                  <span className="text-cyan-300 font-semibold">
                    {DIFFICULTY_PRESETS[difficulty].label}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Next Slalom Buoy Callout + Live Buoy Chain Streak */}
        {!isFreestyle && telemetry.phase === 'racing' && telemetry.nextBuoySide && (
          <div className="flex items-center gap-1.5">
            <div
              className={`bg-[#09131c]/82 border border-white/15 rounded-lg flex items-center w-fit ${
                isLandscapeMobile ? 'px-2.5 py-1 gap-2' : 'px-3.5 py-2 gap-3'
              }`}
            >
              <span
                className={`rounded-sm shrink-0 ${
                  isLandscapeMobile ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'
                } ${telemetry.nextBuoySide === 'right' ? 'bg-red-500' : 'bg-yellow-400'}`}
              />
              <div
                className={`font-semibold text-white tracking-wide flex items-center gap-1 ${
                  isLandscapeMobile ? 'text-[11px]' : 'text-xs'
                }`}
              >
                {telemetry.nextBuoySide === 'right' ? (
                  <>
                    <span>Right</span>
                    <ArrowRight className="w-3.5 h-3.5 text-red-400" />
                  </>
                ) : (
                  <>
                    <ArrowLeft className="w-3.5 h-3.5 text-yellow-300" />
                    <span>Left</span>
                  </>
                )}
                <span className="text-slate-400 font-mono tabular-nums ml-0.5">
                  {telemetry.nextBuoyDist}m
                </span>
              </div>
            </div>
            {telemetry.buoyStreak >= 2 && (
              <div
                className={`bg-amber-500/20 border border-amber-400/50 rounded-lg font-display font-bold text-amber-300 flex items-center gap-1 ${
                  isLandscapeMobile ? 'px-2 py-1 text-[10px]' : 'px-2.5 py-1.5 text-xs'
                }`}
              >
                <Flame className="w-3.5 h-3.5 text-amber-400" />
                <span>x{telemetry.buoyStreak}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Top-Right Timing, Split Delta & Course Minimap */}
      <div
        data-testid="hud-top-right"
        style={{
          opacity: hudOpacity,
          transform: `scale(${hudScale})`,
          transformOrigin: 'top right',
        }}
        className={`pointer-events-none absolute z-10 flex flex-col items-end ${
          isLandscapeMobile ? 'top-2 right-2 gap-1' : 'top-4 right-4 gap-2'
        }`}
      >
        {isFreestyle ? (
          <div
            className={`bg-[#09131c]/82 border border-white/15 rounded-lg text-right ${
              isLandscapeMobile ? 'px-2.5 py-1.5' : 'px-4 py-2.5'
            }`}
          >
            <div className="text-[10px] font-medium text-slate-400">Best Air · Stunts</div>
            <div
              className={`font-mono font-bold text-white tabular-nums leading-tight ${
                isLandscapeMobile ? 'text-base' : 'text-xl'
              }`}
            >
              {(telemetry.bestAirTimeMs / 1000).toFixed(2)}s{' '}
              <span className="text-cyan-300 text-xs font-semibold">
                · {telemetry.stuntsLanded} landed
              </span>
            </div>
            <div className="mt-1 flex items-center justify-end gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={() => engineRef.current?.resetFreestyleSpawn()}
                className="px-2 py-0.5 rounded bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-[10px] font-semibold text-slate-200 cursor-pointer"
              >
                Recenter (R)
              </button>
            </div>
          </div>
        ) : (
          <div
            className={`bg-[#09131c]/82 border border-white/15 rounded-lg text-right ${
              isLandscapeMobile ? 'px-2.5 py-1.5' : 'px-4 py-2.5'
            }`}
          >
            <div className="flex items-center justify-end gap-2">
              <span className="text-[10px] font-medium text-slate-400">Time</span>
              {splitDeltaText && (
                <span
                  data-testid="hud-split-delta"
                  className={`text-[10px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded ${
                    (telemetry.splitDeltaMs ?? 0) <= 0
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-amber-500/20 text-amber-300'
                  }`}
                >
                  {splitDeltaText}
                </span>
              )}
            </div>
            <div
              className={`font-mono font-bold text-white tabular-nums leading-tight ${
                isLandscapeMobile ? 'text-base' : 'text-xl'
              }`}
            >
              {formatRaceTime(telemetry.elapsedMs)}
            </div>
            {!isLandscapeMobile && (
              <div className="mt-1 flex items-center justify-end gap-3 text-[11px] text-slate-400 font-mono tabular-nums">
                <span>Lap {formatRaceTime(telemetry.currentLapMs)}</span>
                {personalBestMs ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-cyan-300">PB {formatRaceTime(personalBestMs)}</span>
                  </>
                ) : null}
              </div>
            )}
          </div>
        )}

        {/* Live Course Minimap (Hidden on mobile landscape & compact phones to keep water view unobstructed) */}
        {!isLandscapeMobile && !isTouchUi && (
          <div className="hidden sm:block bg-[#09131c]/82 border border-white/15 rounded-lg p-1.5">
            <svg width={minimapData.mapW} height={minimapData.mapH} className="block">
              <polygon
                points={minimapData.pts}
                fill="none"
                stroke="rgba(148,163,184,0.38)"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              {trackGeom.buoys.map((b, idx) => {
                const { px, py } = minimapData.project(b.x, b.z);
                const isNext = !isFreestyle && telemetry.phase !== 'finished' && idx === telemetry.nextBuoyIndex;
                return (
                  <circle
                    key={`buoy-${idx}`}
                    cx={px}
                    cy={py}
                    r={isNext ? 3.4 : 1.7}
                    fill={b.side === 'right' ? '#ef4444' : '#facc15'}
                    stroke={isNext ? '#ffffff' : 'none'}
                    strokeWidth={isNext ? 1.3 : 0}
                    opacity={isNext ? 1 : 0.72}
                  />
                );
              })}
              {telemetry.minimapRacers.map((r) => {
                const { px, py } = minimapData.project(r.x, r.z);
                return (
                  <circle
                    key={r.id}
                    cx={px}
                    cy={py}
                    r={r.isLocal ? 4.5 : 3.2}
                    fill={r.isLocal ? '#f59e0b' : r.color}
                    stroke="#09131c"
                    strokeWidth="1.2"
                  />
                );
              })}
            </svg>
          </div>
        )}
      </div>

      {/* Center Dynamic Countdown / Buoy / Stunt / Wrong-Way Callouts */}
      <div
        className={`pointer-events-none absolute inset-x-0 z-10 flex flex-col items-center gap-1.5 ${
          isLandscapeMobile ? 'top-2' : 'top-20'
        }`}
      >
        {!isFreestyle && telemetry.phase === 'countdown' && (
          <div
            className={`bg-[#09131c]/85 border border-amber-400/40 rounded-xl text-center ${
              isLandscapeMobile ? 'mt-4 px-5 py-2' : 'mt-12 px-8 py-4'
            }`}
          >
            <div className="text-[11px] font-semibold text-amber-300 tracking-wider">Get Ready</div>
            <div
              className={`font-display font-bold text-white tabular-nums ${
                isLandscapeMobile ? 'text-4xl' : 'text-6xl'
              }`}
            >
              {telemetry.countdownValue > 0 ? telemetry.countdownValue : 'GO!'}
            </div>
          </div>
        )}

        {telemetry.wrongWay && (
          <div className="bg-red-600/90 border border-red-300/40 rounded-lg px-4 py-1.5 font-display text-sm sm:text-lg font-bold text-white tracking-wide">
            Wrong Way — Turn Around
          </div>
        )}

        {telemetry.buoyBanner && (
          <div
            className={`rounded-lg px-3.5 py-1 font-display text-xs sm:text-sm font-bold tracking-wide border ${
              telemetry.buoyBanner.kind === 'hit'
                ? 'bg-emerald-950/90 border-emerald-400/50 text-emerald-300'
                : telemetry.buoyBanner.kind === 'miss'
                  ? 'bg-red-950/90 border-red-400/50 text-red-300'
                  : 'bg-amber-950/90 border-amber-400/50 text-amber-300'
            }`}
          >
            {telemetry.buoyBanner.text}
          </div>
        )}

        {telemetry.stuntBanner && (
          <div className="bg-cyan-950/90 border border-cyan-400/50 rounded-lg px-3.5 py-1 font-display text-xs sm:text-sm font-bold text-cyan-200 tracking-wide">
            {telemetry.stuntBanner}
          </div>
        )}
      </div>

      {/* Desktop Collapsible Bottom Telemetry & Control Dock */}
      {!isTouchUi && (
        <div
          style={{ opacity: hudOpacity }}
          className={`absolute bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 ${
            dockCollapsed ? 'translate-y-[calc(100%-24px)]' : 'translate-y-0'
          }`}
        >
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="mb-1.5 px-3 py-0.5 text-[11px] font-medium text-slate-300 bg-[#09131c]/85 border border-white/15 rounded-md hover:text-white transition-colors flex items-center gap-1 cursor-pointer"
          >
            {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{dockCollapsed ? 'Show HUD (H)' : 'Hide HUD (H)'}</span>
          </button>

          <div className="bg-[#09131c]/88 border border-white/15 rounded-xl px-4 py-2.5 flex items-center gap-4 sm:gap-5">
            {/* Speedometer */}
            <div className="min-w-[80px]">
              <div className="font-display text-2xl font-bold text-white tabular-nums leading-none">
                {telemetry.speedKnots}
                <span className="text-xs font-medium text-cyan-400 ml-1">KN</span>
              </div>
              <div className="text-[11px] font-mono text-slate-400 tabular-nums mt-0.5">
                {telemetry.speedKmh} km/h
              </div>
            </div>

            {/* 5-Bar Turbo Power Gauge */}
            <div className="flex flex-col gap-1 min-w-[136px]">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className={telemetry.boostActive ? 'text-cyan-300' : 'text-slate-300'}>
                  {telemetry.boostActive ? 'Turbo Boost' : telemetry.turboLevel >= 2 ? 'Boost Ready' : 'Power'}
                </span>
                <span className="font-mono text-amber-400 tabular-nums">{telemetry.turboLevel}/5</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[1, 2, 3, 4, 5].map((bar) => (
                  <div
                    key={bar}
                    className={`h-2.5 rounded-xs transition-colors ${
                      bar <= telemetry.turboLevel
                        ? telemetry.boostActive
                          ? 'bg-cyan-400'
                          : bar === 5
                            ? 'bg-amber-400'
                            : 'bg-cyan-500'
                        : 'bg-slate-800'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Discrete Action Controls */}
            <div className="flex items-center gap-1.5 border-l border-white/10 pl-3">
              <button
                type="button"
                onClick={() => engineRef.current?.cycleCamera()}
                title="Switch Camera (C / Controller Back)"
                className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                <Camera className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                title="Toggle Audio (M)"
                className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                {telemetry.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
              {onOpenOptions && (
                <button
                  type="button"
                  onClick={() => {
                    if (!paused) togglePause();
                    onOpenOptions();
                  }}
                  title="Options"
                  className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={togglePause}
                title="Pause (Esc / Controller Start)"
                className="p-2 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
              >
                {paused ? <Play className="w-4 h-4 text-amber-400" /> : <Pause className="w-4 h-4" />}
              </button>
            </div>

            {/* Active PC Gamepad Badge or Keyboard Controls Reference */}
            <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-400 border-l border-white/10 pl-3 whitespace-nowrap">
              {telemetry.gamepadConnected ? (
                <>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-semibold">
                    <Gamepad2 className="w-3.5 h-3.5" />
                    <span>{telemetry.gamepadName ?? 'Controller'}</span>
                  </span>
                  <span>L-Stick Steer</span>
                  <span aria-hidden="true">·</span>
                  <span>RT Gas</span>
                  <span aria-hidden="true">·</span>
                  <span>RB/X Boost</span>
                </>
              ) : (
                <>
                  <span>{leftHanded ? 'IJKL / Arrows' : 'WASD / Arrows'}</span>
                  <span aria-hidden="true">·</span>
                  <span>Space Boost/Stunt</span>
                  <span aria-hidden="true">·</span>
                  <span>Shift Tuck</span>
                  {isFreestyle && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>R Recenter</span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Multi-Touch Mobile & Landscape Controls Overlay */}
      {isTouchUi && telemetry.phase !== 'finished' && (
        <>
          {/* Compact Single-Line Bottom-Center Speed & Quick Action Bar */}
          <div
            data-testid="touch-quick-bar"
            style={{ opacity: hudOpacity }}
            className={`absolute left-1/2 -translate-x-1/2 z-20 pointer-events-auto ${
              isLandscapeMobile ? 'bottom-2' : 'bottom-3'
            }`}
          >
            <div
              className={`bg-[#09131c]/90 border border-white/15 rounded-xl px-2.5 flex items-center gap-1.5 whitespace-nowrap shadow-lg ${
                isLandscapeMobile ? 'h-9' : 'h-10'
              }`}
            >
              <div className="pr-1.5 border-r border-white/10 flex items-baseline gap-0.5">
                <span className="font-display text-sm sm:text-base font-bold text-white tabular-nums leading-none">
                  {telemetry.speedKnots}
                </span>
                <span className="text-[9px] font-semibold text-cyan-400">KN</span>
              </div>
              <button
                type="button"
                data-testid="touch-auto-gas"
                onClick={handleToggleAutoGas}
                className={`px-2 py-1 rounded-md text-[10px] font-bold tracking-wide border whitespace-nowrap transition-colors ${
                  autoGas
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-300'
                    : 'bg-slate-800/90 border-white/15 text-slate-300'
                }`}
              >
                AUTO GAS {autoGas ? 'ON' : 'OFF'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.cycleCamera()}
                aria-label="Switch Camera"
                className="p-1.5 rounded-lg bg-slate-800/90 text-slate-200"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label="Toggle Audio"
                className="p-1.5 rounded-lg bg-slate-800/90 text-slate-200"
              >
                {telemetry.muted ? <VolumeX className="w-3.5 h-3.5 text-slate-400" /> : <Volume2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={togglePause}
                aria-label="Pause Race"
                className="p-1.5 rounded-lg bg-slate-800/90 text-slate-200"
              >
                {paused ? <Play className="w-3.5 h-3.5 text-amber-400" /> : <Pause className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Continuous Analog Steering Thumb-Slider (Left by default; Right in Left-Handed mode) */}
          <div
            style={{ opacity: hudOpacity }}
            className={`absolute z-20 pointer-events-auto ${
              isLandscapeMobile ? 'bottom-2.5' : 'bottom-16'
            } ${leftHanded ? 'right-3' : 'left-3'}`}
          >
            <div
              ref={steerPadRef}
              data-testid="touch-steer-pad"
              role="slider"
              aria-label="Steering Pad"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(steerUiValue * 100)}
              onPointerDown={(e) => {
                e.preventDefault();
                steerPointerIdRef.current = e.pointerId;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateSteerFromClientX(e.clientX);
              }}
              onPointerMove={(e) => {
                if (steerPointerIdRef.current !== e.pointerId) return;
                e.preventDefault();
                updateSteerFromClientX(e.clientX);
              }}
              onPointerUp={(e) => {
                if (steerPointerIdRef.current !== e.pointerId) return;
                resetSteerPad();
              }}
              onPointerCancel={(e) => {
                if (steerPointerIdRef.current !== e.pointerId) return;
                resetSteerPad();
              }}
              onLostPointerCapture={resetSteerPad}
              className={`relative rounded-2xl bg-[#09131c]/82 border border-white/20 shadow-lg touch-none select-none flex items-center justify-between px-3 overflow-hidden ${
                isLandscapeMobile ? 'w-36 h-14' : 'w-32 sm:w-40 h-15'
              }`}
            >
              <div className="absolute inset-x-3.5 top-1/2 -translate-y-1/2 h-1.5 rounded-full bg-white/10 pointer-events-none" />
              <ArrowLeft
                className={`w-4 h-4 relative z-10 transition-colors ${
                  steerUiValue < -0.1 ? 'text-cyan-300' : 'text-slate-400'
                }`}
              />
              <span className="text-[9px] font-semibold tracking-wider text-slate-500 uppercase relative z-10">
                Steer
              </span>
              <ArrowRight
                className={`w-4 h-4 relative z-10 transition-colors ${
                  steerUiValue > 0.1 ? 'text-cyan-300' : 'text-slate-400'
                }`}
              />
              <div
                style={{ left: `${50 + steerUiValue * 34}%` }}
                className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-xl bg-cyan-400/25 border-2 border-cyan-300/80 shadow-sm transition-[left] duration-75"
              />
            </div>
          </div>

          {/* Multi-Touch Action Cluster: Ergonomic Side-by-Side GAS + BOOST + Compact TUCK/BRAKE */}
          <div
            style={{ opacity: hudOpacity }}
            className={`absolute z-20 flex items-end gap-1.5 pointer-events-auto ${
              isLandscapeMobile ? 'bottom-2.5' : 'bottom-16'
            } ${leftHanded ? 'left-3 flex-row-reverse' : 'right-3'}`}
          >
            {/* Compact TUCK + BRAKE vertical pair */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                data-testid="touch-tuck-btn"
                onPointerDown={(e) => {
                  e.preventDefault();
                  tuckPointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setTuckPressed(true);
                  engineRef.current?.setTouchControl({ pitchTrim: -1 });
                }}
                onPointerUp={(e) => {
                  if (tuckPointerIdRef.current !== e.pointerId) return;
                  tuckPointerIdRef.current = null;
                  setTuckPressed(false);
                  engineRef.current?.setTouchControl({ pitchTrim: 0 });
                }}
                onPointerCancel={(e) => {
                  if (tuckPointerIdRef.current !== e.pointerId) return;
                  tuckPointerIdRef.current = null;
                  setTuckPressed(false);
                  engineRef.current?.setTouchControl({ pitchTrim: 0 });
                }}
                onLostPointerCapture={() => {
                  tuckPointerIdRef.current = null;
                  setTuckPressed(false);
                  engineRef.current?.setTouchControl({ pitchTrim: 0 });
                }}
                className={`rounded-xl border text-[10px] font-display font-bold tracking-wide touch-none select-none transition-colors ${
                  isLandscapeMobile ? 'w-[50px] h-8' : 'w-[50px] h-9'
                } ${
                  tuckPressed
                    ? 'bg-cyan-500/90 border-cyan-200 text-slate-950'
                    : 'bg-[#09131c]/82 border-white/20 text-slate-200'
                }`}
              >
                TUCK
              </button>
              <button
                type="button"
                data-testid="touch-brake-btn"
                onPointerDown={(e) => {
                  e.preventDefault();
                  brakePointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setBrakePressed(true);
                  engineRef.current?.setTouchControl({ brake: 1 });
                }}
                onPointerUp={(e) => {
                  if (brakePointerIdRef.current !== e.pointerId) return;
                  brakePointerIdRef.current = null;
                  setBrakePressed(false);
                  engineRef.current?.setTouchControl({ brake: 0 });
                }}
                onPointerCancel={(e) => {
                  if (brakePointerIdRef.current !== e.pointerId) return;
                  brakePointerIdRef.current = null;
                  setBrakePressed(false);
                  engineRef.current?.setTouchControl({ brake: 0 });
                }}
                onLostPointerCapture={() => {
                  brakePointerIdRef.current = null;
                  setBrakePressed(false);
                  engineRef.current?.setTouchControl({ brake: 0 });
                }}
                className={`rounded-xl border text-[10px] font-display font-bold tracking-wide touch-none select-none transition-colors ${
                  isLandscapeMobile ? 'w-[50px] h-9' : 'w-[50px] h-10'
                } ${
                  brakePressed
                    ? 'bg-rose-500 border-rose-200 text-white'
                    : 'bg-[#09131c]/82 border-white/20 text-rose-300'
                }`}
              >
                BRAKE
              </button>
            </div>

            {/* Dedicated Multi-Touch GAS Pedal directly beside BOOST when Auto-Gas is OFF */}
            {!autoGas && (
              <button
                type="button"
                data-testid="touch-gas-btn"
                onPointerDown={(e) => {
                  e.preventDefault();
                  gasPointerIdRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setManualGasPressed(true);
                  engineRef.current?.setTouchControl({ throttle: 1 });
                }}
                onPointerUp={(e) => {
                  if (gasPointerIdRef.current !== e.pointerId) return;
                  gasPointerIdRef.current = null;
                  setManualGasPressed(false);
                  engineRef.current?.setTouchControl({ throttle: 0 });
                }}
                onPointerCancel={(e) => {
                  if (gasPointerIdRef.current !== e.pointerId) return;
                  gasPointerIdRef.current = null;
                  setManualGasPressed(false);
                  engineRef.current?.setTouchControl({ throttle: 0 });
                }}
                onLostPointerCapture={() => {
                  gasPointerIdRef.current = null;
                  setManualGasPressed(false);
                  engineRef.current?.setTouchControl({ throttle: 0 });
                }}
                className={`rounded-2xl border-2 flex flex-col items-center justify-center gap-0.5 font-display font-extrabold tracking-wide touch-none select-none transition-colors ${
                  isLandscapeMobile ? 'w-[64px] h-[74px] text-xs' : 'w-[58px] h-[82px] text-xs'
                } ${
                  manualGasPressed
                    ? 'bg-emerald-400 border-emerald-200 text-slate-950 shadow-lg shadow-emerald-500/25'
                    : 'bg-cyan-500/85 border-cyan-300/60 text-slate-950'
                }`}
              >
                <span>GAS</span>
                <span className="text-[9px] font-bold opacity-80">HOLD</span>
              </button>
            )}

            {/* Context-Aware One-Tap / Multi-Touch BOOST & STUNT Hub */}
            {(() => {
              const canBoost = telemetry.turboLevel >= 2 && !telemetry.boostActive && !telemetry.airborne;
              const isStunt = telemetry.airborne;
              const isBoosting = telemetry.boostActive;
              const btnStyle = isStunt
                ? 'bg-cyan-400 border-cyan-200 text-slate-950 shadow-lg shadow-cyan-500/25'
                : isBoosting
                  ? 'bg-sky-400 border-sky-200 text-slate-950 shadow-lg shadow-sky-500/25'
                  : canBoost
                    ? 'bg-amber-400 border-amber-200 text-slate-950 shadow-lg shadow-amber-500/25'
                    : 'bg-[#09131c]/88 border-white/20 text-slate-300';

              const label = isStunt ? 'STUNT' : isBoosting ? 'BOOSTING' : 'BOOST';
              const sublabel = isStunt
                ? 'TAP AIR'
                : isBoosting
                  ? 'ACTIVE'
                  : canBoost
                    ? 'TAP GO'
                    : `${telemetry.turboLevel}/2 BARS`;

              return (
                <button
                  type="button"
                  data-testid="touch-boost-btn"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    boostPointerIdRef.current = e.pointerId;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setBoostPressed(true);
                    engineRef.current?.triggerTouchBoostOrStunt();
                  }}
                  onPointerUp={(e) => {
                    if (boostPointerIdRef.current !== e.pointerId) return;
                    boostPointerIdRef.current = null;
                    setBoostPressed(false);
                  }}
                  onPointerCancel={(e) => {
                    if (boostPointerIdRef.current !== e.pointerId) return;
                    boostPointerIdRef.current = null;
                    setBoostPressed(false);
                  }}
                  onLostPointerCapture={() => {
                    boostPointerIdRef.current = null;
                    setBoostPressed(false);
                  }}
                  className={`rounded-2xl border-2 flex flex-col items-center justify-between py-1.5 px-1.5 touch-none select-none transition-all ${
                    isLandscapeMobile ? 'w-[76px] h-[74px]' : 'w-[76px] h-[82px]'
                  } ${boostPressed ? 'scale-95' : ''} ${btnStyle}`}
                >
                  <Zap className="w-4 h-4 shrink-0" />
                  <div className="text-center leading-tight">
                    <div className="font-display text-xs sm:text-sm font-extrabold tracking-wide">{label}</div>
                    <div className="text-[8px] font-bold opacity-85">{sublabel}</div>
                  </div>
                  <div className="w-full grid grid-cols-5 gap-0.5 px-1">
                    {[1, 2, 3, 4, 5].map((bar) => (
                      <span
                        key={bar}
                        className={`h-1.5 rounded-xs ${
                          bar <= telemetry.turboLevel
                            ? canBoost || isBoosting || isStunt
                              ? 'bg-slate-950/80'
                              : 'bg-cyan-400'
                            : canBoost || isBoosting || isStunt
                              ? 'bg-slate-950/20'
                              : 'bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                </button>
              );
            })()}
          </div>
        </>
      )}

      {/* Pause Modal */}
      {paused && telemetry.phase !== 'finished' && (
        <div className="absolute inset-0 z-30 bg-[#09131c]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0f1e2c] border border-white/15 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">
                {isFreestyle ? 'Freestyle Paused' : 'Race Paused'}
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                {track.name} · {ENGINE_CLASS_PRESETS[engineClass].label}
                {!isFreestyle ? ` · Lap ${telemetry.lap} of ${telemetry.totalLaps}` : ' · Stunt Lagoon'}
              </p>
            </div>

            {/* Compact Keyboard & PC Controller Reference */}
            <div className="rounded-lg bg-[#09131c]/85 border border-white/10 p-3 space-y-2 text-[11px] text-slate-300">
              <div className="flex items-center justify-between text-cyan-300 font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span>PC Controller</span>
                </span>
                <span className={telemetry.gamepadConnected ? 'text-emerald-400' : 'text-slate-400'}>
                  {telemetry.gamepadConnected ? (telemetry.gamepadName ?? 'Connected') : 'Plug & Play'}
                </span>
              </div>
              <div className="text-slate-400 leading-relaxed">
                L-Stick Steer · RT / A Gas · LT / B Brake · RB / X / Y Boost &amp; Stunt · LB / L-Up Tuck · Back Camera · Start Resume
              </div>
              <div className="border-t border-white/10 pt-1.5 text-slate-400">
                <span className="text-slate-200 font-semibold">Keyboard:</span>{' '}
                {leftHanded ? 'IJKL / Arrows' : 'WASD / Arrows'} · Space Boost · Shift Tuck · C Camera
                {isFreestyle ? ' · R Recenter' : ''}
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                {isFreestyle ? 'Resume Freestyle' : 'Resume Race'}
              </button>
              {onOpenOptions && (
                <button
                  type="button"
                  onClick={onOpenOptions}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Settings className="w-4 h-4" />
                  <span>Options &amp; Controls</span>
                </button>
              )}
              {mode !== 'multiplayer' && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  {isFreestyle ? 'Reset Stunt Session' : 'Restart Course'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isFreestyle && onExitFreestyle) {
                    onExitFreestyle(telemetry.freestyleScore, telemetry.stuntsLanded);
                  } else {
                    onExit();
                  }
                }}
                className="w-full py-2.5 px-4 rounded-lg border border-white/15 hover:bg-white/5 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                {isFreestyle && telemetry.freestyleScore > 0
                  ? 'Bank Stunt Credits & Exit'
                  : 'Return to Paddock'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Podium & Results Overlay */}
      {!isFreestyle && telemetry.phase === 'finished' && (
        <div className="absolute inset-0 z-30 bg-[#09131c]/88 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#0f1e2c] border border-white/15 rounded-xl p-6 sm:p-8 space-y-5 my-auto">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <div className="text-xs font-medium text-cyan-400">
                  {track.name} · {ENGINE_CLASS_PRESETS[engineClass].label} ·{' '}
                  {mode === 'time_trial'
                    ? 'Time Trial'
                    : mode === 'tournament'
                      ? (tournamentTitle || 'Tournament Leg')
                      : mode === 'multiplayer'
                        ? 'Multiplayer GP'
                        : 'Championship Race'}
                </div>
                <h2 className="font-display text-3xl font-bold text-white mt-1 flex items-center gap-3">
                  <Flag className="w-7 h-7 text-amber-400" />
                  <span>
                    {mode === 'time_trial'
                      ? 'Run Complete'
                      : localFinish?.position === 1
                        ? '1st Place Victory'
                        : `Finished ${ORDINAL(localFinish?.position ?? 1)}`}
                  </span>
                </h2>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-400">Total Time</div>
                <div className="font-mono text-2xl font-bold text-amber-400 tabular-nums">
                  {formatRaceTime(localFinish?.totalTimeMs ?? telemetry.elapsedMs)}
                </div>
                {isNewRecord && (
                  <div className="mt-1 text-xs font-semibold text-emerald-400 flex items-center justify-end gap-1">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>New Personal Record Saved</span>
                  </div>
                )}
                {savingRecord && (
                  <div className="mt-1 text-xs text-slate-400">Saving result...</div>
                )}
              </div>
            </div>

            {/* Rewards & XP Progression Card */}
            {rewardBreakdown && (
              <div className="rounded-xl bg-gradient-to-r from-amber-500/15 via-[#09131c] to-cyan-500/15 border border-amber-400/35 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Coins className="w-5 h-5 text-amber-400" />
                    <span className="font-display text-xl font-bold text-amber-300 tabular-nums">
                      +{rewardBreakdown.totalCredits.toLocaleString()} WC
                    </span>
                    <span className="text-xs font-mono text-cyan-300 font-semibold">
                      +{rewardBreakdown.totalXp} XP
                    </span>
                    {rewardBreakdown.passMultiplier > 1 && (
                      <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-extrabold">
                        2× PRO PASS
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {rewardBreakdown.winStreak >= 2 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-500/20 border border-orange-400/40 text-orange-300 text-[11px] font-bold">
                        <Flame className="w-3 h-3" />
                        <span>{rewardBreakdown.winStreak} Win Streak</span>
                      </span>
                    )}
                    {rewardBreakdown.leveledUp && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 text-[11px] font-bold">
                        <Sparkles className="w-3 h-3" />
                        <span>LEVEL UP · Lv.{rewardBreakdown.newLevel} {rewardBreakdown.rankTitle}</span>
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300 font-mono">
                  <span>Finish +{rewardBreakdown.baseCredits}</span>
                  {rewardBreakdown.ccBonusCredits > 0 && <span>CC Class +{rewardBreakdown.ccBonusCredits}</span>}
                  {rewardBreakdown.streakBonusCredits > 0 && <span className="text-orange-300">Streak +{rewardBreakdown.streakBonusCredits}</span>}
                  {rewardBreakdown.buoyCredits > 0 && <span>Buoys +{rewardBreakdown.buoyCredits}</span>}
                  {rewardBreakdown.stuntCredits > 0 && <span>Stunts +{rewardBreakdown.stuntCredits}</span>}
                  {rewardBreakdown.recordBonusCredits > 0 && <span className="text-emerald-300">New PB +{rewardBreakdown.recordBonusCredits}</span>}
                </div>
                {rewardBreakdown.completedChallengeTitles.length > 0 && (
                  <div className="text-xs text-emerald-300 font-semibold">
                    Daily Challenge Ready to Claim: {rewardBreakdown.completedChallengeTitles.join(', ')}!
                  </div>
                )}
              </div>
            )}

            {/* Key Run Stats */}
            <div className="grid grid-cols-3 gap-4 text-sm">
              <div className="bg-[#09131c] border border-white/10 rounded-lg p-3.5">
                <div className="text-xs text-slate-400">Best Lap</div>
                <div className="font-mono text-base font-semibold text-white tabular-nums mt-1">
                  {formatRaceTime(localFinish?.bestLapMs || telemetry.bestLapMs)}
                </div>
              </div>
              <div className="bg-[#09131c] border border-white/10 rounded-lg p-3.5">
                <div className="text-xs text-slate-400">Buoys Cleared</div>
                <div className="font-mono text-base font-semibold text-white tabular-nums mt-1">
                  {localFinish?.buoysCleared ?? 0}
                </div>
              </div>
              <div className="bg-[#09131c] border border-white/10 rounded-lg p-3.5">
                <div className="text-xs text-slate-400">Wave Stunts</div>
                <div className="font-mono text-base font-semibold text-white tabular-nums mt-1">
                  {localFinish?.stuntsLanded ?? 0}
                </div>
              </div>
            </div>

            {/* Standings Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-white/10 text-xs text-slate-400">
                    <th className="py-2 pr-3 font-medium">Pos</th>
                    <th className="py-2 px-3 font-medium">Racer</th>
                    <th className="py-2 px-3 font-medium">Watercraft</th>
                    <th className="py-2 pl-3 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {telemetry.results.map((row) => (
                    <tr
                      key={row.id}
                      className={row.isLocal ? 'bg-cyan-500/10 text-white' : 'text-slate-300'}
                    >
                      <td className="py-2.5 pr-3 font-display font-bold tabular-nums">
                        {ORDINAL(row.position)}
                      </td>
                      <td className="py-2.5 px-3 font-medium">
                        {row.racerName}
                        {row.isLocal ? ' (You)' : row.isBot ? ' · AI' : ''}
                      </td>
                      <td className="py-2.5 px-3 text-slate-400">
                        {(HULL_SPECS[row.craftHull] ?? HULL_SPECS.marlin).name}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums">
                        {row.finished ? formatRaceTime(row.totalTimeMs) : 'Racing'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onExit}
                className="px-4 py-2.5 rounded-lg border border-white/15 hover:bg-white/5 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                Back to Paddock
              </button>
              <button
                type="button"
                onClick={onRematch}
                className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Race Again</span>
              </button>
              {onNextCourse && (
                <button
                  type="button"
                  onClick={onNextCourse}
                  className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors flex items-center gap-2 cursor-pointer"
                >
                  <span>Next Course</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
