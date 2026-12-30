export type GameMode = 'title' | 'playing' | 'paused';
export type VehicleCategory = 'car' | 'motorcycle';
export type CameraMode = 'chase' | 'cockpit' | 'orbit';
export type TransmissionMode = 'auto' | 'manual';
export type TimeOfDay = 'sunrise' | 'morning' | 'afternoon' | 'sunset' | 'night';
export type WeatherMode = 'clear' | 'fog' | 'rain' | 'monsoon';
export type TrafficDensity = 'low' | 'medium' | 'high';
export type GraphicsQuality = 'auto' | 'performance' | 'high';
export type IndicatorState = 'off' | 'left' | 'right' | 'hazard';

export interface VehiclePaintOption {
  id: string;
  name: string;
  hex: string;
}

export interface VehicleSpec {
  id: string;
  name: string;
  modelLabel: string;
  category: VehicleCategory;
  bodyStyle: 'hatchback' | 'suv' | 'commuter_bike' | 'sports_bike';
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
  maxFuelLiters: number;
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
}

export interface RouteResult {
  nodes: number[];
  points: [number, number][];
  distanceMeters: number;
  roadNames: string[];
  destinationName: string;
  destinationId: string;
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
}
