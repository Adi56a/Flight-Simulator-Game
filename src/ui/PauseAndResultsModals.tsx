import React, { useEffect, useState } from 'react';
import {
  Play,
  RotateCcw,
  Settings,
  Home,
  Trophy,
  Film,
  Sparkles,
  Flag,
} from 'lucide-react';
import { MedalTier } from '../config/modes';
import { computeLevelFromXp } from '../config/progression';
import { RunResult } from '../modes/ModeController';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onSettings: () => void;
  onMainMenu: () => void;
  onUiClick: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onRestart,
  onSettings,
  onMainMenu,
  onUiClick,
}) => (
  <div
    className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030712]/72"
    role="dialog"
    aria-modal="true"
    aria-label="Flight Paused"
  >
    <div className="glass-panel-strong rounded-2xl w-full max-w-sm p-6 flex flex-col gap-3">
      <h2 className="font-display font-bold text-xl tracking-widest text-white text-center">
        FLIGHT PAUSED
      </h2>
      <p className="text-xs text-slate-400 text-center mb-2">
        Simulation suspended · Press Esc to resume
      </p>

      <button
        type="button"
        onClick={() => {
          onUiClick();
          onResume();
        }}
        className="w-full py-3 rounded-xl btn-cyan font-display font-bold text-sm tracking-wider uppercase flex items-center justify-center gap-2 cursor-pointer"
      >
        <Play className="w-4 h-4 fill-current" />
        Resume Flight
      </button>

      <button
        type="button"
        onClick={() => {
          onUiClick();
          onRestart();
        }}
        className="w-full py-2.5 rounded-xl bg-slate-900/80 border border-slate-700 hover:border-cyan-400/50 text-xs font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
      >
        <RotateCcw className="w-4 h-4 text-cyan-400" />
        Restart Run
      </button>

      <button
        type="button"
        onClick={() => {
          onUiClick();
          onSettings();
        }}
        className="w-full py-2.5 rounded-xl bg-slate-900/80 border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 flex items-center justify-center gap-2 cursor-pointer"
      >
        <Settings className="w-4 h-4" />
        Settings & Assist
      </button>

      <button
        type="button"
        onClick={() => {
          onUiClick();
          onMainMenu();
        }}
        className="w-full py-2.5 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-rose-400/50 text-xs font-semibold text-slate-300 flex items-center justify-center gap-2 cursor-pointer"
      >
        <Home className="w-4 h-4" />
        Return to Title
      </button>
    </div>
  </div>
);

interface CrashOverlayProps {
  reason: string;
  canRewind: boolean;
  adProgress: number | null;
  onRewind: () => void;
  onWatchAdContinue: () => void;
  onFinishRun: () => void;
  onUiClick: () => void;
}

export const CrashOverlay: React.FC<CrashOverlayProps> = ({
  reason,
  canRewind,
  adProgress,
  onRewind,
  onWatchAdContinue,
  onFinishRun,
  onUiClick,
}) => (
  <div className="fixed inset-x-0 bottom-8 z-30 flex justify-center px-4 pointer-events-none">
    <div className="pointer-events-auto glass-panel-strong rounded-2xl p-5 max-w-lg w-full border border-rose-500/40 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display font-bold text-lg tracking-wider text-rose-400 uppercase">
            AIRFRAME IMPACT
          </h2>
          <p className="text-xs text-slate-300">{reason} · Slow-Motion Replay</p>
        </div>
        <span className="text-[11px] font-hud text-cyan-300">PRESS R</span>
      </div>

      {adProgress !== null ? (
        <div className="py-2">
          <div className="text-xs text-amber-200 mb-1.5">Opt-in Rewarded Preview ({adProgress}%)...</div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-amber-400" style={{ width: `${adProgress}%` }} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={!canRewind}
            onClick={() => {
              onUiClick();
              onRewind();
            }}
            className="py-2.5 px-3 rounded-xl btn-cyan text-xs font-display font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Rewind 5s
          </button>

          <button
            type="button"
            onClick={() => {
              onUiClick();
              onWatchAdContinue();
            }}
            className="py-2.5 px-3 rounded-xl btn-amber text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Ad: Continue
          </button>

          <button
            type="button"
            onClick={() => {
              onUiClick();
              onFinishRun();
            }}
            className="py-2.5 px-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Flag className="w-3.5 h-3.5" />
            End Run
          </button>
        </div>
      )}
    </div>
  </div>
);

interface ResultsModalProps {
  result: RunResult;
  totalXp: number;
  doubledReward: boolean;
  adProgress: number | null;
  hasReplay: boolean;
  onDoubleRewardAd: () => void;
  onWatchReplay: () => void;
  onRetry: () => void;
  onMainMenu: () => void;
  onUiClick: () => void;
}

const MEDAL_STYLES: Record<MedalTier, { label: string; color: string; ring: string }> = {
  platinum: { label: 'PLATINUM ACE', color: 'text-cyan-200', ring: 'border-cyan-300 bg-cyan-500/20' },
  gold: { label: 'GOLD MEDAL', color: 'text-amber-300', ring: 'border-amber-400 bg-amber-500/20' },
  silver: { label: 'SILVER MEDAL', color: 'text-slate-200', ring: 'border-slate-300 bg-slate-500/20' },
  bronze: { label: 'BRONZE MEDAL', color: 'text-orange-300', ring: 'border-orange-400 bg-orange-500/20' },
  none: { label: 'FLIGHT LOGGED', color: 'text-slate-300', ring: 'border-slate-600 bg-slate-800/50' },
};

export const ResultsModal: React.FC<ResultsModalProps> = ({
  result,
  totalXp,
  doubledReward,
  adProgress,
  hasReplay,
  onDoubleRewardAd,
  onWatchReplay,
  onRetry,
  onMainMenu,
  onUiClick,
}) => {
  const [displayScore, setDisplayScore] = useState(0);
  const levelInfo = computeLevelFromXp(totalXp);
  const medalMeta = MEDAL_STYLES[result.medal];

  // Smooth score count-up animation
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const duration = 750;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayScore(Math.round(result.score * eased));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [result.score]);

  const xpShown = doubledReward ? result.xpEarned * 2 : result.xpEarned;
  const sbShown = doubledReward ? result.skybitsEarned * 2 : result.skybitsEarned;

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030712]/78"
      role="dialog"
      aria-modal="true"
      aria-label="Flight Results"
    >
      <div className="glass-panel-strong rounded-2xl w-full max-w-md p-6 flex flex-col gap-4">
        <div className="flex flex-col items-center text-center gap-2">
          <div className={`w-14 h-14 rounded-full border-2 flex items-center justify-center ${medalMeta.ring}`}>
            <Trophy className={`w-7 h-7 ${medalMeta.color}`} />
          </div>
          <div className={`text-xs font-hud tracking-widest ${medalMeta.color}`}>
            {medalMeta.label}
          </div>
          <h2 className="font-display font-bold text-2xl text-white">
            {result.completed ? 'MISSION COMPLETE' : 'FLIGHT COMPLETE'}
          </h2>
          <p className="text-xs text-slate-300">{result.summaryLine}</p>
        </div>

        {/* Stat Tiles */}
        <div className="grid grid-cols-3 gap-2.5 text-center">
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase font-display">Score</div>
            <div className="font-hud text-lg font-bold text-white mt-0.5">{displayScore}</div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase font-display">Time</div>
            <div className="font-hud text-lg font-bold text-cyan-300 mt-0.5">
              {result.timeSec.toFixed(1)}s
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-900/75 border border-slate-800">
            <div className="text-[10px] text-slate-400 uppercase font-display">Rewards</div>
            <div className="font-hud text-sm font-bold text-amber-300 mt-1">
              +{sbShown} SB
            </div>
          </div>
        </div>

        {/* XP Bar Fill */}
        <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
          <div className="flex justify-between text-xs mb-1.5">
            <span className="font-display font-semibold text-white">
              Pilot Level {levelInfo.level}
            </span>
            <span className="font-hud text-cyan-300">+{xpShown} XP</span>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-cyan-400 rounded-full transition-all duration-700"
              style={{ width: `${Math.round(levelInfo.progress * 100)}%` }}
            />
          </div>
        </div>

        {/* Optional Opt-in Rewarded Ad to Double Reward */}
        {!doubledReward && (
          adProgress !== null ? (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/40">
              <div className="text-xs text-amber-200 mb-1">Rewarded Preview ({adProgress}%)...</div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-amber-400" style={{ width: `${adProgress}%` }} />
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                onUiClick();
                onDoubleRewardAd();
              }}
              className="w-full py-2.5 px-4 rounded-xl btn-amber text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Watch Opt-in Ad to Double Rewards (+{result.skybitsEarned} SB)
            </button>
          )
        )}

        {/* Primary Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={() => {
              onUiClick();
              onRetry();
            }}
            className="py-3 rounded-xl btn-cyan font-display font-bold text-xs tracking-wider uppercase flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Retry
          </button>
          <button
            type="button"
            disabled={!hasReplay}
            onClick={() => {
              onUiClick();
              onWatchReplay();
            }}
            className="py-3 rounded-xl bg-slate-900 border border-slate-700 hover:border-cyan-400/60 disabled:opacity-40 text-xs font-semibold text-white flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Film className="w-4 h-4 text-cyan-400" />
            Watch Replay
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            onUiClick();
            onMainMenu();
          }}
          className="w-full py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-slate-600 text-xs font-semibold text-slate-300 flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Home className="w-3.5 h-3.5" />
          Main Menu
        </button>
      </div>
    </div>
  );
};

interface ReplayOverlayProps {
  progress: number;
  onExit: () => void;
}

export const ReplayOverlay: React.FC<ReplayOverlayProps> = ({ progress, onExit }) => (
  <div className="fixed inset-x-0 bottom-6 z-30 flex justify-center px-4 pointer-events-none">
    <div className="pointer-events-auto glass-panel-strong rounded-xl px-5 py-3 flex items-center gap-4 max-w-md w-full">
      <span className="font-display font-bold text-xs tracking-widest text-cyan-300 uppercase whitespace-nowrap">
        CINEMATIC REPLAY
      </span>
      <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
        <div className="h-full bg-cyan-400" style={{ width: `${Math.round(progress * 100)}%` }} />
      </div>
      <button
        type="button"
        onClick={onExit}
        className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/60 text-xs text-white cursor-pointer"
      >
        Done
      </button>
    </div>
  </div>
);
