import React, { useRef, useState } from 'react';
import {
  Camera,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Image as ImageIcon,
  Package,
  Flag,
} from 'lucide-react';
import { HudSnapshot } from '../core/GameEngine';
import { MobileInputState } from '../core/InputManager';
import { NovaMessage } from '../services/novaService';
import { NovaComms } from './NovaComms';

interface FlightHUDProps {
  hud: HudSnapshot | null;
  hudScale: number;
  showFps: boolean;
  muted: boolean;
  isMobile: boolean;
  novaMessage: NovaMessage | null;
  voiceTts: boolean;
  onToggleVoiceTts: () => void;
  onToggleMute: () => void;
  onCycleCamera: () => void;
  onRewind: () => void;
  onPhotoMode: () => void;
  onPause: () => void;
  onDropCrate: () => void;
  onEndFreeFlight: () => void;
  onMobileInputChange: (patch: Partial<MobileInputState>) => void;
}

const COMPASS_LABELS: Array<{ deg: number; text: string }> = [
  { deg: 0, text: 'N' },
  { deg: 45, text: 'NE' },
  { deg: 90, text: 'E' },
  { deg: 135, text: 'SE' },
  { deg: 180, text: 'S' },
  { deg: 225, text: 'SW' },
  { deg: 270, text: 'W' },
  { deg: 315, text: 'NW' },
];

export const FlightHUD: React.FC<FlightHUDProps> = ({
  hud,
  hudScale,
  showFps,
  muted,
  isMobile,
  novaMessage,
  voiceTts,
  onToggleVoiceTts,
  onToggleMute,
  onCycleCamera,
  onRewind,
  onPhotoMode,
  onPause,
  onDropCrate,
  onEndFreeFlight,
  onMobileInputChange,
}) => {
  const [stickPos, setStickPos] = useState({ x: 0, y: 0 });
  const stickCenterRef = useRef<{ x: number; y: number } | null>(null);

  if (!hud) return null;

  const { telemetry: t, mode, waypoint, waypointScreen } = hud;
  const speedKts = Math.round(t.speedKts);
  const altM = Math.round(t.altitudeM);
  const aglM = Math.round(t.radarAltitudeM);
  const heading = Math.round(t.headingDeg);
  const gVal = t.gForce.toFixed(1);
  const throttlePct = Math.round(t.throttle * 100);
  const boostPct = Math.round(t.boostFuel);

  // Subtle auto-fade of outer chrome in quiet Free Flight cruising
  const calmCruise =
    mode.modeId === 'free-flight' &&
    !t.stalling &&
    !t.boosting &&
    Math.abs(t.gForce - 1) < 0.35 &&
    aglM > 50;

  // Minimap coordinate mapping (centered on player, radius 950m)
  const mapScale = 44 / 950;
  const mapPoint = (wx: number, wz: number) => {
    const dx = (wx - hud.playerX) * mapScale;
    const dz = (wz - hud.playerZ) * mapScale;
    const dist = Math.hypot(dx, dz);
    const maxR = 40;
    if (dist > maxR) {
      return { x: 48 + (dx / dist) * maxR, y: 48 + (dz / dist) * maxR };
    }
    return { x: 48 + dx, y: 48 + dz };
  };
  const airportPt = mapPoint(0, 0);
  const wpPt = waypoint ? mapPoint(waypoint.x, waypoint.z) : null;

  const handleStickStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    stickCenterRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!stickCenterRef.current) return;
    const maxR = 42;
    const dx = Math.max(-maxR, Math.min(maxR, e.clientX - stickCenterRef.current.x));
    const dy = Math.max(-maxR, Math.min(maxR, e.clientY - stickCenterRef.current.y));
    setStickPos({ x: dx, y: dy });
    onMobileInputChange({ roll: dx / maxR, pitch: dy / maxR });
  };

  const handleStickEnd = () => {
    stickCenterRef.current = null;
    setStickPos({ x: 0, y: 0 });
    onMobileInputChange({ roll: 0, pitch: 0 });
  };

  return (
    <div
      className="fixed inset-0 z-10 pointer-events-none select-none overflow-hidden"
      style={{
        transform: hudScale !== 1 ? `scale(${hudScale})` : undefined,
        transformOrigin: 'center center',
      }}
    >
      {/* Cloud Whiteout Mist Effect */}
      {hud.cloudWhiteout > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none transition-opacity duration-150"
          style={{
            background: 'radial-gradient(circle, rgba(240,247,255,0.88) 0%, rgba(226,238,250,0.72) 100%)',
            opacity: Math.min(0.82, hud.cloudWhiteout * 0.85),
          }}
        />
      )}

      {/* Ring Pass / Rewind Screen Flash Juice */}
      {hud.ringFlash > 0.02 && (
        <div
          className="fixed inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle, rgba(34,211,238,0.08) 35%, rgba(34,211,238,0.42) 100%)',
            opacity: hud.ringFlash * 0.65,
          }}
        />
      )}

      {/* Center Diegetic Artificial Horizon & Flight Reticle */}
      <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
        <svg width="240" height="200" viewBox="-120 -100 240 200" fill="none" aria-hidden="true">
          {/* Pitch & Roll Horizon Group */}
          <g
            transform={`rotate(${-t.rollDeg.toFixed(1)}) translate(0, ${Math.max(-55, Math.min(55, t.pitchDeg * 1.9)).toFixed(1)})`}
            opacity={calmCruise ? 0.42 : 0.78}
          >
            {/* Horizon line */}
            <line x1="-68" y1="0" x2="-22" y2="0" stroke="#22d3ee" strokeWidth="1.4" />
            <line x1="22" y1="0" x2="68" y2="0" stroke="#22d3ee" strokeWidth="1.4" />
            {/* +10 / -10 pitch ladder rungs */}
            <path d="M-32 -20 H-16 V-16 M16 -16 V-20 H32" stroke="#22d3ee" strokeWidth="1.1" strokeOpacity="0.7" />
            <path d="M-32 20 H-16 V16 M16 16 V20 H32" stroke="#f59e0b" strokeWidth="1.1" strokeOpacity="0.65" strokeDasharray="3 2" />
          </g>

          {/* Fixed Aircraft Boresight Wing Reticle */}
          <path
            d="M-18 0 H-6 L-3 4 L0 0 L3 4 L6 0 H18"
            stroke="#f8fafc"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="0" cy="0" r="1.8" fill="#22d3ee" />
        </svg>
      </div>

      {/* 3D Projected Waypoint / Ring Marker */}
      {waypointScreen && waypointScreen.visible && waypointScreen.distM > 38 && (
        <div
          className="fixed -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
          style={{ left: `${waypointScreen.x}%`, top: `${waypointScreen.y}%` }}
        >
          <div className="w-5 h-5 border-2 border-amber-400 rotate-45 shadow-[0_0_10px_rgba(245,158,11,0.7)]" />
          <span className="mt-1 text-[10px] font-hud text-amber-300 hud-text-shadow">
            {waypointScreen.distM}m
          </span>
        </div>
      )}

      {/* TOP BAR: Mission Objective (Left) | Heading Compass Ribbon (Center) | Utility Buttons (Right) */}
      <div className="fixed top-3 left-4 right-4 flex items-start justify-between gap-3">
        {/* Top-Left: Mode Objective & Score */}
        <div className={`glass-panel rounded-lg px-3.5 py-2 max-w-[270px] transition-opacity duration-300 ${calmCruise ? 'opacity-70' : 'opacity-100'}`}>
          <div className="flex items-center justify-between gap-3">
            <span className="font-display font-bold text-xs tracking-wider text-cyan-300 uppercase truncate">
              {mode.title}
            </span>
            {mode.timeRemainingSec > 0 && (
              <span
                className={`font-hud text-xs font-bold ${
                  mode.timeRemainingSec < 15 ? 'text-rose-400' : 'text-amber-300'
                }`}
              >
                {mode.timeRemainingSec.toFixed(1)}s
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-200 mt-0.5 leading-snug">
            {mode.objectiveText}
          </p>
          <div className="mt-1.5 flex items-center justify-between text-[11px] font-hud text-slate-300">
            <span>SCORE {mode.score}</span>
            {mode.progressTotal > 0 && (
              <span className="text-cyan-300">
                {mode.progressCurrent}/{mode.progressTotal}
              </span>
            )}
          </div>
        </div>

        {/* Top-Center: Heading Compass Tape */}
        <div className={`hidden sm:flex flex-col items-center transition-opacity duration-300 ${calmCruise ? 'opacity-60' : 'opacity-95'}`}>
          <div className="relative w-64 h-7 overflow-hidden glass-panel rounded-md">
            <div className="absolute left-1/2 top-0 bottom-0 w-px bg-cyan-400/80 z-10" />
            {COMPASS_LABELS.map((c) => {
              let diff = ((c.deg - heading + 540) % 360) - 180;
              const px = 128 + diff * 1.9;
              if (px < -20 || px > 276) return null;
              return (
                <span
                  key={c.text}
                  className="absolute top-1.5 -translate-x-1/2 text-[10px] font-hud text-slate-200"
                  style={{ left: `${px}px` }}
                >
                  {c.text}
                </span>
              );
            })}
          </div>
          <span className="mt-0.5 text-[11px] font-hud text-cyan-300 hud-text-shadow">
            HDG {String(heading).padStart(3, '0')}°
          </span>
        </div>

        {/* Top-Right: Compact Utility Icon Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {showFps && (
            <span className="glass-panel rounded px-2 py-1.5 text-[11px] font-hud text-emerald-300">
              {hud.fps} FPS
            </span>
          )}
          {mode.modeId === 'free-flight' && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Finish Free Flight"
              title="Finish Flight"
              onClick={(e) => {
                e.currentTarget.blur();
                onEndFreeFlight();
              }}
              className="w-9 h-9 rounded-lg glass-panel hover:border-amber-400/60 flex items-center justify-center text-amber-300 transition-colors cursor-pointer"
            >
              <Flag className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Rewind 5 seconds (R)"
            title="Rewind 5s (R)"
            disabled={!hud.canRewind}
            onClick={(e) => {
              e.currentTarget.blur();
              onRewind();
            }}
            className="w-9 h-9 rounded-lg glass-panel hover:border-cyan-400/60 disabled:opacity-40 flex items-center justify-center text-cyan-300 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Cycle Camera View (C)"
            title={`Camera: ${hud.cameraMode} (C)`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="w-9 h-9 rounded-lg glass-panel hover:border-cyan-400/60 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Open Photo Mode (P)"
            title="Photo Mode (P)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPhotoMode();
            }}
            className="w-9 h-9 rounded-lg glass-panel hover:border-cyan-400/60 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
          >
            <ImageIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute Audio' : 'Mute Audio'}
            title="Toggle Audio"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 rounded-lg glass-panel hover:border-cyan-400/60 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Flight (Esc)"
            title="Pause (Esc)"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 rounded-lg glass-panel hover:border-cyan-400/60 flex items-center justify-center text-slate-100 transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Warning Banners (Stall / Low Alt Canyon Violation / Supply Drop Ready) */}
      <div className="fixed top-20 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        {t.stalling && (
          <div className="px-4 py-1 rounded bg-rose-600/90 border border-rose-300 text-white font-display font-bold text-xs tracking-widest uppercase">
            STALL WARNING · PITCH DOWN
          </div>
        )}
        {mode.lowAltViolation && (
          <div className="px-4 py-1 rounded bg-amber-600/90 border border-amber-300 text-white font-display font-bold text-xs tracking-widest uppercase">
            TOO HIGH · DESCEND BELOW 85M AGL
          </div>
        )}
        {mode.canDropCrate && (
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onDropCrate();
            }}
            className="pointer-events-auto px-4 py-1.5 rounded-lg btn-amber font-display font-bold text-xs tracking-wider uppercase flex items-center gap-2 cursor-pointer"
          >
            <Package className="w-3.5 h-3.5" />
            Drop Supply Crate [F]
          </button>
        )}
      </div>

      {/* Left Perimeter Cluster: Speed, Throttle, Boost & G-Force */}
      <div className={`fixed left-4 bottom-24 sm:bottom-6 flex flex-col gap-2.5 transition-opacity duration-300 ${calmCruise ? 'opacity-72' : 'opacity-100'}`}>
        <NovaComms
          message={novaMessage}
          voiceEnabled={voiceTts}
          onToggleVoice={onToggleVoiceTts}
        />

        <div className="glass-panel rounded-xl px-4 py-3 flex items-end gap-5">
          <div>
            <div className="text-[10px] tracking-widest text-slate-400 uppercase font-display">
              Airspeed
            </div>
            <div className="font-hud text-2xl font-bold text-white leading-none mt-0.5">
              {speedKts}
              <span className="text-[11px] font-normal text-cyan-300 ml-1">KTS</span>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-700/70" />

          <div>
            <div className="text-[10px] tracking-widest text-slate-400 uppercase font-display">
              Altitude
            </div>
            <div className="font-hud text-2xl font-bold text-white leading-none mt-0.5">
              {altM}
              <span className="text-[11px] font-normal text-slate-300 ml-1">M</span>
            </div>
          </div>

          <div className="h-8 w-px bg-slate-700/70" />

          <div>
            <div className="text-[10px] tracking-widest text-slate-400 uppercase font-display">
              Load
            </div>
            <div className={`font-hud text-lg font-bold leading-none mt-1 ${Math.abs(t.gForce) > 4.2 ? 'text-amber-300' : 'text-cyan-200'}`}>
              {gVal}G
            </div>
          </div>
        </div>

        {/* Throttle & Boost Meters */}
        <div className="glass-panel rounded-lg px-3.5 py-2 flex items-center gap-4">
          <div className="flex-1 min-w-[95px]">
            <div className="flex justify-between text-[10px] font-hud text-slate-300 mb-1">
              <span>THR</span>
              <span>{throttlePct}%</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-cyan-400 rounded-full"
                style={{ width: `${throttlePct}%` }}
              />
            </div>
          </div>

          <div className="flex-1 min-w-[95px]">
            <div className="flex justify-between text-[10px] font-hud text-amber-300 mb-1">
              <span>BOOST</span>
              <span>{boostPct}%</span>
            </div>
            <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 rounded-full"
                style={{ width: `${boostPct}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-Center Contextual Hint (appears only when relevant) */}
      {hud.contextualHint && !isMobile && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 text-[11px] text-slate-200/90 hud-text-shadow whitespace-nowrap">
          {hud.contextualHint}
        </div>
      )}

      {/* Bottom-Right: Live Vector Minimap + Radar AGL */}
      <div className={`fixed right-4 bottom-24 sm:bottom-6 flex flex-col items-end gap-1.5 transition-opacity duration-300 ${calmCruise ? 'opacity-72' : 'opacity-100'}`}>
        <div className="glass-panel rounded-full p-1.5">
          <svg width="96" height="96" viewBox="0 0 96 96" aria-label="Flight Radar Minimap">
            <circle cx="48" cy="48" r="45" fill="rgba(5,12,24,0.85)" stroke="rgba(34,211,238,0.3)" strokeWidth="1" />
            <circle cx="48" cy="48" r="26" fill="none" stroke="rgba(148,163,184,0.18)" strokeDasharray="2 3" />
            <line x1="48" y1="6" x2="48" y2="90" stroke="rgba(148,163,184,0.14)" />
            <line x1="6" y1="48" x2="90" y2="48" stroke="rgba(148,163,184,0.14)" />

            {/* Airport runway indicator */}
            <rect
              x={airportPt.x - 2}
              y={airportPt.y - 6}
              width="4"
              height="12"
              rx="1"
              fill="#94a3b8"
            />

            {/* Active Waypoint */}
            {wpPt && (
              <circle cx={wpPt.x} cy={wpPt.y} r="4" fill="#f59e0b" />
            )}

            {/* Player Heading Arrow */}
            <g transform={`translate(48 48) rotate(${heading})`}>
              <polygon points="0,-7 5,5 0,2 -5,5" fill="#22d3ee" />
            </g>
          </svg>
        </div>
        <span className="text-[10px] font-hud text-slate-300 hud-text-shadow">
          AGL {aglM}M · {hud.cameraMode.toUpperCase()}
        </span>
      </div>

      {/* Mobile Touch Controls (Virtual Joystick + Throttle + Boost/Brake) */}
      {isMobile && (
        <>
          {/* Landscape lock hint on portrait phones */}
          <div className="sm:hidden fixed inset-x-4 top-16 glass-panel rounded-lg px-3 py-1.5 text-center text-[11px] text-amber-200 portrait:block landscape:hidden">
            Rotate device to landscape for full cockpit view
          </div>

          {/* Left Virtual Joystick */}
          <div
            className="pointer-events-auto fixed left-5 bottom-4 w-28 h-28 rounded-full glass-panel border border-cyan-400/40 flex items-center justify-center touch-none"
            onPointerDown={handleStickStart}
            onPointerMove={handleStickMove}
            onPointerUp={handleStickEnd}
            onPointerCancel={handleStickEnd}
            aria-label="Flight Stick"
          >
            <div
              className="w-11 h-11 rounded-full bg-cyan-400/35 border border-cyan-300"
              style={{ transform: `translate(${stickPos.x}px, ${stickPos.y}px)` }}
            />
          </div>

          {/* Right Throttle Slider + Action Buttons */}
          <div className="pointer-events-auto fixed right-5 bottom-4 flex items-end gap-2.5">
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onPointerDown={() => onMobileInputChange({ boost: true })}
                onPointerUp={() => onMobileInputChange({ boost: false })}
                onPointerLeave={() => onMobileInputChange({ boost: false })}
                className="w-14 h-12 rounded-xl btn-amber font-display font-bold text-xs"
              >
                BOOST
              </button>
              <button
                type="button"
                onPointerDown={() => onMobileInputChange({ airbrake: true })}
                onPointerUp={() => onMobileInputChange({ airbrake: false })}
                onPointerLeave={() => onMobileInputChange({ airbrake: false })}
                className="w-14 h-11 rounded-xl glass-panel border border-slate-500/50 font-display font-bold text-[11px] text-slate-200"
              >
                BRAKE
              </button>
            </div>
            <div className="glass-panel rounded-xl px-2 py-2.5 flex flex-col items-center gap-1">
              <span className="text-[9px] font-hud text-cyan-300">THR</span>
              <input
                type="range"
                min={0}
                max={100}
                value={throttlePct}
                aria-label="Throttle slider"
                onChange={(e) => onMobileInputChange({ throttle: Number(e.target.value) / 100 })}
                className="w-20 sky-slider"
                style={{ writingMode: 'vertical-lr', direction: 'rtl', height: '84px', width: '16px' }}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
};
