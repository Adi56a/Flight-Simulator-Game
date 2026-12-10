import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/world';
import { mulberry32 } from '../world/noise';
import { buildAircraftMesh } from './AircraftBuilder';

interface BirdAgent {
  centerX: number;
  centerZ: number;
  orbitR: number;
  altitude: number;
  angle: number;
  speed: number;
  flapPhase: number;
}

interface AiPlaneAgent {
  group: THREE.Group;
  propeller?: THREE.Group;
  centerX: number;
  centerZ: number;
  radiusX: number;
  radiusZ: number;
  altitude: number;
  angle: number;
  angularSpeed: number;
  worldPos: THREE.Vector3;
}

interface BoatAgent {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  radius: number;
  angle: number;
  speed: number;
}

const _dummy = new THREE.Object3D();

/**
 * Living world ambiance:
 * - Instanced soaring seabirds (flapping wing animation)
 * - 3 patrolling AI aircraft with world coordinates exposed for 3D positional audio
 * - 7 sailing boats cruising across the bay
 */
export class AmbientLife {
  public root = new THREE.Group();
  public aiPlanePositions: THREE.Vector3[] = [];

  private birdsMesh: THREE.InstancedMesh;
  private birds: BirdAgent[] = [];
  private aiPlanes: AiPlaneAgent[] = [];
  private boats: BoatAgent[] = [];

  constructor(scene: THREE.Scene) {
    const rng = mulberry32(6042);

    // 1. Instanced Seabirds (36 birds in 1 draw call)
    const birdGeo = new THREE.ConeGeometry(0.65, 2.2, 3);
    birdGeo.rotateX(Math.PI / 2);
    birdGeo.scale(2.4, 0.25, 1);
    const birdMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.75 });
    const birdCount = 36;
    this.birdsMesh = new THREE.InstancedMesh(birdGeo, birdMat, birdCount);
    this.birdsMesh.frustumCulled = false;

    for (let i = 0; i < birdCount; i++) {
      const flock = Math.floor(i / 6);
      const fx = Math.cos(flock * 1.15) * 340 + 180;
      const fz = Math.sin(flock * 1.15) * 380 - 220;
      this.birds.push({
        centerX: fx + (rng() - 0.5) * 45,
        centerZ: fz + (rng() - 0.5) * 45,
        orbitR: 55 + rng() * 55,
        altitude: 38 + (flock % 3) * 28 + rng() * 14,
        angle: rng() * Math.PI * 2,
        speed: 0.22 + rng() * 0.14,
        flapPhase: rng() * Math.PI * 2,
      });
    }
    this.root.add(this.birdsMesh);

    // 2. Patrolling AI Aircraft (3 distinct scenic loops)
    const aiConfigs = [
      { id: 'prop' as const, cx: 420, cz: -140, rx: 420, rz: 360, alt: 135, spd: 0.12, color: '#f59e0b' },
      { id: 'stunt' as const, cx: -320, cz: -460, rx: 380, rz: 450, alt: 165, spd: -0.14, color: '#ef4444' },
      { id: 'jet' as const, cx: 80, cz: -720, rx: 780, rz: 520, alt: 235, spd: 0.15, color: '#38bdf8' },
    ];
    for (let i = 0; i < aiConfigs.length; i++) {
      const c = aiConfigs[i];
      const built = buildAircraftMesh(c.id, {
        id: `ai-${i}`,
        name: 'AI',
        primary: '#f1f5f9',
        secondary: '#1e293b',
        accent: c.color,
        metalness: 0.35,
        roughness: 0.35,
        cost: 0,
        unlockLevel: 1,
      });
      built.cockpitFrame.visible = false;
      this.root.add(built.group);
      const pos = new THREE.Vector3();
      this.aiPlanePositions.push(pos);
      this.aiPlanes.push({
        group: built.group,
        propeller: built.propeller,
        centerX: c.cx,
        centerZ: c.cz,
        radiusX: c.rx,
        radiusZ: c.rz,
        altitude: c.alt,
        angle: i * 2.1,
        angularSpeed: c.spd,
        worldPos: pos,
      });
    }

    // 3. Coastal Sailboats in the bay (composite 3-part hull + mast + sail)
    const hullMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.45 });
    const accentHullMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.4 });
    const sailMat = new THREE.MeshStandardMaterial({ color: '#fffbeb', roughness: 0.85, side: THREE.DoubleSide });
    const mastMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.6 });

    for (let i = 0; i < 7; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.4, 9.5), hullMat);
      hull.position.y = 0.4;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.45, 9.6), accentHullMat);
      stripe.position.y = 0.8;
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 10.5, 6), mastMat);
      mast.position.set(0, 5.5, 0);
      const sail = new THREE.Mesh(new THREE.ConeGeometry(3.4, 8.8, 3), sailMat);
      sail.scale.set(0.12, 1, 1.2);
      sail.position.set(0, 5.6, 1.3);
      boat.add(hull, stripe, mast, sail);
      this.root.add(boat);

      this.boats.push({
        group: boat,
        centerX: 520 + (rng() - 0.5) * 320,
        centerZ: 40 + (rng() - 0.5) * 440,
        radius: 65 + rng() * 110,
        angle: rng() * Math.PI * 2,
        speed: (0.04 + rng() * 0.04) * (i % 2 === 0 ? 1 : -1),
      });
    }

    scene.add(this.root);
  }

  public update(dt: number, elapsed: number): void {
    // Update birds
    for (let i = 0; i < this.birds.length; i++) {
      const b = this.birds[i];
      b.angle += b.speed * dt;
      const x = b.centerX + Math.cos(b.angle) * b.orbitR;
      const z = b.centerZ + Math.sin(b.angle) * b.orbitR;
      const y = b.altitude + Math.sin(elapsed * 2 + b.flapPhase) * 2.2;
      const heading = -b.angle;
      const flap = 0.75 + Math.sin(elapsed * 9 + b.flapPhase) * 0.35;

      _dummy.position.set(x, y, z);
      _dummy.rotation.set(0, heading, 0.25);
      _dummy.scale.set(1, flap, 1);
      _dummy.updateMatrix();
      this.birdsMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.birdsMesh.instanceMatrix.needsUpdate = true;

    // Update AI patrolling aircraft
    for (let i = 0; i < this.aiPlanes.length; i++) {
      const a = this.aiPlanes[i];
      a.angle += a.angularSpeed * dt;
      const x = a.centerX + Math.cos(a.angle) * a.radiusX;
      const z = a.centerZ + Math.sin(a.angle) * a.radiusZ;
      const y = a.altitude + Math.sin(a.angle * 2) * 14;

      const dx = -Math.sin(a.angle) * a.radiusX * a.angularSpeed;
      const dz = Math.cos(a.angle) * a.radiusZ * a.angularSpeed;
      const heading = Math.atan2(-dx, -dz);

      a.group.position.set(x, y, z);
      a.group.rotation.set(0, heading, a.angularSpeed > 0 ? 0.34 : -0.34);
      if (a.propeller) a.propeller.rotation.z += dt * 42;
      a.worldPos.set(x, y, z);
    }

    // Update boats on ocean surface
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i];
      b.angle += b.speed * dt;
      const x = b.centerX + Math.cos(b.angle) * b.radius;
      const z = b.centerZ + Math.sin(b.angle) * b.radius;
      const bob = Math.sin(elapsed * 1.8 + i) * 0.3;
      b.group.position.set(x, WORLD_CONFIG.waterLevel + bob, z);
      b.group.rotation.set(Math.sin(elapsed * 1.4 + i) * 0.04, -b.angle + (b.speed > 0 ? 0 : Math.PI), Math.cos(elapsed * 1.2 + i) * 0.05);
    }
  }

  public dispose(): void {
    this.birdsMesh.geometry.dispose();
    (this.birdsMesh.material as THREE.Material).dispose();
  }
}
