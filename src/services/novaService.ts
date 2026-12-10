export type NovaEvent =
  | 'mission_start'
  | 'near_miss'
  | 'perfect_landing'
  | 'crash'
  | 'ring_streak'
  | 'supply_drop'
  | 'idle'
  | 'complete';

export interface NovaContext {
  event: NovaEvent;
  mode: string;
  aircraft: string;
  speedKts: number;
  altitudeM: number;
  detail?: string;
}

export interface NovaMessage {
  id: number;
  text: string;
  source: 'gemini' | 'fallback';
  timestamp: number;
}

const FALLBACK_LINES: Record<NovaEvent, string[]> = {
  mission_start: [
    'NOVA online. Airframe nominal, winds calm over the bay — have a clean run out there.',
    'Clear skies ahead, pilot. Keep your energy up through the turns and watch the ridge line.',
    'Flight instruments green. Ease into the throttle and feel the airframe settle on the wing.',
  ],
  near_miss: [
    'Whoa, paint-scraping clearance! Nice reflexes pulling off that ridge.',
    'Terrain proximity cleared — my altimeter just skipped a beat, impressive recovery.',
    'Close shave over the deck! Keep a touch of lift in reserve around those cliffs.',
  ],
  perfect_landing: [
    'Butter touchdown right on the centerline — textbook flare, captain!',
    'Silky smooth landing on Runway 36. Ground crew is applauding from the tower.',
    'Clean flare and gentle sink rate. That landing belongs in the flight manual.',
  ],
  crash: [
    'Hull impact detected. Hit Rewind to jump back five seconds and rewrite that maneuver.',
    'Rough terrain encounter — tap R to rewind five seconds and try a wider line.',
    'Airframe down. Five-second rewind is ready whenever you want another shot.',
  ],
  ring_streak: [
    'Crisp ring chain! Keep your bank angle smooth and bleed minimal speed between gates.',
    'Dead-center through the hoops — your flight line is dialed in today.',
  ],
  supply_drop: [
    'Crate away and chute deployed! Beacon team confirms clean reception on the beach.',
    'Bullseye drop over the coastal outpost. Climbing out to the next beacon.',
  ],
  idle: [
    'Cruising nicely over the archipelago. Try threading the western canyon or buzzing the lighthouse.',
    'Airspeed steady and skies wide open. Tap C anytime to switch to cockpit view.',
    'Smooth flying out here. Boost is charged if you want to climb above the cloud deck.',
  ],
  complete: [
    'Mission complete! Solid airmanship from takeoff to finish line.',
    'Outstanding flight, pilot. Telemetry logged and rewards transferred to your hangar.',
  ],
};

class NovaServiceImpl {
  private cache = new Map<string, string>();
  private lastCallAt = 0;
  private lastIdleAt = 0;
  private messageCounter = 1;
  private fallbackIdx = 0;

  private pickFallback(event: NovaEvent): string {
    const list = FALLBACK_LINES[event] ?? FALLBACK_LINES.idle;
    const line = list[this.fallbackIdx % list.length];
    this.fallbackIdx++;
    return line;
  }

  public speak(text: string, enabled: boolean): void {
    if (!enabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.06;
      utter.pitch = 1.05;
      utter.volume = 0.85;
      window.speechSynthesis.speak(utter);
    } catch {
      // Ignore TTS failures on unsupported devices
    }
  }

  public async requestCallout(ctx: NovaContext, speakEnabled: boolean): Promise<NovaMessage | null> {
    const now = Date.now();
    // Enforce strict throttling: never spam API; idle at most once every 60s
    if (ctx.event === 'idle' && now - this.lastIdleAt < 60_000) {
      return null;
    }
    if (ctx.event !== 'mission_start' && ctx.event !== 'crash' && ctx.event !== 'complete' && now - this.lastCallAt < 12_000) {
      return null;
    }
    this.lastCallAt = now;
    if (ctx.event === 'idle') this.lastIdleAt = now;

    const cacheKey = `${ctx.event}:${ctx.mode}:${ctx.aircraft}:${Math.floor(ctx.altitudeM / 150)}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      const msg: NovaMessage = {
        id: this.messageCounter++,
        text: cached,
        source: 'gemini',
        timestamp: now,
      };
      this.speak(msg.text, speakEnabled);
      return msg;
    }

    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 4500);
      const res = await fetch('/api/nova', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ctx),
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        if (data.text && data.text.length > 4) {
          this.cache.set(cacheKey, data.text);
          const msg: NovaMessage = {
            id: this.messageCounter++,
            text: data.text,
            source: 'gemini',
            timestamp: Date.now(),
          };
          this.speak(msg.text, speakEnabled);
          return msg;
        }
      }
    } catch {
      // Offline, timed out, or unconfigured — use clean fallback line
    }

    const fallbackText = this.pickFallback(ctx.event);
    const msg: NovaMessage = {
      id: this.messageCounter++,
      text: fallbackText,
      source: 'fallback',
      timestamp: Date.now(),
    };
    this.speak(msg.text, speakEnabled);
    return msg;
  }
}

export const novaService = new NovaServiceImpl();
