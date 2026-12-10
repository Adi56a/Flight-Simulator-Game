import * as THREE from 'three';
import { RingWaypoint } from '../config/modes';
import { DeliveryZone } from '../modes/ModeController';

const POOL_SIZE = 16;

interface PooledRing {
  group: THREE.Group;
  outerMesh: THREE.Mesh;
  innerMesh: THREE.Mesh;
  active: boolean;
  passAnim: number;
}

interface FallingCrate {
  group: THREE.Group;
  active: boolean;
  targetY: number;
  vx: number;
  vy: number;
  vz: number;
}

/**
 * Pooled glowing rings for Ring Rush / Canyon Run / Daily Challenge / Ghost Race,
 * plus Delivery Drop beacons and animated parachute crates.
 */
export class RingSystem {
  public root = new THREE.Group();
  private pool: PooledRing[] = [];
  private activeMat: THREE.MeshStandardMaterial;
  private upcomingMat: THREE.MeshStandardMaterial;
  private passedMat: THREE.MeshStandardMaterial;
  private innerGlowMat: THREE.MeshBasicMaterial;

  private deliveryBeacons: THREE.Group[] = [];
  private crates: FallingCrate[] = [];

  constructor(scene: THREE.Scene) {
    const outerGeo = new THREE.TorusGeometry(1, 0.085, 10, 32);
    const innerGeo = new THREE.TorusGeometry(0.84, 0.025, 8, 28);

    this.activeMat = new THREE.MeshStandardMaterial({
      color: '#22d3ee',
      emissive: new THREE.Color('#22d3ee'),
      emissiveIntensity: 1.5,
      roughness: 0.2,
      metalness: 0.4,
    });

    this.upcomingMat = new THREE.MeshStandardMaterial({
      color: '#f59e0b',
      emissive: new THREE.Color('#f59e0b'),
      emissiveIntensity: 0.65,
      roughness: 0.35,
      metalness: 0.3,
      transparent: true,
      opacity: 0.72,
    });

    this.passedMat = new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: new THREE.Color('#34d399'),
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.35,
    });

    this.innerGlowMat = new THREE.MeshBasicMaterial({
      color: '#67e8f9',
      transparent: true,
      opacity: 0.7,
    });

    for (let i = 0; i < POOL_SIZE; i++) {
      const group = new THREE.Group();
      const outerMesh = new THREE.Mesh(outerGeo, this.upcomingMat);
      const innerMesh = new THREE.Mesh(innerGeo, this.innerGlowMat);
      group.add(outerMesh, innerMesh);
      group.visible = false;
      this.root.add(group);
      this.pool.push({ group, outerMesh, innerMesh, active: false, passAnim: 0 });
    }

    // Pre-allocate 3 delivery drop zone beacons & parachute crates
    const beaconCylGeo = new THREE.CylinderGeometry(8, 12, 220, 12, 1, true);
    beaconCylGeo.translate(0, 110, 0);
    const beaconRingGeo = new THREE.RingGeometry(45, 58, 28);
    beaconRingGeo.rotateX(-Math.PI / 2);

    for (let i = 0; i < 3; i++) {
      const bg = new THREE.Group();
      const beam = new THREE.Mesh(
        beaconCylGeo,
        new THREE.MeshBasicMaterial({
          color: '#f59e0b',
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      );
      const targetRing = new THREE.Mesh(
        beaconRingGeo,
        new THREE.MeshBasicMaterial({
          color: '#fbbf24',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
        })
      );
      targetRing.position.y = 1.5;
      bg.add(beam, targetRing);
      bg.visible = false;
      this.root.add(bg);
      this.deliveryBeacons.push(bg);

      // Supply crate + chute
      const cg = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 2.4, 3.2),
        new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.55 })
      );
      const chute = new THREE.Mesh(
        new THREE.SphereGeometry(5.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
        new THREE.MeshStandardMaterial({ color: '#f8fafc', side: THREE.DoubleSide, roughness: 0.8 })
      );
      chute.position.y = 5.2;
      cg.add(box, chute);
      cg.visible = false;
      this.root.add(cg);
      this.crates.push({ group: cg, active: false, targetY: 0, vx: 0, vy: 0, vz: 0 });
    }

    scene.add(this.root);
  }

  public configureCourse(rings: RingWaypoint[], deliveryZones: DeliveryZone[]): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (i < rings.length) {
        const r = rings[i];
        p.active = true;
        p.passAnim = 0;
        p.group.visible = true;
        p.group.position.set(r.x, r.y, r.z);
        p.group.rotation.set(0, r.headingRad, 0);
        p.group.scale.setScalar(r.radius);
      } else {
        p.active = false;
        p.group.visible = false;
      }
    }

    for (let i = 0; i < this.deliveryBeacons.length; i++) {
      const b = this.deliveryBeacons[i];
      if (i < deliveryZones.length) {
        const z = deliveryZones[i];
        b.visible = !z.delivered;
        b.position.set(z.x, z.y, z.z);
      } else {
        b.visible = false;
      }
      this.crates[i].active = false;
      this.crates[i].group.visible = false;
    }
  }

  public spawnSupplyCrate(
    zoneIndex: number,
    px: number,
    py: number,
    pz: number,
    targetY: number
  ): void {
    const c = this.crates[zoneIndex];
    if (!c) return;
    c.active = true;
    c.group.visible = true;
    c.group.position.set(px, py - 4, pz);
    c.targetY = targetY + 1.4;
    c.vx = 0;
    c.vy = -18;
    c.vz = 0;
  }

  public update(dt: number, elapsed: number, currentRingIndex: number, deliveryZones: DeliveryZone[]): void {
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      if (i < currentRingIndex) {
        p.passAnim = Math.min(1, p.passAnim + dt * 2.5);
        p.outerMesh.material = this.passedMat;
        p.innerMesh.visible = false;
        p.group.visible = p.passAnim < 0.95;
      } else if (i === currentRingIndex) {
        p.outerMesh.material = this.activeMat;
        p.innerMesh.visible = true;
        p.innerMesh.rotation.z = elapsed * 2.4;
        const pulse = 1 + Math.sin(elapsed * 5) * 0.04;
        p.innerMesh.scale.setScalar(pulse);
      } else {
        p.outerMesh.material = this.upcomingMat;
        p.innerMesh.visible = false;
        // Show next 4 rings ahead cleanly
        p.group.visible = i <= currentRingIndex + 4;
      }
    }

    for (let i = 0; i < this.deliveryBeacons.length; i++) {
      if (i < deliveryZones.length) {
        this.deliveryBeacons[i].visible = !deliveryZones[i].delivered;
        this.deliveryBeacons[i].rotation.y += dt * 0.8;
      }
    }

    for (let i = 0; i < this.crates.length; i++) {
      const c = this.crates[i];
      if (!c.active) continue;
      if (c.group.position.y > c.targetY) {
        c.group.position.y = Math.max(c.targetY, c.group.position.y + c.vy * dt);
        c.group.rotation.z = Math.sin(elapsed * 3 + i) * 0.12;
      }
    }
  }

  public dispose(): void {
    this.activeMat.dispose();
    this.upcomingMat.dispose();
    this.passedMat.dispose();
    this.innerGlowMat.dispose();
  }
}
