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
  HudSnapshot,
  IndicatorState,
  RouteResult,
  TimeOfDay,
  VehicleSpec,
  WeatherMode,
} from './types';
import { getVehicleById } from './vehicles';
import { buildGuwahatiEnvironment, type BuiltGuwahatiWorld } from '../world/environmentBuilder';
import { getRoadNetwork, type GuwahatiRoadNetwork } from '../world/roadNetwork';
import { createProceduralTextures, type ProceduralTexturePack } from '../world/textures';
import { buildPlayableVehicleRig, type VehicleRig } from '../world/vehicleModels';

export interface TouchInputState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  horn: boolean;
}

interface EnvPreset {
  bg: number;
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
    fog: 0xdfb18e,
    fogDensity: 0.00145,
    sunColor: 0xffc78a,
    sunIntensity: 1.75,
    sunPos: [280, 120, 220],
    hemiSky: 0xd0d8ee,
    hemiGround: 0x625042,
    hemiIntensity: 0.72,
    exposure: 1.08,
    streetGlow: 0.85,
    buildingGlow: 0.35,
  },
  morning: {
    bg: 0xbcd4e4,
    fog: 0xc2d5e0,
    fogDensity: 0.0011,
    sunColor: 0xfff0d4,
    sunIntensity: 2.1,
    sunPos: [220, 260, 180],
    hemiSky: 0xbfdcf5,
    hemiGround: 0x5f6b4e,
    hemiIntensity: 0.82,
    exposure: 1.1,
    streetGlow: 0.12,
    buildingGlow: 0.04,
  },
  afternoon: {
    bg: 0x9ac4e2,
    fog: 0xadcfe5,
    fogDensity: 0.0009,
    sunColor: 0xfff7e6,
    sunIntensity: 2.35,
    sunPos: [140, 340, 110],
    hemiSky: 0x9fd0ff,
    hemiGround: 0x66734e,
    hemiIntensity: 0.85,
    exposure: 1.08,
    streetGlow: 0.0,
    buildingGlow: 0.0,
  },
  sunset: {
    bg: 0xd98f66,
    fog: 0xcc8c6b,
    fogDensity: 0.00135,
    sunColor: 0xffaa64,
    sunIntensity: 1.85,
    sunPos: [-290, 95, -180],
    hemiSky: 0x9a8fb8,
    hemiGround: 0x4f3e32,
    hemiIntensity: 0.65,
    exposure: 1.06,
    streetGlow: 1.3,
    buildingGlow: 0.65,
  },
  night: {
    bg: 0x0e1622,
    fog: 0x111c2b,
    fogDensity: 0.00175,
    sunColor: 0x9bb8e8,
    sunIntensity: 0.58,
    sunPos: [-180, 240, -160],
    hemiSky: 0x2b3e5e,
    hemiGround: 0x1a1e1c,
    hemiIntensity: 0.55,
    exposure: 1.15,
    streetGlow: 2.6,
    buildingGlow: 1.35,
  },
};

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
  private readonly textures: ProceduralTexturePack;
  private readonly world: BuiltGuwahatiWorld;
  private readonly traffic: TrafficSystem;
  private readonly audio = new AudioEngine();
  private readonly rainLines: THREE.LineSegments;
  private readonly rainPositions: Float32Array;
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

  private frameId = 0;
  private disposed = false;
  private lastTimeMs = 0;
  private elapsedSec = 0;
  private hudAccum = 0;
  private indTimer = 0;
  private indPhaseOn = false;
  private shakeTrauma = 0;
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
    const targetRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, this.settings.graphicsQuality === 'performance' ? 1.25 : 2);
    this.renderer.setPixelRatio(targetRatio);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.graphicsQuality !== 'performance';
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
    this.sunLight.shadow.mapSize.set(1024, 1024);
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

    // Build procedural textures & real OpenStreetMap Guwahati 3D world
    this.textures = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());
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
    const rainMat = new THREE.LineBasicMaterial({ color: 0xcfdde8, transparent: true, opacity: 0.45 });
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
    if (!this.isSoftwareGl) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, next.graphicsQuality === 'performance' ? 1.25 : 2));
    }
    this.emitHud();
  }

  public selectVehicle(vehicleId: string, paintHex?: string): void {
    const spec = getVehicleById(vehicleId);
    this.currentVehicleSpec = spec;
    this.currentPaintHex = paintHex || spec.defaultPaint;
    this.scene.remove(this.vehicleRig.root);
    this.vehicleRig = buildPlayableVehicleRig(
      spec,
      this.currentPaintHex,
      this.textures.contactShadow,
      !this.isSoftwareGl,
    );
    this.scene.add(this.vehicleRig.root);
    this.vehicleRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.vehicleRig.root.rotation.y = this.state.yaw;
    this.syncVehicleLights();
    this.emitHud();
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
    this.state.damageRatio = 0;
    this.state.fuelRatio = 1;
    this.state.pitch = 0;
    this.state.roll = 0;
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
      const arr = new Float32Array(route.points.length * 3);
      for (let i = 0; i < route.points.length; i++) {
        const [px, pz] = route.points[i];
        arr[i * 3] = px;
        arr[i * 3 + 1] = this.network.getRoadElevationAt(px, pz) + 0.55;
        arr[i * 3 + 2] = pz;
      }
      this.world.routeLineMesh.geometry.dispose();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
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

    // Wet asphalt shimmer in rain / monsoon
    for (const mat of this.world.roadMaterials) {
      mat.roughness = this.settings.weather === 'monsoon' ? 0.28 : this.settings.weather === 'rain' ? 0.44 : 0.85;
      mat.metalness = this.settings.weather === 'monsoon' ? 0.26 : this.settings.weather === 'rain' ? 0.14 : 0.03;
    }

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

    // Optional Gamepad API support
    const pads = navigator.getGamepads?.();
    const pad = pads?.[0];
    if (pad) {
      const rt = pad.buttons[7]?.value || 0;
      const lt = pad.buttons[6]?.value || 0;
      if (rt > 0.08) throttle = Math.max(throttle, rt);
      if (lt > 0.08) brake = Math.max(brake, lt);
      const ax = pad.axes[0] || 0;
      if (Math.abs(ax) > 0.14) steer -= ax;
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
    // 1. Update live traffic signal bulbs
    for (let i = 0; i < this.world.signalMeshes.length; i++) {
      const sm = this.world.signalMeshes[i];
      const st = this.network.getSignalStateAt(sm.index, this.elapsedSec);
      sm.redMat.color.setHex(st === 'red' ? 0xff4238 : 0x3a1010);
      sm.amberMat.color.setHex(st === 'amber' ? 0xffb72e : 0x3d2a08);
      sm.greenMat.color.setHex(st === 'green' ? 0x2de080 : 0x0f3b22);
    }

    // 2. Player physics (only when playing)
    if (this.mode === 'playing') {
      const input = this.readInput();
      const nearest = this.network.findNearestRoad(this.state.x, this.state.z, 2);
      const onRoad = Boolean(nearest && nearest.dist <= nearest.road.w * 0.65);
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
          if (this.state.collidedSpeedDrop > 2.2) {
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.45);
            this.audio.playImpact(this.state.collidedSpeedDrop / 20);
          }
        }
      }

      // Traffic collisions
      for (let i = 0; i < this.traffic.agents.length; i++) {
        const a = this.traffic.agents[i];
        if (Math.abs(a.x - this.state.x) > 10 || Math.abs(a.z - this.state.z) > 10) continue;
        if (resolveObstacleCollision(this.state, vehR, a.x, a.z, a.radius)) {
          a.curSpeed = 0;
          if (this.state.collidedSpeedDrop > 1.8) {
            this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.55);
            this.audio.playImpact(this.state.collidedSpeedDrop / 16);
          }
        }
      }

      this.audio.setHorn(input.horn, this.currentVehicleSpec.category);
      this.audio.update(true, this.currentVehicleSpec.category, this.state.rpmRatio, Math.abs(this.state.speed) * 3.6, this.settings.weather);

      // Move sun shadow frustum smoothly with player
      const preset = TIME_PRESETS[this.settings.timeOfDay];
      this.sunLight.position.set(this.state.x + preset.sunPos[0] * 0.35, preset.sunPos[1] * 0.5, this.state.z + preset.sunPos[2] * 0.35);
      this.sunLight.target.position.set(this.state.x, 0, this.state.z);
    } else {
      this.audio.update(false, this.currentVehicleSpec.category, 0, 0, this.settings.weather);
    }

    // 3. Apply player vehicle transform, wheel spin, steering & lights
    this.vehicleRig.root.position.set(this.state.x, this.state.y, this.state.z);
    this.vehicleRig.root.rotation.y = this.state.yaw;
    this.vehicleRig.bodyGroup.rotation.x = this.state.pitch;
    this.vehicleRig.bodyGroup.rotation.z = this.state.roll;
    for (const w of this.vehicleRig.wheelMeshes) w.rotation.x = -this.state.wheelSpin;
    for (const p of this.vehicleRig.frontSteerPivots) p.rotation.y = this.state.steerAngle;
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

    // 6. Camera choreography
    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.2);
    this.updateCamera(dt, false);

    // 7. Route beacon gentle pulse rotation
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
    const damp = snap ? 1 : 1 - Math.exp(-7.5 * dt);

    if (this.mode === 'title') {
      // Frame the hero vehicle & Beltola College Road clearly on the right 2/3 of the screen,
      // staying inside the open road corridor so buildings never occlude the camera.
      const sway = Math.sin(this.elapsedSec * 0.22) * 1.4;
      const rightX = -fwdZ;
      const rightZ = fwdX;
      this.tmpVec.set(
        this.state.x - fwdX * 10.5 - rightX * (1.8 + sway * 0.3),
        this.state.y + 3.45 + Math.sin(this.elapsedSec * 0.3) * 0.25,
        this.state.z - fwdZ * 10.5 - rightZ * (1.8 + sway * 0.3),
      );
      this.tmpLook.set(
        this.state.x + fwdX * 22 - rightX * 3.8,
        this.state.y + 1.5,
        this.state.z + fwdZ * 22 - rightZ * 3.8,
      );
      this.camera.position.lerp(this.tmpVec, snap ? 1 : 1 - Math.exp(-3.0 * dt));
      this.camera.lookAt(this.tmpLook);
      return;
    }

    if (this.cameraMode === 'cockpit') {
      const [ox, oy, oz] = this.currentVehicleSpec.cockpitEyeOffset;
      const cosY = Math.cos(this.state.yaw);
      const sinY = Math.sin(this.state.yaw);
      this.camera.position.set(
        this.state.x + ox * cosY + oz * sinY,
        this.state.y + oy,
        this.state.z - ox * sinY + oz * cosY,
      );
      this.tmpLook.set(
        this.camera.position.x + fwdX * 36,
        this.camera.position.y - 0.8 + this.state.pitch * 4,
        this.camera.position.z + fwdZ * 36,
      );
      this.camera.lookAt(this.tmpLook);
    } else if (this.cameraMode === 'orbit') {
      const ang = this.state.yaw + this.orbitYaw;
      const dist = this.currentVehicleSpec.category === 'motorcycle' ? 6.2 : 9.0;
      this.tmpVec.set(
        this.state.x + Math.sin(ang) * Math.cos(this.orbitPitch) * dist,
        this.state.y + 1.8 + Math.sin(this.orbitPitch) * dist,
        this.state.z + Math.cos(ang) * Math.cos(this.orbitPitch) * dist,
      );
      this.camPos.lerp(this.tmpVec, damp);
      this.tmpLook.set(this.state.x, this.state.y + 1.3, this.state.z);
      this.camTarget.lerp(this.tmpLook, damp);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camTarget);
    } else {
      // Dynamic Third-Person Chase Camera with speed FOV widening
      const backDist = this.currentVehicleSpec.category === 'motorcycle' ? 5.6 : 7.8;
      const height = this.currentVehicleSpec.category === 'motorcycle' ? 2.5 : 3.2;
      this.tmpVec.set(
        this.state.x - fwdX * backDist,
        this.state.y + height,
        this.state.z - fwdZ * backDist,
      );
      this.camPos.lerp(this.tmpVec, damp);
      this.tmpLook.set(this.state.x + fwdX * 10, this.state.y + 1.25, this.state.z + fwdZ * 10);
      this.camTarget.lerp(this.tmpLook, damp);

      // Trauma shake on hard impact
      const shake = this.shakeTrauma * this.shakeTrauma * 0.45;
      this.camera.position.set(
        this.camPos.x + (shake ? (Math.random() - 0.5) * shake : 0),
        this.camPos.y + (shake ? (Math.random() - 0.5) * shake : 0),
        this.camPos.z,
      );
      this.camera.lookAt(this.camTarget);

      const targetFov = 58 + Math.min(14, Math.abs(this.state.speed) * 0.34);
      if (Math.abs(this.camera.fov - targetFov) > 0.1) {
        this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-5 * dt));
        this.camera.updateProjectionMatrix();
      }
    }
  }

  private emitHud(): void {
    const nearest = this.network.findNearestRoad(this.state.x, this.state.z, 2);
    const lmInfo = this.network.getNearestLandmark(this.state.x, this.state.z);
    const ll = this.network.worldToLatLon(this.state.x, this.state.z);

    let signalAlert: 'red' | 'amber' | 'green' | null = null;
    const signals = this.network.getSignals();
    for (let i = 0; i < signals.length; i++) {
      const s = signals[i];
      if (Math.hypot(s.x - this.state.x, s.z - this.state.z) < 42) {
        signalAlert = this.network.getSignalStateAt(i, this.elapsedSec);
        break;
      }
    }

    let activeRouteInfo: HudSnapshot['activeRoute'] = null;
    if (this.activeRoute) {
      const dest = this.network.landmarks.find((l) => l.id === this.activeRoute!.destinationId);
      const rem = dest ? Math.round(Math.hypot(dest.x - this.state.x, dest.z - this.state.z)) : 0;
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
    });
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
    this.world.dispose();
    this.textures.dispose();
    this.renderer.dispose();
  }
}
