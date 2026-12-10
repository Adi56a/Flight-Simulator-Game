import * as THREE from 'three';

const TRAIL_POOL_SIZE = 280;
const DEBRIS_POOL_SIZE = 48;
const SPEEDLINE_COUNT = 36;

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  baseScale: number;
  r: number;
  g: number;
  b: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _wPos = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();

/**
 * Zero-GC pooled particle system for wingtip vapor trails, cosmetic smoke,
 * boost exhaust sparks, crash debris burst, and high-speed cockpit speed lines.
 */
export class ParticleSystem {
  public root = new THREE.Group();

  private trailMesh: THREE.InstancedMesh;
  private trailSlots: ParticleSlot[] = [];
  private trailHead = 0;
  private trailEmitAccum = 0;

  private debrisMesh: THREE.InstancedMesh;
  private debrisSlots: ParticleSlot[] = [];

  private speedLinesMesh: THREE.InstancedMesh;
  private speedLineSeeds: Array<{ rx: number; ry: number; rz: number }> = [];

  private trailColorPrimary = new THREE.Color('#e2f1ff');
  private trailColorSecondary = new THREE.Color('#94a3b8');

  constructor(scene: THREE.Scene) {
    // 1. Wingtip vapor / smoke / boost trail pool
    const puffGeo = new THREE.IcosahedronGeometry(0.65, 1);
    const puffMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.trailMesh = new THREE.InstancedMesh(puffGeo, puffMat, TRAIL_POOL_SIZE);
    this.trailMesh.frustumCulled = false;

    for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
      this.trailSlots.push({
        active: false,
        x: 0, y: -9999, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 1, maxAge: 1, baseScale: 0.01,
        r: 1, g: 1, b: 1,
      });
      _dummy.position.set(0, -9999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
      this.trailMesh.setColorAt(i, _color.setRGB(1, 1, 1));
    }
    this.root.add(this.trailMesh);

    // 2. Crash explosion & debris pool
    const debrisGeo = new THREE.DodecahedronGeometry(0.9, 0);
    const debrisMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, DEBRIS_POOL_SIZE);
    this.debrisMesh.frustumCulled = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      this.debrisSlots.push({
        active: false,
        x: 0, y: -9999, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 1, maxAge: 1, baseScale: 0.01,
        r: 1, g: 0.5, b: 0.1,
      });
      _dummy.position.set(0, -9999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
      this.debrisMesh.setColorAt(i, _color.setRGB(1, 0.5, 0.1));
    }
    this.root.add(this.debrisMesh);

    // 3. High-speed air streaks (speed lines) around camera
    const lineGeo = new THREE.BoxGeometry(0.045, 0.045, 5.2);
    const lineMat = new THREE.MeshBasicMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.speedLinesMesh = new THREE.InstancedMesh(lineGeo, lineMat, SPEEDLINE_COUNT);
    this.speedLinesMesh.frustumCulled = false;
    for (let i = 0; i < SPEEDLINE_COUNT; i++) {
      const a = (i / SPEEDLINE_COUNT) * Math.PI * 2;
      const rad = 7 + (i % 5) * 2.6;
      this.speedLineSeeds.push({
        rx: Math.cos(a) * rad,
        ry: Math.sin(a) * rad * 0.65,
        rz: (i / SPEEDLINE_COUNT) * 38,
      });
      _dummy.position.set(0, -9999, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.speedLinesMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.root.add(this.speedLinesMesh);

    scene.add(this.root);
  }

  public setTrailColors(primaryHex: string, secondaryHex: string): void {
    this.trailColorPrimary.set(primaryHex);
    this.trailColorSecondary.set(secondaryHex);
  }

  private emitTrail(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    scale: number,
    maxAge: number,
    color: THREE.Color
  ): void {
    const slot = this.trailSlots[this.trailHead];
    this.trailHead = (this.trailHead + 1) % TRAIL_POOL_SIZE;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.baseScale = scale;
    slot.r = color.r;
    slot.g = color.g;
    slot.b = color.b;
  }

  public emitCrashBurst(origin: THREE.Vector3): void {
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      const s = this.debrisSlots[i];
      const theta = (i / DEBRIS_POOL_SIZE) * Math.PI * 2 + (i % 5) * 0.3;
      const elev = 0.25 + ((i * 7) % 11) * 0.08;
      const spd = 14 + (i % 7) * 5.5;
      s.active = true;
      s.x = origin.x;
      s.y = origin.y;
      s.z = origin.z;
      s.vx = Math.cos(theta) * Math.cos(elev) * spd;
      s.vy = Math.sin(elev) * spd + 8;
      s.vz = Math.sin(theta) * Math.cos(elev) * spd;
      s.age = 0;
      s.maxAge = 1.4 + (i % 4) * 0.35;
      s.baseScale = 0.8 + (i % 3) * 0.55;
      if (i % 3 === 0) {
        s.r = 1; s.g = 0.72; s.b = 0.22;
      } else if (i % 3 === 1) {
        s.r = 0.95; s.g = 0.35; s.b = 0.12;
      } else {
        s.r = 0.25; s.g = 0.28; s.b = 0.34;
      }
    }
  }

  public clearAll(): void {
    for (let i = 0; i < TRAIL_POOL_SIZE; i++) this.trailSlots[i].active = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) this.debrisSlots[i].active = false;
  }

  public update(
    dt: number,
    elapsed: number,
    planePos: THREE.Vector3,
    planeQuat: THREE.Quaternion,
    wingtipL: THREE.Vector3,
    wingtipR: THREE.Vector3,
    exhaustPos: THREE.Vector3,
    gForce: number,
    speedMs: number,
    boosting: boolean,
    crashed: boolean,
    camera: THREE.PerspectiveCamera
  ): void {
    // 1. Emit wingtip vapor trails at high-G or boost + cosmetic trail
    this.trailEmitAccum += dt;
    const highG = Math.abs(gForce) > 2.2 || boosting;
    const emitRate = highG ? 0.016 : 0.038;

    if (!crashed && speedMs > 28 && this.trailEmitAccum >= emitRate) {
      this.trailEmitAccum = 0;
      // Left wingtip
      _wPos.copy(wingtipL).applyQuaternion(planeQuat).add(planePos);
      this.emitTrail(
        _wPos.x, _wPos.y, _wPos.z,
        0, 0.2, 0,
        highG ? 0.85 : 0.42,
        highG ? 1.35 : 0.9,
        this.trailColorPrimary
      );
      // Right wingtip
      _wPos.copy(wingtipR).applyQuaternion(planeQuat).add(planePos);
      this.emitTrail(
        _wPos.x, _wPos.y, _wPos.z,
        0, 0.2, 0,
        highG ? 0.85 : 0.42,
        highG ? 1.35 : 0.9,
        this.trailColorPrimary
      );

      // Boost exhaust plume
      if (boosting) {
        _wPos.copy(exhaustPos).applyQuaternion(planeQuat).add(planePos);
        _color.set('#fbbf24').lerp(this.trailColorSecondary, 0.35);
        this.emitTrail(_wPos.x, _wPos.y, _wPos.z, 0, 0, 0, 1.15, 0.52, _color);
      }
    }

    // Update trail pool
    for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
      const s = this.trailSlots[i];
      if (!s.active) {
        _dummy.position.set(0, -9999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.trailMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        _dummy.position.set(0, -9999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.trailMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const lifeT = s.age / s.maxAge;
      const scale = s.baseScale * (1 + lifeT * 1.9) * (1 - lifeT * 0.88);
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.setScalar(Math.max(0.01, scale));
      _dummy.updateMatrix();
      this.trailMesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(s.r, s.g, s.b);
      this.trailMesh.setColorAt(i, _color);
    }
    this.trailMesh.instanceMatrix.needsUpdate = true;
    if (this.trailMesh.instanceColor) this.trailMesh.instanceColor.needsUpdate = true;

    // 2. Update crash debris pool
    let anyDebris = false;
    for (let i = 0; i < DEBRIS_POOL_SIZE; i++) {
      const s = this.debrisSlots[i];
      if (!s.active) {
        _dummy.position.set(0, -9999, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.debrisMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      anyDebris = true;
      s.age += dt;
      if (s.age >= s.maxAge) {
        s.active = false;
        continue;
      }
      s.vy -= 14 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      const lifeT = s.age / s.maxAge;
      _dummy.position.set(s.x, s.y, s.z);
      _dummy.rotation.set(s.age * 4, s.age * 3, 0);
      _dummy.scale.setScalar(Math.max(0.01, s.baseScale * (1 - lifeT * 0.7)));
      _dummy.updateMatrix();
      this.debrisMesh.setMatrixAt(i, _dummy.matrix);
      _color.setRGB(s.r, s.g, s.b);
      this.debrisMesh.setColorAt(i, _color);
    }
    if (anyDebris || crashed) {
      this.debrisMesh.instanceMatrix.needsUpdate = true;
      if (this.debrisMesh.instanceColor) this.debrisMesh.instanceColor.needsUpdate = true;
    }

    // 3. High-speed air streaks around camera when flying fast
    const speedIntensity = THREE.MathUtils.clamp((speedMs - 68) / 55 + (boosting ? 0.55 : 0), 0, 1);
    this.speedLinesMesh.visible = speedIntensity > 0.04 && !crashed;
    if (this.speedLinesMesh.visible) {
      (this.speedLinesMesh.material as THREE.MeshBasicMaterial).opacity = speedIntensity * 0.36;
      camera.getWorldDirection(_forward);
      _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
      _up.set(0, 1, 0).applyQuaternion(camera.quaternion);

      for (let i = 0; i < SPEEDLINE_COUNT; i++) {
        const seed = this.speedLineSeeds[i];
        const depth = ((seed.rz - elapsed * (45 + speedMs * 0.9)) % 38 + 38) % 38 + 4;
        _dummy.position
          .copy(camera.position)
          .addScaledVector(_forward, depth)
          .addScaledVector(_right, seed.rx)
          .addScaledVector(_up, seed.ry);
        _dummy.quaternion.copy(camera.quaternion);
        _dummy.scale.set(1, 1, 0.7 + speedIntensity * 1.4);
        _dummy.updateMatrix();
        this.speedLinesMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.speedLinesMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.trailMesh.geometry.dispose();
    (this.trailMesh.material as THREE.Material).dispose();
    this.debrisMesh.geometry.dispose();
    (this.debrisMesh.material as THREE.Material).dispose();
    this.speedLinesMesh.geometry.dispose();
    (this.speedLinesMesh.material as THREE.Material).dispose();
  }
}
