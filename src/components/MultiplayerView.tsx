import React, { useState } from 'react';
import { Check, ChevronDown, LogOut, Play, Plus, RefreshCw, Users, Wifi, WifiOff } from 'lucide-react';
import { CIRCUITS, getTrackById, TRACKS } from '../game/tracks';
import type { MultiplayerConnectionStatus } from '../services/multiplayerClient';
import {
  DIFFICULTY_PRESETS,
  ENGINE_CLASS_PRESETS,
  HULL_SPECS,
  type EngineClassId,
  type MultiplayerRoomSummary,
  type RaceDifficulty,
  type TrackId,
} from '../types';

interface MultiplayerViewProps {
  status: MultiplayerConnectionStatus;
  statusReason: string | null;
  clientId: string | null;
  rooms: MultiplayerRoomSummary[];
  currentRoom: MultiplayerRoomSummary | null;
  errorMsg: string | null;
  defaultDifficulty: RaceDifficulty;
  defaultEngineClass: EngineClassId;
  onRetryConnect: () => void;
  onPlaySolo: () => void;
  onCreateRoom: (params: {
    name: string;
    trackId: TrackId;
    laps: number;
    difficulty: RaceDifficulty;
    engineClass: EngineClassId;
    fillBots: boolean;
  }) => void;
  onJoinRoom: (roomId: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: (ready: boolean) => void;
  onUpdateRoomConfig: (cfg: {
    trackId?: TrackId;
    fillBots?: boolean;
    laps?: number;
    difficulty?: RaceDifficulty;
    engineClass?: EngineClassId;
  }) => void;
  onStartRoomRace: () => void;
}

const DIFFICULTIES: RaceDifficulty[] = ['rookie', 'pro', 'champion'];
const ENGINE_CLASSES: EngineClassId[] = ['50cc', '150cc', '250cc'];

export const MultiplayerView: React.FC<MultiplayerViewProps> = ({
  status,
  statusReason,
  clientId,
  rooms,
  currentRoom,
  errorMsg,
  defaultDifficulty,
  defaultEngineClass,
  onRetryConnect,
  onPlaySolo,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onUpdateRoomConfig,
  onStartRoomRace,
}) => {
  const [roomName, setRoomName] = useState('Wave Run Open Lobby');
  const [trackId, setTrackId] = useState<TrackId>('dolphin-cove');
  const [laps, setLaps] = useState(3);
  const [difficulty, setDifficulty] = useState<RaceDifficulty>(defaultDifficulty);
  const [engineClass, setEngineClass] = useState<EngineClassId>(defaultEngineClass);
  const [fillBots, setFillBots] = useState(true);

  const connected = status === 'connected';
  const isHost = currentRoom && clientId ? currentRoom.hostId === clientId : false;
  const localPlayer = currentRoom && clientId
    ? currentRoom.players.find((p) => p.clientId === clientId)
    : null;

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!connected) return;
    onCreateRoom({
      name: roomName.trim() || 'Wave Run Open GP',
      trackId,
      laps,
      difficulty,
      engineClass,
      fillBots,
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-white">Online Multiplayer</h1>
          <p className="text-sm text-slate-400 mt-1">
            Real-time WebSocket lobbies with synchronized ocean waves across every competitor.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-medium text-slate-300">
          {status === 'connected' && (
            <>
              <Wifi className="w-4 h-4 text-emerald-400" />
              <span>Lobby Server Connected</span>
            </>
          )}
          {status === 'connecting' && (
            <>
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse" />
              <span>Connecting to Lobby Server...</span>
            </>
          )}
          {status === 'reconnecting' && (
            <>
              <WifiOff className="w-4 h-4 text-amber-400" />
              <span>Reconnecting to Lobby Server...</span>
            </>
          )}
          {status === 'offline' && (
            <>
              <WifiOff className="w-4 h-4 text-red-400" />
              <span className="text-red-300">Lobby Server Offline</span>
              <button
                type="button"
                onClick={onRetryConnect}
                className="px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-100 flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </>
          )}
        </div>
      </div>

      {status === 'offline' && (
        <div className="bg-amber-950/35 border border-amber-400/35 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <div className="text-sm font-semibold text-amber-200">
              Multiplayer Lobby Server Unavailable
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {statusReason ?? 'Could not connect to the real-time WebSocket lobby server.'}{' '}
              Online rooms require the Node/Express WebSocket server (<code className="font-mono text-amber-200/90">/ws</code>) to be running. You can retry the connection or jump into a solo championship race against AI rivals.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRetryConnect}
              className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Connection</span>
            </button>
            <button
              type="button"
              onClick={onPlaySolo}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold transition-colors cursor-pointer"
            >
              Race Solo vs AI
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-950/60 border border-red-400/40 rounded-lg px-4 py-3 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {currentRoom ? (
        /* Active Room Staging Deck */
        <section className="bg-[#0f1e2c] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
            <div>
              <div className="text-xs text-cyan-400 font-medium">
                Room Code {currentRoom.roomId} · {currentRoom.status === 'lobby' ? 'Staging in Paddock' : 'Race Live'}
              </div>
              <h2 className="font-display text-2xl font-bold text-white mt-1">{currentRoom.name}</h2>
              <div className="text-xs text-slate-400 mt-1">
                {getTrackById(currentRoom.trackId).name} · {ENGINE_CLASS_PRESETS[currentRoom.engineClass ?? '150cc'].label} · {currentRoom.laps} Laps ·{' '}
                {currentRoom.fillBots ? 'AI Rivals Enabled' : 'Humans Only'}
              </div>
            </div>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="px-4 py-2 rounded-lg border border-white/15 hover:bg-white/5 text-slate-300 text-sm font-medium flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Leave Room</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Connected Racers List */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Starting Grid</span>
                <span className="font-mono tabular-nums">
                  {currentRoom.players.length} / {currentRoom.maxPlayers} Racers
                </span>
              </div>
              <div className="divide-y divide-white/10 border border-white/10 rounded-lg bg-[#09131c]">
                {currentRoom.players.map((p) => (
                  <div key={p.clientId} className="px-4 py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-sm shrink-0 border border-white/20"
                        style={{ backgroundColor: p.craft.primaryColor }}
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-white truncate">
                          {p.racerName}
                          {p.clientId === clientId ? ' (You)' : ''}
                          {p.isHost ? ' · Host' : ''}
                        </div>
                        <div className="text-xs text-slate-400">
                          {(HULL_SPECS[p.craft.hullId] ?? HULL_SPECS.marlin).name} · #{p.craft.numberPlate}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        p.ready ? 'text-emerald-400' : 'text-slate-400'
                      }`}
                    >
                      {p.ready ? 'Ready' : 'Waiting'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Host Room Settings & Launch */}
            <div className="lg:col-span-5 bg-[#09131c] border border-white/10 rounded-lg p-5 flex flex-col justify-between gap-5">
              <div className="space-y-4">
                <div className="text-xs font-medium text-slate-400">Match Configuration</div>
                <div>
                  <label htmlFor="lobby-track-select" className="block text-xs text-slate-400 mb-1.5">
                    Circuit
                  </label>
                  <div className="relative">
                    <select
                      id="lobby-track-select"
                      disabled={!isHost}
                      value={currentRoom.trackId}
                      onChange={(e) => onUpdateRoomConfig({ trackId: e.target.value as TrackId })}
                      className="w-full appearance-none pl-3 pr-10 py-2 rounded-lg bg-[#0f1e2c] border border-white/15 text-sm text-white disabled:opacity-60 focus:outline-none focus:border-cyan-400"
                    >
                      {CIRCUITS.map((c) => (
                        <optgroup key={c.id} label={c.name}>
                          {TRACKS.filter((t) => t.circuit === c.id).map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} ({t.difficulty})
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-300">Engine Class</span>
                  <div className="flex gap-1.5">
                    {ENGINE_CLASSES.map((cc) => (
                      <button
                        key={cc}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateRoomConfig({ engineClass: cc })}
                        className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                          (currentRoom.engineClass ?? '150cc') === cc
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {ENGINE_CLASS_PRESETS[cc].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-300">Difficulty</span>
                  <div className="flex gap-1.5">
                    {DIFFICULTIES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateRoomConfig({ difficulty: d })}
                        className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer disabled:opacity-60 ${
                          (currentRoom.difficulty ?? 'pro') === d
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {DIFFICULTY_PRESETS[d].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-300">Laps</span>
                  <div className="flex gap-1.5">
                    {[2, 3, 5].map((l) => (
                      <button
                        key={l}
                        type="button"
                        disabled={!isHost}
                        onClick={() => onUpdateRoomConfig({ laps: l })}
                        className={`px-3 py-1 rounded text-xs font-mono cursor-pointer disabled:opacity-60 ${
                          currentRoom.laps === l
                            ? 'bg-cyan-500 text-slate-950 font-bold'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 text-xs text-slate-300 cursor-pointer">
                  <span>Fill grid with AI Rivals</span>
                  <input
                    type="checkbox"
                    disabled={!isHost}
                    checked={currentRoom.fillBots}
                    onChange={(e) => onUpdateRoomConfig({ fillBots: e.target.checked })}
                    className="accent-cyan-500 w-4 h-4"
                  />
                </label>
              </div>

              <div className="space-y-2.5 pt-2 border-t border-white/10">
                {!isHost && localPlayer && (
                  <button
                    type="button"
                    onClick={() => onToggleReady(!localPlayer.ready)}
                    className={`w-full py-2.5 px-4 rounded-lg text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                      localPlayer.ready
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-slate-800 hover:bg-slate-700 text-white'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{localPlayer.ready ? 'Marked Ready' : 'Ready Up'}</span>
                  </button>
                )}

                {isHost ? (
                  <button
                    type="button"
                    onClick={onStartRoomRace}
                    className="w-full py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    <span>Launch Synchronized Race</span>
                  </button>
                ) : (
                  <div className="text-xs text-center text-slate-400 py-2">
                    Waiting for host to start the countdown...
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Lobby Browser + Create Room Split */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Open Lobbies Table */}
          <section className="lg:col-span-7 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-white">Active Rooms</h2>
              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {rooms.length} {rooms.length === 1 ? 'room' : 'rooms'} online
              </span>
            </div>

            {rooms.length === 0 ? (
              <div className="py-12 px-4 text-center border border-dashed border-white/10 rounded-lg space-y-2">
                <Users className="w-8 h-8 text-slate-500 mx-auto" />
                <div className="text-sm font-medium text-slate-300">No open lobbies right now</div>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Create a room on the right and share your app link with friends to race live on synchronized ocean waves.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 border border-white/10 rounded-lg bg-[#09131c]">
                {rooms.map((room) => {
                  const tr = getTrackById(room.trackId);
                  const canJoin = room.status === 'lobby' && room.players.length < room.maxPlayers;
                  return (
                    <div
                      key={room.roomId}
                      className="p-4 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-base font-bold text-white truncate">
                          {room.name}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {tr.name} · {ENGINE_CLASS_PRESETS[room.engineClass ?? '150cc'].label} · {room.laps} Laps · {room.players.length}/{room.maxPlayers} Racers ·{' '}
                          {room.status === 'lobby' ? 'Open' : 'In Progress'}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!canJoin || !connected}
                        onClick={() => onJoinRoom(room.roomId)}
                        className="px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-semibold text-xs transition-colors whitespace-nowrap cursor-pointer"
                      >
                        {canJoin ? 'Join Room' : room.status === 'lobby' ? 'Full' : 'Racing'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Host a New Room Form */}
          <section className="lg:col-span-5 bg-[#0f1e2c] border border-white/10 rounded-xl p-6">
            <h2 className="font-display text-xl font-bold text-white mb-4">Host Multiplayer Room</h2>
            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label htmlFor="mp-room-name" className="block text-xs font-medium text-slate-400 mb-1.5">
                  Room Name
                </label>
                <input
                  id="mp-room-name"
                  type="text"
                  maxLength={32}
                  value={roomName}
                  onChange={(e) => setRoomName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#09131c] border border-white/15 text-sm text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label htmlFor="mp-track-select" className="block text-xs font-medium text-slate-400 mb-1.5">
                  Starting Circuit
                </label>
                <div className="relative">
                  <select
                    id="mp-track-select"
                    value={trackId}
                    onChange={(e) => setTrackId(e.target.value as TrackId)}
                    className="w-full appearance-none pl-3 pr-10 py-2 rounded-lg bg-[#09131c] border border-white/15 text-sm text-white focus:outline-none focus:border-cyan-400"
                  >
                    {CIRCUITS.map((c) => (
                      <optgroup key={c.id} label={c.name}>
                        {TRACKS.filter((t) => t.circuit === c.id).map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} — {t.swellLabel}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-400">Engine Class</span>
                <div className="flex gap-1.5">
                  {ENGINE_CLASSES.map((cc) => (
                    <button
                      key={cc}
                      type="button"
                      onClick={() => setEngineClass(cc)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        engineClass === cc
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-[#09131c] border border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {ENGINE_CLASS_PRESETS[cc].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-400">Difficulty</span>
                <div className="flex gap-1.5">
                  {DIFFICULTIES.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        difficulty === d
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-[#09131c] border border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {DIFFICULTY_PRESETS[d].label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-slate-400">Race Length</span>
                <div className="flex gap-1.5">
                  {[2, 3, 5].map((l) => (
                    <button
                      key={l}
                      type="button"
                      onClick={() => setLaps(l)}
                      className={`px-3 py-1.5 rounded-md text-xs font-mono cursor-pointer ${
                        laps === l
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'bg-[#09131c] border border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      {l} Laps
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 pt-1 text-xs text-slate-300 cursor-pointer">
                <span>Fill empty grid slots with AI Rivals</span>
                <input
                  type="checkbox"
                  checked={fillBots}
                  onChange={(e) => setFillBots(e.target.checked)}
                  className="accent-cyan-500 w-4 h-4"
                />
              </label>

              <button
                type="submit"
                disabled={!connected}
                className="w-full py-3 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {connected
                    ? 'Create Room'
                    : status === 'offline'
                      ? 'Lobby Server Offline'
                      : 'Connecting to Lobby...'}
                </span>
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
};
