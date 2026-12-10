export type TimeOfDayId = 'dawn' | 'day' | 'sunset' | 'night';

export interface TimeOfDayPreset {
  id: TimeOfDayId;
  label: string;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogColor: string;
  fogDensity: number;
  skyTop: string;
  skyHorizon: string;
  skySunGlow: string;
  waterDeep: string;
  waterShallow: string;
  starIntensity: number;
  exposure: number;
}

export const WORLD_CONFIG = {
  chunkSize: 320,
  chunkViewRadius: 3, // 7x7 streamed grid around camera/player
  chunkSegmentsHigh: 28,
  chunkSegmentsLow: 12,
  lodDistance: 560,
  waterLevel: 0,
  airportCenter: { x: 0, z: 0 },
  runwayHalfWidth: 26,
  runwayHalfLength: 210,
  runwayElevation: 14,
  treesPerChunkMax: 42,
  rocksPerChunkMax: 18,
  cloudCount: 54,
  cloudAltitudeMin: 165,
  cloudAltitudeMax: 330,
  worldRadiusForAmbient: 1400,
} as const;

export const TIME_OF_DAY_PRESETS: Record<TimeOfDayId, TimeOfDayPreset> = {
  dawn: {
    id: 'dawn',
    label: 'Dawn',
    sunElevationDeg: 12,
    sunAzimuthDeg: 72,
    sunColor: '#ffb578',
    sunIntensity: 2.35,
    hemiSky: '#8bb8e8',
    hemiGround: '#544a4c',
    hemiIntensity: 1.05,
    fogColor: '#e8b9a1',
    fogDensity: 0.00052,
    skyTop: '#2e548a',
    skyHorizon: '#f2be9f',
    skySunGlow: '#ffd7a3',
    waterDeep: '#103554',
    waterShallow: '#287a8c',
    starIntensity: 0.15,
    exposure: 1.08,
  },
  day: {
    id: 'day',
    label: 'High Noon',
    sunElevationDeg: 48,
    sunAzimuthDeg: 135,
    sunColor: '#fff5e0',
    sunIntensity: 2.85,
    hemiSky: '#9fd3ff',
    hemiGround: '#4e6352',
    hemiIntensity: 1.2,
    fogColor: '#b7dcf2',
    fogDensity: 0.00042,
    skyTop: '#1e69b8',
    skyHorizon: '#bee3f8',
    skySunGlow: '#fff4d2',
    waterDeep: '#0c4a6e',
    waterShallow: '#0ea5a4',
    starIntensity: 0.0,
    exposure: 1.05,
  },
  sunset: {
    id: 'sunset',
    label: 'Golden Hour',
    sunElevationDeg: 9,
    sunAzimuthDeg: 252,
    sunColor: '#ff9654',
    sunIntensity: 2.55,
    hemiSky: '#7d89c4',
    hemiGround: '#4a353b',
    hemiIntensity: 0.98,
    fogColor: '#e09172',
    fogDensity: 0.00056,
    skyTop: '#1d2d59',
    skyHorizon: '#ec926a',
    skySunGlow: '#ffcf86',
    waterDeep: '#0f2847',
    waterShallow: '#385f78',
    starIntensity: 0.2,
    exposure: 1.12,
  },
  night: {
    id: 'night',
    label: 'Starlight',
    sunElevationDeg: 24,
    sunAzimuthDeg: 210,
    sunColor: '#9bc4ff',
    sunIntensity: 1.15,
    hemiSky: '#3b5998',
    hemiGround: '#182234',
    hemiIntensity: 0.72,
    fogColor: '#122038',
    fogDensity: 0.00058,
    skyTop: '#050b18',
    skyHorizon: '#162947',
    skySunGlow: '#6ea8fe',
    waterDeep: '#061529',
    waterShallow: '#0d3154',
    starIntensity: 1.0,
    exposure: 1.18,
  },
};
