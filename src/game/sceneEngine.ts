import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  applyDifficultyToTrack,
  buildFreestyleTrackData,
  buildTrackData,
  getTrackById,
  type BuiltTrackGeometry,
  type TrackConfig,
} from './tracks';
import {
  computeBotInput,
  createInitialCraftState,
  projectOntoTrack,
  sampleGerstnerWater,
  stepCraftPhysics,
  type CraftInput,
  type CraftPhysicsState,
} from './waterPhysics';
import {
  ensureRapierInitialized,
  getRapierSync,
  RapierWaterWorld,
} from './rapierPhysics';
import { buildWatercraftRig, type WatercraftRig } from './watercraftMesh';
import { RaceAudioEngine } from './audioEngine';
import {
  OCEAN_FINE_CELL,
  WAVE_GLSL,
  bindWaveUniforms,
  buildOceanGeometry,
  createWaveUniforms,
  type WaveUniforms,
} from './waveShader';
import {
  HARD_WALL_FACTOR,
  SOFT_WALL_FACTOR,
  buildRaceDayDecor,
  type RaceDayDecor,
} from './raceDayDecor';
import {
  DEFAULT_PLAYER_OPTIONS,
  DIFFICULTY_PRESETS,
  type EngineClassId,
  type GhostSample,
  type HullId,
  type PlayerOptions,
  type RaceDifficulty,
  type RaceFinishEntry,
  type RaceMode,
  type RaceTelemetry,
  type RemoteRacerPacket,
  type TrackId,
  type WatercraftConfig,
} from '../types';

// Pre-allocated math helpers (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _camTargetPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _camCurrentLook = new THREE.Vector3();
const _tempColor = new THREE.Color();

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  scale: number;
  isWake: boolean;
}

interface RemoteVisual {
  id: string;
  racerName: string;
  craft: WatercraftConfig;
  rig: WatercraftRig;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetPitch: number;
  targetRoll: number;
  speed: number;
  lap: number;
  progress: number;
  turboLevel: number;
  finished: boolean;
  finishTimeMs: number;
  bestLapMs: number;
}

interface BuoyVisual {
  group: THREE.Group;
  arrowGroup: THREE.Group;
  arrowMat: THREE.MeshStandardMaterial;
  haloMat: THREE.MeshStandardMaterial;
  beam: THREE.Mesh;
  cleared: boolean;
  side: 'left' | 'right';
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
}

interface DolphinVisual {
  group: THREE.Group;
  centerX: number;
  centerZ: number;
  radius: number;
  phaseOffset: number;
  speed: number;
}

export interface RaceEngineOptions {
  container: HTMLElement;
  trackId: TrackId;
  mode: RaceMode;
  difficulty?: RaceDifficulty;
  engineClass?: EngineClassId;
  playerOptions?: PlayerOptions;
  personalBestMs?: number | null;
  lapsOverride?: number;
  localPlayerId: string;
  localRacerName: string;
  localCraft: WatercraftConfig;
  fillBots: boolean;
  waveEpochOffsetSec?: number;
  ghostSamples?: GhostSample[];
  onTelemetry: (telemetry: RaceTelemetry) => void;
  onFinish: (results: RaceFinishEntry[], recordedGhost: GhostSample[]) => void;
  onSendNetworkState?: (packet: RemoteRacerPacket) => void;
  onTogglePause?: () => void;
}

const BOT_PROFILES: { name: string; hull: HullId; primary: string; accent: string; trim: string; number: number; skill: number; lane: number }[] = [
  { name: 'K. Takahashi', hull: 'marlin', primary: '#ef4444', accent: '#facc15', trim: '#ffffff', number: 12, skill: 0.96, lane: -0.5 },
  { name: 'M. Lindqvist', hull: 'phantom', primary: '#10b981', accent: '#38bdf8', trim: '#f8fafc', number: 27, skill: 0.92, lane: 0.55 },
  { name: 'D. Callahan', hull: 'titan', primary: '#f97316', accent: '#0f172a', trim: '#fef3c7', number: 88, skill: 0.88, lane: 0.05 },
];

export class JetSkiRaceEngine {
  private options: RaceEngineOptions;
  private difficulty: RaceDifficulty;
  private engineClass: EngineClassId;
  private playerOptions: PlayerOptions;
  private isFreestyle: boolean;
  private track: TrackConfig;
  private trackGeom: BuiltTrackGeometry;
  private totalLaps: number;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private audio = new RaceAudioEngine();
  private rapierWorld: RapierWaterWorld | null = null;

  private oceanMesh!: THREE.Mesh;
  private waveUniforms!: WaveUniforms;
  private skyTimeUniform: { value: number } | null = null;
  private decor: RaceDayDecor | null = null;
  private sun!: THREE.DirectionalLight;
  private sunOffset = new THREE.Vector3();

  // Smoothing state (Wave Race-style feel)
  private smoothSteer = 0;
  private camYaw = 0;
  private camBaseY = 0;
  private camRoll = 0;
  private camShake = 0;

  private localState!: CraftPhysicsState;
  private localRig!: WatercraftRig;
  private botStates: CraftPhysicsState[] = [];
  private botRigs: Map<string, WatercraftRig> = new Map();
  private remoteRacers: Map<string, RemoteVisual> = new Map();
  private ghostRig: WatercraftRig | null = null;
  private ghostSamples: GhostSample[] = [];
  private recordedGhost: GhostSample[] = [];
  private lastGhostSampleSec = -1;

  private buoys: BuoyVisual[] = [];
  private rampMeshes: { mesh: THREE.Group; x: number; z: number; yaw: number }[] = [];
  private dolphins: DolphinVisual[] = [];

  // Instanced spray & wake particle pool
  private particles: Particle[] = [];
  private particleMesh!: THREE.InstancedMesh;
  private particleCursor = 0;

  // Input state (Keyboard, Touch, and PC Gamepad)
  private keys = new Set<string>();
  private touchInput = {
    throttle: 0,
    brake: 0,
    steer: 0,
    pitchTrim: 0,
    autoGas: false,
    boost: false,
    trick: false,
  };
  private touchBoostLatchTimer = 0;
  private gamepadConnected = false;
  private gamepadName: string | null = null;
  private prevGpPause = false;
  private prevGpCamera = false;
  private lastRumbleTs = 0;

  // Race timing, Lap Split Delta & Freestyle Stunt state
  private phase: 'countdown' | 'racing' | 'finished' = 'countdown';
  private countdownTimer = 3.2;
  private lastCountdownInt = 4;
  private raceElapsedMs = 0;
  private waveClock = 0;
  private paused = false;
  private cameraMode: 'chase' | 'action' | 'cockpit' = 'chase';
  private stuntBanner: string | null = null;
  private stuntBannerTimer = 0;
  private buoyBanner: { text: string; kind: 'hit' | 'miss' | 'lap' } | null = null;
  private buoyBannerTimer = 0;
  private prevLocalBuoyDot = -1;
  private prevBotBuoyDots = new Map<string, number>();
  private splitDeltaMs: number | null = null;
  private splitDeltaTimer = 0;
  private targetLapMs = 30000;
  private freestyleScore = 0;
  private freestyleCombo = 0;
  private freestyleComboTimer = 0;
  private buoyStreak = 0;
  private bestAirTimeMs = 0;

  private frameId = 0;
  private lastFrameTs = performance.now();
  private lastTelemetryTs = 0;
  private lastNetworkSendTs = 0;
  private finishEmitted = false;
  private disposed = false;

  constructor(options: RaceEngineOptions) {
    this.options = options;
    this.difficulty = options.difficulty ?? 'pro';
    this.engineClass = options.engineClass ?? '150cc';
    this.playerOptions = { ...DEFAULT_PLAYER_OPTIONS, ...(options.playerOptions ?? {}) };
    this.isFreestyle = options.mode === 'freestyle';
    this.cameraMode = this.playerOptions.defaultCamera;
    this.track = applyDifficultyToTrack(getTrackById(options.trackId), this.difficulty);
    this.trackGeom = this.isFreestyle ? buildFreestyleTrackData() : buildTrackData(this.track);
    this.totalLaps = this.isFreestyle ? 999 : (options.lapsOverride ?? this.track.laps);
    this.targetLapMs =
      (options.personalBestMs && options.personalBestMs > 10000
        ? options.personalBestMs
        : this.track.parTimeMs) / Math.max(1, this.track.laps);
    this.ghostSamples = options.ghostSamples ?? [];
    this.waveClock = options.waveEpochOffsetSec ?? 0;

    // Freestyle launches immediately into open-water riding with no countdown gate
    if (this.isFreestyle) {
      this.phase = 'racing';
      this.countdownTimer = 0;
    }

    // Apply initial audio volumes
    this.audio.setVolumes({
      masterVolume: this.playerOptions.masterVolume,
      sfxVolume: this.playerOptions.sfxVolume,
      musicVolume: this.playerOptions.musicVolume,
    });

    // Detect software WebGL strictly by GPU renderer string
    this.isSoftwareGl = (() => {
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
    })();

    const lowQuality = this.isSoftwareGl || this.playerOptions.graphicsQuality === 'low';
    const maxDpr = this.isSoftwareGl
      ? 1
      : this.playerOptions.graphicsQuality === 'low'
        ? 1
        : this.playerOptions.graphicsQuality === 'medium'
          ? 1.5
          : 2;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !lowQuality,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.track.starrySky ? 0.96 : 0.88;
    // Cap devicePixelRatio at 2 (or lower per graphics quality setting)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.shadowMap.enabled = !lowQuality;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = options.container.clientWidth || window.innerWidth;
    const height = options.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height);
    options.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.track.skyHorizonHex);
    this.scene.fog = new THREE.FogExp2(this.track.fogHex, this.track.fogDensity);

    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.25, 1100);
    this.waveUniforms = createWaveUniforms(this.track, this.waveClock);

    this.buildSkyAndLighting();
    this.buildGerstnerOcean();
    this.buildTrackEnvironment();
    if (!this.isFreestyle) {
      this.decor = buildRaceDayDecor({
        scene: this.scene,
        track: this.track,
        trackGeom: this.trackGeom,
        waveUniforms: this.waveUniforms,
        lowDetail: lowQuality,
        maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
      });
    }
    this.buildParticles();
    this.spawnRacers();

    // Attach Rapier3D physics world immediately if WASM is ready, or asynchronously as soon as it resolves
    const syncRapier = getRapierSync();
    if (syncRapier) {
      this.rapierWorld = new RapierWaterWorld(
        syncRapier,
        this.track,
        this.trackGeom,
        [this.localState, ...this.botStates],
        this.isFreestyle,
        SOFT_WALL_FACTOR + 0.08
      );
    } else {
      void ensureRapierInitialized().then((mod) => {
        if (this.disposed || !mod || this.rapierWorld) return;
        this.rapierWorld = new RapierWaterWorld(
          mod,
          this.track,
          this.trackGeom,
          [this.localState, ...this.botStates],
          this.isFreestyle,
          SOFT_WALL_FACTOR + 0.08
        );
      });
    }

    // Disable daytime bloom entirely to prevent glare/flashing on sunlit water;
    // keep only an ultra-gentle, high-threshold glow on starry night courses.
    if (!lowQuality && this.track.starrySky) {
      const composer = new EffectComposer(this.renderer);
      composer.setSize(width, height);
      composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.16,
        0.35,
        0.9
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
      this.composer = composer;
    }

    // Context loss safety & input listeners
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('resize', this.onResize);
    window.addEventListener('gamepadconnected', this.onGamepadChange);
    window.addEventListener('gamepaddisconnected', this.onGamepadChange);
    this.refreshGamepadStatus();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Initialize camera smoothly behind local craft
    this.snapCameraInitial();
    this.lastFrameTs = performance.now();
    this.tick();
  }

  private buildSkyAndLighting(): void {
    // Procedural atmospheric sky dome with soft glare-free clouds OR calm cosmic aurora starfield
    const skyGeo = new THREE.SphereGeometry(850, 28, 18);
    const skyTimeUniform = { value: this.waveClock };
    this.skyTimeUniform = skyTimeUniform;
    const isStarry = Boolean(this.track.starrySky);

    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(this.track.skyTopHex) },
        horizonColor: { value: new THREE.Color(this.track.skyHorizonHex) },
        sunColor: { value: new THREE.Color(this.track.sunColorHex) },
        sunDir: {
          value: new THREE.Vector3(...this.track.sunPosition).normalize(),
        },
        uSkyTime: skyTimeUniform,
        uStarry: { value: isStarry ? 1.0 : 0.0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 sunColor;
        uniform vec3 sunDir;
        uniform float uSkyTime;
        uniform float uStarry;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 1.45, 0.0, 1.0);
          vec3 sky = mix(horizonColor, topColor, pow(h, 0.65));

          if (uStarry > 0.5) {
            // Calm, steady cosmic starfield (no rapid twinkling)
            vec2 starUv = floor(dir.xz / max(0.18, dir.y + 0.32) * 85.0);
            float sHash = hash21(starUv);
            if (sHash > 0.991 && dir.y > 0.04) {
              float twinkle = 0.85 + 0.15 * sin(uSkyTime * 0.55 + sHash * 200.0);
              sky += vec3(0.82, 0.89, 0.98) * twinkle * smoothstep(0.04, 0.25, dir.y);
            }
            // Slow-drifting Aurora Borealis ribbons across the night sky
            float waveA = sin(dir.x * 5.0 + dir.z * 3.2 + uSkyTime * 0.14);
            float waveB = cos(dir.x * 8.5 - dir.z * 4.0 - uSkyTime * 0.10);
            float band = exp(-pow((dir.y - (0.28 + waveA * 0.08)) * 7.5, 2.0));
            float curtain = smoothstep(0.12, 0.95, 0.5 + 0.5 * waveB);
            vec3 auroraCol = mix(vec3(0.08, 0.82, 0.60), vec3(0.72, 0.28, 0.88), 0.5 + 0.5 * sin(dir.x * 3.0 + uSkyTime * 0.08));
            sky += auroraCol * band * curtain * 0.52;
          } else {
            // Soft overcast-diffused daylight clouds with zero harsh solar disc glare
            vec2 cUv = dir.xz / (max(0.12, dir.y) + 0.24) * 1.15 + vec2(uSkyTime * 0.005, uSkyTime * 0.003);
            float n1 = sin(cUv.x * 2.1 + sin(cUv.y * 1.8)) * cos(cUv.y * 2.3 - cos(cUv.x * 1.4));
            float n2 = sin(cUv.x * 4.7 - cUv.y * 3.1) * 0.5;
            float cloud = smoothstep(0.32, 0.92, (n1 + n2) * 0.5 + 0.35) * smoothstep(0.04, 0.32, dir.y) * (1.0 - smoothstep(0.55, 0.95, dir.y));
            vec3 cloudCol = mix(vec3(0.84, 0.88, 0.92), sunColor * 0.85, 0.18);
            sky = mix(sky, cloudCol, cloud * 0.34);

            // Broad, glare-free atmospheric warmth only (no blinding sun disc or specular hotspot)
            float sunDot = max(dot(dir, sunDir), 0.0);
            sky += sunColor * pow(sunDot, 6.0) * 0.055;
            sky = min(sky, vec3(0.76));
          }

          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyDome);

    // Soft, low-intensity outdoor reflection map so surfaces never mirror bright hotspots
    const skyScene = new THREE.Scene();
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 12), skyMat);
    skyScene.add(envDome);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(skyScene, 0, 1, 1000).texture;
    this.scene.environmentIntensity = 0.28;
    pmrem.dispose();
    envDome.geometry.dispose();

    // Gentle, matte-friendly sun key light + generous diffuse fill to eliminate water glare
    this.sunOffset.set(...this.track.sunPosition).normalize().multiplyScalar(200);
    const sun = new THREE.DirectionalLight(this.track.sunColorHex, this.track.sunIntensity * 0.44);
    sun.position.copy(this.sunOffset);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 40;
    sun.shadow.camera.far = 420;
    sun.shadow.camera.left = -60;
    sun.shadow.camera.right = 60;
    sun.shadow.camera.top = 60;
    sun.shadow.camera.bottom = -60;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sun = sun;

    const hemi = new THREE.HemisphereLight(this.track.hemiSkyHex, this.track.hemiGroundHex, 1.32);
    this.scene.add(hemi);
  }

  private buildGerstnerOcean(): void {
    // Variable-density ocean grid centered dynamically around the player in world-snapped steps
    const oceanGeo = buildOceanGeometry(this.isSoftwareGl);

    const colorUniforms = {
      uDeepColor: { value: new THREE.Color(this.track.waterDeepHex) },
      uShallowColor: { value: new THREE.Color(this.track.waterShallowHex) },
      uFoamColor: { value: new THREE.Color(this.track.waterFoamHex) },
      uSunColor: { value: new THREE.Color(this.track.sunColorHex) },
      uSunDir: { value: new THREE.Vector3(...this.track.sunPosition).normalize() },
      uRainbow: { value: this.track.rainbowWater ? 1.0 : 0.0 },
      uBiolum: { value: this.track.biolumWater ? 1.0 : 0.0 },
    };

    // High roughness & zero metalness prevent bright specular water-facet flashing (photosensitivity-safe)
    const oceanMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(this.track.waterDeepHex),
      roughness: this.track.rainbowWater ? 0.62 : 0.72,
      metalness: 0.0,
      envMapIntensity: 0.18,
    });

    oceanMat.onBeforeCompile = (shader) => {
      bindWaveUniforms(shader, this.waveUniforms);
      shader.uniforms.uDeepColor = colorUniforms.uDeepColor;
      shader.uniforms.uShallowColor = colorUniforms.uShallowColor;
      shader.uniforms.uFoamColor = colorUniforms.uFoamColor;
      shader.uniforms.uSunColor = colorUniforms.uSunColor;
      shader.uniforms.uSunDir = colorUniforms.uSunDir;
      shader.uniforms.uRainbow = colorUniforms.uRainbow;
      shader.uniforms.uBiolum = colorUniforms.uBiolum;

      shader.vertexShader =
        `
        ${WAVE_GLSL}
        varying vec3 vWorldPos;
        ` + shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `
        #include <beginnormal_vertex>
        vec4 worldBase = modelMatrix * vec4(position, 1.0);
        float vCamDist = length(worldBase.xz - cameraPosition.xz);
        float vFoamTmp = 0.0;
        vec3 vWave = crestWave(worldBase.xz, vCamDist, vFoamTmp);
        objectNormal = normalize(vec3(-vWave.y, 1.0, -vWave.z));
        `
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        transformed.y += vWave.x;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );

      shader.fragmentShader =
        `
        ${WAVE_GLSL}
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uFoamColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uRainbow;
        uniform float uBiolum;
        varying vec3 vWorldPos;
        ` + shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        float camDist = length(vWorldPos.xz - cameraPosition.xz);
        float fFoam = 0.0;
        vec3 w = crestWave(vWorldPos.xz, camDist, fFoam);

        // Smooth, slow low-amplitude surface ripples (no high-frequency pixel shimmer or glare)
        float detFade = 1.0 - smoothstep(18.0, 110.0, camDist);
        float p1 = vWorldPos.x * 0.62 + vWorldPos.z * 0.42 - uTime * 0.75;
        float p2 = vWorldPos.x * -0.36 + vWorldPos.z * 0.78 - uTime * 0.62;
        float p3 = vWorldPos.x * 0.95 - vWorldPos.z * 0.85 + uTime * 0.88;
        float rDx = (cos(p1) * 0.016 - cos(p2) * 0.012 + cos(p3) * 0.009) * detFade;
        float rDz = (cos(p1) * 0.011 + cos(p2) * 0.016 - cos(p3) * 0.008) * detFade;
        vec3 oceanN = normalize(vec3(-(w.y + rDx), 1.0, -(w.z + rDz)));

        float crestMix = smoothstep(-0.65, 1.25, w.x);
        vec3 waterCol = mix(uDeepColor, uShallowColor, crestMix * 0.86);
        // Gentle subsurface color shift on wave crests without harsh specular sparkles
        float sss = smoothstep(0.24, 1.35, w.x) * (0.35 + 0.45 * detFade);
        waterCol += uShallowColor * sss * 0.14;

        vec3 viewDirW = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDirW, oceanN), 0.0), 4.5);

        // Calm, silky iridescent prism water for Prism Tideway OR soft bioluminescence for Bioluminescent Trench
        vec3 prismGlow = vec3(0.0);
        if (uRainbow > 0.5) {
          float bandPhase = (vWorldPos.x * 0.022 + vWorldPos.z * 0.022) - uTime * 0.16 + w.x * 0.55;
          vec3 rainbow = 0.42 + 0.28 * cos(6.28318 * (bandPhase + vec3(0.0, 0.33, 0.67)));
          waterCol = mix(waterCol * 0.72, rainbow * 0.88, 0.52 + 0.22 * fresnel + 0.16 * crestMix);
          prismGlow = rainbow * (0.12 + 0.15 * crestMix + 0.08 * fresnel);
        } else if (uBiolum > 0.5) {
          float bioWave = 0.5 + 0.5 * sin(vWorldPos.x * 0.045 - vWorldPos.z * 0.035 + uTime * 0.28);
          vec3 bioCol = mix(vec3(0.04, 0.72, 0.85), vec3(0.45, 0.26, 0.92), bioWave);
          float bioMask = smoothstep(0.18, 1.15, w.x) * 0.65 + fFoam * 0.55;
          waterCol = mix(waterCol, bioCol * 0.82, clamp(bioMask * 0.6, 0.0, 0.68));
          prismGlow = bioCol * (0.1 + 0.24 * clamp(bioMask, 0.0, 1.0));
        }

        float rippleShimmer = (sin(p1) + sin(p2)) * 0.5 * detFade;
        float foamMask = smoothstep(0.32, 0.90, fFoam + rippleShimmer * 0.06);
        diffuseColor.rgb = mix(waterCol, uFoamColor * 0.84, foamMask * 0.70);
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `
        #include <emissivemap_fragment>
        if (uRainbow > 0.5 || uBiolum > 0.5) {
          totalEmissiveRadiance += prismGlow;
        }
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
        #include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(oceanN, 0.0)).xyz);
        `
      );
    };

    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.receiveShadow = true;
    this.scene.add(this.oceanMesh);
  }

  private buildTrackEnvironment(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // 1. Start / Finish Floating Arch Gate
    const start = this.trackGeom.startPos;
    const archGroup = new THREE.Group();
    archGroup.position.set(start.x, 0, start.z);
    archGroup.rotation.y = start.yaw;

    const pontoonMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42, metalness: 0.1 });
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.75 });
    const halfGate = this.track.courseWidth * 0.44;

    const pontoonGeo = new THREE.BoxGeometry(2.6, 1.1, 6.2);
    const pillarGeo = new THREE.CylinderGeometry(0.42, 0.52, 11.5, 10);

    for (const side of [-1, 1]) {
      const pMesh = new THREE.Mesh(pontoonGeo, pontoonMat);
      pMesh.position.set(side * halfGate, 0.35, 0);
      pMesh.castShadow = true;
      archGroup.add(pMesh);

      const colMesh = new THREE.Mesh(pillarGeo, trussMat);
      colMesh.position.set(side * halfGate, 6.1, 0);
      colMesh.castShadow = true;
      archGroup.add(colMesh);
    }

    // Banner canvas texture
    const bannerCanvas = document.createElement('canvas');
    bannerCanvas.width = 1024;
    bannerCanvas.height = 160;
    const bCtx = bannerCanvas.getContext('2d')!;
    bCtx.fillStyle = '#09131c';
    bCtx.fillRect(0, 0, 1024, 160);
    // Checkered borders
    for (let x = 0; x < 1024; x += 32) {
      bCtx.fillStyle = (x / 32) % 2 === 0 ? '#f8fafc' : '#0f172a';
      bCtx.fillRect(x, 0, 32, 22);
      bCtx.fillRect(x, 138, 32, 22);
    }
    bCtx.fillStyle = '#f59e0b';
    bCtx.font = 'bold 64px "Oxanium", sans-serif';
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    const bannerLabel = this.isFreestyle
      ? `WAVE RUN GP  ·  FREESTYLE ARENA`
      : `WAVE RUN GP  ·  ${this.track.name.toUpperCase()}`;
    bCtx.fillText(bannerLabel, 512, 82);

    const bannerTex = new THREE.CanvasTexture(bannerCanvas);
    bannerTex.colorSpace = THREE.SRGBColorSpace;
    bannerTex.anisotropy = Math.max(1, maxAniso);

    const bannerW = halfGate * 2 + 1.2;
    const bannerGeo = new THREE.BoxGeometry(bannerW, 2.6, 0.8);
    const bannerFrame = new THREE.Mesh(bannerGeo, trussMat);
    bannerFrame.position.set(0, 11.2, 0);
    bannerFrame.castShadow = true;
    archGroup.add(bannerFrame);

    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissiveMap: bannerTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.28,
      roughness: 0.36,
      metalness: 0.1,
    });
    const signGeo = new THREE.PlaneGeometry(bannerW - 0.1, 2.45);
    const backSign = new THREE.Mesh(signGeo, bannerMat);
    backSign.position.set(0, 11.2, -0.42);
    backSign.rotation.y = Math.PI;
    const frontSign = new THREE.Mesh(signGeo, bannerMat);
    frontSign.position.set(0, 11.2, 0.42);
    archGroup.add(backSign, frontSign);

    this.scene.add(archGroup);

    // 2. Big Neon Arrow Slalom Buoys (Red pointing RIGHT, Yellow pointing LEFT — no traffic cones!)
    const darkBaseMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.65, metalness: 0.35 });
    const frameBackMat = new THREE.MeshStandardMaterial({ color: 0x09131c, roughness: 0.45, metalness: 0.5 });

    const floatRingGeo = new THREE.TorusGeometry(1.55, 0.26, 10, 20);
    floatRingGeo.rotateX(Math.PI / 2);
    const haloRingGeo = new THREE.TorusGeometry(1.62, 0.1, 8, 24);
    haloRingGeo.rotateX(Math.PI / 2);
    const pedestalGeo = new THREE.CylinderGeometry(0.45, 0.72, 1.25, 12);
    const beamGeo = new THREE.CylinderGeometry(0.24, 1.5, 36, 12, 1, true);
    beamGeo.translate(0, 18, 0);

    // Big sculpted 3D directional Neon Arrow (points along local +X)
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0.15, 1.48);
    arrowShape.lineTo(2.35, 0);
    arrowShape.lineTo(0.15, -1.48);
    arrowShape.lineTo(0.15, -0.62);
    arrowShape.lineTo(-2.05, -0.62);
    arrowShape.lineTo(-2.05, 0.62);
    arrowShape.lineTo(0.15, 0.62);
    arrowShape.closePath();

    const arrowGeo = new THREE.ExtrudeGeometry(arrowShape, {
      depth: 0.36,
      bevelEnabled: true,
      bevelSize: 0.08,
      bevelThickness: 0.08,
    });
    arrowGeo.center();

    // Slightly larger dark silhouette backing so the neon arrow pops even against bright daylight skies
    const frameGeo = new THREE.ExtrudeGeometry(arrowShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSize: 0.18,
      bevelThickness: 0.06,
    });
    frameGeo.center();

    this.buoys = this.trackGeom.buoys.map((b) => {
      const group = new THREE.Group();
      const isRight = b.side === 'right';
      const baseColor = isRight ? 0xff3b4e : 0xffe600;
      const emissiveColor = isRight ? 0xff1e38 : 0xffd000;

      // Sleek floating dark pontoon base + glowing waterline neon halo
      const ring = new THREE.Mesh(floatRingGeo, darkBaseMat);
      ring.position.y = 0.06;
      group.add(ring);

      const pedestal = new THREE.Mesh(pedestalGeo, darkBaseMat);
      pedestal.position.y = 0.65;
      group.add(pedestal);

      const haloMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.95,
        roughness: 0.3,
      });
      const haloRing = new THREE.Mesh(haloRingGeo, haloMat);
      haloRing.position.y = 0.28;
      group.add(haloRing);

      // Soft translucent vertical guide beacon on the immediate next target buoy (no additive whiteout)
      const beamMat = new THREE.MeshBasicMaterial({
        color: isRight ? 0xff4d62 : 0xfde047,
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beam = new THREE.Mesh(beamGeo, beamMat);
      beam.position.y = 0.6;
      beam.visible = false;
      group.add(beam);

      // Big 3D Neon Arrow mounted directly atop the floating base (vivid yet steady & glare-free)
      const arrowGroup = new THREE.Group();
      arrowGroup.position.set(0, 3.25, 0);

      const arrowFrame = new THREE.Mesh(frameGeo, frameBackMat);
      arrowGroup.add(arrowFrame);

      const arrowMat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: emissiveColor,
        emissiveIntensity: 0.95,
        roughness: 0.28,
        metalness: 0.05,
      });
      const arrowMesh = new THREE.Mesh(arrowGeo, arrowMat);
      arrowMesh.castShadow = true;
      arrowGroup.add(arrowMesh);

      // Orient arrow horizontally pointing cleanly toward pass side (+right for red, -right for yellow)
      const yaw = Math.atan2(b.dirX, b.dirZ);
      arrowGroup.rotation.y = yaw + (isRight ? Math.PI : 0);
      group.add(arrowGroup);

      group.position.set(b.x, 0, b.z);
      this.scene.add(group);

      return {
        group,
        arrowGroup,
        arrowMat,
        haloMat,
        beam,
        cleared: false,
        side: b.side,
        x: b.x,
        z: b.z,
        dirX: b.dirX,
        dirZ: b.dirZ,
      };
    });

    // 4. Floating Wave Jump Ramps
    const rampDeckMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.15 });
    const rampTrimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });

    this.rampMeshes = this.trackGeom.ramps.map((r) => {
      const rampGroup = new THREE.Group();
      // Wedge shape extruded along width
      const wedge = new THREE.Shape();
      wedge.moveTo(-r.length * 0.5, 0);
      wedge.lineTo(r.length * 0.5, 0);
      wedge.lineTo(r.length * 0.5, r.height);
      wedge.closePath();

      const wedgeGeo = new THREE.ExtrudeGeometry(wedge, { depth: r.width, bevelEnabled: false });
      wedgeGeo.translate(0, 0, -r.width * 0.5);
      wedgeGeo.rotateY(-Math.PI / 2); // Align +Z with ramp climb direction

      const wedgeMesh = new THREE.Mesh(wedgeGeo, rampDeckMat);
      wedgeMesh.castShadow = true;
      wedgeMesh.receiveShadow = true;
      rampGroup.add(wedgeMesh);

      // Side pontoon rails
      const railGeo = new THREE.BoxGeometry(0.6, 0.7, r.length);
      const lRail = new THREE.Mesh(railGeo, rampTrimMat);
      lRail.position.set(-r.width * 0.52, 0.1, 0);
      const rRail = new THREE.Mesh(railGeo, rampTrimMat);
      rRail.position.set(r.width * 0.52, 0.1, 0);
      rampGroup.add(lRail, rRail);

      rampGroup.position.set(r.x, 0, r.z);
      rampGroup.rotation.y = r.yaw;
      this.scene.add(rampGroup);
      return { mesh: rampGroup, x: r.x, z: r.z, yaw: r.yaw };
    });

    // 5. Track-Specific Natural Coastal Scenery (No floating rectangular walls!)
    this.buildSceneryProps();

    // 6. Animated Jumping Dolphins on Dolphin Cove!
    if (this.track.hasDolphins) {
      this.buildDolphins();
    }
  }

  private buildSceneryProps(): void {
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xe6cf9e, roughness: 0.88 });
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x2d7a47, roughness: 0.82 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3a4652, roughness: 0.9 });
    const snowMat = new THREE.MeshStandardMaterial({ color: 0xeaf4fc, roughness: 0.65 });
    const iceMat = new THREE.MeshPhysicalMaterial({
      color: 0xa5e4ff,
      roughness: 0.18,
      metalness: 0.05,
      clearcoat: 0.8,
    });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x7b8691, roughness: 0.86 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.88 });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7c5938, roughness: 0.9 });
    const palmMat = new THREE.MeshStandardMaterial({ color: 0x228b3b, roughness: 0.7, side: THREE.DoubleSide });
    const lighthouseWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    const lighthouseRed = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 });

    for (const prop of this.track.scenery) {
      const group = new THREE.Group();
      group.position.set(prop.x, -1.5, prop.z);
      group.rotation.y = prop.rotation;

      if (prop.kind === 'island') {
        // Sandy base shoal + lush green volcanic mound + palm trees
        const base = new THREE.Mesh(new THREE.CylinderGeometry(24 * prop.scale, 34 * prop.scale, 5, 14), sandMat);
        base.position.y = 2.0;
        group.add(base);

        const peak = new THREE.Mesh(new THREE.ConeGeometry(22 * prop.scale, prop.height, 11), grassMat);
        peak.position.y = prop.height * 0.5 + 3.2;
        group.add(peak);

        // 4 palm trees around island crown
        for (let p = 0; p < 4; p++) {
          const ang = p * 1.57 + prop.rotation;
          const dist = 12 * prop.scale;
          const palm = new THREE.Group();
          palm.position.set(Math.cos(ang) * dist, 4.2, Math.sin(ang) * dist);
          const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.52, 10, 6), trunkMat);
          trunk.position.y = 5;
          trunk.rotation.z = 0.16;
          palm.add(trunk);

          for (let f = 0; f < 5; f++) {
            const frond = new THREE.Mesh(new THREE.ConeGeometry(0.95, 5.2, 4), palmMat);
            frond.position.set(0.7, 9.8, 0);
            frond.rotation.y = (f / 5) * Math.PI * 2;
            frond.rotation.z = 1.15;
            palm.add(frond);
          }
          group.add(palm);
        }
      } else if (prop.kind === 'iceberg') {
        const mainBerg = new THREE.Mesh(new THREE.DodecahedronGeometry(16 * prop.scale, 1), iceMat);
        mainBerg.scale.set(1.2, prop.height / 20, 0.9);
        mainBerg.position.y = prop.height * 0.35;
        group.add(mainBerg);

        const spire = new THREE.Mesh(new THREE.ConeGeometry(9 * prop.scale, prop.height * 1.15, 6), snowMat);
        spire.position.set(6 * prop.scale, prop.height * 0.5, -3 * prop.scale);
        group.add(spire);
      } else if (prop.kind === 'cliff' || prop.kind === 'seastack') {
        const crag = new THREE.Mesh(new THREE.ConeGeometry(22 * prop.scale, prop.height, 7), rockMat);
        crag.position.y = prop.height * 0.45;
        group.add(crag);

        const shoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(14 * prop.scale, 0), rockMat);
        shoulder.position.set(12 * prop.scale, prop.height * 0.25, 6 * prop.scale);
        group.add(shoulder);

        if (this.track.id === 'glacier-bay') {
          const cap = new THREE.Mesh(new THREE.ConeGeometry(13 * prop.scale, prop.height * 0.45, 7), snowMat);
          cap.position.y = prop.height * 0.72;
          group.add(cap);
        }
      } else if (prop.kind === 'breakwater') {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(11 * prop.scale, prop.height, 95 * prop.scale), concreteMat);
        wall.position.y = prop.height * 0.42;
        group.add(wall);

        const cap = new THREE.Mesh(new THREE.BoxGeometry(12.2 * prop.scale, 1.2, 96 * prop.scale), rockMat);
        cap.position.y = prop.height * 0.85;
        group.add(cap);
      } else if (prop.kind === 'pier') {
        const deck = new THREE.Mesh(new THREE.BoxGeometry(12 * prop.scale, 0.9, 44 * prop.scale), woodMat);
        deck.position.y = prop.height;
        group.add(deck);
        for (let z = -18; z <= 18; z += 9) {
          for (const x of [-4.5, 4.5]) {
            const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, prop.height + 4, 8), woodMat);
            piling.position.set(x * prop.scale, prop.height * 0.45, z * prop.scale);
            group.add(piling);
          }
        }
      } else if (prop.kind === 'lighthouse') {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 5, 10), rockMat);
        base.position.y = 2.5;
        group.add(base);

        const tower1 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.8, prop.height * 0.5, 12), lighthouseWhite);
        tower1.position.y = 5 + prop.height * 0.25;
        group.add(tower1);

        const tower2 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.6, prop.height * 0.35, 12), lighthouseRed);
        tower2.position.y = 5 + prop.height * 0.67;
        group.add(tower2);

        const lantern = new THREE.Mesh(
          new THREE.CylinderGeometry(1.8, 1.8, 2.8, 10),
          new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfbbf24, emissiveIntensity: 1.6 })
        );
        lantern.position.y = 5 + prop.height * 0.9;
        group.add(lantern);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(2.4, 2.5, 10), lighthouseRed);
        roof.position.y = 5 + prop.height * 0.9 + 2.5;
        group.add(roof);
      }

      this.scene.add(group);
    }
  }

  private buildDolphins(): void {
    const dolphinMat = new THREE.MeshPhysicalMaterial({
      color: 0x4b7899,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 0.85,
    });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xcbe2f0, roughness: 0.3 });

    const spots = [
      { x: 45, z: -95, r: 22, phase: 0, speed: 0.72 },
      { x: 185, z: -155, r: 28, phase: 2.1, speed: 0.65 },
      { x: 165, z: 35, r: 24, phase: 4.3, speed: 0.78 },
    ];

    this.dolphins = spots.map((s) => {
      const group = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.8, 6, 12), dolphinMat);
      body.rotation.x = Math.PI / 2;
      group.add(body);

      const belly = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.4, 5, 8), bellyMat);
      belly.rotation.x = Math.PI / 2;
      belly.position.y = -0.14;
      group.add(belly);

      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.75, 8), dolphinMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.z = 1.35;
      group.add(snout);

      const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.65, 4), dolphinMat);
      dorsal.position.set(0, 0.5, -0.1);
      dorsal.rotation.x = -0.35;
      group.add(dorsal);

      const fluke = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.08, 0.45), dolphinMat);
      fluke.position.set(0, 0, -1.25);
      group.add(fluke);

      this.scene.add(group);
      return {
        group,
        centerX: s.x,
        centerZ: s.z,
        radius: s.r,
        phaseOffset: s.phase,
        speed: s.speed,
      };
    });
  }

  private buildParticles(): void {
    const poolSize = this.isSoftwareGl ? 260 : 600;
    const geo = new THREE.SphereGeometry(0.26, 6, 6);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xeefaff,
      roughness: 0.55,
      metalness: 0.0,
      transparent: true,
      opacity: 0.72,
    });
    this.particleMesh = new THREE.InstancedMesh(geo, mat, poolSize);
    this.particleMesh.frustumCulled = false;

    for (let i = 0; i < poolSize; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        age: 0,
        maxAge: 1,
        scale: 0,
        isWake: false,
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.particleMesh);
  }

  private emitSpray(x: number, y: number, z: number, vx: number, vy: number, vz: number, scale: number, maxAge: number, isWake: boolean): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.age = 0;
    p.maxAge = maxAge;
    p.scale = scale;
    p.isWake = isWake;
  }

  private spawnRacers(): void {
    const start = this.trackGeom.startPos;
    const fwdX = Math.sin(start.yaw);
    const fwdZ = Math.cos(start.yaw);
    const rightX = Math.cos(start.yaw);
    const rightZ = -Math.sin(start.yaw);
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Place local craft dead-center in Time Trial / Freestyle, or front-left on multi-racer grid
    const localOffset = this.options.mode === 'time_trial' || this.isFreestyle ? 0 : -4.8;
    const lx = start.x + rightX * localOffset - fwdX * 5.5;
    const lz = start.z + rightZ * localOffset - fwdZ * 5.5;
    const lw = sampleGerstnerWater(lx, lz, this.waveClock, this.track.waves);

    this.localState = createInitialCraftState({
      id: this.options.localPlayerId,
      racerName: this.options.localRacerName,
      isLocal: true,
      isBot: false,
      craft: this.options.localCraft,
      x: lx,
      z: lz,
      yaw: start.yaw,
      waveHeight: lw.height,
    });
    this.localRig = buildWatercraftRig(this.options.localCraft, maxAniso, false);
    this.scene.add(this.localRig.root);
    this.syncRigToState(this.localRig, this.localState);

    // Spawn Ghost watercraft in Time Trial if a previous personal record ghost exists
    if (this.options.mode === 'time_trial' && this.ghostSamples.length > 2) {
      this.ghostRig = buildWatercraftRig(this.options.localCraft, maxAniso, true);
      this.scene.add(this.ghostRig.root);
    }

    // Spawn AI Rivals in Championship Race, Tournament, or Multiplayer rooms with AI fill enabled
    if (this.options.mode !== 'time_trial' && this.options.fillBots) {
      const gridOffsets = [4.8, -10.2, 10.2];
      BOT_PROFILES.forEach((bot, idx) => {
        const lat = gridOffsets[idx];
        const back = idx === 0 ? 5.5 : 10.5;
        const bx = start.x + rightX * lat - fwdX * back;
        const bz = start.z + rightZ * lat - fwdZ * back;
        const bw = sampleGerstnerWater(bx, bz, this.waveClock, this.track.waves);

        const botCraft: WatercraftConfig = {
          hullId: bot.hull,
          primaryColor: bot.primary,
          accentColor: bot.accent,
          trimColor: bot.trim,
          decalStyle: idx % 2 === 0 ? 'stripe' : 'wave',
          numberPlate: bot.number,
          engineTune: 4,
          handlingTune: 3,
          stabilityTune: 3,
        };
        const bState = createInitialCraftState({
          id: `bot-${idx}`,
          racerName: bot.name,
          isLocal: false,
          isBot: true,
          craft: botCraft,
          x: bx,
          z: bz,
          yaw: start.yaw,
          waveHeight: bw.height,
          botSkill: Math.min(1.08, bot.skill * DIFFICULTY_PRESETS[this.difficulty].botSkillScale),
          botLaneBias: bot.lane,
        });
        this.botStates.push(bState);
        const rig = buildWatercraftRig(botCraft, maxAniso, false);
        this.botRigs.set(bState.id, rig);
        this.scene.add(rig.root);
        this.syncRigToState(rig, bState);
        this.prevBotBuoyDots.set(bState.id, -1);
      });
    }
  }

  public updateRemoteRacers(packets: RemoteRacerPacket[]): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const seen = new Set<string>();

    for (const pkt of packets) {
      if (pkt.id === this.options.localPlayerId) continue;
      seen.add(pkt.id);

      const existing = this.remoteRacers.get(pkt.id);
      if (!existing) {
        const rig = buildWatercraftRig(pkt.craft, maxAniso, false);
        this.scene.add(rig.root);
        const rv: RemoteVisual = {
          id: pkt.id,
          racerName: pkt.racerName,
          craft: pkt.craft,
          rig,
          x: pkt.x,
          y: pkt.y,
          z: pkt.z,
          yaw: pkt.yaw,
          pitch: pkt.pitch,
          roll: pkt.roll,
          targetX: pkt.x,
          targetY: pkt.y,
          targetZ: pkt.z,
          targetYaw: pkt.yaw,
          targetPitch: pkt.pitch,
          targetRoll: pkt.roll,
          speed: pkt.speed,
          lap: pkt.lap,
          progress: pkt.progress,
          turboLevel: pkt.turboLevel,
          finished: pkt.finished,
          finishTimeMs: pkt.finishTimeMs,
          bestLapMs: pkt.bestLapMs,
        };
        this.remoteRacers.set(pkt.id, rv);
      } else {
        existing.targetX = pkt.x;
        existing.targetY = pkt.y;
        existing.targetZ = pkt.z;
        existing.targetYaw = pkt.yaw;
        existing.targetPitch = pkt.pitch;
        existing.targetRoll = pkt.roll;
        existing.speed = pkt.speed;
        existing.lap = pkt.lap;
        existing.progress = pkt.progress;
        existing.turboLevel = pkt.turboLevel;
        existing.finished = pkt.finished;
        existing.finishTimeMs = pkt.finishTimeMs;
        existing.bestLapMs = pkt.bestLapMs;
      }
    }

    // Remove disconnected remote racers
    for (const [id, rv] of this.remoteRacers.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(rv.rig.root);
        rv.rig.dispose();
        this.remoteRacers.delete(id);
      }
    }
  }

  public setTouchControl(partial: Partial<typeof this.touchInput>): void {
    this.audio.unlock();
    Object.assign(this.touchInput, partial);
  }

  public triggerTouchBoostOrStunt(): void {
    this.audio.unlock();
    // Latch for 280ms so a quick mobile thumb tap always fires cleanly across physics substeps
    this.touchBoostLatchTimer = 0.28;
  }

  public cycleCamera(): void {
    const order: ('chase' | 'action' | 'cockpit')[] = ['chase', 'action', 'cockpit'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
  }

  public toggleMute(): boolean {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    return next;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
  }

  public applyPlayerOptions(next: PlayerOptions): void {
    this.playerOptions = { ...next };
    this.audio.setVolumes({
      masterVolume: next.masterVolume,
      sfxVolume: next.sfxVolume,
      musicVolume: next.musicVolume,
    });
    const maxDpr = this.isSoftwareGl
      ? 1
      : next.graphicsQuality === 'low'
        ? 1
        : next.graphicsQuality === 'medium'
          ? 1.5
          : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.composer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
  }

  public resetFreestyleSpawn(): void {
    if (!this.isFreestyle || !this.localState) return;
    const start = this.trackGeom.startPos;
    const w = sampleGerstnerWater(start.x, start.z, this.waveClock, this.track.waves);
    this.localState.x = start.x;
    this.localState.y = w.height + 0.25;
    this.localState.z = start.z;
    this.localState.vx = 0;
    this.localState.vy = 0;
    this.localState.vz = 0;
    this.localState.yaw = start.yaw;
    this.localState.pitch = 0;
    this.localState.roll = 0;
    this.localState.trickActive = false;
    this.localState.turboLevel = Math.max(3, this.localState.turboLevel);
    this.rapierWorld?.teleportCraft(this.localState);
    this.snapCameraInitial();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.audio.unlock();
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (code === 'KeyC') {
      this.cycleCamera();
    } else if (code === 'KeyM') {
      this.toggleMute();
    } else if (code === 'KeyR' && this.isFreestyle) {
      this.resetFreestyleSpawn();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onGamepadChange = (): void => {
    this.refreshGamepadStatus();
  };

  private getActiveGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    let pads: (Gamepad | null)[];
    try {
      pads = Array.from(navigator.getGamepads());
    } catch {
      return null;
    }
    const standard = pads.find((p) => p && p.connected && p.mapping === 'standard');
    const active = standard ?? pads.find((p) => p && p.connected) ?? null;
    if (active) {
      this.gamepadConnected = true;
      const cleaned = active.id.replace(/\s*\([^)]*\)/g, '').trim();
      this.gamepadName = cleaned ? cleaned.slice(0, 26) : 'Controller';
    } else {
      this.gamepadConnected = false;
      this.gamepadName = null;
    }
    return active;
  }

  private refreshGamepadStatus(): void {
    this.getActiveGamepad();
  }

  private pollGamepadActions(): void {
    const gp = this.getActiveGamepad();
    if (!gp) {
      this.prevGpPause = false;
      this.prevGpCamera = false;
      return;
    }

    const startPressed = Boolean(gp.buttons[9]?.pressed);
    if (startPressed && !this.prevGpPause) {
      this.audio.unlock();
      this.options.onTogglePause?.();
    }
    this.prevGpPause = startPressed;

    const camPressed = Boolean(gp.buttons[8]?.pressed || gp.buttons[11]?.pressed);
    if (camPressed && !this.prevGpCamera && !this.paused) {
      this.audio.unlock();
      this.cycleCamera();
    }
    this.prevGpCamera = camPressed;
  }

  private triggerRumble(strongMagnitude: number, weakMagnitude: number, durationMs: number): void {
    const now = performance.now();
    if (now - this.lastRumbleTs < 120) return;
    const gp = this.getActiveGamepad();
    if (!gp) return;
    const actuator = (
      gp as Gamepad & {
        vibrationActuator?: {
          playEffect?: (
            type: string,
            params: {
              startDelay: number;
              duration: number;
              weakMagnitude: number;
              strongMagnitude: number;
            }
          ) => Promise<string>;
        };
      }
    ).vibrationActuator;
    if (actuator && typeof actuator.playEffect === 'function') {
      this.lastRumbleTs = now;
      void actuator
        .playEffect('dual-rumble', {
          startDelay: 0,
          duration: durationMs,
          weakMagnitude: Math.min(1, Math.max(0, weakMagnitude)),
          strongMagnitude: Math.min(1, Math.max(0, strongMagnitude)),
        })
        .catch(() => {
          // Ignore unsupported browser rumble errors
        });
    }
  }

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.options.container.clientWidth || window.innerWidth;
    const h = this.options.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer?.setSize(w, h);
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private readLocalInput(dt: number): CraftInput {
    this.touchBoostLatchTimer = Math.max(0, this.touchBoostLatchTimer - dt);

    // 1. Keyboard inputs (supports Standard WASD/Arrows AND Left-Handed IJKL)
    const leftHanded = this.playerOptions.controlScheme === 'left-handed';
    const kbFwd =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || (leftHanded && this.keys.has('KeyI'))
        ? 1
        : 0;
    const kbBrk =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || (leftHanded && this.keys.has('KeyK'))
        ? 1
        : 0;
    const kbLeft =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') || (leftHanded && this.keys.has('KeyJ'))
        ? 1
        : 0;
    const kbRight =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') || (leftHanded && this.keys.has('KeyL'))
        ? 1
        : 0;
    const kbSteer = kbRight - kbLeft;
    let kbPitch = 0;
    if (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) kbPitch = -1;
    if (this.keys.has('KeyQ') || (leftHanded && this.keys.has('KeyU'))) kbPitch = 1;
    const kbBoost =
      this.keys.has('Space') || this.keys.has('KeyE') || (leftHanded && this.keys.has('KeyO'));

    // 2. PC Gamepad inputs (Xbox / DualSense / Switch Pro / Standard XInput)
    const gp = this.getActiveGamepad();
    let gpFwd = 0;
    let gpBrk = 0;
    let gpSteer = 0;
    let gpPitch = 0;
    let gpBoost = false;
    let usingAnalogSteer = false;

    if (gp) {
      // Analog Right Trigger (buttons[7]) or A/Cross (buttons[0]) for throttle
      const rt = gp.buttons[7]?.value ?? 0;
      const btnA = gp.buttons[0]?.pressed ? 1 : 0;
      gpFwd = Math.max(rt > 0.05 ? rt : 0, btnA);

      // Analog Left Trigger (buttons[6]) or B/Circle (buttons[1]) for brake
      const lt = gp.buttons[6]?.value ?? 0;
      const btnB = gp.buttons[1]?.pressed ? 1 : 0;
      gpBrk = Math.max(lt > 0.05 ? lt : 0, btnB);

      // Left Stick X (curved deadzone) or D-pad Left/Right for steering
      const rawAxisX = gp.axes[0] ?? 0;
      const dzX = 0.12;
      if (Math.abs(rawAxisX) > dzX) {
        const norm = (Math.abs(rawAxisX) - dzX) / (1 - dzX);
        gpSteer = Math.sign(rawAxisX) * Math.pow(Math.min(1, norm), 1.35);
        usingAnalogSteer = true;
      } else {
        const dLeft = gp.buttons[14]?.pressed ? 1 : 0;
        const dRight = gp.buttons[15]?.pressed ? 1 : 0;
        if (dLeft || dRight) gpSteer = dRight - dLeft;
      }

      // Left Stick Y or LB (buttons[4]) for wave tuck / launch trim
      const rawAxisY = gp.axes[1] ?? 0;
      if (gp.buttons[4]?.pressed || rawAxisY < -0.26) {
        gpPitch = -1;
      } else if (rawAxisY > 0.26) {
        gpPitch = 1;
      }

      // RB (buttons[5]), X/Square (buttons[2]), or Y/Triangle (buttons[3]) for Boost & Mid-Air Stunts
      gpBoost = Boolean(
        gp.buttons[5]?.pressed || gp.buttons[2]?.pressed || gp.buttons[3]?.pressed
      );

      if (gpFwd > 0.05 || gpBrk > 0.05 || Math.abs(gpSteer) > 0.05 || gpBoost) {
        this.audio.unlock();
      }
    }

    // 3. Touch inputs (supports Auto-Gas + analog steering slider + one-tap latched boost)
    const brk = Math.max(kbBrk, gpBrk, this.touchInput.brake);
    const touchFwd = this.touchInput.autoGas
      ? brk > 0.15
        ? 0
        : 1
      : this.touchInput.throttle;
    const fwd = Math.max(kbFwd, gpFwd, touchFwd);

    let rawSteer = 0;
    if (kbSteer !== 0) {
      rawSteer = kbSteer;
    } else if (gpSteer !== 0) {
      rawSteer = gpSteer;
    } else if (this.touchInput.steer !== 0) {
      rawSteer = this.touchInput.steer;
      usingAnalogSteer = true;
    }

    // Apply player steering sensitivity setting cleanly (clamped to [-1.15, 1.15])
    const sens = this.playerOptions.steeringSensitivity;
    const scaledSteer = Math.max(-1.15, Math.min(1.15, rawSteer * sens));

    // Analog stick & touch slider respond snappily; digital keys ease smoothly
    const steerRate = usingAnalogSteer ? 19 : rawSteer === 0 ? 11 : 8.2 * Math.min(1.3, sens);
    this.smoothSteer = THREE.MathUtils.damp(this.smoothSteer, scaledSteer, steerRate, dt);

    const pitchTrim = kbPitch !== 0 ? kbPitch : gpPitch !== 0 ? gpPitch : this.touchInput.pitchTrim;
    const boostPressed =
      kbBoost || gpBoost || this.touchInput.boost || this.touchBoostLatchTimer > 0;

    return {
      throttle: fwd,
      brake: brk,
      steer: this.smoothSteer,
      pitchTrim,
      boost: boostPressed,
      trick: boostPressed || this.touchInput.trick,
    };
  }

  private evaluateBuoyAndLap(state: CraftPhysicsState, isLocal: boolean, dt: number): void {
    if (state.finished || this.isFreestyle) return;

    const proj = projectOntoTrack(state.x, state.z, this.trackGeom);

    // Soft safety cushion if Rapier is not yet attached or exceeded
    if (!this.rapierWorld) {
      const absLat = Math.abs(proj.lateral);
      const softLat = this.track.courseWidth * SOFT_WALL_FACTOR;
      if (absLat > softLat) {
        const rightX = -proj.dirZ;
        const rightZ = proj.dirX;
        const sign = Math.sign(proj.lateral);
        const excess = absLat - softLat;
        const push = Math.min(28, excess * 3.8) * dt;
        state.vx -= rightX * sign * push;
        state.vz -= rightZ * sign * push;
        const outVel = (state.vx * rightX + state.vz * rightZ) * sign;
        if (outVel > 0) {
          const damp = Math.min(1, dt * 6.5);
          state.vx -= rightX * sign * outVel * damp;
          state.vz -= rightZ * sign * outVel * damp;
        }
      }
      const hardLat = this.track.courseWidth * HARD_WALL_FACTOR;
      if (absLat > hardLat) {
        const rightX = -proj.dirZ;
        const rightZ = proj.dirX;
        const sign = Math.sign(proj.lateral);
        state.x = proj.nearestX + rightX * sign * hardLat;
        state.z = proj.nearestZ + rightZ * sign * hardLat;
        state.vx *= 0.8;
        state.vz *= 0.8;
      }
    }

    // Check Buoy Slalom Gate crossing
    if (state.nextBuoyIndex < this.trackGeom.buoys.length) {
      const buoy = this.trackGeom.buoys[state.nextBuoyIndex];
      const dx = state.x - buoy.x;
      const dz = state.z - buoy.z;
      const forwardDot = dx * buoy.dirX + dz * buoy.dirZ;
      const rightX = -buoy.dirZ;
      const rightZ = buoy.dirX;
      const lateralDot = dx * rightX + dz * rightZ;

      const prevDot = isLocal
        ? this.prevLocalBuoyDot
        : (this.prevBotBuoyDots.get(state.id) ?? -1);

      // Crossed the buoy plane within racing corridor
      if (prevDot < 0 && forwardDot >= 0 && Math.abs(lateralDot) < this.track.courseWidth * 1.15) {
        const margin = DIFFICULTY_PRESETS[this.difficulty].buoyMargin;
        const passedCorrect =
          (buoy.side === 'right' && lateralDot >= -margin) ||
          (buoy.side === 'left' && lateralDot <= margin);

        if (passedCorrect) {
          state.buoysCleared += 1;
          state.turboLevel = Math.min(5, state.turboLevel + 1);
          state.consecutiveMisses = 0;
          if (isLocal) {
            this.buoyStreak += 1;
            this.audio.playBuoyPass(state.turboLevel, this.buoyStreak);
            const streakSuffix = this.buoyStreak >= 3 ? ` · HOT STREAK x${this.buoyStreak}!` : '';
            this.buoyBanner = {
              text:
                state.turboLevel === 5
                  ? `MAX TURBO!${streakSuffix}`
                  : `BUOY CLEAR · POWER ${state.turboLevel}/5${streakSuffix}`,
              kind: 'hit',
            };
            this.buoyBannerTimer = 1.3;
            // Live sector split delta vs target lap pace at every 4th buoy
            if ((state.nextBuoyIndex + 1) % 4 === 0) {
              const lapElapsed = this.raceElapsedMs - state.lapStartTimeMs;
              const expectedMs = this.targetLapMs * buoy.t;
              this.splitDeltaMs = Math.round(lapElapsed - expectedMs);
              this.splitDeltaTimer = 3.2;
            }
            // Turn the neon arrow buoy steady emerald green on a clean pass
            const bVis = this.buoys[state.nextBuoyIndex];
            if (bVis) {
              bVis.cleared = true;
              bVis.arrowMat.color.setHex(0x34d399);
              bVis.arrowMat.emissive.setHex(0x10b981);
              bVis.arrowMat.emissiveIntensity = 1.15;
              bVis.haloMat.color.setHex(0x34d399);
              bVis.haloMat.emissive.setHex(0x10b981);
            }
          }
        } else {
          state.turboLevel = 0;
          state.consecutiveMisses += 1;
          if (isLocal) {
            this.buoyStreak = 0;
            this.audio.playBuoyMiss();
            this.buoyBanner = { text: 'BUOY MISSED · TURBO RESET', kind: 'miss' };
            this.buoyBannerTimer = 1.45;
          }
        }
        state.nextBuoyIndex += 1;
        if (isLocal) this.prevLocalBuoyDot = -1;
        else this.prevBotBuoyDots.set(state.id, -1);
      } else {
        if (isLocal) this.prevLocalBuoyDot = forwardDot;
        else this.prevBotBuoyDots.set(state.id, forwardDot);
      }
    }

    // Lap completion check: crossed start/finish spline wrap from > 0.82 to < 0.18 after clearing at least 60% of buoys
    const crossedFinish =
      state.lastProgressT > 0.8 &&
      proj.t < 0.22 &&
      state.nextBuoyIndex >= Math.floor(this.trackGeom.buoys.length * 0.55);

    if (crossedFinish) {
      const lapTime = this.raceElapsedMs - state.lapStartTimeMs;
      if (isLocal && lapTime > 5000) {
        const refLap = state.bestLapMs > 0 ? state.bestLapMs : this.targetLapMs;
        this.splitDeltaMs = Math.round(lapTime - refLap);
        this.splitDeltaTimer = 4.5;
      }
      if (lapTime > 5000 && (state.bestLapMs === 0 || lapTime < state.bestLapMs)) {
        state.bestLapMs = lapTime;
      }
      state.lapStartTimeMs = this.raceElapsedMs;

      if (state.lap >= this.totalLaps) {
        state.finished = true;
        state.finishTimeMs = this.raceElapsedMs;
        state.totalProgress = this.totalLaps + 1;
        if (isLocal) {
          this.phase = 'finished';
          this.audio.playLapFanfare(true);
          this.buoyBanner = { text: 'FINISH!', kind: 'lap' };
          this.buoyBannerTimer = 3.0;
          this.emitFinish();
        }
      } else {
        state.lap += 1;
        state.nextBuoyIndex = 0;
        if (isLocal) {
          this.prevLocalBuoyDot = -1;
          this.audio.playLapFanfare(false);
          this.buoyBanner = {
            text: state.lap === this.totalLaps ? 'FINAL LAP!' : `LAP ${state.lap} / ${this.totalLaps}`,
            kind: 'lap',
          };
          this.buoyBannerTimer = 2.0;
          // Restore neon arrow colors for new lap
          this.buoys.forEach((b) => {
            b.cleared = false;
            const isRight = b.side === 'right';
            b.arrowMat.color.setHex(isRight ? 0xff3b4e : 0xffe600);
            b.arrowMat.emissive.setHex(isRight ? 0xff1e38 : 0xffd000);
            b.arrowMat.emissiveIntensity = 0.95;
            b.haloMat.color.setHex(isRight ? 0xff3b4e : 0xffe600);
            b.haloMat.emissive.setHex(isRight ? 0xff1e38 : 0xffd000);
          });
        } else {
          this.prevBotBuoyDots.set(state.id, -1);
        }
      }
    }

    state.lastProgressT = proj.t;
    if (!state.finished) {
      // Combine lap + buoy checkpoint progression so spline wrap never glitches ranking
      const buoyFrac = state.nextBuoyIndex / Math.max(1, this.trackGeom.buoys.length);
      state.totalProgress = (state.lap - 1) + Math.max(proj.t * 0.95, buoyFrac * 0.9);
    }
  }

  private syncRigToState(rig: WatercraftRig, st: CraftPhysicsState): void {
    rig.root.position.set(st.x, st.y, st.z);
    rig.root.rotation.order = 'YXZ';
    rig.root.rotation.set(
      st.pitch + (st.trickActive && st.trickType === 'flip' ? -st.trickAngle : 0),
      st.yaw,
      st.roll + (st.trickActive && st.trickType === 'barrel' ? st.trickAngle : 0)
    );
    rig.handlebarPivot.rotation.y = -st.steerVisual * 0.42;
    rig.nozzlePivot.rotation.y = st.steerVisual * 0.35;
    rig.riderGroup.rotation.z = st.riderLean;
    rig.riderGroup.rotation.x = st.inWater ? Math.min(0.22, st.speed / 190) : -0.14;
    rig.riderGroup.position.y = st.inWater ? 0.72 : 0.84;
    rig.helmetGroup.rotation.y = -st.steerVisual * 0.32;
    rig.helmetGroup.rotation.z = st.riderLean * 0.35;

    const glowMat = rig.boostGlow.material as THREE.MeshBasicMaterial;
    glowMat.opacity = st.boostTimer > 0 ? 0.65 : Math.max(0, (st.throttleVisual - 0.5) * 0.25);
    // Smooth, steady exhaust plume (no rapid flashing/strobing)
    const scaleLen = st.boostTimer > 0 ? 1.45 : 0.72;
    rig.boostGlow.scale.set(1, 1, scaleLen);
  }

  private emitBoostBurst(st: CraftPhysicsState): void {
    const fwdX = Math.sin(st.yaw);
    const fwdZ = Math.cos(st.yaw);
    const rightX = Math.cos(st.yaw);
    const rightZ = -Math.sin(st.yaw);
    for (let i = 0; i < 16; i++) {
      const spread = (Math.random() - 0.5) * 3.8;
      this.emitSpray(
        st.x - fwdX * 1.9 + rightX * spread * 0.3,
        st.y + 0.15,
        st.z - fwdZ * 1.9 + rightZ * spread * 0.3,
        -fwdX * (10 + Math.random() * 7) + rightX * spread,
        1.8 + Math.random() * 3.6,
        -fwdZ * (10 + Math.random() * 7) + rightZ * spread,
        0.95 + Math.random() * 0.85,
        0.52 + Math.random() * 0.28,
        i % 3 === 0
      );
    }
  }

  private emitWakeAndSpray(st: CraftPhysicsState, dt: number): void {
    const fwdX = Math.sin(st.yaw);
    const fwdZ = Math.cos(st.yaw);
    const rightX = Math.cos(st.yaw);
    const rightZ = -Math.sin(st.yaw);

    if (st.inWater && st.speed > 5) {
      const boosting = st.boostTimer > 0;
      const emitRate = boosting ? 72 : 45;
      // Rooster tail jet spray behind stern nozzle (extra dense when boosting)
      if (Math.random() < Math.min(0.98, dt * emitRate)) {
        const speedFrac = st.speed / 36;
        this.emitSpray(
          st.x - fwdX * 1.85 + (Math.random() - 0.5) * 0.35,
          st.y + 0.12,
          st.z - fwdZ * 1.85 + (Math.random() - 0.5) * 0.35,
          -fwdX * (4 + speedFrac * (boosting ? 9.5 : 6)) + (Math.random() - 0.5) * 2.2,
          (boosting ? 2.4 : 1.6) + speedFrac * 3.4 + Math.random() * 1.5,
          -fwdZ * (4 + speedFrac * (boosting ? 9.5 : 6)) + (Math.random() - 0.5) * 2.2,
          (boosting ? 0.85 : 0.55) + speedFrac * 0.8,
          0.45 + Math.random() * 0.25,
          false
        );

        // Dual V-wake foam ribbon along port & starboard chines
        for (const side of [-1, 1]) {
          this.emitSpray(
            st.x - fwdX * 1.1 + rightX * side * 0.75,
            st.y - 0.04,
            st.z - fwdZ * 1.1 + rightZ * side * 0.75,
            rightX * side * (1.8 + speedFrac * (boosting ? 3.4 : 2.4)),
            0.15,
            rightZ * side * (1.8 + speedFrac * (boosting ? 3.4 : 2.4)),
            (boosting ? 1.15 : 0.9) + speedFrac * 0.85,
            0.8,
            true
          );
        }
      }
    }

    // Heavy splash burst on landing from big air!
    if (st.splashIntensity > 0.35) {
      const burstCount = Math.floor(st.splashIntensity * 8);
      for (let i = 0; i < burstCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.5 + Math.random() * 5.5;
        this.emitSpray(
          st.x + Math.cos(ang) * 0.9,
          st.y + 0.1,
          st.z + Math.sin(ang) * 0.9,
          Math.cos(ang) * spd + st.vx * 0.25,
          2.6 + Math.random() * 4.2,
          Math.sin(ang) * spd + st.vz * 0.25,
          0.85 + Math.random() * 0.7,
          0.55 + Math.random() * 0.3,
          false
        );
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.particleMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      const life = p.age / p.maxAge;
      if (p.isWake) {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        const w = sampleGerstnerWater(p.x, p.z, this.waveClock, this.track.waves);
        p.y = w.height + 0.08;
        const s = p.scale * (1 + life * 1.4) * (1 - life);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.scale.set(s * 1.5, s * 0.22, s * 1.5);
      } else {
        p.vy -= 11.5 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const s = p.scale * (1 - life * 0.75);
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.scale.setScalar(Math.max(0.01, s));
      }
      _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix();
      this.particleMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
  }

  private updateDynamicObjects(dt: number): void {
    // 1. Snap ocean plane grid around local craft at fine-cell increments
    const cellSnap = this.isSoftwareGl ? 2.5 : OCEAN_FINE_CELL;
    const snapX = Math.round(this.localState.x / cellSnap) * cellSnap;
    const snapZ = Math.round(this.localState.z / cellSnap) * cellSnap;
    this.oceanMesh.position.set(snapX, 0, snapZ);
    this.waveUniforms.uTime.value = this.waveClock;
    if (this.skyTimeUniform) {
      this.skyTimeUniform.value = this.waveClock;
    }

    // 1b. Keep directional sun shadow frustum centered on the player
    this.sun.position.set(
      this.localState.x + this.sunOffset.x,
      this.sunOffset.y,
      this.localState.z + this.sunOffset.z
    );
    this.sun.target.position.set(this.localState.x, 0, this.localState.z);
    this.sun.target.updateMatrixWorld();

    // 1c. Animate crowds, boats, flags, blimp, gulls & lane booms
    const hype = this.phase === 'countdown' ? 1.0 : this.phase === 'finished' ? 1.3 : 0.35;
    this.decor?.update(this.waveClock, dt, this.localState.x, this.localState.z, hype);

    // 2. Float all big neon arrow buoys on live Gerstner waves with steady, glare-free visibility
    const nextIdx = this.localState.nextBuoyIndex;
    for (let i = 0; i < this.buoys.length; i++) {
      const b = this.buoys[i];
      const w = sampleGerstnerWater(b.x, b.z, this.waveClock, this.track.waves);
      b.group.position.y = w.height - 0.08;
      b.group.rotation.z = -w.slopeX * 0.45;
      b.group.rotation.x = w.slopeZ * 0.45;

      const ahead = !this.localState.finished ? i - nextIdx : -1;
      const showBeam = ahead === 0;
      b.beam.visible = showBeam;
      if (showBeam) {
        (b.beam.material as THREE.MeshBasicMaterial).opacity = 0.13;
      }

      if (ahead === 0) {
        b.arrowGroup.scale.setScalar(1.26);
        b.arrowGroup.position.y = 3.75 + Math.sin(this.waveClock * 1.4) * 0.2;
        if (!b.cleared) b.arrowMat.emissiveIntensity = 1.15;
      } else if (ahead === 1 || ahead === 2) {
        const sc = ahead === 1 ? 1.12 : 1.02;
        b.arrowGroup.scale.setScalar(sc);
        b.arrowGroup.position.y = 3.4 + Math.sin(this.waveClock * 1.2 - ahead * 0.9) * 0.14;
        if (!b.cleared) b.arrowMat.emissiveIntensity = ahead === 1 ? 0.92 : 0.8;
      } else {
        b.arrowGroup.scale.setScalar(0.95);
        b.arrowGroup.position.y = 3.15 + Math.sin(this.waveClock * 1.0 + i * 0.7) * 0.1;
        if (!b.cleared) b.arrowMat.emissiveIntensity = 0.68;
      }
    }

    // 3. Float ramps gently on live waves
    for (let i = 0; i < this.rampMeshes.length; i++) {
      const rm = this.rampMeshes[i];
      const w = sampleGerstnerWater(rm.x, rm.z, this.waveClock, this.track.waves);
      rm.mesh.position.y = w.height - 0.15;
    }

    // 4. Animate leaping dolphins in Dolphin Cove
    for (let i = 0; i < this.dolphins.length; i++) {
      const d = this.dolphins[i];
      const angle = this.waveClock * d.speed + d.phaseOffset;
      const dx = d.centerX + Math.cos(angle) * d.radius;
      const dz = d.centerZ + Math.sin(angle) * d.radius;
      const w = sampleGerstnerWater(dx, dz, this.waveClock, this.track.waves);
      const jumpWave = Math.sin(angle * 2.5);
      const jumpH = Math.max(-1.6, jumpWave * 4.2);
      d.group.position.set(dx, w.height + jumpH, dz);
      d.group.rotation.y = -angle;
      d.group.rotation.x = -Math.cos(angle * 2.5) * 0.65;
    }

    // 5. Smoothly interpolate remote multiplayer racers
    for (const rv of this.remoteRacers.values()) {
      rv.x = THREE.MathUtils.damp(rv.x, rv.targetX, 12, dt);
      rv.y = THREE.MathUtils.damp(rv.y, rv.targetY, 12, dt);
      rv.z = THREE.MathUtils.damp(rv.z, rv.targetZ, 12, dt);
      // Shortest-angle yaw damp
      let yawDiff = rv.targetYaw - rv.yaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      rv.yaw += yawDiff * Math.min(1, dt * 12);
      rv.pitch = THREE.MathUtils.damp(rv.pitch, rv.targetPitch, 10, dt);
      rv.roll = THREE.MathUtils.damp(rv.roll, rv.targetRoll, 10, dt);

      rv.rig.root.position.set(rv.x, rv.y, rv.z);
      rv.rig.root.rotation.order = 'YXZ';
      rv.rig.root.rotation.set(rv.pitch, rv.yaw, rv.roll);
    }

    // 6. Update Time Trial Ghost replay watercraft
    if (this.ghostRig && this.ghostSamples.length > 2 && this.phase === 'racing') {
      const tSec = this.raceElapsedMs / 1000;
      let idx = 0;
      while (idx < this.ghostSamples.length - 2 && this.ghostSamples[idx + 1].t < tSec) {
        idx++;
      }
      const a = this.ghostSamples[idx];
      const b = this.ghostSamples[idx + 1];
      const span = Math.max(0.001, b.t - a.t);
      const frac = Math.max(0, Math.min(1, (tSec - a.t) / span));
      this.ghostRig.root.position.set(
        THREE.MathUtils.lerp(a.x, b.x, frac),
        THREE.MathUtils.lerp(a.y, b.y, frac),
        THREE.MathUtils.lerp(a.z, b.z, frac)
      );
      this.ghostRig.root.rotation.order = 'YXZ';
      this.ghostRig.root.rotation.set(
        THREE.MathUtils.lerp(a.pitch, b.pitch, frac),
        THREE.MathUtils.lerp(a.yaw, b.yaw, frac),
        THREE.MathUtils.lerp(a.roll, b.roll, frac)
      );
    }
  }

  private snapCameraInitial(): void {
    const st = this.localState;
    this.camYaw = st.yaw;
    this.camBaseY = Math.max(0, st.y);
    this.camRoll = 0;
    this.camShake = 0;
    const fwdX = Math.sin(st.yaw);
    const fwdZ = Math.cos(st.yaw);
    this.camera.position.set(st.x - fwdX * 8.4, this.camBaseY + 3.65, st.z - fwdZ * 8.4);
    _camCurrentLook.set(st.x + fwdX * 10, this.camBaseY + 0.95, st.z + fwdZ * 10);
    this.camera.lookAt(_camCurrentLook);
  }

  private updateCamera(dt: number): void {
    const st = this.localState;
    const fwdX = Math.sin(st.yaw);
    const fwdZ = Math.cos(st.yaw);

    // Damped heading & vertical baseline so the camera glides over chop instead of bobbing
    let yawDiff = st.yaw - this.camYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.camYaw += yawDiff * (1 - Math.exp(-4.5 * dt));
    this.camBaseY = THREE.MathUtils.damp(this.camBaseY, Math.max(0, st.y), 3.0, dt);

    // Smooth single-stroke suspension dip on heavy wave/ramp landings (no high-frequency camera jitter)
    if (st.splashIntensity > 0.35) {
      this.camShake = Math.max(this.camShake, Math.min(0.4, st.splashIntensity * 0.32));
    }
    this.camShake = THREE.MathUtils.damp(this.camShake, 0, 7.5, dt);
    const landingDip = -this.camShake * 0.32;

    if (this.cameraMode === 'cockpit') {
      _camTargetPos.set(st.x + fwdX * 0.25, st.y + 1.55 + landingDip * 0.35, st.z + fwdZ * 0.25);
      _camLookAt.set(st.x + fwdX * 18, st.y + 1.15 - st.pitch * 6, st.z + fwdZ * 18);
      this.camera.position.lerp(_camTargetPos, 1 - Math.exp(-22 * dt));
      _camCurrentLook.lerp(_camLookAt, 1 - Math.exp(-18 * dt));
    } else {
      const camFwdX = Math.sin(this.camYaw);
      const camFwdZ = Math.cos(this.camYaw);
      const dist = this.cameraMode === 'action' ? 6.4 : 8.6;
      const height = this.cameraMode === 'action' ? 2.75 : 3.65;
      _camTargetPos.set(
        st.x - camFwdX * dist,
        Math.max(this.camBaseY + height + landingDip, 2.2),
        st.z - camFwdZ * dist
      );
      _camLookAt.set(
        st.x + fwdX * 11.5,
        this.camBaseY + 0.95 + (st.y - this.camBaseY) * 0.35,
        st.z + fwdZ * 11.5
      );

      const posAlpha = 1 - Math.exp(-9.5 * dt);
      const lookAlpha = 1 - Math.exp(-11.0 * dt);
      this.camera.position.lerp(_camTargetPos, posAlpha);
      _camCurrentLook.lerp(_camLookAt, lookAlpha);
    }

    this.camera.lookAt(_camCurrentLook);

    // Dynamic speed-reactive FOV widening with punchy Boost FOV kick & smooth banking roll
    const targetFov = 62 + Math.min(15, (st.speed / 44) * 12) + (st.boostTimer > 0 ? 8.5 : 0);
    const nextFov = THREE.MathUtils.damp(this.camera.fov, targetFov, st.boostTimer > 0 ? 7.5 : 5, dt);
    if (Math.abs(nextFov - this.camera.fov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.camRoll = THREE.MathUtils.damp(this.camRoll, -st.steerVisual * 0.06, 6.5, dt);
    this.camera.rotation.z += this.camRoll;
  }

  private computeStandings(): RaceFinishEntry[] {
    const all: {
      id: string;
      racerName: string;
      isLocal: boolean;
      isBot: boolean;
      craftHull: HullId;
      craftColor: string;
      progress: number;
      finished: boolean;
      finishTimeMs: number;
      bestLapMs: number;
      buoysCleared: number;
      stuntsLanded: number;
    }[] = [
      {
        id: this.localState.id,
        racerName: this.localState.racerName,
        isLocal: true,
        isBot: false,
        craftHull: this.localState.craft.hullId,
        craftColor: this.localState.craft.primaryColor,
        progress: this.localState.totalProgress,
        finished: this.localState.finished,
        finishTimeMs: this.localState.finishTimeMs,
        bestLapMs: this.localState.bestLapMs,
        buoysCleared: this.localState.buoysCleared,
        stuntsLanded: this.localState.stuntsLanded,
      },
    ];

    for (const bot of this.botStates) {
      all.push({
        id: bot.id,
        racerName: bot.racerName,
        isLocal: false,
        isBot: true,
        craftHull: bot.craft.hullId,
        craftColor: bot.craft.primaryColor,
        progress: bot.totalProgress,
        finished: bot.finished,
        finishTimeMs: bot.finishTimeMs,
        bestLapMs: bot.bestLapMs,
        buoysCleared: bot.buoysCleared,
        stuntsLanded: bot.stuntsLanded,
      });
    }

    for (const rv of this.remoteRacers.values()) {
      all.push({
        id: rv.id,
        racerName: rv.racerName,
        isLocal: false,
        isBot: false,
        craftHull: rv.craft.hullId,
        craftColor: rv.craft.primaryColor,
        progress: rv.progress,
        finished: rv.finished,
        finishTimeMs: rv.finishTimeMs,
        bestLapMs: rv.bestLapMs,
        buoysCleared: 0,
        stuntsLanded: 0,
      });
    }

    all.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });

    return all.map((entry, idx) => ({
      id: entry.id,
      racerName: entry.racerName,
      isLocal: entry.isLocal,
      isBot: entry.isBot,
      craftHull: entry.craftHull,
      craftColor: entry.craftColor,
      position: idx + 1,
      totalTimeMs: entry.finished ? entry.finishTimeMs : this.raceElapsedMs,
      bestLapMs: entry.bestLapMs,
      buoysCleared: entry.buoysCleared,
      stuntsLanded: entry.stuntsLanded,
      finished: entry.finished,
    }));
  }

  private emitFinish(): void {
    if (this.finishEmitted) return;
    this.finishEmitted = true;
    const standings = this.computeStandings();
    this.options.onFinish(standings, this.recordedGhost);
  }

  private emitTelemetry(nowMs: number): void {
    if (nowMs - this.lastTelemetryTs < 65 && this.phase !== 'finished') return;
    this.lastTelemetryTs = nowMs;

    const standings = this.computeStandings();
    const localStanding = standings.find((s) => s.isLocal);
    const st = this.localState;

    const nextBuoy =
      !this.isFreestyle && st.nextBuoyIndex < this.trackGeom.buoys.length
        ? this.trackGeom.buoys[st.nextBuoyIndex]
        : null;
    const nextBuoyDist = nextBuoy ? Math.hypot(nextBuoy.x - st.x, nextBuoy.z - st.z) : 0;

    // Detect wrong-way heading (disabled in open-water Freestyle mode)
    const proj = projectOntoTrack(st.x, st.z, this.trackGeom);
    const headingDot = Math.sin(st.yaw) * proj.dirX + Math.cos(st.yaw) * proj.dirZ;
    const wrongWay = !this.isFreestyle && this.phase === 'racing' && st.speed > 5 && headingDot < -0.45;

    const minimapRacers = [
      { id: st.id, x: st.x, z: st.z, isLocal: true, color: st.craft.primaryColor },
      ...this.botStates.map((b) => ({
        id: b.id,
        x: b.x,
        z: b.z,
        isLocal: false,
        color: b.craft.primaryColor,
      })),
      ...Array.from(this.remoteRacers.values()).map((r) => ({
        id: r.id,
        x: r.x,
        z: r.z,
        isLocal: false,
        color: r.craft.primaryColor,
      })),
    ];

    this.options.onTelemetry({
      phase: this.phase,
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      elapsedMs: this.raceElapsedMs,
      currentLapMs: Math.max(0, this.raceElapsedMs - st.lapStartTimeMs),
      bestLapMs: st.bestLapMs > 0 ? st.bestLapMs : null,
      splitDeltaMs: this.splitDeltaTimer > 0 ? this.splitDeltaMs : null,
      lap: st.lap,
      totalLaps: this.totalLaps,
      position: localStanding?.position ?? 1,
      totalRacers: standings.length,
      speedKnots: Math.round(st.speed * 1.94384),
      speedKmh: Math.round(st.speed * 3.6),
      turboLevel: st.turboLevel,
      boostActive: st.boostTimer > 0,
      airborne: !st.inWater && st.airTime > 0.12,
      airTimeMs: Math.round(st.airTime * 1000),
      bestAirTimeMs: this.bestAirTimeMs,
      stuntsLanded: st.stuntsLanded,
      freestyleScore: this.freestyleScore,
      freestyleCombo: this.freestyleCombo,
      buoyStreak: this.buoyStreak,
      stuntBanner: this.stuntBanner,
      buoyBanner: this.buoyBanner,
      nextBuoySide: nextBuoy ? nextBuoy.side : null,
      nextBuoyDist: Math.round(nextBuoyDist),
      nextBuoyIndex: st.nextBuoyIndex,
      wrongWay,
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      gamepadConnected: this.gamepadConnected,
      gamepadName: this.gamepadName,
      rapierActive: Boolean(this.rapierWorld),
      engineClass: this.engineClass,
      minimapRacers,
      results: standings,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastFrameTs) / 1000;
    this.lastFrameTs = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    // Poll controller Start/Camera buttons even while paused so Start can unpause seamlessly
    this.pollGamepadActions();

    if (!this.paused) {
      if (this.stuntBannerTimer > 0) {
        this.stuntBannerTimer -= dt;
        if (this.stuntBannerTimer <= 0) this.stuntBanner = null;
      }
      if (this.buoyBannerTimer > 0) {
        this.buoyBannerTimer -= dt;
        if (this.buoyBannerTimer <= 0) this.buoyBanner = null;
      }
      if (this.splitDeltaTimer > 0) {
        this.splitDeltaTimer -= dt;
        if (this.splitDeltaTimer <= 0) this.splitDeltaMs = null;
      }
      if (this.freestyleComboTimer > 0) {
        this.freestyleComboTimer -= dt;
        if (this.freestyleComboTimer <= 0) this.freestyleCombo = 0;
      }

      if (this.phase === 'countdown') {
        this.countdownTimer -= dt;
        const cInt = Math.ceil(this.countdownTimer);
        if (cInt < this.lastCountdownInt && cInt > 0) {
          this.lastCountdownInt = cInt;
          this.audio.playCountdown(false);
        }
        if (this.countdownTimer <= 0) {
          this.phase = 'racing';
          this.audio.playCountdown(true);
        }
      } else if (this.phase === 'racing') {
        this.raceElapsedMs += dt * 1000;
      }

      const raceActive = this.phase === 'racing' && !this.localState.finished;
      const localInput = raceActive
        ? this.readLocalInput(dt)
        : this.localState.finished
          ? computeBotInput(this.localState, this.trackGeom, this.track, this.engineClass)
          : { throttle: 0, brake: 0, steer: 0, pitchTrim: 0, boost: false, trick: false };

      // Precompute bot inputs once per frame, then integrate physics at up to 120 Hz
      const botInputs = this.botStates.map((bot) =>
        this.phase === 'countdown'
          ? { throttle: 0, brake: 0, steer: 0, pitchTrim: 0, boost: false, trick: false }
          : computeBotInput(bot, this.trackGeom, this.track, this.engineClass)
      );

      const subSteps = Math.max(1, Math.ceil(dt / (1 / 120)));
      const subDt = dt / subSteps;
      const canMove = this.phase !== 'countdown';
      let boostTriggered = false;
      let rampLaunched = false;
      let maxSplash = 0;
      let bumpImpact = 0;
      let stuntCompleted: string | null = null;
      let stuntPointsEarned = 0;
      const allCraft = [this.localState, ...this.botStates];
      const allInputs = [localInput, ...botInputs];

      for (let s = 0; s < subSteps; s++) {
        this.waveClock += subDt;

        if (!this.localState.inWater) {
          const curAirMs = Math.round(this.localState.airTime * 1000);
          if (curAirMs > this.bestAirTimeMs) this.bestAirTimeMs = curAirMs;
        }

        if (this.rapierWorld) {
          const stepped = this.rapierWorld.step(
            allCraft,
            allInputs,
            this.track,
            this.trackGeom.ramps,
            this.trackGeom.buoys,
            this.waveClock,
            subDt,
            canMove,
            this.engineClass,
            this.isFreestyle
          );
          const localStep = stepped.results[0];
          if (localStep.boostTriggered) boostTriggered = true;
          if (localStep.rampLaunched) rampLaunched = true;
          if (localStep.splash > maxSplash) maxSplash = localStep.splash;
          if (localStep.stuntCompleted) {
            stuntCompleted = localStep.stuntCompleted;
            stuntPointsEarned += localStep.stuntPoints;
          }
          if (stepped.localBumpImpact > bumpImpact) bumpImpact = stepped.localBumpImpact;
        } else {
          const localStep = stepCraftPhysics(
            this.localState,
            localInput,
            this.track,
            this.trackGeom.ramps,
            this.waveClock,
            subDt,
            canMove,
            this.engineClass,
            this.isFreestyle
          );
          if (localStep.boostTriggered) boostTriggered = true;
          if (localStep.rampLaunched) rampLaunched = true;
          if (localStep.splash > maxSplash) maxSplash = localStep.splash;
          if (localStep.stuntCompleted) {
            stuntCompleted = localStep.stuntCompleted;
            stuntPointsEarned += localStep.stuntPoints;
          }

          for (let bIdx = 0; bIdx < this.botStates.length; bIdx++) {
            stepCraftPhysics(
              this.botStates[bIdx],
              botInputs[bIdx],
              this.track,
              this.trackGeom.ramps,
              this.waveClock,
              subDt,
              canMove,
              this.engineClass,
              this.isFreestyle
            );
          }

          // Fallback craft-to-craft separation only while Rapier WASM initializes
          for (let i = 0; i < allCraft.length; i++) {
            for (let j = i + 1; j < allCraft.length; j++) {
              const a = allCraft[i];
              const b = allCraft[j];
              const dx = b.x - a.x;
              const dz = b.z - a.z;
              const dist = Math.hypot(dx, dz);
              const minSep = 2.45;
              if (dist > 0.001 && dist < minSep) {
                const nx = dx / dist;
                const nz = dz / dist;
                const overlap = (minSep - dist) * 0.5;
                a.x -= nx * overlap;
                a.z -= nz * overlap;
                b.x += nx * overlap;
                b.z += nz * overlap;
                const push = 2.5 / subSteps;
                a.vx -= nx * push;
                a.vz -= nz * push;
                b.vx += nx * push;
                b.vz += nz * push;
              }
            }
          }
        }
      }

      if (boostTriggered) {
        this.touchBoostLatchTimer = 0;
        this.audio.playBoost();
        this.emitBoostBurst(this.localState);
        this.triggerRumble(0.55, 0.35, 220);
      }
      if (rampLaunched) {
        this.audio.playRampLaunch();
        this.emitBoostBurst(this.localState);
        this.triggerRumble(0.45, 0.28, 160);
        this.stuntBanner = this.isFreestyle
          ? 'MEGA RAMP LAUNCH · TAP STUNT!'
          : 'RAMP LAUNCH · TAP SPACE FOR STUNT!';
        this.stuntBannerTimer = 1.45;
      }
      if (maxSplash > 0.45) {
        this.audio.playSplash(maxSplash);
        if (maxSplash > 0.55) {
          this.triggerRumble(Math.min(0.6, maxSplash * 0.5), 0.25, 130);
        }
      }
      if (bumpImpact > 0.25) {
        this.audio.playSplash(bumpImpact * 0.7);
        this.triggerRumble(bumpImpact * 0.45, 0.3, 100);
      }
      if (stuntCompleted) {
        this.touchBoostLatchTimer = 0;
        this.freestyleCombo += 1;
        this.freestyleComboTimer = 7.5;
        const awarded = Math.max(500, stuntPointsEarned) * this.freestyleCombo;
        this.freestyleScore += awarded;
        this.stuntBanner = this.isFreestyle
          ? `${stuntCompleted} · +${awarded.toLocaleString()} (${this.freestyleCombo}x)`
          : stuntCompleted;
        this.stuntBannerTimer = 2.0;
        this.audio.playBuoyPass(5);
        this.triggerRumble(0.4, 0.5, 160);
      }

      if (this.phase === 'racing') {
        this.evaluateBuoyAndLap(this.localState, true, dt);

        // Record ghost trail at 10Hz for Time Trial
        if (this.options.mode === 'time_trial') {
          const sec = this.raceElapsedMs / 1000;
          if (sec - this.lastGhostSampleSec >= 0.1 && this.recordedGhost.length < 2400) {
            this.lastGhostSampleSec = sec;
            this.recordedGhost.push({
              t: sec,
              x: this.localState.x,
              y: this.localState.y,
              z: this.localState.z,
              yaw: this.localState.yaw,
              pitch: this.localState.pitch,
              roll: this.localState.roll,
            });
          }
        }
      }

      this.syncRigToState(this.localRig, this.localState);
      this.emitWakeAndSpray(this.localState, dt);
      this.audio.updateCraft(
        this.localState.speed,
        this.localState.throttleVisual,
        this.localState.inWater,
        this.localState.boostTimer > 0
      );

      for (const bot of this.botStates) {
        if (this.phase === 'racing') {
          this.evaluateBuoyAndLap(bot, false, dt);
        }
        const rig = this.botRigs.get(bot.id);
        if (rig) this.syncRigToState(rig, bot);
        this.emitWakeAndSpray(bot, dt);
      }

      // Send live multiplayer packet at ~16Hz
      if (this.options.onSendNetworkState && now - this.lastNetworkSendTs >= 60) {
        this.lastNetworkSendTs = now;
        this.options.onSendNetworkState({
          id: this.localState.id,
          racerName: this.localState.racerName,
          craft: this.localState.craft,
          x: this.localState.x,
          y: this.localState.y,
          z: this.localState.z,
          yaw: this.localState.yaw,
          pitch: this.localState.pitch,
          roll: this.localState.roll,
          speed: this.localState.speed,
          lap: this.localState.lap,
          progress: this.localState.totalProgress,
          turboLevel: this.localState.turboLevel,
          finished: this.localState.finished,
          finishTimeMs: this.localState.finishTimeMs,
          bestLapMs: this.localState.bestLapMs,
        });
      }

      this.updateDynamicObjects(dt);
      this.updateParticles(dt);
      this.updateCamera(dt);
      this.emitTelemetry(now);
    }

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('gamepadconnected', this.onGamepadChange);
    window.removeEventListener('gamepaddisconnected', this.onGamepadChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);

    this.rapierWorld?.dispose();
    this.rapierWorld = null;
    this.audio.dispose();
    this.decor?.dispose();
    this.decor = null;
    this.composer?.dispose();
    this.composer = null;
    this.localRig?.dispose();
    this.ghostRig?.dispose();
    this.botRigs.forEach((r) => r.dispose());
    this.remoteRacers.forEach((r) => r.rig.dispose());

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.emissiveMap?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.alphaMap?.dispose();
          m.dispose();
        }
      }
    });
    this.scene.environment?.dispose();
    this.scene.environment = null;

    this.renderer.dispose();
    try {
      this.renderer.forceContextLoss();
    } catch {
      // Ignore if context is already lost
    }
    if (this.renderer.domElement.parentElement) {
      this.renderer.domElement.parentElement.removeChild(this.renderer.domElement);
    }
  }
}

// Keep unused import check satisfied
void _tempColor;
