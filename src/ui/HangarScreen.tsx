import React from 'react';
import { ArrowLeft, Check, Lock, Play } from 'lucide-react';
import {
  AIRCRAFT_LIST,
  AircraftId,
  PAINT_SKINS,
  TRAIL_STYLES,
} from '../config/aircraft';
import { computeLevelFromXp } from '../config/progression';
import { SaveData } from '../services/saveService';

interface HangarScreenProps {
  save: SaveData;
  onSelectAircraft: (id: AircraftId) => void;
  onUnlockAircraft: (id: AircraftId) => void;
  onSelectSkin: (skinId: string) => void;
  onUnlockSkin: (skinId: string) => void;
  onSelectTrail: (trailId: string) => void;
  onUnlockTrail: (trailId: string) => void;
  onBack: () => void;
  onLaunch: () => void;
  onUiClick: () => void;
}

export const HangarScreen: React.FC<HangarScreenProps> = ({
  save,
  onSelectAircraft,
  onUnlockAircraft,
  onSelectSkin,
  onUnlockSkin,
  onSelectTrail,
  onUnlockTrail,
  onBack,
  onLaunch,
  onUiClick,
}) => {
  const { level } = computeLevelFromXp(save.xp);
  const currentSpec = AIRCRAFT_LIST.find((a) => a.id === save.selectedAircraft) ?? AIRCRAFT_LIST[0];

  const statRows: Array<{ label: string; value: number; barColor: string }> = [
    { label: 'Top Speed', value: currentSpec.stats.speed, barColor: 'bg-cyan-400' },
    { label: 'Agility', value: currentSpec.stats.agility, barColor: 'bg-amber-400' },
    { label: 'Stability', value: currentSpec.stats.stability, barColor: 'bg-emerald-400' },
    { label: 'Boost Thrust', value: currentSpec.stats.boost, barColor: 'bg-sky-400' },
  ];

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-7">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <div className="pointer-events-auto flex items-center gap-3">
          <button
            type="button"
            onClick={() => {
              onUiClick();
              onBack();
            }}
            className="px-3.5 py-2 rounded-lg glass-panel hover:border-cyan-400/50 text-xs font-semibold text-slate-100 flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          <h1 className="font-display font-bold text-xl tracking-wider text-white hud-text-shadow">
            AIRCRAFT HANGAR
          </h1>
        </div>

        <div className="pointer-events-auto flex items-center gap-4">
          <div className="glass-panel rounded-lg px-3.5 py-2 text-xs font-hud text-amber-300">
            {save.skybits} SKYBITS · LVL {level}
          </div>
          <button
            type="button"
            onClick={() => {
              onUiClick();
              onLaunch();
            }}
            className="px-4 py-2 rounded-lg btn-cyan text-xs font-display font-bold tracking-wider uppercase flex items-center gap-1.5 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Fly Now
          </button>
        </div>
      </div>

      {/* Bottom Consolidated Dock so central 3D rotating aircraft stays unobstructed */}
      <div className="pointer-events-auto glass-panel-strong rounded-2xl p-4 sm:p-5 max-w-[1120px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Aircraft Selector (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-display font-semibold tracking-wider text-cyan-300 uppercase">
              Airframes
            </span>
            <span className="text-[11px] text-slate-400">Drag sky to orbit</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {AIRCRAFT_LIST.map((ac) => {
              const unlocked = save.unlockedAircraft.includes(ac.id) || level >= ac.unlockLevel;
              const selected = save.selectedAircraft === ac.id;
              const canBuy = !unlocked && save.skybits >= ac.skybitsCost;

              return (
                <button
                  key={ac.id}
                  type="button"
                  onClick={() => {
                    onUiClick();
                    if (unlocked) onSelectAircraft(ac.id);
                    else if (canBuy) onUnlockAircraft(ac.id);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    selected
                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                      : unlocked
                      ? 'bg-slate-900/65 border-slate-700/60 text-slate-200 hover:border-slate-500'
                      : 'bg-slate-950/75 border-slate-800 text-slate-400 hover:border-amber-500/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-display font-bold truncate">{ac.name}</span>
                    {!unlocked && <Lock className="w-3 h-3 text-amber-400 shrink-0" />}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{ac.archetype}</div>
                  <div className="mt-2 text-[10px] font-hud">
                    {selected ? (
                      <span className="text-cyan-300">EQUIPPED</span>
                    ) : unlocked ? (
                      <span className="text-emerald-300">READY</span>
                    ) : (
                      <span className={canBuy ? 'text-amber-300' : 'text-slate-500'}>
                        {ac.skybitsCost} SB · Lvl {ac.unlockLevel}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">{currentSpec.tagline}</p>
        </div>

        {/* Performance Stat Bars (3 cols) */}
        <div className="lg:col-span-3 flex flex-col justify-center gap-2.5 border-y lg:border-y-0 lg:border-x border-slate-800 py-3 lg:py-0 lg:px-4">
          {statRows.map((row) => (
            <div key={row.label}>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-slate-300">{row.label}</span>
                <span className="font-hud text-white">{row.value}</span>
              </div>
              <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full ${row.barColor} rounded-full transition-all duration-300`}
                  style={{ width: `${row.value}%` }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* Paint Skins & Smoke Trails (4 cols) */}
        <div className="lg:col-span-4 flex flex-col justify-between gap-3">
          <div>
            <span className="text-xs font-display font-semibold tracking-wider text-cyan-300 uppercase">
              Livery Paint (Cosmetic)
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {PAINT_SKINS.map((skin) => {
                const owned = save.unlockedSkins.includes(skin.id);
                const active = save.selectedSkin === skin.id;
                const canAfford = save.skybits >= skin.cost;
                return (
                  <button
                    key={skin.id}
                    type="button"
                    title={owned ? skin.name : `Unlock ${skin.name} (${skin.cost} Skybits)`}
                    onClick={() => {
                      onUiClick();
                      if (owned) onSelectSkin(skin.id);
                      else if (canAfford) onUnlockSkin(skin.id);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-white'
                        : owned
                        ? 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-slate-500'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-amber-400/50'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                      style={{ background: skin.accent }}
                    />
                    <span className="whitespace-nowrap">{skin.name}</span>
                    {active ? (
                      <Check className="w-3 h-3 text-cyan-300" />
                    ) : !owned ? (
                      <span className="font-hud text-[10px] text-amber-300">{skin.cost}</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="text-xs font-display font-semibold tracking-wider text-amber-300 uppercase">
              Wingtip Vapor Trail
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {TRAIL_STYLES.map((trail) => {
                const owned = save.unlockedTrails.includes(trail.id);
                const active = save.selectedTrail === trail.id;
                const canAfford = save.skybits >= trail.cost;
                return (
                  <button
                    key={trail.id}
                    type="button"
                    onClick={() => {
                      onUiClick();
                      if (owned) onSelectTrail(trail.id);
                      else if (canAfford) onUnlockTrail(trail.id);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 text-white'
                        : owned
                        ? 'border-slate-700 bg-slate-900/70 text-slate-200 hover:border-slate-500'
                        : 'border-slate-800 bg-slate-950/70 text-slate-400 hover:border-amber-400/50'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: trail.color }}
                    />
                    <span className="whitespace-nowrap">{trail.name}</span>
                    {!owned && <span className="font-hud text-[10px] text-amber-300">{trail.cost}</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
