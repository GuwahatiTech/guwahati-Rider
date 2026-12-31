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
import { getVehicleById, isVehicleUnlocked, PLAYABLE_VEHICLES, SHOWROOM_CATEGORIES } from './vehicles';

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

test('motorcycle reverse speed is limited to ~4 km/h walking push-back', () => {
  const bikeSpec = getVehicleById('kaziranga-390');
  let st = createVehicleState(0, 0.06, 0, 0);
  for (let i = 0; i < 180; i++) {
    st = stepVehiclePhysics(st, bikeSpec, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60, {
      transmission: 'auto',
      weather: 'clear',
      onRoad: true,
      targetGroundY: 0.06,
    });
  }
  assert.ok(st.speed < 0, 'expected bike to reverse slowly');
  assert.ok(Math.abs(st.speed) * 3.6 <= 4.5, `expected bike reverse <= 4.5 km/h, got ${(Math.abs(st.speed) * 3.6).toFixed(2)}`);
});

test('catalog contains 20 valid Indian vehicles spanning all 12 showroom categories', () => {
  assert.equal(PLAYABLE_VEHICLES.length, 20);
  const ids = new Set<string>();
  const cats = new Set<string>();
  let freeCount = 0;
  for (const spec of PLAYABLE_VEHICLES) {
    assert.ok(!ids.has(spec.id), `duplicate vehicle id ${spec.id}`);
    ids.add(spec.id);
    cats.add(spec.showroomCategory);
    assert.ok(spec.manufacturer.length > 2, `missing manufacturer on ${spec.id}`);
    assert.ok(spec.seats >= 1, `invalid seat count on ${spec.id}`);
    assert.ok(['petrol', 'diesel', 'cng', 'electric'].includes(spec.fuelType), `invalid fuelType on ${spec.id}`);
    assert.ok(spec.unlockKm >= 0, `invalid unlockKm on ${spec.id}`);
    assert.ok(spec.paints.length >= 3, `expected at least 3 paints on ${spec.id}`);
    if (spec.unlockKm === 0) {
      freeCount += 1;
      assert.equal(isVehicleUnlocked(spec, 0), true, `${spec.id} should be free at 0 km`);
    } else {
      assert.equal(isVehicleUnlocked(spec, spec.unlockKm - 0.1), false, `${spec.id} should be locked below ${spec.unlockKm} km`);
      assert.equal(isVehicleUnlocked(spec, spec.unlockKm), true, `${spec.id} should unlock at ${spec.unlockKm} km`);
    }
  }
  assert.equal(freeCount, 11, 'expected 11 free starter vehicles');
  for (const cat of SHOWROOM_CATEGORIES) {
    if (cat.id === 'all') continue;
    assert.ok(cats.has(cat.id), `showroom category ${cat.id} has no vehicles`);
  }
  assert.equal(getVehicleById('beltola-ev').fuelType, 'electric');
  assert.equal(getVehicleById('dispur-e-scooter').fuelType, 'electric');
  assert.equal(getVehicleById('assam-erickshaw').fuelType, 'electric');
});

test('high-speed steering yaw rate stays calm and bounded for all 20 playable vehicles', () => {
  for (const spec of PLAYABLE_VEHICLES) {
    let st = createVehicleState(0, 0.06, 0, 0);
    st.speed = Math.min(100, spec.topSpeedKmh) / 3.6;
    const yawStart = st.yaw;
    for (let i = 0; i < 60; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0.5, brake: 0, steer: 1, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    const yawPerSec = Math.abs(st.yaw - yawStart);
    assert.ok(yawPerSec < 2.35, `expected controlled yaw rate for ${spec.id}, got ${yawPerSec.toFixed(2)} rad/s`);
  }
});

test('all two-wheelers cap reverse speed to walking push-back (~4 km/h)', () => {
  for (const spec of PLAYABLE_VEHICLES.filter((v) => v.category === 'motorcycle')) {
    let st = createVehicleState(0, 0.06, 0, 0);
    for (let i = 0; i < 180; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    assert.ok(st.speed < 0 && Math.abs(st.speed) * 3.6 <= 4.5, `expected ${spec.id} reverse <= 4.5 km/h, got ${(Math.abs(st.speed) * 3.6).toFixed(2)}`);
  }
});

test('auto-rickshaw and e-rickshaw cap reverse speed realistically (~10.5 km/h)', () => {
  for (const spec of PLAYABLE_VEHICLES.filter((v) => v.category === 'auto')) {
    let st = createVehicleState(0, 0.06, 0, 0);
    for (let i = 0; i < 200; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    assert.ok(st.speed < 0 && Math.abs(st.speed) * 3.6 <= 11.0, `expected ${spec.id} reverse <= 11 km/h, got ${(Math.abs(st.speed) * 3.6).toFixed(2)}`);
  }
});

test('buses, pickup, mini truck, and heavy truck accelerate and cap reverse speed realistically', () => {
  const busSpec = getVehicleById('assam-city-bus');
  const coachSpec = getVehicleById('brahmaputra-coach');
  const truckSpec = getVehicleById('kamrup-mini-truck');
  const pickupSpec = getVehicleById('assam-bolero-pickup');
  const heavySpec = getVehicleById('nh27-heavy-truck');

  const runForward = (spec: typeof busSpec) => {
    let st = createVehicleState(0, 0.06, 0, 0);
    for (let i = 0; i < 120; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false }, 0.04, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    return st;
  };

  const bus = runForward(busSpec);
  const coach = runForward(coachSpec);
  const mini = runForward(truckSpec);
  const pickup = runForward(pickupSpec);
  const heavy = runForward(heavySpec);

  assert.ok(mini.speed > bus.speed, 'expected mini truck to accelerate faster than heavy city bus');
  assert.ok(pickup.speed > heavy.speed, 'expected pickup to accelerate faster than 6-wheel heavy truck');
  assert.ok(bus.speed > 8 && coach.speed > 8 && heavy.speed > 6, 'expected all heavy vehicles to pull away smoothly');

  for (const spec of [busSpec, coachSpec, truckSpec, pickupSpec, heavySpec]) {
    let rev = createVehicleState(0, 0.06, 0, 0);
    for (let i = 0; i < 240; i++) {
      rev = stepVehiclePhysics(rev, spec, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    assert.ok(rev.speed < 0 && Math.abs(rev.speed) <= 7.0, `expected ${spec.id} reverse <= 7.0 m/s, got ${rev.speed}`);
  }
});

test('all four-wheel+ vehicles use Indian right-hand-drive (+X) cockpit seat offset', () => {
  for (const spec of PLAYABLE_VEHICLES.filter((v) => v.category !== 'motorcycle' && v.category !== 'auto')) {
    assert.ok(spec.cockpitEyeOffset[0] > 0.25, `expected RHD +X offset for ${spec.id}`);
  }
});
