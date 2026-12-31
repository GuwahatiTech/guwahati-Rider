import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildArchedTarpGeometry,
  buildAutoCanopyGeometry,
  buildBusShellGeometry,
  buildCarGreenhouseStations,
  buildCarLowerStations,
  buildLoftedShell,
  buildMotorcycleTankGeometry,
  buildRoofCapGeometry,
} from './vehicleGeometry';
import { PLAYABLE_VEHICLES } from '../game/vehicles';

function assertValidGeometry(geo: THREE.BufferGeometry, label: string): void {
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  assert.ok(pos && pos.count > 20, `${label}: expected valid vertex count`);
  assert.ok(norm && norm.count === pos.count, `${label}: expected matching normals`);

  let nonZeroNormals = 0;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const nx = norm.getX(i);
    const ny = norm.getY(i);
    const nz = norm.getZ(i);
    assert.ok(Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz), `${label}: NaN position at ${i}`);
    assert.ok(Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz), `${label}: NaN normal at ${i}`);
    if (nx * nx + ny * ny + nz * nz > 0.25) nonZeroNormals++;
  }
  assert.ok(nonZeroNormals / pos.count > 0.95, `${label}: expected >95% unit-length normals`);
  const idx = geo.getIndex();
  if (idx) {
    let signedVol = 0;
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();
    const v2 = new THREE.Vector3();
    const cross = new THREE.Vector3();
    for (let i = 0; i < idx.count; i += 3) {
      v0.fromBufferAttribute(pos, idx.getX(i));
      v1.fromBufferAttribute(pos, idx.getX(i + 1));
      v2.fromBufferAttribute(pos, idx.getX(i + 2));
      cross.crossVectors(v1, v2);
      signedVol += v0.dot(cross) / 6;
    }
    assert.ok(signedVol > 0, `${label}: expected outward winding (positive signed volume), got ${signedVol}`);
  }
  geo.computeBoundingBox();
  assert.ok(geo.boundingBox, `${label}: missing bounding box`);
}

test('sculpted lofted car bodies generate valid bounds matching all playable car/SUV specs', () => {
  const cars = PLAYABLE_VEHICLES.filter((v) => v.category === 'car');
  assert.ok(cars.length >= 6);
  for (const spec of cars) {
    const style = spec.bodyStyle as
      | 'hatchback'
      | 'tallboy'
      | 'ev_hatch'
      | 'sedan'
      | 'suv'
      | 'offroad_4x4'
      | 'large_suv';
    const groundClear = style === 'offroad_4x4' ? 0.25 : style === 'large_suv' ? 0.22 : style === 'suv' ? 0.19 : 0.16;
    const waistY = groundClear + (style === 'offroad_4x4' ? 0.75 : style === 'large_suv' ? 0.78 : style === 'suv' ? 0.71 : 0.63);
    const roofY = waistY + (style === 'offroad_4x4' ? 0.78 : style === 'tallboy' ? 0.72 : style === 'large_suv' ? 0.66 : 0.54);
    const preset = {
      length: spec.length,
      width: spec.width,
      wheelBase: spec.wheelBase,
      wheelRadius: spec.wheelRadius,
      groundClear,
      waistY,
      roofY,
      style,
    };

    const lowerGeo = buildLoftedShell(buildCarLowerStations(preset));
    assertValidGeometry(lowerGeo, `${spec.id}-lower`);
    const size = new THREE.Vector3();
    lowerGeo.boundingBox!.getSize(size);
    assert.ok(Math.abs(size.z - spec.length) < 0.25, `${spec.id}: length ${size.z} vs ${spec.length}`);
    assert.ok(size.x >= spec.width * 0.96 && size.x <= spec.width * 1.1, `${spec.id}: width ${size.x} vs ${spec.width}`);

    const gh = buildCarGreenhouseStations(preset);
    const glassGeo = buildLoftedShell(gh.stations);
    assertValidGeometry(glassGeo, `${spec.id}-glass`);

    const roofGeo = buildRoofCapGeometry(gh.glassZStart, gh.roofZStart, gh.roofZEnd, spec.width, roofY, style === 'offroad_4x4');
    assertValidGeometry(roofGeo, `${spec.id}-roof`);

    // Verify tumblehome: roof cap is noticeably narrower than lower shoulder
    const roofSize = new THREE.Vector3();
    roofGeo.boundingBox!.getSize(roofSize);
    assert.ok(roofSize.x < size.x * 0.94, `${spec.id}: expected tumblehome narrowing (${roofSize.x} < ${size.x})`);

    lowerGeo.dispose();
    glassGeo.dispose();
    roofGeo.dispose();
  }
});

test('sculpted bus shell, motorcycle tank, arched truck tarp, and auto canopy are valid geometries', () => {
  const busGeo = buildBusShellGeometry(10.6, 2.55, 0.5, 3.3, true);
  assertValidGeometry(busGeo, 'coach-shell');
  busGeo.dispose();

  const cityBusGeo = buildBusShellGeometry(9.6, 2.48, 0.62, 3.05, false);
  assertValidGeometry(cityBusGeo, 'city-bus-shell');
  cityBusGeo.dispose();

  const tankGeo = buildMotorcycleTankGeometry(0.62, 0.36, 0.28, true);
  assertValidGeometry(tankGeo, 'cruiser-tank');
  tankGeo.dispose();

  const tarpGeo = buildArchedTarpGeometry(2.5, 5.8, 0.42);
  assertValidGeometry(tarpGeo, 'truck-tarp');
  tarpGeo.dispose();

  const canopyGeo = buildAutoCanopyGeometry(1.3, 2.0, 0.72);
  assertValidGeometry(canopyGeo, 'auto-canopy');
  canopyGeo.dispose();
});
