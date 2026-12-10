import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/world';
import { getTerrainHeight, isOnRunway, mulberry32 } from './noise';

interface TerrainChunk {
  key: string;
  cx: number;
  cz: number;
  lod: 'high' | 'low';
  group: THREE.Group;
  terrainMesh: THREE.Mesh;
  trunksMesh?: THREE.InstancedMesh;
  canopyMesh?: THREE.InstancedMesh;
  rocksMesh?: THREE.InstancedMesh;
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _cSand = new THREE.Color('#d4b882');
const _cGrassLow = new THREE.Color('#3b733e');
const _cGrassHigh = new THREE.Color('#234c2b');
const _cRock = new THREE.Color('#4c5460');
const _cSnow = new THREE.Color('#eef4fa');
const _cRunwayPad = new THREE.Color('#445c42');

function createTerrainBumpTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rng = mulberry32(31415);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(110 + rng() * 36);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function createRunwayTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Asphalt base
  ctx.fillStyle = '#242933';
  ctx.fillRect(0, 0, 512, 1024);

  // Subtle weathered tire marks near centerline
  ctx.fillStyle = 'rgba(12, 14, 18, 0.35)';
  ctx.fillRect(190, 90, 132, 844);

  // Side edge lines
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(26, 20, 10, 984);
  ctx.fillRect(476, 20, 10, 984);

  // Threshold piano keys (both ends)
  for (let i = 0; i < 6; i++) {
    const x = 68 + i * 68;
    ctx.fillRect(x, 36, 36, 86);
    ctx.fillRect(x, 902, 36, 86);
  }

  // Runway numbers "36" & "18"
  ctx.font = '700 68px Orbitron, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText('36', 256, 845);
  ctx.save();
  ctx.translate(256, 185);
  ctx.rotate(Math.PI);
  ctx.fillText('18', 0, 0);
  ctx.restore();

  // Dashed centerline
  for (let y = 220; y < 780; y += 64) {
    ctx.fillRect(249, y, 14, 36);
  }

  // Aiming touchdown zone bars
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(110, 720, 44, 62);
  ctx.fillRect(358, 720, 44, 62);
  ctx.fillRect(110, 245, 44, 62);
  ctx.fillRect(358, 245, 44, 62);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export class TerrainManager {
  public root = new THREE.Group();
  private chunks = new Map<string, TerrainChunk>();
  private terrainMaterial: THREE.MeshStandardMaterial;
  private trunkGeo: THREE.CylinderGeometry;
  private trunkMat: THREE.MeshStandardMaterial;
  private canopyGeo: THREE.ConeGeometry;
  private canopyMat: THREE.MeshStandardMaterial;
  private rockGeo: THREE.DodecahedronGeometry;
  private rockMat: THREE.MeshStandardMaterial;
  private radarDish: THREE.Object3D | null = null;
  private lighthouseBeam: THREE.Object3D | null = null;
  private runwayLightsMat: THREE.MeshBasicMaterial | null = null;
  private lastCenterCx = 99999;
  private lastCenterCz = 99999;
  private viewRadius: number = WORLD_CONFIG.chunkViewRadius;
  private densityScale = 1.0;

  constructor(scene: THREE.Scene, maxAnisotropy: number) {
    const bumpMap = createTerrainBumpTexture();
    this.terrainMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
      envMapIntensity: 0.16,
      bumpMap,
      bumpScale: 0.5,
      flatShading: true,
    });

    // Shared instanced tree & rock geometries (grounded at bottom-center!)
    this.trunkGeo = new THREE.CylinderGeometry(0.45, 0.72, 4.2, 6);
    this.trunkGeo.translate(0, 2.1, 0);
    this.trunkMat = new THREE.MeshStandardMaterial({
      color: '#523a28',
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.15,
    });

    // Multi-tier sculpted pine canopy
    this.canopyGeo = new THREE.ConeGeometry(3.4, 10.5, 7);
    this.canopyGeo.translate(0, 8.2, 0);
    this.canopyMat = new THREE.MeshStandardMaterial({
      color: '#ffffff', // tinted per-instance via setColorAt
      roughness: 0.85,
      metalness: 0.0,
      envMapIntensity: 0.15,
      flatShading: true,
    });

    this.rockGeo = new THREE.DodecahedronGeometry(3.2, 0);
    this.rockGeo.translate(0, 1.4, 0);
    this.rockMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.9,
      metalness: 0.04,
      envMapIntensity: 0.18,
      flatShading: true,
    });

    this.buildAirportAndLandmarks(maxAnisotropy);
    scene.add(this.root);
  }

  public setQuality(viewRadius: number, densityScale: number): void {
    if (this.viewRadius !== viewRadius || this.densityScale !== densityScale) {
      this.viewRadius = viewRadius;
      this.densityScale = densityScale;
      this.lastCenterCx = 99999;
    }
  }

  private buildAirportAndLandmarks(maxAnisotropy: number): void {
    const airport = new THREE.Group();
    const y = WORLD_CONFIG.runwayElevation;

    // 1. Paved Runway 36 (offset +0.15 above plateau to prevent Z-fighting)
    const runwayGeo = new THREE.PlaneGeometry(
      WORLD_CONFIG.runwayHalfWidth * 2,
      WORLD_CONFIG.runwayHalfLength * 2
    );
    runwayGeo.rotateX(-Math.PI / 2);
    const runwayMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: createRunwayTexture(maxAnisotropy),
      roughness: 0.78,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const runway = new THREE.Mesh(runwayGeo, runwayMat);
    runway.position.set(0, y + 0.16, 0);
    runway.receiveShadow = true;
    airport.add(runway);

    // Apron & Taxiway
    const apronGeo = new THREE.PlaneGeometry(82, 130);
    apronGeo.rotateX(-Math.PI / 2);
    const apronMat = new THREE.MeshStandardMaterial({
      color: '#343c48',
      roughness: 0.85,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.set(66, y + 0.13, -15);
    apron.receiveShadow = true;
    airport.add(apron);

    // Runway Edge Lights (InstancedMesh)
    const lightGeo = new THREE.SphereGeometry(0.65, 6, 6);
    this.runwayLightsMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });
    const edgeLights = new THREE.InstancedMesh(lightGeo, this.runwayLightsMat, 28);
    let li = 0;
    for (let i = 0; i < 14; i++) {
      const z = -WORLD_CONFIG.runwayHalfLength + 12 + (i / 13) * (WORLD_CONFIG.runwayHalfLength * 2 - 24);
      _dummy.position.set(-WORLD_CONFIG.runwayHalfWidth - 1.5, y + 0.7, z);
      _dummy.scale.set(1, 1, 1);
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      edgeLights.setMatrixAt(li++, _dummy.matrix);
      _dummy.position.set(WORLD_CONFIG.runwayHalfWidth + 1.5, y + 0.7, z);
      _dummy.updateMatrix();
      edgeLights.setMatrixAt(li++, _dummy.matrix);
    }
    edgeLights.instanceMatrix.needsUpdate = true;
    airport.add(edgeLights);

    // 2. Composite Control Tower (6 distinct parts, grounded at y)
    const tower = new THREE.Group();
    tower.position.set(78, y, -52);
    const concreteMat = new THREE.MeshStandardMaterial({ color: '#d8dfe8', roughness: 0.78, metalness: 0.08 });
    const glassMat = new THREE.MeshStandardMaterial({ color: '#0f2942', roughness: 0.14, metalness: 0.72 });
    const accentMat = new THREE.MeshStandardMaterial({ color: '#f59e0b', roughness: 0.4, metalness: 0.25 });

    const base = new THREE.Mesh(new THREE.BoxGeometry(11, 5, 11), concreteMat);
    base.position.y = 2.5;
    base.castShadow = true;
    base.receiveShadow = true;
    tower.add(base);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 4.4, 22, 8), concreteMat);
    shaft.position.y = 15;
    shaft.castShadow = true;
    tower.add(shaft);

    const cabFloor = new THREE.Mesh(new THREE.CylinderGeometry(6.8, 4.6, 2.2, 8), accentMat);
    cabFloor.position.y = 26.5;
    tower.add(cabFloor);

    const cabGlass = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 6.2, 4.8, 8), glassMat);
    cabGlass.position.y = 30;
    tower.add(cabGlass);

    const roof = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 7.6, 2.2, 8), concreteMat);
    roof.position.y = 33.4;
    tower.add(roof);

    // Rotating Radar Dish
    const radarGroup = new THREE.Group();
    radarGroup.position.y = 35.8;
    const dish = new THREE.Mesh(new THREE.BoxGeometry(5.8, 1.4, 0.7), accentMat);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 6), concreteMat);
    mast.position.y = -0.8;
    radarGroup.add(dish, mast);
    tower.add(radarGroup);
    this.radarDish = radarGroup;
    airport.add(tower);

    // 3. Two Composite Arch-Roof Hangars
    const hangarWallMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.68, metalness: 0.2 });
    const hangarRoofMat = new THREE.MeshStandardMaterial({ color: '#1e3a5f', roughness: 0.42, metalness: 0.45 });
    const doorMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.75, metalness: 0.3 });

    for (const zOff of [10, 56]) {
      const hangar = new THREE.Group();
      hangar.position.set(86, y, zOff);
      const body = new THREE.Mesh(new THREE.BoxGeometry(26, 10, 32), hangarWallMat);
      body.position.y = 5;
      body.castShadow = true;
      body.receiveShadow = true;
      const archRoof = new THREE.Mesh(
        new THREE.CylinderGeometry(13, 13, 32.4, 12, 1, false, 0, Math.PI),
        hangarRoofMat
      );
      archRoof.rotation.z = Math.PI / 2;
      archRoof.rotation.y = Math.PI / 2;
      archRoof.position.y = 10;
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8.2, 22), doorMat);
      door.position.set(-13.1, 4.1, 0);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(26.4, 1.1, 32.4), accentMat);
      stripe.position.y = 9.4;
      hangar.add(body, archRoof, door, stripe);
      airport.add(hangar);
    }

    // 4. Coastal Lighthouse Landmark on northern headland (visible from spawn!)
    const lhX = -195;
    const lhZ = -340;
    const lhY = Math.max(4, getTerrainHeight(lhX, lhZ));
    const lighthouse = new THREE.Group();
    lighthouse.position.set(lhX, lhY - 1, lhZ);
    const lhWhite = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.65 });
    const lhRed = new THREE.MeshStandardMaterial({ color: '#dc2626', roughness: 0.55 });
    const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 6.8, 12, 10), lhWhite);
    lhBase.position.y = 6;
    const lhBand = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.4, 10, 10), lhRed);
    lhBand.position.y = 17;
    const lhTop = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.4, 10, 10), lhWhite);
    lhTop.position.y = 27;
    const lhLamp = new THREE.Mesh(
      new THREE.CylinderGeometry(2.8, 2.8, 4.5, 10),
      new THREE.MeshBasicMaterial({ color: '#fef08a' })
    );
    lhLamp.position.y = 34;
    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(4.2, 4.5, 10), lhRed);
    lhCap.position.y = 38.5;

    // Subtle volumetric-look rotating light cone
    const beamGroup = new THREE.Group();
    beamGroup.position.y = 34;
    const beamGeo = new THREE.ConeGeometry(16, 120, 12, 1, true);
    beamGeo.translate(0, -60, 0);
    beamGeo.rotateX(Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#fde68a',
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beamGroup.add(beam);
    this.lighthouseBeam = beamGroup;

    lighthouse.add(lhBase, lhBand, lhTop, lhLamp, lhCap, beamGroup);
    airport.add(lighthouse);

    this.root.add(airport);
  }

  private createChunk(cx: number, cz: number, lod: 'high' | 'low'): TerrainChunk {
    const size = WORLD_CONFIG.chunkSize;
    const segments = lod === 'high' ? WORLD_CONFIG.chunkSegmentsHigh : WORLD_CONFIG.chunkSegmentsLow;
    const worldX = cx * size;
    const worldZ = cz * size;

    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i) + worldX;
      const vz = pos.getZ(i) + worldZ;
      const h = getTerrainHeight(vx, vz);
      pos.setY(i, h);

      // Compute approximate slope for rock cliffs
      const hx = getTerrainHeight(vx + 6, vz);
      const hz = getTerrainHeight(vx, vz + 6);
      const slope = Math.hypot(hx - h, hz - h) / 6;

      if (Math.abs(vx) < 120 && Math.abs(vz) < 260 && Math.abs(h - WORLD_CONFIG.runwayElevation) < 2) {
        _color.copy(_cRunwayPad);
      } else if (h < 5.5) {
        _color.copy(_cSand);
      } else if (h > 158) {
        _color.copy(_cRock).lerp(_cSnow, THREE.MathUtils.clamp((h - 158) / 45, 0, 1));
      } else if (slope > 0.56) {
        _color.copy(_cRock);
      } else {
        const elevT = THREE.MathUtils.clamp((h - 6) / 105, 0, 1);
        _color.copy(_cGrassLow).lerp(_cGrassHigh, elevT);
        if (slope > 0.34) {
          _color.lerp(_cRock, (slope - 0.34) / 0.24);
        }
      }

      colors[i * 3] = _color.r;
      colors[i * 3 + 1] = _color.g;
      colors[i * 3 + 2] = _color.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(geo, this.terrainMaterial);
    terrainMesh.position.set(worldX, 0, worldZ);
    terrainMesh.receiveShadow = true;

    const group = new THREE.Group();
    group.add(terrainMesh);

    const chunk: TerrainChunk = {
      key: `${cx},${cz}`,
      cx,
      cz,
      lod,
      group,
      terrainMesh,
    };

    // Populate instanced trees and rocks on nearby high-LOD chunks
    if (lod === 'high') {
      const seed = ((cx * 73856093) ^ (cz * 19349663)) >>> 0;
      const rng = mulberry32(seed);
      const maxTrees = Math.floor(WORLD_CONFIG.treesPerChunkMax * this.densityScale);
      const maxRocks = Math.floor(WORLD_CONFIG.rocksPerChunkMax * this.densityScale);

      const treePositions: Array<{ x: number; y: number; z: number; s: number; rot: number; tint: number }> = [];
      for (let i = 0; i < maxTrees; i++) {
        const tx = worldX + (rng() - 0.5) * size;
        const tz = worldZ + (rng() - 0.5) * size;
        if (isOnRunway(tx, tz) || (Math.abs(tx) < 125 && Math.abs(tz) < 245)) continue;
        const ty = getTerrainHeight(tx, tz);
        if (ty < 8 || ty > 118) continue;
        const slope = Math.hypot(getTerrainHeight(tx + 5, tz) - ty, getTerrainHeight(tx, tz + 5) - ty) / 5;
        if (slope > 0.52) continue;
        treePositions.push({
          x: tx,
          y: ty - 0.3,
          z: tz,
          s: 0.78 + rng() * 0.55,
          rot: rng() * Math.PI * 2,
          tint: rng(),
        });
      }

      if (treePositions.length > 0) {
        const trunks = new THREE.InstancedMesh(this.trunkGeo, this.trunkMat, treePositions.length);
        const canopies = new THREE.InstancedMesh(this.canopyGeo, this.canopyMat, treePositions.length);
        for (let i = 0; i < treePositions.length; i++) {
          const t = treePositions[i];
          _dummy.position.set(t.x, t.y, t.z);
          _dummy.rotation.set(0, t.rot, 0);
          _dummy.scale.set(t.s, t.s * (0.9 + t.tint * 0.28), t.s);
          _dummy.updateMatrix();
          trunks.setMatrixAt(i, _dummy.matrix);
          canopies.setMatrixAt(i, _dummy.matrix);
          _color.setHSL(0.32 + (t.tint - 0.5) * 0.05, 0.36, 0.24 + t.tint * 0.11);
          canopies.setColorAt(i, _color);
        }
        trunks.instanceMatrix.needsUpdate = true;
        canopies.instanceMatrix.needsUpdate = true;
        if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
        trunks.computeBoundingSphere();
        canopies.computeBoundingSphere();
        group.add(trunks, canopies);
        chunk.trunksMesh = trunks;
        chunk.canopyMesh = canopies;
      }

      const rockPositions: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number; shade: number }> = [];
      for (let i = 0; i < maxRocks; i++) {
        const rx = worldX + (rng() - 0.5) * size;
        const rz = worldZ + (rng() - 0.5) * size;
        if (Math.abs(rx) < 125 && Math.abs(rz) < 245) continue;
        const ry = getTerrainHeight(rx, rz);
        if (ry < 2 || ry > 165) continue;
        const baseS = 0.7 + rng() * 1.4;
        rockPositions.push({
          x: rx,
          y: ry - 0.6,
          z: rz,
          sx: baseS * (0.85 + rng() * 0.4),
          sy: baseS * (0.55 + rng() * 0.45),
          sz: baseS * (0.85 + rng() * 0.4),
          rot: rng() * Math.PI * 2,
          shade: 0.38 + rng() * 0.18,
        });
      }

      if (rockPositions.length > 0) {
        const rocks = new THREE.InstancedMesh(this.rockGeo, this.rockMat, rockPositions.length);
        for (let i = 0; i < rockPositions.length; i++) {
          const r = rockPositions[i];
          _dummy.position.set(r.x, r.y, r.z);
          _dummy.rotation.set(r.rot * 0.3, r.rot, 0);
          _dummy.scale.set(r.sx, r.sy, r.sz);
          _dummy.updateMatrix();
          rocks.setMatrixAt(i, _dummy.matrix);
          _color.setRGB(r.shade, r.shade * 1.02, r.shade * 1.06);
          rocks.setColorAt(i, _color);
        }
        rocks.instanceMatrix.needsUpdate = true;
        if (rocks.instanceColor) rocks.instanceColor.needsUpdate = true;
        rocks.computeBoundingSphere();
        group.add(rocks);
        chunk.rocksMesh = rocks;
      }
    }

    this.root.add(group);
    return chunk;
  }

  private disposeChunk(chunk: TerrainChunk): void {
    this.root.remove(chunk.group);
    chunk.terrainMesh.geometry.dispose();
    if (chunk.trunksMesh) chunk.trunksMesh.dispose();
    if (chunk.canopyMesh) chunk.canopyMesh.dispose();
    if (chunk.rocksMesh) chunk.rocksMesh.dispose();
  }

  public update(dt: number, anchorPos: THREE.Vector3): void {
    // Animate airport radar & lighthouse beam
    if (this.radarDish) {
      this.radarDish.rotation.y += dt * 1.4;
    }
    if (this.lighthouseBeam) {
      this.lighthouseBeam.rotation.y += dt * 0.85;
    }

    const size = WORLD_CONFIG.chunkSize;
    const centerCx = Math.round(anchorPos.x / size);
    const centerCz = Math.round(anchorPos.z / size);

    if (centerCx === this.lastCenterCx && centerCz === this.lastCenterCz) {
      return;
    }
    this.lastCenterCx = centerCx;
    this.lastCenterCz = centerCz;

    const needed = new Set<string>();
    const r = this.viewRadius;

    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const dist = Math.hypot(dx, dz) * size;
        const desiredLod: 'high' | 'low' = dist <= WORLD_CONFIG.lodDistance ? 'high' : 'low';
        const key = `${cx},${cz}`;
        needed.add(key);

        const existing = this.chunks.get(key);
        if (!existing) {
          this.chunks.set(key, this.createChunk(cx, cz, desiredLod));
        } else if (existing.lod !== desiredLod) {
          this.disposeChunk(existing);
          this.chunks.set(key, this.createChunk(cx, cz, desiredLod));
        }
      }
    }

    for (const [key, chunk] of this.chunks.entries()) {
      if (!needed.has(key)) {
        this.disposeChunk(chunk);
        this.chunks.delete(key);
      }
    }
  }

  public dispose(): void {
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    this.terrainMaterial.dispose();
    this.trunkGeo.dispose();
    this.trunkMat.dispose();
    this.canopyGeo.dispose();
    this.canopyMat.dispose();
    this.rockGeo.dispose();
    this.rockMat.dispose();
    this.runwayLightsMat?.dispose();
  }
}
