import React, { useState } from 'react';
import { Camera, Eye, EyeOff, X } from 'lucide-react';
import { PhotoFilterId } from '../core/GameEngine';

interface PhotoModeOverlayProps {
  activeFilter: PhotoFilterId;
  onSelectFilter: (filter: PhotoFilterId) => void;
  onDownloadScreenshot: () => void;
  onExit: () => void;
  onUiClick: () => void;
}

const FILTERS: Array<{ id: PhotoFilterId; label: string }> = [
  { id: 'none', label: 'Natural' },
  { id: 'cinematic', label: 'Cinematic' },
  { id: 'golden', label: 'Golden' },
  { id: 'vivid', label: 'Vivid' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'noir', label: 'Noir' },
];

export const PhotoModeOverlay: React.FC<PhotoModeOverlayProps> = ({
  activeFilter,
  onSelectFilter,
  onDownloadScreenshot,
  onExit,
  onUiClick,
}) => {
  const [hideHud, setHideHud] = useState(false);

  return (
    <div className="fixed inset-0 z-30 pointer-events-none flex flex-col justify-between p-5">
      {!hideHud && (
        <div className="flex items-center justify-between">
          <div className="glass-panel rounded-lg px-3.5 py-2 text-xs">
            <span className="font-display font-bold tracking-wider text-cyan-300">PHOTO MODE</span>
            <span className="text-slate-400 ml-3">Drag to orbit · Scroll to zoom</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onUiClick();
              onExit();
            }}
            className="pointer-events-auto px-3.5 py-2 rounded-lg glass-panel hover:border-cyan-400/50 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer"
          >
            <X className="w-4 h-4" />
            Resume Flight
          </button>
        </div>
      )}

      <div className="pointer-events-auto mx-auto flex flex-col items-center gap-2">
        <button
          type="button"
          onClick={() => {
            onUiClick();
            setHideHud((h) => !h);
          }}
          className="px-3 py-1 rounded-lg glass-panel text-[11px] text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          {hideHud ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          {hideHud ? 'Show Controls' : 'Hide HUD'}
        </button>

        {!hideHud && (
          <div className="glass-panel-strong rounded-xl px-4 py-3 flex flex-wrap items-center justify-center gap-2">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => {
                  onUiClick();
                  onSelectFilter(f.id);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  activeFilter === f.id
                    ? 'bg-cyan-500/25 border border-cyan-400 text-cyan-100'
                    : 'bg-slate-900/70 border border-slate-700 text-slate-300 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}

            <div className="w-px h-6 bg-slate-700 mx-1 hidden sm:block" />

            <button
              type="button"
              onClick={() => {
                onUiClick();
                onDownloadScreenshot();
              }}
              className="px-4 py-1.5 rounded-lg btn-amber text-xs font-display font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5" />
              Save PNG
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
