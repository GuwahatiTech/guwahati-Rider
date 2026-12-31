import test from 'node:test';
import assert from 'node:assert/strict';
import { GuwahatiRoadNetwork } from './roadNetwork';

const net = new GuwahatiRoadNetwork();

test('real OSM Phase 2 dataset loads expanded Guwahati nodes, roads, buildings, riverBank, and landmarks', () => {
  assert.ok(net.nodes.length >= 8000, `expected >= 8000 real OSM nodes, got ${net.nodes.length}`);
  assert.ok(net.roads.length >= 900, `expected >= 900 real OSM road segments, got ${net.roads.length}`);
  assert.ok(net.data.buildings.length >= 700, `expected >= 700 real OSM building footprints, got ${net.data.buildings.length}`);
  assert.ok(net.landmarks.length >= 30, `expected >= 30 real OSM landmarks, got ${net.landmarks.length}`);
  assert.ok((net.data.riverBank?.length ?? 0) >= 4, 'expected Brahmaputra riverbank points');
  for (const id of [
    'beltola-chariali',
    'basistha-chariali',
    'khanapara',
    'last-gate',
    'ganeshguri',
    'six-mile',
    'zoo-tiniali',
    'chandmari',
    'guwahati-club',
    'silpukhuri',
    'uzan-bazar',
    'panbazar',
    'fancy-bazar',
    'bharalumukh',
    'paltan-bazar',
    'ulubari',
    'noonmati',
    'narengi',
  ]) {
    assert.ok(net.landmarks.some((l) => l.id === id), `missing Phase 2 landmark ${id}`);
  }
});

test('A* routing connects Beltola Chariali to every Phase 1 and Phase 2 landmark', () => {
  const spawn = net.getSpawnPoint('beltola-chariali');
  for (const target of net.landmarks) {
    if (target.id === 'beltola-chariali') continue;
    const route = net.computeRoute(spawn.node, target);
    assert.ok(route !== null, `expected connected route to ${target.id}`);
    assert.ok(route!.distanceMeters > 100, `expected realistic distance to ${target.id}`);
    assert.ok(route!.points.length >= 2);
  }
});

test('worldToLatLon round-trips accurately near Guwahati coordinates', () => {
  const spawn = net.getSpawnPoint('last-gate');
  const ll = net.worldToLatLon(spawn.x, spawn.z);
  assert.ok(Math.abs(ll.lat - 26.139) < 0.004, `unexpected lat: ${ll.lat}`);
  assert.ok(Math.abs(ll.lon - 91.790) < 0.004, `unexpected lon: ${ll.lon}`);
});

test('findNearestRoad snaps close to Beltola Chariali spawn road', () => {
  const spawn = net.getSpawnPoint('beltola-chariali');
  const match = net.findNearestRoad(spawn.x, spawn.z);
  assert.ok(match !== null);
  assert.ok(match!.dist < 6, `expected spawn within 6m of road centerline, got ${match!.dist}`);
});

test('traffic signal states cycle through green, amber, and red', () => {
  const states = new Set<string>();
  for (let t = 0; t < 26; t += 1) {
    states.add(net.getSignalStateAt(0, t));
  }
  assert.equal(states.has('green'), true);
  assert.equal(states.has('amber'), true);
  assert.equal(states.has('red'), true);
});

test('two-phase traffic signals never show green on both axes simultaneously', () => {
  for (let t = 0; t < 25; t += 0.25) {
    const a = net.getSignalPhaseState(0, t, 'A');
    const b = net.getSignalPhaseState(0, t, 'B');
    assert.ok(!(a === 'green' && b === 'green'), `conflicting greens at t=${t}`);
  }
});

test('A* route roadNames are ordered start -> destination and remaining distance follows polyline', () => {
  const start = net.landmarks.find((l) => l.id === 'beltola-chariali')!;
  const end = net.landmarks.find((l) => l.id === 'khanapara')!;
  const route = net.computeRoute(start.node, end)!;
  assert.equal(route.roadNames[0], 'Beltola College Road', `expected Beltola College Road first, got ${route.roadNames.join(' -> ')}`);
  const rem = net.computeRemainingRouteDistance(start.x, start.z, route);
  const straight = Math.hypot(end.x - start.x, end.z - start.z);
  assert.ok(rem >= straight * 0.99, `expected polyline remaining ${rem} >= straight ${straight.toFixed(0)}`);
});

test('trafficAdj never includes reverse traversal of OSM one-way roads', () => {
  for (const [, edges] of net.trafficAdj.entries()) {
    for (const e of edges) {
      if (e.road.ow === 1) {
        assert.equal(e.isReverse, false, `found reverse edge on one-way road ${e.road.name || e.road.id}`);
      }
    }
  }
});
