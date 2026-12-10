export type AircraftId = 'prop' | 'jet' | 'stunt';

export interface AircraftSpec {
  id: AircraftId;
  name: string;
  archetype: string;
  tagline: string;
  unlockLevel: number;
  skybitsCost: number;
  // Display stats (0-100)
  stats: {
    speed: number;
    agility: number;
    stability: number;
    boost: number;
  };
  // Physics tuning
  mass: number; // kg
  maxThrust: number; // N
  boostThrust: number; // N added during boost
  wingArea: number; // m^2
  liftCoeff: number;
  dragCoeff: number;
  stallAoADeg: number;
  pitchRate: number; // rad/s
  rollRate: number; // rad/s
  yawRate: number; // rad/s
  cruiseSpeed: number; // m/s
  maxSpeed: number; // m/s
  stallSpeed: number; // m/s
  engineType: 'prop' | 'jet';
}

export interface PaintSkin {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  accent: string;
  metalness: number;
  roughness: number;
  cost: number;
  unlockLevel: number;
  seasonTier?: number;
}

export interface TrailStyle {
  id: string;
  name: string;
  color: string;
  secondaryColor: string;
  cost: number;
  unlockLevel: number;
  seasonTier?: number;
}

export const AIRCRAFT_LIST: AircraftSpec[] = [
  {
    id: 'prop',
    name: 'Skylark S-2',
    archetype: 'Light Prop',
    tagline: 'Forgiving coastal bush plane with crisp low-speed lift and effortless landings.',
    unlockLevel: 1,
    skybitsCost: 0,
    stats: { speed: 52, agility: 74, stability: 94, boost: 65 },
    mass: 950,
    maxThrust: 9200,
    boostThrust: 6500,
    wingArea: 16.5,
    liftCoeff: 1.38,
    dragCoeff: 0.036,
    stallAoADeg: 19,
    pitchRate: 1.85,
    rollRate: 2.65,
    yawRate: 1.05,
    cruiseSpeed: 54,
    maxSpeed: 88,
    stallSpeed: 22,
    engineType: 'prop',
  },
  {
    id: 'stunt',
    name: 'Viper Edge 540',
    archetype: 'Stunt Plane',
    tagline: 'Razor-sharp aerobatic airframe built for snap rolls, canyon carving, and ring chains.',
    unlockLevel: 2,
    skybitsCost: 350,
    stats: { speed: 70, agility: 98, stability: 76, boost: 80 },
    mass: 840,
    maxThrust: 11800,
    boostThrust: 8800,
    wingArea: 14.2,
    liftCoeff: 1.48,
    dragCoeff: 0.033,
    stallAoADeg: 23,
    pitchRate: 2.6,
    rollRate: 4.1,
    yawRate: 1.45,
    cruiseSpeed: 68,
    maxSpeed: 108,
    stallSpeed: 24,
    engineType: 'prop',
  },
  {
    id: 'jet',
    name: 'Valkyrie X-9',
    archetype: 'Interceptor Jet',
    tagline: 'Swept-wing afterburner jet with blistering top speed, high-G vapor trails, and wide turns.',
    unlockLevel: 4,
    skybitsCost: 750,
    stats: { speed: 98, agility: 68, stability: 82, boost: 96 },
    mass: 2100,
    maxThrust: 29500,
    boostThrust: 24000,
    wingArea: 18.0,
    liftCoeff: 1.15,
    dragCoeff: 0.024,
    stallAoADeg: 17,
    pitchRate: 1.65,
    rollRate: 2.85,
    yawRate: 0.78,
    cruiseSpeed: 102,
    maxSpeed: 168,
    stallSpeed: 36,
    engineType: 'jet',
  },
];

export const PAINT_SKINS: PaintSkin[] = [
  {
    id: 'arctic-cyan',
    name: 'Arctic Cyan',
    primary: '#e8eef5',
    secondary: '#132238',
    accent: '#22d3ee',
    metalness: 0.32,
    roughness: 0.34,
    cost: 0,
    unlockLevel: 1,
  },
  {
    id: 'solar-amber',
    name: 'Solar Flare',
    primary: '#f8fafc',
    secondary: '#1e293b',
    accent: '#f59e0b',
    metalness: 0.35,
    roughness: 0.3,
    cost: 150,
    unlockLevel: 1,
  },
  {
    id: 'crimson-corsair',
    name: 'Crimson Wing',
    primary: '#dc2626',
    secondary: '#f1f5f9',
    accent: '#fbbf24',
    metalness: 0.28,
    roughness: 0.32,
    cost: 220,
    unlockLevel: 2,
  },
  {
    id: 'obsidian-stealth',
    name: 'Obsidian Night',
    primary: '#1e2430',
    secondary: '#0f172a',
    accent: '#38bdf8',
    metalness: 0.55,
    roughness: 0.48,
    cost: 340,
    unlockLevel: 3,
  },
  {
    id: 'emerald-coast',
    name: 'Coastline Teal',
    primary: '#0f766e',
    secondary: '#f0fdfa',
    accent: '#fb923c',
    metalness: 0.34,
    roughness: 0.32,
    cost: 280,
    unlockLevel: 2,
    seasonTier: 2,
  },
  {
    id: 'gilded-ace',
    name: 'Gilded Horizon',
    primary: '#d97706',
    secondary: '#18181b',
    accent: '#fef08a',
    metalness: 0.78,
    roughness: 0.2,
    cost: 520,
    unlockLevel: 5,
    seasonTier: 5,
  },
];

export const TRAIL_STYLES: TrailStyle[] = [
  {
    id: 'vapor-white',
    name: 'Pure Vapor',
    color: '#e2f1ff',
    secondaryColor: '#94a3b8',
    cost: 0,
    unlockLevel: 1,
  },
  {
    id: 'cyan-ion',
    name: 'Cyan Stream',
    color: '#22d3ee',
    secondaryColor: '#0284c7',
    cost: 120,
    unlockLevel: 1,
  },
  {
    id: 'amber-flare',
    name: 'Amber Ribbon',
    color: '#fbbf24',
    secondaryColor: '#ea580c',
    cost: 180,
    unlockLevel: 2,
  },
  {
    id: 'rose-aerobatic',
    name: 'Crimson Smoke',
    color: '#fb7185',
    secondaryColor: '#e11d48',
    cost: 240,
    unlockLevel: 3,
    seasonTier: 3,
  },
  {
    id: 'emerald-aurora',
    name: 'Aurora Jade',
    color: '#34d399',
    secondaryColor: '#06b6d4',
    cost: 300,
    unlockLevel: 4,
    seasonTier: 4,
  },
];

export function getAircraftSpec(id: AircraftId): AircraftSpec {
  return AIRCRAFT_LIST.find((a) => a.id === id) ?? AIRCRAFT_LIST[0];
}

export function getSkinById(id: string): PaintSkin {
  return PAINT_SKINS.find((s) => s.id === id) ?? PAINT_SKINS[0];
}

export function getTrailById(id: string): TrailStyle {
  return TRAIL_STYLES.find((t) => t.id === id) ?? TRAIL_STYLES[0];
}
