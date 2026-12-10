export interface SeasonTier {
  tier: number;
  xpRequired: number;
  freeReward: {
    label: string;
    type: 'skybits' | 'skin' | 'trail';
    value: string | number;
  };
  premiumReward: {
    label: string;
    type: 'skybits' | 'skin' | 'trail';
    value: string | number;
  };
}

export interface ShopBundle {
  id: string;
  name: string;
  description: string;
  priceLabel: string;
  skybitsCost?: number;
  cosmeticOnly: true;
  rewards: {
    skybits?: number;
    skins?: string[];
    trails?: string[];
    premiumPass?: boolean;
  };
}

export interface DailyStreakReward {
  day: number;
  skybits: number;
  xp: number;
  label: string;
}

export const MAX_PILOT_LEVEL = 50;

export function xpForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_PILOT_LEVEL, Math.floor(level)));
  return Math.round(250 * Math.pow(clamped - 1, 1.32));
}

export function computeLevelFromXp(totalXp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progress: number;
} {
  let level = 1;
  while (level < MAX_PILOT_LEVEL && totalXp >= xpForLevel(level + 1)) {
    level++;
  }
  const base = xpForLevel(level);
  const next = level < MAX_PILOT_LEVEL ? xpForLevel(level + 1) : base + 1000;
  const currentLevelXp = Math.max(0, totalXp - base);
  const span = Math.max(1, next - base);
  return {
    level,
    currentLevelXp,
    nextLevelXp: span,
    progress: level >= MAX_PILOT_LEVEL ? 1 : Math.min(1, currentLevelXp / span),
  };
}

export const SEASON_PASS_TIERS: SeasonTier[] = [
  {
    tier: 1,
    xpRequired: 200,
    freeReward: { label: '100 Skybits', type: 'skybits', value: 100 },
    premiumReward: { label: 'Cyan Stream Trail', type: 'trail', value: 'cyan-ion' },
  },
  {
    tier: 2,
    xpRequired: 550,
    freeReward: { label: '150 Skybits', type: 'skybits', value: 150 },
    premiumReward: { label: 'Coastline Teal Paint', type: 'skin', value: 'emerald-coast' },
  },
  {
    tier: 3,
    xpRequired: 1000,
    freeReward: { label: '200 Skybits', type: 'skybits', value: 200 },
    premiumReward: { label: 'Crimson Smoke Trail', type: 'trail', value: 'rose-aerobatic' },
  },
  {
    tier: 4,
    xpRequired: 1600,
    freeReward: { label: '250 Skybits', type: 'skybits', value: 250 },
    premiumReward: { label: 'Aurora Jade Trail', type: 'trail', value: 'emerald-aurora' },
  },
  {
    tier: 5,
    xpRequired: 2300,
    freeReward: { label: '400 Skybits', type: 'skybits', value: 400 },
    premiumReward: { label: 'Gilded Horizon Paint', type: 'skin', value: 'gilded-ace' },
  },
];

export const SHOP_BUNDLES: ShopBundle[] = [
  {
    id: 'bundle-aerobatic-pack',
    name: 'Aerobatic Showcase Pack',
    description: 'Cosmetic Crimson Wing livery + Amber Ribbon smoke trail + 300 Skybits.',
    priceLabel: '320 Skybits',
    skybitsCost: 320,
    cosmeticOnly: true,
    rewards: { skins: ['crimson-corsair'], trails: ['amber-flare'], skybits: 100 },
  },
  {
    id: 'bundle-night-ops',
    name: 'Night Wing Cosmetics',
    description: 'Cosmetic Obsidian Night matte livery + Cyan Stream vapor trail.',
    priceLabel: '420 Skybits',
    skybitsCost: 420,
    cosmeticOnly: true,
    rewards: { skins: ['obsidian-stealth'], trails: ['cyan-ion'] },
  },
  {
    id: 'bundle-season-pass-premium',
    name: 'Horizon Season Pass (Cosmetic)',
    description: 'Unlocks the Premium cosmetic track across all 5 Season Tiers. Zero gameplay advantages.',
    priceLabel: '$4.99 (Demo Free)',
    cosmeticOnly: true,
    rewards: { premiumPass: true, skybits: 250 },
  },
];

export const DAILY_STREAK_REWARDS: DailyStreakReward[] = [
  { day: 1, skybits: 75, xp: 60, label: 'Day 1' },
  { day: 2, skybits: 110, xp: 80, label: 'Day 2' },
  { day: 3, skybits: 150, xp: 100, label: 'Day 3' },
  { day: 4, skybits: 200, xp: 130, label: 'Day 4' },
  { day: 5, skybits: 260, xp: 160, label: 'Day 5' },
  { day: 6, skybits: 320, xp: 200, label: 'Day 6' },
  { day: 7, skybits: 500, xp: 300, label: 'Day 7 Ace' },
];
