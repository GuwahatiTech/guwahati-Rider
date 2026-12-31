import type { ShowroomCategory, VehicleSpec } from './types';
import { INDIAN_CARS } from './fleet/cars';
import { INDIAN_MOTORCYCLES } from './fleet/motorcycles';
import { INDIAN_SCOOTERS } from './fleet/scooters';
import { INDIAN_THREE_WHEELERS } from './fleet/threeWheelers';
import { INDIAN_BUSES } from './fleet/buses';
import { INDIAN_TRUCKS } from './fleet/trucks';
import { AI_SPECIAL_VEHICLES } from './fleet/specialTraffic';

export interface ShowroomCategoryMeta {
  id: ShowroomCategory | 'all';
  label: string;
}

export const SHOWROOM_CATEGORIES: ShowroomCategoryMeta[] = [
  { id: 'all', label: 'All (100)' },
  { id: 'hatchback', label: 'Hatchbacks' },
  { id: 'sedan', label: 'Sedans' },
  { id: 'suv', label: 'SUVs & MPVs' },
  { id: 'electric', label: 'Electric EV' },
  { id: 'motorcycle', label: 'Motorcycles' },
  { id: 'sports_bike', label: 'Sports & ADV' },
  { id: 'scooter', label: 'Scooters' },
  { id: 'auto', label: 'Auto-Rickshaws' },
  { id: 'bus', label: 'Buses' },
  { id: 'mini_truck', label: 'Mini Trucks' },
  { id: 'commercial', label: 'Commercial' },
  { id: 'heavy_truck', label: 'Heavy Trucks' },
];

/**
 * 100 genuinely distinct playable Indian vehicle models:
 * - 35 Cars & SUVs (13 Maruti Suzuki, 8 Tata, 8 Mahindra, 6 Hyundai)
 * - 30 Motorcycles (6 Hero, 5 Honda, 7 Bajaj, 5 TVS, 7 Royal Enfield)
 * - 12 Scooters (3 Honda, 3 TVS, 3 Suzuki, 2 Hero, 1 Ather)
 * - 8 Auto-Rickshaws & Three-Wheelers
 * - 7 Buses
 * - 8 Trucks & Commercial Vehicles
 */
export const PLAYABLE_VEHICLES: VehicleSpec[] = [
  ...INDIAN_CARS,
  ...INDIAN_MOTORCYCLES,
  ...INDIAN_SCOOTERS,
  ...INDIAN_THREE_WHEELERS,
  ...INDIAN_BUSES,
  ...INDIAN_TRUCKS,
];

/** 9 specialized commercial & emergency AI traffic vehicles (roam Guwahati traffic). */
export {
  INDIAN_CARS,
  INDIAN_MOTORCYCLES,
  INDIAN_SCOOTERS,
  INDIAN_THREE_WHEELERS,
  INDIAN_BUSES,
  INDIAN_TRUCKS,
  AI_SPECIAL_VEHICLES,
};

/** Full 109-vehicle Indian fleet (100 playable + 9 AI special variants). */
export const ALL_VEHICLES: VehicleSpec[] = [...PLAYABLE_VEHICLES, ...AI_SPECIAL_VEHICLES];

/** Backward-compatible ID aliases for legacy saves and existing tests. */
export const LEGACY_VEHICLE_ID_MAP: Record<string, string> = {
  'kamrup-hatch': 'maruti-swift',
  'assam-tallboy': 'maruti-wagonr',
  'beltola-ev': 'tata-curvv',
  'brahmaputra-sedan': 'maruti-dzire',
  'rhino-suv': 'hyundai-creta',
  'kaziranga-suv': 'hyundai-creta',
  'nilachal-4x4': 'mahindra-thar',
  'dispur-luxury-suv': 'mahindra-xuv700',
  'brahmaputra-150': 'hero-splendor-plus',
  'nilachal-classic-350': 'royal-enfield-classic-350',
  'kaziranga-390': 'royal-enfield-himalayan-450',
  'paltan-sport-250': 'hero-karizma-xmr',
  'paltan-scooter': 'honda-activa-6g',
  'dispur-e-scooter': 'ather-450x',
  'guwahati-auto': 'bajaj-re',
  'assam-erickshaw': 'indian-e-rickshaw',
  'assam-city-bus': 'astc-city-bus',
  'brahmaputra-coach': 'volvo-9400',
  'kamrup-mini-truck': 'tata-ace-gold',
  'assam-bolero-pickup': 'mahindra-bolero-pickup',
  'nh27-heavy-truck': 'bharatbenz-1917',
};

const VEHICLE_BY_ID = new Map<string, VehicleSpec>();
for (const v of ALL_VEHICLES) {
  VEHICLE_BY_ID.set(v.id, v);
}

export function getVehicleById(id: string): VehicleSpec {
  const direct = VEHICLE_BY_ID.get(id);
  if (direct) return direct;
  const alias = LEGACY_VEHICLE_ID_MAP[id];
  if (alias) {
    const mapped = VEHICLE_BY_ID.get(alias);
    if (mapped) return mapped;
  }
  return PLAYABLE_VEHICLES[0];
}

export function getVehicleByIdExact(id: string): VehicleSpec | undefined {
  return VEHICLE_BY_ID.get(id);
}

export function isVehicleUnlocked(spec: VehicleSpec, exploredKm: number): boolean {
  return exploredKm + 0.001 >= spec.unlockKm;
}

/** Unique sorted manufacturer list for Garage filter UI. */
export const FLEET_MANUFACTURERS: string[] = Array.from(
  new Set(PLAYABLE_VEHICLES.map((v) => v.manufacturer)),
).sort((a, b) => a.localeCompare(b));
