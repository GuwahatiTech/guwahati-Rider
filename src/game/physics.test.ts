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

test('progressive acceleration ramps smoothly without frame-1 jerk spikes', () => {
  const spec = getVehicleById('kamrup-hatch');
  let st = createVehicleState(0, 0.06, 0, 0);
  const dt = 1 / 60;
  const frame1 = stepVehiclePhysics(st, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false }, dt, {
    transmission: 'auto',
    weather: 'clear',
    onRoad: true,
    targetGroundY: 0.06,
  });
  const firstFrameAccel = frame1.speed / dt;
  assert.ok(firstFrameAccel > 0.05 && firstFrameAccel < spec.accelMs2 * 0.4, `expected gentle progressive launch, got ${firstFrameAccel.toFixed(2)} m/s^2`);

  st = frame1;
  for (let i = 0; i < 45; i++) {
    st = stepVehiclePhysics(st, spec, { throttle: 1, brake: 0, steer: 0, handbrake: false }, dt, {
      transmission: 'auto',
      weather: 'clear',
      onRoad: true,
      targetGroundY: 0.06,
    });
  }
  assert.ok(st.throttleSmoothed > 0.9, `expected throttle to build near full, got ${st.throttleSmoothed.toFixed(2)}`);
  assert.ok(st.speed > 2.5, `expected smooth acceleration after 0.75s, got ${st.speed.toFixed(2)} m/s`);
});

test('delta-time physics stays consistent across 30 fps, 60 fps, and 120 fps', () => {
  const spec = getVehicleById('brahmaputra-sedan');
  const runAtFps = (fps: number) => {
    let st = createVehicleState(0, 0.06, 0, 0);
    const dt = 1 / fps;
    for (let i = 0; i < fps * 3; i++) {
      const steer = i > fps && i < fps * 2 ? 0.55 : 0;
      st = stepVehiclePhysics(st, spec, { throttle: 0.85, brake: 0, steer, handbrake: false }, dt, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    return st;
  };
  const s30 = runAtFps(30);
  const s60 = runAtFps(60);
  const s120 = runAtFps(120);
  assert.ok(Math.abs(s30.speed - s60.speed) < 0.35, `30 vs 60 speed drift too large: ${s30.speed.toFixed(2)} vs ${s60.speed.toFixed(2)}`);
  assert.ok(Math.abs(s60.speed - s120.speed) < 0.2, `60 vs 120 speed drift too large: ${s60.speed.toFixed(2)} vs ${s120.speed.toFixed(2)}`);
  assert.ok(Math.abs(s30.yaw - s60.yaw) < 0.04, `30 vs 60 yaw drift too large: ${s30.yaw.toFixed(3)} vs ${s60.yaw.toFixed(3)}`);
  assert.ok(Math.abs(s60.distanceMeters - s120.distanceMeters) < 0.4, `60 vs 120 distance drift too large`);
});

test('braking distance scales realistically with vehicle weight (hatch < suv < bus < heavy truck)', () => {
  const measureStopDist = (id: string) => {
    const spec = getVehicleById(id);
    let st = createVehicleState(0, 0.06, 0, 0);
    st.speed = 60 / 3.6; // 60 km/h
    for (let i = 0; i < 600 && st.speed > 0.05; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0, brake: 1, steer: 0, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    return st.distanceMeters;
  };
  const hatch = measureStopDist('kamrup-hatch');
  const suv = measureStopDist('kaziranga-suv');
  const bus = measureStopDist('assam-city-bus');
  const heavy = measureStopDist('nh27-heavy-truck');
  assert.ok(hatch < suv, `expected hatch (${hatch.toFixed(1)}m) < suv (${suv.toFixed(1)}m)`);
  assert.ok(suv < bus, `expected suv (${suv.toFixed(1)}m) < bus (${bus.toFixed(1)}m)`);
  assert.ok(bus < heavy, `expected bus (${bus.toFixed(1)}m) < heavy truck (${heavy.toFixed(1)}m)`);
});

test('steering attenuates at high speed and self-centers smoothly when released', () => {
  const spec = getVehicleById('kamrup-hatch');
  const runTurn = (speedMs: number) => {
    let st = createVehicleState(0, 0.06, 0, 0);
    st.speed = speedMs;
    for (let i = 0; i < 45; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0.4, brake: 0, steer: 1, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    return st;
  };
  const lowSpeed = runTurn(6);
  const highSpeed = runTurn(28);
  assert.ok(highSpeed.steerAngle < lowSpeed.steerAngle * 0.45, `expected high-speed steer attenuation (${highSpeed.steerAngle.toFixed(3)} vs ${lowSpeed.steerAngle.toFixed(3)})`);

  let centered = highSpeed;
  for (let i = 0; i < 60; i++) {
    centered = stepVehiclePhysics(centered, spec, { throttle: 0.2, brake: 0, steer: 0, handbrake: false }, 1 / 60, {
      transmission: 'auto',
      weather: 'clear',
      onRoad: true,
      targetGroundY: 0.06,
    });
  }
  assert.ok(Math.abs(centered.steerAngle) < 0.005, `expected smooth return to center, got ${centered.steerAngle.toFixed(4)}`);
  assert.ok(Math.abs(centered.yawVel) < 0.02, `expected yaw velocity to settle, got ${centered.yawVel.toFixed(4)}`);
});

test('vehicle classes exhibit distinct turning, roll, and suspension stability', () => {
  const corner = (id: string, speedMs: number) => {
    const spec = getVehicleById(id);
    let st = createVehicleState(0, 0.06, 0, 0);
    st.speed = speedMs;
    for (let i = 0; i < 60; i++) {
      st = stepVehiclePhysics(st, spec, { throttle: 0.4, brake: 0, steer: 1, handbrake: false }, 1 / 60, {
        transmission: 'auto',
        weather: 'clear',
        onRoad: true,
        targetGroundY: 0.06,
      });
    }
    return st;
  };
  const hatch = corner('kamrup-hatch', 14);
  const suv = corner('kaziranga-suv', 14);
  const bus = corner('assam-city-bus', 14);
  const auto = corner('guwahati-auto', 14);

  assert.ok(hatch.yaw > bus.yaw * 1.3, `expected bus wider turning radius than hatchback`);
  assert.ok(Math.abs(suv.roll) > Math.abs(hatch.roll), `expected SUV more body roll than hatchback`);
  assert.ok(Math.abs(auto.roll) > Math.abs(suv.roll), `expected auto-rickshaw more corner lean/roll than SUV`);

  // Normal paved road should stay rock-solid vertically (zero bouncing)
  const spec = getVehicleById('kamrup-hatch');
  let roadState = createVehicleState(0, 0.06, 0, 0);
  roadState.speed = 18;
  for (let i = 0; i < 120; i++) {
    roadState = stepVehiclePhysics(roadState, spec, { throttle: 0.6, brake: 0, steer: 0, handbrake: false }, 1 / 60, {
      transmission: 'auto',
      weather: 'clear',
      onRoad: true,
      targetGroundY: 0.06,
    });
    assert.ok(Math.abs(roadState.y - 0.06) < 0.005, `unexpected bounce on paved road: y=${roadState.y}`);
  }
});

test('glancing obstacle collision slides cleanly without reversing or sticking', () => {
  const st = createVehicleState(0, 0.06, 0, 0); // facing -Z
  st.speed = 12;
  // Side glancing contact with wall/barrier to the left (-X) and slightly ahead (-Z)
  const hit = resolveObstacleCollision(st, 0.9, -1.7, -0.35, 1.0);
  assert.equal(hit, true);
  assert.ok(st.speed > 5, `expected smooth forward slide on glancing scrape, got speed=${st.speed.toFixed(2)}`);
  assert.ok(st.x > 0, `expected push away from obstacle (+X), got x=${st.x.toFixed(3)}`);
});
