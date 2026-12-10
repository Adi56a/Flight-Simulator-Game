import * as THREE from 'three';
import { AircraftSpec } from '../config/aircraft';
import { PHYSICS_CONFIG } from '../config/physics';
import { WORLD_CONFIG } from '../config/world';
import { getTerrainHeight, isOnRunway } from '../world/noise';

export interface FlightInput {
  pitch: number; // -1..1 (positive pitches nose up)
  roll: number; // -1..1 (positive rolls right wing down)
  yaw: number; // -1..1 (positive yaws right)
  throttleDelta: number; // -1..1 rate of throttle change
  throttleTarget?: number; // optional absolute throttle 0..1 (mobile slider / gamepad)
  boost: boolean;
  airbrake: boolean;
}

export interface FlightSnapshot {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  quaternion: THREE.Quaternion;
  angularVelocity: THREE.Vector3;
  throttle: number;
  boostFuel: number;
  elapsed: number;
}

export interface GhostFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

export interface FlightTelemetry {
  speedMs: number;
  speedKts: number;
  altitudeM: number;
  radarAltitudeM: number;
  throttle: number;
  boostFuel: number;
  boosting: boolean;
  airbrake: boolean;
  aoaDeg: number;
  gForce: number;
  stalling: boolean;
  stallWarning: number; // 0..1
  headingDeg: number; // 0..359
  pitchDeg: number;
  rollDeg: number;
  verticalSpeedMs: number;
  onGround: boolean;
  crashed: boolean;
  nearMiss: boolean;
  lastLandingScore: number | null;
  controlSurfacePitch: number;
  controlSurfaceRoll: number;
  controlSurfaceYaw: number;
}

// Module-level scratch objects so step() allocates ZERO garbage
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _velDir = new THREE.Vector3();
const _force = new THREE.Vector3();
const _accel = new THREE.Vector3();
const _prevVel = new THREE.Vector3();
const _deltaQuat = new THREE.Quaternion();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _axisX = new THREE.Vector3(1, 0, 0);
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisZ = new THREE.Vector3(0, 0, 1);

export class FlightModel {
  public position = new THREE.Vector3(0, 88, 320);
  public prevPosition = new THREE.Vector3(0, 88, 320);
  public velocity = new THREE.Vector3(0, 0, -58);
  public quaternion = new THREE.Quaternion();
  public prevQuaternion = new THREE.Quaternion();
  public angularVelocity = new THREE.Vector3();

  public throttle = 0.68;
  public boostFuel: number = PHYSICS_CONFIG.boostMax;
  public boosting = false;
  public airbrake = false;

  public smoothedPitch = 0;
  public smoothedRoll = 0;
  public smoothedYaw = 0;

  public gForce = 1;
  public aoaDeg = 0;
  public stalling = false;
  public stallWarning = 0;
  public onGround = false;
  public crashed = false;
  public crashReason = '';
  public lastLandingScore: number | null = null;
  public elapsed = 0;
  public spawnGraceSec = 1.5;

  private spec: AircraftSpec;
  private flightAssist = 0.65; // 0..1
  private rewindBuffer: FlightSnapshot[] = [];
  private rewindHead = 0;
  private rewindCount = 0;
  private ghostRecordAccum = 0;
  public ghostFrames: GhostFrame[] = [];

  constructor(spec: AircraftSpec) {
    this.spec = spec;
    // Pre-allocate circular rewind buffer
    for (let i = 0; i < PHYSICS_CONFIG.rewindBufferSize; i++) {
      this.rewindBuffer.push({
        position: new THREE.Vector3(),
        velocity: new THREE.Vector3(),
        quaternion: new THREE.Quaternion(),
        angularVelocity: new THREE.Vector3(),
        throttle: 0.65,
        boostFuel: PHYSICS_CONFIG.boostMax,
        elapsed: 0,
      });
    }
    this.reset(0, 95, 360, 0, spec.cruiseSpeed);
  }

  public setSpec(spec: AircraftSpec): void {
    this.spec = spec;
  }

  public getSpec(): AircraftSpec {
    return this.spec;
  }

  public setFlightAssist(percent: number): void {
    this.flightAssist = THREE.MathUtils.clamp(percent / 100, 0, 1);
  }

  public getFlightAssist(): number {
    return this.flightAssist;
  }

  public reset(
    x: number,
    y: number,
    z: number,
    headingRad: number,
    initialSpeed?: number
  ): void {
    const spd = initialSpeed ?? this.spec.cruiseSpeed;
    this.position.set(x, y, z);
    this.prevPosition.copy(this.position);
    this.quaternion.setFromAxisAngle(_axisY, headingRad);
    this.prevQuaternion.copy(this.quaternion);
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    this.velocity.copy(_forward).multiplyScalar(spd);
    this.angularVelocity.set(0, 0, 0);

    this.throttle = 0.68;
    this.boostFuel = PHYSICS_CONFIG.boostMax;
    this.boosting = false;
    this.airbrake = false;
    this.smoothedPitch = 0;
    this.smoothedRoll = 0;
    this.smoothedYaw = 0;
    this.gForce = 1;
    this.aoaDeg = 0;
    this.stalling = false;
    this.stallWarning = 0;
    this.onGround = false;
    this.crashed = false;
    this.crashReason = '';
    this.lastLandingScore = null;
    this.elapsed = 0;
    this.spawnGraceSec = 1.6;
    this.rewindHead = 0;
    this.rewindCount = 0;
    this.ghostRecordAccum = 0;
    this.ghostFrames = [];
    this.pushRewindSnapshot();
  }

  public canRewind(): boolean {
    return this.rewindCount > 15;
  }

  /**
   * Rewinds up to 5 seconds back in the circular snapshot buffer.
   * Restores aircraft upright & safely flying if it was about to crash.
   */
  public rewind(seconds: number = PHYSICS_CONFIG.rewindSeconds): boolean {
    if (this.rewindCount <= 10) return false;
    const stepsBack = Math.min(
      this.rewindCount - 1,
      Math.max(1, Math.round(seconds * 60))
    );
    const idx =
      (this.rewindHead - 1 - stepsBack + PHYSICS_CONFIG.rewindBufferSize) %
      PHYSICS_CONFIG.rewindBufferSize;
    const snap = this.rewindBuffer[idx];

    this.position.copy(snap.position);
    // Ensure safe clearance on rewind
    const groundY = Math.max(WORLD_CONFIG.waterLevel, getTerrainHeight(this.position.x, this.position.z));
    if (this.position.y < groundY + 18) {
      this.position.y = groundY + 24;
    }
    this.prevPosition.copy(this.position);
    this.velocity.copy(snap.velocity);
    if (this.velocity.length() < this.spec.cruiseSpeed * 0.75) {
      _forward.set(0, 0, -1).applyQuaternion(snap.quaternion);
      this.velocity.copy(_forward).multiplyScalar(this.spec.cruiseSpeed * 0.85);
    }
    this.quaternion.copy(snap.quaternion);
    this.prevQuaternion.copy(this.quaternion);
    this.angularVelocity.set(0, 0, 0);
    this.throttle = Math.max(0.55, snap.throttle);
    this.boostFuel = snap.boostFuel;
    this.crashed = false;
    this.crashReason = '';
    this.stalling = false;
    this.stallWarning = 0;
    this.spawnGraceSec = 1.0;

    // Trim ghost frames after rewound timestamp
    const rewoundElapsed = snap.elapsed;
    while (
      this.ghostFrames.length > 0 &&
      this.ghostFrames[this.ghostFrames.length - 1].t > rewoundElapsed
    ) {
      this.ghostFrames.pop();
    }
    this.elapsed = rewoundElapsed;

    // Reset rewind count so repeated rewinds step cleanly
    this.rewindCount = Math.max(1, this.rewindCount - stepsBack);
    this.rewindHead = (idx + 1) % PHYSICS_CONFIG.rewindBufferSize;
    return true;
  }

  /**
   * Recover in-place slightly above current crash site (used by opt-in Continue).
   */
  public continueInAir(): void {
    const groundY = Math.max(WORLD_CONFIG.waterLevel, getTerrainHeight(this.position.x, this.position.z));
    this.position.y = Math.max(this.position.y + 45, groundY + 65);
    this.prevPosition.copy(this.position);
    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    _euler.x = 0.04;
    _euler.z = 0;
    this.quaternion.setFromEuler(_euler);
    this.prevQuaternion.copy(this.quaternion);
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion);
    this.velocity.copy(_forward).multiplyScalar(this.spec.cruiseSpeed);
    this.angularVelocity.set(0, 0, 0);
    this.crashed = false;
    this.crashReason = '';
    this.stalling = false;
    this.stallWarning = 0;
    this.spawnGraceSec = 1.8;
  }

  private pushRewindSnapshot(): void {
    const slot = this.rewindBuffer[this.rewindHead];
    slot.position.copy(this.position);
    slot.velocity.copy(this.velocity);
    slot.quaternion.copy(this.quaternion);
    slot.angularVelocity.copy(this.angularVelocity);
    slot.throttle = this.throttle;
    slot.boostFuel = this.boostFuel;
    slot.elapsed = this.elapsed;
    this.rewindHead = (this.rewindHead + 1) % PHYSICS_CONFIG.rewindBufferSize;
    if (this.rewindCount < PHYSICS_CONFIG.rewindBufferSize) {
      this.rewindCount++;
    }
  }

  /**
   * Fixed-timestep (60Hz) flight physics step.
   */
  public step(input: FlightInput, dt = PHYSICS_CONFIG.fixedDt): void {
    if (this.crashed) return;

    this.prevPosition.copy(this.position);
    this.prevQuaternion.copy(this.quaternion);
    this.elapsed += dt;
    if (this.spawnGraceSec > 0) this.spawnGraceSec = Math.max(0, this.spawnGraceSec - dt);

    const assist = this.flightAssist;

    // 1. Input curves (gentle deadzone + cubic weighting for precision) & exponential smoothing
    const curve = (v: number) => {
      const clamped = THREE.MathUtils.clamp(v, -1, 1);
      return clamped * (0.55 + 0.45 * clamped * clamped);
    };
    const alpha = 1 - Math.exp(-PHYSICS_CONFIG.inputSmoothing * dt);
    this.smoothedPitch += (curve(input.pitch) - this.smoothedPitch) * alpha;
    this.smoothedRoll += (curve(input.roll) - this.smoothedRoll) * alpha;
    this.smoothedYaw += (curve(input.yaw) - this.smoothedYaw) * alpha;

    // 2. Throttle & Boost
    if (typeof input.throttleTarget === 'number') {
      this.throttle = THREE.MathUtils.clamp(input.throttleTarget, 0, 1);
    } else if (input.throttleDelta !== 0) {
      this.throttle = THREE.MathUtils.clamp(this.throttle + input.throttleDelta * 0.58 * dt, 0, 1);
    }

    this.airbrake = input.airbrake && !input.boost;
    if (input.boost && this.boostFuel > 2) {
      this.boosting = true;
      this.boostFuel = Math.max(0, this.boostFuel - PHYSICS_CONFIG.boostDrainRate * dt);
    } else {
      this.boosting = false;
      this.boostFuel = Math.min(
        PHYSICS_CONFIG.boostMax,
        this.boostFuel + PHYSICS_CONFIG.boostRechargeRate * dt
      );
    }

    // 3. Extract basis vectors from current orientation
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    _right.set(1, 0, 0).applyQuaternion(this.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    const speed = this.velocity.length();
    const vForward = this.velocity.dot(_forward);
    const vUp = this.velocity.dot(_up);

    // 4. Angle of Attack & Stall Physics
    const aoaRad = Math.atan2(-vUp, Math.max(vForward, 6));
    this.aoaDeg = THREE.MathUtils.radToDeg(aoaRad);

    const stallAoA = this.spec.stallAoADeg + assist * 8;
    const effectiveStallSpeed = this.spec.stallSpeed * (1 - assist * 0.35);

    const aoaRatio = Math.abs(this.aoaDeg) / stallAoA;
    const speedRatio = effectiveStallSpeed / Math.max(speed, 1);
    const rawStallMetric = Math.max(aoaRatio, speedRatio);

    if (this.onGround) {
      this.stalling = false;
      this.stallWarning = 0;
    } else {
      this.stallWarning = THREE.MathUtils.clamp((rawStallMetric - 0.78) / 0.28, 0, 1);
      // At 100% Flight Assist, stall protection prevents deep stalls
      this.stalling = assist < 0.92 && rawStallMetric > 1.02;
    }

    // 5. Rotational Kinematics (Pitch, Roll, Yaw + Adaptive Assist)
    // Control authority scales with airspeed
    const controlAuth = THREE.MathUtils.clamp(speed / (this.spec.cruiseSpeed * 0.7), 0.35, 1.15);
    let pitchCmd = this.smoothedPitch * this.spec.pitchRate * controlAuth;
    let rollCmd = -this.smoothedRoll * this.spec.rollRate * controlAuth;
    let yawCmd = -this.smoothedYaw * this.spec.yawRate * controlAuth;

    // Stall protection at high assist: softly limit pitch-up when approaching stall
    if (assist > 0.35 && this.stallWarning > 0.3 && pitchCmd > 0) {
      pitchCmd *= 1 - assist * this.stallWarning * 0.85;
    }

    // Stall nose-drop & wing-rock in realistic mode
    if (this.stalling) {
      pitchCmd -= (1 - assist) * 0.75;
      rollCmd += Math.sin(this.elapsed * 16) * (1 - assist) * 0.55;
    }

    // Coordinated bank-to-turn yaw & gentle auto-leveling scaled by assist
    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const currentRoll = _euler.z; // positive when left wing down
    const currentPitch = _euler.x;

    // Banking naturally turns heading (more pronounced with assist)
    const bankTurnYaw = Math.sin(currentRoll) * (0.42 + assist * 0.45) * controlAuth;
    yawCmd += bankTurnYaw;

    // Auto-leveling when pilot releases roll/pitch controls (scales with assist)
    if (assist > 0.05) {
      if (Math.abs(input.roll) < 0.05) {
        rollCmd += -currentRoll * assist * 2.1;
      }
      if (Math.abs(input.pitch) < 0.05 && !this.onGround) {
        pitchCmd += -currentPitch * assist * 1.15;
      }
    }

    // Smooth angular velocity & integrate quaternion
    const angDamp = 1 - Math.exp(-(6.5 + assist * 4.5) * dt);
    this.angularVelocity.x += (pitchCmd - this.angularVelocity.x) * angDamp;
    this.angularVelocity.y += (yawCmd - this.angularVelocity.y) * angDamp;
    this.angularVelocity.z += (rollCmd - this.angularVelocity.z) * angDamp;

    // Apply local rotations (pitch around local X, roll around local Z, yaw around world-blended Y)
    _deltaQuat.setFromAxisAngle(_axisX, this.angularVelocity.x * dt);
    this.quaternion.multiply(_deltaQuat);
    _deltaQuat.setFromAxisAngle(_axisZ, this.angularVelocity.z * dt);
    this.quaternion.multiply(_deltaQuat);
    _deltaQuat.setFromAxisAngle(_axisY, this.angularVelocity.y * dt);
    this.quaternion.premultiply(_deltaQuat);
    this.quaternion.normalize();

    // Recompute basis after rotation
    _forward.set(0, 0, -1).applyQuaternion(this.quaternion).normalize();
    _up.set(0, 1, 0).applyQuaternion(this.quaternion).normalize();

    // 6. Aerodynamic Forces
    const rho =
      PHYSICS_CONFIG.airDensitySeaLevel *
      Math.exp(-Math.max(0, this.position.y) / PHYSICS_CONFIG.airDensityScaleHeight);
    const dynamicPressure = 0.5 * rho * speed * speed;

    // Thrust
    const thrustMag =
      this.throttle * this.spec.maxThrust + (this.boosting ? this.spec.boostThrust : 0);
    _force.copy(_forward).multiplyScalar(thrustMag);

    // Lift: baseline trim lift (keeps plane level at cruise) + AoA lift
    const trimCl = (this.spec.mass * PHYSICS_CONFIG.gravity) /
      Math.max(1, 0.5 * PHYSICS_CONFIG.airDensitySeaLevel * this.spec.cruiseSpeed * this.spec.cruiseSpeed * this.spec.wingArea);
    let cl = trimCl + aoaRad * this.spec.liftCoeff * 3.2;
    if (this.stalling) {
      cl *= 0.35 + assist * 0.45;
    }
    cl = THREE.MathUtils.clamp(cl, -1.6, 2.2);
    const liftMag = dynamicPressure * this.spec.wingArea * cl;
    _force.addScaledVector(_up, liftMag);

    // Drag (parasitic + induced + airbrake)
    if (speed > 0.1) {
      const inducedDrag = cl * cl * 0.045;
      const brakeMult = this.airbrake ? PHYSICS_CONFIG.airbrakeDragMultiplier : 1;
      const dragMag =
        dynamicPressure * this.spec.wingArea * (this.spec.dragCoeff + inducedDrag) * brakeMult;
      _velDir.copy(this.velocity).divideScalar(speed);
      _force.addScaledVector(_velDir, -dragMag);
    }

    // Gravity
    _force.y -= this.spec.mass * PHYSICS_CONFIG.gravity;

    // Integrate velocity
    _prevVel.copy(this.velocity);
    _accel.copy(_force).divideScalar(this.spec.mass);
    this.velocity.addScaledVector(_accel, dt);

    // Adaptive Flight Assist: gently align velocity vector with aircraft nose for responsive arcade feel
    const alignRate = 0.9 + assist * 4.4;
    const alignAlpha = 1 - Math.exp(-alignRate * dt);
    const newSpeed = this.velocity.length();
    if (newSpeed > 1) {
      // At high assist, keep minimum flyable airspeed so casual pilots don't drop out of the sky
      let targetSpeed = Math.min(newSpeed, this.spec.maxSpeed * (this.boosting ? 1.24 : 1.0));
      if (assist > 0.5 && !this.onGround && !this.airbrake) {
        const minAssistSpeed = this.spec.stallSpeed * (0.95 + assist * 0.35);
        if (targetSpeed < minAssistSpeed) {
          targetSpeed = THREE.MathUtils.lerp(targetSpeed, minAssistSpeed, dt * 2.5);
        }
      }
      _velDir.copy(this.velocity).divideScalar(newSpeed);
      _velDir.lerp(_forward, alignAlpha).normalize();
      this.velocity.copy(_velDir).multiplyScalar(targetSpeed);
    }

    // Ceiling soft pushback
    if (this.position.y > PHYSICS_CONFIG.maxAltitude) {
      this.velocity.y = Math.min(this.velocity.y, -4);
    }

    // Integrate position
    this.position.addScaledVector(this.velocity, dt);

    // Compute G-force from vertical acceleration in wing-up frame
    _accel.copy(this.velocity).sub(_prevVel).divideScalar(dt);
    const rawG = (_accel.dot(_up) + PHYSICS_CONFIG.gravity * _up.y) / PHYSICS_CONFIG.gravity;
    this.gForce += (THREE.MathUtils.clamp(rawG, -4, 9.5) - this.gForce) * (1 - Math.exp(-8 * dt));

    // 7. Ground / Runway / Water Collision & Smooth Landing Check
    const terrainY = getTerrainHeight(this.position.x, this.position.z);
    const surfaceY = Math.max(WORLD_CONFIG.waterLevel, terrainY);
    const onStrip = isOnRunway(this.position.x, this.position.z);

    if (onStrip && this.position.y <= WORLD_CONFIG.runwayElevation + PHYSICS_CONFIG.groundCollisionMargin + 0.6) {
      const sinkRate = -this.velocity.y;
      const bankDeg = Math.abs(THREE.MathUtils.radToDeg(_euler.z));
      const pitchDeg = Math.abs(THREE.MathUtils.radToDeg(_euler.x));

      if (
        this.onGround ||
        (sinkRate <= PHYSICS_CONFIG.landingMaxVerticalSpeed + assist * 5 &&
          bankDeg <= PHYSICS_CONFIG.landingMaxBankDeg + assist * 14 &&
          pitchDeg <= PHYSICS_CONFIG.landingMaxPitchDeg + assist * 12)
      ) {
        if (!this.onGround) {
          // Score touchdown smoothness (0-100)
          const sinkScore = THREE.MathUtils.clamp(1 - sinkRate / 10, 0, 1) * 50;
          const bankScore = THREE.MathUtils.clamp(1 - bankDeg / 20, 0, 1) * 25;
          const centerScore =
            THREE.MathUtils.clamp(1 - Math.abs(this.position.x) / WORLD_CONFIG.runwayHalfWidth, 0, 1) * 25;
          this.lastLandingScore = Math.round(sinkScore + bankScore + centerScore);
        }
        this.onGround = true;
        this.position.y = WORLD_CONFIG.runwayElevation + PHYSICS_CONFIG.groundCollisionMargin;
        if (this.velocity.y < 0) this.velocity.y = 0;
        // Rolling friction on runway (stronger when airbrake held or low throttle)
        const friction = this.airbrake ? 2.4 : this.throttle < 0.2 ? 0.95 : 0.12;
        this.velocity.multiplyScalar(Math.max(0, 1 - friction * dt));
        // Level wings on runway
        _euler.setFromQuaternion(this.quaternion, 'YXZ');
        _euler.z *= 1 - Math.min(1, 8 * dt);
        if (_euler.x < 0) _euler.x *= 1 - Math.min(1, 8 * dt);
        this.quaternion.setFromEuler(_euler);
        // Liftoff when pitching up at speed
        if (input.pitch > 0.2 && speed > this.spec.stallSpeed * 1.05) {
          this.onGround = false;
          this.velocity.y = Math.max(this.velocity.y, 6);
        }
      } else if (this.spawnGraceSec <= 0) {
        this.crashed = true;
        this.crashReason = 'Hard runway impact';
      }
    } else {
      this.onGround = false;
      if (this.spawnGraceSec <= 0) {
        if (this.position.y <= WORLD_CONFIG.waterLevel + PHYSICS_CONFIG.waterCollisionY && terrainY < WORLD_CONFIG.waterLevel + 1) {
          this.position.y = WORLD_CONFIG.waterLevel + PHYSICS_CONFIG.waterCollisionY;
          this.crashed = true;
          this.crashReason = 'Water impact';
        } else if (this.position.y <= surfaceY + PHYSICS_CONFIG.groundCollisionMargin) {
          this.position.y = surfaceY + PHYSICS_CONFIG.groundCollisionMargin;
          this.crashed = true;
          this.crashReason = 'Terrain impact';
        }
      } else if (this.position.y < surfaceY + 8) {
        this.position.y = surfaceY + 8;
        if (this.velocity.y < 0) this.velocity.y = 0;
      }
    }

    // 8. Push rewind snapshot & ghost frame
    if (!this.crashed) {
      this.pushRewindSnapshot();
      this.ghostRecordAccum += dt;
      const ghostStep = 1 / PHYSICS_CONFIG.ghostRecordHz;
      if (this.ghostRecordAccum >= ghostStep && this.ghostFrames.length < 3600) {
        this.ghostRecordAccum -= ghostStep;
        this.ghostFrames.push({
          t: this.elapsed,
          x: this.position.x,
          y: this.position.y,
          z: this.position.z,
          qx: this.quaternion.x,
          qy: this.quaternion.y,
          qz: this.quaternion.z,
          qw: this.quaternion.w,
        });
      }
    }
  }

  public getTelemetry(): FlightTelemetry {
    const speedMs = this.velocity.length();
    const terrainY = getTerrainHeight(this.position.x, this.position.z);
    const groundY = Math.max(WORLD_CONFIG.waterLevel, terrainY);
    const radarAltitudeM = Math.max(0, this.position.y - groundY);

    _euler.setFromQuaternion(this.quaternion, 'YXZ');
    const headingDeg = ((-THREE.MathUtils.radToDeg(_euler.y)) % 360 + 360) % 360;

    return {
      speedMs,
      speedKts: speedMs * 1.94384,
      altitudeM: Math.max(0, this.position.y),
      radarAltitudeM,
      throttle: this.throttle,
      boostFuel: this.boostFuel,
      boosting: this.boosting,
      airbrake: this.airbrake,
      aoaDeg: this.aoaDeg,
      gForce: this.gForce,
      stalling: this.stalling,
      stallWarning: this.stallWarning,
      headingDeg,
      pitchDeg: THREE.MathUtils.radToDeg(_euler.x),
      rollDeg: -THREE.MathUtils.radToDeg(_euler.z),
      verticalSpeedMs: this.velocity.y,
      onGround: this.onGround,
      crashed: this.crashed,
      nearMiss: !this.onGround && !this.crashed && radarAltitudeM < 14 && speedMs > 42,
      lastLandingScore: this.lastLandingScore,
      controlSurfacePitch: this.smoothedPitch,
      controlSurfaceRoll: this.smoothedRoll,
      controlSurfaceYaw: this.smoothedYaw,
    };
  }
}
