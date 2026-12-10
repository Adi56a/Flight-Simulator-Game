import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Radio } from 'lucide-react';
import { NovaMessage } from '../services/novaService';

interface NovaCommsProps {
  message: NovaMessage | null;
  voiceEnabled: boolean;
  onToggleVoice: () => void;
}

export const NovaComms: React.FC<NovaCommsProps> = ({
  message,
  voiceEnabled,
  onToggleVoice,
}) => {
  const [displayed, setDisplayed] = useState('');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!message) return;
    setVisible(true);
    setDisplayed('');
    let idx = 0;
    const text = message.text;
    const interval = window.setInterval(() => {
      idx += 2;
      setDisplayed(text.slice(0, idx));
      if (idx >= text.length) {
        window.clearInterval(interval);
      }
    }, 20);

    const fadeTimer = window.setTimeout(() => {
      setVisible(false);
    }, 10500);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(fadeTimer);
    };
  }, [message]);

  if (!message || !visible) return null;

  return (
    <div
      className="pointer-events-auto glass-panel rounded-lg px-3.5 py-2.5 max-w-[330px] border border-cyan-400/35 transition-opacity duration-300"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <div className="flex items-center gap-1.5">
          <Radio className="w-3.5 h-3.5 text-cyan-400" />
          <span className="font-display font-bold text-[11px] tracking-widest text-cyan-300">
            NOVA CO-PILOT
          </span>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label={voiceEnabled ? 'Mute NOVA voice' : 'Enable NOVA voice'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleVoice();
          }}
          className="text-slate-400 hover:text-cyan-300 transition-colors p-0.5"
        >
          {voiceEnabled ? <Volume2 className="w-3.5 h-3.5 text-cyan-300" /> : <VolumeX className="w-3.5 h-3.5" />}
        </button>
      </div>
      <p className="text-xs leading-relaxed text-slate-100">
        {displayed}
      </p>
    </div>
  );
};
