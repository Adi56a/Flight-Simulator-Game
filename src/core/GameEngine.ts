import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import {
  AircraftId,
  getAircraftSpec,
  getSkinById,
  getTrailById,
} from '../config/aircraft';
import { GameModeId, getModeMeta } from '../config/modes';
import { PHYSICS_CONFIG } from '../config/physics';
import { TimeOfDayId, WORLD_CONFIG } from '../config/world';
import { FlightModel, FlightTelemetry, GhostFrame } from '../physics/flightModel';
import { ModeController, ModeHudState, RunResult } from '../modes/ModeController';
import { GameSettings, GraphicsQuality } from '../services/saveService';
import { SkySystem } from '../world/SkySystem';
import { WaterSystem } from '../world/WaterSystem';
import { CloudSystem } from '../world/CloudSystem';
import { TerrainManager } from '../world/TerrainManager';
import {
  BuiltAircraft,
  buildAircraftMesh,
  buildGhostAircraftMesh,
  buildTargetDroneMesh,
} from '../entities/AircraftBuilder';
import { RingSystem } from '../entities/RingSystem';
import { AmbientLife } from '../entities/AmbientLife';
import { ParticleSystem } from '../entities/ParticleSystem';
import { InputManager } from './InputManager';
import { AudioEngine } from './AudioEngine';
import { NovaEvent } from '../services/novaService';

export type EngineSceneState =
  | 'menu'
  | 'hangar'
  | 'playing'
  | 'paused'
  | 'photo'
  | 'crash'
  | 'results'
  | 'replay';

export type CameraMode = 'chase' | 'cockpit' | 'orbit';
export type PhotoFilterId = 'none' | 'cinematic' | 'golden' | 'noir' | 'vivid' | 'vintage';

export interface HudSnapshot {
  telemetry: FlightTelemetry;
  mode: ModeHudState;
  cameraMode: CameraMode;
  cloudWhiteout: number; // 0..1
  ringFlash: number; // 0..1
  fps: number;
  canRewind: boolean;
  playerX: number;
  playerZ: number;
  waypoint: { x: number; y: number; z: number } | null;
  waypointScreen: { x: number; y: number; visible: boolean; distM: number } | null;
  activeQuality: Exclude<GraphicsQuality, 'auto'>;
  replayProgress: number; // 0..1 when watching replay
  contextualHint: string | null;
}

export interface EngineCallbacks {
  onHudUpdate: (snap: HudSnapshot) => void;
  onStateChange: (state: EngineSceneState) => void;
  onRunFinished: (result: RunResult, ghostFrames: GhostFrame[]) => void;
  onCrash: (reason: string) => void;
  onNovaEvent: (event: NovaEvent, telemetry: FlightTelemetry, detail?: string) => void;
  onReady: () => void;
}

// Combined lightweight post-processing shader (Vignette + Speed Chromatic Aberration + Photo Filters)
const SkyPostShader = {
  uniforms: {
    tDiffuse: { value: null },
    uChromatic: { value: 0.0 },
    uVignette: { value: 0.28 },
    uFilterMode: { value: 0 }, // 0 none, 1 cinematic, 2 golden, 3 noir, 4 vivid, 5 vintage
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uChromatic;
    uniform float uVignette;
    uniform int uFilterMode;
    varying vec2 vUv;

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);

      vec3 col;
      if (uChromatic > 0.0002) {
        vec2 off = dir * uChromatic * dist;
        col.r = texture2D(tDiffuse, vUv - off).r;
        col.g = texture2D(tDiffuse, vUv).g;
        col.b = texture2D(tDiffuse, vUv + off).b;
      } else {
        col = texture2D(tDiffuse, vUv).rgb;
      }

      if (uFilterMode == 1) {
        // Cinematic teal-orange contrast
        col = pow(col, vec3(1.06));
        col.r *= 1.05;
        col.b *= 1.06;
      } else if (uFilterMode == 2) {
        // Golden warm glow
        col.r *= 1.14;
        col.g *= 1.03;
        col.b *= 0.86;
      } else if (uFilterMode == 3) {
        // High-contrast Noir
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        col = vec3(smoothstep(0.06, 0.94, l));
      } else if (uFilterMode == 4) {
        // Vivid saturation boost
        float l = dot(col, vec3(0.299, 0.587, 0.114));
        col = mix(vec3(l), col, 1.38);
      } else if (uFilterMode == 5) {
        // Vintage film warmth
        col = mix(col, vec3(dot(col, vec3(0.393, 0.769, 0.189)), dot(col, vec3(0.349, 0.686, 0.168)), dot(col, vec3(0.272, 0.534, 0.131))), 0.45);
      }

      float vig = smoothstep(0.95, 0.35, dist * (1.0 + uVignette));
      col *= mix(1.0 - uVignette, 1.0, vig);

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

// Module-level zero-GC scratch objects
const _interpPos = new THREE.Vector3();
const _interpQuat = new THREE.Quaternion();
const _camTargetPos = new THREE.Vector3();
const _camLookTarget = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _proj = new THREE.Vector3();
const _turntableOrigin = new THREE.Vector3(44, WORLD_CONFIG.runwayElevation + 3.4, -46);

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function vibrateSafe(ms: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore on unsupported browsers
  }
}

export class GameEngine {
  public readonly isSoftwareGl: boolean;
  public readonly isMobile: boolean;
  public readonly input = new InputManager();
  public readonly audio = new AudioEngine();
  public readonly flight: FlightModel;
  public readonly mode = new ModeController();

  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private postPass: ShaderPass | null = null;

  private sky: SkySystem;
  private water: WaterSystem;
  private clouds: CloudSystem;
  private terrain: TerrainManager;
  private rings: RingSystem;
  private ambient: AmbientLife;
  private particles: ParticleSystem;

  private playerAircraft: BuiltAircraft;
  private playerAircraftId: AircraftId = 'prop';
  private ghostMesh: THREE.Group | null = null;
  private ghostPlaybackFrames: GhostFrame[] = [];
  private droneMesh: THREE.Group;
  private turntablePedestal: THREE.Group;

  private sceneState: EngineSceneState = 'menu';
  private cameraMode: CameraMode = 'chase';
  private photoFilter: PhotoFilterId = 'none';
  private settings: GameSettings;
  private activeQuality: Exclude<GraphicsQuality, 'auto'> = 'high';

  private frameId = 0;
  private running = false;
  private hidden = false;
  private lastTimeMs = 0;
  private physicsAccum = 0;
  private elapsed = 0;
  private hudEmitAccum = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private autoQualTimer = 0;
  private autoQualEvaluated = false;

  // Juice / FX state
  private trauma = 0;
  private ringFlash = 0;
  private cloudWhiteout = 0;
  private crashSlowMoTimer = 0;
  private nearMissCooldown = 0;
  private idleNovaTimer = 0;
  private menuAngle = 0.6;
  private menuCameraSnapped = false;

  // Orbit / Photo / Hangar pointer drag state
  private orbitYaw = 0.55;
  private orbitPitch = 0.24;
  private orbitDist = 17;
  private pointerDown = false;
  private pointerLastX = 0;
  private pointerLastY = 0;

  // Replay playback state
  private replayFrames: GhostFrame[] = [];
  private replayTime = 0;

  constructor(
    container: HTMLElement,
    initialAircraft: AircraftId,
    initialSkinId: string,
    initialTrailId: string,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.settings = settings;
    this.playerAircraftId = initialAircraft;
    this.isSoftwareGl = detectSoftwareGl();
    this.isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    // 1. Renderer setup (ACESFilmic + SRGB + Software WebGL safe guard)
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const maxDpr = this.isSoftwareGl ? 1 : this.isMobile ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'skydrift-canvas');
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Camera & Studio RoomEnvironment reflections
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(PHYSICS_CONFIG.fovMin, w / Math.max(1, h), 0.35, 3400);

    // 3. Lightweight Post-Processing (skipped automatically on software WebGL)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.38, 0.35, 0.88);
      this.composer.addPass(this.bloomPass);
      this.postPass = new ShaderPass(SkyPostShader);
      this.composer.addPass(this.postPass);
    }

    // 4. World Systems
    this.sky = new SkySystem(this.scene, !this.isSoftwareGl);
    this.water = new WaterSystem(this.scene);
    this.clouds = new CloudSystem(this.scene);
    this.terrain = new TerrainManager(this.scene, this.renderer.capabilities.getMaxAnisotropy());
    this.rings = new RingSystem(this.scene);
    this.ambient = new AmbientLife(this.scene);
    this.particles = new ParticleSystem(this.scene);

    // 5. Hangar Turntable Pedestal on airport apron
    this.turntablePedestal = this.buildTurntablePedestal();
    this.turntablePedestal.position.set(_turntableOrigin.x, WORLD_CONFIG.runwayElevation + 0.2, _turntableOrigin.z);
    this.scene.add(this.turntablePedestal);

    // 6. Physics & Entities
    const spec = getAircraftSpec(initialAircraft);
    this.flight = new FlightModel(spec);
    this.flight.setFlightAssist(settings.flightAssist);
    this.audio.setEngineType(spec.engineType);

    this.playerAircraft = buildAircraftMesh(initialAircraft, getSkinById(initialSkinId));
    this.scene.add(this.playerAircraft.group);

    const trail = getTrailById(initialTrailId);
    this.particles.setTrailColors(trail.color, trail.secondaryColor);

    this.droneMesh = buildTargetDroneMesh();
    this.droneMesh.visible = false;
    this.scene.add(this.droneMesh);

    // Apply settings & initial world terrain
    this.applySettings(settings);
    this.terrain.update(0, new THREE.Vector3(0, 80, 0));

    // Pre-warm shaders on GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind listeners
    this.input.attach();
    window.addEventListener('resize', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('wheel', this.onWheel, { passive: true });
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);

    this.startLoop();
    this.callbacks.onReady();
  }

  private buildTurntablePedestal(): THREE.Group {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(8.5, 9.2, 0.65, 32),
      new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.32, metalness: 0.72 })
    );
    disc.position.y = 0.32;
    disc.receiveShadow = true;
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(8.6, 0.14, 8, 48),
      new THREE.MeshBasicMaterial({ color: '#22d3ee' })
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.66;
    g.add(disc, rim);
    return g;
  }

  public setAircraft(aircraftId: AircraftId, skinId: string, trailId: string): void {
    const skin = getSkinById(skinId);
    const trail = getTrailById(trailId);
    this.particles.setTrailColors(trail.color, trail.secondaryColor);

    if (aircraftId !== this.playerAircraftId) {
      this.scene.remove(this.playerAircraft.group);
      this.playerAircraftId = aircraftId;
      this.playerAircraft = buildAircraftMesh(aircraftId, skin);
      this.scene.add(this.playerAircraft.group);

      const spec = getAircraftSpec(aircraftId);
      this.flight.setSpec(spec);
      this.audio.setEngineType(spec.engineType);
    } else {
      this.playerAircraft.applySkin(skin);
    }
  }

  public applySettings(settings: GameSettings): void {
    this.settings = settings;
    this.flight.setFlightAssist(settings.flightAssist);
    this.input.setConfig(settings.keyBindings, settings.invertY, settings.gyroSteering);
    this.audio.setVolumes(settings.masterVolume, settings.engineVolume, settings.musicVolume);
    this.sky.applyPreset(settings.timeOfDay, this.renderer);
    this.water.syncLighting(
      settings.timeOfDay,
      this.sky.sunDirection,
      this.sky.sunLight.color,
      this.sky.fog.color,
      this.sky.fog.density
    );
    this.applyGraphicsQuality(settings.graphicsQuality === 'auto' ? this.activeQuality : settings.graphicsQuality);
  }

  public setTimeOfDay(id: TimeOfDayId): void {
    this.settings = { ...this.settings, timeOfDay: id };
    this.sky.applyPreset(id, this.renderer);
    this.water.syncLighting(
      id,
      this.sky.sunDirection,
      this.sky.sunLight.color,
      this.sky.fog.color,
      this.sky.fog.density
    );
  }

  private applyGraphicsQuality(q: Exclude<GraphicsQuality, 'auto'>): void {
    this.activeQuality = q;
    const isLow = q === 'low';
    const isMed = q === 'medium';
    const isUltra = q === 'ultra';

    if (!this.isSoftwareGl) {
      const cap = this.isMobile ? 1.5 : 2;
      const dpr = isLow ? 1 : isMed ? Math.min(1.25, cap) : isUltra ? cap : Math.min(1.6, cap);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dpr));
      this.renderer.shadowMap.enabled = !isLow;
      this.sky.sunLight.castShadow = !isLow;
      if (this.bloomPass) {
        this.bloomPass.enabled = !isLow;
        this.bloomPass.strength = isUltra ? 0.48 : 0.34;
      }
      if (this.postPass) {
        this.postPass.enabled = !isLow;
      }
    }

    const viewR = isLow ? 2 : isUltra ? 4 : 3;
    const density = isLow ? 0.35 : isMed ? 0.65 : isUltra ? 1.15 : 0.9;
    this.terrain.setQuality(viewR, density);
  }

  public setSceneState(next: EngineSceneState): void {
    this.sceneState = next;
    this.input.clearHeld();
    if (next === 'menu') {
      this.menuCameraSnapped = false;
    } else if (next === 'hangar') {
      this.orbitYaw = -0.82;
      this.orbitPitch = 0.2;
      this.orbitDist = 13.8;
      // Immediately place aircraft & snap camera so there is zero building fly-through
      this.playerAircraft.group.position.copy(_turntableOrigin);
      this.playerAircraft.group.rotation.set(0.05, -0.45, 0);
      this.camera.position.set(
        _turntableOrigin.x + Math.sin(this.orbitYaw) * this.orbitDist,
        _turntableOrigin.y + Math.sin(this.orbitPitch) * this.orbitDist + 1.4,
        _turntableOrigin.z + Math.cos(this.orbitYaw) * this.orbitDist
      );
      this.camera.fov = 48;
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(_turntableOrigin.x, _turntableOrigin.y - 1.1, _turntableOrigin.z);
    } else if (next === 'photo') {
      this.orbitYaw = 0.5;
      this.orbitPitch = 0.18;
      this.orbitDist = 16;
    }
    this.callbacks.onStateChange(next);
  }

  public getSceneState(): EngineSceneState {
    return this.sceneState;
  }

  public startFlight(modeId: GameModeId, ghostBestRun: GhostFrame[] = []): void {
    this.audio.initOnGesture();
    const spawn = this.mode.start(modeId);
    this.flight.reset(spawn.x, spawn.y, spawn.z, spawn.headingRad);
    this.rings.configureCourse(this.mode.rings, this.mode.deliveryZones);
    this.particles.clearAll();
    this.trauma = 0;
    this.ringFlash = 0;
    this.cloudWhiteout = 0;
    this.crashSlowMoTimer = 0;
    this.idleNovaTimer = 0;
    this.cameraMode = 'chase';

    // Setup Ghost Race translucent clone
    if (this.ghostMesh) {
      this.scene.remove(this.ghostMesh);
      this.ghostMesh = null;
    }
    this.ghostPlaybackFrames = modeId === 'ghost-race' ? ghostBestRun : [];
    if (modeId === 'ghost-race' && ghostBestRun.length > 5) {
      this.ghostMesh = buildGhostAircraftMesh(this.playerAircraftId);
      this.scene.add(this.ghostMesh);
    }

    this.droneMesh.visible = modeId === 'mission-chase';

    // Place camera cleanly behind spawned aircraft immediately
    _forward.set(0, 0, -1).applyQuaternion(this.flight.quaternion);
    this.camera.position.copy(this.flight.position).addScaledVector(_forward, -16).add(new THREE.Vector3(0, 5.5, 0));
    this.camera.lookAt(this.flight.position);

    this.setSceneState('playing');
    this.callbacks.onNovaEvent('mission_start', this.flight.getTelemetry(), getModeMeta(modeId).name);
  }

  public triggerRewind(): void {
    if (this.sceneState !== 'playing' && this.sceneState !== 'crash') return;
    if (this.flight.rewind(PHYSICS_CONFIG.rewindSeconds)) {
      this.audio.playRewindSound();
      vibrateSafe([25, 30, 40]);
      this.trauma = 0.35;
      this.ringFlash = 0.55;
      this.crashSlowMoTimer = 0;
      if (this.sceneState === 'crash') {
        this.setSceneState('playing');
      }
    }
  }

  public continueAfterCrash(): void {
    if (this.sceneState !== 'crash') return;
    this.flight.continueInAir();
    this.crashSlowMoTimer = 0;
    this.setSceneState('playing');
  }

  public endRunNow(): void {
    if (this.sceneState === 'playing' && this.mode.modeId === 'free-flight') {
      const res = this.mode.finishFreeFlight();
      this.finishRunAndNotify(res);
      return;
    }
    const res = this.mode.finishOnCrash();
    this.finishRunAndNotify(res);
  }

  public startReplay(): void {
    const frames = this.flight.ghostFrames;
    if (frames.length < 4) return;
    this.replayFrames = frames;
    this.replayTime = 0;
    this.setSceneState('replay');
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'orbit'];
    const idx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[idx];
    this.audio.playUiClick();
  }

  public setPhotoFilter(filter: PhotoFilterId): void {
    this.photoFilter = filter;
    if (this.postPass) {
      const map: Record<PhotoFilterId, number> = {
        none: 0,
        cinematic: 1,
        golden: 2,
        noir: 3,
        vivid: 4,
        vintage: 5,
      };
      this.postPass.uniforms.uFilterMode.value = map[filter];
    }
  }

  public getPhotoFilter(): PhotoFilterId {
    return this.photoFilter;
  }

  public captureScreenshot(): string {
    // Render cleanly right before capture so drawing buffer is fresh
    if (!this.isSoftwareGl && this.composer && this.activeQuality !== 'low') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
    return this.renderer.domElement.toDataURL('image/png');
  }

  public triggerSupplyDrop(): void {
    if (this.sceneState !== 'playing') return;
    const res = this.mode.tryDropCrate(this.flight.position.x, this.flight.position.z);
    if (res.hit) {
      const zone = this.mode.deliveryZones[res.zoneIndex];
      this.rings.spawnSupplyCrate(
        res.zoneIndex,
        this.flight.position.x,
        this.flight.position.y,
        this.flight.position.z,
        zone.y
      );
      this.audio.playRingChime(3);
      vibrateSafe(45);
      this.ringFlash = 0.7;
      this.callbacks.onNovaEvent('supply_drop', this.flight.getTelemetry(), `Drop zone ${res.zoneIndex + 1}`);
      if (this.mode.finished && this.mode.result) {
        this.finishRunAndNotify(this.mode.result);
      }
    }
  }

  private finishRunAndNotify(result: RunResult): void {
    if (result.completed) {
      this.audio.playVictoryFanfare();
      this.callbacks.onNovaEvent('complete', this.flight.getTelemetry(), result.summaryLine);
    }
    this.setSceneState('results');
    this.callbacks.onRunFinished(result, this.flight.ghostFrames);
  }

  private startLoop(): void {
    this.running = true;
    this.lastTimeMs = performance.now();
    this.scheduleNextFrame();
  }

  private scheduleNextFrame(): void {
    if (!this.running || this.hidden) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  /**
   * Software WebGL safe pacing (GPU fence sync + 80ms pause so Chromium never starves).
   */
  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (!this.running || this.hidden) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (!this.running || this.hidden) return;

    const nowMs = performance.now();
    const rawDt = Math.max(0.001, (nowMs - this.lastTimeMs) / 1000);
    this.lastTimeMs = nowMs;
    const dt = Math.min(rawDt, PHYSICS_CONFIG.maxFrameDt);
    this.elapsed += dt;

    // FPS measurement + 5s Auto-Quality adjustment on GPUs
    this.fpsFrames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsFrames = 0;
      this.fpsAccum = 0;
    }
    if (!this.autoQualEvaluated && !this.isSoftwareGl && this.settings.graphicsQuality === 'auto') {
      this.autoQualTimer += rawDt;
      if (this.autoQualTimer >= 5.0) {
        this.autoQualEvaluated = true;
        if (this.currentFps < 34) this.applyGraphicsQuality('low');
        else if (this.currentFps < 50) this.applyGraphicsQuality('medium');
        else if (this.currentFps >= 57) this.applyGraphicsQuality('high');
      }
    }

    // Poll unified input
    const { flight: flightInput, actions } = this.input.poll();

    // Global edge actions
    if (this.sceneState === 'playing') {
      if (actions.pause) {
        this.setSceneState('paused');
      } else if (actions.photo) {
        this.setSceneState('photo');
      } else if (actions.camera) {
        this.cycleCamera();
      } else if (actions.rewind) {
        this.triggerRewind();
      } else if (actions.dropCrate) {
        this.triggerSupplyDrop();
      }
    } else if (this.sceneState === 'paused' && actions.pause) {
      this.setSceneState('playing');
    } else if (this.sceneState === 'photo' && (actions.photo || actions.pause)) {
      this.setPhotoFilter('none');
      this.setSceneState('playing');
    } else if (this.sceneState === 'crash' && actions.rewind) {
      this.triggerRewind();
    }

    // Decay transient juice values
    this.trauma = Math.max(0, this.trauma - dt * 1.4);
    this.ringFlash = Math.max(0, this.ringFlash - dt * 2.4);
    if (this.nearMissCooldown > 0) this.nearMissCooldown -= dt;

    // Update active state simulation & camera
    if (this.sceneState === 'menu') {
      this.updateMenuFlyover(dt);
    } else if (this.sceneState === 'hangar') {
      this.updateHangarShowcase(dt);
    } else if (this.sceneState === 'playing') {
      this.updateActiveFlight(dt, flightInput);
    } else if (this.sceneState === 'crash') {
      this.updateCrashSlowMo(dt);
    } else if (this.sceneState === 'photo') {
      this.updatePhotoModeCamera(dt);
    } else if (this.sceneState === 'replay') {
      this.updateReplayPlayback(dt);
    }

    // Update ambient world & environment (except frozen photo/paused)
    if (this.sceneState !== 'paused' && this.sceneState !== 'photo') {
      const worldDt = this.sceneState === 'crash' ? dt * 0.25 : dt;
      this.ambient.update(worldDt, this.elapsed);
      this.clouds.update(worldDt, this.playerAircraft.group.position.x, this.playerAircraft.group.position.z);
    }

    const anchor = this.playerAircraft.group.position;
    this.terrain.update(dt, anchor);
    this.sky.update(
      dt,
      anchor,
      this.settings.dayNightCycle,
      1 + this.cloudWhiteout * 2.2
    );
    this.water.update(
      this.elapsed,
      anchor,
      this.sky.sunDirection,
      this.sky.sunLight.color,
      this.sky.fog.color,
      this.sky.fog.density
    );

    // Update post-processing uniforms (chromatic aberration rises with speed & boost)
    if (this.postPass) {
      const speedMs = this.sceneState === 'playing' ? this.flight.velocity.length() : 0;
      const chrom =
        this.sceneState === 'playing'
          ? THREE.MathUtils.clamp((speedMs - 75) / 100, 0, 1) * 0.0045 + (this.flight.boosting ? 0.003 : 0)
          : 0;
      this.postPass.uniforms.uChromatic.value = this.settings.reducedMotion ? 0 : chrom;
      this.postPass.uniforms.uVignette.value = 0.22 + (this.flight.boosting ? 0.14 : 0) + this.trauma * 0.2;
    }

    // Render frame
    if (!this.isSoftwareGl && this.composer && this.activeQuality !== 'low') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    // Throttled HUD snapshot push (~12Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.085 && (this.sceneState === 'playing' || this.sceneState === 'crash' || this.sceneState === 'replay')) {
      this.hudEmitAccum = 0;
      this.emitHudSnapshot();
    }

    this.scheduleNextFrame();
  };

  private updateMenuFlyover(dt: number): void {
    this.menuAngle += dt * 0.15;
    const rx = 380;
    const rz = 420;
    const x = Math.cos(this.menuAngle) * rx + 110;
    const z = Math.sin(this.menuAngle) * rz - 180;
    const y = 112 + Math.sin(this.menuAngle * 2) * 18;

    const dx = -Math.sin(this.menuAngle) * rx;
    const dz = Math.cos(this.menuAngle) * rz;
    const heading = Math.atan2(-dx, -dz);

    this.playerAircraft.group.position.set(x, y, z);
    this.playerAircraft.group.rotation.set(0.03, heading, 0.34);
    this.playerAircraft.updateVisuals(dt, 0.72, false, 0, 0.25, 0, false);

    // Iconic 3/4 front-side cinematic framing with right-side hero & left-side calm negative space for title
    _forward.set(0, 0, -1).applyQuaternion(this.playerAircraft.group.quaternion);
    _right.set(1, 0, 0).applyQuaternion(this.playerAircraft.group.quaternion);

    _camTargetPos
      .copy(this.playerAircraft.group.position)
      .addScaledVector(_forward, 11.5)
      .addScaledVector(_right, -10.5)
      .add(new THREE.Vector3(0, 3.6, 0));

    if (!this.menuCameraSnapped) {
      this.menuCameraSnapped = true;
      this.camera.position.copy(_camTargetPos);
      this.camera.fov = 58;
    } else {
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-5.5 * dt));
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 58, 4, dt);
    }
    _camLookTarget.copy(this.playerAircraft.group.position).addScaledVector(_right, -4.0);
    this.camera.lookAt(_camLookTarget);
    this.camera.updateProjectionMatrix();

    this.particles.update(
      dt,
      this.elapsed,
      this.playerAircraft.group.position,
      this.playerAircraft.group.quaternion,
      this.playerAircraft.wingtipLeft,
      this.playerAircraft.wingtipRight,
      this.playerAircraft.exhaustPos,
      1.6,
      58,
      false,
      false,
      this.camera
    );
    this.audio.updateFlight(dt, false, 0, 0, false, false, this.camera.position, _forward, null);
  }

  private updateHangarShowcase(dt: number): void {
    this.orbitYaw += dt * 0.28;
    this.playerAircraft.group.position.copy(_turntableOrigin);
    this.playerAircraft.group.rotation.set(0.06, this.orbitYaw * 0.5, 0);
    this.playerAircraft.updateVisuals(dt, 0.2, false, 0, 0, 0, false);

    const cx = _turntableOrigin.x + Math.sin(this.orbitYaw) * this.orbitDist;
    const cy = _turntableOrigin.y + Math.sin(this.orbitPitch) * this.orbitDist + 1.4;
    const cz = _turntableOrigin.z + Math.cos(this.orbitYaw) * this.orbitDist;

    _camTargetPos.set(cx, cy, cz);
    this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-7 * dt));
    // Look slightly below fuselage center so the aircraft floats cleanly ABOVE the bottom Hangar dock
    _camLookTarget.set(_turntableOrigin.x, _turntableOrigin.y - 1.1, _turntableOrigin.z);
    this.camera.lookAt(_camLookTarget);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 5, dt);
    this.camera.updateProjectionMatrix();
    this.audio.updateFlight(dt, false, 0, 0, false, false, this.camera.position, _forward, null);
  }

  private updateActiveFlight(dt: number, flightInput: ReturnType<InputManager['poll']>['flight']): void {
    // 60Hz Fixed Timestep Physics Accumulator
    this.physicsAccum += dt;
    const step = PHYSICS_CONFIG.fixedDt;
    let steps = 0;
    let prevLandingScore = this.flight.lastLandingScore;

    while (this.physicsAccum >= step && steps < 4) {
      this.flight.step(flightInput, step);
      this.physicsAccum -= step;
      steps++;

      // Check crash
      if (this.flight.crashed) {
        this.audio.playCrashImpact();
        vibrateSafe([80, 40, 120]);
        this.trauma = 1.0;
        this.particles.emitCrashBurst(this.flight.position);
        this.crashSlowMoTimer = 3.2;
        this.setSceneState('crash');
        this.callbacks.onCrash(this.flight.crashReason || 'Hull impact');
        this.callbacks.onNovaEvent('crash', this.flight.getTelemetry(), this.flight.crashReason);
        return;
      }

      // Check landing touchdown event for NOVA
      if (prevLandingScore === null && this.flight.lastLandingScore !== null) {
        prevLandingScore = this.flight.lastLandingScore;
        if (this.flight.lastLandingScore >= 70) {
          this.callbacks.onNovaEvent(
            'perfect_landing',
            this.flight.getTelemetry(),
            `Touchdown smoothness ${this.flight.lastLandingScore}%`
          );
        }
      }

      // Update Mode Controller
      const tel = this.flight.getTelemetry();
      const modeStep = this.mode.update(
        step,
        this.flight.position.x,
        this.flight.position.y,
        this.flight.position.z,
        tel.speedMs,
        tel.radarAltitudeM,
        tel.onGround,
        tel.lastLandingScore
      );

      if (modeStep.ringPassed) {
        this.audio.playRingChime(this.mode.ringCombo);
        vibrateSafe(35);
        this.ringFlash = 0.85;
        this.trauma = Math.min(1, this.trauma + 0.16);
        if (this.mode.ringCombo > 0 && this.mode.ringCombo % 4 === 0) {
          this.callbacks.onNovaEvent('ring_streak', tel, `${this.mode.ringCombo} rings cleared`);
        }
      }

      if (modeStep.completedNow && this.mode.result) {
        this.finishRunAndNotify(this.mode.result);
        return;
      }
    }

    // Interpolate render transform between previous & current physics tick
    const alpha = THREE.MathUtils.clamp(this.physicsAccum / step, 0, 1);
    _interpPos.lerpVectors(this.flight.prevPosition, this.flight.position, alpha);
    _interpQuat.slerpQuaternions(this.flight.prevQuaternion, this.flight.quaternion, alpha);

    this.playerAircraft.group.position.copy(_interpPos);
    this.playerAircraft.group.quaternion.copy(_interpQuat);
    this.playerAircraft.updateVisuals(
      dt,
      this.flight.throttle,
      this.flight.boosting,
      this.flight.smoothedPitch,
      this.flight.smoothedRoll,
      this.flight.smoothedYaw,
      this.cameraMode === 'cockpit'
    );

    // Update Ghost Plane in Ghost Race mode
    if (this.ghostMesh && this.ghostPlaybackFrames.length > 1) {
      this.sampleGhostTransform(this.ghostPlaybackFrames, this.flight.elapsed, this.ghostMesh);
    }

    // Update Target Chase Drone mesh
    if (this.droneMesh.visible) {
      this.droneMesh.position.set(this.mode.drone.x, this.mode.drone.y, this.mode.drone.z);
      this.droneMesh.rotation.set(0, this.mode.drone.headingRad, Math.sin(this.elapsed * 2) * 0.25);
    }

    // Update Rings & Beacons
    this.rings.update(dt, this.elapsed, this.mode.currentRingIndex, this.mode.deliveryZones);

    // Cloud whiteout sampling
    const targetWhiteout = this.clouds.sampleCloudDensity(_interpPos.x, _interpPos.y, _interpPos.z);
    this.cloudWhiteout = THREE.MathUtils.damp(this.cloudWhiteout, targetWhiteout, 4.5, dt);

    // Stall buffet / boost camera shake
    const tel = this.flight.getTelemetry();
    if (tel.stallWarning > 0.2) {
      this.trauma = Math.max(this.trauma, tel.stallWarning * 0.36);
    }
    if (tel.boosting) {
      this.trauma = Math.max(this.trauma, 0.14);
    }
    if (tel.nearMiss && this.nearMissCooldown <= 0) {
      this.nearMissCooldown = 14;
      this.trauma = Math.max(this.trauma, 0.28);
      this.callbacks.onNovaEvent('near_miss', tel, `${Math.round(tel.radarAltitudeM)}m AGL at ${Math.round(tel.speedKts)} kts`);
    }

    // Idle NOVA chatter (at most every ~60s)
    this.idleNovaTimer += dt;
    if (this.idleNovaTimer >= 62) {
      this.idleNovaTimer = 0;
      this.callbacks.onNovaEvent('idle', tel);
    }

    // Camera Rig (Chase / Cockpit / Orbit) + Dynamic FOV (70° -> 95°)
    const speedRatio = THREE.MathUtils.clamp((tel.speedMs - 30) / (this.flight.getSpec().maxSpeed - 25), 0, 1);
    const targetFov =
      this.cameraMode === 'cockpit'
        ? 76 + speedRatio * 12 + (tel.boosting ? 5 : 0)
        : PHYSICS_CONFIG.fovMin +
          speedRatio * (PHYSICS_CONFIG.fovMax - PHYSICS_CONFIG.fovMin - 4) +
          (tel.boosting ? 5 : 0);
    this.camera.fov = THREE.MathUtils.damp(this.camera.fov, Math.min(96, targetFov), 6, dt);
    this.camera.updateProjectionMatrix();

    _forward.set(0, 0, -1).applyQuaternion(_interpQuat).normalize();
    _up.set(0, 1, 0).applyQuaternion(_interpQuat).normalize();

    if (this.cameraMode === 'cockpit') {
      _camTargetPos.copy(this.playerAircraft.cockpitCameraOffset).applyQuaternion(_interpQuat).add(_interpPos);
      this.camera.position.copy(_camTargetPos);
      this.camera.quaternion.copy(_interpQuat);
    } else if (this.cameraMode === 'orbit') {
      const ox = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      const oy = Math.sin(this.orbitPitch) * this.orbitDist;
      const oz = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
      _camTargetPos.set(_interpPos.x + ox, _interpPos.y + oy, _interpPos.z + oz);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-8 * dt));
      this.camera.lookAt(_interpPos);
    } else {
      // Smooth spring-damped Chase Camera
      const distBack = 14.5 + speedRatio * 3.8 + (tel.boosting ? 2.2 : 0);
      const heightUp = 4.2 + speedRatio * 0.6;
      _camTargetPos
        .copy(_interpPos)
        .addScaledVector(_forward, -distBack)
        .addScaledVector(_up, heightUp * 0.55);
      _camTargetPos.y += heightUp * 0.45;

      // Prevent camera dipping below ocean
      if (_camTargetPos.y < WORLD_CONFIG.waterLevel + 3.5) {
        _camTargetPos.y = WORLD_CONFIG.waterLevel + 3.5;
      }

      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-8.5 * dt));
      _camLookTarget.copy(_interpPos).addScaledVector(_forward, 22);
      this.camera.lookAt(_camLookTarget);
    }

    // Apply decaying trauma^2 camera shake
    if (this.trauma > 0.01 && !this.settings.reducedMotion) {
      const shake = this.trauma * this.trauma;
      this.camera.position.x += Math.sin(this.elapsed * 53) * shake * 0.65;
      this.camera.position.y += Math.cos(this.elapsed * 61) * shake * 0.65;
    }

    // Particles
    this.particles.update(
      dt,
      this.elapsed,
      _interpPos,
      _interpQuat,
      this.playerAircraft.wingtipLeft,
      this.playerAircraft.wingtipRight,
      this.playerAircraft.exhaustPos,
      tel.gForce,
      tel.speedMs,
      tel.boosting,
      false,
      this.camera
    );

    // Find nearest AI plane for 3D positional audio
    let nearestAi: THREE.Vector3 | null = null;
    let bestD2 = Infinity;
    for (const p of this.ambient.aiPlanePositions) {
      const d2 = p.distanceToSquared(_interpPos);
      if (d2 < bestD2) {
        bestD2 = d2;
        nearestAi = p;
      }
    }

    this.audio.updateFlight(
      dt,
      true,
      this.flight.throttle,
      tel.speedMs,
      tel.boosting,
      tel.stalling,
      _interpPos,
      _forward,
      nearestAi
    );
  }

  private updateCrashSlowMo(dt: number): void {
    const slowDt = dt * 0.25;
    this.crashSlowMoTimer = Math.max(0, this.crashSlowMoTimer - dt);
    this.orbitYaw += dt * 0.45;
    const p = this.flight.position;
    _camTargetPos.set(p.x + Math.sin(this.orbitYaw) * 24, p.y + 11, p.z + Math.cos(this.orbitYaw) * 24);
    this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-4 * dt));
    this.camera.lookAt(p);

    this.particles.update(
      slowDt,
      this.elapsed,
      p,
      this.flight.quaternion,
      this.playerAircraft.wingtipLeft,
      this.playerAircraft.wingtipRight,
      this.playerAircraft.exhaustPos,
      1,
      0,
      false,
      true,
      this.camera
    );
    this.audio.updateFlight(dt, false, 0, 0, false, false, this.camera.position, _forward, null);
  }

  private updatePhotoModeCamera(dt: number): void {
    const p = this.playerAircraft.group.position;
    const ox = Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
    const oy = Math.sin(this.orbitPitch) * this.orbitDist;
    const oz = Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * this.orbitDist;
    _camTargetPos.set(p.x + ox, p.y + oy, p.z + oz);
    this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-10 * dt));
    this.camera.lookAt(p);
    this.audio.updateFlight(dt, false, 0, 0, false, false, this.camera.position, _forward, null);
  }

  private updateReplayPlayback(dt: number): void {
    if (this.replayFrames.length < 2) {
      this.setSceneState('results');
      return;
    }
    const maxT = this.replayFrames[this.replayFrames.length - 1].t;
    this.replayTime += dt * 1.15;
    if (this.replayTime >= maxT) {
      this.setSceneState('results');
      return;
    }

    this.sampleGhostTransform(this.replayFrames, this.replayTime, this.playerAircraft.group);
    this.playerAircraft.updateVisuals(dt, 0.75, false, 0, 0, 0, false);

    // Cinematic orbiting replay cam
    const p = this.playerAircraft.group.position;
    const a = this.elapsed * 0.45;
    _camTargetPos.set(p.x + Math.sin(a) * 19, p.y + 6.5, p.z + Math.cos(a) * 19);
    this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-6 * dt));
    this.camera.lookAt(p);
    this.particles.update(
      dt,
      this.elapsed,
      p,
      this.playerAircraft.group.quaternion,
      this.playerAircraft.wingtipLeft,
      this.playerAircraft.wingtipRight,
      this.playerAircraft.exhaustPos,
      2.4,
      65,
      false,
      false,
      this.camera
    );
  }

  private sampleGhostTransform(frames: GhostFrame[], timeSec: number, targetObj: THREE.Object3D): void {
    let idx = 0;
    while (idx < frames.length - 2 && frames[idx + 1].t < timeSec) {
      idx++;
    }
    const a = frames[idx];
    const b = frames[Math.min(frames.length - 1, idx + 1)];
    const span = Math.max(0.001, b.t - a.t);
    const t = THREE.MathUtils.clamp((timeSec - a.t) / span, 0, 1);

    targetObj.position.set(
      THREE.MathUtils.lerp(a.x, b.x, t),
      THREE.MathUtils.lerp(a.y, b.y, t),
      THREE.MathUtils.lerp(a.z, b.z, t)
    );
    _interpQuat.set(a.qx, a.qy, a.qz, a.qw);
    const qb = new THREE.Quaternion(b.qx, b.qy, b.qz, b.qw);
    targetObj.quaternion.copy(_interpQuat).slerp(qb, t);
  }

  private emitHudSnapshot(): void {
    const tel = this.flight.getTelemetry();
    const modeHud = this.mode.getHudState();
    const wp = this.mode.getNextWaypoint();
    let waypointScreen: HudSnapshot['waypointScreen'] = null;

    if (wp) {
      _proj.set(wp.x, wp.y, wp.z);
      const distM = Math.round(_proj.distanceTo(this.flight.position));
      _proj.project(this.camera);
      const visible = _proj.z >= -1 && _proj.z <= 1;
      waypointScreen = {
        x: THREE.MathUtils.clamp((_proj.x * 0.5 + 0.5) * 100, 6, 94),
        y: THREE.MathUtils.clamp((-_proj.y * 0.5 + 0.5) * 100, 10, 88),
        visible,
        distM,
      };
    }

    // Contextual smart hints (appear only when genuinely helpful, no tutorial wall!)
    let contextualHint: string | null = null;
    if (this.sceneState === 'playing') {
      if (tel.stalling) {
        contextualHint = 'STALL · Lower nose (W) and add throttle (Shift) or Space Boost';
      } else if (tel.radarAltitudeM < 18 && !tel.onGround && modeHud.modeId !== 'mission-landing') {
        contextualHint = 'LOW ALTITUDE · Pull up (S)';
      } else if (modeHud.canDropCrate) {
        contextualHint = 'OVER DROP ZONE · Press F to release supply crate';
      } else if (modeHud.elapsedSec < 5.5) {
        contextualHint = 'W/S Pitch · A/D Roll · Shift/Ctrl Throttle · Space Boost · C Camera · R Rewind';
      }
    }

    const maxReplayT =
      this.replayFrames.length > 1 ? this.replayFrames[this.replayFrames.length - 1].t : 1;

    this.callbacks.onHudUpdate({
      telemetry: tel,
      mode: modeHud,
      cameraMode: this.cameraMode,
      cloudWhiteout: this.cloudWhiteout,
      ringFlash: this.ringFlash,
      fps: this.currentFps,
      canRewind: this.flight.canRewind(),
      playerX: this.flight.position.x,
      playerZ: this.flight.position.z,
      waypoint: wp,
      waypointScreen,
      activeQuality: this.activeQuality,
      replayProgress: this.sceneState === 'replay' ? Math.min(1, this.replayTime / Math.max(0.1, maxReplayT)) : 0,
      contextualHint,
    });
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.audio.initOnGesture();
    this.pointerDown = true;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerDown) return;
    const dx = e.clientX - this.pointerLastX;
    const dy = e.clientY - this.pointerLastY;
    this.pointerLastX = e.clientX;
    this.pointerLastY = e.clientY;

    if (this.sceneState === 'hangar' || this.sceneState === 'photo' || (this.sceneState === 'playing' && this.cameraMode === 'orbit')) {
      this.orbitYaw -= dx * 0.008;
      this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + dy * 0.006, -0.35, 1.1);
    } else if (this.sceneState === 'playing' && !this.isMobile) {
      const rect = this.renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      this.input.setMouseSteer(true, nx, ny);
    }
  };

  private onPointerUp = (): void => {
    this.pointerDown = false;
    this.input.setMouseSteer(false);
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.sceneState === 'hangar' || this.sceneState === 'photo' || this.cameraMode === 'orbit') {
      this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.012, 8, 36);
    }
  };

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(w / 2, h / 2);
    }
  };

  private onVisibilityChange = (): void => {
    this.hidden = document.hidden;
    if (!this.hidden && this.running) {
      this.lastTimeMs = performance.now();
      this.scheduleNextFrame();
    } else {
      cancelAnimationFrame(this.frameId);
      clearTimeout(this.frameId);
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
  };

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    this.input.detach();
    this.audio.dispose();
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('wheel', this.onWheel);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.sky.dispose();
    this.water.dispose();
    this.clouds.dispose();
    this.terrain.dispose();
    this.rings.dispose();
    this.ambient.dispose();
    this.particles.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
