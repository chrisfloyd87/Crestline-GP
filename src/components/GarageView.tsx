import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Check, Lock, RefreshCw, RotateCcw, Shield, ShoppingBag } from 'lucide-react';
import { WatercraftShowroom } from '../game/showroomScene';
import {
  isHullUnlocked,
  isLiveryPackUnlocked,
  PRO_LIVERY_DECALS,
  PRO_LIVERY_PRIMARY_SWATCHES,
} from '../services/progression';
import {
  ADMIN_TUNING_BUDGET,
  DEFAULT_CRAFT,
  HULL_SPECS,
  TUNING_BUDGET,
  type DecalStyle,
  type HullId,
  type StoreItemId,
  type WatercraftConfig,
} from '../types';

interface GarageViewProps {
  craft: WatercraftConfig;
  racerName: string;
  signedIn: boolean;
  isAdmin?: boolean;
  ownedItems?: StoreItemId[];
  onOpenShop?: () => void;
  onSave: (racerName: string, craft: WatercraftConfig) => Promise<void>;
}

const BASE_PRIMARY_SWATCHES = ['#0ea5e9', '#ef4444', '#10b981', '#f97316', '#e2e8f0', '#1e293b'];
const ACCENT_SWATCHES = ['#f59e0b', '#06b6d4', '#f43f5e', '#84cc16', '#ffffff', '#0f172a', '#fb923c', '#38bdf8'];
const TRIM_SWATCHES = ['#f8fafc', '#0f172a', '#cbd5e1', '#fef08a', '#bae6fd'];
const DECALS: { id: DecalStyle; label: string }[] = [
  { id: 'chevron', label: 'Apex Chevron' },
  { id: 'stripe', label: 'Center Stripe' },
  { id: 'wave', label: 'Tidal Crest' },
  { id: 'carbon', label: 'Carbon Slash' },
];

export const GarageView: React.FC<GarageViewProps> = ({
  craft,
  racerName,
  signedIn,
  isAdmin = false,
  ownedItems = [],
  onOpenShop,
  onSave,
}) => {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const showroomRef = useRef<WatercraftShowroom | null>(null);

  const [draftCraft, setDraftCraft] = useState<WatercraftConfig>(craft);
  const [draftName, setDraftName] = useState(racerName);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);

  const liveryUnlocked = isLiveryPackUnlocked(ownedItems, isAdmin);

  // Sync when profile loads from Firebase
  useEffect(() => {
    setDraftCraft(craft);
    setDraftName(racerName);
  }, [craft, racerName]);

  // Mount 3D showroom once (or on manual retry), catching WebGL context failures cleanly
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    setWebglError(null);
    let showroom: WatercraftShowroom | null = null;
    try {
      showroom = new WatercraftShowroom(el, draftCraft);
      showroomRef.current = showroom;
    } catch (err) {
      showroomRef.current = null;
      const detail = err instanceof Error ? err.message : 'Unable to initialize WebGL context.';
      setWebglError(detail);
    }
    return () => {
      showroom?.dispose();
      showroomRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryKey]);

  // Live 3D mesh update when customization changes
  useEffect(() => {
    showroomRef.current?.updateCraft(draftCraft);
  }, [draftCraft]);

  const activeBudget = isAdmin ? ADMIN_TUNING_BUDGET : TUNING_BUDGET;
  const spec = HULL_SPECS[draftCraft.hullId] ?? HULL_SPECS.marlin;
  const pointsUsed = draftCraft.engineTune + draftCraft.handlingTune + draftCraft.stabilityTune;
  const pointsRemaining = Math.max(0, activeBudget - pointsUsed);

  const adjustTune = (field: 'engineTune' | 'handlingTune' | 'stabilityTune', nextVal: number) => {
    const clamped = Math.max(1, Math.min(5, nextVal));
    const current = draftCraft[field];
    const delta = clamped - current;
    if (delta > pointsRemaining) return;
    setDraftCraft((prev) => ({ ...prev, [field]: clamped }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draftName, draftCraft);
      setSavedToast(true);
      window.setTimeout(() => setSavedToast(false), 2400);
    } finally {
      setSaving(false);
    }
  };

  // Effective stat readout (base hull + tuning)
  const effectiveSpeed = Math.min(10, spec.topSpeed + (draftCraft.engineTune - 3) * 0.45);
  const effectiveHandling = Math.min(10, spec.handling + (draftCraft.handlingTune - 3) * 0.45);
  const effectiveStability = Math.min(10, spec.stability + (draftCraft.stabilityTune - 3) * 0.45);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-3xl font-bold text-white">Watercraft Garage</h1>
            {isAdmin && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-semibold">
                <Shield className="w-3.5 h-3.5" />
                <span>Admin Prototype Access · 15/15 Tuning</span>
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Drag to inspect your jet ski in 3D. Hull geometry and tuning directly alter buoyancy, carving bite, and top speed.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setDraftCraft(DEFAULT_CRAFT)}
            className="px-4 py-2 rounded-lg border border-white/15 hover:bg-white/5 text-slate-300 text-sm font-medium flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="px-5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{saving ? 'Saving...' : savedToast ? 'Saved' : signedIn ? 'Save to Cloud' : 'Save Setup'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Interactive 3D Showroom + Live Performance Readout */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#0c1b29] h-[390px] sm:h-[440px]">
            <div ref={viewportRef} className="w-full h-full" />
            {webglError ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-[#0f1e2c] via-[#0c1b29] to-[#09131c]">
                <AlertTriangle className="w-9 h-9 text-amber-400 mb-3" />
                <div className="font-display text-lg font-bold text-white">3D Showroom Preview Unavailable</div>
                <p className="text-xs text-slate-400 mt-1.5 max-w-sm leading-relaxed">
                  Your browser could not create a WebGL graphics context. You can still customize and save your watercraft setup on the right.
                </p>
                <div className="mt-2 text-[11px] font-mono text-slate-500 max-w-sm truncate">
                  {webglError}
                </div>
                <button
                  type="button"
                  onClick={() => setRetryKey((k) => k + 1)}
                  className="mt-4 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-semibold text-white flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Retry 3D Preview</span>
                </button>
              </div>
            ) : (
              <>
                <div className="pointer-events-none absolute top-4 left-4 bg-[#09131c]/82 border border-white/10 rounded-lg px-3.5 py-2">
                  <div className="font-display text-lg font-bold text-white">{spec.name}</div>
                  <div className="text-xs text-cyan-300">{spec.archetype} · #{draftCraft.numberPlate}</div>
                </div>
                <div className="pointer-events-none absolute bottom-3 right-4 text-xs text-slate-400">
                  Drag to orbit 360°
                </div>
              </>
            )}
          </div>

          {/* Performance Telemetry Bars */}
          <div className="bg-[#0f1e2c] border border-white/10 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-5">
            {[
              { label: 'Top Speed', val: effectiveSpeed, color: 'bg-amber-400' },
              { label: 'Slalom Handling', val: effectiveHandling, color: 'bg-cyan-400' },
              { label: 'Wave Stability', val: effectiveStability, color: 'bg-emerald-400' },
            ].map((bar) => (
              <div key={bar.label}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-slate-300 font-medium">{bar.label}</span>
                  <span className="font-mono text-white tabular-nums">{bar.val.toFixed(1)} / 10</span>
                </div>
                <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${bar.color} transition-all duration-200`}
                    style={{ width: `${Math.min(100, (bar.val / 10) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Customization Controls */}
        <div className="lg:col-span-5 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 space-y-6">
          {/* Racer Name & Race Number */}
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label htmlFor="racer-name-input" className="block text-xs font-medium text-slate-400 mb-1.5">
                Racer Callsign
              </label>
              <input
                id="racer-name-input"
                type="text"
                maxLength={24}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#09131c] border border-white/15 text-sm text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div>
              <label htmlFor="race-number-input" className="block text-xs font-medium text-slate-400 mb-1.5">
                Plate #
              </label>
              <input
                id="race-number-input"
                type="number"
                min={1}
                max={99}
                value={draftCraft.numberPlate}
                onChange={(e) =>
                  setDraftCraft((prev) => ({
                    ...prev,
                    numberPlate: Math.max(1, Math.min(99, Number(e.target.value) || 1)),
                  }))
                }
                className="w-full px-3 py-2 rounded-lg bg-[#09131c] border border-white/15 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          {/* Hull Class Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Hull Class</span>
              {onOpenShop && (
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="text-[11px] font-semibold text-amber-300 hover:text-amber-200 flex items-center gap-1 cursor-pointer"
                >
                  <ShoppingBag className="w-3 h-3" />
                  <span>Pro Shop</span>
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(HULL_SPECS) as HullId[]).map((hId) => {
                const h = HULL_SPECS[hId];
                const unlocked = isHullUnlocked(hId, ownedItems, isAdmin);
                const isShopLocked = hId === 'phantom' && !unlocked;
                const isAdminLocked = hId === 'apex' && !unlocked;
                const active = draftCraft.hullId === hId;
                return (
                  <button
                    key={hId}
                    type="button"
                    disabled={isAdminLocked}
                    title={
                      isAdminLocked
                        ? 'Admin Prototype Hull — verified admin account required'
                        : isShopLocked
                          ? 'Unlock Phantom Hydro R in the Pro Shop (1,200 WC or $2.49)'
                          : h.description
                    }
                    onClick={() => {
                      if (isShopLocked) {
                        onOpenShop?.();
                      } else if (unlocked) {
                        setDraftCraft((prev) => ({ ...prev, hullId: hId }));
                      }
                    }}
                    className={`p-3 rounded-lg text-left border transition-colors ${
                      isAdminLocked
                        ? 'bg-[#09131c]/60 border-white/5 text-slate-500 cursor-not-allowed opacity-70'
                        : isShopLocked
                          ? 'bg-[#09131c]/80 border-amber-400/30 text-slate-300 hover:border-amber-400/70 cursor-pointer'
                          : active
                            ? 'bg-cyan-500/15 border-cyan-400 text-white cursor-pointer'
                            : 'bg-[#09131c] border-white/10 text-slate-300 hover:border-white/25 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-sm font-bold">{h.name}</span>
                      {!unlocked ? (
                        <Lock className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                      ) : h.adminOrProUnlock ? (
                        <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      ) : null}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      {isAdminLocked
                        ? 'Admin Prototype'
                        : isShopLocked
                          ? 'Unlock · 1,200 WC / $2.49'
                          : h.archetype}
                    </div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-400">{spec.description}</p>
          </div>

          {/* Paint Swatches & Decal Style */}
          <div className="space-y-4 border-t border-white/10 pt-4">
            <div className="grid grid-cols-1 gap-3">
              <div>
                <div className="flex items-center justify-between text-xs font-medium text-slate-400 mb-2">
                  <span>Primary Hull Paint</span>
                  {!liveryUnlocked && onOpenShop && (
                    <button
                      type="button"
                      onClick={onOpenShop}
                      className="text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      Pro Neon Pack · 800 WC
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {BASE_PRIMARY_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Primary color ${hex}`}
                      onClick={() => setDraftCraft((prev) => ({ ...prev, primaryColor: hex }))}
                      className={`w-7 h-7 rounded-md border-2 transition-transform cursor-pointer ${
                        draftCraft.primaryColor === hex ? 'border-white scale-110' : 'border-white/15'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  {PRO_LIVERY_PRIMARY_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={liveryUnlocked ? `Pro Neon color ${hex}` : `Locked Pro Neon color ${hex}`}
                      title={liveryUnlocked ? 'Pro Neon Finish' : 'Unlock in Pro Neon Livery Pack (800 WC / $1.99)'}
                      onClick={() => {
                        if (liveryUnlocked) {
                          setDraftCraft((prev) => ({ ...prev, primaryColor: hex }));
                        } else {
                          onOpenShop?.();
                        }
                      }}
                      className={`relative w-7 h-7 rounded-md border-2 transition-transform flex items-center justify-center cursor-pointer ${
                        draftCraft.primaryColor === hex
                          ? 'border-white scale-110'
                          : liveryUnlocked
                            ? 'border-amber-300/60'
                            : 'border-amber-400/40 opacity-65'
                      }`}
                      style={{ backgroundColor: hex }}
                    >
                      {!liveryUnlocked && <Lock className="w-3 h-3 text-slate-950 drop-shadow" />}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Accent & Vest Color</div>
                <div className="flex flex-wrap gap-2">
                  {ACCENT_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Accent color ${hex}`}
                      onClick={() => setDraftCraft((prev) => ({ ...prev, accentColor: hex }))}
                      className={`w-7 h-7 rounded-md border-2 transition-transform cursor-pointer ${
                        draftCraft.accentColor === hex ? 'border-white scale-110' : 'border-white/15'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-400 mb-2">Lower Hull & Helmet Trim</div>
                <div className="flex flex-wrap gap-2">
                  {TRIM_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Trim color ${hex}`}
                      onClick={() => setDraftCraft((prev) => ({ ...prev, trimColor: hex }))}
                      className={`w-7 h-7 rounded-md border-2 transition-transform cursor-pointer ${
                        draftCraft.trimColor === hex ? 'border-cyan-400 scale-110' : 'border-white/15'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="text-xs font-medium text-slate-400 mb-2">Livery Decal</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#09131c] p-1 rounded-lg border border-white/10">
                {DECALS.map((d) => {
                  const isProDecal = (PRO_LIVERY_DECALS as readonly string[]).includes(d.id);
                  const locked = isProDecal && !liveryUnlocked;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        if (locked) {
                          onOpenShop?.();
                        } else {
                          setDraftCraft((prev) => ({ ...prev, decalStyle: d.id }));
                        }
                      }}
                      className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap flex items-center justify-center gap-1 cursor-pointer ${
                        draftCraft.decalStyle === d.id
                          ? 'bg-slate-800 text-white'
                          : locked
                            ? 'text-amber-300/70 hover:text-amber-200'
                            : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {locked && <Lock className="w-3 h-3 shrink-0" />}
                      <span>{d.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 10-Point Balanced Tuning Allocation */}
          <div className="space-y-3 border-t border-white/10 pt-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-400">Performance Tuning</span>
              <span className="text-xs font-mono text-cyan-300 tabular-nums">
                {pointsRemaining} pts available
              </span>
            </div>
            {(
              [
                { key: 'engineTune', label: 'Jet Pump / Engine' },
                { key: 'handlingTune', label: 'Carving Keels' },
                { key: 'stabilityTune', label: 'Wave Suspension' },
              ] as const
            ).map((row) => {
              const val = draftCraft[row.key];
              return (
                <div key={row.key} className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-200 w-32">{row.label}</span>
                  <div className="flex-1 flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => adjustTune(row.key, lvl)}
                        className={`flex-1 h-6 rounded-sm text-[11px] font-mono transition-colors cursor-pointer ${
                          lvl <= val
                            ? 'bg-cyan-500 text-slate-950 font-bold'
                            : lvl - val <= pointsRemaining
                              ? 'bg-slate-800 hover:bg-slate-700 text-slate-400'
                              : 'bg-slate-900 text-slate-600 cursor-not-allowed'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
