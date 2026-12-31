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

export interface VehicleSpec {
  id: string;
  name: string;
  manufacturer: string;
  modelLabel: string;
  category: VehicleCategory;
  showroomCategory: ShowroomCategory;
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
