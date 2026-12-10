export type GameModeId =
  | 'free-flight'
  | 'ring-rush'
  | 'mission-landing'
  | 'mission-canyon'
  | 'mission-delivery'
  | 'mission-chase'
  | 'daily-challenge'
  | 'ghost-race';

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold' | 'platinum';

export interface RingWaypoint {
  x: number;
  y: number;
  z: number;
  radius: number;
  headingRad: number;
}

export interface GameModeMeta {
  id: GameModeId;
  category: 'open' | 'race' | 'mission';
  name: string;
  shortLabel: string;
  description: string;
  timeLimitSec: number; // 0 = no limit
  baseXp: number;
  baseSkybits: number;
  medalScores: {
    bronze: number;
    silver: number;
    gold: number;
    platinum: number;
  };
}

export const GAME_MODES: GameModeMeta[] = [
  {
    id: 'free-flight',
    category: 'open',
    name: 'Free Flight',
    shortLabel: 'Free Flight',
    description: 'Explore the sunlit archipelago, coastal cliffs, clouds, and island airfield at your own pace.',
    timeLimitSec: 0,
    baseXp: 80,
    baseSkybits: 35,
    medalScores: { bronze: 500, silver: 1200, gold: 2200, platinum: 3500 },
  },
  {
    id: 'ring-rush',
    category: 'race',
    name: 'Ring Rush',
    shortLabel: 'Ring Rush',
    description: 'Thread 12 glowing sky rings across the bay and ridge line before the clock runs out.',
    timeLimitSec: 95,
    baseXp: 160,
    baseSkybits: 85,
    medalScores: { bronze: 1400, silver: 2400, gold: 3400, platinum: 4200 },
  },
  {
    id: 'daily-challenge',
    category: 'race',
    name: 'Daily Challenge',
    shortLabel: 'Daily Run',
    description: 'Today’s seeded archipelago slalom course. Same layout for every pilot — beat the local leaderboard.',
    timeLimitSec: 90,
    baseXp: 210,
    baseSkybits: 120,
    medalScores: { bronze: 1500, silver: 2500, gold: 3500, platinum: 4400 },
  },
  {
    id: 'ghost-race',
    category: 'race',
    name: 'Ghost Race',
    shortLabel: 'Ghost Race',
    description: 'Race wing-to-wing against your personal best translucent ghost flight along the coastal circuit.',
    timeLimitSec: 95,
    baseXp: 180,
    baseSkybits: 95,
    medalScores: { bronze: 1500, silver: 2500, gold: 3500, platinum: 4300 },
  },
  {
    id: 'mission-landing',
    category: 'mission',
    name: 'Precision Landing',
    shortLabel: 'Landing',
    description: 'Align on final approach, manage throttle and flare smoothly onto the island airstrip touchdown zone.',
    timeLimitSec: 85,
    baseXp: 170,
    baseSkybits: 90,
    medalScores: { bronze: 1200, silver: 2100, gold: 3000, platinum: 3800 },
  },
  {
    id: 'mission-canyon',
    category: 'mission',
    name: 'Canyon Low-Alt Run',
    shortLabel: 'Canyon Run',
    description: 'Stay below 85m radar altitude while threading tight coastal valley checkpoints at high speed.',
    timeLimitSec: 85,
    baseXp: 190,
    baseSkybits: 105,
    medalScores: { bronze: 1500, silver: 2400, gold: 3300, platinum: 4100 },
  },
  {
    id: 'mission-delivery',
    category: 'mission',
    name: 'Island Supply Drop',
    shortLabel: 'Supply Drop',
    description: 'Fly over 3 remote coastal beacons and press F (or Drop button) to air-drop supply crates on target.',
    timeLimitSec: 110,
    baseXp: 185,
    baseSkybits: 100,
    medalScores: { bronze: 1300, silver: 2200, gold: 3100, platinum: 3900 },
  },
  {
    id: 'mission-chase',
    category: 'mission',
    name: 'Interceptor Chase',
    shortLabel: 'Target Chase',
    description: 'Stay locked within 130m of the rogue recon drone across the peaks until the telemetry scan hits 100%.',
    timeLimitSec: 100,
    baseXp: 200,
    baseSkybits: 115,
    medalScores: { bronze: 1500, silver: 2400, gold: 3400, platinum: 4200 },
  },
];

export function getModeMeta(id: GameModeId): GameModeMeta {
  return GAME_MODES.find((m) => m.id === id) ?? GAME_MODES[0];
}

export function getDailySeedString(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function hashStringToSeed(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
