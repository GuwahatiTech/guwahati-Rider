import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyTrafficZone,
  pickTrafficVehicleKind,
  ZONE_TRAFFIC_WEIGHTS,
  type TrafficZoneKind,
} from './trafficDistribution';

test('classifyTrafficZone maps Guwahati landmarks and road classes accurately', () => {
  assert.equal(classifyTrafficZone('primary', 'Fancy Bazar'), 'market');
  assert.equal(classifyTrafficZone('secondary', 'Paltan Bazar'), 'market');
  assert.equal(classifyTrafficZone('residential', 'Beltola Market'), 'market');
  assert.equal(classifyTrafficZone('trunk', 'Khanapara'), 'highway');
  assert.equal(classifyTrafficZone('motorway', 'Any Road'), 'highway');
  assert.equal(classifyTrafficZone('primary', 'NH-27 Basistha'), 'highway');
  assert.equal(classifyTrafficZone('primary', 'GS Road'), 'bus_route');
  assert.equal(classifyTrafficZone('secondary', 'Dispur'), 'commercial');
  assert.equal(classifyTrafficZone('tertiary', 'Chandmari'), 'commercial');
  assert.equal(classifyTrafficZone('residential', 'Rehabari'), 'residential');
});

test('pickTrafficVehicleKind matches location-specific Indian distributions', () => {
  const zones: TrafficZoneKind[] = ['market', 'commercial', 'bus_route', 'highway', 'residential'];
  for (const zone of zones) {
    assert.ok(Object.keys(ZONE_TRAFFIC_WEIGHTS[zone]).length >= 8, `expected rich vehicle mix in ${zone}`);
  }

  // Deterministic LCG sampler to verify frequencies without flakiness
  const sampleZone = (zone: TrafficZoneKind, count: number) => {
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const counts: Record<string, number> = {};
    for (let i = 0; i < count; i++) {
      const k = pickTrafficVehicleKind(zone, rng);
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return counts;
  };

  const market = sampleZone('market', 1000);
  const highway = sampleZone('highway', 1000);
  const busRoute = sampleZone('bus_route', 1000);
  const residential = sampleZone('residential', 1000);

  assert.ok((market.auto ?? 0) + (market.erickshaw ?? 0) > 300, 'market should be rich in autos and e-rickshaws');
  assert.ok((highway.truck ?? 0) > (market.truck ?? 0) * 5, 'highway should have far more heavy trucks than market');
  assert.ok((highway.truck ?? 0) + (highway.bus ?? 0) + (highway.suv ?? 0) > 400, 'highway should favor trucks, buses, and SUVs');
  assert.ok((busRoute.bus ?? 0) > (residential.bus ?? 0) * 4, 'primary bus routes should carry far more buses than residential lanes');
  assert.ok((residential.hatchback ?? 0) + (residential.scooter ?? 0) + (residential.bike ?? 0) > 500, 'residential lanes should favor hatchbacks and two-wheelers');
});
