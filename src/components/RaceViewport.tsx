import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronUp,
  Flag,
  Gamepad2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  ArrowLeft,
  ArrowRight,
  Zap,
} from 'lucide-react';
import { JetSkiRaceEngine } from '../game/sceneEngine';
import { buildTrackData, getTrackById } from '../game/tracks';
import {
  DIFFICULTY_PRESETS,
  formatRaceTime,
  HULL_SPECS,
  type GhostSample,
  type RaceDifficulty,
  type RaceFinishEntry,
  type RaceMode,
  type RaceTelemetry,
  type RemoteRacerPacket,
  type TrackId,
  type WatercraftConfig,
} from '../types';

interface RaceViewportProps {
  trackId: TrackId;
  mode: RaceMode;
  difficulty: RaceDifficulty;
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
  onRaceFinished: (results: RaceFinishEntry[], recordedGhost: GhostSample[]) => Promise<{ newRecord: boolean }>;
  onRematch: () => void;
  onExit: () => void;
}

const ORDINAL = (n: number) => {
  if (n === 1) return '1ST';
  if (n === 2) return '2ND';
  if (n === 3) return '3RD';
  return `${n}TH`;
};

function detectTouchLayout(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)')?.matches ?? false;
  return coarse || window.innerWidth < 768;
}

export const RaceViewport: React.FC<RaceViewportProps> = ({
  trackId,
  mode,
  difficulty,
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
  onRematch,
  onExit,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<JetSkiRaceEngine | null>(null);
  const onFinishRef = useRef(onRaceFinished);
  const onSendRef = useRef(onSendNetworkState);
  onFinishRef.current = onRaceFinished;
  onSendRef.current = onSendNetworkState;

  const track = useMemo(() => getTrackById(trackId), [trackId]);
  const trackGeom = useMemo(() => buildTrackData(track), [track]);

  const [telemetry, setTelemetry] = useState<RaceTelemetry>({
    phase: 'countdown',
    countdownValue: 3,
    elapsedMs: 0,
    currentLapMs: 0,
    bestLapMs: null,
    lap: 1,
    totalLaps: lapsOverride ?? track.laps,
    position: 1,
    totalRacers: mode === 'time_trial' ? 1 : fillBots ? 4 : 1,
    speedKnots: 0,
    speedKmh: 0,
    turboLevel: 1,
    boostActive: false,
    airborne: false,
    airTimeMs: 0,
    stuntBanner: null,
    buoyBanner: null,
    nextBuoySide: trackGeom.buoys[0]?.side ?? null,
    nextBuoyDist: 0,
    nextBuoyIndex: 0,
    wrongWay: false,
    cameraMode: 'chase',
    muted: false,
    gamepadConnected: false,
    gamepadName: null,
    minimapRacers: [],
    results: [],
  });

  const [paused, setPaused] = useState(false);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [isNewRecord, setIsNewRecord] = useState(false);
  const [savingRecord, setSavingRecord] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  // Mobile / tablet touch controls state
  const [isTouchUi, setIsTouchUi] = useState<boolean>(detectTouchLayout);
  const [autoGas, setAutoGas] = useState<boolean>(true);
  const [steerUiValue, setSteerUiValue] = useState<number>(0);
  const [tuckPressed, setTuckPressed] = useState<boolean>(false);
  const [brakePressed, setBrakePressed] = useState<boolean>(false);
  const [manualGasPressed, setManualGasPressed] = useState<boolean>(false);
  const steerPadRef = useRef<HTMLDivElement | null>(null);
  const steerPointerIdRef = useRef<number | null>(null);

  useEffect(() => {
    const updateTouchMode = () => setIsTouchUi(detectTouchLayout());
    window.addEventListener('resize', updateTouchMode);
    const mq = window.matchMedia?.('(pointer: coarse)');
    mq?.addEventListener?.('change', updateTouchMode);
    return () => {
      window.removeEventListener('resize', updateTouchMode);
      mq?.removeEventListener?.('change', updateTouchMode);
    };
  }, []);

  // Keep Auto-Gas synchronized with the engine (only active when mobile touch UI is active)
  useEffect(() => {
    engineRef.current?.setTouchControl({
      autoGas: isTouchUi && autoGas,
      ...(isTouchUi && autoGas ? { throttle: 0 } : {}),
    });
  }, [isTouchUi, autoGas]);

  const togglePause = () => {
    setPaused((prev) => {
      const next = !prev;
      engineRef.current?.setPaused(next);
      return next;
    });
  };

  const togglePauseRef = useRef(togglePause);
  togglePauseRef.current = togglePause;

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
            .then((res) => setIsNewRecord(res.newRecord))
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
      if (detectTouchLayout() && autoGas) {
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
  }, [trackId, mode, lapsOverride, retryKey]);

  const updateSteerFromClientX = (clientX: number) => {
    const el = steerPadRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const center = rect.left + rect.width * 0.5;
    const half = Math.max(1, rect.width * 0.44);
    const raw = Math.max(-1, Math.min(1, (clientX - center) / half));
    // Gentle center deadzone for straight-line stability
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

  if (webglError) {
    return (
      <div className="fixed inset-x-0 top-16 bottom-0 z-20 bg-[#09131c]/95 backdrop-blur-sm flex items-center justify-center p-6">
        <div ref={mountRef} className="hidden" />
        <div className="max-w-lg w-full bg-[#0f1e2c] border border-white/15 rounded-xl p-7 text-center space-y-4 shadow-2xl">
          <AlertTriangle className="w-10 h-10 text-amber-400 mx-auto" />
          <div>
            <div className="text-xs font-medium text-cyan-400">
              {track.name} · {mode === 'time_trial' ? 'Time Trial' : mode === 'tournament' ? 'Tournament' : 'Championship Race'}
            </div>
            <h2 className="font-display text-2xl font-bold text-white mt-1">
              3D Race Viewport Unavailable
            </h2>
          </div>
          <p className="text-sm text-slate-300 leading-relaxed">
            WebGL could not be initialized in this browser session, so the 3D water engine could not start. Enable hardware acceleration or try a WebGL2-capable browser, or continue using the menus above.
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
      <div ref={mountRef} className="w-full h-full" />

      {/* Top-Left Minimal Race Telemetry */}
      <div className="pointer-events-none fixed top-4 left-4 z-10 flex flex-col gap-2">
        <div className="bg-[#09131c]/82 border border-white/15 rounded-lg px-4 py-2.5 flex items-baseline gap-5">
          {mode !== 'time_trial' && (
            <div>
              <div className="text-[11px] font-medium text-slate-400">Position</div>
              <div className="font-display text-2xl font-bold text-amber-400 tabular-nums leading-tight">
                {ORDINAL(telemetry.position)}
                <span className="text-sm text-slate-400 font-medium"> / {telemetry.totalRacers}</span>
              </div>
            </div>
          )}
          <div>
            <div className="text-[11px] font-medium text-slate-400">Lap</div>
            <div className="font-display text-2xl font-bold text-white tabular-nums leading-tight">
              {telemetry.lap}
              <span className="text-sm text-slate-400 font-medium"> / {telemetry.totalLaps}</span>
            </div>
          </div>
          <div className="hidden sm:block pl-2 border-l border-white/10">
            <div className="text-[11px] font-medium text-slate-400">{track.name}</div>
            <div className="text-xs text-slate-300">
              {tournamentTitle ? tournamentTitle : mode === 'time_trial' ? 'Time Trial' : mode === 'multiplayer' ? 'Online GP' : 'Championship'} ·{' '}
              <span className="text-cyan-300 font-semibold">{DIFFICULTY_PRESETS[difficulty].label}</span>
            </div>
          </div>
        </div>

        {/* Next Slalom Buoy Callout (Classic Wave Race Red-Right / Yellow-Left) */}
        {telemetry.phase === 'racing' && telemetry.nextBuoySide && (
          <div className="bg-[#09131c]/82 border border-white/15 rounded-lg px-3.5 py-2 flex items-center gap-3 w-fit">
            <span
              className={`w-3.5 h-3.5 rounded-sm shrink-0 ${
                telemetry.nextBuoySide === 'right' ? 'bg-red-500' : 'bg-yellow-400'
              }`}
            />
            <div className="text-xs font-semibold text-white tracking-wide flex items-center gap-1.5">
              {telemetry.nextBuoySide === 'right' ? (
                <>
                  <span>Pass Right</span>
                  <ArrowRight className="w-3.5 h-3.5 text-red-400" />
                </>
              ) : (
                <>
                  <ArrowLeft className="w-3.5 h-3.5 text-yellow-300" />
                  <span>Pass Left</span>
                </>
              )}
              <span className="text-slate-400 font-mono tabular-nums ml-1">
                {telemetry.nextBuoyDist}m
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Top-Right Timing & Course Minimap */}
      <div className="pointer-events-none fixed top-4 right-4 z-10 flex flex-col items-end gap-2">
        <div className="bg-[#09131c]/82 border border-white/15 rounded-lg px-4 py-2.5 text-right">
          <div className="text-[11px] font-medium text-slate-400">Race Time</div>
          <div className="font-mono text-xl font-bold text-white tabular-nums leading-tight">
            {formatRaceTime(telemetry.elapsedMs)}
          </div>
          <div className="mt-1 flex items-center justify-end gap-3 text-[11px] text-slate-400 font-mono tabular-nums">
            <span>Lap {formatRaceTime(telemetry.currentLapMs)}</span>
            {personalBestMs ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-cyan-300">PB {formatRaceTime(personalBestMs)}</span>
              </>
            ) : null}
          </div>
        </div>

        {/* Live Course Minimap */}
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
              const isNext = telemetry.phase !== 'finished' && idx === telemetry.nextBuoyIndex;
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
      </div>

      {/* Center Dynamic Countdown / Buoy / Stunt / Wrong-Way Callouts */}
      <div className="pointer-events-none fixed inset-x-0 top-20 z-10 flex flex-col items-center gap-2">
        {telemetry.phase === 'countdown' && (
          <div className="mt-12 bg-[#09131c]/85 border border-amber-400/40 rounded-xl px-8 py-4 text-center">
            <div className="text-xs font-semibold text-amber-300 tracking-wider">Get Ready</div>
            <div className="font-display text-6xl font-bold text-white tabular-nums">
              {telemetry.countdownValue > 0 ? telemetry.countdownValue : 'GO!'}
            </div>
          </div>
        )}

        {telemetry.wrongWay && (
          <div className="bg-red-600/90 border border-red-300/40 rounded-lg px-5 py-2 font-display text-lg font-bold text-white tracking-wide">
            Wrong Way — Turn Around
          </div>
        )}

        {telemetry.buoyBanner && (
          <div
            className={`rounded-lg px-4 py-1.5 font-display text-sm font-bold tracking-wide border ${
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
          <div className="bg-cyan-950/90 border border-cyan-400/50 rounded-lg px-4 py-1.5 font-display text-sm font-bold text-cyan-200 tracking-wide">
            {telemetry.stuntBanner}
          </div>
        )}
      </div>

      {/* Desktop Collapsible Bottom Telemetry & Control Dock (Hidden on compact Touch UI to prevent overlap) */}
      {!isTouchUi && (
        <div
          className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center transition-transform duration-200 ${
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

            {/* Wave Race 64 Style 5-Bar Turbo Power Gauge */}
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
                  <span>LT Brake</span>
                  <span aria-hidden="true">·</span>
                  <span>RB/X Boost</span>
                </>
              ) : (
                <>
                  <span>WASD / Arrows</span>
                  <span aria-hidden="true">·</span>
                  <span>Space Boost/Stunt</span>
                  <span aria-hidden="true">·</span>
                  <span>Shift Tuck</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-slate-300">
                    <Gamepad2 className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Gamepad Ready</span>
                  </span>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Redesigned Mobile / Tablet Touch Controls Overlay (Auto-Gas + Analog Steer Slider + One-Tap Boost/Stunt) */}
      {isTouchUi && telemetry.phase !== 'finished' && (
        <>
          {/* Compact Single-Line Bottom-Center Speed & Quick Action Bar */}
          <div className="fixed bottom-3 left-1/2 -translate-x-1/2 z-20 pointer-events-auto">
            <div className="h-10 bg-[#09131c]/90 border border-white/15 rounded-xl px-3 flex items-center gap-2 whitespace-nowrap shadow-lg">
              <div className="pr-2 border-r border-white/10 flex items-baseline gap-0.5">
                <span className="font-display text-base font-bold text-white tabular-nums leading-none">
                  {telemetry.speedKnots}
                </span>
                <span className="text-[10px] font-semibold text-cyan-400">KN</span>
              </div>
              <button
                type="button"
                onClick={() => setAutoGas((v) => !v)}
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

          {/* Bottom-Left: Continuous Analog Steering Thumb-Slider */}
          <div className="fixed bottom-16 left-3 sm:left-4 z-20 pointer-events-auto">
            <div
              ref={steerPadRef}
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
              onPointerCancel={resetSteerPad}
              onLostPointerCapture={resetSteerPad}
              className="relative w-36 sm:w-44 h-16 rounded-2xl bg-[#09131c]/82 border border-white/20 shadow-lg touch-none select-none flex items-center justify-between px-3 overflow-hidden"
            >
              {/* Center track groove */}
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
              {/* Live analog thumb puck */}
              <div
                style={{ left: `${50 + steerUiValue * 34}%` }}
                className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-9 h-9 rounded-xl bg-cyan-400/25 border-2 border-cyan-300/80 shadow-sm transition-[left] duration-75"
              />
            </div>
          </div>

          {/* Bottom-Right: Right-Thumb Boost/Stunt Hub + Brake/Tuck (+ Manual Gas when Auto-Gas is OFF) */}
          <div className="fixed bottom-16 right-3 sm:right-4 z-20 flex items-end gap-2 pointer-events-auto">
            {/* Secondary stack: Wave Tuck & Brake (plus Gas pedal when Auto-Gas is disabled) */}
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setTuckPressed(true);
                  engineRef.current?.setTouchControl({ pitchTrim: -1 });
                }}
                onPointerUp={() => {
                  setTuckPressed(false);
                  engineRef.current?.setTouchControl({ pitchTrim: 0 });
                }}
                onPointerCancel={() => {
                  setTuckPressed(false);
                  engineRef.current?.setTouchControl({ pitchTrim: 0 });
                }}
                onPointerLeave={() => {
                  setTuckPressed(false);
                  engineRef.current?.setTouchControl({ pitchTrim: 0 });
                }}
                className={`w-14 h-9 rounded-xl border text-[10px] font-display font-bold tracking-wide touch-none select-none transition-colors ${
                  tuckPressed
                    ? 'bg-cyan-500/90 border-cyan-200 text-slate-950'
                    : 'bg-[#09131c]/82 border-white/20 text-slate-200'
                }`}
              >
                TUCK
              </button>
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setBrakePressed(true);
                  engineRef.current?.setTouchControl({ brake: 1 });
                }}
                onPointerUp={() => {
                  setBrakePressed(false);
                  engineRef.current?.setTouchControl({ brake: 0 });
                }}
                onPointerCancel={() => {
                  setBrakePressed(false);
                  engineRef.current?.setTouchControl({ brake: 0 });
                }}
                onPointerLeave={() => {
                  setBrakePressed(false);
                  engineRef.current?.setTouchControl({ brake: 0 });
                }}
                className={`w-14 h-10 rounded-xl border text-[10px] font-display font-bold tracking-wide touch-none select-none transition-colors ${
                  brakePressed
                    ? 'bg-rose-500 border-rose-200 text-white'
                    : 'bg-[#09131c]/82 border-white/20 text-rose-300'
                }`}
              >
                BRAKE
              </button>
              {!autoGas && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setManualGasPressed(true);
                    engineRef.current?.setTouchControl({ throttle: 1 });
                  }}
                  onPointerUp={() => {
                    setManualGasPressed(false);
                    engineRef.current?.setTouchControl({ throttle: 0 });
                  }}
                  onPointerCancel={() => {
                    setManualGasPressed(false);
                    engineRef.current?.setTouchControl({ throttle: 0 });
                  }}
                  onPointerLeave={() => {
                    setManualGasPressed(false);
                    engineRef.current?.setTouchControl({ throttle: 0 });
                  }}
                  className={`w-14 h-11 rounded-xl border text-xs font-display font-bold tracking-wide touch-none select-none transition-colors ${
                    manualGasPressed
                      ? 'bg-emerald-400 border-emerald-200 text-slate-950'
                      : 'bg-cyan-500/85 border-cyan-300/50 text-slate-950'
                  }`}
                >
                  GAS
                </button>
              )}
            </div>

            {/* Primary One-Tap Context-Aware BOOST / STUNT Button with Integrated 5-Bar Power Gauge */}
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
                ? 'TAP MID-AIR'
                : isBoosting
                  ? 'ACTIVE'
                  : canBoost
                    ? 'TAP READY'
                    : `${telemetry.turboLevel}/2 BARS`;

              return (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    engineRef.current?.triggerTouchBoostOrStunt();
                  }}
                  className={`w-[88px] h-[88px] rounded-2xl border-2 flex flex-col items-center justify-between py-2 px-1.5 touch-none select-none active:scale-95 transition-all ${btnStyle}`}
                >
                  <Zap className="w-5 h-5 shrink-0" />
                  <div className="text-center leading-tight">
                    <div className="font-display text-sm font-extrabold tracking-wide">{label}</div>
                    <div className="text-[9px] font-bold opacity-85">{sublabel}</div>
                  </div>
                  {/* Built-in 5-bar Turbo charge strip */}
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
        <div className="fixed inset-0 z-30 bg-[#09131c]/85 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0f1e2c] border border-white/15 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-white">Race Paused</h2>
              <p className="text-sm text-slate-400 mt-1">
                {track.name} · Lap {telemetry.lap} of {telemetry.totalLaps}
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
                <span className="text-slate-200 font-semibold">Keyboard:</span> WASD / Arrows · Space Boost · Shift Tuck · C Camera
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer"
              >
                Resume Race
              </button>
              {mode !== 'multiplayer' && (
                <button
                  type="button"
                  onClick={onRematch}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  Restart Course
                </button>
              )}
              <button
                type="button"
                onClick={onExit}
                className="w-full py-2.5 px-4 rounded-lg border border-white/15 hover:bg-white/5 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                Return to Paddock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Podium & Results Overlay */}
      {telemetry.phase === 'finished' && (
        <div className="fixed inset-0 z-30 bg-[#09131c]/88 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-[#0f1e2c] border border-white/15 rounded-xl p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div>
                <div className="text-xs font-medium text-cyan-400">
                  {track.name} · {mode === 'time_trial' ? 'Time Trial' : mode === 'tournament' ? (tournamentTitle || 'Tournament Leg') : mode === 'multiplayer' ? 'Multiplayer GP' : 'Championship Race'}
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
                        {HULL_SPECS[row.craftHull].name}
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
                className="px-5 py-2.5 rounded-lg border border-white/15 hover:bg-white/5 text-slate-200 font-medium text-sm transition-colors cursor-pointer"
              >
                Back to Paddock
              </button>
              <button
                type="button"
                onClick={onRematch}
                className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Race Again</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
