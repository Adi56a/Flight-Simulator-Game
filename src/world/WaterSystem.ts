import * as THREE from 'three';
import { TIME_OF_DAY_PRESETS, TimeOfDayId, WORLD_CONFIG } from '../config/world';

const WATER_VERTEX_SHADER = `
  uniform float uTime;
  varying vec3 vWorldPos;
  void main() {
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    // Subtle physical ocean swell
    float w1 = sin(worldPosition.x * 0.025 + uTime * 1.15) * 0.35;
    float w2 = cos(worldPosition.z * 0.031 - uTime * 0.92) * 0.28;
    worldPosition.y += w1 + w2;
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const WATER_FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uDeepColor;
  uniform vec3 uShallowColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform float uFogDensity;
  varying vec3 vWorldPos;

  // Analytical multi-wave surface normal for crisp glints without external normal maps
  vec3 computeWaterNormal(vec2 p, float t) {
    float dx = 0.0;
    float dz = 0.0;

    dx += cos(p.x * 0.075 + t * 1.4) * 0.055;
    dz += sin(p.y * 0.082 - t * 1.1) * 0.055;

    float d1 = p.x * 0.14 + p.y * 0.11 + t * 1.9;
    dx += cos(d1) * 0.035;
    dz += cos(d1) * 0.028;

    float d2 = p.x * 0.29 - p.y * 0.24 - t * 2.4;
    dx += sin(d2) * 0.024;
    dz -= sin(d2) * 0.02;

    return normalize(vec3(-dx, 1.0, -dz));
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPos;
    float dist = length(viewVec);
    vec3 viewDir = viewVec / max(dist, 0.001);

    // Attenuate high-frequency ripple normals in the distance to prevent shimmer aliasing
    float detailFade = 1.0 - smoothstep(250.0, 1800.0, dist);
    vec3 normal = normalize(mix(vec3(0.0, 1.0, 0.0), computeWaterNormal(vWorldPos.xz, uTime), detailFade));

    // Fresnel term (Schlick)
    float cosTheta = max(dot(viewDir, normal), 0.0);
    float fresnel = 0.05 + 0.95 * pow(1.0 - cosTheta, 4.2);

    // Subtle wave-crest color variation
    float crest = smoothstep(-0.2, 0.55, sin(vWorldPos.x * 0.025 + uTime * 1.15) + cos(vWorldPos.z * 0.031 - uTime * 0.92));
    vec3 waterBase = mix(uDeepColor, uShallowColor, crest * 0.42 + (1.0 - cosTheta) * 0.22);

    // Sky reflection + sun specular highlight
    vec3 col = mix(waterBase, uSkyHorizon * 0.95, clamp(fresnel * 0.78, 0.0, 0.85));
    vec3 halfVec = normalize(normalize(uSunDir) + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 110.0) * 1.35 + pow(max(dot(normal, halfVec), 0.0), 22.0) * 0.22;
    col += uSunColor * spec;

    // Exponential fog blend matching Three.js FogExp2
    float fogFactor = 1.0 - exp(-(uFogDensity * dist) * (uFogDensity * dist));
    col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

    gl_FragColor = vec4(col, 0.96);
  }
`;

export class WaterSystem {
  public mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const geo = new THREE.PlaneGeometry(5200, 5200, 64, 64);
    geo.rotateX(-Math.PI / 2);

    const preset = TIME_OF_DAY_PRESETS.day;
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: new THREE.Vector3(0.4, 0.75, 0.5).normalize() },
        uSunColor: { value: new THREE.Color(preset.sunColor) },
        uDeepColor: { value: new THREE.Color(preset.waterDeep) },
        uShallowColor: { value: new THREE.Color(preset.waterShallow) },
        uSkyHorizon: { value: new THREE.Color(preset.skyHorizon) },
        uFogColor: { value: new THREE.Color(preset.fogColor) },
        uFogDensity: { value: preset.fogDensity },
      },
      vertexShader: WATER_VERTEX_SHADER,
      fragmentShader: WATER_FRAGMENT_SHADER,
      transparent: true,
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = WORLD_CONFIG.waterLevel;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  public syncLighting(
    presetId: TimeOfDayId,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number
  ): void {
    const preset = TIME_OF_DAY_PRESETS[presetId];
    this.material.uniforms.uDeepColor.value.set(preset.waterDeep);
    this.material.uniforms.uShallowColor.value.set(preset.waterShallow);
    this.material.uniforms.uSkyHorizon.value.copy(fogColor);
    this.material.uniforms.uSunDir.value.copy(sunDir);
    this.material.uniforms.uSunColor.value.copy(sunColor);
    this.material.uniforms.uFogColor.value.copy(fogColor);
    this.material.uniforms.uFogDensity.value = fogDensity;
  }

  public update(
    elapsed: number,
    anchorPos: THREE.Vector3,
    sunDir: THREE.Vector3,
    sunColor: THREE.Color,
    fogColor: THREE.Color,
    fogDensity: number
  ): void {
    this.material.uniforms.uTime.value = elapsed;
    this.material.uniforms.uSunDir.value.copy(sunDir);
    this.material.uniforms.uSunColor.value.copy(sunColor);
    this.material.uniforms.uFogColor.value.copy(fogColor);
    this.material.uniforms.uSkyHorizon.value.copy(fogColor);
    this.material.uniforms.uFogDensity.value = fogDensity;

    // Snap ocean plane in 80m steps so waves don't jitter while ocean remains endless
    this.mesh.position.x = Math.round(anchorPos.x / 80) * 80;
    this.mesh.position.z = Math.round(anchorPos.z / 80) * 80;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
