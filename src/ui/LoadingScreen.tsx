import React from 'react';

interface LoadingScreenProps {
  visible: boolean;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ visible }) => {
  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060b14] transition-opacity duration-300"
      role="status"
      aria-label="Loading SKYDRIFT"
    >
      <div className="flex flex-col items-center gap-5">
        {/* Bespoke inline SVG SKYDRIFT wing crest */}
        <svg width="260" height="72" viewBox="0 0 260 72" fill="none" aria-hidden="true">
          <path
            d="M16 44L62 22L108 32L66 36L16 44Z"
            fill="#22d3ee"
            fillOpacity="0.92"
          />
          <path
            d="M42 46L108 32L76 48L42 46Z"
            fill="#f59e0b"
            fillOpacity="0.95"
          />
          <text
            x="118"
            y="43"
            fill="#f8fafc"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="30"
            letterSpacing="4"
          >
            SKYDRIFT
          </text>
          <line x1="118" y1="52" x2="246" y2="52" stroke="#22d3ee" strokeOpacity="0.45" strokeWidth="1.5" />
        </svg>

        <div className="w-56 h-1 bg-slate-800 rounded-full overflow-hidden">
          <div
            className="h-full bg-cyan-400 rounded-full transition-all duration-700"
            style={{ width: '82%' }}
          />
        </div>
        <p className="text-xs tracking-[0.24em] text-slate-400 font-display uppercase">
          Generating Archipelago & Flight Systems
        </p>
      </div>
    </div>
  );
};
