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
  // Smoothed driver inputs & dynamic suspension/drivetrain states
  throttleSmoothed: number;
  brakeSmoothed: number;
  steerInputSmoothed: number;
  yawVel: number; // smoothed yaw rate (rad/s)
  longAccelSmoothed: number; // m/s^2 smoothed for calm suspension dive/squat
  latAccelSmoothed: number; // m/s^2 smoothed for calm roll/lean
  pitchVel: number; // rad/s
  rollVel: number; // rad/s
  verticalVel: number; // m/s
  shiftTimer: number; // remaining seconds of soft torque blend during gear shift
  surfacePhase: number; // deterministic phase for gentle off-road compliance
}

export interface HandlingProfile {
  kind: 'hatchback' | 'sedan' | 'suv' | 'motorcycle' | 'auto' | 'bus' | 'truck';
  // Pedal & drivetrain response
  throttleAttack: number; // exp rate 1/s
  throttleRelease: number;
  brakeAttack: number;
  brakeRelease: number;
  engineBrakeMs2: number;
  rollingResistanceMs2: number;
  aeroDragCoeff: number;
  shiftDurationSec: number;
  shiftTorqueFloor: number; // 0..1 soft torque retention during shift
  // Braking weight factor (higher mass = longer stopping distance)
  brakeWeightFactor: number;
  handbrakeMultiplier: number;
  // Steering feel & high-speed attenuation
  steerTurnInRate: number; // exp rate 1/s turning away from center
  steerReturnRate: number; // exp rate 1/s self-centering toward center
  steerInputRate: number; // exp rate 1/s shaping raw keyboard/touch step
  steerCurveSpeedK: number; // higher = stronger attenuation as speed rises
  steerCurvePower: number;
  minSteerFloor: number; // minimum ratio at highway speed
  yawResponse: number; // exp rate 1/s for yaw inertia damping
  maxYawRate: number; // rad/s ceiling
  maxLatG: number; // m/s^2 lateral grip envelope
  // Suspension spring-damper parameters (omega = natural freq rad/s, zeta = damping ratio)
  pitchOmega: number;
  pitchZeta: number;
  pitchScale: number;
  pitchMax: number;
  rollOmega: number;
  rollZeta: number;
  rollScale: number;
  rollMax: number;
  groundOmega: number;
  groundZeta: number;
  offRoadBounceAmp: number;
  // Speed caps
  maxReverseMs: number;
  // Collision restitution & slide
  headOnRebound: number;
  massFactor: number;
}

const MAX_SUBSTEP = 1 / 120;
const MAX_FRAME_DT = 0.05;

function expLerp(current: number, target: number, rate: number, dt: number): number {
  const alpha = 1 - Math.exp(-rate * dt);
  return current + (target - current) * alpha;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function stepSpringDamper(
  pos: number,
  vel: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
): [number, number] {
  const disp = pos - target;
  const accel = -omega * omega * disp - 2 * zeta * omega * vel;
  const nextVel = vel + accel * dt;
  const nextPos = pos + nextVel * dt;
  return [nextPos, nextVel];
}

export function getHandlingProfile(spec: VehicleSpec): HandlingProfile {
  const style = spec.bodyStyle;
  const topSpeedMs = spec.topSpeedKmh / 3.6;

  if (spec.category === 'motorcycle') {
    const isSport = style === 'sports_bike';
    const isScooter = style === 'scooter' || style === 'e_scooter';
    const isCruiser = style === 'cruiser_bike';
    return {
      kind: 'motorcycle',
      throttleAttack: isSport ? 6.4 : isScooter ? 5.2 : 5.0,
      throttleRelease: 7.2,
      brakeAttack: 7.8,
      brakeRelease: 8.5,
      engineBrakeMs2: isScooter ? 1.15 : 1.55,
      rollingResistanceMs2: 0.72,
      aeroDragCoeff: isSport ? 0.95 : 1.15,
      shiftDurationSec: 0.16,
      shiftTorqueFloor: 0.42,
      brakeWeightFactor: isSport ? 1.02 : 0.92,
      handbrakeMultiplier: 1.08,
      steerTurnInRate: isSport ? 5.8 : isScooter ? 5.4 : 4.6,
      steerReturnRate: isSport ? 7.2 : 6.4,
      steerInputRate: isSport ? 9.5 : 8.2,
      steerCurveSpeedK: isSport ? 0.145 : isCruiser ? 0.135 : 0.14,
      steerCurvePower: 1.48,
      minSteerFloor: 0.068,
      yawResponse: isSport ? 9.2 : isCruiser ? 7.2 : 8.0,
      maxYawRate: isSport ? 2.05 : isScooter ? 1.95 : 1.78,
      maxLatG: isSport ? 8.2 : isCruiser ? 6.5 : 6.9,
      pitchOmega: 7.8,
      pitchZeta: 0.92,
      pitchScale: 0.0052,
      pitchMax: 0.065,
      rollOmega: isSport ? 7.6 : 6.4,
      rollZeta: 0.9,
      rollScale: isSport ? 0.044 : isScooter ? 0.036 : 0.038,
      rollMax: isSport ? 0.42 : 0.34,
      groundOmega: 15,
      groundZeta: 1.05,
      offRoadBounceAmp: 0.012,
      maxReverseMs: 1.15, // ~4.1 km/h walking push-back
      headOnRebound: 0.06,
      massFactor: 0.65,
    };
  }

  if (spec.category === 'auto') {
    const isErickshaw = style === 'e_rickshaw';
    return {
      kind: 'auto',
      throttleAttack: isErickshaw ? 3.8 : 4.4,
      throttleRelease: 5.5,
      brakeAttack: 6.2,
      brakeRelease: 7.0,
      engineBrakeMs2: 1.05,
      rollingResistanceMs2: 0.88,
      aeroDragCoeff: 1.45,
      shiftDurationSec: 0.22,
      shiftTorqueFloor: 0.4,
      brakeWeightFactor: 0.82,
      handbrakeMultiplier: 1.04,
      steerTurnInRate: 4.4,
      steerReturnRate: 5.6,
      steerInputRate: 7.0,
      steerCurveSpeedK: 0.145,
      steerCurvePower: 1.5,
      minSteerFloor: 0.095,
      yawResponse: 6.6,
      maxYawRate: 1.52,
      maxLatG: isErickshaw ? 3.9 : 4.4, // Lower 3-wheeler stability in sharp turns
      pitchOmega: 5.8,
      pitchZeta: 0.85,
      pitchScale: 0.0062,
      pitchMax: 0.06,
      rollOmega: 5.2,
      rollZeta: 0.78, // Noticeably softer/tippier feel on sharp corners
      rollScale: isErickshaw ? 0.022 : 0.019,
      rollMax: 0.135,
      groundOmega: 12,
      groundZeta: 0.98,
      offRoadBounceAmp: 0.018,
      maxReverseMs: 2.9, // ~10.4 km/h
      headOnRebound: 0.08,
      massFactor: 0.8,
    };
  }

  if (spec.category === 'bus') {
    const isCoach = style === 'intercity_coach';
    return {
      kind: 'bus',
      throttleAttack: isCoach ? 2.4 : 2.1,
      throttleRelease: 3.4,
      brakeAttack: 3.8, // Gradual air-brake build-up
      brakeRelease: 4.8,
      engineBrakeMs2: 0.65,
      rollingResistanceMs2: 0.56,
      aeroDragCoeff: isCoach ? 1.45 : 1.75,
      shiftDurationSec: 0.34,
      shiftTorqueFloor: 0.35,
      brakeWeightFactor: isCoach ? 0.56 : 0.52, // Heavy mass -> longer predictable stopping distance
      handbrakeMultiplier: 1.02,
      steerTurnInRate: 2.35,
      steerReturnRate: 3.1,
      steerInputRate: 4.2,
      steerCurveSpeedK: 0.125,
      steerCurvePower: 1.38,
      minSteerFloor: 0.135,
      yawResponse: 4.2,
      maxYawRate: isCoach ? 0.82 : 0.9, // Wide heavy bus turning arc
      maxLatG: isCoach ? 4.3 : 3.9,
      pitchOmega: 4.4,
      pitchZeta: 0.88,
      pitchScale: isCoach ? 0.0068 : 0.0074,
      pitchMax: 0.055,
      rollOmega: 3.8,
      rollZeta: 0.84,
      rollScale: isCoach ? 0.016 : 0.019,
      rollMax: 0.11,
      groundOmega: 9.5,
      groundZeta: 1.02,
      offRoadBounceAmp: 0.01,
      maxReverseMs: 5.0, // ~18 km/h
      headOnRebound: 0.03,
      massFactor: 1.85,
    };
  }

  if (spec.category === 'truck') {
    const isHeavy = style === 'heavy_truck';
    const isPickup = style === 'pickup_truck';
    return {
      kind: 'truck',
      throttleAttack: isHeavy ? 1.95 : isPickup ? 3.4 : 2.9,
      throttleRelease: isHeavy ? 3.0 : 4.2,
      brakeAttack: isHeavy ? 3.3 : 4.8,
      brakeRelease: 4.6,
      engineBrakeMs2: isHeavy ? 0.62 : 0.88,
      rollingResistanceMs2: isHeavy ? 0.54 : 0.68,
      aeroDragCoeff: isHeavy ? 1.65 : 1.32,
      shiftDurationSec: isHeavy ? 0.36 : 0.25,
      shiftTorqueFloor: isHeavy ? 0.32 : 0.38,
      brakeWeightFactor: isHeavy ? 0.48 : isPickup ? 0.72 : 0.68, // Longest stopping distance on heavy 6-wheel carrier
      handbrakeMultiplier: 1.02,
      steerTurnInRate: isHeavy ? 2.15 : isPickup ? 3.6 : 3.4,
      steerReturnRate: isHeavy ? 2.8 : 4.5,
      steerInputRate: isHeavy ? 3.9 : 5.8,
      steerCurveSpeedK: isHeavy ? 0.13 : 0.11,
      steerCurvePower: 1.38,
      minSteerFloor: isHeavy ? 0.12 : 0.115,
      yawResponse: isHeavy ? 3.9 : 5.4,
      maxYawRate: isHeavy ? 0.84 : isPickup ? 1.26 : 1.32,
      maxLatG: isHeavy ? 3.8 : 5.2,
      pitchOmega: isHeavy ? 4.3 : 5.2,
      pitchZeta: 0.9,
      pitchScale: isHeavy ? 0.0062 : 0.0056,
      pitchMax: 0.052,
      rollOmega: isHeavy ? 4.0 : 4.8,
      rollZeta: 0.86,
      rollScale: isHeavy ? 0.015 : 0.012,
      rollMax: 0.095,
      groundOmega: isHeavy ? 9.5 : 11,
      groundZeta: 1.04,
      offRoadBounceAmp: 0.011,
      maxReverseMs: isHeavy ? 5.6 : 6.0,
      headOnRebound: 0.025,
      massFactor: isHeavy ? 2.0 : 1.35,
    };
  }

  // Passenger cars differentiated into SUV, Sedan, and Hatchback
  const isSuv = style === 'suv' || style === 'offroad_4x4' || style === 'large_suv';
  const isSedan = style === 'sedan';
  const isEv = spec.fuelType === 'electric';

  if (isSuv) {
    const isLarge = style === 'large_suv';
    const is4x4 = style === 'offroad_4x4';
    return {
      kind: 'suv',
      throttleAttack: isLarge ? 3.9 : 4.4,
      throttleRelease: 5.0,
      brakeAttack: 5.8,
      brakeRelease: 6.8,
      engineBrakeMs2: 0.92,
      rollingResistanceMs2: 0.72,
      aeroDragCoeff: is4x4 ? 1.28 : 1.14,
      shiftDurationSec: 0.24,
      shiftTorqueFloor: 0.42,
      brakeWeightFactor: isLarge ? 0.78 : is4x4 ? 0.8 : 0.85,
      handbrakeMultiplier: 1.12,
      steerTurnInRate: isLarge ? 3.8 : 4.2,
      steerReturnRate: 5.6,
      steerInputRate: 6.8,
      steerCurveSpeedK: 0.112,
      steerCurvePower: 1.38,
      minSteerFloor: 0.105,
      yawResponse: 6.2,
      maxYawRate: isLarge ? 1.34 : 1.46,
      maxLatG: is4x4 ? 5.9 : 6.4,
      pitchOmega: 5.4,
      pitchZeta: 0.9,
      pitchScale: 0.0056,
      pitchMax: 0.055,
      rollOmega: 4.8,
      rollZeta: 0.82, // Moderate, unmistakable SUV body roll
      rollScale: isLarge ? 0.014 : is4x4 ? 0.0155 : 0.0125,
      rollMax: 0.098,
      groundOmega: 11.5,
      groundZeta: 1.0,
      offRoadBounceAmp: 0.009,
      maxReverseMs: Math.min(7.2, topSpeedMs * 0.22),
      headOnRebound: 0.07,
      massFactor: isLarge ? 1.25 : 1.12,
    };
  }

  if (isSedan) {
    return {
      kind: 'sedan',
      throttleAttack: 4.9,
      throttleRelease: 5.8,
      brakeAttack: 6.6,
      brakeRelease: 7.4,
      engineBrakeMs2: 0.9,
      rollingResistanceMs2: 0.64,
      aeroDragCoeff: 0.92,
      shiftDurationSec: 0.2,
      shiftTorqueFloor: 0.45,
      brakeWeightFactor: 0.93,
      handbrakeMultiplier: 1.16,
      steerTurnInRate: 4.8,
      steerReturnRate: 6.5,
      steerInputRate: 7.8,
      steerCurveSpeedK: 0.11,
      steerCurvePower: 1.42,
      minSteerFloor: 0.095,
      yawResponse: 7.4,
      maxYawRate: 1.56,
      maxLatG: 7.6,
      pitchOmega: 6.4,
      pitchZeta: 0.94,
      pitchScale: 0.0044,
      pitchMax: 0.046,
      rollOmega: 6.2,
      rollZeta: 0.92,
      rollScale: 0.0085,
      rollMax: 0.072,
      groundOmega: 13.0,
      groundZeta: 1.02,
      offRoadBounceAmp: 0.01,
      maxReverseMs: Math.min(7.5, topSpeedMs * 0.22),
      headOnRebound: 0.075,
      massFactor: 1.05,
    };
  }

  // Light, nimble Hatchbacks (incl. Tallboy CNG & EV Crossover)
  return {
    kind: 'hatchback',
    throttleAttack: isEv ? 6.2 : 5.1,
    throttleRelease: isEv ? 6.8 : 6.0,
    brakeAttack: 6.8,
    brakeRelease: 7.6,
    engineBrakeMs2: isEv ? 1.25 : 0.94,
    rollingResistanceMs2: 0.68,
    aeroDragCoeff: 1.0,
    shiftDurationSec: isEv ? 0.06 : 0.19,
    shiftTorqueFloor: isEv ? 0.82 : 0.46,
    brakeWeightFactor: style === 'ev_hatch' ? 0.94 : 1.0,
    handbrakeMultiplier: 1.18,
    steerTurnInRate: 5.4,
    steerReturnRate: 7.0,
    steerInputRate: 8.6,
    steerCurveSpeedK: 0.106,
    steerCurvePower: 1.4,
    minSteerFloor: 0.1,
    yawResponse: 8.0,
    maxYawRate: 1.68,
    maxLatG: 7.3,
    pitchOmega: 6.5,
    pitchZeta: 0.93,
    pitchScale: 0.0046,
    pitchMax: 0.048,
    rollOmega: 6.0,
    rollZeta: 0.88,
    rollScale: style === 'tallboy' ? 0.0115 : 0.009,
    rollMax: style === 'tallboy' ? 0.082 : 0.07,
    groundOmega: 13.0,
    groundZeta: 1.02,
    offRoadBounceAmp: 0.011,
    maxReverseMs: Math.min(7.2, topSpeedMs * 0.22),
    headOnRebound: 0.08,
    massFactor: 0.95,
  };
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
    throttleSmoothed: 0,
    brakeSmoothed: 0,
    steerInputSmoothed: 0,
    yawVel: 0,
    longAccelSmoothed: 0,
    latAccelSmoothed: 0,
    pitchVel: 0,
    rollVel: 0,
    verticalVel: 0,
    shiftTimer: 0,
    surfacePhase: 0,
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

/** Smooth bell-like engine torque curve across normalized RPM within the current gear. */
function computeTorqueFactor(spec: VehicleSpec, rpmRatio: number, gear: number): number {
  if (spec.fuelType === 'electric') {
    // Smooth instant electric torque that tapers gently near top speed
    return rpmRatio < 0.72 ? 1.0 : 1.0 - ((rpmRatio - 0.72) / 0.28) * 0.28;
  }
  const gearScale = gear <= 1 ? 1.12 : gear === 2 ? 0.98 : gear === 3 ? 0.86 : gear === 4 ? 0.76 : 0.66;
  // Gentle launch pickup avoiding harsh zero-RPM jolt, strong midrange, soft top-end taper
  let band = 1.0;
  if (rpmRatio < 0.22) {
    band = 0.76 + (rpmRatio / 0.22) * 0.24;
  } else if (rpmRatio <= 0.72) {
    band = 1.0 + Math.sin(((rpmRatio - 0.22) / 0.5) * Math.PI) * 0.08;
  } else {
    band = 1.0 - ((rpmRatio - 0.72) / 0.28) * 0.22;
  }
  return gearScale * band;
}

function stepPhysicsSub(
  s: VehicleState,
  spec: VehicleSpec,
  profile: HandlingProfile,
  input: VehicleInput,
  dt: number,
  options: {
    transmission: TransmissionMode;
    weather: WeatherMode;
    onRoad: boolean;
    targetGroundY: number;
  },
): void {
  const topSpeedMs = spec.topSpeedKmh / 3.6;
  const maxReverseMs = profile.maxReverseMs;
  const isBike = spec.category === 'motorcycle';
  const grip = getWeatherGripMultiplier(options.weather) * (options.onRoad ? 1.0 : profile.kind === 'suv' ? 0.84 : 0.74);

  const hasFuel = s.fuelRatio > 0.002;
  const rawThrottle = hasFuel ? clamp(input.throttle, 0, 1) : 0;
  const rawBrake = clamp(input.brake, 0, 1);
  const rawSteer = clamp(input.steer, -1, 1);

  // 1. Progressive pedal & steering input smoothing (eliminates keyboard/touch step jerks)
  const thrRate = rawThrottle > s.throttleSmoothed ? profile.throttleAttack : profile.throttleRelease;
  const brkRate = rawBrake > s.brakeSmoothed ? profile.brakeAttack : profile.brakeRelease;
  s.throttleSmoothed = expLerp(s.throttleSmoothed, rawThrottle, thrRate, dt);
  s.brakeSmoothed = expLerp(s.brakeSmoothed, rawBrake, brkRate, dt);
  if (s.throttleSmoothed < 0.002 && rawThrottle === 0) s.throttleSmoothed = 0;
  if (s.brakeSmoothed < 0.002 && rawBrake === 0) s.brakeSmoothed = 0;

  // Centering returns smoothly and slightly faster as speed rises
  const steerCentering = Math.abs(rawSteer) < Math.abs(s.steerInputSmoothed);
  const inputSteerRate = steerCentering
    ? profile.steerInputRate * (1.12 + Math.min(0.45, Math.abs(s.speed) * 0.02))
    : profile.steerInputRate;
  s.steerInputSmoothed = expLerp(s.steerInputSmoothed, rawSteer, inputSteerRate, dt);
  if (Math.abs(s.steerInputSmoothed) < 0.002 && rawSteer === 0) s.steerInputSmoothed = 0;

  const prevSpeed = s.speed;
  const numGears = spec.gearRatios.length;
  let gear = s.gear;
  let speed = s.speed;
  let braking = false;
  let reversing = false;

  // 2. Smooth automatic gear shifting with hysteresis (no oscillation / hunting)
  if (s.shiftTimer > 0) {
    s.shiftTimer = Math.max(0, s.shiftTimer - dt);
  }
  if (options.transmission === 'auto') {
    const prevGear = gear;
    if (speed < -0.25 || (Math.abs(speed) <= 0.35 && rawBrake > 0.05 && rawThrottle < 0.05)) {
      gear = -1;
    } else if (Math.abs(speed) < 0.2 && rawThrottle < 0.04 && rawBrake < 0.04) {
      gear = 0;
    } else {
      if (gear <= 0) gear = 1;
      const speedFrac = Math.max(0, speed / topSpeedMs);
      // Upshift threshold vs lower downshift threshold (hysteresis gap = 0.14)
      if (gear < numGears && speedFrac > spec.gearRatios[gear - 1] * 0.94) {
        gear += 1;
      } else if (gear > 1 && speedFrac < spec.gearRatios[gear - 2] * 0.72) {
        gear -= 1;
      }
    }
    if (gear !== prevGear && prevGear >= 1 && gear >= 1) {
      s.shiftTimer = profile.shiftDurationSec;
    }
  } else {
    gear = Math.max(-1, Math.min(numGears, gear));
  }

  // Soft torque blend during upshifts/downshifts so gear changes glide smoothly
  const shiftBlend = s.shiftTimer > 0
    ? profile.shiftTorqueFloor + (1 - profile.shiftTorqueFloor) * (1 - s.shiftTimer / Math.max(0.05, profile.shiftDurationSec))
    : 1.0;

  // 3. Longitudinal acceleration, progressive braking, reverse, engine braking & aero drag
  const effBrakeDecel = spec.brakeMs2 * profile.brakeWeightFactor * grip;
  const effThrottle = s.throttleSmoothed;
  const effBrake = s.brakeSmoothed;

  if (input.handbrake) {
    braking = Math.abs(speed) > 0.15;
    const decel = effBrakeDecel * profile.handbrakeMultiplier;
    if (Math.abs(speed) <= decel * dt) speed = 0;
    else speed -= Math.sign(speed) * decel * dt;
  } else {
    // Drive torque (only when throttle applied)
    if (effThrottle > 0.005) {
      if (speed < -0.15) {
        braking = true;
        speed = Math.min(0, speed + effBrakeDecel * Math.max(0.35, effThrottle) * dt);
      } else if (options.transmission === 'manual' && gear === -1) {
        reversing = true;
        const revAccel = spec.accelMs2 * 0.42 * grip;
        speed = Math.max(-maxReverseMs, speed - revAccel * effThrottle * dt);
      } else if (options.transmission === 'manual' && gear === 0) {
        // Neutral revs without driving wheels
      } else {
        const activeGear = Math.max(1, gear);
        const gIdx = Math.min(numGears - 1, activeGear - 1);
        const gearCap = topSpeedMs * spec.gearRatios[gIdx];
        const torqueFactor = computeTorqueFactor(spec, s.rpmRatio, activeGear);
        // Gentle top-speed taper so car settles calmly onto top speed instead of hitting a wall
        const topHeadroom = clamp((topSpeedMs - speed) / Math.max(3, topSpeedMs * 0.12), 0, 1);
        const accel = spec.accelMs2 * torqueFactor * shiftBlend * grip * effThrottle * topHeadroom;
        speed += accel * dt;
        if (options.transmission === 'manual' && speed > gearCap) {
          speed = expLerp(speed, gearCap, 4.5, dt);
        }
      }
    }

    // Service braking & reverse engagement
    if (effBrake > 0.005) {
      if (speed > 0.3) {
        braking = true;
        const stopDecel = effBrakeDecel * (0.22 + 0.78 * effBrake);
        speed = Math.max(0, speed - stopDecel * dt);
      } else if (options.transmission === 'auto' || gear === -1) {
        if (rawBrake > 0.02 || speed < -0.05) {
          reversing = true;
          const revHeadroom = clamp((maxReverseMs + speed) / Math.max(0.6, maxReverseMs * 0.35), 0, 1);
          const revAccel = spec.accelMs2 * 0.42 * grip * revHeadroom;
          speed = Math.max(-maxReverseMs, speed - revAccel * effBrake * dt);
          if (options.transmission === 'auto') gear = -1;
        }
      } else {
        speed = Math.max(0, speed - effBrakeDecel * 0.55 * effBrake * dt);
      }
    }
  }

  // Rolling resistance, smooth engine braking on lift-off, and quadratic aero drag
  const rolling = options.onRoad ? profile.rollingResistanceMs2 : profile.rollingResistanceMs2 * 2.4;
  const drag = 0.00055 * speed * Math.abs(speed) * profile.aeroDragCoeff;
  const coasting = effThrottle < 0.02 && effBrake < 0.02 && !input.handbrake;
  if (coasting) {
    const engineBrake = profile.engineBrakeMs2 * clamp(Math.abs(speed) / 6, 0.2, 1.0);
    const totalCoast = (rolling + engineBrake * 0.55 + Math.abs(drag)) * dt;
    if (Math.abs(speed) <= totalCoast) speed = 0;
    else speed -= Math.sign(speed) * totalCoast;
  } else {
    speed -= (rolling * 0.22 * Math.sign(speed) + drag) * dt;
  }
  speed = clamp(speed, -maxReverseMs, topSpeedMs);

  // 4. Progressive, speed-dependent steering with smooth self-centering
  const absSpeed = Math.abs(speed);
  const absIn = Math.abs(s.steerInputSmoothed);
  // Soft center response curve gives calm highway precision without dead feeling
  const curvedSteer = Math.sign(s.steerInputSmoothed) * (0.58 * absIn + 0.42 * Math.pow(absIn, 1.85));
  const steerSpeedFactor = 1 / (1 + Math.pow(absSpeed * profile.steerCurveSpeedK, profile.steerCurvePower));
  const effectiveSteerRatio = profile.minSteerFloor + (1 - profile.minSteerFloor) * steerSpeedFactor;
  const targetSteerAngle = curvedSteer * spec.maxSteerRad * effectiveSteerRatio;

  const returningToCenter = Math.abs(targetSteerAngle) < Math.abs(s.steerAngle);
  const wheelRate = returningToCenter
    ? profile.steerReturnRate * (1 + Math.min(0.65, absSpeed * 0.022))
    : profile.steerTurnInRate;
  s.steerAngle = expLerp(s.steerAngle, targetSteerAngle, wheelRate, dt);
  if (Math.abs(s.steerAngle) < 0.0005 && rawSteer === 0) s.steerAngle = 0;

  // 5. Lateral-grip-limited bicycle kinematics with yaw inertia damping
  let targetYawVel = 0;
  if (absSpeed > 0.04) {
    const rawAngularVel = (speed / spec.wheelBase) * Math.tan(s.steerAngle);
    const handbrakeDrift = input.handbrake ? (profile.kind === 'bus' || profile.kind === 'truck' ? 1.08 : 1.24) : 1.0;
    const handlingFactor = 0.88 + (spec.handling / 10) * 0.18;
    const latGripCeiling = (profile.maxLatG * grip) / Math.max(2.5, absSpeed);
    const effectiveMaxYaw = Math.min(profile.maxYawRate, input.handbrake ? latGripCeiling * 1.28 : latGripCeiling);
    targetYawVel = clamp(rawAngularVel * handbrakeDrift * handlingFactor, -effectiveMaxYaw, effectiveMaxYaw);
  }
  s.yawVel = expLerp(s.yawVel, targetYawVel, profile.yawResponse, dt);
  if (absSpeed < 0.05 && Math.abs(s.yawVel) < 0.002) s.yawVel = 0;
  s.yaw += s.yawVel * dt;

  // Forward direction in Three.js where yaw=0 faces -Z
  const fwdX = -Math.sin(s.yaw);
  const fwdZ = -Math.cos(s.yaw);
  const dx = fwdX * speed * dt;
  const dz = fwdZ * speed * dt;
  const stepDist = Math.hypot(dx, dz);

  s.x += dx;
  s.z += dz;
  s.speed = speed;

  // 6. Damped second-order suspension (smooth dive, squat, roll/lean & road height tracking)
  const rawLongAccel = dt > 0 ? (speed - prevSpeed) / dt : 0;
  const clampedLongAccel = clamp(rawLongAccel, -16, 12);
  s.longAccelSmoothed = expLerp(s.longAccelSmoothed, clampedLongAccel, 9.5, dt);

  const rawLatAccel = speed * s.yawVel; // m/s^2 centripetal lateral acceleration
  s.latAccelSmoothed = expLerp(s.latAccelSmoothed, clamp(rawLatAccel, -14, 14), 8.5, dt);

  const targetPitch = clamp(-s.longAccelSmoothed * profile.pitchScale, -profile.pitchMax, profile.pitchMax);
  const [nextPitch, nextPitchVel] = stepSpringDamper(s.pitch, s.pitchVel, targetPitch, profile.pitchOmega, profile.pitchZeta, dt);
  s.pitch = clamp(nextPitch, -profile.pitchMax * 1.15, profile.pitchMax * 1.15);
  s.pitchVel = clamp(nextPitchVel, -2.5, 2.5);

  // Motorcycles lean INTO the turn (+roll on +yaw left turn); cars/SUVs/autos/buses roll slightly outward
  const targetRoll = isBike
    ? clamp(s.latAccelSmoothed * profile.rollScale, -profile.rollMax, profile.rollMax)
    : clamp(-s.latAccelSmoothed * profile.rollScale, -profile.rollMax, profile.rollMax);
  const [nextRoll, nextRollVel] = stepSpringDamper(s.roll, s.rollVel, targetRoll, profile.rollOmega, profile.rollZeta, dt);
  s.roll = clamp(nextRoll, -profile.rollMax * 1.15, profile.rollMax * 1.15);
  s.rollVel = clamp(nextRollVel, -3.0, 3.0);

  // Subtle off-road compliance only (paved roads stay buttery calm with zero artificial bouncing!)
  let roadTargetY = options.targetGroundY;
  if (!options.onRoad && absSpeed > 0.8) {
    s.surfacePhase += absSpeed * dt * 2.1;
    roadTargetY += Math.sin(s.surfacePhase) * Math.min(1, absSpeed / 12) * profile.offRoadBounceAmp;
  }
  const [nextY, nextVertVel] = stepSpringDamper(s.y, s.verticalVel, roadTargetY, profile.groundOmega, profile.groundZeta, dt);
  // Safety clamp so sudden bridge/curb teleports settle cleanly without overshoot
  if (Math.abs(nextY - options.targetGroundY) > 1.25) {
    s.y = options.targetGroundY + Math.sign(nextY - options.targetGroundY) * 1.25;
    s.verticalVel = 0;
  } else {
    s.y = nextY;
    s.verticalVel = clamp(nextVertVel, -4.0, 4.0);
  }

  // 7. Smooth engine RPM ratio for audio and tachometer
  let targetRpm = 0.14;
  if (gear === -1) {
    targetRpm = Math.min(1, 0.16 + Math.abs(speed / maxReverseMs) * 0.72);
  } else if (gear === 0) {
    targetRpm = Math.min(1, 0.14 + effThrottle * 0.68);
  } else {
    const gIdx = Math.max(0, Math.min(numGears - 1, gear - 1));
    const gMax = topSpeedMs * spec.gearRatios[gIdx];
    const gMin = gIdx === 0 ? 0 : topSpeedMs * spec.gearRatios[gIdx - 1] * 0.56;
    targetRpm = clamp((absSpeed - gMin) / Math.max(1, gMax - gMin), 0.15, 0.98);
  }
  s.rpmRatio = expLerp(s.rpmRatio, targetRpm, 9.0, dt);

  const fuelUsed = ((stepDist / 1000) * spec.fuelBurnPerKm) / spec.maxFuelLiters;
  s.fuelRatio = Math.max(0, s.fuelRatio - fuelUsed);
  s.wheelSpin += (speed * dt) / spec.wheelRadius;
  s.distanceMeters += stepDist;
  s.gear = gear;
  s.braking = braking;
  s.reversing = reversing;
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
  const clampedDt = clamp(dt, 0, MAX_FRAME_DT);
  const profile = getHandlingProfile(spec);
  // Clone safely (also fills defaults if a caller created a legacy partial VehicleState)
  const next: VehicleState = {
    ...state,
    throttleSmoothed: state.throttleSmoothed ?? 0,
    brakeSmoothed: state.brakeSmoothed ?? 0,
    steerInputSmoothed: state.steerInputSmoothed ?? 0,
    yawVel: state.yawVel ?? 0,
    longAccelSmoothed: state.longAccelSmoothed ?? 0,
    latAccelSmoothed: state.latAccelSmoothed ?? 0,
    pitchVel: state.pitchVel ?? 0,
    rollVel: state.rollVel ?? 0,
    verticalVel: state.verticalVel ?? 0,
    shiftTimer: state.shiftTimer ?? 0,
    surfacePhase: state.surfacePhase ?? 0,
    collidedSpeedDrop: 0,
  };

  if (clampedDt <= 0) return next;

  // Fixed-maximum substepping guarantees identical handling at 30 Hz, 60 Hz, 120 Hz & 144 Hz
  const steps = Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP));
  const subDt = clampedDt / steps;
  for (let i = 0; i < steps; i++) {
    stepPhysicsSub(next, spec, profile, input, subDt, options);
  }
  return next;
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

function applyObstacleContactResponse(
  state: VehicleState,
  nx: number,
  nz: number,
  penetration: number,
): boolean {
  // Tiny extra push margin prevents immediate re-penetration on the next frame
  const push = penetration + 0.03;
  state.x += nx * push;
  state.z += nz * push;

  const fwdX = -Math.sin(state.yaw);
  const fwdZ = -Math.cos(state.yaw);
  const motionSign = state.speed >= 0 ? 1 : -1;
  const intoDot = -(fwdX * motionSign * nx + fwdZ * motionSign * nz);
  const impactSpeed = Math.abs(state.speed);

  if (intoDot > 0.52) {
    // Direct front/rear impact: realistic speed loss with gentle soft rebound (never violent ping-pong)
    if (impactSpeed > 1.2) {
      const drop = impactSpeed * (0.68 + 0.25 * intoDot);
      state.collidedSpeedDrop = Math.max(state.collidedSpeedDrop, drop);
      state.damageRatio = Math.min(1, state.damageRatio + Math.min(0.16, drop * 0.0042));
      state.speed = impactSpeed > 4.2 ? -state.speed * 0.1 : 0;
    } else {
      state.speed = 0;
    }
    state.yawVel *= 0.25;
  } else if (intoDot > 0.02) {
    // Glancing scrape: slide smoothly forward along tangent instead of bouncing backward or sticking
    const scrapeRatio = Math.min(0.32, intoDot * 0.45);
    const drop = impactSpeed * scrapeRatio;
    state.speed -= Math.sign(state.speed) * drop;
    if (drop > 0.8) {
      state.collidedSpeedDrop = Math.max(state.collidedSpeedDrop, drop);
      state.damageRatio = Math.min(1, state.damageRatio + drop * 0.0028);
    }
    // Gentle outward yaw deflection guides nose smoothly clear of the obstacle
    const cross = fwdX * nz - fwdZ * nx;
    const deflect = Math.sign(cross) * Math.min(0.045, intoDot * 0.08 * Math.min(1, impactSpeed / 5));
    state.yaw += deflect;
    state.yawVel *= 0.4;
  } else {
    // Moving away / brushing side — minimal damping only
    state.speed *= 0.94;
  }

  return true;
}

/**
 * Resolves circle-vs-circle collisions with smooth glancing-scrape sliding,
 * outward clearance margin (prevents sticking), and soft head-on rebound.
 */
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
  return applyObstacleContactResponse(state, dx / dist, dz / dist, minDist - dist);
}

/**
 * Exact vehicle-circle vs oriented-box (OBB) collision matching Three.js rotation.y = yaw
 * and BoxGeometry(halfX*2, h, halfZ*2). Eliminates invisible circle overhangs into roads.
 */
export function resolveObbCollision(
  state: VehicleState,
  radius: number,
  cx: number,
  cz: number,
  halfX: number,
  halfZ: number,
  cosY: number,
  sinY: number,
): boolean {
  const wx = state.x - cx;
  const wz = state.z - cz;
  // World delta -> local box frame (local +X = (cosY, -sinY), local +Z = (sinY, cosY))
  const lx = wx * cosY - wz * sinY;
  const lz = wx * sinY + wz * cosY;

  const clX = Math.max(-halfX, Math.min(halfX, lx));
  const clZ = Math.max(-halfZ, Math.min(halfZ, lz));
  const dlx = lx - clX;
  const dlz = lz - clZ;
  const distSq = dlx * dlx + dlz * dlz;

  if (distSq > radius * radius) return false;

  let nlx = 0;
  let nlz = 0;
  let pen = 0;
  if (distSq > 0.00001) {
    const dist = Math.sqrt(distSq);
    nlx = dlx / dist;
    nlz = dlz / dist;
    pen = radius - dist;
  } else {
    // Center inside box -> push out along shortest axis
    const px = halfX - Math.abs(lx);
    const pz = halfZ - Math.abs(lz);
    if (px < pz) {
      nlx = lx >= 0 ? 1 : -1;
      pen = px + radius;
    } else {
      nlz = lz >= 0 ? 1 : -1;
      pen = pz + radius;
    }
  }

  // Local normal -> world normal
  const nx = nlx * cosY + nlz * sinY;
  const nz = -nlx * sinY + nlz * cosY;
  return applyObstacleContactResponse(state, nx, nz, pen);
}

/**
 * Exact vehicle-circle vs closed 2D polygon building collision (matches real extruded OSM footprints).
 */
export function resolvePolygonCollision(
  state: VehicleState,
  radius: number,
  pts: [number, number][],
): boolean {
  const n = pts.length;
  if (n < 3) return false;

  let inside = false;
  let bestDistSq = Infinity;
  let bestCx = pts[0][0];
  let bestCz = pts[0][1];

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    if ((zi > state.z) !== (zj > state.z) && state.x < ((xj - xi) * (state.z - zi)) / (zj - zi + 1e-12) + xi) {
      inside = !inside;
    }
    const ex = xj - xi;
    const ez = zj - zi;
    const lenSq = ex * ex + ez * ez || 1;
    const t = Math.max(0, Math.min(1, ((state.x - xi) * ex + (state.z - zi) * ez) / lenSq));
    const px = xi + ex * t;
    const pz = zi + ez * t;
    const dSq = (state.x - px) * (state.x - px) + (state.z - pz) * (state.z - pz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestCx = px;
      bestCz = pz;
    }
  }

  if (!inside && bestDistSq >= radius * radius) return false;

  const dist = Math.sqrt(bestDistSq);
  let dx = state.x - bestCx;
  let dz = state.z - bestCz;
  if (dist < 0.0001) {
    dx = 1;
    dz = 0;
  } else {
    dx /= dist;
    dz /= dist;
  }
  const nx = inside ? -dx : dx;
  const nz = inside ? -dz : dz;
  const pen = inside ? dist + radius : radius - dist;
  return applyObstacleContactResponse(state, nx, nz, pen);
}

