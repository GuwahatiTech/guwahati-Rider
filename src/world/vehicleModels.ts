import * as THREE from 'three';
import type { VehicleSpec } from '../game/types';
import {
  createBusDestTexture,
  createLicensePlateTexture,
  createTruckTailBoardTexture,
  type PbrTextureSet,
} from './pbrTextures';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  exteriorCabinGroup: THREE.Group;
  interiorGroup: THREE.Group;
  steeringWheelPivot: THREE.Object3D | null;
  wheelMeshes: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  headlightMats: THREE.MeshStandardMaterial[];
  brakeLightMats: THREE.MeshStandardMaterial[];
  leftIndMats: THREE.MeshStandardMaterial[];
  rightIndMats: THREE.MeshStandardMaterial[];
  paintMat: THREE.MeshPhysicalMaterial;
  headlightBeam: THREE.SpotLight | null;
}

const sharedTexCache: {
  platePrivate: THREE.CanvasTexture | null;
  plateCommercial: THREE.CanvasTexture | null;
  plateEv: THREE.CanvasTexture | null;
  busDest: THREE.CanvasTexture | null;
  coachDest: THREE.CanvasTexture | null;
  truckTailBoard: THREE.CanvasTexture | null;
} = {
  platePrivate: null,
  plateCommercial: null,
  plateEv: null,
  busDest: null,
  coachDest: null,
  truckTailBoard: null,
};

function getPlateTex(variant: boolean | 'private' | 'commercial' | 'ev' = false): THREE.CanvasTexture {
  const mode = variant === true ? 'commercial' : variant === false ? 'private' : variant;
  if (mode === 'ev') {
    if (!sharedTexCache.plateEv) {
      sharedTexCache.plateEv = createLicensePlateTexture('AS 01 EV 0914', 'ev');
    }
    return sharedTexCache.plateEv;
  }
  if (mode === 'commercial') {
    if (!sharedTexCache.plateCommercial) {
      sharedTexCache.plateCommercial = createLicensePlateTexture('AS 01 TC 4021', 'commercial');
    }
    return sharedTexCache.plateCommercial;
  }
  if (!sharedTexCache.platePrivate) {
    sharedTexCache.platePrivate = createLicensePlateTexture('AS 01 GR 2026', 'private');
  }
  return sharedTexCache.platePrivate;
}

function getBusDestTex(coach = false): THREE.CanvasTexture {
  if (coach) {
    if (!sharedTexCache.coachDest) {
      sharedTexCache.coachDest = createBusDestTexture('গুৱাহাটী – নগাঁও · AC EXPRESS', '#5cf2ff');
    }
    return sharedTexCache.coachDest;
  }
  if (!sharedTexCache.busDest) {
    sharedTexCache.busDest = createBusDestTexture('পল্টন বজাৰ · PALTAN BAZAR', '#ffbb38');
  }
  return sharedTexCache.busDest;
}

function getTruckTailBoardTex(): THREE.CanvasTexture {
  if (!sharedTexCache.truckTailBoard) {
    sharedTexCache.truckTailBoard = createTruckTailBoardTexture();
  }
  return sharedTexCache.truckTailBoard;
}

export function disposeVehicleRig(rig: VehicleRig): void {
  const mats = new Set<THREE.Material>();
  rig.root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => mats.add(m));
      else mats.add(mesh.material);
    }
  });
  mats.forEach((m) => m.dispose());
}

/**
 * Create a sculpted 2D side-profile ExtrudeGeometry centered on X axis.
 * Shape coords are `(zForwardNegative, yUp)` -> rotated so profile spans Z, extruded width spans X.
 */
function buildExtrudedProfile(
  pts: [number, number][],
  width: number,
  bevelSize = 0.05,
  bevelThickness = 0.05,
  bevelSegments = 3,
): THREE.ExtrudeGeometry {
  const innerW = Math.max(0.05, width - bevelThickness * 2);
  const shape = new THREE.Shape();
  shape.moveTo(-pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(-pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerW,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 8,
  });
  // Center extrusion along Z, then rotate +90deg around Y so shape X (-Z) maps to world -Z, extrusion Z maps to world X
  geo.translate(0, 0, -innerW * 0.5);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/** Sculpted radial tire + deep dish alloy wheel + 5/6 spokes + brake disc & caliper. */
function makeRealisticWheel(
  radius: number,
  width: number,
  options: {
    spokes?: number;
    isBike?: boolean;
    isDual?: boolean;
    caliperColor?: number;
    rimColor?: number;
    tireTreadNormal?: THREE.CanvasTexture | null;
  } = {},
): THREE.Group {
  const g = new THREE.Group();
  const spokes = options.spokes ?? 5;
  const isBike = options.isBike ?? false;
  const hw = width * 0.5;
  const rimR = radius * (isBike ? 0.68 : 0.64);
  const innerRimR = rimR * 0.88;

  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16181b,
    roughness: 0.86,
    metalness: 0.04,
    normalMap: options.tireTreadNormal ?? undefined,
    normalScale: new THREE.Vector2(0.85, 0.85),
  });
  const alloyMat = new THREE.MeshStandardMaterial({
    color: options.rimColor ?? 0xd0d6dc,
    roughness: 0.22,
    metalness: 0.9,
  });
  const darkInnerMat = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    roughness: 0.55,
    metalness: 0.5,
  });
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x8f969e,
    roughness: 0.34,
    metalness: 0.88,
  });
  const caliperMat = new THREE.MeshStandardMaterial({
    color: options.caliperColor ?? 0x9fa6ac,
    roughness: 0.35,
    metalness: 0.4,
  });

  // Lathe tire carcass profile (rounded realistic sidewalls!)
  const tirePts: THREE.Vector2[] = [
    new THREE.Vector2(rimR * 0.98, -hw * 0.86),
    new THREE.Vector2(radius * 0.88, -hw * 1.02),
    new THREE.Vector2(radius * 0.98, -hw * 0.88),
    new THREE.Vector2(radius, -hw * 0.55),
    new THREE.Vector2(radius, hw * 0.55),
    new THREE.Vector2(radius * 0.98, hw * 0.88),
    new THREE.Vector2(radius * 0.88, hw * 1.02),
    new THREE.Vector2(rimR * 0.98, hw * 0.86),
  ];
  const tireGeo = new THREE.LatheGeometry(tirePts, isBike ? 28 : 24);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  g.add(tire);

  // Dark inner barrel (prevents seeing empty gap through spokes)
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR, rimR, width * 0.72, 20),
    darkInnerMat,
  );
  barrel.rotation.z = Math.PI / 2;
  g.add(barrel);

  // Metallic outer lip ring on both faces
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(rimR * 0.95, radius * 0.042, 8, 24),
      alloyMat,
    );
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * hw * 0.74;
    g.add(lip);

    // Sculpted radiating alloy spokes
    for (let i = 0; i < spokes; i++) {
      const ang = (i / spokes) * Math.PI * 2;
      const spoke = new THREE.Mesh(
        new THREE.BoxGeometry(0.028, innerRimR * 0.96, radius * (isBike ? 0.075 : 0.13)),
        alloyMat,
      );
      spoke.position.set(
        side * hw * 0.68,
        Math.cos(ang) * innerRimR * 0.48,
        Math.sin(ang) * innerRimR * 0.48,
      );
      spoke.rotation.x = ang;
      g.add(spoke);
    }

    // Center hub cap + subtle lug ring
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.16, radius * 0.18, 0.04, 14),
      alloyMat,
    );
    hub.rotation.z = Math.PI / 2;
    hub.position.x = side * hw * 0.72;
    g.add(hub);
  }

  // Dual groove hint for rear commercial bus tires
  if (options.isDual) {
    const groove = new THREE.Mesh(
      new THREE.CylinderGeometry(radius + 0.002, radius + 0.002, 0.045, 24),
      new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 }),
    );
    groove.rotation.z = Math.PI / 2;
    g.add(groove);
  }

  // Ventilated brake rotor & caliper inside outer face
  const rotor = new THREE.Mesh(
    new THREE.CylinderGeometry(rimR * 0.72, rimR * 0.72, 0.032, 20),
    discMat,
  );
  rotor.rotation.z = Math.PI / 2;
  rotor.position.x = hw * 0.35;
  g.add(rotor);

  const caliper = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, rimR * 0.36, rimR * 0.24),
    caliperMat,
  );
  caliper.position.set(hw * 0.44, rimR * 0.46, -rimR * 0.22);
  g.add(caliper);

  return g;
}

/** Build detailed car/SUV/sedan right-hand-drive cockpit interior with high-DPI dials & leather grain. */
function buildCarInterior(
  interiorGroup: THREE.Group,
  spec: VehicleSpec,
  w: number,
  dashY: number,
  dashZ: number,
  pbr?: PbrTextureSet | null,
): THREE.Object3D {
  const dashMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    map: pbr?.dashLeather ?? undefined,
    roughness: 0.82,
    metalness: 0.06,
  });
  const dashAccentMat = new THREE.MeshStandardMaterial({
    color: 0x353c45,
    roughness: 0.38,
    metalness: 0.65,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x24282e,
    roughness: 0.72,
    metalness: 0.08,
  });
  const drvX = spec.cockpitEyeOffset[0];

  // Lower sculpted dashboard slab
  const dashMain = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.34, 0.56), dashMat);
  dashMain.position.set(0, dashY - 0.05, dashZ);
  interiorGroup.add(dashMain);

  // Upper soft-touch stitched brow
  const dashTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.06, 0.5), dashMat);
  dashTop.position.set(0, dashY + 0.14, dashZ - 0.02);
  interiorGroup.add(dashTop);

  // Brushed metallic trim strip across dashboard
  const trimStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.022, 0.03), dashAccentMat);
  trimStrip.position.set(0, dashY + 0.06, dashZ + 0.275);
  interiorGroup.add(trimStrip);

  // Driver instrument cluster binnacle raised cleanly above wheel rim
  const cowlHood = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.15, 0.3), dashMat);
  cowlHood.position.set(drvX, dashY + 0.22, dashZ + 0.09);
  interiorGroup.add(cowlHood);

  const dialMat = pbr?.gaugeClusterCar
    ? new THREE.MeshBasicMaterial({ map: pbr.gaugeClusterCar })
    : new THREE.MeshBasicMaterial({ color: 0x1a2c38 });
  const dialPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), dialMat);
  dialPlane.position.set(drvX, dashY + 0.205, dashZ + 0.245);
  interiorGroup.add(dialPlane);

  // Center infotainment screen with real Guwahati nav UI
  const infoBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.19, 0.045), dashMat);
  infoBezel.position.set(-0.04, dashY + 0.12, dashZ + 0.26);
  interiorGroup.add(infoBezel);
  const infoMat = pbr?.infotainmentScreen
    ? new THREE.MeshBasicMaterial({ map: pbr.infotainmentScreen })
    : new THREE.MeshBasicMaterial({ color: 0xe8a33d });
  const infoPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.155), infoMat);
  infoPlane.position.set(-0.04, dashY + 0.12, dashZ + 0.286);
  interiorGroup.add(infoPlane);

  // AC vent grilles
  for (const vx of [-0.52, -0.22, 0.08, 0.62]) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.02), new THREE.MeshStandardMaterial({ color: 0x0e1114, roughness: 0.6 }));
    vent.position.set(vx, dashY + 0.04, dashZ + 0.282);
    interiorGroup.add(vent);
  }

  // Center tunnel console + leather gear selector boot + metallic knob
  const tunnel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.24, 0.85), dashMat);
  tunnel.position.set(-0.04, dashY - 0.24, dashZ + 0.56);
  interiorGroup.add(tunnel);
  const shifterStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.18, 8), dashAccentMat);
  shifterStalk.position.set(-0.04, dashY - 0.06, dashZ + 0.42);
  interiorGroup.add(shifterStalk);
  const shifterKnob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 10), leatherMat);
  shifterKnob.position.set(-0.04, dashY + 0.03, dashZ + 0.42);
  interiorGroup.add(shifterKnob);

  // Steering column + sculpted 3-spoke leather steering wheel (raised cleanly into cockpit sightline)
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.28, 10), dashMat);
  col.rotation.x = Math.PI / 2 - 0.24;
  col.position.set(drvX, dashY + 0.11, dashZ + 0.30);
  interiorGroup.add(col);

  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(drvX, dashY + 0.125, dashZ + 0.45);
  wheelPivot.rotation.x = 0.26;
  const rimMesh = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.021, 12, 32), leatherMat);
  wheelPivot.add(rimMesh);
  const hubMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.042, 16), dashMat);
  hubMesh.rotation.x = Math.PI / 2;
  wheelPivot.add(hubMesh);
  // Subtle chrome emblem ring on airbag pad
  const badge = new THREE.Mesh(new THREE.RingGeometry(0.018, 0.025, 16), dashAccentMat);
  badge.position.z = 0.022;
  wheelPivot.add(badge);
  for (const [sx, sy, bw, bh] of [
    [-0.08, -0.008, 0.11, 0.03],
    [0.08, -0.008, 0.11, 0.03],
    [0, -0.08, 0.032, 0.11],
  ]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.024), dashAccentMat);
    sp.position.set(sx, sy, 0);
    wheelPivot.add(sp);
  }
  interiorGroup.add(wheelPivot);

  // Slim A-pillars, header bar, sun visors & rearview mirror
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.94, 0.068), dashMat);
    aPillar.position.set(side * (w * 0.415), dashY + 0.49, dashZ - 0.11);
    aPillar.rotation.x = -0.34;
    aPillar.rotation.z = side * 0.14;
    interiorGroup.add(aPillar);

    // Side door cards
    const doorCard = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 0.9), leatherMat);
    doorCard.position.set(side * (w * 0.43), dashY - 0.12, dashZ + 0.44);
    interiorGroup.add(doorCard);
  }
  const headerBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.055, 0.1), dashMat);
  headerBar.position.set(0, dashY + 0.88, dashZ - 0.02);
  interiorGroup.add(headerBar);

  // Sun visors
  for (const sx of [-0.36, 0.36]) {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.058, 0.022), leatherMat);
    visor.position.set(sx, dashY + 0.82, dashZ - 0.02);
    visor.rotation.x = -0.25;
    interiorGroup.add(visor);
  }

  // Rear-view mirror with subtle reflective glass
  const rvArm = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.08, 0.036), dashMat);
  rvArm.position.set(0, dashY + 0.82, dashZ - 0.04);
  interiorGroup.add(rvArm);
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.065, 0.036), dashMat);
  rvMirror.position.set(0, dashY + 0.75, dashZ - 0.05);
  interiorGroup.add(rvMirror);
  const rvGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x708090, roughness: 0.06, metalness: 0.95 }),
  );
  rvGlass.position.set(0, dashY + 0.75, dashZ - 0.03);
  interiorGroup.add(rvGlass);

  return wheelPivot;
}

/** Add visible interior cabin seats (visible through tinted exterior glass!). */
function addVisibleSeats(group: THREE.Group, w: number, baseY: number, zFront: number, rows = 2): void {
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.84, metalness: 0.04 });
  const cushionGeo = new THREE.BoxGeometry(0.46, 0.12, 0.48);
  const backGeo = new THREE.BoxGeometry(0.44, 0.48, 0.12);
  const headGeo = new THREE.BoxGeometry(0.22, 0.18, 0.1);
  for (let r = 0; r < rows; r++) {
    const rz = zFront + r * 0.78;
    for (const sx of [-w * 0.22, w * 0.22]) {
      const cushion = new THREE.Mesh(cushionGeo, seatMat);
      cushion.position.set(sx, baseY + 0.34, rz);
      group.add(cushion);
      const back = new THREE.Mesh(backGeo, seatMat);
      back.position.set(sx, baseY + 0.60, rz + 0.18);
      back.rotation.x = -0.16;
      group.add(back);
      const head = new THREE.Mesh(headGeo, seatMat);
      head.position.set(sx, baseY + 0.92, rz + 0.22);
      group.add(head);
    }
  }
}

export function buildPlayableVehicleRig(
  spec: VehicleSpec,
  paintHex: string,
  shadowTex: THREE.CanvasTexture | null,
  withSpotLight = false,
  pbr?: PbrTextureSet | null,
): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  const exteriorCabinGroup = new THREE.Group();
  const interiorGroup = new THREE.Group();
  interiorGroup.visible = false;
  let steeringWheelPivot: THREE.Object3D | null = null;
  bodyGroup.add(exteriorCabinGroup);
  bodyGroup.add(interiorGroup);
  root.add(bodyGroup);

  const wheelMeshes: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const leftIndMats: THREE.MeshStandardMaterial[] = [];
  const rightIndMats: THREE.MeshStandardMaterial[] = [];

  // Automotive metallic clearcoat PBR paint
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    roughness: 0.2,
    metalness: 0.54,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.15,
  });
  const claddingMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.78, metalness: 0.14 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x181b1f, roughness: 0.65, metalness: 0.25 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e7ec, roughness: 0.1, metalness: 0.96, envMapIntensity: 1.3 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x13202b,
    roughness: 0.04,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const drlMat = new THREE.MeshStandardMaterial({
    color: 0xf9fcff,
    emissive: 0xdff2ff,
    emissiveIntensity: 0.95,
    roughness: 0.1,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff8e4,
    emissive: 0xffecc0,
    emissiveIntensity: 0.45,
    roughness: 0.12,
    metalness: 0.2,
  });
  headlightMats.push(headMat);

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0x99191b,
    emissive: 0xf52222,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  brakeLightMats.push(brakeMat);

  const leftIndMat = new THREE.MeshStandardMaterial({
    color: 0xa8640e,
    emissive: 0xffa61a,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  const rightIndMat = new THREE.MeshStandardMaterial({
    color: 0xa8640e,
    emissive: 0xffa61a,
    emissiveIntensity: 0.0,
    roughness: 0.2,
  });
  leftIndMats.push(leftIndMat);
  rightIndMats.push(rightIndMat);

  // Ground contact shadow disc
  if (shadowTex) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.24),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.62, depthWrite: false }),
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.025;
    root.add(sh);
  }

  if (spec.category === 'car') {
    const bs = spec.bodyStyle;
    const isSuv = bs === 'suv' || bs === 'large_suv' || bs === 'offroad_4x4';
    const isLargeSuv = bs === 'large_suv';
    const is4x4 = bs === 'offroad_4x4';
    const isTallboy = bs === 'tallboy';
    const isEvCar = bs === 'ev_hatch';
    const isSedan = bs === 'sedan';
    const w = spec.width;
    const len = spec.length;
    const hl = len * 0.5;
    const r = spec.wheelRadius;
    const groundClear = is4x4 ? 0.25 : isLargeSuv ? 0.22 : isSuv ? 0.19 : isEvCar ? 0.18 : 0.15;

    // 1. Sculpted side-profile lower body using beveled ExtrudeGeometry
    const lowerProfile: [number, number][] = is4x4
      ? [
          [-hl + 0.12, groundClear + 0.12],
          [-hl, groundClear + 0.42],
          [-hl + 0.06, groundClear + 0.72],
          [-hl * 0.18, groundClear + 0.76],
          [hl * 0.92, groundClear + 0.78],
          [hl, groundClear + 0.58],
          [hl - 0.08, groundClear + 0.14],
          [-hl + 0.18, groundClear + 0.06],
        ]
      : isLargeSuv
      ? [
          [-hl + 0.06, groundClear + 0.08],
          [-hl, groundClear + 0.36],
          [-hl + 0.08, groundClear + 0.72],
          [-hl * 0.42, groundClear + 0.80],
          [hl * 0.88, groundClear + 0.82],
          [hl, groundClear + 0.66],
          [hl - 0.06, groundClear + 0.14],
          [-hl + 0.14, groundClear + 0.04],
        ]
      : isSuv
        ? [
            [-hl + 0.08, groundClear + 0.08],
            [-hl, groundClear + 0.32],
            [-hl + 0.12, groundClear + 0.64],
            [-hl * 0.38, groundClear + 0.74],
            [hl * 0.84, groundClear + 0.76],
            [hl, groundClear + 0.60],
            [hl - 0.08, groundClear + 0.14],
            [-hl + 0.16, groundClear + 0.04],
          ]
        : isTallboy
          ? [
              [-hl + 0.06, groundClear + 0.08],
              [-hl, groundClear + 0.34],
              [-hl + 0.14, groundClear + 0.60],
              [-hl * 0.55, groundClear + 0.68],
              [hl * 0.88, groundClear + 0.70],
              [hl, groundClear + 0.46],
              [hl - 0.06, groundClear + 0.08],
            ]
        : isSedan
          ? [
              [-hl + 0.1, groundClear + 0.06],
              [-hl, groundClear + 0.28],
              [-hl + 0.24, groundClear + 0.54],
              [-hl * 0.34, groundClear + 0.64],
              [hl * 0.62, groundClear + 0.66],
              [hl - 0.06, groundClear + 0.58],
              [hl, groundClear + 0.36],
              [hl - 0.12, groundClear + 0.08],
            ]
          : [
              // Modern compact hatchback / EV crossover
              [-hl + 0.08, groundClear + 0.06],
              [-hl, groundClear + 0.28],
              [-hl + 0.16, groundClear + 0.54],
              [-hl * 0.42, groundClear + 0.66],
              [hl * 0.76, groundClear + 0.66],
              [hl, groundClear + 0.46],
              [hl - 0.08, groundClear + 0.08],
            ];

    const lowerBody = new THREE.Mesh(buildExtrudedProfile(lowerProfile, w, 0.06, 0.08, 3), paintMat);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    // Lower dark rocker skirts & protective wheel-arch cladding flares
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(w * 0.99, 0.14, spec.wheelBase * 0.66), claddingMat);
    rocker.position.set(0, groundClear + 0.10, 0);
    bodyGroup.add(rocker);

    if (isEvCar) {
      // Distinctive Indian EV cyan accent strips on lower bumper & rocker sides
      const evAccentMat = new THREE.MeshStandardMaterial({ color: 0x35d0e8, roughness: 0.28, metalness: 0.4, emissive: 0x0a6c7a, emissiveIntensity: 0.35 });
      for (const side of [-1, 1]) {
        const sStrip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.045, spec.wheelBase * 0.62), evAccentMat);
        sStrip.position.set(side * (w * 0.502), groundClear + 0.13, 0);
        bodyGroup.add(sStrip);
      }
      const fAccent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.038, 0.06), evAccentMat);
      fAccent.position.set(0, groundClear + 0.34, -hl - 0.025);
      bodyGroup.add(fAccent);
    }

    if (is4x4) {
      // Rugged boxy off-road fender flares, side snorkel & rear tailgate spare wheel!
      for (const side of [-1, 1]) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, spec.wheelBase * 0.62), claddingMat);
        step.position.set(side * (w * 0.52), groundClear + 0.02, 0);
        bodyGroup.add(step);
        for (const fz of [-spec.wheelBase * 0.5, spec.wheelBase * 0.5]) {
          const flare = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, r * 2.15), claddingMat);
          flare.position.set(side * (w * 0.50), r + 0.26, fz);
          bodyGroup.add(flare);
        }
      }
      // Side snorkel on A-pillar right side
      const snorkel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.85, 8), claddingMat);
      snorkel.position.set(w * 0.49, groundClear + 1.02, -hl * 0.22);
      snorkel.rotation.x = -0.18;
      bodyGroup.add(snorkel);
      // Exposed tailgate full-size spare wheel
      const spare = makeRealisticWheel(r * 0.92, 0.24, {
        spokes: 5,
        rimColor: 0x383e44,
        tireTreadNormal: pbr?.tireTreadNormal ?? null,
      });
      spare.rotation.y = Math.PI / 2;
      spare.position.set(0, groundClear + 0.72, hl + 0.14);
      bodyGroup.add(spare);
    }

    if (isLargeSuv) {
      for (const side of [-1, 1]) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, spec.wheelBase * 0.62), chromeMat);
        step.position.set(side * (w * 0.51), groundClear + 0.04, 0);
        bodyGroup.add(step);
      }
    }

    // 2. Sculpted upper greenhouse (placed in exteriorCabinGroup for clean cockpit switching)
    const waistY = is4x4 ? groundClear + 0.75 : isLargeSuv ? groundClear + 0.78 : isSuv ? groundClear + 0.71 : isTallboy ? groundClear + 0.67 : groundClear + 0.62;
    const roofY = is4x4 ? waistY + 0.78 : isTallboy ? waistY + 0.72 : isLargeSuv ? waistY + 0.66 : isSuv ? waistY + 0.58 : waistY + 0.52;
    const glassZStart = is4x4 ? -hl * 0.18 : isTallboy ? -hl * 0.52 : isSedan ? -hl * 0.36 : -hl * 0.42;
    const roofZStart = glassZStart + (is4x4 ? 0.24 : isTallboy ? 0.42 : isLargeSuv ? 0.54 : 0.62);
    const roofZEnd = is4x4 ? hl * 0.92 : isTallboy ? hl * 0.88 : isSedan ? hl * 0.24 : hl * 0.66;
    const glassZEnd = is4x4 ? hl * 0.96 : isTallboy ? hl * 0.94 : isSedan ? hl * 0.58 : hl * 0.88;

    const greenhouseProfile: [number, number][] = [
      [glassZStart, waistY],
      [roofZStart, roofY],
      [roofZEnd, roofY],
      [glassZEnd, waistY],
    ];
    const glassCore = new THREE.Mesh(
      buildExtrudedProfile(greenhouseProfile, w * 0.84, 0.03, 0.06, 2),
      glassMat,
    );
    glassCore.renderOrder = 2;
    exteriorCabinGroup.add(glassCore);

    // Painted roof canopy cap (matte hardtop on 4x4, contrast black on EV) + roof rails
    const roofMat = is4x4 ? claddingMat : isEvCar ? trimMat : paintMat;
    const roofCap = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.78, 0.075, roofZEnd - roofZStart + 0.14),
      roofMat,
    );
    roofCap.position.set(0, roofY + 0.025, (roofZStart + roofZEnd) * 0.5);
    roofCap.castShadow = true;
    exteriorCabinGroup.add(roofCap);

    // Rear integrated spoiler lip (omit on boxy 4x4)
    if (!is4x4) {
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.05, 0.2), trimMat);
      spoiler.position.set(0, roofY + 0.03, roofZEnd + 0.08);
      spoiler.rotation.x = 0.14;
      exteriorCabinGroup.add(spoiler);
    }

    if (isSuv && !is4x4) {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.065, roofZEnd - roofZStart - 0.12), chromeMat);
        rail.position.set(side * (w * 0.34), roofY + 0.085, (roofZStart + roofZEnd) * 0.5);
        exteriorCabinGroup.add(rail);
      }
    }

    // Shark-fin roof antenna
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.14, 4), trimMat);
    fin.position.set(0, roofY + 0.11, roofZEnd - 0.22);
    fin.scale.set(0.6, 1, 1.8);
    exteriorCabinGroup.add(fin);

    // A/B/C pillars framing the glass greenhouse
    for (const side of [-1, 1]) {
      const xPos = side * (w * 0.405);
      // A-pillar
      const aP = new THREE.Mesh(new THREE.BoxGeometry(0.065, Math.hypot(roofY - waistY, roofZStart - glassZStart) + 0.04, 0.08), trimMat);
      aP.position.set(xPos, (waistY + roofY) * 0.5, (glassZStart + roofZStart) * 0.5);
      aP.rotation.x = Math.atan2(roofZStart - glassZStart, roofY - waistY);
      exteriorCabinGroup.add(aP);
      // B-pillar
      const bP = new THREE.Mesh(new THREE.BoxGeometry(0.055, roofY - waistY, 0.1), trimMat);
      bP.position.set(xPos, (waistY + roofY) * 0.5, 0.08);
      exteriorCabinGroup.add(bP);
      // C-pillar
      const cP = new THREE.Mesh(new THREE.BoxGeometry(0.08, Math.hypot(roofY - waistY, glassZEnd - roofZEnd) + 0.02, 0.12), paintMat);
      cP.position.set(xPos, (waistY + roofY) * 0.5, (roofZEnd + glassZEnd) * 0.5);
      cP.rotation.x = -Math.atan2(glassZEnd - roofZEnd, roofY - waistY);
      exteriorCabinGroup.add(cP);

      // Door handle accents & wing mirror stalks
      for (const hz of [-0.14, 0.68]) {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.042, 0.14), chromeMat);
        handle.position.set(side * (w * 0.502), waistY - 0.12, hz);
        bodyGroup.add(handle);
      }
      const mStalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.05, 0.06), trimMat);
      mStalk.position.set(side * (w * 0.46), waistY + 0.07, glassZStart + 0.24);
      bodyGroup.add(mStalk);
      const mCap = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.105, 0.12), paintMat);
      mCap.position.set(side * (w * 0.53), waistY + 0.09, glassZStart + 0.24);
      bodyGroup.add(mCap);
    }

    // Visible interior seats through tinted exterior glass!
    addVisibleSeats(bodyGroup, w, groundClear + 0.08, -0.05, isLargeSuv ? 3 : 2);

    // Build realistic RHD cockpit interior
    steeringWheelPivot = buildCarInterior(interiorGroup, spec, w, waistY - 0.06, -0.56, pbr);

    // Front radiator grille / EV closed fascia / 4x4 vertical slats
    const grilleH = is4x4 ? 0.36 : isLargeSuv ? 0.30 : 0.24;
    const grilleY = groundClear + (is4x4 ? 0.48 : isLargeSuv ? 0.42 : 0.34);
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(w * (isEvCar ? 0.62 : 0.54), grilleH, 0.08),
      isEvCar ? paintMat : trimMat,
    );
    grille.position.set(0, grilleY, -hl - 0.01);
    bodyGroup.add(grille);

    if (is4x4) {
      for (let s = -2; s <= 2; s++) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, grilleH * 0.78, 0.095), claddingMat);
        slot.position.set(s * 0.16, grilleY, -hl - 0.014);
        bodyGroup.add(slot);
      }
    } else if (!isEvCar) {
      const slatCount = isLargeSuv ? 4 : 2;
      for (let s = 0; s < slatCount; s++) {
        const sy = grilleY - grilleH * 0.3 + (s / Math.max(1, slatCount - 1)) * grilleH * 0.6;
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.48, 0.025, 0.09), chromeMat);
        slat.position.set(0, sy, -hl - 0.012);
        bodyGroup.add(slat);
      }
    }

    // Lower bumper intake & skid plate
    const fSkid = new THREE.Mesh(
      new THREE.BoxGeometry(w * 0.68, 0.1, 0.12),
      isSuv ? chromeMat : claddingMat,
    );
    fSkid.position.set(0, groundClear + 0.12, -hl - 0.005);
    bodyGroup.add(fSkid);

    for (const side of [-1, 1]) {
      // Recessed headlight housing + projector bulb (round retro halo on 4x4!)
      if (is4x4) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.08, 16), trimMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side * (w * 0.33), grilleY + 0.04, -hl - 0.01);
        bodyGroup.add(pod);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.09, 16), headMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(side * (w * 0.33), grilleY + 0.04, -hl - 0.016);
        bodyGroup.add(lens);
      } else {
        const hBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.09), trimMat);
        hBezel.position.set(side * (w * 0.36), grilleY + 0.06, -hl);
        bodyGroup.add(hBezel);
        const hLens = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.08, 12), headMat);
        hLens.rotation.x = Math.PI / 2;
        hLens.position.set(side * (w * 0.34), grilleY + 0.06, -hl - 0.018);
        bodyGroup.add(hLens);
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.026, 0.09), drlMat);
        drl.position.set(side * (w * 0.36), grilleY + 0.115, -hl - 0.015);
        bodyGroup.add(drl);
      }

      // Rear sculpted taillight cluster + indicator strip
      const tBezel = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), trimMat);
      tBezel.position.set(side * (w * 0.35), grilleY + 0.16, hl);
      bodyGroup.add(tBezel);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.095, 0.09), brakeMat);
      bl.position.set(side * (w * 0.35), grilleY + 0.17, hl + 0.01);
      bodyGroup.add(bl);

      const iMat = side < 0 ? leftIndMat : rightIndMat;
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.095), iMat);
      indF.position.set(side * (w * 0.43), grilleY - 0.01, -hl - 0.01);
      bodyGroup.add(indF);
      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.095), iMat);
      indR.position.set(side * (w * 0.43), grilleY + 0.10, hl + 0.012);
      bodyGroup.add(indR);

      // Exhaust tips (zero tailpipes on EV!)
      if (!isEvCar) {
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.18, 12), chromeMat);
        exh.rotation.x = Math.PI / 2;
        exh.position.set(side * (w * 0.28), groundClear + 0.10, hl - 0.02);
        bodyGroup.add(exh);
      }
    }

    // Authentic Indian HSRP license plates (Green for EV, White for private)
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex(spec.fuelType === 'electric' ? 'ev' : 'private') });
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), plateMat);
    fPlate.position.set(0, groundClear + 0.22, -hl - 0.055);
    fPlate.rotation.y = Math.PI;
    bodyGroup.add(fPlate);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), plateMat);
    rPlate.position.set(is4x4 ? -0.45 : 0, groundClear + 0.30, hl + 0.055);
    bodyGroup.add(rPlate);

    // 4 Realistic Sculpted Alloy Wheels + Tires + Brake Calipers
    const wheelZFront = -spec.wheelBase * 0.5;
    const wheelZRear = spec.wheelBase * 0.5;
    const wheelX = w * 0.455;
    const wheelOpts = {
      spokes: isLargeSuv ? 6 : 5,
      caliperColor: isSedan ? 0xc0392b : isSuv ? 0xd97706 : 0x9aa3ab,
      rimColor: isLargeSuv ? 0xc4cbd1 : 0xd5dbe0,
      tireTreadNormal: pbr?.tireTreadNormal ?? null,
    };
    for (const [wx, wz, isFront] of [
      [-wheelX, wheelZFront, true],
      [wheelX, wheelZFront, true],
      [-wheelX, wheelZRear, false],
      [wheelX, wheelZRear, false],
    ] as [number, number, boolean][]) {
      const wheel = makeRealisticWheel(r, isLargeSuv ? 0.27 : 0.23, wheelOpts);
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(wx, r, wz);
        pivot.add(wheel);
        root.add(pivot);
        frontSteerPivots.push(pivot);
      } else {
        wheel.position.set(wx, r, wz);
        root.add(wheel);
      }
      wheelMeshes.push(wheel);
    }
  } else if (spec.bodyStyle === 'city_bus' || spec.bodyStyle === 'intercity_coach') {
    const isCoach = spec.bodyStyle === 'intercity_coach';
    // Authentic Assam Low-Floor City Transit Bus (ASTC) or Intercity AC Tourist Coach
    const w = spec.width;
    const len = spec.length;
    const hl = len * 0.5;
    const r = spec.wheelRadius;
    const floorY = r + (isCoach ? 0.34 : 0.14);

    const creamMat = new THREE.MeshPhysicalMaterial({ color: isCoach ? 0xf2efe9 : 0xebe6d8, roughness: 0.32, metalness: 0.16, clearcoat: 0.82 });
    const stripeMat = new THREE.MeshPhysicalMaterial({ color: isCoach ? 0xf0be4a : 0xe89c24, roughness: 0.28, metalness: isCoach ? 0.45 : 0.2, clearcoat: 0.8 });
    const acMat = new THREE.MeshStandardMaterial({ color: 0xd5d9dd, roughness: 0.44, metalness: 0.2 });
    const seatBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e4d6b, roughness: 0.78 });
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x1c2026,
      map: pbr?.dashLeather ?? undefined,
      roughness: 0.86,
    });
    const dashAccentMat = new THREE.MeshStandardMaterial({ color: 0x3b444e, roughness: 0.45, metalness: 0.5 });

    // Beveled lower painted chassis profile (low skirt on AC coach keeping wheel arches crisp)
    const skirtBottomY = isCoach ? 0.50 : floorY;
    const busBaseProfile: [number, number][] = [
      [-hl + 0.08, skirtBottomY],
      [-hl, skirtBottomY + 0.18],
      [-hl, floorY + 1.06],
      [hl, floorY + 1.06],
      [hl, skirtBottomY + 0.16],
      [-hl + 0.16, skirtBottomY],
    ];
    const lowerBody = new THREE.Mesh(buildExtrudedProfile(busBaseProfile, w - (isCoach ? 0.12 : 0), 0.05, 0.06, 2), paintMat);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    // Amber transit stripe wrapping sides, front, and rear
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.2, len + 0.02), stripeMat);
    stripe.position.set(0, floorY + 0.90, 0);
    bodyGroup.add(stripe);

    // Interior passenger floor, dual seat rows, chrome grab poles
    for (let sz = -2.2; sz <= 3.6; sz += 1.05) {
      for (const sx of [-0.74, 0.74]) {
        const seatBase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.12, 0.46), seatBlueMat);
        seatBase.position.set(sx, floorY + 0.64, sz);
        bodyGroup.add(seatBase);
        const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.54, 0.1), seatBlueMat);
        seatBack.position.set(sx, floorY + 0.92, sz + 0.2);
        bodyGroup.add(seatBack);
      }
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 2.05, 6), chromeMat);
      pole.position.set(-0.28, floorY + 1.25, sz);
      bodyGroup.add(pole);
    }

    // Upper panoramic glazed body & roof crown (in exteriorCabinGroup)
    const upperProfile: [number, number][] = [
      [-hl + 0.02, floorY + 1.04],
      [-hl + 0.18, floorY + 2.48],
      [hl - 0.12, floorY + 2.48],
      [hl, floorY + 1.04],
    ];
    const upperGlass = new THREE.Mesh(
      buildExtrudedProfile(upperProfile, w * 0.96, 0.04, 0.06, 2),
      glassMat,
    );
    upperGlass.renderOrder = 2;
    exteriorCabinGroup.add(upperGlass);

    // Structural cream roof shell & twin HVAC condenser pods
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.97, 0.18, len * 0.97), creamMat);
    roofCap.position.set(0, floorY + 2.46, 0.04);
    roofCap.castShadow = true;
    exteriorCabinGroup.add(roofCap);
    for (const acZ of [-1.7, 2.0]) {
      const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.26, 1.9), acMat);
      acPod.position.set(0, floorY + 2.66, acZ);
      exteriorCabinGroup.add(acPod);
    }

    // Window mullions + rear solid panel
    for (const mz of [-4.4, -2.6, -0.8, 1.0, 2.8, 4.4]) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 1.38, 0.11), trimMat);
      mul.position.set(0, floorY + 1.74, mz);
      exteriorCabinGroup.add(mul);
    }
    const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.62, 0.12), creamMat);
    rearPanel.position.set(0, floorY + 2.18, hl - 0.02);
    exteriorCabinGroup.add(rearPanel);
    // Detailed rear bus windshield bezel, tinted glass, chrome bumper bar & upper amber marker lamps
    const rearGlassFrame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.86, 0.09), trimMat);
    rearGlassFrame.position.set(0, floorY + 1.48, hl + 0.01);
    exteriorCabinGroup.add(rearGlassFrame);
    const rearBumperTrim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.11, 0.12), claddingMat);
    rearBumperTrim.position.set(0, floorY + 0.09, hl + 0.03);
    exteriorCabinGroup.add(rearBumperTrim);
    for (const sx of [-w * 0.41, w * 0.41]) {
      const marker = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.08, 0.06),
        new THREE.MeshBasicMaterial({ color: 0xffa629 }),
      );
      marker.position.set(sx, floorY + 2.38, hl + 0.045);
      exteriorCabinGroup.add(marker);
    }
    const rearTailpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 10), chromeMat);
    rearTailpipe.rotation.x = Math.PI / 2;
    rearTailpipe.position.set(-w * 0.34, floorY + 0.02, hl + 0.08);
    exteriorCabinGroup.add(rearTailpipe);

    // Glowing bilingual Assamese/English LED matrix destination board
    const destBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(isCoach ? 2.02 : 1.88, 0.34),
      new THREE.MeshBasicMaterial({ map: getBusDestTex(isCoach) }),
    );
    destBoard.position.set(0, floorY + 2.28, -hl - 0.01);
    destBoard.rotation.y = Math.PI;
    exteriorCabinGroup.add(destBoard);

    if (isCoach) {
      // Underfloor intercity luggage bay seams & chrome handles
      for (const side of [-1, 1]) {
        for (const bz of [-1.4, 0.4, 2.2]) {
          const door = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 1.5), trimMat);
          door.position.set(side * (w * 0.5 + 0.012), floorY + 0.42, bz);
          bodyGroup.add(door);
        }
      }
    }

    // Curb-side doors (-X Indian left side)
    const doorPositions = isCoach ? [-3.85] : [-3.55, 1.95];
    for (const dz of doorPositions) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.16, 1.18), trimMat);
      frame.position.set(-w * 0.5 - 0.01, floorY + 1.14, dz);
      exteriorCabinGroup.add(frame);
      const dGlass = new THREE.Mesh(new THREE.BoxGeometry(0.095, 1.56, 0.86), glassMat);
      dGlass.position.set(-w * 0.5 - 0.012, floorY + 1.32, dz);
      exteriorCabinGroup.add(dGlass);
    }

    // Wide bus stalk wing mirrors
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.055), trimMat);
      stalk.position.set(side * (w * 0.5 + 0.18), floorY + 1.66, -hl + 0.25);
      bodyGroup.add(stalk);
      const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.12), trimMat);
      mHead.position.set(side * (w * 0.5 + 0.35), floorY + 1.50, -hl + 0.25);
      bodyGroup.add(mHead);

      // Headlights, taillights & indicators
      const hlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.09), headMat);
      hlMesh.position.set(side * 0.86, floorY + 0.34, -hl - 0.02);
      bodyGroup.add(hlMesh);
      const blMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.22, 0.09), brakeMat);
      blMesh.position.set(side * 0.90, floorY + 0.46, hl + 0.02);
      bodyGroup.add(blMesh);
      const iMat = side < 0 ? leftIndMat : rightIndMat;
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.10, 0.10), iMat);
      indF.position.set(side * 1.06, floorY + 0.34, -hl - 0.02);
      bodyGroup.add(indF);
      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.10), iMat);
      indR.position.set(side * 1.06, floorY + 0.26, hl + 0.02);
      bodyGroup.add(indR);
    }

    // Commercial Yellow Indian HSRP Plates
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex(true) });
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.15), plateMat);
    fPlate.position.set(0, floorY + 0.22, -hl - 0.07);
    fPlate.rotation.y = Math.PI;
    bodyGroup.add(fPlate);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.15), plateMat);
    rPlate.position.set(0, floorY + 0.28, hl + 0.07);
    bodyGroup.add(rPlate);

    // RHD Bus Driver Cockpit (raised wheel & gauges clearly framed in driver view!)
    const drvX = spec.cockpitEyeOffset[0];
    const dashZ = -hl + 0.68;
    const dashY = floorY + 0.96;
    const busDash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.44, 0.64), dashMat);
    busDash.position.set(0, dashY + 0.04, dashZ);
    interiorGroup.add(busDash);

    const dialMat = pbr?.gaugeClusterCar
      ? new THREE.MeshBasicMaterial({ map: pbr.gaugeClusterCar })
      : new THREE.MeshBasicMaterial({ color: 0x203542 });
    const dialPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.15), dialMat);
    dialPlane.position.set(drvX, dashY + 0.32, dashZ + 0.325);
    interiorGroup.add(dialPlane);

    const busWheelPivot = new THREE.Group();
    busWheelPivot.position.set(drvX, dashY + 0.28, dashZ + 0.56);
    busWheelPivot.rotation.x = 0.48;
    busWheelPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.026, 12, 32), dashMat));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.044, 14), dashAccentMat);
    hub.rotation.x = Math.PI / 2;
    busWheelPivot.add(hub);
    for (const [sx, sy, bw, bh] of [
      [-0.1, 0, 0.15, 0.032],
      [0.1, 0, 0.15, 0.032],
      [0, -0.1, 0.034, 0.15],
    ]) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.026), dashAccentMat);
      sp.position.set(sx, sy, 0);
      busWheelPivot.add(sp);
    }
    interiorGroup.add(busWheelPivot);
    steeringWheelPivot = busWheelPivot;

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.48, 0.09), dashMat);
      pillar.position.set(side * (w * 0.46), dashY + 0.78, dashZ - 0.18);
      interiorGroup.add(pillar);
    }
    const hdr = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.14, 0.14), dashMat);
    hdr.position.set(0, dashY + 1.48, dashZ - 0.18);
    interiorGroup.add(hdr);

    // 4 Heavy-duty commercial bus wheels (dual rear axle visual)
    const wzF = -spec.wheelBase * 0.52;
    const wzR = spec.wheelBase * 0.48;
    const wx = isCoach ? w * 0.48 : w * 0.455;
    for (const [px, pz, isFront] of [
      [-wx, wzF, true],
      [wx, wzF, true],
      [-wx + 0.08, wzR, false],
      [wx - 0.08, wzR, false],
    ] as [number, number, boolean][]) {
      const wheel = makeRealisticWheel(r, isFront ? 0.30 : 0.48, {
        spokes: 8,
        isDual: !isFront,
        rimColor: 0xc2c8ce,
        tireTreadNormal: pbr?.tireTreadNormal ?? null,
      });
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(px, r, pz);
        pivot.add(wheel);
        root.add(pivot);
        frontSteerPivots.push(pivot);
      } else {
        wheel.position.set(px, r, pz);
        root.add(wheel);
      }
      wheelMeshes.push(wheel);
    }
  } else if (spec.bodyStyle === 'mini_truck') {
    // Authentic Indian Forward-Control Commercial Mini Truck (Tata Ace / Bolero Maxi silhouette)
    const w = spec.width;
    const len = spec.length;
    const hl = len * 0.5;
    const r = spec.wheelRadius;
    const baseY = r + 0.12;

    const cargoWoodMat = new THREE.MeshStandardMaterial({ color: 0x8b6740, roughness: 0.88 });
    const tarpMat = new THREE.MeshStandardMaterial({ color: 0x265c78, roughness: 0.82 });
    const bedSteelMat = new THREE.MeshStandardMaterial({ color: 0x2b3136, roughness: 0.65, metalness: 0.4 });
    const dashMat = new THREE.MeshStandardMaterial({
      color: 0x1b2026,
      map: pbr?.dashLeather ?? undefined,
      roughness: 0.88,
    });
    const dashAccentMat = new THREE.MeshStandardMaterial({ color: 0x3b434b, roughness: 0.5, metalness: 0.4 });

    // Steel chassis rails
    for (const side of [-0.46, 0.46]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, len * 0.92), trimMat);
      rail.position.set(side, baseY + 0.04, 0.1);
      bodyGroup.add(rail);
    }

    // Beveled sculpted forward-control cab
    const cabZ = -hl + 0.9;
    const cabProfile: [number, number][] = [
      [cabZ - 0.82, baseY + 0.12],
      [cabZ - 0.84, baseY + 0.82],
      [cabZ - 0.58, baseY + 1.56],
      [cabZ + 0.72, baseY + 1.56],
      [cabZ + 0.8, baseY + 0.12],
    ];
    const cabLower = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [cabZ - 0.82, baseY + 0.12],
          [cabZ - 0.84, baseY + 0.82],
          [cabZ + 0.8, baseY + 0.82],
          [cabZ + 0.8, baseY + 0.12],
        ],
        w * 0.96,
        0.04,
        0.06,
        2,
      ),
      paintMat,
    );
    cabLower.castShadow = true;
    bodyGroup.add(cabLower);

    // Upper cab glass + roof (in exteriorCabinGroup)
    const cabUpper = new THREE.Mesh(buildExtrudedProfile(cabProfile, w * 0.90, 0.04, 0.05, 2), glassMat);
    cabUpper.renderOrder = 2;
    exteriorCabinGroup.add(cabUpper);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.12, 1.38), paintMat);
    cabRoof.position.set(0, baseY + 1.58, cabZ + 0.06);
    cabRoof.castShadow = true;
    exteriorCabinGroup.add(cabRoof);
    const cabBack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.82, 0.12), paintMat);
    cabBack.position.set(0, baseY + 1.2, cabZ + 0.76);
    exteriorCabinGroup.add(cabBack);

    // Corrugated steel cargo deck behind cab
    const bedLen = 2.98;
    const bedZ = cabZ + 0.84 + bedLen * 0.5 + 0.08;
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.16, bedLen), bedSteelMat);
    bedFloor.position.set(0, baseY + 0.28, bedZ);
    bedFloor.castShadow = true;
    bodyGroup.add(bedFloor);

    const wallH = 0.58;
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(0.08, wallH, bedLen), paintMat);
      sw.position.set(side * (w * 0.5 - 0.04), baseY + 0.36 + wallH * 0.5, bedZ);
      sw.castShadow = true;
      bodyGroup.add(sw);
      // Vertical side ribs
      for (let rz = bedZ - 1.1; rz <= bedZ + 1.1; rz += 0.55) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.11, wallH, 0.06), bedSteelMat);
        rib.position.set(side * (w * 0.5 - 0.03), baseY + 0.36 + wallH * 0.5, rz);
        bodyGroup.add(rib);
      }
    }
    const bulkhead = new THREE.Mesh(new THREE.BoxGeometry(w, 1.08, 0.08), paintMat);
    bulkhead.position.set(0, baseY + 0.9, bedZ - bedLen * 0.5 + 0.04);
    bodyGroup.add(bulkhead);
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(w, wallH, 0.09), paintMat);
    tailgate.position.set(0, baseY + 0.36 + wallH * 0.5, bedZ + bedLen * 0.5 - 0.04);
    bodyGroup.add(tailgate);
    // Reflective yellow/red safety chevron bar
    const rearStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.075, 0.04), new THREE.MeshBasicMaterial({ color: 0xf4c430 }));
    rearStrip.position.set(0, baseY + 0.44, bedZ + bedLen * 0.5 + 0.01);
    bodyGroup.add(rearStrip);

    // Realistic loaded Assam tea crates with battens, strapped tarpaulin cargo & protective headache rack
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.85 });
    for (const sx of [-0.52, 0.52]) {
      const rackPost = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.52, 0.055), trimMat);
      rackPost.position.set(sx, baseY + 1.56, bedZ - bedLen * 0.5 + 0.05);
      bodyGroup.add(rackPost);
    }
    const rackTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.05, 0.05), trimMat);
    rackTop.position.set(0, baseY + 1.8, bedZ - bedLen * 0.5 + 0.05);
    bodyGroup.add(rackTop);

    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.64, 1.08), cargoWoodMat);
    crate1.position.set(-0.22, baseY + 0.68, bedZ - 0.62);
    crate1.castShadow = true;
    bodyGroup.add(crate1);
    for (const by of [-0.18, 0.18]) {
      const batten = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.06, 1.11), trimMat);
      batten.position.set(-0.22, baseY + 0.68 + by, bedZ - 0.62);
      bodyGroup.add(batten);
    }
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.56, 1.14), tarpMat);
    tarp.position.set(0.26, baseY + 0.64, bedZ + 0.58);
    tarp.castShadow = true;
    bodyGroup.add(tarp);
    for (const sz of [0.34, 0.82]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.6, 0.045), strapMat);
      strap.position.set(0.26, baseY + 0.64, bedZ + sz);
      bodyGroup.add(strap);
    }

    // Lights, bumper, commercial yellow plates, wing mirrors
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.0, 0.24, 0.24), claddingMat);
    fBumper.position.set(0, baseY + 0.14, cabZ - 0.85);
    bodyGroup.add(fBumper);
    for (const side of [-1, 1]) {
      const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.05), trimMat);
      mArm.position.set(side * (w * 0.5 + 0.08), baseY + 1.04, cabZ - 0.48);
      bodyGroup.add(mArm);
      const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.1), trimMat);
      mHead.position.set(side * (w * 0.5 + 0.18), baseY + 1.04, cabZ - 0.48);
      bodyGroup.add(mHead);

      const hlM = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.08), headMat);
      hlM.position.set(side * (w * 0.36), baseY + 0.44, cabZ - 0.84);
      bodyGroup.add(hlM);
      const blM = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), brakeMat);
      blM.position.set(side * (w * 0.38), baseY + 0.32, bedZ + bedLen * 0.5 + 0.01);
      bodyGroup.add(blM);
      const iMat = side < 0 ? leftIndMat : rightIndMat;
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.09), iMat);
      indF.position.set(side * (w * 0.45), baseY + 0.28, cabZ - 0.84);
      bodyGroup.add(indF);
      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.11, 0.09), iMat);
      indR.position.set(side * (w * 0.45), baseY + 0.32, bedZ + bedLen * 0.5 + 0.01);
      bodyGroup.add(indR);
    }

    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex(true) });
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), plateMat);
    fPlate.position.set(0, baseY + 0.14, cabZ - 0.99);
    fPlate.rotation.y = Math.PI;
    bodyGroup.add(fPlate);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), plateMat);
    rPlate.position.set(0, baseY + 0.28, bedZ + bedLen * 0.5 + 0.02);
    bodyGroup.add(rPlate);

    // RHD Mini Truck Cockpit Interior
    const drvX = spec.cockpitEyeOffset[0];
    const dashZ = cabZ - 0.54;
    const dashY = baseY + 0.82;
    const trkDash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.32, 0.46), dashMat);
    trkDash.position.set(0, dashY, dashZ);
    interiorGroup.add(trkDash);
    const dialMat = pbr?.gaugeClusterCar
      ? new THREE.MeshBasicMaterial({ map: pbr.gaugeClusterCar })
      : new THREE.MeshBasicMaterial({ color: 0x203542 });
    const dialPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.12), dialMat);
    dialPlane.position.set(drvX, dashY + 0.18, dashZ + 0.235);
    interiorGroup.add(dialPlane);
    const trkWheelPivot = new THREE.Group();
    trkWheelPivot.position.set(drvX, dashY + 0.16, dashZ + 0.40);
    trkWheelPivot.rotation.x = 0.38;
    trkWheelPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.024, 10, 28), dashMat));
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.04, 14), dashAccentMat);
    hub.rotation.x = Math.PI / 2;
    trkWheelPivot.add(hub);
    interiorGroup.add(trkWheelPivot);
    steeringWheelPivot = trkWheelPivot;

    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.86, 0.075), dashMat);
      p.position.set(side * (w * 0.43), dashY + 0.44, dashZ - 0.12);
      interiorGroup.add(p);
    }

    // 4 Realistic Commercial Truck Wheels
    const wzF = cabZ + 0.12;
    const wzR = wzF + spec.wheelBase;
    const wx = w * 0.455;
    for (const [px, pz, isFront] of [
      [-wx, wzF, true],
      [wx, wzF, true],
      [-wx, wzR, false],
      [wx, wzR, false],
    ] as [number, number, boolean][]) {
      const wheel = makeRealisticWheel(r, isFront ? 0.24 : 0.34, {
        spokes: 6,
        isDual: !isFront,
        tireTreadNormal: pbr?.tireTreadNormal ?? null,
      });
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(px, r, pz);
        pivot.add(wheel);
        root.add(pivot);
        frontSteerPivots.push(pivot);
      } else {
        wheel.position.set(px, r, pz);
        root.add(wheel);
      }
      wheelMeshes.push(wheel);
    }
  } else if (spec.bodyStyle === 'pickup_truck') {
    // Authentic Indian bonneted rural utility pickup (Bolero Pik-Up style)
    const w = spec.width;
    const len = spec.length;
    const hl = len * 0.5;
    const r = spec.wheelRadius;
    const baseY = r + 0.14;
    const bedSteelMat = new THREE.MeshStandardMaterial({ color: 0x2d333a, roughness: 0.65, metalness: 0.4 });
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x1b2026, map: pbr?.dashLeather ?? undefined, roughness: 0.86 });

    // Steel ladder chassis
    for (const sx of [-0.46, 0.46]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, len * 0.9), trimMat);
      rail.position.set(sx, baseY + 0.04, 0.05);
      bodyGroup.add(rail);
    }
    // Rugged square front hood + cab lower body
    const cabFrontZ = -hl;
    const hoodCab = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [cabFrontZ + 0.04, baseY + 0.14],
          [cabFrontZ, baseY + 0.86],
          [cabFrontZ + 1.18, baseY + 0.9],
          [cabFrontZ + 1.24, baseY + 0.92],
          [cabFrontZ + 2.5, baseY + 0.92],
          [cabFrontZ + 2.5, baseY + 0.14],
        ],
        w * 0.94,
        0.04,
        0.06,
        2,
      ),
      paintMat,
    );
    hoodCab.castShadow = true;
    bodyGroup.add(hoodCab);

    // Tall 2-door cab glass & roof (exteriorCabinGroup)
    const cabGlass = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [cabFrontZ + 1.16, baseY + 0.9],
          [cabFrontZ + 1.44, baseY + 1.56],
          [cabFrontZ + 2.42, baseY + 1.56],
          [cabFrontZ + 2.48, baseY + 0.9],
        ],
        w * 0.88,
        0.03,
        0.05,
        2,
      ),
      glassMat,
    );
    exteriorCabinGroup.add(cabGlass);
    const cabRoof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.1, 1.06), paintMat);
    cabRoof.position.set(0, baseY + 1.58, cabFrontZ + 1.94);
    cabRoof.castShadow = true;
    exteriorCabinGroup.add(cabRoof);

    // Long tall steel cargo bed with side rails & tarpaulin hoops
    const bedLen = 2.66;
    const bedZ = hl - bedLen * 0.5 - 0.04;
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(w, 0.18, bedLen), bedSteelMat);
    bedFloor.position.set(0, baseY + 0.34, bedZ);
    bodyGroup.add(bedFloor);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, bedLen), paintMat);
      wall.position.set(side * (w * 0.5 - 0.04), baseY + 0.72, bedZ);
      wall.castShadow = true;
      bodyGroup.add(wall);
      const flareF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.92), claddingMat);
      flareF.position.set(side * (w * 0.49), r + 0.25, -spec.wheelBase * 0.5);
      bodyGroup.add(flareF);
      const flareR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.92), claddingMat);
      flareR.position.set(side * (w * 0.49), r + 0.25, spec.wheelBase * 0.5);
      bodyGroup.add(flareR);
      const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.09), trimMat);
      mHead.position.set(side * (w * 0.56), baseY + 1.06, cabFrontZ + 1.24);
      bodyGroup.add(mHead);
      const hlM = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headMat);
      hlM.position.set(side * (w * 0.35), baseY + 0.54, cabFrontZ - 0.02);
      bodyGroup.add(hlM);
      const blM = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), brakeMat);
      blM.position.set(side * (w * 0.38), baseY + 0.36, hl - 0.01);
      bodyGroup.add(blM);
    }
    const tailgate = new THREE.Mesh(new THREE.BoxGeometry(w, 0.68, 0.08), paintMat);
    tailgate.position.set(0, baseY + 0.72, hl - 0.05);
    bodyGroup.add(tailgate);
    // Vertical utility grille slots & bumper
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.22, 0.22), claddingMat);
    fBumper.position.set(0, baseY + 0.18, cabFrontZ - 0.02);
    bodyGroup.add(fBumper);
    for (let s = -2; s <= 2; s++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.08), trimMat);
      slot.position.set(s * 0.15, baseY + 0.56, cabFrontZ - 0.01);
      bodyGroup.add(slot);
    }
    // Tarpaulin hoop bars across cargo bed
    for (const hz of [bedZ - 0.9, bedZ, bedZ + 0.9]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(w * 0.44, 0.028, 6, 16, Math.PI), trimMat);
      hoop.position.set(0, baseY + 1.05, hz);
      bodyGroup.add(hoop);
    }
    // Commercial Yellow HSRP Plates
    const pMat = new THREE.MeshBasicMaterial({ map: getPlateTex('commercial') });
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), pMat);
    fp.position.set(0, baseY + 0.2, cabFrontZ - 0.14);
    fp.rotation.y = Math.PI;
    bodyGroup.add(fp);
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.12), pMat);
    rp.position.set(0, baseY + 0.34, hl + 0.01);
    bodyGroup.add(rp);

    // RHD Cockpit
    const drvX = spec.cockpitEyeOffset[0];
    const dashZ = cabFrontZ + 1.48;
    const dashY = baseY + 0.84;
    const pDash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.3, 0.42), dashMat);
    pDash.position.set(0, dashY, dashZ);
    interiorGroup.add(pDash);
    const pwPivot = new THREE.Group();
    pwPivot.position.set(drvX, dashY + 0.18, dashZ + 0.36);
    pwPivot.rotation.x = 0.34;
    pwPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.023, 10, 28), dashMat));
    interiorGroup.add(pwPivot);
    steeringWheelPivot = pwPivot;

    for (const [px, pz, isFront] of [
      [-w * 0.45, -spec.wheelBase * 0.5, true],
      [w * 0.45, -spec.wheelBase * 0.5, true],
      [-w * 0.45, spec.wheelBase * 0.5, false],
      [w * 0.45, spec.wheelBase * 0.5, false],
    ] as [number, number, boolean][]) {
      const wheel = makeRealisticWheel(r, 0.25, { spokes: 6, tireTreadNormal: pbr?.tireTreadNormal ?? null });
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(px, r, pz);
        pivot.add(wheel);
        root.add(pivot);
        frontSteerPivots.push(pivot);
      } else {
        wheel.position.set(px, r, pz);
        root.add(wheel);
      }
      wheelMeshes.push(wheel);
    }
  } else if (spec.bodyStyle === 'heavy_truck') {
    // Classic Indian 6-Wheel Highway Goods Carrier (with decorative crown & HORN OK PLEASE rear board!)
    const w = spec.width;
    const len = spec.length;
    const hl = len * 0.5;
    const r = spec.wheelRadius;
    const baseY = r + 0.18;

    const crownRedMat = new THREE.MeshPhysicalMaterial({ color: 0x8d1f1f, roughness: 0.32, clearcoat: 0.7 });
    const crownGoldMat = new THREE.MeshPhysicalMaterial({ color: 0xf0be32, roughness: 0.26, metalness: 0.35, clearcoat: 0.7 });
    const tarpBlueMat = new THREE.MeshStandardMaterial({ color: 0x1e4d7a, roughness: 0.84 });
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a4e28, roughness: 0.86 });
    const dashMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, map: pbr?.dashLeather ?? undefined, roughness: 0.86 });

    // Heavy twin chassis rails + side fuel tank
    for (const sx of [-0.58, 0.58]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, len * 0.94), trimMat);
      rail.position.set(sx, baseY + 0.12, 0.1);
      bodyGroup.add(rail);
    }
    const fuelTank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.35, 14), trimMat);
    fuelTank.rotation.x = Math.PI / 2;
    fuelTank.position.set(w * 0.38, baseY + 0.08, -0.35);
    bodyGroup.add(fuelTank);

    // Tall Indian forward-control cab
    const cabZ = -hl + 1.2;
    const cabLower = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [cabZ - 1.12, baseY + 0.2],
          [cabZ - 1.14, baseY + 1.18],
          [cabZ + 1.1, baseY + 1.18],
          [cabZ + 1.1, baseY + 0.2],
        ],
        w * 0.94,
        0.05,
        0.06,
        2,
      ),
      paintMat,
    );
    cabLower.castShadow = true;
    bodyGroup.add(cabLower);

    const cabGlass = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [cabZ - 1.06, baseY + 1.16],
          [cabZ - 0.88, baseY + 2.02],
          [cabZ + 1.04, baseY + 2.02],
          [cabZ + 1.08, baseY + 1.16],
        ],
        w * 0.9,
        0.04,
        0.05,
        2,
      ),
      glassMat,
    );
    exteriorCabinGroup.add(cabGlass);

    // Iconic colorful Indian decorative folk cab crown & roof luggage frame
    const crownBase = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.34, 2.02), crownRedMat);
    crownBase.position.set(0, baseY + 2.16, cabZ + 0.06);
    crownBase.castShadow = true;
    exteriorCabinGroup.add(crownBase);
    const crownArch = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 0.26, 0.22), crownGoldMat);
    crownArch.position.set(0, baseY + 2.42, cabZ - 0.82);
    exteriorCabinGroup.add(crownArch);

    // Huge corrugated timber/steel cargo body with blue canvas roof cover
    const bedLen = 5.75;
    const bedZ = hl - bedLen * 0.5 - 0.06;
    const cargoBody = new THREE.Mesh(new THREE.BoxGeometry(w, 2.25, bedLen), woodMat);
    cargoBody.position.set(0, baseY + 1.44, bedZ);
    cargoBody.castShadow = true;
    cargoBody.receiveShadow = true;
    bodyGroup.add(cargoBody);

    // Side structural ribs & colorful band
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.24, bedLen + 0.02), crownRedMat);
    band.position.set(0, baseY + 0.96, bedZ);
    bodyGroup.add(band);
    for (let rz = bedZ - 2.3; rz <= bedZ + 2.3; rz += 0.92) {
      for (const side of [-1, 1]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.28, 0.08), trimMat);
        rib.position.set(side * (w * 0.5 + 0.01), baseY + 1.44, rz);
        bodyGroup.add(rib);
      }
    }
    const tarpTop = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.34, bedLen * 1.01), tarpBlueMat);
    tarpTop.position.set(0, baseY + 2.68, bedZ);
    bodyGroup.add(tarpTop);

    // Classic painted Indian "HORN OK PLEASE" rear board
    const tailBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.92, 0.72),
      new THREE.MeshBasicMaterial({ map: getTruckTailBoardTex() }),
    );
    tailBoard.position.set(0, baseY + 1.12, hl - 0.04);
    bodyGroup.add(tailBoard);

    // Chrome heavy bumper, bull-bar, twin headlights & wide stalk mirrors
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.02, 0.32, 0.28), chromeMat);
    fBumper.position.set(0, baseY + 0.18, cabZ - 1.18);
    bodyGroup.add(fBumper);
    for (const side of [-1, 1]) {
      const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.06, 0.06), trimMat);
      mArm.position.set(side * (w * 0.5 + 0.16), baseY + 1.56, cabZ - 0.74);
      bodyGroup.add(mArm);
      const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.4, 0.12), trimMat);
      mHead.position.set(side * (w * 0.5 + 0.32), baseY + 1.48, cabZ - 0.74);
      bodyGroup.add(mHead);
      const hlM = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.1), headMat);
      hlM.position.set(side * 0.84, baseY + 0.52, cabZ - 1.16);
      bodyGroup.add(hlM);
      const blM = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.18, 0.09), brakeMat);
      blM.position.set(side * 0.88, baseY + 0.48, hl - 0.02);
      bodyGroup.add(blM);
      const iMat = side < 0 ? leftIndMat : rightIndMat;
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.1), iMat);
      indF.position.set(side * 1.06, baseY + 0.52, cabZ - 1.16);
      bodyGroup.add(indF);
      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.1), iMat);
      indR.position.set(side * 1.06, baseY + 0.48, hl - 0.02);
      bodyGroup.add(indR);
    }
    const pMat = new THREE.MeshBasicMaterial({ map: getPlateTex('commercial') });
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.15), pMat);
    fp.position.set(0, baseY + 0.18, cabZ - 1.33);
    fp.rotation.y = Math.PI;
    bodyGroup.add(fp);
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.15), pMat);
    rp.position.set(0, baseY + 0.34, hl - 0.02);
    bodyGroup.add(rp);

    // RHD Heavy Truck Cockpit
    const drvX = spec.cockpitEyeOffset[0];
    const dashZ = cabZ - 0.65;
    const dashY = baseY + 1.08;
    const hDash = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 0.42, 0.58), dashMat);
    hDash.position.set(0, dashY, dashZ);
    interiorGroup.add(hDash);
    const hwPivot = new THREE.Group();
    hwPivot.position.set(drvX, dashY + 0.24, dashZ + 0.48);
    hwPivot.rotation.x = 0.46;
    hwPivot.add(new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.026, 12, 32), dashMat));
    interiorGroup.add(hwPivot);
    steeringWheelPivot = hwPivot;

    // 6-wheel layout (front steer + heavy dual rear axles)
    const wzF = cabZ + 0.24;
    const wzR = wzF + spec.wheelBase;
    const wx = w * 0.45;
    for (const [px, pz, isFront] of [
      [-wx, wzF, true],
      [wx, wzF, true],
      [-wx + 0.06, wzR, false],
      [wx - 0.06, wzR, false],
    ] as [number, number, boolean][]) {
      const wheel = makeRealisticWheel(r, isFront ? 0.3 : 0.48, {
        spokes: 8,
        isDual: !isFront,
        rimColor: 0xbac2ca,
        tireTreadNormal: pbr?.tireTreadNormal ?? null,
      });
      if (isFront) {
        const pivot = new THREE.Group();
        pivot.position.set(px, r, pz);
        pivot.add(wheel);
        root.add(pivot);
        frontSteerPivots.push(pivot);
      } else {
        wheel.position.set(px, r, pz);
        root.add(wheel);
      }
      wheelMeshes.push(wheel);
    }
  } else if (spec.bodyStyle === 'auto_rickshaw' || spec.bodyStyle === 'e_rickshaw') {
    // Authentic Guwahati 3-Wheel CNG Auto-Rickshaw or Blue/Ivory Electric E-Rickshaw (Toto)
    const isEv = spec.bodyStyle === 'e_rickshaw';
    const w = spec.width;
    const len = spec.length;
    const hl = len * 0.5;
    const r = spec.wheelRadius;
    const canopyMat = new THREE.MeshStandardMaterial({
      color: isEv ? 0xf0eee7 : 0xe8b92c,
      roughness: isEv ? 0.42 : 0.68,
    });
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.85 });

    // 3 Wheels: single front steer wheel + twin rear wheels
    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, r, -hl + 0.34);
    const fW = makeRealisticWheel(r, 0.13, { spokes: 5, tireTreadNormal: pbr?.tireTreadNormal ?? null });
    frontPivot.add(fW);
    bodyGroup.add(frontPivot);
    frontSteerPivots.push(frontPivot);
    wheelMeshes.push(fW);

    for (const sx of [-w * 0.42, w * 0.42]) {
      const rW = makeRealisticWheel(r, 0.14, { spokes: 5, tireTreadNormal: pbr?.tireTreadNormal ?? null });
      rW.position.set(sx, r, hl - 0.44);
      bodyGroup.add(rW);
      wheelMeshes.push(rW);
    }

    // Front mudguard & single telescopic fork
    const mud = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.42), paintMat);
    mud.position.set(0, r + 0.18, -hl + 0.32);
    bodyGroup.add(mud);

    // Lower steel tub body (open sides for passengers!)
    const floor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.12, len * 0.86), trimMat);
    floor.position.set(0, r + 0.1, 0.04);
    bodyGroup.add(floor);

    const frontCowl = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [-hl + 0.06, r + 0.12],
          [-hl, r + 0.68],
          [-hl + 0.34, r + 0.82],
          [-hl + 0.56, r + 0.82],
          [-hl + 0.58, r + 0.12],
        ],
        w * (isEv ? 0.88 : 0.92),
        0.04,
        0.04,
        2,
      ),
      paintMat,
    );
    frontCowl.castShadow = true;
    bodyGroup.add(frontCowl);

    const rearTub = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [0.12, r + 0.12],
          [0.14, r + 0.72],
          [hl - 0.06, r + 0.74],
          [hl, r + 0.12],
        ],
        w * 0.94,
        0.04,
        0.04,
        2,
      ),
      paintMat,
    );
    rearTub.castShadow = true;
    bodyGroup.add(rearTub);

    // Driver saddle & rear passenger bench
    const drvSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.38), benchMat);
    drvSeat.position.set(0, r + 0.44, -0.32);
    bodyGroup.add(drvSeat);
    const paxBench = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.18, 0.44), benchMat);
    paxBench.position.set(0, r + 0.46, hl - 0.42);
    bodyGroup.add(paxBench);
    const paxBack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.48, 0.12), benchMat);
    paxBack.position.set(0, r + 0.74, hl - 0.18);
    bodyGroup.add(paxBack);

    // Sloped front windshield + tubular canopy pillars + curved yellow canvas (or white EV) roof
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.56, 0.04), glassMat);
    ws.position.set(0, r + 1.06, -hl + 0.54);
    ws.rotation.x = -0.22;
    exteriorCabinGroup.add(ws);

    for (const sx of [-w * 0.44, w * 0.44]) {
      for (const pz of [-hl + 0.58, 0.12, hl - 0.14]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.86, 8), trimMat);
        pillar.position.set(sx, r + 1.08, pz);
        exteriorCabinGroup.add(pillar);
      }
      // Protective side grab bar
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.92, 6), chromeMat);
      rail.rotation.x = Math.PI / 2;
      rail.position.set(sx, r + 0.74, -0.04);
      bodyGroup.add(rail);
    }

    const roof = new THREE.Mesh(
      buildExtrudedProfile(
        [
          [-hl + 0.52, r + 1.44],
          [-hl + 0.64, r + 1.56],
          [hl - 0.06, r + 1.56],
          [hl + 0.02, r + 1.38],
          [hl - 0.06, r + 1.42],
        ],
        w * 0.96,
        0.04,
        0.04,
        2,
      ),
      canopyMat,
    );
    roof.castShadow = true;
    exteriorCabinGroup.add(roof);

    if (isEv) {
      // Classic Toto roof luggage rack bars
      for (const sx of [-w * 0.42, w * 0.42]) {
        const rack = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.1, len * 0.66), chromeMat);
        rack.position.set(sx, r + 1.62, 0.22);
        exteriorCabinGroup.add(rack);
      }
    }

    // Center headlamp, rear taillights & authentic HSRP plate (Green EV / Yellow Commercial)
    const hlM = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.07, 14), headMat);
    hlM.rotation.x = Math.PI / 2;
    hlM.position.set(0, r + 0.56, -hl - 0.01);
    bodyGroup.add(hlM);
    for (const sx of [-w * 0.36, w * 0.36]) {
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.07), brakeMat);
      bl.position.set(sx, r + 0.44, hl + 0.02);
      bodyGroup.add(bl);
    }
    const pMat = new THREE.MeshBasicMaterial({ map: getPlateTex(isEv ? 'ev' : 'commercial') });
    const fp = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.1), pMat);
    fp.position.set(0, r + 0.36, -hl - 0.03);
    fp.rotation.y = Math.PI;
    bodyGroup.add(fp);
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.1), pMat);
    rp.position.set(0, r + 0.3, hl + 0.04);
    bodyGroup.add(rp);

    // Handlebar cockpit
    const barPivot = new THREE.Group();
    barPivot.position.set(0, r + 0.88, -hl + 0.62);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.68, 10), trimMat);
    bar.rotation.z = Math.PI / 2;
    barPivot.add(bar);
    interiorGroup.add(barPivot);
    steeringWheelPivot = barPivot;
  } else {
    // Detailed Motorcycles & Indian Step-Through Scooters (including Classic 350 Cruiser & E-Scooter)
    const bs = spec.bodyStyle;
    const isSport = bs === 'sports_bike';
    const isCruiser = bs === 'cruiser_bike';
    const isScooter = bs === 'scooter' || bs === 'e_scooter';
    const isEScooter = bs === 'e_scooter';
    const isTourer = bs === 'touring_bike';
    const r = spec.wheelRadius;
    const wb = spec.wheelBase;

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, r, -wb * 0.5);
    const fWheel = makeRealisticWheel(r, isScooter ? 0.10 : 0.12, {
      spokes: isScooter ? 5 : 6,
      isBike: true,
      caliperColor: isSport ? 0xe05226 : 0x707880,
      tireTreadNormal: pbr?.tireTreadNormal ?? null,
    });
    frontPivot.add(fWheel);
    bodyGroup.add(frontPivot);
    frontSteerPivots.push(frontPivot);
    wheelMeshes.push(fWheel);

    const rWheel = makeRealisticWheel(r, isSport ? 0.165 : isScooter ? 0.11 : 0.135, {
      spokes: isScooter ? 5 : 6,
      isBike: true,
      caliperColor: 0x707880,
      tireTreadNormal: pbr?.tireTreadNormal ?? null,
    });
    rWheel.position.set(0, r, wb * 0.5);
    bodyGroup.add(rWheel);
    wheelMeshes.push(rWheel);

    // Front telescopic/USD fork tubes
    const forkMat = isSport
      ? new THREE.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.2, metalness: 0.92 })
      : chromeMat;
    for (const side of [-0.095, 0.095]) {
      const fork = new THREE.Mesh(
        new THREE.CylinderGeometry(isSport ? 0.025 : 0.021, 0.021, isScooter ? 0.48 : isTourer ? 0.72 : 0.62, 10),
        forkMat,
      );
      fork.position.set(side, r + (isScooter ? 0.22 : 0.29), -wb * 0.43);
      fork.rotation.x = isScooter ? 0.28 : 0.34;
      bodyGroup.add(fork);
    }

    if (isScooter) {
      // Sculpted Indian Step-Through Scooter body apron, flat floorboard & storage tail
      const apronProfile: [number, number][] = [
        [-wb * 0.46, r + 0.22],
        [-wb * 0.48, r + 0.66],
        [-wb * 0.26, r + 0.78],
        [-wb * 0.18, r + 0.18],
      ];
      const apron = new THREE.Mesh(buildExtrudedProfile(apronProfile, 0.46, 0.04, 0.04, 2), paintMat);
      apron.castShadow = true;
      bodyGroup.add(apron);

      const floor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.09, 0.54), claddingMat);
      floor.position.set(0, r + 0.16, 0.06);
      bodyGroup.add(floor);

      const rearBodyProfile: [number, number][] = [
        [0.10, r + 0.16],
        [0.18, r + 0.44],
        [0.28, r + 0.55],
        [wb * 0.5 + 0.14, r + 0.57],
        [wb * 0.5 + 0.32, r + 0.49],
        [wb * 0.5 + 0.24, r + 0.26],
        [wb * 0.5 + 0.02, r + 0.18],
      ];
      const rearBody = new THREE.Mesh(buildExtrudedProfile(rearBodyProfile, 0.42, 0.06, 0.06, 3), paintMat);
      rearBody.castShadow = true;
      bodyGroup.add(rearBody);
      const mudguard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.22, 0.14), claddingMat);
      mudguard.position.set(0, r + 0.2, wb * 0.5 + 0.22);
      mudguard.rotation.x = 0.35;
      bodyGroup.add(mudguard);
      const grabRail = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.02, 8, 18, Math.PI), chromeMat);
      grabRail.rotation.x = Math.PI / 2;
      grabRail.rotation.z = Math.PI;
      grabRail.position.set(0, r + 0.61, wb * 0.5 + 0.2);
      bodyGroup.add(grabRail);
      const seat = new THREE.Mesh(
        buildExtrudedProfile(
          [
            [0.14, r + 0.52],
            [0.22, r + 0.62],
            [wb * 0.5 + 0.18, r + 0.64],
            [wb * 0.5 + 0.20, r + 0.52],
          ],
          0.32,
          0.04,
          0.04,
          2,
        ),
        claddingMat,
      );
      bodyGroup.add(seat);
      // Side exhaust muffler (omitted on zero-emission electric scooters!)
      if (!isEScooter) {
        const exhS = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.46, 10), trimMat);
        exhS.rotation.x = Math.PI / 2 - 0.14;
        exhS.position.set(0.22, r + 0.16, wb * 0.5 - 0.06);
        bodyGroup.add(exhS);
      } else {
        const evPlate = new THREE.Mesh(
          new THREE.PlaneGeometry(0.22, 0.1),
          new THREE.MeshBasicMaterial({ map: getPlateTex('ev') }),
        );
        evPlate.position.set(0, r + 0.24, wb * 0.5 + 0.3);
        bodyGroup.add(evPlate);
      }
    } else {
      // Sculpted motorcycle fuel tank, engine block, frame & tail
      const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.5), new THREE.MeshStandardMaterial({ color: isCruiser ? 0x3b4147 : 0x262a2f, roughness: isCruiser ? 0.34 : 0.48, metalness: 0.72 }));
      engine.position.set(0, r + 0.22, 0.02);
      engine.castShadow = true;
      bodyGroup.add(engine);

      const tankProfile: [number, number][] = isCruiser
        ? [
            [-0.44, r + 0.48],
            [-0.32, r + 0.72],
            [-0.04, r + 0.74],
            [0.18, r + 0.50],
            [0.06, r + 0.42],
          ]
        : [
            [-0.42, r + 0.46],
            [-0.36, r + 0.68],
            [-0.08, r + (isTourer ? 0.78 : 0.72)],
            [0.16, r + 0.52],
            [0.08, r + 0.42],
          ];
      const tank = new THREE.Mesh(
        buildExtrudedProfile(tankProfile, isSport ? 0.36 : isTourer || isCruiser ? 0.38 : 0.30, 0.045, 0.045, 3),
        paintMat,
      );
      tank.castShadow = true;
      bodyGroup.add(tank);

      if (isCruiser) {
        // Chrome tank badge strips & knee pads + classic round chrome headlight nacelle
        for (const side of [-1, 1]) {
          const pad = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.2), chromeMat);
          pad.position.set(side * 0.2, r + 0.58, -0.14);
          bodyGroup.add(pad);
        }
        const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.12, 16), chromeMat);
        bezel.rotation.x = Math.PI / 2;
        bezel.position.set(0, r + 0.64, -wb * 0.51);
        bodyGroup.add(bezel);
      }

      const seatMat = isCruiser
        ? new THREE.MeshStandardMaterial({ color: 0x5d3922, roughness: 0.78 })
        : claddingMat;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(isCruiser ? 0.29 : 0.26, 0.11, 0.68), seatMat);
      seat.position.set(0, r + 0.48, 0.38);
      seat.rotation.x = isSport ? 0.16 : isCruiser ? 0.0 : 0.04;
      bodyGroup.add(seat);

      const tail = new THREE.Mesh(
        buildExtrudedProfile(
          [
            [0.54, r + 0.44],
            [0.62, r + 0.56],
            [0.98, r + (isCruiser ? 0.52 : 0.60)],
            [0.92, r + 0.44],
          ],
          0.22,
          0.02,
          0.02,
          2,
        ),
        paintMat,
      );
      bodyGroup.add(tail);

      if (isTourer) {
        // Adventure touring windscreen & side pannier boxes
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.02), glassMat);
        screen.position.set(0, r + 0.94, -wb * 0.42);
        screen.rotation.x = -0.35;
        bodyGroup.add(screen);
        const pannierMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.42, metalness: 0.65 });
        for (const side of [-0.30, 0.30]) {
          const box = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 0.42), pannierMat);
          box.position.set(side, r + 0.46, 0.72);
          bodyGroup.add(box);
        }
      }

      // Swept chrome exhaust muffler (classic long horizontal peashooter on Cruiser 350!)
      const exhCurve = isCruiser
        ? new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.14, r + 0.16, -0.18),
            new THREE.Vector3(0.23, r + 0.08, 0.25),
            new THREE.Vector3(0.23, r + 0.09, 0.92),
          ])
        : new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.14, r + 0.14, -0.06),
            new THREE.Vector3(0.22, r + 0.10, 0.25),
            new THREE.Vector3(0.22, r + (isSport ? 0.26 : 0.18), 0.74),
          ]);
      const exh = new THREE.Mesh(new THREE.TubeGeometry(exhCurve, 12, isCruiser ? 0.044 : 0.04, 10, false), chromeMat);
      bodyGroup.add(exh);
    }

    // Handlebar, mirrors, headlight cowl & LED DRL
    const barY = r + (isScooter ? 0.80 : isTourer ? 0.84 : isCruiser ? 0.82 : 0.74);
    const barZ = -wb * (isScooter ? 0.28 : 0.34);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, isTourer ? 0.82 : 0.72, 10), trimMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, barY, barZ);
    bodyGroup.add(bar);

    for (const side of [-1, 1]) {
      const mStalk = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 6), trimMat);
      mStalk.position.set(side * 0.28, barY + 0.1, barZ);
      mStalk.rotation.z = -side * 0.35;
      bodyGroup.add(mStalk);
      const mGlass = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.07, 0.02), trimMat);
      mGlass.position.set(side * 0.34, barY + 0.2, barZ);
      bodyGroup.add(mGlass);
    }

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, r + (isScooter ? 0.78 : 0.62), -wb * (isScooter ? 0.34 : 0.56));
    bodyGroup.add(hl);

    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), brakeMat);
    bl.position.set(0, r + 0.52, isScooter ? wb * 0.5 + 0.28 : 0.94);
    bodyGroup.add(bl);

    // Articulated Rider with armored jacket, bent arms/legs & aerodynamic full-face dark-visor helmet (hidden in cockpit mode)
    const jacketMat = new THREE.MeshStandardMaterial({ color: isSport ? 0x1e242c : isTourer ? 0x3f4a3d : 0x26323d, roughness: 0.72, metalness: 0.06 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.85 });
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: isSport ? 0x22262b : 0x313842, roughness: 0.16, metalness: 0.35, clearcoat: 1.0, clearcoatRoughness: 0.08 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: isSport ? 0xe07a16 : 0xe8a33d, roughness: 0.25 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x090d12, roughness: 0.04, metalness: 0.92 });

    const leanX = isSport ? -0.44 : isScooter ? -0.05 : -0.18;
    const riderZ = isScooter ? 0.34 : 0.18;
    const riderBaseY = r + (isScooter ? 0.84 : 0.82);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.21), jacketMat);
    torso.position.set(0, riderBaseY + 0.06, riderZ);
    torso.rotation.x = leanX;
    torso.castShadow = true;
    exteriorCabinGroup.add(torso);

    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.24, 6, 10), jacketMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.set(0, riderBaseY + 0.22, riderZ - (isSport ? 0.08 : 0.02));
    exteriorCabinGroup.add(shoulders);

    // Arms reaching toward handlebars & bent riding legs
    for (const side of [-1, 1]) {
      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.24, 4, 8), jacketMat);
      upperArm.position.set(side * 0.21, riderBaseY + 0.12, riderZ - 0.14);
      upperArm.rotation.x = 0.72;
      upperArm.rotation.z = -side * 0.16;
      exteriorCabinGroup.add(upperArm);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.064, 0.26, 4, 8), pantsMat);
      thigh.position.set(side * 0.16, r + (isScooter ? 0.56 : 0.50), riderZ - 0.14);
      thigh.rotation.x = Math.PI / 2 - 0.28;
      exteriorCabinGroup.add(thigh);

      const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.24, 4, 8), pantsMat);
      calf.position.set(side * 0.18, r + (isScooter ? 0.34 : 0.32), riderZ - (isScooter ? 0.30 : 0.18));
      calf.rotation.x = isScooter ? -0.1 : 0.32;
      exteriorCabinGroup.add(calf);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 18, 16), helmetMat);
    head.scale.set(0.95, 1.0, 1.12);
    head.position.set(0, r + (isScooter ? 1.24 : 1.19), isSport ? -0.02 : isScooter ? 0.28 : 0.10);
    head.castShadow = true;
    exteriorCabinGroup.add(head);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.03, 0.22), stripeMat);
    stripe.position.set(0, head.position.y + 0.125, head.position.z + 0.02);
    exteriorCabinGroup.add(stripe);

    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.132, 0.082, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64), visorMat);
    visor.position.set(head.position.x, head.position.y + 0.005, head.position.z - 0.015);
    exteriorCabinGroup.add(visor);

    // First-person motorcycle/scooter TFT LCD dash & handlebars
    const bikeBarPivot = new THREE.Group();
    bikeBarPivot.position.set(0, barY + 0.02, barZ);
    const dashPod = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.045), trimMat);
    dashPod.position.set(0, 0.08, -0.10);
    dashPod.rotation.x = -0.42;
    bikeBarPivot.add(dashPod);
    const lcdMat = pbr?.gaugeClusterBike
      ? new THREE.MeshBasicMaterial({ map: pbr.gaugeClusterBike })
      : new THREE.MeshBasicMaterial({ color: 0x56c2ff });
    const lcd = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.082), lcdMat);
    lcd.position.set(0, 0.085, -0.075);
    lcd.rotation.x = -0.42;
    bikeBarPivot.add(lcd);
    const barGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.74, 10), trimMat);
    barGrip.rotation.z = Math.PI / 2;
    bikeBarPivot.add(barGrip);
    interiorGroup.add(bikeBarPivot);
    steeringWheelPivot = bikeBarPivot;
  }

  let headlightBeam: THREE.SpotLight | null = null;
  if (withSpotLight) {
    headlightBeam = new THREE.SpotLight(0xfff1cf, 0, 62, Math.PI / 4.6, 0.55, 1.25);
    headlightBeam.position.set(0, spec.category === 'motorcycle' ? 0.92 : spec.category === 'bus' ? 1.15 : 0.78, -spec.length * 0.45);
    const target = new THREE.Object3D();
    target.position.set(0, -0.35, -28);
    root.add(target);
    headlightBeam.target = target;
    root.add(headlightBeam);
  }

  return {
    root,
    bodyGroup,
    exteriorCabinGroup,
    interiorGroup,
    steeringWheelPivot,
    wheelMeshes,
    frontSteerPivots,
    headlightMats,
    brakeLightMats,
    leftIndMats,
    rightIndMats,
    paintMat,
    headlightBeam,
  };
}

export type TrafficVehicleKind =
  | 'auto'
  | 'erickshaw'
  | 'hatchback'
  | 'sedan'
  | 'suv'
  | 'bike'
  | 'scooter'
  | 'bus'
  | 'mini_truck'
  | 'truck';

/** Disposes an ambient traffic mesh group safely when despawned. */
export function disposeTrafficMesh(group: THREE.Group): void {
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => mats.add(m));
      else mats.add(mesh.material);
    }
  });
  mats.forEach((m) => m.dispose());
}

/** Realistic lightweight LOD-ready ambient Indian traffic vehicles seen daily on Guwahati roads. */
export function buildTrafficVehicleMesh(
  kind: TrafficVehicleKind,
  colorHex: number,
  shadowTex: THREE.CanvasTexture | null,
): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x181b1e, roughness: 0.85 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.28, metalness: 0.86 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x182630, roughness: 0.08, clearcoat: 0.9, metalness: 0.25 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3c8 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xe62e24 });

  const addShadow = (w: number, l: number) => {
    if (!shadowTex) return;
    const s = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.32, l * 1.18),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.48, depthWrite: false }),
    );
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.025;
    g.add(s);
  };

  const addQuickWheel = (x: number, y: number, z: number, r: number, w: number) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 12), darkMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(x, y, z);
    g.add(tire);
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.015, 8), rimMat);
    rim.rotation.z = Math.PI / 2;
    rim.position.set(x, y, z);
    g.add(rim);
  };

  if (kind === 'auto' || kind === 'erickshaw') {
    const isEv = kind === 'erickshaw';
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: isEv ? colorHex : 0x17703c, roughness: 0.34, clearcoat: 0.65 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: isEv ? 0xefede6 : 0xe3b42b, roughness: isEv ? 0.45 : 0.65 });
    const body = new THREE.Mesh(
      buildExtrudedProfile([[-1.25, 0.28], [-1.22, 0.88], [-0.45, 0.96], [1.22, 0.92], [1.24, 0.28]], isEv ? 1.18 : 1.28, 0.04, 0.04, 2),
      bodyMat,
    );
    body.castShadow = true;
    g.add(body);
    const canopy = new THREE.Mesh(
      buildExtrudedProfile([[-0.9, 0.96], [-0.62, isEv ? 1.78 : 1.68], [1.14, isEv ? 1.78 : 1.66], [1.22, 0.96]], isEv ? 1.18 : 1.3, 0.04, 0.04, 2),
      canopyMat,
    );
    g.add(canopy);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.52, 0.06), glassMat);
    ws.position.set(0, 1.28, -0.78);
    ws.rotation.x = -0.32;
    g.add(ws);
    addQuickWheel(0, 0.23, -1.04, 0.23, 0.13);
    addQuickWheel(-0.54, 0.23, 0.9, 0.23, 0.14);
    addQuickWheel(0.54, 0.23, 0.9, 0.23, 0.14);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 10), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.68, -1.28);
    g.add(hl);
    addShadow(1.36, 2.6);
  } else if (kind === 'bus') {
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.36, clearcoat: 0.6 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe69f28, roughness: 0.38 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xebe6d8, roughness: 0.42 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.48, 1.15, 9.2), bodyMat);
    lower.position.set(0, 1.12, 0);
    lower.castShadow = true;
    g.add(lower);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.22, 9.24), stripeMat);
    stripe.position.set(0, 1.38, 0);
    g.add(stripe);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.35, 9.1), glassMat);
    upper.position.set(0, 2.34, 0);
    g.add(upper);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.46, 0.22, 9.14), creamMat);
    roof.position.set(0, 3.06, 0);
    g.add(roof);
    for (const side of [-1, 1]) {
      addQuickWheel(side * 1.16, 0.48, -3.0, 0.48, 0.3);
      addQuickWheel(side * 1.12, 0.48, 2.8, 0.48, 0.42);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), headMat);
      hl.position.set(side * 0.88, 0.82, -4.62);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), tailMat);
      tl.position.set(side * 0.92, 0.92, 4.62);
      g.add(tl);
    }
    addShadow(2.5, 9.4);
  } else if (kind === 'mini_truck') {
    const cabMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.34, clearcoat: 0.55 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.78, 1.48, 1.5), cabMat);
    cab.position.set(0, 1.24, -1.45);
    cab.castShadow = true;
    g.add(cab);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.85, 2.8), new THREE.MeshStandardMaterial({ color: 0x7a5b38, roughness: 0.86 }));
    bed.position.set(0, 1.02, 0.85);
    bed.castShadow = true;
    g.add(bed);
    for (const side of [-1, 1]) {
      addQuickWheel(side * 0.86, 0.36, -1.35, 0.36, 0.22);
      addQuickWheel(side * 0.86, 0.36, 1.35, 0.36, 0.26);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMat);
      hl.position.set(side * 0.62, 0.72, -2.22);
      g.add(hl);
    }
    addShadow(1.9, 4.8);
  } else if (kind === 'truck') {
    const cabMat = new THREE.MeshPhysicalMaterial({ color: 0xd99b26, roughness: 0.35, clearcoat: 0.55 });
    const bedMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.72 });
    const cab = new THREE.Mesh(buildExtrudedProfile([[-3.0, 0.52], [-3.0, 1.5], [-2.7, 2.35], [-1.0, 2.35], [-1.0, 0.52]], 2.15, 0.04, 0.04, 2), cabMat);
    cab.castShadow = true;
    g.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.08), glassMat);
    ws.position.set(0, 1.82, -2.92);
    ws.rotation.x = -0.22;
    g.add(ws);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.25, 4.4), bedMat);
    bed.position.set(0, 1.72, 1.28);
    bed.castShadow = true;
    g.add(bed);
    const tailBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.65),
      new THREE.MeshBasicMaterial({ map: getTruckTailBoardTex() }),
    );
    tailBoard.position.set(0, 1.35, 3.5);
    g.add(tailBoard);
    for (const side of [-1, 1]) {
      addQuickWheel(side * 1.02, 0.45, -2.0, 0.45, 0.28);
      addQuickWheel(side * 1.02, 0.45, 2.2, 0.45, 0.34);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.08), headMat);
      hl.position.set(side * 0.78, 0.85, -3.02);
      g.add(hl);
    }
    addShadow(2.3, 6.6);
  } else if (kind === 'bike' || kind === 'scooter') {
    const isScoot = kind === 'scooter';
    const tankMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.24, metalness: 0.42, clearcoat: 0.85 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(isScoot ? 0.38 : 0.28, 0.48, isScoot ? 1.35 : 1.48), tankMat);
    frame.position.set(0, isScoot ? 0.56 : 0.62, 0);
    g.add(frame);
    const rider = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.34, 4, 8), darkMat);
    rider.position.set(0, 1.12, 0.08);
    g.add(rider);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.145, 10, 10), new THREE.MeshPhysicalMaterial({ color: 0xe8e6e0, roughness: 0.18, clearcoat: 0.9 }));
    helm.position.set(0, 1.54, 0.02);
    g.add(helm);
    for (const wz of [-0.66, 0.66]) addQuickWheel(0, isScoot ? 0.24 : 0.3, wz, isScoot ? 0.24 : 0.3, 0.11);
    addShadow(0.7, 2.0);
  } else {
    // Hatchback, Sedan, or SUV ambient Indian traffic car
    const isSuv = kind === 'suv';
    const isHatch = kind === 'hatchback';
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.24, metalness: 0.48, clearcoat: 0.9, clearcoatRoughness: 0.08 });
    const lenHalf = isHatch ? 1.82 : isSuv ? 2.15 : 2.05;
    const width = isSuv ? 1.86 : 1.76;
    const lowerTop = isSuv ? 0.92 : 0.78;
    const roofY = isSuv ? 1.66 : 1.34;
    const lower = new THREE.Mesh(
      buildExtrudedProfile([[-lenHalf, 0.22], [-lenHalf, 0.58], [-lenHalf + 0.34, lowerTop - 0.04], [lenHalf - 0.08, lowerTop], [lenHalf, 0.58], [lenHalf - 0.08, 0.22]], width, 0.04, 0.05, 2),
      bodyMat,
    );
    lower.castShadow = true;
    g.add(lower);
    const cabEnd = isHatch || isSuv ? lenHalf - 0.2 : 1.28;
    const cab = new THREE.Mesh(
      buildExtrudedProfile([[-0.98, lowerTop - 0.02], [-0.46, roofY], [cabEnd - 0.28, roofY], [cabEnd, lowerTop]], width * 0.86, 0.03, 0.04, 2),
      glassMat,
    );
    g.add(cab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.07, cabEnd + 0.22), bodyMat);
    roof.position.set(0, roofY + 0.02, (cabEnd - 0.74) * 0.5);
    g.add(roof);
    const wR = isSuv ? 0.38 : 0.32;
    for (const side of [-1, 1]) {
      addQuickWheel(side * (width * 0.47), wR, -lenHalf + 0.72, wR, 0.22);
      addQuickWheel(side * (width * 0.47), wR, lenHalf - 0.72, wR, 0.22);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), headMat);
      hl.position.set(side * (width * 0.35), 0.62, -lenHalf - 0.01);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), tailMat);
      tl.position.set(side * (width * 0.35), 0.64, lenHalf + 0.01);
      g.add(tl);
    }
    addShadow(width + 0.1, lenHalf * 2.05);
  }

  return g;
}
