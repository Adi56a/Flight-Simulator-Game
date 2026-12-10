import * as THREE from 'three';
import { TIME_OF_DAY_PRESETS, TimeOfDayId, TimeOfDayPreset } from '../config/world';

const SKY_VERTEX_SHADER = `
  varying vec3 vWorldDir;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunGlowColor;
  uniform vec3 uSunDir;
  uniform float uStarIntensity;
  varying vec3 vWorldDir;

  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    float h = clamp(dir.y, 0.0, 1.0);
    float horizonBlend = pow(1.0 - h, 2.35);

    // Rayleigh-inspired zenith-to-horizon scatter
    vec3 col = mix(uTopColor, uHorizonColor, horizonBlend);

    // Subtle below-horizon water-mist blend
    if (dir.y < 0.0) {
      col = mix(uHorizonColor, uHorizonColor * 0.65, clamp(-dir.y * 4.0, 0.0, 1.0));
    }

    // Mie solar forward scattering + crisp sun disc
    float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
    float halo = pow(sunDot, 10.0) * 0.42 + pow(sunDot, 64.0) * 0.55;
    float disc = smoothstep(0.9982, 0.9994, sunDot);
    col += uSunGlowColor * halo + vec3(1.0, 0.97, 0.88) * disc * 1.4;

    // Night stars
    if (uStarIntensity > 0.01 && dir.y > 0.04) {
      vec3 starCell = floor(dir * 210.0);
      float n = hash(starCell);
      float star = smoothstep(0.994, 0.9995, n) * uStarIntensity * smoothstep(0.04, 0.32, dir.y);
      col += vec3(0.88, 0.94, 1.0) * star * 1.3;
    }

    gl_FragColor = vec4(col, 1.0);
  }
`;

const _cA = new THREE.Color();
const _cB = new THREE.Color();

export class SkySystem {
  public skyMesh: THREE.Mesh;
  public sunLight: THREE.DirectionalLight;
  public hemiLight: THREE.HemisphereLight;
  public sunDirection = new THREE.Vector3(0.5, 0.7, 0.4).normalize();
  public fog: THREE.FogExp2;

  private material: THREE.ShaderMaterial;
  private cycleTime = 0.38; // 0..1 across 24h
  private currentPreset: TimeOfDayId = 'day';
  private shadowRange = 140;

  constructor(scene: THREE.Scene, enableShadows: boolean) {
    const geo = new THREE.SphereGeometry(2800, 32, 20);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTopColor: { value: new THREE.Color(TIME_OF_DAY_PRESETS.day.skyTop) },
        uHorizonColor: { value: new THREE.Color(TIME_OF_DAY_PRESETS.day.skyHorizon) },
        uSunGlowColor: { value: new THREE.Color(TIME_OF_DAY_PRESETS.day.skySunGlow) },
        uSunDir: { value: this.sunDirection.clone() },
        uStarIntensity: { value: 0 },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.skyMesh = new THREE.Mesh(geo, this.material);
    this.skyMesh.frustumCulled = false;
    this.skyMesh.renderOrder = -10;
    scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight(
      TIME_OF_DAY_PRESETS.day.hemiSky,
      TIME_OF_DAY_PRESETS.day.hemiGround,
      TIME_OF_DAY_PRESETS.day.hemiIntensity
    );
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(
      TIME_OF_DAY_PRESETS.day.sunColor,
      TIME_OF_DAY_PRESETS.day.sunIntensity
    );
    this.sunLight.castShadow = enableShadows;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 560;
    this.sunLight.shadow.camera.left = -this.shadowRange;
    this.sunLight.shadow.camera.right = this.shadowRange;
    this.sunLight.shadow.camera.top = this.shadowRange;
    this.sunLight.shadow.camera.bottom = -this.shadowRange;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.fog = new THREE.FogExp2(
      TIME_OF_DAY_PRESETS.day.fogColor,
      TIME_OF_DAY_PRESETS.day.fogDensity
    );
    scene.fog = this.fog;

    this.applyPreset('day');
  }

  public getCurrentPreset(): TimeOfDayPreset {
    return TIME_OF_DAY_PRESETS[this.currentPreset];
  }

  public applyPreset(id: TimeOfDayId, renderer?: THREE.WebGLRenderer): void {
    this.currentPreset = id;
    const p = TIME_OF_DAY_PRESETS[id];
    const elev = THREE.MathUtils.degToRad(p.sunElevationDeg);
    const azim = THREE.MathUtils.degToRad(p.sunAzimuthDeg);

    this.sunDirection.set(
      Math.cos(elev) * Math.sin(azim),
      Math.sin(elev),
      Math.cos(elev) * Math.cos(azim)
    ).normalize();

    this.material.uniforms.uTopColor.value.set(p.skyTop);
    this.material.uniforms.uHorizonColor.value.set(p.skyHorizon);
    this.material.uniforms.uSunGlowColor.value.set(p.skySunGlow);
    this.material.uniforms.uSunDir.value.copy(this.sunDirection);
    this.material.uniforms.uStarIntensity.value = p.starIntensity;

    this.sunLight.color.set(p.sunColor);
    this.sunLight.intensity = p.sunIntensity;
    this.hemiLight.color.set(p.hemiSky);
    this.hemiLight.groundColor.set(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;

    this.fog.color.set(p.fogColor);
    this.fog.density = p.fogDensity;

    if (renderer) {
      renderer.toneMappingExposure = p.exposure;
    }

    // Sync cycle time anchor
    this.cycleTime = id === 'dawn' ? 0.22 : id === 'day' ? 0.45 : id === 'sunset' ? 0.75 : 0.96;
  }

  public update(
    dt: number,
    anchorPos: THREE.Vector3,
    dayNightCycle: boolean,
    fogDensityScale = 1
  ): void {
    // Keep sky dome centered on camera/anchor so horizon never clips
    this.skyMesh.position.copy(anchorPos);

    if (dayNightCycle) {
      this.cycleTime = (this.cycleTime + dt * 0.0085) % 1;
      const order: TimeOfDayId[] = ['night', 'dawn', 'day', 'sunset', 'night'];
      const scaled = this.cycleTime * 4;
      const idx = Math.floor(scaled) % 4;
      const frac = scaled - Math.floor(scaled);
      const a = TIME_OF_DAY_PRESETS[order[idx]];
      const b = TIME_OF_DAY_PRESETS[order[idx + 1]];

      const elev = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(a.sunElevationDeg, b.sunElevationDeg, frac));
      const azim = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(a.sunAzimuthDeg, b.sunAzimuthDeg, frac));
      this.sunDirection.set(
        Math.cos(elev) * Math.sin(azim),
        Math.sin(elev),
        Math.cos(elev) * Math.cos(azim)
      ).normalize();

      this.material.uniforms.uSunDir.value.copy(this.sunDirection);
      this.material.uniforms.uTopColor.value.copy(_cA.set(a.skyTop)).lerp(_cB.set(b.skyTop), frac);
      this.material.uniforms.uHorizonColor.value.copy(_cA.set(a.skyHorizon)).lerp(_cB.set(b.skyHorizon), frac);
      this.material.uniforms.uSunGlowColor.value.copy(_cA.set(a.skySunGlow)).lerp(_cB.set(b.skySunGlow), frac);
      this.material.uniforms.uStarIntensity.value = THREE.MathUtils.lerp(a.starIntensity, b.starIntensity, frac);

      this.sunLight.color.copy(_cA.set(a.sunColor)).lerp(_cB.set(b.sunColor), frac);
      this.sunLight.intensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, frac);
      this.hemiLight.color.copy(_cA.set(a.hemiSky)).lerp(_cB.set(b.hemiSky), frac);
      this.hemiLight.groundColor.copy(_cA.set(a.hemiGround)).lerp(_cB.set(b.hemiGround), frac);
      this.hemiLight.intensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, frac);
      this.fog.color.copy(_cA.set(a.fogColor)).lerp(_cB.set(b.fogColor), frac);
      this.fog.density = THREE.MathUtils.lerp(a.fogDensity, b.fogDensity, frac) * fogDensityScale;
    } else {
      this.fog.density = TIME_OF_DAY_PRESETS[this.currentPreset].fogDensity * fogDensityScale;
    }

    // Keep tight directional shadow frustum centered around aircraft
    this.sunLight.target.position.set(anchorPos.x, Math.max(0, anchorPos.y - 25), anchorPos.z);
    this.sunLight.position
      .copy(this.sunLight.target.position)
      .addScaledVector(this.sunDirection, 260);
    this.sunLight.target.updateMatrixWorld();
  }

  public dispose(): void {
    this.skyMesh.geometry.dispose();
    this.material.dispose();
  }
}
