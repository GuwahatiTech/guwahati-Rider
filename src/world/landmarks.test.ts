import test from 'node:test';
import assert from 'node:assert/strict';
import { getRoadNetwork } from './roadNetwork';
import {
  AIRPORT_LATLON,
  AIRPORT_RUNWAY_CENTER,
  KAMAKHYA_LATLON,
  NILACHAL_SUMMIT_Y,
  STATION_LATLON,
  STATION_POS,
  getNilachalTerrainElevation,
  isInsideLandmarkExclusion,
  latLonToWorld,
  resolveRestrictedZones,
} from './landmarkExtension';

test('all three major Guwahati landmarks exist at accurate real-world lat/lon coordinates', () => {
  const net = getRoadNetwork();
  const k = net.landmarks.find((l) => l.id === 'kamakhya-temple');
  const s = net.landmarks.find((l) => l.id === 'guwahati-railway-station');
  const a = net.landmarks.find((l) => l.id === 'lgbi-airport');
  assert.ok(k, 'kamakhya-temple landmark missing');
  assert.ok(s, 'guwahati-railway-station landmark missing');
  assert.ok(a, 'lgbi-airport landmark missing');

  assert.ok(Math.abs(k.lat - KAMAKHYA_LATLON.lat) < 0.0005);
  assert.ok(Math.abs(k.lon - KAMAKHYA_LATLON.lon) < 0.0005);
  assert.ok(Math.abs(s.lat - STATION_LATLON.lat) < 0.0005);
  assert.ok(Math.abs(s.lon - STATION_LATLON.lon) < 0.0005);
  assert.ok(Math.abs(a.lat - AIRPORT_LATLON.lat) < 0.0005);
  assert.ok(Math.abs(a.lon - AIRPORT_LATLON.lon) < 0.0005);

  // Confirm world positions align closely with geographical projection (< 150m from entrance/forecourt)
  const [kx, kz] = latLonToWorld(KAMAKHYA_LATLON.lat, KAMAKHYA_LATLON.lon);
  const [sx, sz] = latLonToWorld(STATION_LATLON.lat, STATION_LATLON.lon);
  const [ax, az] = latLonToWorld(AIRPORT_LATLON.lat, AIRPORT_LATLON.lon);
  assert.ok(Math.hypot(k.x - kx, k.z - kz) < 150);
  assert.ok(Math.hypot(s.x - sx, s.z - sz) < 100);
  assert.ok(Math.hypot(a.x - ax, a.z - az) < 120);
});

test('A* GPS routing connects Maligaon->Kamakhya, Panbazar->Station, Maligaon->Airport, and Beltola->all 3', () => {
  const net = getRoadNetwork();
  const cases: [string, string, number, number][] = [
    ['maligaon', 'kamakhya-temple', 800, 4000],
    ['panbazar', 'guwahati-railway-station', 200, 1500],
    ['paltan-bazar', 'guwahati-railway-station', 200, 1800],
    ['maligaon', 'lgbi-airport', 10000, 18000],
    ['azara', 'lgbi-airport', 1800, 6000],
    ['beltola-chariali', 'kamakhya-temple', 9000, 22000],
    ['beltola-chariali', 'guwahati-railway-station', 6000, 15000],
    ['beltola-chariali', 'lgbi-airport', 18000, 35000],
  ];
  for (const [fromId, toId, minD, maxD] of cases) {
    const from = net.landmarks.find((l) => l.id === fromId);
    const to = net.landmarks.find((l) => l.id === toId);
    assert.ok(from && to, `missing landmark pair ${fromId}->${toId}`);
    const route = net.computeRoute(from.node, to);
    assert.ok(route, `no route from ${fromId} to ${toId}`);
    assert.ok(
      route.distanceMeters >= minD && route.distanceMeters <= maxD,
      `${fromId}->${toId} unexpected distance ${route.distanceMeters}m`,
    );
    assert.ok(route.roadNames.length >= 1, `${fromId}->${toId} missing roadNames`);
  }
});

test('Kamakhya Temple Road climbs Nilachal Hill smoothly up to summit plateau', () => {
  const net = getRoadNetwork();
  const kRoadIdx = net.roads.findIndex((r) => r.name === 'Kamakhya Temple Road');
  assert.ok(kRoadIdx >= 0, 'Kamakhya Temple Road missing');
  const kLm = net.landmarks.find((l) => l.id === 'kamakhya-temple')!;
  const summitY = net.getRoadElevationAt(kLm.x, kLm.z);
  assert.ok(summitY >= NILACHAL_SUMMIT_Y - 1, `expected summit road near ${NILACHAL_SUMMIT_Y}m, got ${summitY}`);

  const hillY = getNilachalTerrainElevation(kLm.x - 40, kLm.z - 60);
  assert.ok(hillY >= NILACHAL_SUMMIT_Y - 2, `expected plateau terrain near ${NILACHAL_SUMMIT_Y}m, got ${hillY}`);
  assert.equal(getNilachalTerrainElevation(0, 0), 0, 'central Guwahati must remain flat ground');
});

test('Assam Trunk Road and NH-17 Airport Highway use divided dual one-way carriageways', () => {
  const net = getRoadNetwork();
  const atDual = net.roads.filter(
    (r, i) => r.name === 'Assam Trunk Road' && net.getRoadClassification(i).layout === 'dual_oneway',
  );
  const nhDual = net.roads.filter(
    (r, i) => r.name === 'NH-17 Airport Highway' && net.getRoadClassification(i).layout === 'dual_oneway',
  );
  assert.ok(atDual.length >= 2, 'Assam Trunk Road extension must have paired dual one-way carriageways');
  assert.ok(nhDual.length >= 2, 'NH-17 Airport Highway must have paired dual one-way carriageways');
});

test('restricted zones block vehicles from railway tracks and airport runway/airside', () => {
  // Attempt to place vehicle right on Guwahati Railway Station tracks
  const railState = { x: STATION_POS[0] + 45, z: STATION_POS[1] + 34, speed: 12, collidedSpeedDrop: 0 };
  const railHit = resolveRestrictedZones(railState, 1.1);
  assert.equal(railHit.hit, true);
  assert.equal(railHit.zoneId, 'guwahati-rail-tracks');
  assert.ok(railState.speed < 12, 'speed must be reduced on restricted fence impact');

  // Attempt to place vehicle right on LGBI Airport Runway 02/20
  const rwyState = { x: AIRPORT_RUNWAY_CENTER[0], z: AIRPORT_RUNWAY_CENTER[1], speed: 20, collidedSpeedDrop: 0 };
  const rwyHit = resolveRestrictedZones(rwyState, 1.1);
  assert.equal(rwyHit.hit, true);
  assert.equal(rwyHit.zoneId, 'lgbi-airport-airside');

  // Exclusion zones keep generic OSM buildings out of all 3 landmark footprints
  const net = getRoadNetwork();
  for (const id of ['kamakhya-temple', 'guwahati-railway-station', 'lgbi-airport']) {
    const lm = net.landmarks.find((l) => l.id === id)!;
    assert.equal(isInsideLandmarkExclusion(lm.x, lm.z, 0), true, `${id} must be inside exclusion zone`);
  }
});
