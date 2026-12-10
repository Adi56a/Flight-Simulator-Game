import React, { useState } from 'react';
import {
  Compass,
  Plane,
  Settings,
  ShoppingBag,
  Sun,
  Sunset,
  Moon,
  Sunrise,
  Play,
  Trophy,
  Sparkles,
} from 'lucide-react';
import { getAircraftSpec } from '../config/aircraft';
import { GAME_MODES, GameModeId, getDailySeedString } from '../config/modes';
import { computeLevelFromXp } from '../config/progression';
import { TimeOfDayId } from '../config/world';
import { SaveData } from '../services/saveService';

interface MainMenuProps {
  save: SaveData;
  selectedMode: GameModeId;
  onSelectMode: (mode: GameModeId) => void;
  onLaunch: (mode: GameModeId) => void;
  onOpenHangar: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onChangeTimeOfDay: (tod: TimeOfDayId) => void;
  onUiClick: () => void;
}

const TOD_OPTIONS: Array<{ id: TimeOfDayId; label: string; icon: React.ReactNode }> = [
  { id: 'dawn', label: 'Dawn', icon: <Sunrise className="w-3.5 h-3.5" /> },
  { id: 'day', label: 'Noon', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'sunset', label: 'Golden', icon: <Sunset className="w-3.5 h-3.5" /> },
  { id: 'night', label: 'Night', icon: <Moon className="w-3.5 h-3.5" /> },
];

export const MainMenu: React.FC<MainMenuProps> = ({
  save,
  selectedMode,
  onSelectMode,
  onLaunch,
  onOpenHangar,
  onOpenShop,
  onOpenSettings,
  onChangeTimeOfDay,
  onUiClick,
}) => {
  const [modeTab, setModeTab] = useState<'featured' | 'missions'>('featured');
  const levelInfo = computeLevelFromXp(save.xp);
  const aircraft = getAircraftSpec(save.selectedAircraft);
  const currentModeMeta = GAME_MODES.find((m) => m.id === selectedMode) ?? GAME_MODES[0];

  const featuredModes = GAME_MODES.filter((m) => m.category !== 'mission');
  const missionModes = GAME_MODES.filter((m) => m.category === 'mission');
  const visibleModes = modeTab === 'featured' ? featuredModes : missionModes;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-8">
      {/* Subtle left-side scrim for crisp typography contrast while keeping right 3D sky clear */}
      <div
        className="fixed inset-y-0 left-0 w-full max-w-[560px] pointer-events-none"
        style={{
          background:
            'linear-gradient(90deg, rgba(5,10,19,0.78) 0%, rgba(5,10,19,0.44) 68%, rgba(5,10,19,0) 100%)',
        }}
      />

      {/* Top Row: Pilot summary + Time of Day quick switcher */}
      <div className="relative z-10 flex items-center justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-4 text-xs text-slate-200 hud-text-shadow">
          <span className="font-display font-semibold tracking-wider text-cyan-300">
            LVL {levelInfo.level}
          </span>
          <span className="text-slate-500" aria-hidden="true">·</span>
          <span className="font-hud text-amber-300">{save.skybits} SKYBITS</span>
          <span className="text-slate-500 hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden sm:inline text-slate-300">{aircraft.name}</span>
          {!save.claimedTodayStreak && (
            <button
              type="button"
              onClick={() => {
                onUiClick();
                onOpenShop();
              }}
              className="ml-1 px-2.5 py-1 rounded border border-amber-400/60 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
            >
              <Sparkles className="w-3 h-3" />
              Claim Day {save.streakCount}
            </button>
          )}
        </div>

        {/* Time of Day Selector */}
        <div className="pointer-events-auto flex items-center gap-1 p-1 rounded-lg glass-panel">
          {TOD_OPTIONS.map((t) => {
            const active = save.settings.timeOfDay === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-label={`Set time of day to ${t.label}`}
                onClick={() => {
                  onUiClick();
                  onChangeTimeOfDay(t.id);
                }}
                className={`px-2.5 py-1.5 rounded text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
              >
                {t.icon}
                <span className="hidden sm:inline">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Left-Third Hero & Mode Selector */}
      <div className="relative z-10 my-auto max-w-[460px] flex flex-col gap-5">
        {/* Bespoke inline SVG Title Lockup */}
        <div>
          <svg
            width="340"
            height="68"
            viewBox="0 0 340 68"
            fill="none"
            className="w-[270px] sm:w-[340px] h-auto"
            aria-label="SKYDRIFT"
          >
            <path d="M4 42L56 14L104 26L58 31L4 42Z" fill="#22d3ee" />
            <path d="M32 45L104 26L68 47L32 45Z" fill="#f59e0b" />
            <text
              x="114"
              y="44"
              fill="#f8fafc"
              fontFamily="Chakra Petch, sans-serif"
              fontWeight="700"
              fontSize="40"
              letterSpacing="4"
            >
              SKYDRIFT
            </text>
            <line x1="115" y1="54" x2="328" y2="54" stroke="#22d3ee" strokeOpacity="0.4" strokeWidth="1.5" />
          </svg>
          <p className="mt-1.5 text-sm text-slate-200/90 max-w-sm leading-relaxed hud-text-shadow">
            {currentModeMeta.description}
          </p>
        </div>

        {/* Mode Selector Panel */}
        <div className="pointer-events-auto glass-panel rounded-xl p-3.5 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-950/70 border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  onUiClick();
                  setModeTab('featured');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  modeTab === 'featured'
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Flight Modes
              </button>
              <button
                type="button"
                onClick={() => {
                  onUiClick();
                  setModeTab('missions');
                }}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  modeTab === 'missions'
                    ? 'bg-amber-500/25 text-amber-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Missions (4)
              </button>
            </div>
            <span className="text-[11px] text-slate-400 font-hud">
              {selectedMode === 'daily-challenge'
                ? `SEED ${getDailySeedString()}`
                : save.bestScores[selectedMode]
                ? `BEST ${save.bestScores[selectedMode]}`
                : `ASSIST ${save.settings.flightAssist}%`}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {visibleModes.map((m) => {
              const active = selectedMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    onUiClick();
                    onSelectMode(m.id);
                  }}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-all ${
                    active
                      ? 'bg-cyan-500/18 border-cyan-400/70 text-white shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                      : 'bg-slate-900/55 border-slate-700/50 text-slate-300 hover:border-slate-500/70 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-display font-semibold tracking-wide truncate">
                      {m.shortLabel}
                    </span>
                    {m.id === 'daily-challenge' && <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                    {m.id === 'free-flight' && <Compass className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400 font-hud">
                    {save.bestScores[m.id] ? `Best ${save.bestScores[m.id]}` : m.timeLimitSec > 0 ? `${m.timeLimitSec}s` : 'Open Sky'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA + Secondary Actions */}
        <div className="pointer-events-auto flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={() => {
              onUiClick();
              onLaunch(selectedMode);
            }}
            className="w-full py-3.5 px-6 rounded-xl btn-cyan flex items-center justify-center gap-2.5 font-display font-bold text-base tracking-widest uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            Launch {currentModeMeta.shortLabel}
          </button>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                onUiClick();
                onOpenHangar();
              }}
              className="py-2.5 px-3 rounded-lg glass-panel hover:border-cyan-400/50 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plane className="w-3.5 h-3.5 text-cyan-400" />
              Hangar
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                onOpenShop();
              }}
              className="py-2.5 px-3 rounded-lg glass-panel hover:border-amber-400/50 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
              Shop & Pass
            </button>
            <button
              type="button"
              onClick={() => {
                onUiClick();
                onOpenSettings();
              }}
              className="py-2.5 px-3 rounded-lg glass-panel hover:border-slate-400/50 text-xs font-semibold text-slate-100 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 text-slate-300" />
              Settings
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Single Flat Control Hint Line */}
      <div className="relative z-10 flex items-center justify-between text-[11px] sm:text-xs text-slate-300/90 hud-text-shadow">
        <span>
          WASD Pitch & Roll · Q/E Yaw · Shift/Ctrl Throttle · Space Boost · R Rewind · C Camera · P Photo
        </span>
        <span className="hidden md:inline font-hud text-slate-400">ENTER TO FLY</span>
      </div>
    </div>
  );
};
