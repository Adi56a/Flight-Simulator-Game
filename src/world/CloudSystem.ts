import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/world';
import { mulberry32 } from './noise';

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  radius: number;
  driftSpeed: number;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

/**
 * Instanced stylized volumetric cumulus clouds.
 * Renders ~270 soft sculpted puffs in a SINGLE draw call (InstancedMesh)
 * and provides fast proximity sampling for cloud whiteout fog when flying inside them.
 */
export class CloudSystem {
  public mesh: THREE.InstancedMesh;
  private clusters: CloudCluster[] = [];
  private puffOffsets: Array<{
    clusterIdx: number;
    ox: number;
    oy: number;
    oz: number;
    sx: number;
    sy: number;
    sz: number;
  }> = [];

  constructor(scene: THREE.Scene) {
    const rng = mulberry32(8831);
    const puffsPerCluster = 5;
    const totalPuffs = WORLD_CONFIG.cloudCount * puffsPerCluster;

    const geo = new THREE.IcosahedronGeometry(1, 2);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.22,
      transparent: true,
      opacity: 0.88,
      depthWrite: true,
    });

    this.mesh = new THREE.InstancedMesh(geo, mat, totalPuffs);
    this.mesh.frustumCulled = false;

    let instanceIdx = 0;
    for (let c = 0; c < WORLD_CONFIG.cloudCount; c++) {
      const angle = rng() * Math.PI * 2;
      const dist = 160 + rng() * 1900;
      const cx = Math.cos(angle) * dist;
      const cz = Math.sin(angle) * dist - 300;
      const cy =
        WORLD_CONFIG.cloudAltitudeMin +
        rng() * (WORLD_CONFIG.cloudAltitudeMax - WORLD_CONFIG.cloudAltitudeMin);
      const baseRadius = 36 + rng() * 34;

      this.clusters.push({
        x: cx,
        y: cy,
        z: cz,
        radius: baseRadius * 1.35,
        driftSpeed: 1.6 + rng() * 2.2,
      });

      for (let p = 0; p < puffsPerCluster; p++) {
        const ox = (p === 0 ? 0 : (rng() - 0.5) * baseRadius * 1.9);
        const oy = (p === 0 ? baseRadius * 0.14 : (rng() - 0.45) * baseRadius * 0.45);
        const oz = (p === 0 ? 0 : (rng() - 0.5) * baseRadius * 1.5);
        const sx = baseRadius * (p === 0 ? 1.15 : 0.62 + rng() * 0.55);
        const sy = baseRadius * (p === 0 ? 0.52 : 0.34 + rng() * 0.25);
        const sz = baseRadius * (p === 0 ? 0.95 : 0.58 + rng() * 0.48);

        this.puffOffsets.push({ clusterIdx: c, ox, oy, oz, sx, sy, sz });

        // Slight top/bottom brightness tint variation
        const shade = p === 0 ? 1.0 : 0.92 + rng() * 0.08;
        _color.setRGB(shade, shade, Math.min(1, shade + 0.02));
        this.mesh.setColorAt(instanceIdx, _color);
        instanceIdx++;
      }
    }

    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.syncMatrices();
    scene.add(this.mesh);
  }

  private syncMatrices(): void {
    for (let i = 0; i < this.puffOffsets.length; i++) {
      const puff = this.puffOffsets[i];
      const cluster = this.clusters[puff.clusterIdx];
      _dummy.position.set(cluster.x + puff.ox, cluster.y + puff.oy, cluster.z + puff.oz);
      _dummy.scale.set(puff.sx, puff.sy, puff.sz);
      _dummy.rotation.set(0, puff.clusterIdx * 0.7, 0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number, anchorX: number, anchorZ: number): void {
    const wrapDist = 2200;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      c.x += c.driftSpeed * dt;
      // Wrap clouds gently around the player so skies always feel lush
      if (c.x - anchorX > wrapDist) c.x -= wrapDist * 2;
      else if (c.x - anchorX < -wrapDist) c.x += wrapDist * 2;
      if (c.z - anchorZ > wrapDist) c.z -= wrapDist * 2;
      else if (c.z - anchorZ < -wrapDist) c.z += wrapDist * 2;
    }
    this.syncMatrices();
  }

  /**
   * Returns 0..1 whiteout density when aircraft flies inside a cloud formation.
   */
  public sampleCloudDensity(x: number, y: number, z: number): number {
    let maxDensity = 0;
    for (let i = 0; i < this.clusters.length; i++) {
      const c = this.clusters[i];
      const dy = (y - c.y) * 1.9;
      const distSq = (x - c.x) * (x - c.x) + dy * dy + (z - c.z) * (z - c.z);
      const rSq = c.radius * c.radius;
      if (distSq < rSq) {
        const d = 1 - Math.sqrt(distSq) / c.radius;
        if (d > maxDensity) maxDensity = d;
      }
    }
    return Math.min(1, maxDensity * 1.35);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
