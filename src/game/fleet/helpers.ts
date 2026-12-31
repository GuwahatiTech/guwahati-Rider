import type { FuelType, ShowroomCategory, VehiclePaintOption, VehicleSpec, VisualProfile } from '../types';

export function makePaints(entries: [string, string][]): VehiclePaintOption[] {
  return entries.map(([name, hex], i) => ({
    id: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${i}`,
    name,
    hex,
  }));
}

function clampRating(n: number, min = 1, max = 10): number {
  return Math.max(min, Math.min(max, Math.round(n)));
}

export interface CarSeed {
  id: string;
  manufacturer: string;
  name: string;
  modelLabel: string;
  showroomCategory: ShowroomCategory;
  bodyStyle: 'hatchback' | 'tallboy' | 'ev_hatch' | 'sedan' | 'suv' | 'offroad_4x4' | 'large_suv';
  fuelType: FuelType;
  seats: number;
  topSpeedKmh: number;
  accelMs2: number;
  brakeMs2: number;
  handling: number;
  massKg: number;
  length: number;
  width: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
  paints: [string, string][];
  description: string;
  car: NonNullable<VisualProfile['car']>;
  accentHex?: string;
  roofHex?: string;
  rimColor?: number;
  caliperColor?: number;
  maxFuelLiters?: number;
}

export function makeCar(s: CarSeed): VehicleSpec {
  const paints = makePaints(s.paints);
  const isSuv = s.bodyStyle === 'suv' || s.bodyStyle === 'large_suv' || s.bodyStyle === 'offroad_4x4';
  return {
    id: s.id,
    name: s.name,
    manufacturer: s.manufacturer,
    modelLabel: s.modelLabel,
    category: 'car',
    showroomCategory: s.showroomCategory,
    subCategory: s.car.silhouette,
    bodyStyle: s.bodyStyle,
    fuelType: s.fuelType,
    seats: s.seats,
    unlockKm: 0,
    topSpeedKmh: s.topSpeedKmh,
    accelMs2: s.accelMs2,
    brakeMs2: s.brakeMs2,
    handling: s.handling,
    speedRating: clampRating((s.topSpeedKmh - 80) / 13),
    accelRating: clampRating((s.accelMs2 - 1.5) / 0.55),
    brakingRating: clampRating((s.brakeMs2 - 5.5) / 0.65),
    massKg: s.massKg,
    maxSteerRad: s.bodyStyle === 'large_suv' ? 0.60 : s.bodyStyle === 'offroad_4x4' ? 0.64 : 0.62,
    wheelBase: s.wheelBase,
    length: s.length,
    width: s.width,
    height: s.height,
    wheelRadius: s.wheelRadius,
    gearRatios: s.fuelType === 'electric' ? [1.0] : isSuv ? [0.16, 0.31, 0.49, 0.68, 0.86, 1.0] : [0.18, 0.34, 0.54, 0.76, 1.0],
    maxFuelLiters: s.maxFuelLiters ?? (isSuv ? 55 : 37),
    fuelBurnPerKm: s.fuelType === 'electric' ? 0.08 : s.fuelType === 'diesel' ? 0.072 : isSuv ? 0.088 : 0.058,
    cockpitEyeOffset: [s.width * 0.21, s.height * 0.74, -0.18],
    defaultPaint: paints[0].hex,
    paints,
    description: s.description,
    visualProfile: {
      variantKey: s.id,
      accentHex: s.accentHex,
      roofHex: s.roofHex,
      rimColor: s.rimColor,
      caliperColor: s.caliperColor,
      car: s.car,
    },
  };
}

export interface BikeSeed {
  id: string;
  manufacturer: string;
  name: string;
  modelLabel: string;
  showroomCategory: ShowroomCategory;
  bodyStyle: 'commuter_bike' | 'cruiser_bike' | 'sports_bike' | 'touring_bike' | 'scooter' | 'e_scooter';
  fuelType: FuelType;
  topSpeedKmh: number;
  accelMs2: number;
  brakeMs2: number;
  handling: number;
  massKg: number;
  length: number;
  width: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
  paints: [string, string][];
  description: string;
  bike: NonNullable<VisualProfile['bike']>;
  accentHex?: string;
  rimColor?: number;
  caliperColor?: number;
  maxFuelLiters?: number;
}

export function makeTwoWheeler(s: BikeSeed): VehicleSpec {
  const paints = makePaints(s.paints);
  const isScooter = s.bodyStyle === 'scooter' || s.bodyStyle === 'e_scooter';
  return {
    id: s.id,
    name: s.name,
    manufacturer: s.manufacturer,
    modelLabel: s.modelLabel,
    category: 'motorcycle',
    showroomCategory: s.showroomCategory,
    subCategory: isScooter ? 'scooter' : s.bodyStyle,
    bodyStyle: s.bodyStyle,
    fuelType: s.fuelType,
    seats: 2,
    unlockKm: 0,
    topSpeedKmh: s.topSpeedKmh,
    accelMs2: s.accelMs2,
    brakeMs2: s.brakeMs2,
    handling: s.handling,
    speedRating: clampRating((s.topSpeedKmh - 55) / 13),
    accelRating: clampRating((s.accelMs2 - 1.8) / 0.72),
    brakingRating: clampRating((s.brakeMs2 - 5.5) / 0.65),
    massKg: s.massKg,
    maxSteerRad: isScooter ? 0.66 : s.bike.posture === 'clip_on_low' ? 0.56 : 0.62,
    wheelBase: s.wheelBase,
    length: s.length,
    width: s.width,
    height: s.height,
    wheelRadius: s.wheelRadius,
    gearRatios:
      s.fuelType === 'electric' || isScooter
        ? [1.0]
        : s.topSpeedKmh >= 135
          ? [0.18, 0.34, 0.51, 0.68, 0.84, 1.0]
          : [0.22, 0.42, 0.62, 0.82, 1.0],
    maxFuelLiters: s.maxFuelLiters ?? (s.fuelType === 'electric' ? 3.7 : isScooter ? 5.3 : 12),
    fuelBurnPerKm: s.fuelType === 'electric' ? 0.032 : isScooter ? 0.022 : s.topSpeedKmh >= 140 ? 0.034 : 0.018,
    cockpitEyeOffset: [0, s.height * (isScooter ? 1.12 : 1.08), -0.10],
    defaultPaint: paints[0].hex,
    paints,
    description: s.description,
    visualProfile: {
      variantKey: s.id,
      accentHex: s.accentHex,
      rimColor: s.rimColor,
      caliperColor: s.caliperColor,
      bike: s.bike,
    },
  };
}

export interface CommercialSeed {
  id: string;
  manufacturer: string;
  name: string;
  modelLabel: string;
  category: 'auto' | 'bus' | 'truck';
  showroomCategory: ShowroomCategory;
  bodyStyle: 'auto_rickshaw' | 'e_rickshaw' | 'city_bus' | 'intercity_coach' | 'mini_truck' | 'pickup_truck' | 'heavy_truck';
  fuelType: FuelType;
  seats: number;
  topSpeedKmh: number;
  accelMs2: number;
  brakeMs2: number;
  handling: number;
  massKg: number;
  length: number;
  width: number;
  height: number;
  wheelBase: number;
  wheelRadius: number;
  paints: [string, string][];
  description: string;
  commercial: NonNullable<VisualProfile['commercial']>;
  accentHex?: string;
  aiTrafficOnly?: boolean;
  isEmergency?: boolean;
  inspiredBy?: string;
  cockpitEyeOffset?: [number, number, number];
  maxFuelLiters?: number;
}

export function makeCommercial(s: CommercialSeed): VehicleSpec {
  const paints = makePaints(s.paints);
  const isBus = s.category === 'bus';
  const isAuto = s.category === 'auto';
  return {
    id: s.id,
    name: s.name,
    manufacturer: s.manufacturer,
    modelLabel: s.modelLabel,
    category: s.category,
    showroomCategory: s.showroomCategory,
    subCategory: s.commercial.special && s.commercial.special !== 'none' ? s.commercial.special : s.bodyStyle,
    bodyStyle: s.bodyStyle,
    fuelType: s.fuelType,
    seats: s.seats,
    unlockKm: 0,
    inspiredBy: s.inspiredBy,
    aiTrafficOnly: s.aiTrafficOnly,
    isEmergency: s.isEmergency,
    topSpeedKmh: s.topSpeedKmh,
    accelMs2: s.accelMs2,
    brakeMs2: s.brakeMs2,
    handling: s.handling,
    speedRating: clampRating((s.topSpeedKmh - 20) / 11),
    accelRating: clampRating((s.accelMs2 - 1.2) / 0.55),
    brakingRating: clampRating((s.brakeMs2 - 4.5) / 0.65),
    massKg: s.massKg,
    maxSteerRad: isAuto ? 0.68 : isBus ? 0.54 : 0.58,
    wheelBase: s.wheelBase,
    length: s.length,
    width: s.width,
    height: s.height,
    wheelRadius: s.wheelRadius,
    gearRatios:
      s.fuelType === 'electric'
        ? [1.0]
        : isAuto
          ? [0.24, 0.48, 0.74, 1.0]
          : isBus || s.bodyStyle === 'heavy_truck'
            ? [0.14, 0.27, 0.42, 0.60, 0.79, 1.0]
            : [0.18, 0.35, 0.55, 0.77, 1.0],
    maxFuelLiters: s.maxFuelLiters ?? (isAuto ? 10 : isBus ? 220 : s.bodyStyle === 'heavy_truck' ? 240 : 48),
    fuelBurnPerKm: s.fuelType === 'electric' ? 0.06 : isAuto ? 0.045 : isBus ? 0.28 : s.bodyStyle === 'heavy_truck' ? 0.31 : 0.11,
    cockpitEyeOffset:
      s.cockpitEyeOffset ??
      (isAuto
        ? [0, 1.28, -0.35]
        : isBus
          ? [s.width * 0.26, 2.02, -s.length * 0.39]
          : [s.width * 0.24, 1.56, -s.length * 0.26]),
    defaultPaint: paints[0].hex,
    paints,
    description: s.description,
    visualProfile: {
      variantKey: s.id,
      accentHex: s.accentHex,
      commercial: s.commercial,
    },
  };
}
