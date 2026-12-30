import test from 'node:test';
import assert from 'node:assert/strict';
import { GuwahatiRoadNetwork } from './roadNetwork';

const net = new GuwahatiRoadNetwork();

test('real OSM dataset loads Guwahati nodes, roads, buildings, and landmarks', () => {
  assert.ok(net.nodes.length > 1000, 'expected > 1000 real OSM nodes');
  assert.ok(net.roads.length > 250, 'expected > 250 real OSM road segments');
  assert.ok(net.data.buildings.length > 250, 'expected > 250 real OSM building footprints');
  assert.ok(net.landmarks.some((l) => l.id === 'beltola-chariali'));
  assert.ok(net.landmarks.some((l) => l.id === 'last-gate'));
  assert.ok(net.landmarks.some((l) => l.id === 'ganeshguri'));
  assert.ok(net.landmarks.some((l) => l.id === 'six-mile'));
});

test('A* routing connects Beltola Chariali to Last Gate, Dispur, Ganeshguri, and Six Mile', () => {
  const spawn = net.getSpawnPoint('beltola-chariali');
  for (const id of ['survey', 'wireless', 'last-gate', 'dispur', 'super-market', 'ganeshguri', 'six-mile']) {
    const target = net.landmarks.find((l) => l.id === id)!;
    const route = net.computeRoute(spawn.node, target);
    assert.ok(route !== null, `expected connected route to ${id}`);
    assert.ok(route!.distanceMeters > 400, `expected realistic distance to ${id}`);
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
  for (let t = 0; t < 24; t += 1) {
    states.add(net.getSignalStateAt(0, t));
  }
  assert.equal(states.has('green'), true);
  assert.equal(states.has('amber'), true);
  assert.equal(states.has('red'), true);
});
