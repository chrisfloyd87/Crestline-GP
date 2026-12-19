import React, { useState } from 'react';
import {
  Check,
  Coins,
  Crown,
  Flame,
  Gift,
  Lock,
  Shield,
  ShoppingBag,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import {
  computeLevelFromXp,
  getRankTitle,
  hasAllAccessPass,
  isItemOwned,
  STORE_CATALOG,
} from '../services/progression';
import type { PlayerProgression, StoreCatalogItem, StoreItemId } from '../types';

interface ShopViewProps {
  progression: PlayerProgression;
  isAdmin: boolean;
  onBuyWithCredits: (itemId: StoreItemId) => { ok: boolean; error?: string };
  onBuyWithUsd: (itemId: StoreItemId) => Promise<{ ok: boolean; message: string }>;
  onClaimChallenge: (challengeId: string) => void;
}

export const ShopView: React.FC<ShopViewProps> = ({
  progression,
  isAdmin,
  onBuyWithCredits,
  onBuyWithUsd,
  onClaimChallenge,
}) => {
  const [busyId, setBusyId] = useState<StoreItemId | null>(null);
  const [toast, setToast] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);

  const levelInfo = computeLevelFromXp(progression.xp);
  const rankTitle = getRankTitle(levelInfo.level);
  const hasPass = hasAllAccessPass(progression.ownedItems, isAdmin);

  const showToast = (text: string, kind: 'ok' | 'err') => {
    setToast({ text, kind });
    window.setTimeout(() => setToast(null), 4200);
  };

  const handleCreditsBuy = (item: StoreCatalogItem) => {
    const res = onBuyWithCredits(item.id);
    if (res.ok) {
      showToast(`Unlocked ${item.name} using Wave Credits!`, 'ok');
    } else {
      showToast(res.error ?? 'Could not complete unlock.', 'err');
    }
  };

  const handleUsdBuy = async (item: StoreCatalogItem) => {
    setBusyId(item.id);
    try {
      const res = await onBuyWithUsd(item.id);
      showToast(res.message, res.ok ? 'ok' : 'err');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout failed.', 'err');
    } finally {
      setBusyId(null);
    }
  };

  const featuredBundle = STORE_CATALOG.find((i) => i.id === 'pack-all-access')!;
  const contentItems = STORE_CATALOG.filter(
    (i) => i.category === 'circuit' || i.category === 'watercraft' || i.category === 'cosmetic'
  );
  const creditPacks = STORE_CATALOG.filter((i) => i.category === 'credits');

  return (
    <div className="space-y-8">
      {/* Header & Paddock Balance Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-xs font-semibold mb-2">
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>Wave Run Pro Shop · Earn or Unlock Instantly</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-white">Pro Shop &amp; Circuit Passes</h1>
          <p className="text-sm text-slate-400 mt-1 max-w-2xl">
            Earn Wave Credits by winning races, chaining slalom buoys, landing Freestyle stunts, and completing daily missions — or unlock circuits and pro gear instantly.
          </p>
        </div>

        {/* Live Driver Wallet & XP Summary */}
        <div className="bg-[#0f1e2c] border border-white/15 rounded-xl px-5 py-3.5 flex flex-wrap items-center gap-5">
          <div>
            <div className="text-[11px] text-slate-400">Wave Credits</div>
            <div
              data-testid="shop-credits-balance"
              className="font-mono text-2xl font-bold text-amber-400 tabular-nums flex items-center gap-1.5"
            >
              <Coins className="w-5 h-5 text-amber-400" />
              <span>{progression.credits.toLocaleString()} WC</span>
            </div>
          </div>
          <div className="pl-5 border-l border-white/10 min-w-[140px]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">
                Lv.{levelInfo.level} · {rankTitle}
              </span>
              {progression.winStreak > 0 && (
                <span className="inline-flex items-center gap-0.5 text-amber-300 font-bold">
                  <Flame className="w-3.5 h-3.5" />
                  {progression.winStreak}
                </span>
              )}
            </div>
            <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-amber-400 transition-all duration-300"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>
            <div className="mt-1 text-[10px] font-mono text-slate-400 tabular-nums">
              {levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP
            </div>
          </div>
        </div>
      </div>

      {isAdmin && (
        <div className="bg-amber-500/12 border border-amber-400/35 rounded-xl px-4 py-3 flex items-center gap-2.5 text-xs text-amber-200">
          <Shield className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>Verified Admin Account:</strong> All circuits, watercraft, liveries, and permanent 2× credit boosts are automatically unlocked.
          </span>
        </div>
      )}

      {toast && (
        <div
          role="status"
          data-testid="shop-toast"
          className={`rounded-xl px-4 py-3 text-sm font-medium border flex items-center gap-2.5 ${
            toast.kind === 'ok'
              ? 'bg-emerald-950/75 border-emerald-400/45 text-emerald-200'
              : 'bg-red-950/75 border-red-400/45 text-red-200'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Featured All-Access Pro Pass Hero */}
      <section className="relative rounded-2xl overflow-hidden border border-amber-400/40 bg-gradient-to-br from-[#162738] via-[#0f1e2c] to-[#0a1520] p-6 sm:p-8 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[11px] font-extrabold tracking-wide">
                <Crown className="w-3.5 h-3.5" />
                <span>{featuredBundle.badge}</span>
              </span>
              <span className="text-xs font-semibold text-cyan-300">
                Permanent 2× Wave Credits &amp; XP Multiplier
              </span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {featuredBundle.name}
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">{featuredBundle.description}</p>
            <div className="flex flex-wrap gap-2 pt-1 text-xs text-slate-200">
              <span className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10">
                All 11 Courses (Circuits 1–3)
              </span>
              <span className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10">
                Phantom Hydro R Hull
              </span>
              <span className="px-2.5 py-1 rounded-md bg-white/5 border border-white/10">
                Pro Neon Liveries
              </span>
              <span className="px-2.5 py-1 rounded-md bg-amber-500/15 border border-amber-400/30 text-amber-300 font-semibold">
                +2,500 Bonus WC
              </span>
            </div>
          </div>

          <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-2">
            {hasPass ? (
              <div className="px-5 py-3 rounded-xl bg-emerald-500/20 border border-emerald-400/45 text-emerald-300 font-semibold text-sm flex items-center justify-center gap-2">
                <Check className="w-4 h-4" />
                <span>{isAdmin ? 'Unlocked (Admin)' : 'All-Access Pass Active'}</span>
              </div>
            ) : (
              <button
                type="button"
                data-testid="buy-usd-pack-all-access"
                disabled={busyId === featuredBundle.id}
                onClick={() => void handleUsdBuy(featuredBundle)}
                className="px-6 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-display font-bold text-base flex items-center justify-center gap-2 transition-colors shadow-lg shadow-amber-500/20 cursor-pointer"
              >
                <Crown className="w-5 h-5" />
                <span>
                  {busyId === featuredBundle.id
                    ? 'Processing...'
                    : `Unlock All-Access · $${featuredBundle.priceUsd.toFixed(2)}`}
                </span>
              </button>
            )}
            <span className="text-[11px] text-slate-400 text-center sm:text-right">
              One-time lifetime unlock · Save over 45% vs individual packs
            </span>
          </div>
        </div>
      </section>

      {/* Circuits, Watercraft & Pro Cosmetics Grid */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-2xl font-bold text-white">Circuits, Watercraft &amp; Liveries</h2>
          <span className="text-xs text-slate-400">
            Unlock every item by earning Wave Credits in-game or via instant purchase
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {contentItems.map((item) => {
            const owned = isItemOwned(item.id, progression.ownedItems, isAdmin);
            const canAfford = item.priceCredits !== null && progression.credits >= item.priceCredits;
            return (
              <div
                key={item.id}
                data-testid={`shop-card-${item.id}`}
                className={`rounded-xl border p-5 flex flex-col justify-between gap-4 transition-colors ${
                  owned
                    ? 'bg-[#0c1b29] border-emerald-400/35'
                    : 'bg-[#0f1e2c] border-white/10 hover:border-cyan-400/35'
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-cyan-400">
                      {item.category}
                    </span>
                    {owned ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-semibold">
                        <Check className="w-3 h-3" />
                        <span>Owned</span>
                      </span>
                    ) : item.badge ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[11px] font-semibold">
                        {item.badge}
                      </span>
                    ) : null}
                  </div>
                  <h3 className="font-display text-xl font-bold text-white">{item.name}</h3>
                  <p className="text-xs text-cyan-200/90 font-medium">{item.tagline}</p>
                  <p className="text-xs text-slate-400 leading-relaxed">{item.description}</p>
                </div>

                {owned ? (
                  <div className="pt-3 border-t border-white/10 text-xs text-emerald-300 font-medium flex items-center gap-1.5">
                    <Check className="w-4 h-4" />
                    <span>Available across Tracks, Garage &amp; Freestyle</span>
                  </div>
                ) : (
                  <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {item.priceCredits !== null && (
                      <button
                        type="button"
                        data-testid={`buy-wc-${item.id}`}
                        disabled={!canAfford}
                        onClick={() => handleCreditsBuy(item)}
                        className={`py-2.5 px-3.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                          canAfford
                            ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 cursor-pointer'
                            : 'bg-slate-800/80 border border-white/10 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        {canAfford ? <Coins className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        <span>{item.priceCredits.toLocaleString()} WC</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`buy-usd-${item.id}`}
                      disabled={busyId === item.id}
                      onClick={() => void handleUsdBuy(item)}
                      className="py-2.5 px-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>
                        {busyId === item.id ? 'Processing...' : `Unlock · $${item.priceUsd.toFixed(2)}`}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom Split: Wave Credit Packs + Daily Challenges */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Daily Challenges (Earn Free Credits!) */}
        <section className="lg:col-span-7 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-400" />
                <span>Daily Paddock Challenges</span>
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Fresh objectives every day — complete races and stunts to earn free Wave Credits &amp; XP.
              </p>
            </div>
            <span className="text-[11px] font-mono text-slate-400">{progression.dailyDateKey}</span>
          </div>

          <div className="space-y-3">
            {progression.dailyChallenges.map((c) => {
              const pct = Math.min(100, Math.round((c.progress / c.target) * 100));
              const readyToClaim = !c.claimed && c.progress >= c.target;
              return (
                <div
                  key={c.id}
                  className="rounded-lg bg-[#09131c] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="space-y-1.5 flex-1 min-w-[200px]">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-white">{c.title}</span>
                      <span className="text-xs font-mono text-cyan-300 tabular-nums">
                        {c.progress.toLocaleString()} / {c.target.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">{c.description}</p>
                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          c.claimed ? 'bg-emerald-400' : readyToClaim ? 'bg-amber-400' : 'bg-cyan-400'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="shrink-0">
                    {c.claimed ? (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 text-xs font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        <span>Claimed</span>
                      </span>
                    ) : readyToClaim ? (
                      <button
                        type="button"
                        onClick={() => onClaimChallenge(c.id)}
                        className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Gift className="w-3.5 h-3.5" />
                        <span>Claim +{c.rewardCredits} WC</span>
                      </button>
                    ) : (
                      <div className="text-right">
                        <div className="text-xs font-mono font-bold text-amber-300">
                          +{c.rewardCredits} WC
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">+{c.rewardXp} XP</div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Wave Credit Packs */}
        <section className="lg:col-span-5 bg-[#0f1e2c] border border-white/10 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
              <Coins className="w-5 h-5 text-amber-400" />
              <span>Wave Credit Packs</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Top up your paddock wallet for immediate unlocks.
            </p>
          </div>

          <div className="space-y-3">
            {creditPacks.map((pack) => (
              <div
                key={pack.id}
                className="rounded-lg bg-[#09131c] border border-white/10 p-4 flex items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-display text-base font-bold text-white">{pack.name}</span>
                    {pack.badge && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">
                        {pack.badge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">{pack.tagline}</p>
                </div>
                <button
                  type="button"
                  data-testid={`buy-usd-${pack.id}`}
                  disabled={busyId === pack.id}
                  onClick={() => void handleUsdBuy(pack)}
                  className="shrink-0 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold text-xs transition-colors cursor-pointer"
                >
                  {busyId === pack.id ? '...' : `$${pack.priceUsd.toFixed(2)}`}
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
