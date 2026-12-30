import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCompassLabel,
  computeHeadingDeg,
  createVehicleState,
  formatGearLabel,
  resolveObstacleCollision,
  stepVehiclePhysics,
} from './physics';
import { getVehicleById } from './vehicles';

test('car accelerates forward and shifts gears automatically', () => {
  const spec = getVehicleById('kamrup-hatch');
  let st = createVehicleState(0, 0.06, 0, 0);
  for (let i = 0; i < 160; i++) {
    st = stepVehiclePhysics(
      st,
      spec,
      { throttle: 1, brake: 0, steer: 0, handbrake: false },
      0.04,
      { transmission: 'auto', weather: 'clear', onRoad: true, targetGroundY: 0.06 },
    );
  }
  assert.ok(st.speed > 18, `expected speed > 18 m/s, got ${st.speed}`);
  assert.ok(st.z < -40, `expected car to advance north (-Z), got z=${st.z}`);
  assert.ok(st.gear >= 2, `expected upshift >= gear 2, got ${st.gear}`);
  assert.ok(st.fuelRatio < 1, 'expected fuel consumption');
});

test('braking stops vehicle and holding brake enters reverse', () => {
  const spec = getVehicleById('kamrup-hatch');
  let st = createVehicleState(0, 0.06, 0, 0);
  st.speed = 8;
  for (let i = 0; i < 40; i++) {
    st = stepVehiclePhysics(
      st,
      spec,
      { throttle: 0, brake: 1, steer: 0, handbrake: false },
      0.04,
      { transmission: 'auto', weather: 'clear', onRoad: true, targetGroundY: 0.06 },
    );
  }
  assert.ok(st.speed < 0, `expected reverse speed < 0, got ${st.speed}`);
  assert.equal(formatGearLabel(st.gear), 'R');
});

test('motorcycle leans into turns while car rolls outward', () => {
  const bikeSpec = getVehicleById('kaziranga-390');
  const carSpec = getVehicleById('rhino-suv');
  let bike = createVehicleState(0, 0.06, 0, 0);
  let car = createVehicleState(0, 0.06, 0, 0);
  bike.speed = 14;
  car.speed = 14;
  for (let i = 0; i < 20; i++) {
    bike = stepVehiclePhysics(bike, bikeSpec, { throttle: 0.3, brake: 0, steer: 1, handbrake: false }, 0.04, {
      transmission: 'auto',
      weather: 'clear',
      onRoad: true,
      targetGroundY: 0.06,
    });
    car = stepVehiclePhysics(car, carSpec, { throttle: 0.3, brake: 0, steer: 1, handbrake: false }, 0.04, {
      transmission: 'auto',
      weather: 'clear',
      onRoad: true,
      targetGroundY: 0.06,
    });
  }
  assert.ok(bike.roll > 0.05, 'expected motorcycle to lean into left turn');
  assert.ok(car.roll < -0.01, 'expected car body to roll outward');
});

test('obstacle collision pushes vehicle out and applies damage', () => {
  const st = createVehicleState(0, 0.06, 0, 0);
  st.speed = 12;
  const hit = resolveObstacleCollision(st, 1.0, 0, -1.2, 1.0);
  assert.equal(hit, true);
  assert.ok(st.damageRatio > 0);
  assert.ok(st.speed < 0, 'expected bounce back on hard collision');
});

test('heading and compass conversion map yaw correctly', () => {
  assert.equal(computeCompassLabel(computeHeadingDeg(0)), 'N');
  assert.equal(computeCompassLabel(computeHeadingDeg(-Math.PI / 2)), 'E');
  assert.equal(computeCompassLabel(computeHeadingDeg(Math.PI)), 'S');
  assert.equal(computeCompassLabel(computeHeadingDeg(Math.PI / 2)), 'W');
});
