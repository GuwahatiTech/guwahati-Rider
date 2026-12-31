import type { TrafficVehicleKind } from '../world/vehicleModels';

export type TrafficZoneKind = 'market' | 'commercial' | 'highway' | 'bus_route' | 'residential';

const MARKET_AREAS = ['fancy bazar', 'paltan bazar', 'beltola', 'super market', 'maligaon', 'ganeshguri market'];
const COMMERCIAL_AREAS = ['dispur', 'ganeshguri', 'christian basti', 'abc', 'ulubari', 'bhangagarh', 'chandmari', 'panbazar', 'zoo road'];
const HIGHWAY_AREAS = ['khanapara', 'jalukbari', 'basistha', 'azara', 'dharapur', 'garchuk', 'lokhra', 'nh-27', 'nh27', 'airport'];

/**
 * Classifies a Guwahati road location into a traffic distribution zone using
 * the OSM road classification and landmark/area name.
 */
export function classifyTrafficZone(roadHw: string, areaName: string): TrafficZoneKind {
  const area = areaName.toLowerCase();
  if (HIGHWAY_AREAS.some((k) => area.includes(k)) || roadHw === 'trunk' || roadHw === 'motorway') {
    return 'highway';
  }
  if (MARKET_AREAS.some((k) => area.includes(k))) {
    return 'market';
  }
  if (roadHw === 'primary') {
    return 'bus_route';
  }
  if (COMMERCIAL_AREAS.some((k) => area.includes(k)) || roadHw === 'secondary') {
    return 'commercial';
  }
  return 'residential';
}

export const ZONE_TRAFFIC_WEIGHTS: Record<TrafficZoneKind, Partial<Record<TrafficVehicleKind, number>>> = {
  // Markets (Fancy Bazar, Paltan Bazar, Beltola): dense autos, e-rickshaws, mini trucks, scooters
  market: {
    auto: 22,
    erickshaw: 18,
    scooter: 16,
    bike: 12,
    mini_truck: 12,
    hatchback: 8,
    sedan: 5,
    bus: 4,
    suv: 2,
    truck: 1,
  },
  // Commercial centers (Dispur, GS Road, Ulubari, Chandmari): autos, taxis, buses, bikes, delivery
  commercial: {
    auto: 18,
    erickshaw: 10,
    sedan: 14,
    hatchback: 12,
    suv: 8,
    bike: 12,
    scooter: 10,
    bus: 9,
    mini_truck: 5,
    truck: 2,
  },
  // Bus routes (Primary arterials): higher share of ASTC & city buses alongside daily mix
  bus_route: {
    bus: 16,
    auto: 16,
    sedan: 13,
    hatchback: 12,
    suv: 10,
    bike: 11,
    scooter: 9,
    erickshaw: 5,
    mini_truck: 5,
    truck: 3,
  },
  // Highways (NH-27, Khanapara, Basistha, Jalukbari): heavy trucks, buses, SUVs, sedans, pickups
  highway: {
    truck: 22,
    suv: 18,
    bus: 15,
    sedan: 15,
    mini_truck: 12,
    hatchback: 8,
    bike: 6,
    scooter: 2,
    auto: 2,
  },
  // Residential areas (Survey, Rehabari, Silpukhuri, Hatigaon, Uzan Bazar): hatchbacks, scooters, bikes
  residential: {
    hatchback: 22,
    scooter: 20,
    bike: 18,
    sedan: 12,
    suv: 8,
    erickshaw: 10,
    auto: 6,
    mini_truck: 3,
    bus: 1,
  },
};

export function pickTrafficVehicleKind(zone: TrafficZoneKind, rng = Math.random): TrafficVehicleKind {
  const weights = ZONE_TRAFFIC_WEIGHTS[zone];
  const entries = Object.entries(weights) as [TrafficVehicleKind, number][];
  let total = 0;
  for (const [, w] of entries) total += w;
  let roll = rng() * total;
  for (const [kind, w] of entries) {
    roll -= w;
    if (roll <= 0) return kind;
  }
  return entries[0][0];
}

import { ALL_VEHICLES } from './vehicles';
import type { VehicleSpec } from './types';

function matchesTrafficKind(spec: VehicleSpec, kind: TrafficVehicleKind): boolean {
  if (spec.aiTrafficOnly) return false;
  switch (kind) {
    case 'auto':
      return spec.category === 'auto' && spec.bodyStyle === 'auto_rickshaw';
    case 'erickshaw':
      return spec.category === 'auto' && spec.bodyStyle === 'e_rickshaw';
    case 'scooter':
      return spec.bodyStyle === 'scooter' || spec.bodyStyle === 'e_scooter';
    case 'bike':
      return spec.category === 'motorcycle' && spec.bodyStyle !== 'scooter' && spec.bodyStyle !== 'e_scooter';
    case 'hatchback':
      return spec.category === 'car' && (spec.bodyStyle === 'hatchback' || spec.bodyStyle === 'tallboy' || spec.bodyStyle === 'ev_hatch');
    case 'sedan':
      return spec.category === 'car' && spec.bodyStyle === 'sedan';
    case 'suv':
      return spec.category === 'car' && (spec.bodyStyle === 'suv' || spec.bodyStyle === 'large_suv' || spec.bodyStyle === 'offroad_4x4');
    case 'bus':
      return spec.category === 'bus';
    case 'mini_truck':
      return spec.category === 'truck' && (spec.bodyStyle === 'mini_truck' || spec.bodyStyle === 'pickup_truck');
    case 'truck':
      return spec.category === 'truck' && spec.bodyStyle === 'heavy_truck';
  }
}

const SPECIAL_IDS_BY_ZONE: Record<TrafficZoneKind, string[]> = {
  market: ['ai-delivery-van', 'ai-garbage-truck', 'ai-water-tanker', 'ai-ambulance', 'ai-police-vehicle'],
  commercial: ['ai-delivery-van', 'ai-ambulance', 'ai-police-vehicle', 'ai-garbage-truck', 'ai-water-tanker', 'ai-fire-engine'],
  bus_route: ['ai-delivery-van', 'ai-ambulance', 'ai-police-vehicle', 'ai-water-tanker', 'ai-fire-engine', 'ai-cement-mixer'],
  highway: ['ai-fuel-tanker', 'ai-water-tanker', 'ai-cement-mixer', 'ai-construction-tipper', 'ai-delivery-van', 'ai-ambulance', 'ai-police-vehicle', 'ai-fire-engine'],
  residential: ['ai-delivery-van', 'ai-garbage-truck', 'ai-water-tanker', 'ai-ambulance', 'ai-police-vehicle'],
};

const SPECIAL_CHANCE_BY_ZONE: Record<TrafficZoneKind, number> = {
  market: 0.08,
  commercial: 0.10,
  bus_route: 0.09,
  highway: 0.16,
  residential: 0.07,
};

/**
 * Picks a specific VehicleSpec from the full 109-vehicle fleet weighted by Guwahati
 * traffic zone, including occasional commercial/emergency AI variants, while avoiding
 * repeating any recently spawned adjacent model IDs.
 */
export function pickTrafficVehicleSpec(
  zone: TrafficZoneKind,
  recentModelIds: readonly string[] = [],
  rng = Math.random,
): { spec: VehicleSpec; kind: TrafficVehicleKind } {
  const recentSet = new Set(recentModelIds.slice(-8));

  // Occasional special commercial / emergency vehicle spawn (tanker, mixer, tipper, garbage, van, ambulance, police, fire)
  if (rng() < SPECIAL_CHANCE_BY_ZONE[zone]) {
    const allowedIds = SPECIAL_IDS_BY_ZONE[zone];
    const pool = ALL_VEHICLES.filter((v) => v.aiTrafficOnly && allowedIds.includes(v.id));
    if (pool.length > 0) {
      const fresh = pool.filter((v) => !recentSet.has(v.id));
      const pickList = fresh.length > 0 ? fresh : pool;
      const spec = pickList[Math.floor(rng() * pickList.length)];
      const kind: TrafficVehicleKind =
        spec.bodyStyle === 'heavy_truck' ? 'truck' : spec.bodyStyle === 'pickup_truck' ? 'suv' : 'mini_truck';
      return { spec, kind };
    }
  }

  const kind = pickTrafficVehicleKind(zone, rng);
  let pool = ALL_VEHICLES.filter((v) => matchesTrafficKind(v, kind));
  if (pool.length === 0) {
    pool = ALL_VEHICLES.filter((v) => !v.aiTrafficOnly);
  }

  // Prefer models not recently spawned nearby to prevent duplicate clones clustering
  const fresh = pool.filter((v) => !recentSet.has(v.id));
  const pickList = fresh.length > 0 ? fresh : pool;
  const spec = pickList[Math.floor(rng() * pickList.length)];
  return { spec, kind };
}

