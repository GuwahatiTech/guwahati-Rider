import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  AI_SPECIAL_VEHICLES,
  ALL_VEHICLES,
  INDIAN_BUSES,
  INDIAN_CARS,
  INDIAN_MOTORCYCLES,
  INDIAN_SCOOTERS,
  INDIAN_THREE_WHEELERS,
  INDIAN_TRUCKS,
  PLAYABLE_VEHICLES,
  getVehicleById,
} from './vehicles';
import { pickTrafficVehicleSpec, type TrafficZoneKind } from './trafficDistribution';
import { buildPlayableVehicleRig, buildTrafficMeshForSpec, disposeTrafficMesh, disposeVehicleRig } from '../world/vehicleModels';
import { createVehicleState, stepVehiclePhysics } from './physics';

test('fleet meets exact 100+ playable + 9 special AI vehicle counts with unique identities', () => {
  assert.equal(INDIAN_CARS.length, 35, 'expected 35 Indian cars and SUVs');
  assert.equal(INDIAN_MOTORCYCLES.length, 30, 'expected 30 Indian motorcycles');
  assert.equal(INDIAN_SCOOTERS.length, 12, 'expected 12 Indian scooters');
  assert.equal(INDIAN_THREE_WHEELERS.length, 8, 'expected 8 auto-rickshaws and three-wheelers');
  assert.equal(INDIAN_BUSES.length, 7, 'expected 7 buses');
  assert.equal(INDIAN_TRUCKS.length, 8, 'expected 8 trucks and commercial vehicles');
  assert.equal(PLAYABLE_VEHICLES.length, 100, 'expected 100 distinct playable vehicles');
  assert.equal(AI_SPECIAL_VEHICLES.length, 9, 'expected 9 specialized commercial/emergency AI variants');
  assert.equal(ALL_VEHICLES.length, 109, 'expected 109 total fleet vehicles');

  // Verify zero duplicate IDs, zero duplicate manufacturer+name pairs, unique variantKeys
  const ids = new Set<string>();
  const names = new Set<string>();
  const variantKeys = new Set<string>();
  for (const v of ALL_VEHICLES) {
    assert.ok(!ids.has(v.id), `duplicate id: ${v.id}`);
    ids.add(v.id);
    const fullName = `${v.manufacturer}::${v.name}`;
    assert.ok(!names.has(fullName), `duplicate model name: ${fullName}`);
    names.add(fullName);
    assert.ok(v.visualProfile?.variantKey, `missing visualProfile.variantKey on ${v.id}`);
    assert.ok(!variantKeys.has(v.visualProfile.variantKey), `duplicate variantKey on ${v.id}`);
    variantKeys.add(v.visualProfile.variantKey);
  }

  // Verify exact car & motorcycle manufacturer breakdowns
  const countBy = (list: typeof PLAYABLE_VEHICLES, mfr: string) =>
    list.filter((v) => v.manufacturer === mfr).length;

  assert.equal(countBy(INDIAN_CARS, 'Maruti Suzuki'), 13);
  assert.equal(countBy(INDIAN_CARS, 'Tata'), 8);
  assert.equal(countBy(INDIAN_CARS, 'Mahindra'), 8);
  assert.equal(countBy(INDIAN_CARS, 'Hyundai'), 6);

  assert.equal(countBy(INDIAN_MOTORCYCLES, 'Hero'), 6);
  assert.equal(countBy(INDIAN_MOTORCYCLES, 'Honda'), 5);
  assert.equal(countBy(INDIAN_MOTORCYCLES, 'Bajaj'), 7);
  assert.equal(countBy(INDIAN_MOTORCYCLES, 'TVS'), 5);
  assert.equal(countBy(INDIAN_MOTORCYCLES, 'Royal Enfield'), 7);
});

test('all 109 vehicles have valid dimensions, physics bounds, and zero NaNs', () => {
  for (const v of ALL_VEHICLES) {
    assert.ok(v.length > 1.5 && v.length < 13, `bad length ${v.length} on ${v.id}`);
    assert.ok(v.width > 0.6 && v.width < 2.8, `bad width ${v.width} on ${v.id}`);
    assert.ok(v.height > 0.9 && v.height < 4.2, `bad height ${v.height} on ${v.id}`);
    assert.ok(v.wheelBase > 1.0 && v.wheelBase < v.length, `bad wheelbase ${v.wheelBase} on ${v.id}`);
    assert.ok(v.wheelRadius > 0.18 && v.wheelRadius < 0.65, `bad wheelRadius ${v.wheelRadius} on ${v.id}`);
    assert.ok(v.massKg >= 90 && v.massKg <= 20000, `bad massKg ${v.massKg} on ${v.id}`);
    assert.ok(v.topSpeedKmh >= 30 && v.topSpeedKmh <= 220, `bad topSpeedKmh ${v.topSpeedKmh} on ${v.id}`);
    assert.ok(v.accelMs2 > 1 && v.brakeMs2 > 4, `bad accel/brake on ${v.id}`);
    assert.ok(v.paints.length >= 1, `missing paints on ${v.id}`);
    assert.ok(Number.isFinite(v.handling) && v.handling >= 1 && v.handling <= 10, `bad handling on ${v.id}`);
  }
});

test('all 100 playable vehicle rigs construct cleanly with grounded wheels and finite bounds', () => {
  for (const spec of PLAYABLE_VEHICLES) {
    const rig = buildPlayableVehicleRig(spec, spec.defaultPaint, null, false, null);
    rig.root.updateMatrixWorld(true);
    assert.ok(rig.wheelMeshes.length >= (spec.category === 'motorcycle' ? 2 : spec.category === 'auto' ? 3 : 4), `${spec.id}: expected wheels`);
    assert.ok(rig.frontSteerPivots.length >= 1, `${spec.id}: expected front steering pivot`);

    const box = new THREE.Box3().setFromObject(rig.root);
    const minY = box.min.y;
    const maxY = box.max.y;
    assert.ok(Number.isFinite(minY) && Number.isFinite(maxY), `${spec.id}: non-finite bounding box`);
    // Bottom of wheels should sit grounded at y ≈ 0 (no floating > 0.18m, no sinking < -0.18m)
    assert.ok(minY > -0.18 && minY < 0.18, `${spec.id}: wheels not grounded (minY=${minY.toFixed(3)})`);
    assert.ok(maxY > spec.height * 0.75, `${spec.id}: model too short (maxY=${maxY.toFixed(3)} vs height=${spec.height})`);
    disposeVehicleRig(rig);
  }
});

test('all 9 special commercial and emergency AI vehicles build with 2-tier LOD meshes', () => {
  for (const spec of AI_SPECIAL_VEHICLES) {
    const color = parseInt(spec.defaultPaint.replace('#', ''), 16) || 0xd9881c;
    const mesh = buildTrafficMeshForSpec(spec, color, null);
    const near = mesh.getObjectByName('lod_near');
    const far = mesh.getObjectByName('lod_far');
    assert.ok(near && near.children.length > 0, `${spec.id}: missing lod_near geometry`);
    assert.ok(far && far.children.length > 0, `${spec.id}: missing lod_far geometry`);
    const box = new THREE.Box3().setFromObject(near);
    assert.ok(Number.isFinite(box.min.y) && box.min.y > -0.25 && box.min.y < 0.25, `${spec.id}: bad ground contact minY=${box.min.y}`);
    disposeTrafficMesh(mesh);
  }
});

test('AI traffic spawns wide variety across all 109 models with anti-repeat', () => {
  let seed = 1337;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const zones: TrafficZoneKind[] = ['market', 'commercial', 'bus_route', 'highway', 'residential'];
  const seen = new Set<string>();
  const recent: string[] = [];
  let specialSeen = 0;

  for (let i = 0; i < 600; i++) {
    const zone = zones[i % zones.length];
    const { spec } = pickTrafficVehicleSpec(zone, recent, rng);
    seen.add(spec.id);
    if (spec.aiTrafficOnly) specialSeen++;
    recent.push(spec.id);
  }

  assert.ok(seen.size >= 70, `expected >= 70 unique models in 600 AI spawns, got ${seen.size}`);
  assert.ok(specialSeen >= 20, `expected special commercial/emergency AI spawns, got ${specialSeen}`);
});

test('motorcycles lean smoothly into corners and preserve ground contact', () => {
  const gt650 = getVehicleById('royal-enfield-continental-gt-650');
  const himalayan = getVehicleById('royal-enfield-himalayan-450');
  for (const spec of [gt650, himalayan]) {
    let st = createVehicleState(0, 0.06, 0, 0);
    st.speed = 18;
    for (let i = 0; i < 60; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0.4, brake: 0, steer: 1, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    assert.ok(Math.abs(st.roll) > 0.08, `${spec.id}: expected noticeable motorcycle cornering lean, got ${st.roll}`);
    assert.ok(Math.abs(st.y - 0.06) < 0.08, `${spec.id}: motorcycle drifted off ground (y=${st.y})`);
  }
});
