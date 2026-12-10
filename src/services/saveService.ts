import { AircraftId } from '../config/aircraft';
import { GameModeId, getDailySeedString } from '../config/modes';
import { TimeOfDayId } from '../config/world';
import { GhostFrame } from '../physics/flightModel';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type ColorblindMode = 'none' | 'protanopia' | 'deuteranopia' | 'tritanopia';

export interface KeyBindings {
  pitchUp: string;
  pitchDown: string;
  rollLeft: string;
  rollRight: string;
  yawLeft: string;
  yawRight: string;
  throttleUp: string;
  throttleDown: string;
  boost: string;
  airbrake: string;
  rewind: string;
  camera: string;
  photo: string;
  dropCrate: string;
}

export interface GameSettings {
  graphicsQuality: GraphicsQuality;
  flightAssist: number; // 0-100
  invertY: boolean;
  timeOfDay: TimeOfDayId;
  dayNightCycle: boolean;
  masterVolume: number; // 0-1
  engineVolume: number; // 0-1
  musicVolume: number; // 0-1
  voiceTts: boolean;
  colorblindMode: ColorblindMode;
  reducedMotion: boolean;
  hudScale: number; // 0.85 - 1.2
  showFps: boolean;
  gyroSteering: boolean;
  keyBindings: KeyBindings;
}

export interface DailyLeaderboardEntry {
  pilot: string;
  score: number;
  timeSec: number;
  aircraft: AircraftId;
  isPlayer?: boolean;
}

export interface SaveData {
  version: number;
  pilotName: string;
  xp: number;
  skybits: number;
  selectedAircraft: AircraftId;
  unlockedAircraft: AircraftId[];
  selectedSkin: string;
  unlockedSkins: string[];
  selectedTrail: string;
  unlockedTrails: string[];
  premiumPassOwned: boolean;
  claimedFreeTiers: number[];
  claimedPremiumTiers: number[];
  streakCount: number;
  lastLoginDate: string; // YYYY-MM-DD
  claimedTodayStreak: boolean;
  bestScores: Partial<Record<GameModeId, number>>;
  dailyDate: string;
  dailyLeaderboard: DailyLeaderboardEntry[];
  ghostBestScore: number;
  ghostBestRun: GhostFrame[];
  settings: GameSettings;
}

const STORAGE_KEY = 'skydrift_save_v1';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  pitchUp: 'KeyS',
  pitchDown: 'KeyW',
  rollLeft: 'KeyA',
  rollRight: 'KeyD',
  yawLeft: 'KeyQ',
  yawRight: 'KeyE',
  throttleUp: 'ShiftLeft',
  throttleDown: 'ControlLeft',
  boost: 'Space',
  airbrake: 'KeyB',
  rewind: 'KeyR',
  camera: 'KeyC',
  photo: 'KeyP',
  dropCrate: 'KeyF',
};

export const DEFAULT_SETTINGS: GameSettings = {
  graphicsQuality: 'auto',
  flightAssist: 70,
  invertY: false,
  timeOfDay: 'day',
  dayNightCycle: false,
  masterVolume: 0.72,
  engineVolume: 0.65,
  musicVolume: 0.45,
  voiceTts: false,
  colorblindMode: 'none',
  reducedMotion: false,
  hudScale: 1,
  showFps: false,
  gyroSteering: false,
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

function seedDailyLeaderboard(): DailyLeaderboardEntry[] {
  return [
    { pilot: 'CAPT. VANCE', score: 3940, timeSec: 58.2, aircraft: 'jet' },
    { pilot: 'AERO_KAI', score: 3420, timeSec: 63.8, aircraft: 'stunt' },
    { pilot: 'LYRA_77', score: 2890, timeSec: 70.4, aircraft: 'stunt' },
    { pilot: 'COASTAL_FOX', score: 2210, timeSec: 77.9, aircraft: 'prop' },
  ];
}

export function createDefaultSave(): SaveData {
  const today = getDailySeedString();
  return {
    version: 1,
    pilotName: 'ACE PILOT',
    xp: 0,
    skybits: 250,
    selectedAircraft: 'prop',
    unlockedAircraft: ['prop'],
    selectedSkin: 'arctic-cyan',
    unlockedSkins: ['arctic-cyan'],
    selectedTrail: 'vapor-white',
    unlockedTrails: ['vapor-white'],
    premiumPassOwned: false,
    claimedFreeTiers: [],
    claimedPremiumTiers: [],
    streakCount: 1,
    lastLoginDate: today,
    claimedTodayStreak: false,
    bestScores: {},
    dailyDate: today,
    dailyLeaderboard: seedDailyLeaderboard(),
    ghostBestScore: 0,
    ghostBestRun: [],
    settings: { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } },
  };
}

export function loadSave(): SaveData {
  const base = createDefaultSave();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    const merged: SaveData = {
      ...base,
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
        keyBindings: {
          ...DEFAULT_KEY_BINDINGS,
          ...(parsed.settings?.keyBindings ?? {}),
        },
      },
    };

    // Refresh daily leaderboard & login streak if day rolled over
    const today = getDailySeedString();
    if (merged.dailyDate !== today) {
      merged.dailyDate = today;
      merged.dailyLeaderboard = seedDailyLeaderboard();
    }
    if (merged.lastLoginDate !== today) {
      const prev = new Date(`${merged.lastLoginDate}T00:00:00Z`).getTime();
      const cur = new Date(`${today}T00:00:00Z`).getTime();
      const diffDays = Math.round((cur - prev) / 86_400_000);
      merged.streakCount = diffDays === 1 ? Math.min(7, merged.streakCount + 1) : 1;
      merged.lastLoginDate = today;
      merged.claimedTodayStreak = false;
    }
    return merged;
  } catch {
    return base;
  }
}

export function persistSave(data: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Quota exceeded — trim ghost frames and retry
    try {
      const lighter = { ...data, ghostBestRun: data.ghostBestRun.slice(0, 400) };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(lighter));
    } catch {
      // Ignore storage failures in private browsing
    }
  }
}

export function exportSaveJson(data: SaveData): string {
  return JSON.stringify(data, null, 2);
}

export function importSaveJson(raw: string): SaveData | null {
  try {
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.xp !== 'number') {
      return null;
    }
    const base = createDefaultSave();
    const merged: SaveData = {
      ...base,
      ...parsed,
      settings: {
        ...DEFAULT_SETTINGS,
        ...(parsed.settings ?? {}),
        keyBindings: {
          ...DEFAULT_KEY_BINDINGS,
          ...(parsed.settings?.keyBindings ?? {}),
        },
      },
    };
    persistSave(merged);
    return merged;
  } catch {
    return null;
  }
}
