import type { TransmissionMode, VehicleSpec, WeatherMode } from './types';

export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1 (acts as reverse when stopped)
  steer: number; // -1 (right) .. +1 (left) in Three.js CCW yaw
  handbrake: boolean;
}

export interface VehicleState {
  x: number;
  y: number;
  z: number;
  yaw: number; // radians, 0 faces -Z (North)
  speed: number; // m/s signed (+forward, -reverse)
  steerAngle: number; // current front wheel angle (radians)
  pitch: number; // suspension dive/squat (radians)
  roll: number; // car body roll or motorcycle lean (radians)
  gear: number; // -1=R, 0=N, 1..N
  rpmRatio: number; // 0..1
  wheelSpin: number; // cumulative rotation (radians)
  fuelRatio: number; // 0..1
  damageRatio: number; // 0..1
  distanceMeters: number;
  braking: boolean;
  reversing: boolean;
  collidedSpeedDrop: number;
}

export function createVehicleState(x: number, y: number, z: number, yaw: number): VehicleState {
  return {
    x,
    y,
    z,
    yaw,
    speed: 0,
    steerAngle: 0,
    pitch: 0,
    roll: 0,
    gear: 1,
    rpmRatio: 0.14,
    wheelSpin: 0,
    fuelRatio: 1,
    damageRatio: 0,
    distanceMeters: 0,
    braking: false,
    reversing: false,
    collidedSpeedDrop: 0,
  };
}

export function getWeatherGripMultiplier(weather: WeatherMode): number {
  switch (weather) {
    case 'monsoon':
      return 0.72;
    case 'rain':
      return 0.82;
    case 'fog':
      return 0.92;
    default:
      return 1.0;
  }
}

export function stepVehiclePhysics(
  state: VehicleState,
  spec: VehicleSpec,
  input: VehicleInput,
  dt: number,
  options: {
    transmission: TransmissionMode;
    weather: WeatherMode;
    onRoad: boolean;
    targetGroundY: number;
  },
): VehicleState {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const topSpeedMs = spec.topSpeedKmh / 3.6;
  const isBike = spec.category === 'motorcycle';
  const isAuto = spec.category === 'auto';
  const isBus = spec.category === 'bus';
  const isTruck = spec.category === 'truck';
  const isHeavy = isBus || isTruck;
  // Motorcycles support ~4 km/h push-back; autos reverse gently (~10 km/h); buses (~18 km/h)
  const maxReverseMs = isBike
    ? 1.15
    : isAuto
      ? 2.9
      : isBus
        ? 5.0
        : isTruck
          ? 6.0
          : Math.min(7.5, topSpeedMs * 0.22);
  const grip = getWeatherGripMultiplier(options.weather) * (options.onRoad ? 1 : isHeavy ? 0.72 : 0.76);

  const prevSpeed = state.speed;
  let speed = state.speed;
  let gear = state.gear;
  let braking = false;
  let reversing = false;

  const hasFuel = state.fuelRatio > 0.002;
  const effThrottle = hasFuel ? Math.max(0, Math.min(1, input.throttle)) : 0;
  const effBrake = Math.max(0, Math.min(1, input.brake));

  // Auto vs Manual shifting
  const numGears = spec.gearRatios.length;
  if (options.transmission === 'auto') {
    if (speed < -0.25) {
      gear = -1;
    } else if (Math.abs(speed) < 0.25 && effThrottle < 0.05 && effBrake < 0.05) {
      gear = 0;
    } else if (speed >= -0.25 && (effThrottle > 0.05 || speed > 0.5)) {
      const speedFrac = Math.max(0, speed / topSpeedMs);
      gear = 1;
      for (let i = 0; i < numGears; i++) {
        if (speedFrac > spec.gearRatios[i] * 0.92 && i < numGears - 1) {
          gear = i + 2;
        }
      }
    }
  } else {
    gear = Math.max(-1, Math.min(numGears, gear));
  }

  // Forward & braking/reverse acceleration
  if (input.handbrake) {
    braking = Math.abs(speed) > 0.2;
    const decel = spec.brakeMs2 * (isHeavy ? 1.08 : 1.18) * grip;
    if (Math.abs(speed) <= decel * clampedDt) speed = 0;
    else speed -= Math.sign(speed) * decel * clampedDt;
  } else if (effThrottle > 0.01) {
    if (speed < -0.2) {
      braking = true;
      speed = Math.min(0, speed + spec.brakeMs2 * grip * clampedDt);
    } else if (options.transmission === 'manual' && gear === -1) {
      reversing = true;
      const revAccel = spec.accelMs2 * 0.45 * grip;
      speed = Math.max(-maxReverseMs, speed - revAccel * effThrottle * clampedDt);
    } else if (options.transmission === 'manual' && gear === 0) {
      // Neutral revs without pulling
    } else {
      const gIdx = Math.max(0, Math.min(numGears - 1, gear - 1));
      const gearCap = topSpeedMs * spec.gearRatios[gIdx];
      const gearTorqueBoost = gear === 1 ? 1.25 : gear === 2 ? 1.05 : gear === 3 ? 0.9 : 0.72;
      const accel = spec.accelMs2 * gearTorqueBoost * grip * effThrottle;
      speed += accel * clampedDt;
      if (options.transmission === 'manual' && speed > gearCap) {
        speed += (gearCap - speed) * Math.min(1, clampedDt * 8);
      }
    }
  } else if (effBrake > 0.01) {
    if (speed > 0.35) {
      braking = true;
      speed = Math.max(0, speed - spec.brakeMs2 * effBrake * grip * clampedDt);
    } else if (options.transmission === 'auto' || gear === -1) {
      reversing = true;
      const revAccel = spec.accelMs2 * 0.46 * grip;
      speed = Math.max(-maxReverseMs, speed - revAccel * effBrake * clampedDt);
      if (options.transmission === 'auto') gear = -1;
    } else {
      speed = Math.max(0, speed - spec.brakeMs2 * 0.6 * effBrake * grip * clampedDt);
    }
  }

  // Rolling resistance + aerodynamic drag
  const rolling = options.onRoad ? (isHeavy ? 0.98 : 0.85) : 2.1;
  const dragCoeff = isBike ? 1.15 : isBus ? 1.65 : isTruck ? 1.35 : 1.0;
  const drag = 0.00055 * speed * Math.abs(speed) * dragCoeff;
  if (effThrottle < 0.05 && effBrake < 0.05 && !input.handbrake) {
    const res = (rolling + Math.abs(drag)) * clampedDt;
    if (Math.abs(speed) <= res) speed = 0;
    else speed -= Math.sign(speed) * res;
  } else {
    speed -= drag * clampedDt;
  }

  speed = Math.max(-maxReverseMs, Math.min(topSpeedMs, speed));

  // Steering (speed-attenuated bicycle kinematics for calm highway control)
  const absSpeed = Math.abs(speed);
  const steerSpeedFactor = isBike
    ? 1 / (1 + Math.pow(absSpeed * 0.14, 1.45))
    : isHeavy
      ? 1 / (1 + Math.pow(absSpeed * 0.11, 1.3))
      : 1 / (1 + Math.pow(absSpeed * 0.095, 1.32));
  const minSteerFloor = isBike ? 0.065 : isBus ? 0.16 : isTruck ? 0.13 : 0.11;
  const effectiveSteerRatio = minSteerFloor + (1 - minSteerFloor) * steerSpeedFactor;
  const targetSteer = input.steer * spec.maxSteerRad * effectiveSteerRatio;
  const steerRate = isBike ? 6.5 : isBus ? 3.2 : isTruck ? 4.2 : 5.4;
  const steerAngle = state.steerAngle + (targetSteer - state.steerAngle) * Math.min(1, clampedDt * steerRate);

  let yaw = state.yaw;
  if (absSpeed > 0.05) {
    const rawAngularVel = (speed / spec.wheelBase) * Math.tan(steerAngle);
    const handbrakeDrift = input.handbrake ? (isHeavy ? 1.08 : 1.32) : 1.0;
    const handlingFactor = 0.85 + (spec.handling / 10) * 0.25;
    const maxYawRate = isBike ? 2.15 : isBus ? 1.25 : isTruck ? 1.55 : 1.85;
    const angularVel = Math.max(-maxYawRate, Math.min(maxYawRate, rawAngularVel * handbrakeDrift * handlingFactor));
    yaw += angularVel * clampedDt;
  }

  // Forward direction in Three.js where yaw=0 faces -Z
  const fwdX = -Math.sin(yaw);
  const fwdZ = -Math.cos(yaw);
  const dx = fwdX * speed * clampedDt;
  const dz = fwdZ * speed * clampedDt;
  const stepDist = Math.hypot(dx, dz);

  const x = state.x + dx;
  const z = state.z + dz;
  const y = state.y + (options.targetGroundY - state.y) * Math.min(1, clampedDt * 14);

  // Suspension pitch (squat on accel, dive on brake) and roll/lean
  const longAccel = clampedDt > 0 ? (speed - prevSpeed) / clampedDt : 0;
  const pitchScale = isBus ? 0.0082 : isTruck ? 0.0072 : 0.0055;
  const targetPitch = Math.max(-0.08, Math.min(0.07, -longAccel * pitchScale));
  const pitch = state.pitch + (targetPitch - state.pitch) * Math.min(1, clampedDt * (isHeavy ? 6.5 : 9));

  const lateralG = (speed * (steerAngle * 0.85)) / Math.max(1.2, spec.wheelBase);
  const targetRoll = isBike
    ? Math.max(-0.46, Math.min(0.46, lateralG * 0.14)) // Motorcycles lean INTO the turn!
    : isHeavy
      ? Math.max(-0.14, Math.min(0.14, -lateralG * (isBus ? 0.052 : 0.042))) // Heavier suspension roll
      : Math.max(-0.11, Math.min(0.11, -lateralG * 0.025)); // Cars roll slightly outward
  const roll = state.roll + (targetRoll - state.roll) * Math.min(1, clampedDt * (isHeavy ? 6.2 : 8.5));

  // Engine RPM ratio for audio and tachometer
  let rpmRatio = 0.12;
  if (gear === -1) {
    rpmRatio = Math.min(1, 0.16 + Math.abs(speed / maxReverseMs) * 0.78);
  } else if (gear === 0) {
    rpmRatio = Math.min(1, 0.13 + effThrottle * 0.72);
  } else {
    const gIdx = Math.max(0, Math.min(numGears - 1, gear - 1));
    const gMax = topSpeedMs * spec.gearRatios[gIdx];
    const gMin = gIdx === 0 ? 0 : topSpeedMs * spec.gearRatios[gIdx - 1] * 0.55;
    rpmRatio = Math.max(0.16, Math.min(1, (Math.abs(speed) - gMin) / Math.max(1, gMax - gMin)));
  }

  const fuelUsed = (stepDist / 1000) * spec.fuelBurnPerKm / spec.maxFuelLiters;
  const fuelRatio = Math.max(0, state.fuelRatio - fuelUsed);
  const wheelSpin = state.wheelSpin + (speed * clampedDt) / spec.wheelRadius;

  return {
    ...state,
    x,
    y,
    z,
    yaw,
    speed,
    steerAngle,
    pitch,
    roll,
    gear,
    rpmRatio,
    wheelSpin,
    fuelRatio,
    distanceMeters: state.distanceMeters + stepDist,
    braking,
    reversing,
    collidedSpeedDrop: 0,
  };
}

export function formatGearLabel(gear: number): string {
  if (gear === -1) return 'R';
  if (gear === 0) return 'N';
  return String(gear);
}

export function computeHeadingDeg(yaw: number): number {
  // yaw=0 -> North (0°), yaw=-PI/2 -> East (90°), yaw=PI -> South (180°), yaw=PI/2 -> West (270°)
  const raw = ((-yaw * 180) / Math.PI) % 360;
  return (raw + 360) % 360;
}

export function computeCompassLabel(headingDeg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round((((headingDeg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

export function resolveObstacleCollision(
  state: VehicleState,
  radius: number,
  obsX: number,
  obsZ: number,
  obsRadius: number,
): boolean {
  const dx = state.x - obsX;
  const dz = state.z - obsZ;
  const minDist = radius + obsRadius;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDist * minDist || distSq < 0.0001) return false;
  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const nz = dz / dist;
  const push = minDist - dist;
  state.x += nx * push;
  state.z += nz * push;
  const impactSpeed = Math.abs(state.speed);
  if (impactSpeed > 1.2) {
    state.collidedSpeedDrop = Math.max(state.collidedSpeedDrop, impactSpeed);
    const dmg = Math.min(0.18, impactSpeed * 0.0045);
    state.damageRatio = Math.min(1, state.damageRatio + dmg);
    state.speed *= -0.22;
  } else {
    state.speed *= 0.25;
  }
  return true;
}
