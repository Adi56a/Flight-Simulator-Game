import React, { useState } from 'react';
import { X, Download, Upload, RotateCcw } from 'lucide-react';
import { TimeOfDayId } from '../config/world';
import {
  ColorblindMode,
  DEFAULT_KEY_BINDINGS,
  GameSettings,
  GraphicsQuality,
  KeyBindings,
  SaveData,
  exportSaveJson,
  importSaveJson,
} from '../services/saveService';

interface SettingsModalProps {
  save: SaveData;
  onUpdateSettings: (patch: Partial<GameSettings>) => void;
  onImportSave: (imported: SaveData) => void;
  onClose: () => void;
  onUiClick: () => void;
}

const KEY_LABELS: Array<{ key: keyof KeyBindings; label: string }> = [
  { key: 'pitchDown', label: 'Pitch Down' },
  { key: 'pitchUp', label: 'Pitch Up' },
  { key: 'rollLeft', label: 'Roll Left' },
  { key: 'rollRight', label: 'Roll Right' },
  { key: 'yawLeft', label: 'Yaw Left' },
  { key: 'yawRight', label: 'Yaw Right' },
  { key: 'throttleUp', label: 'Throttle Up' },
  { key: 'throttleDown', label: 'Throttle Down' },
  { key: 'boost', label: 'Boost' },
  { key: 'airbrake', label: 'Airbrake' },
  { key: 'rewind', label: 'Rewind 5s' },
  { key: 'camera', label: 'Camera View' },
  { key: 'photo', label: 'Photo Mode' },
  { key: 'dropCrate', label: 'Drop Crate' },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  save,
  onUpdateSettings,
  onImportSave,
  onClose,
  onUiClick,
}) => {
  const s = save.settings;
  const [tab, setTab] = useState<'flight' | 'graphics' | 'controls' | 'save'>('flight');
  const [listeningKey, setListeningKey] = useState<keyof KeyBindings | null>(null);
  const [importText, setImportText] = useState('');
  const [saveStatus, setSaveStatus] = useState<string | null>(null);

  const startRemap = (bindingKey: keyof KeyBindings) => {
    setListeningKey(bindingKey);
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      window.removeEventListener('keydown', handler, true);
      setListeningKey(null);
      onUpdateSettings({
        keyBindings: { ...s.keyBindings, [bindingKey]: e.code },
      });
    };
    window.addEventListener('keydown', handler, true);
  };

  const handleExport = () => {
    const json = exportSaveJson(save);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'skydrift-save.json';
    a.click();
    URL.revokeObjectURL(url);
    setSaveStatus('Save file downloaded (skydrift-save.json).');
  };

  const handleImport = () => {
    if (!importText.trim()) {
      setSaveStatus('Paste a valid SKYDRIFT JSON save first.');
      return;
    }
    const parsed = importSaveJson(importText);
    if (!parsed) {
      setSaveStatus('Invalid save JSON format.');
      return;
    }
    onImportSave(parsed);
    setImportText('');
    setSaveStatus('Progress & settings imported successfully!');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#030712]/78"
      role="dialog"
      aria-modal="true"
      aria-label="Game Settings"
    >
      <div className="glass-panel-strong rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h2 className="font-display font-bold text-lg tracking-wider text-white">
            FLIGHT & SYSTEM SETTINGS
          </h2>
          <button
            type="button"
            aria-label="Close Settings"
            onClick={() => {
              onUiClick();
              onClose();
            }}
            className="w-8 h-8 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/60 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1.5 px-6 py-3 border-b border-slate-800/80 bg-slate-950/40 overflow-x-auto">
          {([
            ['flight', 'Flight & Audio'],
            ['graphics', 'Graphics & Accessibility'],
            ['controls', 'Control Remapping'],
            ['save', 'Save Data'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                onUiClick();
                setTab(id);
              }}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                tab === id
                  ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 flex flex-col gap-5">
          {tab === 'flight' && (
            <>
              {/* Adaptive Flight Assist Slider (Core Differentiator) */}
              <div className="p-4 rounded-xl bg-slate-900/65 border border-cyan-500/30">
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="flight-assist-slider" className="text-sm font-display font-bold text-white">
                    Adaptive Flight Assist
                  </label>
                  <span className="font-hud text-sm text-cyan-300">{s.flightAssist}%</span>
                </div>
                <input
                  id="flight-assist-slider"
                  type="range"
                  min={0}
                  max={100}
                  value={s.flightAssist}
                  onChange={(e) => onUpdateSettings({ flightAssist: Number(e.target.value) })}
                  className="w-full sky-slider"
                />
                <div className="flex justify-between text-[11px] text-slate-400 mt-1.5">
                  <span>0% Simulator (Real stalls & G-forces)</span>
                  <span>100% Arcade (Auto-level & stall guard)</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/55 border border-slate-800 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">Invert Pitch (Y Axis)</span>
                  <input
                    type="checkbox"
                    checked={s.invertY}
                    onChange={(e) => onUpdateSettings({ invertY: e.target.checked })}
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/55 border border-slate-800 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">NOVA Voice (Text-to-Speech)</span>
                  <input
                    type="checkbox"
                    checked={s.voiceTts}
                    onChange={(e) => onUpdateSettings({ voiceTts: e.target.checked })}
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/55 border border-slate-800 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">Live Day / Night Cycle</span>
                  <input
                    type="checkbox"
                    checked={s.dayNightCycle}
                    onChange={(e) => onUpdateSettings({ dayNightCycle: e.target.checked })}
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/55 border border-slate-800 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">Mobile Gyroscope Tilt</span>
                  <input
                    type="checkbox"
                    checked={s.gyroSteering}
                    onChange={(e) => onUpdateSettings({ gyroSteering: e.target.checked })}
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
              </div>

              {/* Audio Volume Sliders */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {([
                  ['masterVolume', 'Master Volume'],
                  ['engineVolume', 'Engine & Wind'],
                  ['musicVolume', 'Ambient Music'],
                ] as const).map(([field, label]) => (
                  <div key={field} className="p-3 rounded-lg bg-slate-900/55 border border-slate-800">
                    <div className="flex justify-between text-xs mb-2">
                      <span className="text-slate-300">{label}</span>
                      <span className="font-hud text-cyan-300">{Math.round(s[field] * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      aria-label={label}
                      value={Math.round(s[field] * 100)}
                      onChange={(e) => onUpdateSettings({ [field]: Number(e.target.value) / 100 })}
                      className="w-full sky-slider"
                    />
                  </div>
                ))}
              </div>
            </>
          )}

          {tab === 'graphics' && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <label htmlFor="gfx-quality" className="block text-xs font-semibold text-slate-300 mb-2">
                    Graphics Quality
                  </label>
                  <select
                    id="gfx-quality"
                    value={s.graphicsQuality}
                    onChange={(e) => onUpdateSettings({ graphicsQuality: e.target.value as GraphicsQuality })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="auto">Auto (Measures FPS)</option>
                    <option value="low">Low (Max FPS, No Bloom)</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="ultra">Ultra</option>
                  </select>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <label htmlFor="tod-select" className="block text-xs font-semibold text-slate-300 mb-2">
                    Time of Day
                  </label>
                  <select
                    id="tod-select"
                    value={s.timeOfDay}
                    onChange={(e) => onUpdateSettings({ timeOfDay: e.target.value as TimeOfDayId })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="dawn">Dawn</option>
                    <option value="day">High Noon</option>
                    <option value="sunset">Golden Hour</option>
                    <option value="night">Starlight Night</option>
                  </select>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <label htmlFor="cb-mode" className="block text-xs font-semibold text-slate-300 mb-2">
                    Colorblind Filter
                  </label>
                  <select
                    id="cb-mode"
                    value={s.colorblindMode}
                    onChange={(e) => onUpdateSettings({ colorblindMode: e.target.value as ColorblindMode })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="none">Off (Standard)</option>
                    <option value="protanopia">Protanopia</option>
                    <option value="deuteranopia">Deuteranopia</option>
                    <option value="tritanopia">Tritanopia</option>
                  </select>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-900/60 border border-slate-800">
                  <div className="flex justify-between text-xs mb-2">
                    <label htmlFor="hud-scale" className="font-semibold text-slate-300">HUD Scale</label>
                    <span className="font-hud text-cyan-300">{Math.round(s.hudScale * 100)}%</span>
                  </div>
                  <input
                    id="hud-scale"
                    type="range"
                    min={85}
                    max={115}
                    value={Math.round(s.hudScale * 100)}
                    onChange={(e) => onUpdateSettings({ hudScale: Number(e.target.value) / 100 })}
                    className="w-full sky-slider"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/55 border border-slate-800 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">Reduced Motion (No shake/aberration)</span>
                  <input
                    type="checkbox"
                    checked={s.reducedMotion}
                    onChange={(e) => onUpdateSettings({ reducedMotion: e.target.checked })}
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
                <label className="flex items-center justify-between p-3 rounded-lg bg-slate-900/55 border border-slate-800 cursor-pointer">
                  <span className="text-xs font-medium text-slate-200">Show Live FPS Counter</span>
                  <input
                    type="checkbox"
                    checked={s.showFps}
                    onChange={(e) => onUpdateSettings({ showFps: e.target.checked })}
                    className="accent-cyan-400 w-4 h-4"
                  />
                </label>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-slate-400">
                  Click any binding and press a new key. Gamepads and touch sticks work automatically.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onUiClick();
                    onUpdateSettings({ keyBindings: { ...DEFAULT_KEY_BINDINGS } });
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-400/50 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Defaults
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {KEY_LABELS.map(({ key, label }) => {
                  const waiting = listeningKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => startRemap(key)}
                      className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                        waiting
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-900/65 border-slate-800 hover:border-cyan-400/50 text-slate-200'
                      }`}
                    >
                      <span>{label}</span>
                      <span className="font-hud text-[11px] text-cyan-300">
                        {waiting ? 'PRESS...' : s.keyBindings[key].replace('Key', '')}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'save' && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onUiClick();
                    handleExport();
                  }}
                  className="px-4 py-2 rounded-lg btn-cyan text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export Save JSON
                </button>
                {saveStatus && <span className="text-xs text-emerald-300">{saveStatus}</span>}
              </div>

              <div>
                <label htmlFor="import-save-area" className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Import Save JSON
                </label>
                <textarea
                  id="import-save-area"
                  rows={5}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="Paste exported SKYDRIFT JSON here..."
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    onUiClick();
                    handleImport();
                  }}
                  className="mt-2 px-4 py-2 rounded-lg btn-amber text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  Import Save
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
