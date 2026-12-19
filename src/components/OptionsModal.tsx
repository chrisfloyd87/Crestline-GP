import React, { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Gamepad2,
  Monitor,
  RotateCcw,
  Shield,
  Sliders,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  DEFAULT_PLAYER_OPTIONS,
  type AdminRoleStatus,
  type ControlScheme,
  type GraphicsQuality,
  type PlayerOptions,
} from '../types';
import {
  adminCloseRoom,
  adminSetAnnouncement,
  fetchAdminServerStatus,
  type AdminServerStatus,
} from '../services/adminService';

interface OptionsModalProps {
  open: boolean;
  options: PlayerOptions;
  onChange: (next: PlayerOptions) => void;
  onClose: () => void;
  adminStatus: AdminRoleStatus;
  user: User | null;
}

export const OptionsModal: React.FC<OptionsModalProps> = ({
  open,
  options,
  onChange,
  onClose,
  adminStatus,
  user,
}) => {
  const [section, setSection] = useState<'controls' | 'display' | 'audio' | 'admin'>('controls');
  const [adminServer, setAdminServer] = useState<AdminServerStatus | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [announcementSaved, setAnnouncementSaved] = useState(false);

  const isVerifiedAdmin = Boolean(adminStatus.isAdmin && adminStatus.verifiedByServer && user);

  useEffect(() => {
    if (!open || section !== 'admin' || !isVerifiedAdmin || !user) return;
    setAdminLoading(true);
    setAdminError(null);
    void fetchAdminServerStatus(user)
      .then((st) => {
        setAdminServer(st);
        setAnnouncementDraft(st.announcement ?? '');
      })
      .catch((err) => {
        setAdminError(err instanceof Error ? err.message : 'Unable to reach admin API.');
      })
      .finally(() => setAdminLoading(false));
  }, [open, section, isVerifiedAdmin, user]);

  if (!open) return null;

  const update = (patch: Partial<PlayerOptions>) => {
    onChange({ ...options, ...patch });
  };

  const handleCloseRoom = async (roomId: string) => {
    if (!user) return;
    try {
      await adminCloseRoom(user, roomId);
      const st = await fetchAdminServerStatus(user);
      setAdminServer(st);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to close room.');
    }
  };

  const handleSaveAnnouncement = async () => {
    if (!user) return;
    setAdminError(null);
    try {
      await adminSetAnnouncement(user, announcementDraft);
      const st = await fetchAdminServerStatus(user);
      setAdminServer(st);
      setAnnouncementSaved(true);
      window.setTimeout(() => setAnnouncementSaved(false), 2000);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Failed to broadcast announcement.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#09131c]/88 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Player Options"
    >
      <div className="w-full max-w-2xl bg-[#0f1e2c] border border-white/15 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-xl font-bold text-white leading-tight">
                Wave Run GP Options
              </h2>
              <p className="text-xs text-slate-400">
                Customize controls, HUD, audio mix, and graphics quality
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Options"
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-4 flex flex-wrap items-center gap-1.5 border-b border-white/10 pb-3">
          {(
            [
              { id: 'controls', label: 'Controls', icon: Gamepad2 },
              { id: 'display', label: 'HUD & Graphics', icon: Monitor },
              { id: 'audio', label: 'Audio', icon: Volume2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                section === id
                  ? 'bg-cyan-500 text-slate-950'
                  : 'bg-[#09131c] text-slate-300 hover:text-white border border-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}

          {isVerifiedAdmin && (
            <button
              type="button"
              onClick={() => setSection('admin')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                section === 'admin'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 border border-amber-400/40'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin Controls</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[65vh] overflow-y-auto">
          {section === 'controls' && (
            <>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Control Scheme</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'standard', label: 'Standard', desc: 'WASD / Arrows · Right Boost' },
                      { id: 'left-handed', label: 'Left-Handed', desc: 'IJKL + Swapped Touch' },
                      { id: 'gamepad', label: 'Gamepad Focus', desc: 'Xbox / PlayStation HUD' },
                    ] as { id: ControlScheme; label: string; desc: string }[]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => update({ controlScheme: item.id })}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        options.controlScheme === item.id
                          ? 'bg-cyan-500/15 border-cyan-400 text-white'
                          : 'bg-[#09131c] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{item.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{item.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#09131c] border border-white/10">
                <div>
                  <div className="text-xs font-semibold text-white">Mobile Auto-Gas</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    Automatically holds throttle on touch screens so your right thumb can trigger Boost &amp; Stunts effortlessly.
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={options.autoGas}
                  onClick={() => update({ autoGas: !options.autoGas })}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border transition-colors shrink-0 cursor-pointer ${
                    options.autoGas
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : 'bg-slate-800 border-white/15 text-slate-400'
                  }`}
                >
                  {options.autoGas ? 'ON' : 'OFF'}
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Steering Sensitivity</span>
                  <span className="font-mono text-cyan-300">{options.steeringSensitivity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.8}
                  step={0.05}
                  value={options.steeringSensitivity}
                  onChange={(e) => update({ steeringSensitivity: Number(e.target.value) })}
                  aria-label="Steering Sensitivity"
                  className="w-full accent-cyan-400"
                />
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>0.50x Calm</span>
                  <span>1.00x Default</span>
                  <span>1.80x Razor</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Default Camera View</div>
                <div className="grid grid-cols-3 gap-2">
                  {(['chase', 'action', 'cockpit'] as const).map((cam) => (
                    <button
                      key={cam}
                      type="button"
                      onClick={() => update({ defaultCamera: cam })}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold capitalize transition-colors cursor-pointer ${
                        options.defaultCamera === cam
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                          : 'bg-[#09131c] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {cam}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {section === 'display' && (
            <>
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">Graphics Quality (Capped at 2× DPR)</div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'low', label: 'Low', desc: '1.0× DPR · Fastest FPS' },
                      { id: 'medium', label: 'Medium', desc: '1.5× DPR · Balanced' },
                      { id: 'high', label: 'High', desc: 'Up to 2.0× DPR · Full FX' },
                    ] as { id: GraphicsQuality; label: string; desc: string }[]
                  ).map((q) => (
                    <button
                      key={q.id}
                      type="button"
                      onClick={() => update({ graphicsQuality: q.id })}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        options.graphicsQuality === q.id
                          ? 'bg-cyan-500/15 border-cyan-400 text-white'
                          : 'bg-[#09131c] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-bold">{q.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{q.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-200">HUD Scale</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { val: 0.85, label: 'Compact (85%)' },
                    { val: 1.0, label: 'Standard (100%)' },
                    { val: 1.15, label: 'Large (115%)' },
                  ].map((s) => (
                    <button
                      key={s.val}
                      type="button"
                      onClick={() => update({ hudScale: s.val })}
                      className={`py-2 px-3 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                        Math.abs(options.hudScale - s.val) < 0.01
                          ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                          : 'bg-[#09131c] border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">HUD Opacity</span>
                  <span className="font-mono text-cyan-300">{Math.round(options.hudOpacity * 100)}%</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1.0}
                  step={0.05}
                  value={options.hudOpacity}
                  onChange={(e) => update({ hudOpacity: Number(e.target.value) })}
                  aria-label="HUD Opacity"
                  className="w-full accent-cyan-400"
                />
              </div>
            </>
          )}

          {section === 'audio' && (
            <div className="space-y-5">
              {(
                [
                  { key: 'masterVolume', label: 'Master Volume' },
                  { key: 'sfxVolume', label: 'Engine, Water & Buoy SFX Volume' },
                  { key: 'musicVolume', label: 'Synthwave Soundtrack Volume' },
                ] as const
              ).map(({ key, label }) => (
                <div key={key} className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">{label}</span>
                    <span className="font-mono text-cyan-300">{Math.round(options[key] * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={options[key]}
                    onChange={(e) => update({ [key]: Number(e.target.value) })}
                    aria-label={label}
                    className="w-full accent-cyan-400"
                  />
                </div>
              ))}
            </div>
          )}

          {section === 'admin' && isVerifiedAdmin && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-400/35 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <Shield className="w-4 h-4" />
                    <span>Server-Verified Administrator</span>
                  </div>
                  <div className="text-xs text-slate-300 mt-0.5">{adminStatus.email}</div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {adminStatus.unlocks.map((u) => (
                    <span
                      key={u}
                      className="px-2 py-0.5 rounded bg-[#09131c] border border-amber-400/30 text-[10px] font-mono text-amber-200"
                    >
                      {u}
                    </span>
                  ))}
                </div>
              </div>

              {adminError && (
                <div className="p-3 rounded-lg bg-red-950/60 border border-red-400/30 text-xs text-red-200">
                  {adminError}
                </div>
              )}

              {/* Server Broadcast Announcement */}
              <div className="space-y-2">
                <label htmlFor="admin-announcement" className="block text-xs font-semibold text-slate-200">
                  Global Paddock Announcement Banner
                </label>
                <div className="flex gap-2">
                  <input
                    id="admin-announcement"
                    type="text"
                    maxLength={140}
                    value={announcementDraft}
                    onChange={(e) => setAnnouncementDraft(e.target.value)}
                    placeholder="Leave blank to clear announcement..."
                    className="flex-1 rounded-lg bg-[#09131c] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveAnnouncement()}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    {announcementSaved && <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{announcementSaved ? 'Sent' : 'Broadcast'}</span>
                  </button>
                </div>
              </div>

              {/* Active Server Rooms Moderation */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Live Lobby Server Status</span>
                  {adminServer && (
                    <span className="text-slate-400 font-mono">
                      {adminServer.connectedPlayers} online · {adminServer.activeRooms.length} rooms · {adminServer.uptimeSec}s uptime
                    </span>
                  )}
                </div>
                {adminLoading ? (
                  <div className="text-xs text-slate-400 py-4 text-center">Loading server telemetry...</div>
                ) : !adminServer || adminServer.activeRooms.length === 0 ? (
                  <div className="text-xs text-slate-400 py-4 text-center rounded-lg border border-dashed border-white/10">
                    No active multiplayer rooms right now.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {adminServer.activeRooms.map((room) => (
                      <div
                        key={room.roomId}
                        className="p-3 rounded-lg bg-[#09131c] border border-white/10 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{room.name}</div>
                          <div className="text-[11px] text-slate-400">
                            {room.trackId} · {room.engineClass ?? '150cc'} · {room.players.length}/{room.maxPlayers} players
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCloseRoom(room.roomId)}
                          className="px-2.5 py-1.5 rounded-md bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Close</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-between gap-3 bg-[#0c1824]">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_PLAYER_OPTIONS)}
            className="px-3.5 py-2 rounded-lg border border-white/15 hover:bg-white/5 text-slate-300 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
