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
