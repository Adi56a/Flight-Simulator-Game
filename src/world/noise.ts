import { WORLD_CONFIG } from '../config/world';

// Fast deterministic 2D Simplex Noise (Gustavson algorithm)
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;

const GRAD3: ReadonlyArray<[number, number]> = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [1, 0], [-1, 0],
  [0, 1], [0, -1], [0, 1], [0, -1],
];

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Simplex2D {
  private perm = new Uint8Array(512);
  private permMod12 = new Uint8Array(512);

  constructor(seed = 4219) {
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    const rng = mulberry32(seed);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    for (let i = 0; i < 512; i++) {
      this.perm[i] = p[i & 255];
      this.permMod12[i] = this.perm[i] % 12;
    }
  }

  noise(xin: number, yin: number): number {
    let n0 = 0;
    let n1 = 0;
    let n2 = 0;
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const X0 = i - t;
    const Y0 = j - t;
    const x0 = xin - X0;
    const y0 = yin - Y0;

    let i1 = 0;
    let j1 = 0;
    if (x0 > y0) {
      i1 = 1;
      j1 = 0;
    } else {
      i1 = 0;
      j1 = 1;
    }

    const x1 = x0 - i1 + G2;
    const y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2;
    const y2 = y0 - 1 + 2 * G2;

    const ii = i & 255;
    const jj = j & 255;

    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 >= 0) {
      const gi0 = this.permMod12[ii + this.perm[jj]];
      t0 *= t0;
      n0 = t0 * t0 * (GRAD3[gi0][0] * x0 + GRAD3[gi0][1] * y0);
    }

    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 >= 0) {
      const gi1 = this.permMod12[ii + i1 + this.perm[jj + j1]];
      t1 *= t1;
      n1 = t1 * t1 * (GRAD3[gi1][0] * x1 + GRAD3[gi1][1] * y1);
    }

    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 >= 0) {
      const gi2 = this.permMod12[ii + 1 + this.perm[jj + 1]];
      t2 *= t2;
      n2 = t2 * t2 * (GRAD3[gi2][0] * x2 + GRAD3[gi2][1] * y2);
    }

    return 70 * (n0 + n1 + n2);
  }
}

const simplexMain = new Simplex2D(7713);
const simplexDetail = new Simplex2D(1927);

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Deterministic archipelago heightfield (meters).
 * Produces an airport plateau near (0, 0), a scenic coastal bay,
 * dramatic ridge mountains, and a flyable low-altitude river canyon to the north-west.
 */
export function getTerrainHeight(x: number, z: number): number {
  const nx = x * 0.00072;
  const nz = z * 0.00072;

  // Multi-octave FBM
  const n1 = simplexMain.noise(nx, nz);
  const n2 = simplexMain.noise(nx * 2.15 + 13.4, nz * 2.15 - 8.2) * 0.48;
  const n3 = simplexDetail.noise(nx * 4.8 - 5.1, nz * 4.8 + 17.9) * 0.2;
  const ridge = 1 - Math.abs(simplexMain.noise(nx * 1.35 + 41.2, nz * 1.35 + 22.8));

  // Archipelago island mask: keeps ocean around coastlines and creates rich islands
  const continent = simplexMain.noise(x * 0.00032 - 3.1, z * 0.00032 + 5.7);
  let h = (n1 * 0.65 + n2 + n3) * 140 + Math.pow(ridge, 2.2) * 115 + continent * 95 - 32;

  // Carve a scenic curved coastal canyon along z < -280 for the Canyon Run mission
  const canyonCenterX = Math.sin(z * 0.0028) * 260 - 520;
  const distToCanyon = Math.abs(x - canyonCenterX);
  if (z < -180 && z > -2400) {
    const canyonMask = 1 - smoothstep(45, 190, distToCanyon);
    const canyonWalls = smoothstep(55, 150, distToCanyon) * (1 - smoothstep(150, 340, distToCanyon));
    h = h * (1 - canyonMask * 0.78) + canyonMask * 12 + canyonWalls * 85;
  }

  // Ensure a scenic bay east of the airport (x > 260 && x < 950 && |z| < 480)
  const bayDx = (x - 580) / 360;
  const bayDz = (z - 40) / 420;
  const bayDist = Math.sqrt(bayDx * bayDx + bayDz * bayDz);
  if (bayDist < 1.25) {
    const bayCarve = 1 - smoothstep(0.45, 1.25, bayDist);
    h = h * (1 - bayCarve) + -18 * bayCarve;
  }

  // Flatten coastal airport island plateau around (0, 0)
  const ax = Math.abs(x - WORLD_CONFIG.airportCenter.x);
  const az = Math.abs(z - WORLD_CONFIG.airportCenter.z);
  const airportBox = Math.max(ax / 135, az / 290);
  if (airportBox < 1.75) {
    const flatBlend = 1 - smoothstep(0.75, 1.75, airportBox);
    h = h * (1 - flatBlend) + WORLD_CONFIG.runwayElevation * flatBlend;
  }

  return h;
}

export function isOnRunway(x: number, z: number): boolean {
  const dx = Math.abs(x - WORLD_CONFIG.airportCenter.x);
  const dz = Math.abs(z - WORLD_CONFIG.airportCenter.z);
  return dx <= WORLD_CONFIG.runwayHalfWidth + 6 && dz <= WORLD_CONFIG.runwayHalfLength + 16;
}
