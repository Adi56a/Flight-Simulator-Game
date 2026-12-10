export const PHYSICS_CONFIG = {
  fixedDt: 1 / 60,
  maxFrameDt: 0.05,
  gravity: 9.81,
  airDensitySeaLevel: 1.225,
  airDensityScaleHeight: 4500, // gentler altitude thinning for arcade-sim feel
  inputSmoothing: 10.5, // exponential response for weighty controls
  boostMax: 100,
  boostDrainRate: 28, // per second
  boostRechargeRate: 13, // per second
  airbrakeDragMultiplier: 2.8,
  groundCollisionMargin: 2.2,
  waterCollisionY: 1.4,
  landingMaxVerticalSpeed: 9.5, // m/s sink rate for safe touchdown
  landingMaxBankDeg: 18,
  landingMaxPitchDeg: 22,
  rewindSeconds: 5,
  rewindBufferSize: 300, // 5 seconds at 60Hz
  ghostRecordHz: 15,
  maxAltitude: 1400,
  fovMin: 70,
  fovMax: 95,
} as const;
