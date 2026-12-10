import React, { useState } from 'react';
import { X, Check, Crown, Gift, Trophy, ShoppingBag, Sparkles } from 'lucide-react';
import { PAINT_SKINS, TRAIL_STYLES } from '../config/aircraft';
import { getDailySeedString } from '../config/modes';
import {
  DAILY_STREAK_REWARDS,
  SEASON_PASS_TIERS,
  SHOP_BUNDLES,
  ShopBundle,
} from '../config/progression';
import { SaveData } from '../services/saveService';

interface ShopPassModalProps {
  save: SaveData;
  onClose: () => void;
  onPurchaseBundle: (bundle: ShopBundle) => void;
  onBuySkin: (skinId: string) => void;
  onBuyTrail: (trailId: string) => void;
  onClaimSeasonTier: (tier: number, track: 'free' | 'premium') => void;
  onClaimDailyStreak: () => void;
  onLaunchDaily: () => void;
  onUiClick: () => void;
}

export const ShopPassModal: React.FC<ShopPassModalProps> = ({
  save,
  onClose,
  onPurchaseBundle,
  onBuySkin,
  onBuyTrail,
  onClaimSeasonTier,
  onClaimDailyStreak,
  onLaunchDaily,
  onUiClick,
}) => {
  const [tab, setTab] = useState<'shop' | 'pass' | 'daily'>('shop');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const flashStatus = (msg: string) => {
    setStatusMsg(msg);
    window.setTimeout(() => setStatusMsg(null), 3200);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030712]/78"
      role="dialog"
      aria-modal="true"
      aria-label="Shop, Season Pass, and Daily Rewards"
    >
      <div className="glass-panel-strong rounded-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-6 py-4 border-b border-slate-800">
          <div className="flex items-center gap-4">
            <h2 className="font-display font-bold text-lg tracking-wider text-white">
              SKYDRIFT HANGAR STORE
            </h2>
            <span className="text-xs font-hud text-amber-300">
              {save.skybits} SKYBITS
            </span>
          </div>
          <button
            type="button"
            aria-label="Close Shop"
            onClick={() => {
              onUiClick();
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between gap-3 px-6 py-3 border-b border-slate-800/80 bg-slate-950/40">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onUiClick();
                setTab('shop');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'shop' ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : 'text-slate-400 hover:text-white'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              Cosmetic Shop
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                setTab('pass');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'pass' ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Crown className="w-3.5 h-3.5" />
              Season Pass
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                setTab('daily');
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'daily' ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              Daily Streak & Board
            </button>
          </div>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            100% Cosmetic Only · Never Pay-to-Win
          </span>
        </div>

        {statusMsg && (
          <div className="mx-6 mt-3 px-3.5 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-xs font-medium">
            {statusMsg}
          </div>
        )}

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1">
          {tab === 'shop' && (
            <div className="flex flex-col gap-6">
              <div>
                <h3 className="text-xs font-display font-semibold tracking-wider text-cyan-300 uppercase mb-3">
                  Featured Cosmetic Bundles
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                  {SHOP_BUNDLES.map((b) => {
                    const ownedPass = b.rewards.premiumPass && save.premiumPassOwned;
                    const ownedAllSkins = (b.rewards.skins ?? []).every((s) => save.unlockedSkins.includes(s));
                    const ownedAllTrails = (b.rewards.trails ?? []).every((t) => save.unlockedTrails.includes(t));
                    const alreadyOwned = b.rewards.premiumPass
                      ? ownedPass
                      : ownedAllSkins && ownedAllTrails;
                    const canAfford = !b.skybitsCost || save.skybits >= b.skybitsCost;

                    return (
                      <div
                        key={b.id}
                        className="rounded-xl bg-slate-900/70 border border-slate-700/70 p-4 flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="text-sm font-display font-bold text-white">{b.name}</div>
                          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{b.description}</p>
                        </div>
                        <button
                          type="button"
                          disabled={alreadyOwned || !canAfford}
                          onClick={() => {
                            onUiClick();
                            onPurchaseBundle(b);
                            flashStatus(`Unlocked ${b.name}!`);
                          }}
                          className={`w-full py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                            alreadyOwned
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 cursor-default'
                              : canAfford
                              ? 'btn-amber'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {alreadyOwned ? 'Owned' : b.priceLabel}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-display font-semibold tracking-wider text-cyan-300 uppercase mb-2.5">
                    Aircraft Paint Liveries
                  </h3>
                  <div className="flex flex-col gap-2">
                    {PAINT_SKINS.filter((s) => s.cost > 0).map((skin) => {
                      const owned = save.unlockedSkins.includes(skin.id);
                      const canAfford = save.skybits >= skin.cost;
                      return (
                        <div
                          key={skin.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-900/60 border border-slate-800"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-5 h-5 rounded-full border border-white/25"
                              style={{ background: skin.accent }}
                            />
                            <span className="text-xs font-semibold text-white">{skin.name}</span>
                          </div>
                          <button
                            type="button"
                            disabled={owned || !canAfford}
                            onClick={() => {
                              onUiClick();
                              onBuySkin(skin.id);
                              flashStatus(`Purchased & equipped ${skin.name}!`);
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-hud cursor-pointer ${
                              owned
                                ? 'text-emerald-300'
                                : canAfford
                                ? 'btn-cyan'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {owned ? 'OWNED' : `${skin.cost} SB`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-display font-semibold tracking-wider text-amber-300 uppercase mb-2.5">
                    Smoke & Vapor Trails
                  </h3>
                  <div className="flex flex-col gap-2">
                    {TRAIL_STYLES.filter((t) => t.cost > 0).map((trail) => {
                      const owned = save.unlockedTrails.includes(trail.id);
                      const canAfford = save.skybits >= trail.cost;
                      return (
                        <div
                          key={trail.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-900/60 border border-slate-800"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className="w-5 h-5 rounded-full border border-white/25"
                              style={{ background: trail.color }}
                            />
                            <span className="text-xs font-semibold text-white">{trail.name}</span>
                          </div>
                          <button
                            type="button"
                            disabled={owned || !canAfford}
                            onClick={() => {
                              onUiClick();
                              onBuyTrail(trail.id);
                              flashStatus(`Purchased & equipped ${trail.name}!`);
                            }}
                            className={`px-3 py-1.5 rounded text-xs font-hud cursor-pointer ${
                              owned
                                ? 'text-emerald-300'
                                : canAfford
                                ? 'btn-amber'
                                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                            }`}
                          >
                            {owned ? 'OWNED' : `${trail.cost} SB`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'pass' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div>
                  <h3 className="font-display font-bold text-base text-white">
                    Season 1: Horizon Wings
                  </h3>
                  <p className="text-xs text-slate-400">
                    Earn XP by flying missions & daily runs. Current Season XP: <span className="font-hud text-cyan-300">{save.xp}</span>
                  </p>
                </div>
                {!save.premiumPassOwned && (
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      const passBundle = SHOP_BUNDLES.find((b) => b.rewards.premiumPass);
                      if (passBundle) {
                        onPurchaseBundle(passBundle);
                        flashStatus('Premium Cosmetic Season Pass unlocked!');
                      }
                    }}
                    className="px-4 py-2 rounded-lg btn-amber text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Crown className="w-3.5 h-3.5" />
                    Unlock Premium Track (Demo Free)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
                {SEASON_PASS_TIERS.map((t) => {
                  const unlocked = save.xp >= t.xpRequired;
                  const freeClaimed = save.claimedFreeTiers.includes(t.tier);
                  const premClaimed = save.claimedPremiumTiers.includes(t.tier);

                  return (
                    <div
                      key={t.tier}
                      className={`rounded-xl p-3 border flex flex-col gap-2.5 ${
                        unlocked ? 'bg-slate-900/75 border-cyan-500/40' : 'bg-slate-950/60 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-hud">
                        <span className="text-white">TIER {t.tier}</span>
                        <span className="text-slate-400">{t.xpRequired} XP</span>
                      </div>

                      {/* Free Track */}
                      <div className="p-2 rounded-lg bg-slate-950/80 border border-slate-800">
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">Free</div>
                        <div className="text-xs font-semibold text-cyan-200 mt-0.5">{t.freeReward.label}</div>
                        <button
                          type="button"
                          disabled={!unlocked || freeClaimed}
                          onClick={() => {
                            onUiClick();
                            onClaimSeasonTier(t.tier, 'free');
                            flashStatus(`Claimed ${t.freeReward.label}!`);
                          }}
                          className={`mt-2 w-full py-1 rounded text-[11px] font-semibold cursor-pointer ${
                            freeClaimed
                              ? 'text-emerald-300 bg-emerald-500/15'
                              : unlocked
                              ? 'btn-cyan'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {freeClaimed ? 'Claimed' : unlocked ? 'Claim' : 'Locked'}
                        </button>
                      </div>

                      {/* Premium Cosmetic Track */}
                      <div className="p-2 rounded-lg bg-amber-950/20 border border-amber-500/30">
                        <div className="text-[10px] uppercase tracking-wider text-amber-300">Premium</div>
                        <div className="text-xs font-semibold text-amber-100 mt-0.5">{t.premiumReward.label}</div>
                        <button
                          type="button"
                          disabled={!unlocked || !save.premiumPassOwned || premClaimed}
                          onClick={() => {
                            onUiClick();
                            onClaimSeasonTier(t.tier, 'premium');
                            flashStatus(`Claimed ${t.premiumReward.label}!`);
                          }}
                          className={`mt-2 w-full py-1 rounded text-[11px] font-semibold cursor-pointer ${
                            premClaimed
                              ? 'text-emerald-300 bg-emerald-500/15'
                              : unlocked && save.premiumPassOwned
                              ? 'btn-amber'
                              : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          {premClaimed ? 'Claimed' : !save.premiumPassOwned ? 'Pass Req.' : unlocked ? 'Claim' : 'Locked'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'daily' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Daily Login Streak */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-display font-semibold tracking-wider text-amber-300 uppercase flex items-center gap-1.5">
                    <Gift className="w-4 h-4" />
                    7-Day Pilot Login Streak (Day {save.streakCount})
                  </h3>
                  <button
                    type="button"
                    disabled={save.claimedTodayStreak}
                    onClick={() => {
                      onUiClick();
                      onClaimDailyStreak();
                      flashStatus(`Claimed Day ${save.streakCount} login reward!`);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      save.claimedTodayStreak
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                        : 'btn-amber'
                    }`}
                  >
                    {save.claimedTodayStreak ? 'Claimed Today' : `Claim Day ${save.streakCount}`}
                  </button>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  {DAILY_STREAK_REWARDS.map((r) => {
                    const isCurrent = r.day === save.streakCount;
                    const past = r.day < save.streakCount || (isCurrent && save.claimedTodayStreak);
                    return (
                      <div
                        key={r.day}
                        className={`p-2.5 rounded-lg border text-center ${
                          isCurrent
                            ? 'bg-amber-500/20 border-amber-400 text-white'
                            : past
                            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                            : 'bg-slate-900/60 border-slate-800 text-slate-400'
                        }`}
                      >
                        <div className="text-[10px] font-display uppercase">{r.label}</div>
                        <div className="font-hud text-xs font-bold mt-1 text-amber-300">
                          +{r.skybits} SB
                        </div>
                        <div className="text-[10px] text-slate-400">+{r.xp} XP</div>
                        {past && <Check className="w-3.5 h-3.5 mx-auto mt-1 text-emerald-400" />}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Daily Challenge Seeded Leaderboard */}
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-display font-semibold tracking-wider text-cyan-300 uppercase flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      Daily Challenge · {getDailySeedString()}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onUiClick();
                      onLaunchDaily();
                    }}
                    className="px-3.5 py-1.5 rounded-lg btn-cyan text-xs font-semibold cursor-pointer"
                  >
                    Fly Today’s Course
                  </button>
                </div>

                <div className="rounded-xl bg-slate-900/70 border border-slate-800 overflow-hidden">
                  {save.dailyLeaderboard.map((entry, idx) => (
                    <div
                      key={`${entry.pilot}-${idx}`}
                      className={`flex items-center justify-between px-3.5 py-2.5 text-xs border-b border-slate-800/70 last:border-b-0 ${
                        entry.isPlayer ? 'bg-cyan-500/15 text-cyan-100' : 'text-slate-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-hud text-slate-400 w-5">#{idx + 1}</span>
                        <span className="font-display font-semibold">{entry.pilot}</span>
                        <span className="text-[11px] text-slate-400 uppercase">{entry.aircraft}</span>
                      </div>
                      <div className="flex items-center gap-4 font-hud">
                        <span className="text-slate-400">{entry.timeSec.toFixed(1)}s</span>
                        <span className="text-amber-300 font-bold">{entry.score}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
