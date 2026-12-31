export type GameMode = 'title' | 'playing' | 'paused';
export type VehicleCategory = 'car' | 'motorcycle' | 'auto' | 'bus' | 'truck';
export type ShowroomCategory =
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'electric'
  | 'motorcycle'
  | 'sports_bike'
  | 'scooter'
  | 'auto'
  | 'bus'
  | 'mini_truck'
  | 'heavy_truck'
  | 'commercial';
export type FuelType = 'petrol' | 'diesel' | 'cng' | 'electric';
export type CameraMode = 'chase' | 'cockpit' | 'orbit';
export type TransmissionMode = 'auto' | 'manual';
export type TimeOfDay = 'sunrise' | 'morning' | 'afternoon' | 'sunset' | 'night';
export type WeatherMode = 'clear' | 'fog' | 'rain' | 'monsoon';
export type TrafficDensity = 'low' | 'medium' | 'high';
export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type IndicatorState = 'off' | 'left' | 'right' | 'hazard';

export type ShadowQuality = 'off' | 'low' | 'medium' | 'high';
export type TextureQuality = 'low' | 'medium' | 'high';
export type ReflectionQuality = 'low' | 'medium' | 'high';
export type ViewDistanceLevel = 'near' | 'medium' | 'far' | 'ultra';
export type VegetationDensityLevel = 'low' | 'medium' | 'high' | 'ultra';
export type AmbientOcclusionLevel = 'off' | 'low' | 'high';

export interface GraphicsOptions {
  shadowQuality: ShadowQuality;
  textureQuality: TextureQuality;
  reflectionQuality: ReflectionQuality;
  viewDistance: ViewDistanceLevel;
  vegetationDensity: VegetationDensityLevel;
  antiAliasing: boolean;
  ambientOcclusion: AmbientOcclusionLevel;
}

export const GRAPHICS_PRESET_DEFAULTS: Record<Exclude<GraphicsQuality, 'auto'>, GraphicsOptions> = {
  low: {
    shadowQuality: 'off',
    textureQuality: 'low',
    reflectionQuality: 'low',
    viewDistance: 'near',
    vegetationDensity: 'low',
    antiAliasing: false,
    ambientOcclusion: 'off',
  },
  medium: {
    shadowQuality: 'low',
    textureQuality: 'medium',
    reflectionQuality: 'medium',
    viewDistance: 'medium',
    vegetationDensity: 'medium',
    antiAliasing: true,
    ambientOcclusion: 'low',
  },
  high: {
    shadowQuality: 'medium',
    textureQuality: 'high',
    reflectionQuality: 'high',
    viewDistance: 'far',
    vegetationDensity: 'high',
    antiAliasing: true,
    ambientOcclusion: 'high',
  },
  ultra: {
    shadowQuality: 'high',
    textureQuality: 'high',
    reflectionQuality: 'high',
    viewDistance: 'ultra',
    vegetationDensity: 'ultra',
    antiAliasing: true,
    ambientOcclusion: 'high',
  },
};

export interface VehiclePaintOption {
  id: string;
  name: string;
  hex: string;
}

export type CarHeadlightStyle =
  | 'swept'
  | 'round'
  | 'projector'
  | 'split_drl'
  | 'blade_led'
  | 'stacked_quad'
  | 'rectangular';

export type CarGrilleStyle =
  | 'slat_chrome'
  | 'honeycomb'
  | 'vertical_7'
  | 'closed_ev'
  | 'mesh_wide'
  | 'rugged_bar'
  | 'parametric_block';

export type CarSilhouetteStyle =
  | 'hatch'
  | 'micro_suv'
  | 'tallboy'
  | 'van_mpv'
  | 'mpv_3row'
  | 'compact_sedan'
  | 'mid_sedan'
  | 'compact_suv'
  | 'coupe_suv'
  | 'mid_suv'
  | 'full_suv'
  | 'offroad_3d'
  | 'offroad_5d'
  | 'ladder_suv';

export type BikeHeadlightStyle =
  | 'round_chrome'
  | 'round_led'
  | 'vintage_nacelle'
  | 'bikini_rect'
  | 'sharp_streetfighter'
  | 'split_led'
  | 'projector_cowl'
  | 'adv_rally_tower'
  | 'faired_twin';

export type BikeForkStyle = 'telescopic_chrome' | 'telescopic_gaitered' | 'usd_gold' | 'usd_black';
export type BikeFairingStyle = 'none' | 'bikini_visor' | 'flyscreen' | 'semi_fairing' | 'full_fairing' | 'tall_adv_screen';
export type BikeFrameStyle = 'diamond' | 'double_cradle' | 'perimeter_trellis';
export type BikeExhaustStyle =
  | 'matte_commuter'
  | 'peashooter_chrome'
  | 'upswept_sport'
  | 'underbelly_stubby'
  | 'high_scrambler'
  | 'dual_chrome_twin'
  | 'side_canister';
export type BikeSeatStyle = 'single_bench' | 'split_stepped' | 'cafe_humped' | 'cruiser_low' | 'adv_tall';
export type BikePostureStyle = 'upright' | 'wide_cruiser' | 'sport_aggressive' | 'clip_on_low' | 'tall_adv';
export type BikeEngineStyle = 'air_commuter' | 'air_retro_350' | 'liquid_modern' | 'parallel_twin_650';
export type BikeWheelStyle = 'spoked' | 'alloy_5' | 'alloy_6' | 'alloy_multi';

export type SpecialVariantType =
  | 'none'
  | 'water_tanker'
  | 'fuel_tanker'
  | 'garbage_truck'
  | 'cement_mixer'
  | 'construction_tipper'
  | 'delivery_van'
  | 'ambulance'
  | 'police_suv'
  | 'fire_engine'
  | 'school_bus'
  | 'cargo_auto'
  | 'flatbed_mini'
  | 'box_truck';

export interface VisualProfile {
  /** Deterministic unique visual signature seed per model. */
  variantKey: string;
  /** Optional secondary/accent trim hex (stripes, two-tone roof, skid plate, decals). */
  accentHex?: string;
  /** Optional roof color hex for dual-tone vehicles. */
  roofHex?: string;
  /** Rim color override. */
  rimColor?: number;
  /** Brake caliper accent color. */
  caliperColor?: number;
  /** Car-specific styling overrides. */
  car?: {
    silhouette: CarSilhouetteStyle;
    headlight: CarHeadlightStyle;
    grille: CarGrilleStyle;
    connectedTailBar?: boolean;
    connectedFrontDrl?: boolean;
    roofRails?: boolean;
    spoiler?: boolean;
    spareWheelRear?: boolean;
    sunroof?: boolean;
    skidPlate?: boolean;
    bodyCladding?: boolean;
    sideSteps?: boolean;
    bullbar?: boolean;
    snorkel?: boolean;
    fogLamps?: boolean;
    spokeCount?: number;
  };
  /** Motorcycle / Scooter styling overrides. */
  bike?: {
    headlight: BikeHeadlightStyle;
    fork: BikeForkStyle;
    fairing: BikeFairingStyle;
    frame: BikeFrameStyle;
    exhaust: BikeExhaustStyle;
    seat: BikeSeatStyle;
    posture: BikePostureStyle;
    engine: BikeEngineStyle;
    wheel: BikeWheelStyle;
    tankLen?: number;
    tankW?: number;
    tankH?: number;
    isCruiserTank?: boolean;
    crashGuard?: boolean;
    sareeGuard?: boolean;
    rearRack?: boolean;
    panniers?: boolean;
    bellyPan?: boolean;
    handguards?: boolean;
    barEndMirrors?: boolean;
    tankKneePads?: boolean;
    maxiApron?: boolean;
    retroScooterBody?: boolean;
    dualRearShock?: boolean;
    twinRoundGauges?: boolean;
    windscreenColor?: number;
    riderJacketHex?: number;
    riderHelmetHex?: number;
    frontWheelRadius?: number;
    rearWheelRadius?: number;
  };
  /** Three-wheeler / Bus / Truck / Special commercial overrides. */
  commercial?: {
    special?: SpecialVariantType;
    canopyHex?: number;
    cargoHex?: number;
    liveryStripeHex?: number;
    destText?: string;
    destColor?: string;
    dualRearAxle?: boolean;
    openCargo?: boolean;
    highSideBoards?: boolean;
    roofCarrier?: boolean;
    acPods?: number;
    lightbarMode?: 'none' | 'ambulance' | 'police' | 'fire' | 'hazard_amber';
    cabHeightBoost?: number;
  };
}

export interface VehicleSpec {
  id: string;
  name: string;
  manufacturer: string;
  modelLabel: string;
  category: VehicleCategory;
  showroomCategory: ShowroomCategory;
  subCategory?: string;
  bodyStyle:
    | 'hatchback'
    | 'tallboy'
    | 'ev_hatch'
    | 'suv'
    | 'sedan'
    | 'large_suv'
    | 'offroad_4x4'
    | 'commuter_bike'
    | 'cruiser_bike'
    | 'sports_bike'
    | 'scooter'
    | 'e_scooter'
    | 'touring_bike'
    | 'auto_rickshaw'
    | 'e_rickshaw'
    | 'city_bus'
    | 'intercity_coach'
    | 'mini_truck'
    | 'pickup_truck'
    | 'heavy_truck';
  fuelType: FuelType;
  seats: number;
  unlockKm: number; // 0 = free starter vehicle
  inspiredBy?: string;
  aiTrafficOnly?: boolean;
  isEmergency?: boolean;
  topSpeedKmh: number;
  accelMs2: number;
  brakeMs2: number;
  handling: number; // 1..10 rating
  brakingRating: number; // 1..10 rating
  accelRating: number; // 1..10 rating
  speedRating: number; // 1..10 rating
  massKg: number;
  maxSteerRad: number;
  wheelBase: number;
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  gearRatios: number[]; // forward gears max speed fraction
  maxFuelLiters: number; // or kWh equivalent for EVs
  fuelBurnPerKm: number;
  cockpitEyeOffset: [number, number, number];
  defaultPaint: string;
  paints: VehiclePaintOption[];
  description: string;
  visualProfile?: VisualProfile;
}

export interface GameSettings {
  transmission: TransmissionMode;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  trafficDensity: TrafficDensity;
  graphicsQuality: GraphicsQuality;
  graphics?: GraphicsOptions;
  muted: boolean;
}

export interface OsmRoad {
  id: number;
  name: string;
  hw: string;
  w: number; // width in meters
  ow: number; // 1 if one-way
  br: number; // 1 if bridge/flyover
  ly: number; // layer 0..2
  n: number[]; // node indices
}

export interface OsmBuilding {
  id: number;
  pts: [number, number][];
  cx: number;
  cz: number;
  h: number;
  t: 'commercial' | 'apartments' | 'civic' | 'residential';
  name: string;
}

export interface OsmPoi {
  id: number;
  kind: 'signal' | 'bus_stop' | 'fuel';
  name: string;
  x: number;
  z: number;
  lat: number;
  lon: number;
}

export interface Landmark {
  id: string;
  name: string;
  area: string;
  lat: number;
  lon: number;
  desc: string;
  x: number;
  z: number;
  node: number;
}

export interface GuwahatiOsmDataset {
  attribution: string;
  origin: { lat: number; lon: number; mPerLat: number; mPerLon: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  nodes: [number, number][];
  roads: OsmRoad[];
  buildings: OsmBuilding[];
  pois: OsmPoi[];
  landmarks: Landmark[];
  riverBank?: [number, number][];
}

export interface RouteResult {
  nodes: number[];
  points: [number, number][];
  distanceMeters: number;
  roadNames: string[];
  destinationName: string;
  destinationId: string;
  segmentElevations?: number[];
}

export interface HudSnapshot {
  speedKmh: number;
  rpmRatio: number; // 0..1
  gear: number; // -1 = R, 0 = N, 1..6
  fuelRatio: number; // 0..1
  damageRatio: number; // 0..1 (0 = pristine)
  headingDeg: number; // 0=N, 90=E, 180=S, 270=W
  x: number;
  z: number;
  lat: number;
  lon: number;
  currentRoad: string;
  currentArea: string;
  nearestLandmark: string;
  headlightsOn: boolean;
  braking: boolean;
  indicators: IndicatorState;
  cameraMode: CameraMode;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  distanceTraveledKm: number;
  activeRoute: {
    destinationName: string;
    remainingMeters: number;
  } | null;
  minimapTraffic: { x: number; z: number; kind: string }[];
  signalAlert: 'red' | 'amber' | 'green' | null;
  wrongWay?: boolean;
}
