import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { AudioEngine } from './audio';
import {
  computeHeadingDeg,
  createVehicleState,
  resolveObstacleCollision,
  stepVehiclePhysics,
  type VehicleState,
} from './physics';
import { TrafficSystem } from './trafficSystem';
import type {
  CameraMode,
  GameMode,
  GameSettings,
  GraphicsQuality,
  HudSnapshot,
  IndicatorState,
  RouteResult,
  TimeOfDay,
  VehicleSpec,
  WeatherMode,
} from './types';
import { getVehicleById } from './vehicles';
import { buildGuwahatiEnvironment, type BuiltGuwahatiWorld } from '../world/environmentBuilder';
import { resolveMedianCollision } from '../world/dividedRoadSystem';
import { getRoadNetwork, type GuwahatiRoadNetwork } from '../world/roadNetwork';
import { createPbrTextures, type PbrTextureSet } from '../world/pbrTextures';
import { createSkyDome, type SkySystem } from '../world/skySystem';
import { buildPlayableVehicleRig, disposeVehicleRig, type VehicleRig } from '../world/vehicleModels';

export interface TouchInputState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  horn: boolean;
}

interface EnvPreset {
  bg: number;
  skyZenith: number;
  skyHorizon: number;
  cloudCover: number;
  fog: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  sunPos: [number, number, number];
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  exposure: number;
  streetGlow: number;
  buildingGlow: number;
}

const TIME_PRESETS: Record<TimeOfDay, EnvPreset> = {
  sunrise: {
    bg: 0xe6b58f,
    skyZenith: 0x456b96,
    skyHorizon: 0xf0be91,
    cloudCover: 0.42,
    fog: 0xdfb18e,
    fogDensity: 0.00125,
    sunColor: 0xffc78a,
    sunIntensity: 1.85,
    sunPos: [280, 120, 220],
    hemiSky: 0xd0d8ee,
    hemiGround: 0x625042,
    hemiIntensity: 0.78,
    exposure: 1.08,
    streetGlow: 0.85,
    buildingGlow: 0.35,
  },
  morning: {
    bg: 0xbcd4e4,
    skyZenith: 0x3b72a8,
    skyHorizon: 0xcbe0ec,
    cloudCover: 0.38,
    fog: 0xc2d5e0,
    fogDensity: 0.00095,
    sunColor: 0xfff0d4,
    sunIntensity: 2.25,
    sunPos: [220, 260, 180],
    hemiSky: 0xbfdcf5,
    hemiGround: 0x5f6b4e,
    hemiIntensity: 0.88,
    exposure: 1.1,
    streetGlow: 0.12,
    buildingGlow: 0.04,
  },
  afternoon: {
    bg: 0x9ac4e2,
    skyZenith: 0x2c68a4,
    skyHorizon: 0xbad6eb,
    cloudCover: 0.32,
    fog: 0xadcfe5,
    fogDensity: 0.0008,
    sunColor: 0xfff7e6,
    sunIntensity: 2.45,
    sunPos: [140, 340, 110],
    hemiSky: 0x9fd0ff,
    hemiGround: 0x66734e,
    hemiIntensity: 0.9,
    exposure: 1.08,
    streetGlow: 0.0,
    buildingGlow: 0.0,
  },
  sunset: {
    bg: 0xd98f66,
    skyZenith: 0x2d3f6b,
    skyHorizon: 0xe8945e,
    cloudCover: 0.48,
    fog: 0xcc8c6b,
    fogDensity: 0.0012,
    sunColor: 0xffaa64,
    sunIntensity: 1.95,
    sunPos: [-290, 95, -180],
    hemiSky: 0x9a8fb8,
    hemiGround: 0x4f3e32,
    hemiIntensity: 0.72,
    exposure: 1.06,
    streetGlow: 1.4,
    buildingGlow: 0.72,
  },
  night: {
    bg: 0x0e1622,
    skyZenith: 0x050a14,
    skyHorizon: 0x162436,
    cloudCover: 0.25,
    fog: 0x111c2b,
    fogDensity: 0.00155,
    sunColor: 0x9bb8e8,
    sunIntensity: 0.65,
    sunPos: [-180, 240, -160],
    hemiSky: 0x2b3e5e,
    hemiGround: 0x1a1e1c,
    hemiIntensity: 0.62,
    exposure: 1.18,
    streetGlow: 2.8,
    buildingGlow: 1.45,
  },
};

export type ResolvedGraphicsTier = 'low' | 'medium' | 'high' | 'ultra';

export function resolveGraphicsTier(q: GraphicsQuality | string, isSoftwareGl: boolean): ResolvedGraphicsTier {
  if (q === 'performance') return 'low';
  if (q === 'low' || q === 'medium' || q === 'high' || q === 'ultra') return q;
  if (isSoftwareGl) return 'low';
  if (typeof window !== 'undefined') {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const isMobile = window.innerWidth < 768 || (nav.deviceMemory !== undefined && nav.deviceMemory <= 4);
    if (isMobile) return 'medium';
    if ((nav.hardwareConcurrency || 4) >= 8) return 'ultra';
  }
  return 'high';
}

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

export class GameEngine {
  public readonly isSoftwareGl: boolean;
  public readonly network: GuwahatiRoadNetwork;
  public mode: GameMode = 'title';
  public cameraMode: CameraMode = 'chase';
  public settings: GameSettings;
  public currentVehicleSpec: VehicleSpec;
  public currentPaintHex: string;
  public state: VehicleState;
  public headlightsOn = false;
  public indicators: IndicatorState = 'off';
  public activeRoute: RouteResult | null = null;

  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly textures: PbrTextureSet;
  private readonly sky: SkySystem;
  private readonly world: BuiltGuwahatiWorld;
  private readonly traffic: TrafficSystem;
  private readonly audio = new AudioEngine();
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
  private readonly sunDirVec = new THREE.Vector3();
  private vehicleRig: VehicleRig;

  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private readonly keys = new Set<string>();
  private readonly touchInput: TouchInputState = {
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    horn: false,
  };

  private orbitYaw = 0;
  private orbitPitch = 0.28;
  private orbitDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private readonly camPos = new THREE.Vector3();
  private readonly camTarget = new THREE.Vector3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();
  private camYaw = 0;
  private camRoll = 0;
  private camPitch = 0;

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private hudAccum = 0;
  private indTimer = 0;
  private indPhaseOn = false;
  private shakeTrauma = 0;
  private shakePhase = 0;
  private totalExploredKm = 0;

  private readonly handleResizeBound: () => void;
  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;
  private readonly handleBlurBound: () => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: () => void;

  constructor(
    container: HTMLElement,
    initialVehicleId: string,
    initialPaint: string | null,
    initialSettings: GameSettings,
    onHudUpdate: (snap: HudSnapshot) => void,
    initialExploredKm = 0,
  ) {
    this.container = container;
    this.network = getRoadNetwork();
    this.settings = { ...initialSettings };
    this.currentVehicleSpec = getVehicleById(initialVehicleId);
    this.currentPaintHex = initialPaint || this.currentVehicleSpec.defaultPaint;
    this.onHudUpdate = onHudUpdate;
    this.totalExploredKm = initialExploredKm;
    this.isSoftwareGl = detectSoftwareGl();

    // Scene & Renderer
    this.scene = new THREE.Scene();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    const tier = resolveGraphicsTier(this.settings.graphicsQuality, this.isSoftwareGl);
    const dpr = window.devicePixelRatio || 1;
    const targetRatio = this.isSoftwareGl
      ? 1
      : tier === 'low'
        ? 1.0
        : tier === 'medium'
          ? Math.min(dpr, 1.25)
          : tier === 'high'
            ? Math.min(dpr, 1.6)
            : Math.min(dpr, 2.0);
    this.renderer.setPixelRatio(targetRatio);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && tier !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Studio PMREM reflection environment for realistic car clearcoat & metal trim
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(60, width / Math.max(1, height), 0.25, 4200);

    // Warm/cool outdoor lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xbfdcf5, 0x5f6b4e, 0.8);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 2.0);
    this.sunLight.position.set(220, 260, 180);
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    const shadowSize = tier === 'ultra' || tier === 'high' ? 2048 : 1024;
    this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const sd = 85;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Atmospheric procedural sky dome with Rayleigh/Mie scattering & drifting clouds
    this.sky = createSkyDome();
    this.scene.add(this.sky.mesh);

    // Build high-resolution PBR procedural textures & real OpenStreetMap Guwahati 3D world
    this.textures = createPbrTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.world = buildGuwahatiEnvironment(this.network, this.textures);
    this.scene.add(this.world.root);

    // Spawn player vehicle at Beltola Chariali facing North toward Survey & Last Gate
    const spawn = this.network.getSpawnPoint('beltola-chariali');
    this.state = createVehicleState(spawn.x, spawn.y, spawn.z, spawn.yaw);
    this.vehicleRig = buildPlayableVehicleRig(
      this.currentVehicleSpec,
      this.currentPaintHex,
      this.textures.contactShadow,
      !this.isSoftwareGl,
      this.textures,
    );
    this.vehicleRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.vehicleRig.root.rotation.y = this.state.yaw;
    this.scene.add(this.vehicleRig.root);

    // Traffic simulation around spawn
    this.traffic = new TrafficSystem(this.network, this.textures.contactShadow);
    this.scene.add(this.traffic.group);
    this.traffic.initAround(this.state.x, this.state.z, this.settings.trafficDensity);

    // Pooled rain streaks geometry (zero-GC)
    const dropCount = 420;
    this.rainPositions = new Float32Array(dropCount * 6);
    for (let i = 0; i < dropCount; i++) {
      const rx = (Math.random() - 0.5) * 90;
      const ry = Math.random() * 40;
      const rz = (Math.random() - 0.5) * 90;
      const base = i * 6;
      this.rainPositions[base] = rx;
      this.rainPositions[base + 1] = ry;
      this.rainPositions[base + 2] = rz;
      this.rainPositions[base + 3] = rx - 0.12;
      this.rainPositions[base + 4] = ry - 1.75;
      this.rainPositions[base + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({ color: 0xd9e6f2, transparent: true, opacity: 0.68 });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Apply initial atmosphere
    this.applyEnvironment();

    // Snap camera immediately behind vehicle for first paint
    this.updateCamera(1, true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Input & Resize listeners
    this.handleResizeBound = this.handleResize.bind(this);
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
    this.handleKeyUpBound = this.handleKeyUp.bind(this);
    this.handleBlurBound = () => {
      this.keys.clear();
      this.touchInput.horn = false;
      this.audio.setHorn(false, this.currentVehicleSpec.category);
    };
    this.handlePointerDownBound = (e: PointerEvent) => {
      if (this.cameraMode !== 'orbit' || this.mode !== 'playing') return;
      this.orbitDragging = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    };
    this.handlePointerMoveBound = (e: PointerEvent) => {
      if (!this.orbitDragging) return;
      this.orbitYaw -= (e.clientX - this.lastPointerX) * 0.008;
      this.orbitPitch = Math.max(0.08, Math.min(1.05, this.orbitPitch + (e.clientY - this.lastPointerY) * 0.006));
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    };
    this.handlePointerUpBound = () => {
      this.orbitDragging = false;
    };

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
    document.addEventListener('visibilitychange', this.handleBlurBound);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDownBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);

    this.lastTimeMs = performance.now();
    this.emitHud();
    this.tick();
  }

  public setMode(mode: GameMode, fromUserGesture = false): void {
    this.mode = mode;
    document.body.dataset.state = mode;
    if (mode === 'playing') {
      if (fromUserGesture) this.audio.unlock();
      this.keys.clear();
      this.updateCamera(1, true);
    } else {
      this.keys.clear();
      this.audio.setHorn(false, this.currentVehicleSpec.category);
    }
    this.syncCabinVisibility();
    this.emitHud();
  }

  public applySettings(next: GameSettings): void {
    const prevDensity = this.settings.trafficDensity;
    this.settings = { ...next };
    this.audio.setMuted(next.muted);
    this.applyEnvironment();
    if (prevDensity !== next.trafficDensity) {
      this.traffic.initAround(this.state.x, this.state.z, next.trafficDensity);
    }
    const tier = resolveGraphicsTier(next.graphicsQuality, this.isSoftwareGl);
    if (!this.isSoftwareGl) {
      const dpr = window.devicePixelRatio || 1;
      const ratio =
        tier === 'low' ? 1.0 : tier === 'medium' ? Math.min(dpr, 1.25) : tier === 'high' ? Math.min(dpr, 1.6) : Math.min(dpr, 2.0);
      this.renderer.setPixelRatio(ratio);
      const wantShadow = tier !== 'low';
      this.renderer.shadowMap.enabled = wantShadow;
      this.sunLight.castShadow = wantShadow;
      const sz = tier === 'high' || tier === 'ultra' ? 2048 : 1024;
      if (this.sunLight.shadow.mapSize.x !== sz) {
        this.sunLight.shadow.mapSize.set(sz, sz);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
    }
    this.camera.far = tier === 'ultra' ? 4800 : 4200;
    this.camera.updateProjectionMatrix();
    this.emitHud();
  }

  public selectVehicle(vehicleId: string, paintHex?: string): void {
    const spec = getVehicleById(vehicleId);
    this.currentVehicleSpec = spec;
    this.currentPaintHex = paintHex || spec.defaultPaint;
    this.scene.remove(this.vehicleRig.root);
    disposeVehicleRig(this.vehicleRig);
    this.vehicleRig = buildPlayableVehicleRig(
      spec,
      this.currentPaintHex,
      this.textures.contactShadow,
      !this.isSoftwareGl,
      this.textures,
    );
    this.syncCabinVisibility();
    this.scene.add(this.vehicleRig.root);
    this.vehicleRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.vehicleRig.root.rotation.y = this.state.yaw;
    this.syncVehicleLights();
    this.emitHud();
  }

  private syncCabinVisibility(): void {
    const inCockpit = this.cameraMode === 'cockpit' && this.mode === 'playing';
    this.vehicleRig.exteriorCabinGroup.visible = !inCockpit;
    this.vehicleRig.interiorGroup.visible = inCockpit;
  }

  public setTouchInput(partial: Partial<TouchInputState>): void {
    Object.assign(this.touchInput, partial);
  }

  public cycleCamera(): void {
    this.cameraMode = this.cameraMode === 'chase' ? 'cockpit' : this.cameraMode === 'cockpit' ? 'orbit' : 'chase';
    if (this.cameraMode === 'orbit') {
      this.orbitYaw = 0;
      this.orbitPitch = 0.32;
    }
    this.syncCabinVisibility();
    this.emitHud();
  }

  public toggleHeadlights(): void {
    this.headlightsOn = !this.headlightsOn;
    this.syncVehicleLights();
    this.emitHud();
  }

  public setIndicators(ind: IndicatorState): void {
    this.indicators = this.indicators === ind ? 'off' : ind;
    this.indTimer = 0;
    this.indPhaseOn = this.indicators !== 'off';
    this.emitHud();
  }

  public cycleTimeOfDay(): void {
    const order: TimeOfDay[] = ['morning', 'afternoon', 'sunset', 'night', 'sunrise'];
    const idx = order.indexOf(this.settings.timeOfDay);
    this.settings.timeOfDay = order[(idx + 1) % order.length];
    if (this.settings.timeOfDay === 'night' || this.settings.timeOfDay === 'sunset') {
      this.headlightsOn = true;
    }
    this.applyEnvironment();
    this.emitHud();
  }

  public cycleWeather(): void {
    const order: WeatherMode[] = ['clear', 'fog', 'rain', 'monsoon'];
    const idx = order.indexOf(this.settings.weather);
    this.settings.weather = order[(idx + 1) % order.length];
    this.applyEnvironment();
    this.emitHud();
  }

  public shiftGear(delta: 1 | -1): void {
    if (this.settings.transmission !== 'manual') return;
    const maxG = this.currentVehicleSpec.gearRatios.length;
    this.state.gear = Math.max(-1, Math.min(maxG, this.state.gear + delta));
    this.emitHud();
  }

  public respawnAtLandmark(landmarkId: string): void {
    const sp = this.network.getSpawnPoint(landmarkId);
    this.state = createVehicleState(sp.x, sp.y, sp.z, sp.yaw);
    this.vehicleRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.vehicleRig.root.rotation.y = this.state.yaw;
    this.traffic.initAround(this.state.x, this.state.z, this.settings.trafficDensity);
    this.updateCamera(1, true);
    this.emitHud();
  }

  public resetVehicleOnRoad(): void {
    const match = this.network.findNearestRoad(this.state.x, this.state.z, 3);
    if (match) {
      const leftX = match.dirZ;
      const leftZ = -match.dirX;
      this.state.x = match.x + leftX * Math.min(2.2, match.road.w * 0.22);
      this.state.z = match.z + leftZ * Math.min(2.2, match.road.w * 0.22);
      this.state.y = match.y;
      this.state.yaw = Math.atan2(-match.dirX, -match.dirZ);
    }
    this.state.speed = 0;
    this.state.steerAngle = 0;
    this.state.throttleSmoothed = 0;
    this.state.brakeSmoothed = 0;
    this.state.steerInputSmoothed = 0;
    this.state.yawVel = 0;
    this.state.longAccelSmoothed = 0;
    this.state.latAccelSmoothed = 0;
    this.state.pitchVel = 0;
    this.state.rollVel = 0;
    this.state.verticalVel = 0;
    this.state.shiftTimer = 0;
    this.state.damageRatio = 0;
    this.state.fuelRatio = 1;
    this.state.pitch = 0;
    this.state.roll = 0;
    this.shakeTrauma = 0;
    this.updateCamera(1, true);
    this.emitHud();
  }

  public setRouteToLandmark(landmarkId: string | null): RouteResult | null {
    if (!landmarkId) {
      this.activeRoute = null;
      this.world.routeLineMesh.visible = false;
      this.world.routeBeacon.visible = false;
      this.emitHud();
      return null;
    }
    const landmark = this.network.landmarks.find((l) => l.id === landmarkId);
    if (!landmark) return null;
    const startNode = this.network.findNearestNode(this.state.x, this.state.z);
    const route = this.network.computeRoute(startNode, landmark);
    this.activeRoute = route;
    if (route && route.points.length >= 2) {
      const n = route.points.length;
      const halfRibbon = 1.35;
      const pos: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < n; i++) {
        const [cx, cz] = route.points[i];
        const y = (route.segmentElevations?.[i] ?? this.network.getRoadElevationAt(cx, cz)) + 0.35;
        let tx = 0;
        let tz = -1;
        if (i === 0) {
          tx = route.points[1][0] - cx;
          tz = route.points[1][1] - cz;
        } else if (i === n - 1) {
          tx = cx - route.points[i - 1][0];
          tz = cz - route.points[i - 1][1];
        } else {
          tx = route.points[i + 1][0] - route.points[i - 1][0];
          tz = route.points[i + 1][1] - route.points[i - 1][1];
        }
        const len = Math.hypot(tx, tz) || 1;
        const rx = -tz / len;
        const rz = tx / len;
        pos.push(cx - rx * halfRibbon, y, cz - rz * halfRibbon);
        pos.push(cx + rx * halfRibbon, y, cz + rz * halfRibbon);
        if (i > 0) {
          const v0 = (i - 1) * 2;
          idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
        }
      }
      this.world.routeLineMesh.geometry.dispose();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      this.world.routeLineMesh.geometry = geo;
      this.world.routeLineMesh.visible = true;
      this.world.routeBeacon.position.set(landmark.x, 13, landmark.z);
      this.world.routeBeacon.visible = true;
    }
    this.emitHud();
    return route;
  }

  private applyEnvironment(): void {
    const preset = TIME_PRESETS[this.settings.timeOfDay];
    const isFoggy = this.settings.weather === 'fog';
    const isRain = this.settings.weather === 'rain' || this.settings.weather === 'monsoon';

    const fogColor = isFoggy ? 0xbfc8cc : isRain ? 0x6f7c86 : preset.fog;
    const bgColor = isFoggy ? 0xbdc6cb : isRain ? (this.settings.timeOfDay === 'night' ? 0x0b1016 : 0x6a7782) : preset.bg;
    const fogDensity =
      this.settings.weather === 'fog'
        ? 0.0042
        : this.settings.weather === 'monsoon'
          ? 0.0028
          : this.settings.weather === 'rain'
            ? 0.0019
            : preset.fogDensity;

    this.scene.background = new THREE.Color(bgColor);
    this.scene.fog = new THREE.FogExp2(fogColor, fogDensity);

    this.sunLight.color.setHex(preset.sunColor);
    this.sunLight.intensity = isRain ? preset.sunIntensity * 0.55 : isFoggy ? preset.sunIntensity * 0.65 : preset.sunIntensity;
    this.sunLight.position.set(
      this.state.x + preset.sunPos[0],
      preset.sunPos[1],
      this.state.z + preset.sunPos[2],
    );
    this.sunLight.target.position.set(this.state.x, 0, this.state.z);
    this.hemiLight.color.setHex(preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;
    this.renderer.toneMappingExposure = preset.exposure;

    this.world.streetLightBulbMat.emissiveIntensity = preset.streetGlow;
    this.world.commercialBuildingMat.emissiveIntensity = preset.buildingGlow;

    // Wet asphalt darkening & specular shimmer in rain / monsoon (multiplies with roughnessMap on primary roads)
    const wetColor = this.settings.weather === 'monsoon' ? 0x6f7780 : this.settings.weather === 'rain' ? 0x9aa2aa : 0xffffff;
    for (const mat of this.world.roadMaterials) {
      mat.color.setHex(wetColor);
      mat.roughness = this.settings.weather === 'monsoon' ? 0.22 : this.settings.weather === 'rain' ? 0.42 : 0.96;
      mat.metalness = this.settings.weather === 'monsoon' ? 0.36 : this.settings.weather === 'rain' ? 0.18 : 0.04;
    }

    // Metallic clearcoat sky reflections adapt subtly by time of day
    this.vehicleRig.paintMat.envMapIntensity =
      this.settings.timeOfDay === 'night' ? 0.82 : isRain ? 0.98 : 1.28;

    this.sunDirVec.set(preset.sunPos[0], preset.sunPos[1], preset.sunPos[2]).normalize();
    this.sky.update(
      this.elapsedSec,
      this.state.x,
      this.state.z,
      isRain ? 0x455360 : isFoggy ? 0x9aa8b2 : preset.skyZenith,
      isRain ? 0x76838d : isFoggy ? 0xbfc8cc : preset.skyHorizon,
      this.sunDirVec,
      preset.sunColor,
      isRain ? 0.86 : isFoggy ? 0.68 : preset.cloudCover,
      this.settings.weather === 'monsoon' ? 0.92 : this.settings.weather === 'rain' ? 0.68 : isFoggy ? 0.42 : 0.05,
    );

    this.rainLines.visible = isRain;
    this.syncVehicleLights();
  }

  private syncVehicleLights(): void {
    const isDark = this.settings.timeOfDay === 'night' || this.settings.timeOfDay === 'sunset' || this.settings.weather === 'monsoon';
    const beamOn = this.headlightsOn || isDark;
    for (const m of this.vehicleRig.headlightMats) {
      m.emissiveIntensity = this.headlightsOn ? 2.6 : beamOn ? 1.5 : 0.35;
    }
    if (this.vehicleRig.headlightBeam) {
      this.vehicleRig.headlightBeam.intensity = this.headlightsOn ? (isDark ? 95 : 22) : isDark ? 45 : 0;
    }
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      if (this.mode === 'playing') e.preventDefault();
    }
    const isRepeat = e.repeat;
    this.keys.add(code);

    if (this.mode === 'playing' && !isRepeat) {
      if (code === 'KeyC') this.cycleCamera();
      else if (code === 'KeyL') this.toggleHeadlights();
      else if (code === 'KeyQ') this.setIndicators('left');
      else if (code === 'KeyE') this.setIndicators('right');
      else if (code === 'KeyR') this.resetVehicleOnRoad();
      else if (code === 'KeyX') this.shiftGear(1);
      else if (code === 'KeyZ') this.shiftGear(-1);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private readInput() {
    let throttle = this.touchInput.throttle;
    let brake = this.touchInput.brake;
    let steer = this.touchInput.steer;
    let handbrake = this.touchInput.handbrake;
    let horn = this.touchInput.horn;

    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle = Math.max(throttle, 1);
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) brake = Math.max(brake, 1);
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;
    if (this.keys.has('Space')) handbrake = true;
    if (this.keys.has('KeyH')) horn = true;

    // Optional Gamepad API support with rescaled deadzone & gentle center curve
    const pads = navigator.getGamepads?.();
    const pad = pads?.[0];
    if (pad) {
      const rtRaw = pad.buttons[7]?.value || 0;
      const ltRaw = pad.buttons[6]?.value || 0;
      if (rtRaw > 0.06) throttle = Math.max(throttle, (rtRaw - 0.06) / 0.94);
      if (ltRaw > 0.06) brake = Math.max(brake, (ltRaw - 0.06) / 0.94);
      const axRaw = pad.axes[0] || 0;
      const deadzone = 0.12;
      if (Math.abs(axRaw) > deadzone) {
        const norm = (Math.abs(axRaw) - deadzone) / (1 - deadzone);
        const curved = Math.sign(axRaw) * (0.6 * norm + 0.4 * norm * norm);
        steer -= curved;
      }
      if (pad.buttons[0]?.pressed) handbrake = true;
      if (pad.buttons[1]?.pressed) horn = true;
    }

    return {
      throttle: Math.min(1, throttle),
      brake: Math.min(1, brake),
      steer: Math.max(-1, Math.min(1, steer)),
      handbrake,
      horn,
    };
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 6);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 6);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
    this.lastTimeMs = now;
    const dt = Math.min(rawDt, 0.05);

    if (this.mode !== 'paused') {
      this.elapsedSec += dt;
      this.stepSimulation(dt);
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private stepSimulation(dt: number): void {
    // 1. Update live two-phase traffic signal bulbs
    for (let i = 0; i < this.world.signalMeshes.length; i++) {
      const sm = this.world.signalMeshes[i];
      const st = this.network.getSignalPhaseState(sm.index, this.elapsedSec, sm.phase);
      sm.redMat.color.setHex(st === 'red' ? 0xff4238 : 0x3a1010);
      sm.amberMat.color.setHex(st === 'amber' ? 0xffb72e : 0x3d2a08);
      sm.greenMat.color.setHex(st === 'green' ? 0x2de080 : 0x0f3b22);
    }

    // 2. Player physics (only when playing)
    if (this.mode === 'playing') {
      const input = this.readInput();
      const preferElevated = this.state.y > 1.8;
      const nearest = this.network.findNearestRoad(this.state.x, this.state.z, 2, preferElevated);
      const effW = nearest ? (this.network.getRoadClassification(nearest.roadIndex)?.effectiveWidth ?? nearest.road.w) : 0;
      const onRoad = Boolean(nearest && nearest.dist <= effW * 0.65);
      const targetGroundY = onRoad && nearest ? nearest.y : 0.0;

      const prevDist = this.state.distanceMeters;
      this.state = stepVehiclePhysics(this.state, this.currentVehicleSpec, input, dt, {
        transmission: this.settings.transmission,
        weather: this.settings.weather,
        onRoad,
        targetGroundY,
      });
      this.totalExploredKm += (this.state.distanceMeters - prevDist) / 1000;

      // Building collisions
      const vehR = this.currentVehicleSpec.width * 0.55;
      for (let i = 0; i < this.world.colliders.length; i++) {
        const c = this.world.colliders[i];
        if (Math.abs(c.x - this.state.x) > 36 || Math.abs(c.z - this.state.z) > 36) continue;
        if (resolveObstacleCollision(this.state, vehR, c.x, c.z, c.r)) {
          if (this.state.collidedSpeedDrop > 2.8) {
            this.shakeTrauma = Math.min(0.65, this.shakeTrauma + Math.min(0.38, this.state.collidedSpeedDrop * 0.03));
            this.audio.playImpact(this.state.collidedSpeedDrop / 20);
          }
        }
      }

      // Physical central road divider collisions (never lets player drive across solid medians!)
      const medianHit = resolveMedianCollision(this.state, vehR, this.network.medianIndex);
      if (medianHit.hit && medianHit.scrapeSpeed > 2.2) {
        this.shakeTrauma = Math.min(0.55, this.shakeTrauma + Math.min(0.28, medianHit.scrapeSpeed * 0.026));
        this.audio.playImpact(medianHit.scrapeSpeed / 22);
      }

      // Traffic collisions
      const checkRad = this.currentVehicleSpec.category === 'bus' ? 14 : this.currentVehicleSpec.category === 'truck' ? 12 : 10;
      for (let i = 0; i < this.traffic.agents.length; i++) {
        const a = this.traffic.agents[i];
        if (Math.abs(a.x - this.state.x) > checkRad || Math.abs(a.z - this.state.z) > checkRad) continue;
        if (resolveObstacleCollision(this.state, vehR, a.x, a.z, a.radius)) {
          a.curSpeed = 0;
          if (this.state.collidedSpeedDrop > 1.8) {
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
            this.audio.playImpact(this.state.collidedSpeedDrop / 16);
          }
        }
      }

      this.audio.setHorn(input.horn, this.currentVehicleSpec.category);
      this.audio.update(
        true,
        this.currentVehicleSpec.category,
        this.state.rpmRatio,
        Math.abs(this.state.speed) * 3.6,
        this.settings.weather,
        this.currentVehicleSpec.fuelType,
      );

      // Move sun shadow frustum smoothly with player
      const preset = TIME_PRESETS[this.settings.timeOfDay];
      this.sunLight.position.set(this.state.x + preset.sunPos[0] * 0.35, preset.sunPos[1] * 0.5, this.state.z + preset.sunPos[2] * 0.35);
      this.sunLight.target.position.set(this.state.x, 0, this.state.z);
    } else {
      this.audio.update(false, this.currentVehicleSpec.category, 0, 0, this.settings.weather, this.currentVehicleSpec.fuelType);
    }

    // 3. Apply player vehicle transform, wheel spin, steering & lights
    this.vehicleRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.vehicleRig.root.rotation.y = this.state.yaw;
    this.vehicleRig.bodyGroup.rotation.x = this.state.pitch;
    this.vehicleRig.bodyGroup.rotation.z = this.state.roll;
    for (const w of this.vehicleRig.wheelMeshes) w.rotation.x = -this.state.wheelSpin;
    for (const p of this.vehicleRig.frontSteerPivots) p.rotation.y = this.state.steerAngle;
    if (this.vehicleRig.steeringWheelPivot) {
      if (this.currentVehicleSpec.category === 'motorcycle' || this.currentVehicleSpec.category === 'auto') {
        this.vehicleRig.steeringWheelPivot.rotation.y = this.state.steerAngle * 0.9;
      } else {
        this.vehicleRig.steeringWheelPivot.rotation.z = this.state.steerAngle * 2.2;
      }
    }
    for (const bm of this.vehicleRig.brakeLightMats) {
      bm.emissiveIntensity = this.state.braking ? 2.4 : 0.2;
    }

    // Indicator blink
    if (this.indicators !== 'off') {
      this.indTimer += dt;
      if (this.indTimer >= 0.42) {
        this.indTimer = 0;
        this.indPhaseOn = !this.indPhaseOn;
        if (this.mode === 'playing') this.audio.playIndicatorTick(this.indPhaseOn);
      }
    } else {
      this.indPhaseOn = false;
    }
    const leftOn = this.indPhaseOn && (this.indicators === 'left' || this.indicators === 'hazard');
    const rightOn = this.indPhaseOn && (this.indicators === 'right' || this.indicators === 'hazard');
    for (const m of this.vehicleRig.leftIndMats) m.emissiveIntensity = leftOn ? 2.4 : 0;
    for (const m of this.vehicleRig.rightIndMats) m.emissiveIntensity = rightOn ? 2.4 : 0;

    // 4. Advance ambient traffic
    this.traffic.update(dt, this.elapsedSec, this.state.x, this.state.z, Math.abs(this.state.speed), this.settings.trafficDensity);

    // 5. Update rain streaks around player
    if (this.rainLines.visible) {
      const speedDrop = this.settings.weather === 'monsoon' ? 32 : 22;
      const arr = this.rainPositions;
      const px = this.state.x;
      const pz = this.state.z;
      for (let i = 0; i < arr.length; i += 6) {
        arr[i + 1] -= speedDrop * dt;
        arr[i + 4] -= speedDrop * dt;
        if (arr[i + 1] < 0) {
          const rx = (Math.random() - 0.5) * 90;
          const ry = 28 + Math.random() * 14;
          const rz = (Math.random() - 0.5) * 90;
          arr[i] = rx;
          arr[i + 1] = ry;
          arr[i + 2] = rz;
          arr[i + 3] = rx - 0.14;
          arr[i + 4] = ry - (this.settings.weather === 'monsoon' ? 2.4 : 1.7);
          arr[i + 5] = rz;
        }
      }
      this.rainLines.position.set(px, 0, pz);
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // 6. Camera choreography (calm decay, low-frequency impact jolt)
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.8);
    if (this.shakeTrauma > 0.001) this.shakePhase += dt * 28;
    this.updateCamera(dt, false);

    // 7. Flowing Brahmaputra river ripples, drifting atmospheric sky dome & route beacon rotation
    if (this.world.riverWaterNormal) {
      this.world.riverWaterNormal.offset.x += dt * 0.022;
      this.world.riverWaterNormal.offset.y += dt * 0.005;
    }
    const envPreset = TIME_PRESETS[this.settings.timeOfDay];
    const isRainNow = this.settings.weather === 'rain' || this.settings.weather === 'monsoon';
    const isFogNow = this.settings.weather === 'fog';
    this.sunDirVec.set(envPreset.sunPos[0], envPreset.sunPos[1], envPreset.sunPos[2]).normalize();
    this.sky.update(
      this.elapsedSec,
      this.state.x,
      this.state.z,
      isRainNow ? 0x455360 : isFogNow ? 0x9aa8b2 : envPreset.skyZenith,
      isRainNow ? 0x76838d : isFogNow ? 0xbfc8cc : envPreset.skyHorizon,
      this.sunDirVec,
      envPreset.sunColor,
      isRainNow ? 0.86 : isFogNow ? 0.68 : envPreset.cloudCover,
      this.settings.weather === 'monsoon' ? 0.92 : this.settings.weather === 'rain' ? 0.68 : isFogNow ? 0.42 : 0.05,
    );
    if (this.world.routeBeacon.visible) {
      this.world.routeBeacon.rotation.y += dt * 1.1;
    }

    // 8. Throttled HUD updates (~10Hz)
    this.hudAccum += dt;
    if (this.hudAccum >= 0.1) {
      this.hudAccum = 0;
      this.emitHud();
    }
  }

  private updateCamera(dt: number, snap: boolean): void {
    const fwdX = -Math.sin(this.state.yaw);
    const fwdZ = -Math.cos(this.state.yaw);
    const dampPos = snap ? 1 : 1 - Math.exp(-8.5 * dt);
    const dampTarget = snap ? 1 : 1 - Math.exp(-10.5 * dt);
    // Shortest-angle wrap-safe yaw follow prevents jumps when crossing ±PI
    const wrapDelta = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

    if (this.mode === 'title') {
      // Frame the hero vehicle & Beltola College Road clearly on the right 2/3 of the screen,
      // staying inside the open road corridor so buildings never occlude the camera.
      const sway = Math.sin(this.elapsedSec * 0.22) * 1.4;
      const rightX = -fwdZ;
      const rightZ = fwdX;
      const cat = this.currentVehicleSpec.category;
      const titleBack = cat === 'bus' ? 17.5 : cat === 'truck' ? 12.8 : 10.5;
      const titleH = cat === 'bus' ? 5.2 : cat === 'truck' ? 4.1 : 3.45;
      this.tmpVec.set(
        this.state.x - fwdX * titleBack - rightX * (1.8 + sway * 0.3),
        this.state.y + titleH + Math.sin(this.elapsedSec * 0.3) * 0.25,
        this.state.z - fwdZ * titleBack - rightZ * (1.8 + sway * 0.3),
      );
      this.tmpLook.set(
        this.state.x + fwdX * 22 - rightX * 3.8,
        this.state.y + (cat === 'bus' ? 2.1 : 1.5),
        this.state.z + fwdZ * 22 - rightZ * 3.8,
      );
      this.camYaw = this.state.yaw;
      this.camera.position.lerp(this.tmpVec, snap ? 1 : 1 - Math.exp(-3.0 * dt));
      this.camera.lookAt(this.tmpLook);
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const [ox, oy, oz] = this.currentVehicleSpec.cockpitEyeOffset;
      const cosY = Math.cos(this.state.yaw);
      const sinY = Math.sin(this.state.yaw);
      const isBike = this.currentVehicleSpec.category === 'motorcycle';
      const eyeDamp = snap ? 1 : 1 - Math.exp(-10 * dt);
      // Smoothly stabilized horizon — eliminates jittery pitch amplification & harsh shake inside cabin
      this.camPitch += (this.state.pitch * 0.85 - this.camPitch) * eyeDamp;
      this.camRoll += ((isBike ? this.state.roll * 0.35 : this.state.roll * 0.12) - this.camRoll) * eyeDamp;
      const shakeJolt = this.shakeTrauma * this.shakeTrauma * 0.045;
      this.camera.position.set(
        this.state.x + ox * cosY + oz * sinY,
        this.state.y + oy + (shakeJolt ? Math.sin(this.shakePhase) * shakeJolt : 0),
        this.state.z - ox * sinY + oz * cosY,
      );
      const lookDrop = this.currentVehicleSpec.category === 'bus' ? 1.1 : this.currentVehicleSpec.category === 'truck' ? 0.95 : 0.78;
      this.tmpLook.set(
        this.camera.position.x + fwdX * 38,
        this.camera.position.y - lookDrop + this.camPitch * 1.6,
        this.camera.position.z + fwdZ * 38,
      );
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.tmpLook);
      this.camera.rotation.z += this.camRoll;
      this.camYaw = this.state.yaw;
      if (Math.abs(this.camera.fov - 60) > 0.1) {
        this.camera.fov += (60 - this.camera.fov) * (snap ? 1 : 1 - Math.exp(-4.5 * dt));
        this.camera.updateProjectionMatrix();
      }
    } else if (this.cameraMode === 'orbit') {
      const ang = this.state.yaw + this.orbitYaw;
      const cat = this.currentVehicleSpec.category;
      const style = this.currentVehicleSpec.bodyStyle;
      const isHeavyTruck = style === 'heavy_truck';
      const dist = cat === 'motorcycle' ? 6.2 : cat === 'auto' ? 6.8 : cat === 'bus' ? 16.5 : isHeavyTruck ? 14.8 : cat === 'truck' ? 11.4 : 9.0;
      const lookY = cat === 'bus' ? 2.0 : isHeavyTruck ? 1.9 : cat === 'truck' ? 1.5 : 1.3;
      this.tmpVec.set(
        this.state.x + Math.sin(ang) * Math.cos(this.orbitPitch) * dist,
        this.state.y + (cat === 'bus' || isHeavyTruck ? 2.7 : 1.8) + Math.sin(this.orbitPitch) * dist,
        this.state.z + Math.cos(ang) * Math.cos(this.orbitPitch) * dist,
      );
      this.camPos.lerp(this.tmpVec, dampPos);
      this.tmpLook.set(this.state.x, this.state.y + lookY, this.state.z);
      this.camTarget.lerp(this.tmpLook, dampTarget);
      this.camera.up.set(0, 1, 0);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);
      this.camYaw = this.state.yaw;
    } else {
      // Smooth Arcing Third-Person Chase Camera (lags yaw smoothly so turns feel fluid, never snaps or cuts chord)
      const cat = this.currentVehicleSpec.category;
      const style = this.currentVehicleSpec.bodyStyle;
      const isHeavyTruck = style === 'heavy_truck';
      const isCoach = style === 'intercity_coach';
      const speedAbs = Math.abs(this.state.speed);
      const speedFactor = Math.min(1, speedAbs / 32);

      const baseBack = cat === 'motorcycle' ? 5.5 : cat === 'auto' ? 6.1 : isCoach ? 15.6 : cat === 'bus' ? 14.2 : isHeavyTruck ? 13.6 : cat === 'truck' ? 9.6 : 7.6;
      const backDist = baseBack + speedFactor * (cat === 'bus' || isHeavyTruck ? 1.6 : 1.15);
      const height = cat === 'motorcycle' ? 2.45 : cat === 'auto' ? 2.8 : isCoach ? 5.5 : cat === 'bus' ? 5.0 : isHeavyTruck ? 5.2 : cat === 'truck' ? 3.85 : 3.15;
      const lookY = isCoach ? 2.15 : cat === 'bus' ? 1.9 : isHeavyTruck ? 2.0 : cat === 'truck' ? 1.5 : 1.25;

      // Smoothly trail vehicle heading; slower in reverse so backing up stays readable
      const yawRate = this.state.speed < -0.5 ? 2.8 : cat === 'bus' || isHeavyTruck ? 4.4 : 5.8 + speedFactor * 1.4;
      const yawDamp = snap ? 1 : 1 - Math.exp(-yawRate * dt);
      this.camYaw += wrapDelta(this.camYaw, this.state.yaw) * yawDamp;

      const camFwdX = -Math.sin(this.camYaw);
      const camFwdZ = -Math.cos(this.camYaw);

      this.tmpVec.set(
        this.state.x - camFwdX * backDist,
        this.state.y + height,
        this.state.z - camFwdZ * backDist,
      );
      if (snap) {
        this.camPos.copy(this.tmpVec);
      } else {
        // Horizontal tracks crisply along arc while vertical glides smoothly over bridge/road transitions
        this.camPos.x += (this.tmpVec.x - this.camPos.x) * (1 - Math.exp(-12 * dt));
        this.camPos.z += (this.tmpVec.z - this.camPos.z) * (1 - Math.exp(-12 * dt));
        this.camPos.y += (this.tmpVec.y - this.camPos.y) * (1 - Math.exp(-6.5 * dt));
      }

      const lookAhead = 8 + speedFactor * 4.5;
      this.tmpLook.set(
        this.state.x + camFwdX * lookAhead,
        this.state.y + lookY,
        this.state.z + camFwdZ * lookAhead,
      );
      this.camTarget.lerp(this.tmpLook, dampTarget);

      // Soft low-frequency sinusoidal bump on hard impacts only (no harsh random buzz!)
      const shake = this.shakeTrauma * this.shakeTrauma * 0.16;
      this.camera.up.set(0, 1, 0);
      this.camera.position.set(
        this.camPos.x + (shake ? Math.sin(this.shakePhase * 1.15) * shake : 0),
        this.camPos.y + (shake ? Math.cos(this.shakePhase * 0.9) * shake * 0.65 : 0),
        this.camPos.z,
      );
      this.camera.lookAt(this.camTarget);

      const targetFov = 56 + Math.min(8.5, speedAbs * 0.22);
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov += (targetFov - this.camera.fov) * (snap ? 1 : 1 - Math.exp(-3.2 * dt));
        this.camera.updateProjectionMatrix();
      }
    }
  }

  private emitHud(): void {
    const nearest = this.network.findNearestRoad(this.state.x, this.state.z, 2, this.state.y > 1.8);
    const lmInfo = this.network.getNearestLandmark(this.state.x, this.state.z);
    const ll = this.network.worldToLatLon(this.state.x, this.state.z);

    let signalAlert: 'red' | 'amber' | 'green' | null = null;
    const signals = this.network.getSignals();
    const fwdX = -Math.sin(this.state.yaw);
    const fwdZ = -Math.cos(this.state.yaw);
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      if (Math.hypot(s.x - this.state.x, s.z - this.state.z) < 42) {
        signalAlert = this.network.getSignalStateForApproach(i, this.elapsedSec, fwdX, fwdZ);
        break;
      }
    }

    let activeRouteInfo: HudSnapshot['activeRoute'] = null;
    if (this.activeRoute) {
      const rem = this.network.computeRemainingRouteDistance(this.state.x, this.state.z, this.activeRoute);
      if (rem < 28) {
        this.activeRoute = null;
        this.world.routeLineMesh.visible = false;
        this.world.routeBeacon.visible = false;
      } else {
        activeRouteInfo = {
          destinationName: this.activeRoute.destinationName,
          remainingMeters: rem,
        };
      }
    }

    const wrongWay =
      Boolean(
        nearest &&
        nearest.road.ow === 1 &&
        nearest.dist <= (this.network.getRoadClassification(nearest.roadIndex)?.effectiveWidth ?? nearest.road.w) * 0.62 &&
        Math.abs(this.state.speed) > 1.8 &&
        fwdX * nearest.dirX + fwdZ * nearest.dirZ < -0.5,
      );

    this.onHudUpdate({
      speedKmh: Math.round(Math.abs(this.state.speed) * 3.6),
      rpmRatio: this.state.rpmRatio,
      gear: this.state.gear,
      fuelRatio: this.state.fuelRatio,
      damageRatio: this.state.damageRatio,
      headingDeg: computeHeadingDeg(this.state.yaw),
      x: this.state.x,
      z: this.state.z,
      lat: ll.lat,
      lon: ll.lon,
      currentRoad: this.network.getReadableRoadName(nearest),
      currentArea: lmInfo.landmark.area,
      nearestLandmark: lmInfo.landmark.name,
      headlightsOn: this.headlightsOn,
      braking: this.state.braking,
      indicators: this.indicators,
      cameraMode: this.cameraMode,
      timeOfDay: this.settings.timeOfDay,
      weather: this.settings.weather,
      distanceTraveledKm: this.totalExploredKm,
      activeRoute: activeRouteInfo,
      minimapTraffic: this.traffic.agents.slice(0, 32).map((a) => ({ x: a.x, z: a.z, kind: a.kind })),
      signalAlert,
      wrongWay,
    });
  }

  public teleportTo(x: number, z: number, yaw: number, y?: number): void {
    const groundY = y !== undefined ? y : this.network.getRoadElevationAt(x, z);
    this.state = createVehicleState(x, groundY, z, yaw);
    this.traffic.initAround(x, z, this.settings.trafficDensity);
    this.updateCamera(0.016, true);
    this.emitHud();
  }

  public teleportToSpot(spot: string): boolean {
    const s = spot.toLowerCase();
    // Helper to place vehicle on a road segment midpoint in its legal LHT outer/inner lane
    const jumpOnRoad = (rIdx: number, segRatio = 0.5, laneIdx = 0, useBridgeElev = false): boolean => {
      const road = this.network.roads[rIdx];
      if (!road || road.n.length < 2) return false;
      const segIdx = Math.min(road.n.length - 2, Math.max(0, Math.floor((road.n.length - 1) * segRatio)));
      const [ax, az] = this.network.nodes[road.n[segIdx]];
      const [bx, bz] = this.network.nodes[road.n[segIdx + 1]];
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const dx = (bx - ax) / len;
      const dz = (bz - az) / len;
      const leftX = dz;
      const leftZ = -dx;
      const lanes = this.network.getLaneOffsetsForRoad(rIdx);
      const off = lanes[Math.min(lanes.length - 1, laneIdx)];
      const mx = (ax + bx) * 0.5 + leftX * off;
      const mz = (az + bz) * 0.5 + leftZ * off;
      const prog = this.network.getRoadProgress(rIdx, segIdx, 0.5);
      const y = useBridgeElev
        ? 0.06 + (road.ly >= 2 ? 6.6 : 5.4) * Math.pow(Math.sin(prog * Math.PI), 0.72)
        : 0.06;
      const yaw = Math.atan2(-dx, -dz);
      this.teleportTo(mx, mz, yaw, y);
      return true;
    };

    if (s === 'gs-road') {
      const idx = this.network.roads.findIndex(
        (r, i) => /G\.S\. Road/i.test(r.name) && this.network.getRoadClassification(i).layout === 'dual_oneway' && r.n.length >= 10,
      );
      if (idx >= 0) return jumpOnRoad(idx, 0.45, 0, false);
    }
    if (s === 'gs-road-median') {
      // Positioned right beside a landscaped G.S. Road central divider so kerbs, turf, reflectors & BOTH carriageways fill the frame
      const m = this.network.medians.find((seg) => {
        const r = this.network.roads[seg.roadIndex];
        return r && /G\.S\. Road/i.test(r.name) && seg.style === 'landscaped' && seg.len >= 22;
      });
      if (m) {
        const leftX = m.dirZ;
        const leftZ = -m.dirX;
        const mx = (m.ax + m.bx) * 0.5 + leftX * (m.width * 0.5 + 2.1);
        const mz = (m.az + m.bz) * 0.5 + leftZ * (m.width * 0.5 + 2.1);
        this.teleportTo(mx, mz, Math.atan2(-m.dirX, -m.dirZ), 0.06);
        return true;
      }
    }
    if (s === 'zoo-road') {
      const idx = this.network.roads.findIndex(
        (r, i) => /Radha Gobinda Baruah/i.test(r.name) && this.network.getRoadClassification(i).layout === 'dual_oneway' && r.n.length >= 8,
      );
      if (idx >= 0) return jumpOnRoad(idx, 0.45, 0, false);
    }
    if (s === 'flyover') {
      const idx = this.network.roads.findIndex(
        (r, i) =>
          r.br === 1 &&
          /Kalaguru|Sixmile|Basistha Chariali|Khanapara|Supermarket/i.test(r.name) &&
          this.network.getRoadClassification(i).layout === 'dual_oneway' &&
          r.n.length >= 4,
      );
      if (idx >= 0) return jumpOnRoad(idx, 0.42, 0, true);
    }
    if (s === 'junction') {
      // Pick an open-sky signalized junction (no elevated bridge deck within 60m)
      // and spawn on an actual incoming ground divided carriageway lane facing the junction.
      const sigs = this.network.getSignals();
      for (const sig of sigs) {
        const hasOverheadBridge = this.network.segments.some(
          (seg) =>
            (seg.yA > 1.2 || seg.yB > 1.2) &&
            Math.hypot((seg.ax + seg.bx) * 0.5 - sig.x, (seg.az + seg.bz) * 0.5 - sig.z) < 65,
        );
        if (hasOverheadBridge) continue;

        const incomingSeg = this.network.segments.find((seg) => {
          const road = this.network.roads[seg.roadIndex];
          if (!road || road.br === 1 || road.ly > 0) return false;
          const cls = this.network.getRoadClassification(seg.roadIndex);
          if (cls.layout !== 'dual_oneway' && cls.layout !== 'divided_4lane') return false;
          if (road.n[seg.segIndex + 1] !== sig.node) return false;
          return Math.hypot(seg.bx - seg.ax, seg.bz - seg.az) >= 16;
        });

        if (incomingSeg) {
          const dx = incomingSeg.bx - incomingSeg.ax;
          const dz = incomingSeg.bz - incomingSeg.az;
          const len = Math.hypot(dx, dz) || 1;
          const dirX = dx / len;
          const dirZ = dz / len;
          const leftX = dirZ;
          const leftZ = -dirX;
          const lanes = this.network.getLaneOffsetsForRoad(incomingSeg.roadIndex);
          const distBack = Math.min(len - 4, Math.max(18, len * 0.55));
          const x = incomingSeg.bx - dirX * distBack + leftX * lanes[0];
          const z = incomingSeg.bz - dirZ * distBack + leftZ * lanes[0];
          this.teleportTo(x, z, Math.atan2(-dirX, -dirZ), 0.06);
          return true;
        }
      }
    }
    const lm = this.network.landmarks.find((l) => l.id === s);
    if (lm) {
      const sp = this.network.getSpawnPoint(lm.id);
      this.teleportTo(sp.x, sp.z, sp.yaw, sp.y);
      return true;
    }
    return false;
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleBlurBound);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDownBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    this.audio.dispose();
    disposeVehicleRig(this.vehicleRig);
    this.sky.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
