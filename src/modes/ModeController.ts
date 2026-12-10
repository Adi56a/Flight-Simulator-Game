import {
  GameModeId,
  MedalTier,
  RingWaypoint,
  getDailySeedString,
  getModeMeta,
  hashStringToSeed,
} from '../config/modes';
import { WORLD_CONFIG } from '../config/world';
import { getTerrainHeight, mulberry32 } from '../world/noise';

export interface DeliveryZone {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  delivered: boolean;
}

export interface TargetDroneState {
  active: boolean;
  x: number;
  y: number;
  z: number;
  headingRad: number;
  speed: number;
  phase: number;
  scanProgress: number; // 0..100
}

export interface RunResult {
  modeId: GameModeId;
  completed: boolean;
  score: number;
  timeSec: number;
  medal: MedalTier;
  xpEarned: number;
  skybitsEarned: number;
  summaryLine: string;
  ringsPassed: number;
  ringsTotal: number;
}

export interface ModeHudState {
  modeId: GameModeId;
  title: string;
  objectiveText: string;
  score: number;
  timeRemainingSec: number;
  elapsedSec: number;
  progressCurrent: number;
  progressTotal: number;
  canDropCrate: boolean;
  lowAltViolation: boolean;
  chaseLocked: boolean;
  chaseDistanceM: number;
  finished: boolean;
  result: RunResult | null;
}

export function evaluateMedal(modeId: GameModeId, score: number): MedalTier {
  const m = getModeMeta(modeId).medalScores;
  if (score >= m.platinum) return 'platinum';
  if (score >= m.gold) return 'gold';
  if (score >= m.silver) return 'silver';
  if (score >= m.bronze) return 'bronze';
  return 'none';
}

export function generateCourseRings(modeId: GameModeId, date = new Date()): RingWaypoint[] {
  const rings: RingWaypoint[] = [];

  if (modeId === 'mission-canyon') {
    // Low-altitude river canyon checkpoints
    for (let i = 0; i < 10; i++) {
      const z = -260 - i * 195;
      const x = Math.sin(z * 0.0028) * 260 - 520;
      const nextZ = z - 195;
      const nextX = Math.sin(nextZ * 0.0028) * 260 - 520;
      const ground = Math.max(WORLD_CONFIG.waterLevel, getTerrainHeight(x, z));
      rings.push({
        x,
        y: ground + 34 + (i % 2) * 10,
        z,
        radius: 26,
        headingRad: Math.atan2(-(nextX - x), -(nextZ - z)),
      });
    }
    return rings;
  }

  if (modeId === 'daily-challenge') {
    const seed = hashStringToSeed(`SKYDRIFT-${getDailySeedString(date)}`);
    const rng = mulberry32(seed);
    let curX = 0;
    let curZ = -180;
    let curHeading = 0;
    for (let i = 0; i < 12; i++) {
      curHeading += (rng() - 0.5) * 0.65;
      const stepDist = 220 + rng() * 90;
      curX += -Math.sin(curHeading) * stepDist;
      curZ += -Math.cos(curHeading) * stepDist;
      const ground = Math.max(WORLD_CONFIG.waterLevel, getTerrainHeight(curX, curZ));
      const alt = Math.max(ground + 42, 65 + rng() * 110);
      rings.push({
        x: curX,
        y: alt,
        z: curZ,
        radius: 28,
        headingRad: curHeading,
      });
    }
    return rings;
  }

  if (modeId === 'ring-rush' || modeId === 'ghost-race') {
    // Scenic archipelago circuit starting north of airport, curving over the bay and hills
    const count = 12;
    const radiusX = 680;
    const radiusZ = 760;
    const centerX = 340;
    const centerZ = -480;
    for (let i = 0; i < count; i++) {
      const angle = Math.PI + (i / count) * Math.PI * 2;
      const x = centerX + Math.cos(angle) * radiusX;
      const z = centerZ + Math.sin(angle) * radiusZ;
      const nextAngle = Math.PI + ((i + 1) / count) * Math.PI * 2;
      const nx = centerX + Math.cos(nextAngle) * radiusX;
      const nz = centerZ + Math.sin(nextAngle) * radiusZ;
      const ground = Math.max(WORLD_CONFIG.waterLevel, getTerrainHeight(x, z));
      const waveAlt = 78 + Math.sin(i * 1.15) * 44;
      rings.push({
        x,
        y: Math.max(ground + 38, waveAlt),
        z,
        radius: 30,
        headingRad: Math.atan2(-(nx - x), -(nz - z)),
      });
    }
    return rings;
  }

  return rings;
}

export function generateDeliveryZones(): DeliveryZone[] {
  const coords: Array<[number, number]> = [
    [520, -280],
    [-420, -760],
    [220, -1180],
  ];
  return coords.map(([x, z], idx) => ({
    id: idx,
    x,
    y: Math.max(WORLD_CONFIG.waterLevel + 4, getTerrainHeight(x, z) + 2),
    z,
    radius: 75,
    delivered: false,
  }));
}

export interface SpawnConfig {
  x: number;
  y: number;
  z: number;
  headingRad: number;
}

export function getModeSpawn(modeId: GameModeId): SpawnConfig {
  switch (modeId) {
    case 'mission-landing':
      // Aligned cleanly on final approach south of runway facing north (-Z)
      return { x: 0, y: 125, z: 780, headingRad: 0 };
    case 'mission-canyon':
      return { x: -460, y: 95, z: 60, headingRad: 0.18 };
    case 'mission-delivery':
      return { x: 0, y: 115, z: 260, headingRad: -0.35 };
    case 'mission-chase':
      return { x: 0, y: 130, z: 220, headingRad: 0 };
    case 'ring-rush':
    case 'ghost-race':
      return { x: -240, y: 108, z: -180, headingRad: 0.32 };
    case 'daily-challenge':
      return { x: 0, y: 105, z: 120, headingRad: 0 };
    case 'free-flight':
    default:
      return { x: 0, y: 105, z: 340, headingRad: 0 };
  }
}

export class ModeController {
  public modeId: GameModeId = 'free-flight';
  public rings: RingWaypoint[] = [];
  public currentRingIndex = 0;
  public deliveryZones: DeliveryZone[] = [];
  public drone: TargetDroneState = {
    active: false,
    x: 0,
    y: 145,
    z: -120,
    headingRad: 0,
    speed: 58,
    phase: 0,
    scanProgress: 0,
  };

  public score = 0;
  public elapsedSec = 0;
  public timeLimitSec = 0;
  public finished = false;
  public result: RunResult | null = null;
  public lowAltViolation = false;
  public chaseLocked = false;
  public chaseDistanceM = 0;
  public canDropCrate = false;
  public ringCombo = 0;

  private landingHoldSec = 0;
  private freeFlightRingScoreAccum = 0;

  public start(modeId: GameModeId, date = new Date()): SpawnConfig {
    this.modeId = modeId;
    const meta = getModeMeta(modeId);
    this.timeLimitSec = meta.timeLimitSec;
    this.elapsedSec = 0;
    this.score = 0;
    this.finished = false;
    this.result = null;
    this.currentRingIndex = 0;
    this.ringCombo = 0;
    this.lowAltViolation = false;
    this.chaseLocked = false;
    this.chaseDistanceM = 0;
    this.canDropCrate = false;
    this.landingHoldSec = 0;
    this.freeFlightRingScoreAccum = 0;

    this.rings = generateCourseRings(modeId, date);
    this.deliveryZones = modeId === 'mission-delivery' ? generateDeliveryZones() : [];

    this.drone = {
      active: modeId === 'mission-chase',
      x: 0,
      y: 145,
      z: 60,
      headingRad: 0,
      speed: 56,
      phase: 0,
      scanProgress: 0,
    };

    return getModeSpawn(modeId);
  }

  public getNextWaypoint(): { x: number; y: number; z: number } | null {
    if (this.rings.length > 0 && this.currentRingIndex < this.rings.length) {
      return this.rings[this.currentRingIndex];
    }
    if (this.modeId === 'mission-delivery') {
      const next = this.deliveryZones.find((z) => !z.delivered);
      return next ? { x: next.x, y: next.y + 45, z: next.z } : null;
    }
    if (this.modeId === 'mission-chase' && this.drone.active) {
      return { x: this.drone.x, y: this.drone.y, z: this.drone.z };
    }
    if (this.modeId === 'mission-landing') {
      return { x: 0, y: WORLD_CONFIG.runwayElevation + 6, z: 0 };
    }
    return null;
  }

  public tryDropCrate(px: number, pz: number): { hit: boolean; zoneIndex: number } {
    if (this.modeId !== 'mission-delivery' || this.finished) {
      return { hit: false, zoneIndex: -1 };
    }
    for (let i = 0; i < this.deliveryZones.length; i++) {
      const z = this.deliveryZones[i];
      if (z.delivered) continue;
      const dist = Math.hypot(px - z.x, pz - z.z);
      if (dist <= z.radius + 30) {
        z.delivered = true;
        const accuracyBonus = Math.round(Math.max(0, 1 - dist / (z.radius + 30)) * 500);
        this.score += 850 + accuracyBonus;
        const allDone = this.deliveryZones.every((d) => d.delivered);
        if (allDone) {
          this.completeRun(true, 'All 3 island supply drops delivered!');
        }
        return { hit: true, zoneIndex: i };
      }
    }
    return { hit: false, zoneIndex: -1 };
  }

  public update(
    dt: number,
    px: number,
    py: number,
    pz: number,
    speedMs: number,
    radarAltM: number,
    onGround: boolean,
    lastLandingScore: number | null
  ): { ringPassed: boolean; completedNow: boolean } {
    if (this.finished) return { ringPassed: false, completedNow: false };

    this.elapsedSec += dt;
    let ringPassed = false;

    // 1. Check ring pass for ring-based modes
    if (this.rings.length > 0 && this.currentRingIndex < this.rings.length) {
      const ring = this.rings[this.currentRingIndex];
      const dist = Math.hypot(px - ring.x, py - ring.y, pz - ring.z);
      if (dist <= ring.radius + 7) {
        ringPassed = true;
        this.currentRingIndex++;
        this.ringCombo++;
        const centerBonus = Math.round(Math.max(0, 1 - dist / (ring.radius + 7)) * 120);
        const lowAltBonus = this.modeId === 'mission-canyon' && radarAltM < 85 ? 100 : 0;
        this.score += 240 + centerBonus + lowAltBonus + Math.min(100, this.ringCombo * 12);

        if (this.currentRingIndex >= this.rings.length) {
          const timeBonus =
            this.timeLimitSec > 0 ? Math.round(Math.max(0, this.timeLimitSec - this.elapsedSec) * 18) : 0;
          this.score += timeBonus;
          this.completeRun(true, `Course cleared in ${this.elapsedSec.toFixed(1)}s!`);
          return { ringPassed: true, completedNow: true };
        }
      }
    }

    // 2. Canyon low-altitude tracking
    if (this.modeId === 'mission-canyon') {
      this.lowAltViolation = radarAltM > 85;
      if (!this.lowAltViolation && speedMs > 40) {
        this.score += Math.round(14 * dt);
      }
    }

    // 3. Delivery zone proximity
    if (this.modeId === 'mission-delivery') {
      this.canDropCrate = this.deliveryZones.some(
        (z) => !z.delivered && Math.hypot(px - z.x, pz - z.z) <= z.radius + 30
      );
    }

    // 4. Target chase drone flight path & radar scan
    if (this.modeId === 'mission-chase' && this.drone.active) {
      this.drone.phase += dt * 0.24;
      const targetX = Math.sin(this.drone.phase) * 580;
      const targetZ = -350 - Math.cos(this.drone.phase * 0.7) * 520;
      const ground = Math.max(WORLD_CONFIG.waterLevel, getTerrainHeight(targetX, targetZ));
      const targetY = Math.max(ground + 68, 140 + Math.sin(this.drone.phase * 1.7) * 40);

      const dx = targetX - this.drone.x;
      const dy = targetY - this.drone.y;
      const dz = targetZ - this.drone.z;
      const d = Math.max(1, Math.hypot(dx, dy, dz));
      this.drone.x += (dx / d) * this.drone.speed * dt;
      this.drone.y += (dy / d) * this.drone.speed * dt;
      this.drone.z += (dz / d) * this.drone.speed * dt;
      this.drone.headingRad = Math.atan2(-dx, -dz);

      this.chaseDistanceM = Math.hypot(px - this.drone.x, py - this.drone.y, pz - this.drone.z);
      this.chaseLocked = this.chaseDistanceM <= 145;
      if (this.chaseLocked) {
        this.drone.scanProgress = Math.min(100, this.drone.scanProgress + dt * 11.5);
        this.score += Math.round(35 * dt);
        if (this.drone.scanProgress >= 100) {
          const timeBonus = Math.round(Math.max(0, this.timeLimitSec - this.elapsedSec) * 20);
          this.score += 1200 + timeBonus;
          this.completeRun(true, 'Target telemetry scan 100% complete!');
          return { ringPassed: false, completedNow: true };
        }
      }
    }

    // 5. Precision landing challenge
    if (this.modeId === 'mission-landing') {
      if (onGround) {
        this.landingHoldSec += dt;
        if (this.landingHoldSec >= 1.2 || speedMs < 14) {
          const smoothness = lastLandingScore ?? 78;
          const timeBonus = Math.round(Math.max(0, this.timeLimitSec - this.elapsedSec) * 12);
          this.score = Math.round(1200 + smoothness * 24 + timeBonus);
          this.completeRun(true, `Touchdown smoothness ${smoothness}% on island runway!`);
          return { ringPassed: false, completedNow: true };
        }
      } else {
        this.landingHoldSec = 0;
      }
    }

    // 6. Free Flight gentle sightseeing score
    if (this.modeId === 'free-flight') {
      this.freeFlightRingScoreAccum += dt * (speedMs * 0.25 + (radarAltM < 30 ? 15 : 4));
      this.score = Math.floor(this.freeFlightRingScoreAccum);
    }

    // 7. Time limit expiry
    if (this.timeLimitSec > 0 && this.elapsedSec >= this.timeLimitSec) {
      this.completeRun(false, 'Time expired before objective completion.');
      return { ringPassed, completedNow: true };
    }

    return { ringPassed, completedNow: false };
  }

  public finishOnCrash(): RunResult {
    if (this.result) return this.result;
    return this.completeRun(false, 'Flight ended after impact.');
  }

  public finishFreeFlight(): RunResult {
    return this.completeRun(true, `Explored the skies for ${Math.round(this.elapsedSec)}s.`);
  }

  private completeRun(completed: boolean, summaryLine: string): RunResult {
    this.finished = true;
    const meta = getModeMeta(this.modeId);
    const medal = completed ? evaluateMedal(this.modeId, this.score) : 'none';
    const medalMult =
      medal === 'platinum' ? 1.8 : medal === 'gold' ? 1.45 : medal === 'silver' ? 1.2 : medal === 'bronze' ? 1.0 : 0.45;
    const xpEarned = Math.max(25, Math.round(meta.baseXp * medalMult + this.score * 0.03));
    const skybitsEarned = Math.max(15, Math.round(meta.baseSkybits * medalMult + this.score * 0.015));

    this.result = {
      modeId: this.modeId,
      completed,
      score: Math.round(this.score),
      timeSec: this.elapsedSec,
      medal,
      xpEarned,
      skybitsEarned,
      summaryLine,
      ringsPassed: this.currentRingIndex,
      ringsTotal: this.rings.length,
    };
    return this.result;
  }

  public getHudState(): ModeHudState {
    const meta = getModeMeta(this.modeId);
    const timeRemainingSec =
      this.timeLimitSec > 0 ? Math.max(0, this.timeLimitSec - this.elapsedSec) : 0;

    let objectiveText = 'Explore the archipelago freely';
    let progressCurrent = 0;
    let progressTotal = 0;

    if (this.rings.length > 0) {
      progressCurrent = this.currentRingIndex;
      progressTotal = this.rings.length;
      objectiveText =
        this.modeId === 'mission-canyon'
          ? `Canyon Gates ${progressCurrent}/${progressTotal} · Stay under 85m AGL`
          : `Rings ${progressCurrent}/${progressTotal}`;
    } else if (this.modeId === 'mission-landing') {
      objectiveText = 'Align with Runway 36 · Flare & touch down smoothly';
      progressCurrent = this.finished && this.result?.completed ? 1 : 0;
      progressTotal = 1;
    } else if (this.modeId === 'mission-delivery') {
      progressCurrent = this.deliveryZones.filter((z) => z.delivered).length;
      progressTotal = this.deliveryZones.length;
      objectiveText = this.canDropCrate
        ? 'OVER DROP ZONE · Press F to drop supply crate!'
        : `Deliver supply crates ${progressCurrent}/${progressTotal}`;
    } else if (this.modeId === 'mission-chase') {
      progressCurrent = Math.round(this.drone.scanProgress);
      progressTotal = 100;
      objectiveText = this.chaseLocked
        ? `SCANNING TARGET (${progressCurrent}%) · Stay within 145m`
        : `Intercept Rogue Drone · ${Math.round(this.chaseDistanceM)}m away`;
    }

    return {
      modeId: this.modeId,
      title: meta.name,
      objectiveText,
      score: Math.round(this.score),
      timeRemainingSec,
      elapsedSec: this.elapsedSec,
      progressCurrent,
      progressTotal,
      canDropCrate: this.canDropCrate,
      lowAltViolation: this.lowAltViolation,
      chaseLocked: this.chaseLocked,
      chaseDistanceM: this.chaseDistanceM,
      finished: this.finished,
      result: this.result,
    };
  }
}
