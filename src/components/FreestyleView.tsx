import React, { useState } from 'react';
import { Flame, Gauge, Play, Sparkles, Waves, Zap } from 'lucide-react';
import { TRACKS } from '../game/tracks';
import {
  DIFFICULTY_PRESETS,
  ENGINE_CLASS_PRESETS,
  HULL_SPECS,
  type EngineClassId,
  type RaceDifficulty,
  type TrackId,
  type WatercraftConfig,
} from '../types';

interface FreestyleViewProps {
  craft: WatercraftConfig;
  racerName: string;
  difficulty: RaceDifficulty;
  engineClass: EngineClassId;
  onChangeDifficulty: (diff: RaceDifficulty) => void;
  onChangeEngineClass: (cc: EngineClassId) => void;
  onStartFreestyle: (trackId: TrackId) => void;
  onOpenGarage: () => void;
}

const DIFFICULTY_ORDER: RaceDifficulty[] = ['rookie', 'pro', 'champion'];
const CC_ORDER: EngineClassId[] = ['50cc', '150cc', '250cc'];

export const FreestyleView: React.FC<FreestyleViewProps> = ({
  craft,
  racerName,
  difficulty,
  engineClass,
  onChangeDifficulty,
  onChangeEngineClass,
  onStartFreestyle,
  onOpenGarage,
}) => {
  const [arenaThemeId, setArenaThemeId] = useState<TrackId>('dolphin-cove');
  const selectedTrack = TRACKS.find((t) => t.id === arenaThemeId) ?? TRACKS[0];
  const ccPreset = ENGINE_CLASS_PRESETS[engineClass];
  const diffPreset = DIFFICULTY_PRESETS[difficulty];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-xs font-semibold mb-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Open-Water Stunt Arena · Zero Lap Timer</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Freestyle Stunt Lagoon</h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Roam freely across an open 10-ramp stunt arena powered by Rapier3D physics. Practice ramp launches, wave-crest air, barrel rolls, backflips, and trick combos with rapid turbo recharge and no lap pressure.
          </p>
        </div>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left Arena Visual & Trick Guide */}
        <div className="lg:col-span-7 bg-[#0f1e2c] border border-white/10 rounded-xl overflow-hidden flex flex-col">
          <div className="relative h-64 sm:h-72 overflow-hidden bg-[#0c1b29]">
            <img
              src={selectedTrack.imageUrl}
              alt={`${selectedTrack.name} Freestyle backdrop`}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#09131c]/95 via-[#09131c]/35 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-6">
              <div className="text-xs font-medium text-cyan-300 flex flex-wrap items-center gap-2">
                <span>Arena Environment: {selectedTrack.name}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedTrack.weather}</span>
                <span aria-hidden="true">·</span>
                <span>10 Jump Ramps</span>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                Stunt Park · {selectedTrack.region}
              </h2>
            </div>
          </div>

          <div className="p-6 grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-white/10">
            <div className="rounded-lg bg-[#09131c]/80 border border-white/10 p-3.5 space-y-1">
              <div className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                <Waves className="w-3.5 h-3.5" />
                <span>Wave Backflip</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Hit any ramp or wave crest and tap <strong className="text-slate-200">Space / RB / STUNT</strong> mid-air while centered.
              </p>
            </div>
            <div className="rounded-lg bg-[#09131c]/80 border border-white/10 p-3.5 space-y-1">
              <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                <span>Barrel Roll</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Hold <strong className="text-slate-200">Left or Right</strong> and tap Stunt in mid-air to spin a 360° barrel roll for +2 Turbo bars.
              </p>
            </div>
            <div className="rounded-lg bg-[#09131c]/80 border border-white/10 p-3.5 space-y-1">
              <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                <Flame className="w-3.5 h-3.5" />
                <span>Combo Chains</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Chain consecutive stunts within 7.5 seconds to multiply your Freestyle score (`2x`, `3x`, `4x+`). Press <strong className="text-slate-200">R</strong> to recenter.
              </p>
            </div>
          </div>
        </div>

        {/* Right Freestyle Launch Panel */}
        <div className="lg:col-span-5 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400">Active Watercraft</div>
                <div className="font-display text-lg font-bold text-white">
                  {HULL_SPECS[craft.hullId].name}
                  <span className="text-xs text-slate-400 font-sans ml-2">#{craft.numberPlate} · {racerName}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGarage}
                className="text-xs font-semibold text-cyan-400 hover:text-cyan-300 cursor-pointer"
              >
                Garage
              </button>
            </div>

            {/* Engine CC Class Selector */}
            <div className="border-t border-white/10 pt-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  <span>Engine Class</span>
                </span>
                <span className="text-[11px] text-slate-400">{ccPreset.tagline}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-[#09131c] p-1 rounded-lg border border-white/10">
                {CC_ORDER.map((cc) => {
                  const active = engineClass === cc;
                  return (
                    <button
                      key={cc}
                      type="button"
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
                      {cc}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Swell Intensity Selector */}
            <div className="border-t border-white/10 pt-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-300 flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Wave Swell Intensity</span>
                </span>
                <span className="text-[11px] text-slate-400">{diffPreset.label} Swells</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 bg-[#09131c] p-1 rounded-lg border border-white/10">
                {DIFFICULTY_ORDER.map((id) => {
                  const p = DIFFICULTY_PRESETS[id];
                  const active = difficulty === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeDifficulty(id)}
                      className={`py-1.5 px-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Water / Sky Theme Picker */}
            <div className="border-t border-white/10 pt-4 space-y-2">
              <label htmlFor="freestyle-theme-select" className="block text-xs font-medium text-slate-300">
                Arena Water &amp; Sky Theme
              </label>
              <select
                id="freestyle-theme-select"
                value={arenaThemeId}
                onChange={(e) => setArenaThemeId(e.target.value as TrackId)}
                className="w-full rounded-lg bg-[#09131c] border border-white/15 pl-3.5 pr-9 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
              >
                {TRACKS.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    {tr.name} — {tr.weather}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onStartFreestyle(arenaThemeId)}
            className="w-full py-3.5 px-5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Launch Freestyle Arena ({engineClass})</span>
          </button>
        </div>
      </section>
    </div>
  );
};
