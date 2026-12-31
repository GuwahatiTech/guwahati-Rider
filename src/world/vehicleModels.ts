import * as THREE from 'three';
import type { VehicleSpec } from '../game/types';
import {
  createBusDestTexture,
  createLicensePlateTexture,
  createTruckTailBoardTexture,
  type PbrTextureSet,
} from './pbrTextures';
import {
  addWheelArchFlares,
  buildArchedTarpGeometry,
  buildAutoCanopyGeometry,
  buildBusShellGeometry,
  buildCarGreenhouseStations,
  buildCarLowerStations,
  buildLoftedShell,
  buildMotorcycleTankGeometry,
  buildRoofCapGeometry,
  createCarPaintMapTexture,
} from './vehicleGeometry';
import {
  applyBikeVariantOverlays,
  applyCarVariantOverlays,
  applySpecialCommercialBody,
  buildTrafficLodMesh,
} from './vehicleVariants';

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
  carPaintMap: THREE.CanvasTexture | null;
} = {
  platePrivate: null,
  plateCommercial: null,
  plateEv: null,
  busDest: null,
  coachDest: null,
  truckTailBoard: null,
  carPaintMap: null,
};

function getCarPaintMap(): THREE.CanvasTexture | null {
  if (!sharedTexCache.carPaintMap) {
    sharedTexCache.carPaintMap = createCarPaintMapTexture();
  }
  return sharedTexCache.carPaintMap;
}

function getPlateTex(variant: boolean | 'private' | 'commercial' | 'ev' = false): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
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

function getBusDestTex(coach = false): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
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

function getTruckTailBoardTex(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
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
    isSpoked?: boolean;
  } = {},
): THREE.Group {
  const g = new THREE.Group();
  const spokes = options.spokes ?? 5;
  const isBike = options.isBike ?? false;
  const isSpoked = options.isSpoked ?? false;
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

  // Dark inner barrel (omitted on wire-spoked classic motorcycles so daylight passes through!)
  if (!isSpoked) {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(rimR, rimR, width * 0.72, 20),
      darkInnerMat,
    );
    barrel.rotation.z = Math.PI / 2;
    g.add(barrel);
  }

  // Metallic outer lip ring on both faces
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(
      new THREE.TorusGeometry(rimR * 0.95, radius * (isSpoked ? 0.032 : 0.042), 8, 24),
      alloyMat,
    );
    lip.rotation.y = Math.PI / 2;
    lip.position.x = side * hw * (isSpoked ? 0.52 : 0.74);
    g.add(lip);

    if (isSpoked) {
      // Authentic crossed wire spokes for classic cruisers, ADVs & cafe racers
      for (let i = 0; i < 14; i++) {
        const ang = (i / 14) * Math.PI * 2;
        const wire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.004, 0.004, innerRimR * 1.92, 4),
          alloyMat,
        );
        wire.position.x = side * hw * 0.24;
        wire.rotation.x = ang;
        wire.rotation.z = side * 0.14;
        g.add(wire);
      }
    } else {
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

  // Automotive metallic clearcoat PBR paint with subtle panel-seam shading & micro-flake
  const paintMap = getCarPaintMap();
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    map: paintMap ?? undefined,
    roughness: 0.18,
    metalness: 0.58,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.35,
  });
  const claddingMat = new THREE.MeshStandardMaterial({ color: 0x16191d, roughness: 0.78, metalness: 0.12 });
  const linerMat = new THREE.MeshStandardMaterial({ color: 0x0a0c0e, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x121519, roughness: 0.45, metalness: 0.35 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.08, metalness: 0.96, envMapIntensity: 1.45 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c1924,
    roughness: 0.03,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    transparent: true,
    opacity: 0.80,
    envMapIntensity: 1.75,
    depthWrite: false,
  });
  const fritMat = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.22, metalness: 0.15 });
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

    const waistY = is4x4
      ? groundClear + 0.75
      : isLargeSuv
        ? groundClear + 0.78
        : isSuv
          ? groundClear + 0.71
          : isTallboy
            ? groundClear + 0.67
            : groundClear + 0.62;
    const roofY = is4x4
      ? waistY + 0.78
      : isTallboy
        ? waistY + 0.72
        : isLargeSuv
          ? waistY + 0.66
          : isSuv
            ? waistY + 0.58
            : waistY + 0.52;

    const bodyPreset = {
      length: len,
      width: w,
      wheelBase: spec.wheelBase,
      wheelRadius: r,
      groundClear,
      waistY,
      roofY,
      style: bs as 'hatchback' | 'tallboy' | 'ev_hatch' | 'sedan' | 'suv' | 'offroad_4x4' | 'large_suv',
    };

    // 1. Sculpted 3D multi-station lofted lower body (curved fenders, tumblehome, bumper wrap, bonnet crown)
    const lowerBody = new THREE.Mesh(buildLoftedShell(buildCarLowerStations(bodyPreset), 12), paintMat);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    // Lower dark rocker sills & underbody shadow skirt (grounds stance realistically!)
    const underTray = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.09, spec.wheelBase * 1.15), linerMat);
    underTray.position.set(0, groundClear + 0.02, 0);
    bodyGroup.add(underTray);
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.13, spec.wheelBase * 0.66), claddingMat);
    rocker.position.set(0, groundClear + 0.09, 0);
    bodyGroup.add(rocker);

    // Sculpted wheel-arch inner liners & flared fender eyebrows around all 4 wheels
    addWheelArchFlares(
      bodyGroup,
      [
        [-w * 0.455, -spec.wheelBase * 0.5],
        [w * 0.455, -spec.wheelBase * 0.5],
        [-w * 0.455, spec.wheelBase * 0.5],
        [w * 0.455, spec.wheelBase * 0.5],
      ],
      w * 0.495,
      r,
      isSuv || isEvCar ? claddingMat : paintMat,
      linerMat,
      is4x4 ? 0.075 : isSuv ? 0.058 : 0.042,
    );

    if (isEvCar) {
      const evAccentMat = new THREE.MeshStandardMaterial({
        color: 0x35d0e8,
        roughness: 0.25,
        metalness: 0.4,
        emissive: 0x0a6c7a,
        emissiveIntensity: 0.4,
      });
      for (const side of [-1, 1]) {
        const sStrip = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.04, spec.wheelBase * 0.60), evAccentMat);
        sStrip.position.set(side * (w * 0.485), groundClear + 0.13, 0);
        bodyGroup.add(sStrip);
      }
      const fAccent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.70, 0.032, 0.05), evAccentMat);
      fAccent.position.set(0, groundClear + 0.34, -hl - 0.015);
      bodyGroup.add(fAccent);
      const rAccent = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.03, 0.045), evAccentMat);
      rAccent.position.set(0, groundClear + 0.24, hl + 0.01);
      bodyGroup.add(rAccent);
    }

    if (is4x4) {
      for (const side of [-1, 1]) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.055, spec.wheelBase * 0.60), claddingMat);
        step.position.set(side * (w * 0.51), groundClear + 0.02, 0);
        bodyGroup.add(step);
      }
      const snorkel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.85, 10), claddingMat);
      snorkel.position.set(w * 0.48, groundClear + 1.02, -hl * 0.22);
      snorkel.rotation.x = -0.18;
      bodyGroup.add(snorkel);
      const spare = makeRealisticWheel(r * 0.90, 0.24, {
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
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.055, spec.wheelBase * 0.62), chromeMat);
        step.position.set(side * (w * 0.495), groundClear + 0.04, 0);
        bodyGroup.add(step);
      }
    }

    // 2. Sculpted tumblehome upper greenhouse (wider at beltline, curving smoothly inward to roof!)
    const gh = buildCarGreenhouseStations(bodyPreset);
    const { glassZStart, roofZStart, roofZEnd, glassZEnd } = gh;

    const glassCore = new THREE.Mesh(buildLoftedShell(gh.stations, 10), glassMat);
    glassCore.renderOrder = 2;
    exteriorCabinGroup.add(glassCore);

    // Curved contoured roof crown sitting flush on the greenhouse (supports seamless dual-tone contrast roofHex!)
    const dualToneRoofHex = spec.visualProfile?.roofHex;
    const roofMat = is4x4
      ? claddingMat
      : dualToneRoofHex
        ? new THREE.MeshPhysicalMaterial({
            color: parseInt(dualToneRoofHex.replace('#', ''), 16) || 0x181c22,
            roughness: 0.14,
            metalness: 0.45,
            clearcoat: 1.0,
            clearcoatRoughness: 0.06,
          })
        : isEvCar
          ? trimMat
          : paintMat;
    const roofCap = new THREE.Mesh(
      buildRoofCapGeometry(glassZStart, roofZStart, roofZEnd, w, roofY, is4x4),
      roofMat,
    );
    roofCap.castShadow = true;
    exteriorCabinGroup.add(roofCap);

    // Rear roof-integrated spoiler lip + bright red CHMSL 3rd brake light!
    if (!is4x4) {
      const spW = w * 0.68;
      const spoiler = new THREE.Mesh(new THREE.BoxGeometry(spW, 0.048, 0.22), isEvCar || bs === 'hatchback' ? trimMat : paintMat);
      spoiler.position.set(0, roofY + 0.025, roofZEnd + 0.08);
      spoiler.rotation.x = 0.15;
      exteriorCabinGroup.add(spoiler);
      const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.024, 0.04), brakeMat);
      chmsl.position.set(0, roofY + 0.028, roofZEnd + 0.195);
      exteriorCabinGroup.add(chmsl);
    }

    if (isSuv && !is4x4) {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.055, roofZEnd - roofZStart - 0.14), chromeMat);
        rail.position.set(side * (w * 0.295), roofY + 0.088, (roofZStart + roofZEnd) * 0.5);
        exteriorCabinGroup.add(rail);
      }
    }

    // Shark-fin roof antenna
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.13, 6), trimMat);
    fin.position.set(0, roofY + 0.105, roofZEnd - 0.20);
    fin.scale.set(0.55, 1, 1.9);
    exteriorCabinGroup.add(fin);

    // Black ceramic frit border framing the rear window + rear wiper blade!
    const rGlassMidZ = (roofZEnd + glassZEnd) * 0.5;
    const rGlassAngle = Math.atan2(glassZEnd - roofZEnd, roofY - waistY);
    const rGlassH = Math.hypot(roofY - waistY, glassZEnd - roofZEnd);
    const rearFritTop = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.05, 0.05), fritMat);
    rearFritTop.position.set(0, roofY - 0.015, roofZEnd + 0.03);
    exteriorCabinGroup.add(rearFritTop);
    const rearWiper = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.022, 0.026), fritMat);
    rearWiper.position.set(0.08, waistY + 0.09, glassZEnd - 0.03);
    rearWiper.rotation.x = -rGlassAngle;
    rearWiper.rotation.z = 0.06;
    if (!isSedan) exteriorCabinGroup.add(rearWiper);

    // Angled A/B/C pillars matching exact greenhouse tumblehome inward lean
    const topX = w * 0.365;
    const botX = w * 0.435;
    const midX = (topX + botX) * 0.5;
    const pillarLean = Math.atan2(botX - topX, roofY - waistY);
    for (const side of [-1, 1]) {
      const aLen = Math.hypot(roofY - waistY, roofZStart - glassZStart) + 0.04;
      const aP = new THREE.Mesh(new THREE.BoxGeometry(0.06, aLen, 0.075), trimMat);
      aP.position.set(side * midX, (waistY + roofY) * 0.5, (glassZStart + roofZStart) * 0.5);
      aP.rotation.x = Math.atan2(roofZStart - glassZStart, roofY - waistY);
      aP.rotation.z = side * pillarLean;
      exteriorCabinGroup.add(aP);

      const bP = new THREE.Mesh(new THREE.BoxGeometry(0.048, roofY - waistY + 0.02, 0.11), fritMat);
      bP.position.set(side * (midX + 0.012), (waistY + roofY) * 0.5, 0.08);
      bP.rotation.z = side * pillarLean;
      exteriorCabinGroup.add(bP);

      const cP = new THREE.Mesh(new THREE.BoxGeometry(0.072, rGlassH + 0.02, 0.14), isEvCar ? fritMat : paintMat);
      cP.position.set(side * (midX - 0.012), (waistY + roofY) * 0.5, rGlassMidZ);
      cP.rotation.x = -rGlassAngle;
      cP.rotation.z = side * pillarLean;
      exteriorCabinGroup.add(cP);

      // Sculpted chrome pull door handles & beltline window chrome trim
      const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.022, glassZEnd - glassZStart - 0.48), chromeMat);
      beltTrim.position.set(side * (w * 0.452), waistY + 0.005, (glassZStart + glassZEnd) * 0.5);
      bodyGroup.add(beltTrim);

      for (const hz of [-0.14, 0.68]) {
        const handle = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.038, 0.14), chromeMat);
        handle.position.set(side * (w * 0.492), waistY - 0.14, hz);
        bodyGroup.add(handle);
      }

      // Contoured aerodynamic wing mirror with stalk, painted cap & LED indicator strip
      const mStalk = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.042, 0.055), trimMat);
      mStalk.position.set(side * (w * 0.465), waistY + 0.06, glassZStart + 0.24);
      bodyGroup.add(mStalk);
      const mCap = new THREE.Mesh(new THREE.SphereGeometry(0.072, 12, 10), paintMat);
      mCap.scale.set(1.38, 0.72, 0.88);
      mCap.position.set(side * (w * 0.54), waistY + 0.085, glassZStart + 0.23);
      bodyGroup.add(mCap);
      const mLed = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.018, 0.02), side < 0 ? leftIndMat : rightIndMat);
      mLed.position.set(side * (w * 0.555), waistY + 0.085, glassZStart + 0.175);
      bodyGroup.add(mLed);
    }

    // Subtle interior cabin seats behind dark reflective tinted glass
    addVisibleSeats(bodyGroup, w * 0.88, groundClear + 0.06, -0.05, isLargeSuv ? 3 : 2);

    // Build realistic RHD cockpit interior
    steeringWheelPivot = buildCarInterior(interiorGroup, spec, w, waistY - 0.06, -0.56, pbr);

    // Front radiator grille / EV closed aero fascia / 4x4 vertical slats
    const grilleH = is4x4 ? 0.34 : isLargeSuv ? 0.28 : 0.22;
    const grilleY = groundClear + (is4x4 ? 0.46 : isLargeSuv ? 0.42 : 0.35);
    const grille = new THREE.Mesh(
      new THREE.BoxGeometry(w * (isEvCar ? 0.56 : 0.50), grilleH, 0.08),
      isEvCar ? paintMat : trimMat,
    );
    grille.position.set(0, grilleY, -hl - 0.005);
    bodyGroup.add(grille);

    if (is4x4) {
      for (let s = -2; s <= 2; s++) {
        const slot = new THREE.Mesh(new THREE.BoxGeometry(0.075, grilleH * 0.78, 0.095), claddingMat);
        slot.position.set(s * 0.145, grilleY, -hl - 0.012);
        bodyGroup.add(slot);
      }
    } else if (!isEvCar) {
      const slatCount = isLargeSuv ? 4 : 2;
      for (let s = 0; s < slatCount; s++) {
        const sy = grilleY - grilleH * 0.28 + (s / Math.max(1, slatCount - 1)) * grilleH * 0.56;
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w * 0.44, 0.022, 0.088), chromeMat);
        slat.position.set(0, sy, -hl - 0.012);
        bodyGroup.add(slat);
      }
    }

    // Center front & rear chrome oval brand crest emblems
    const fEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.022, 16), chromeMat);
    fEmblem.rotation.x = Math.PI / 2;
    fEmblem.scale.set(1.25, 1, 0.85);
    fEmblem.position.set(0, grilleY + (is4x4 ? 0.12 : 0.02), -hl - 0.048);
    bodyGroup.add(fEmblem);

    // Lower front bumper intake, fog lamp housings & skid plate
    const fIntake = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.11, 0.10), fritMat);
    fIntake.position.set(0, groundClear + 0.17, -hl - 0.005);
    bodyGroup.add(fIntake);
    const fSkid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.075, 0.12), isSuv ? chromeMat : claddingMat);
    fSkid.position.set(0, groundClear + 0.105, -hl - 0.008);
    bodyGroup.add(fSkid);

    // Rear lower sculpted diffuser valance, chrome trunk garnish bar & emblem
    const rDiffuser = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.13, 0.08), claddingMat);
    rDiffuser.position.set(0, groundClear + 0.18, hl - 0.032);
    bodyGroup.add(rDiffuser);
    const rGarnish = new THREE.Mesh(new THREE.BoxGeometry(w * 0.38, 0.030, 0.04), chromeMat);
    rGarnish.position.set(0, grilleY + 0.22, hl + 0.014);
    bodyGroup.add(rGarnish);
    const rEmblem = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.022, 16), chromeMat);
    rEmblem.rotation.x = Math.PI / 2;
    rEmblem.scale.set(1.25, 1, 0.85);
    rEmblem.position.set(0, grilleY + 0.27, hl + 0.022);
    bodyGroup.add(rEmblem);

    // Recessed dark license plate alcove frame
    const rRecess = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.15, 0.04), fritMat);
    rRecess.position.set(is4x4 ? -0.45 : 0, groundClear + 0.30, hl + 0.012);
    bodyGroup.add(rRecess);

    for (const side of [-1, 1]) {
      // Sculpted corner-wrapping headlight cluster + projector + DRL blade + fog pod
      if (is4x4) {
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.102, 0.102, 0.08, 18), trimMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side * (w * 0.30), grilleY + 0.04, -hl - 0.01);
        bodyGroup.add(pod);
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.09, 18), headMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(side * (w * 0.30), grilleY + 0.04, -hl - 0.018);
        bodyGroup.add(lens);
      } else {
        const hBezel = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.11), fritMat);
        hBezel.position.set(side * (w * 0.32), grilleY + 0.05, -hl + 0.025);
        hBezel.rotation.y = side * -0.26;
        bodyGroup.add(hBezel);
        const hLens = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.08, 14), headMat);
        hLens.rotation.x = Math.PI / 2;
        hLens.position.set(side * (w * 0.31), grilleY + 0.05, -hl + 0.01);
        bodyGroup.add(hLens);
        const drl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.024, 0.09), drlMat);
        drl.position.set(side * (w * 0.32), grilleY + 0.10, -hl + 0.015);
        drl.rotation.y = side * -0.26;
        bodyGroup.add(drl);
        // Lower fog lamp pod
        const fogRing = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 12), chromeMat);
        fogRing.rotation.x = Math.PI / 2;
        fogRing.position.set(side * (w * 0.34), groundClear + 0.18, -hl + 0.045);
        bodyGroup.add(fogRing);
      }

      // Wrap-around smoked LED taillight clusters tucked cleanly into curved rear quarter
      const tBezel = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.145, 0.11), fritMat);
      tBezel.position.set(side * (w * 0.305), grilleY + 0.17, hl - 0.058);
      tBezel.rotation.y = side * 0.28;
      bodyGroup.add(tBezel);
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.042, 0.09), brakeMat);
      bl.position.set(side * (w * 0.305), grilleY + 0.20, hl - 0.042);
      bl.rotation.y = side * 0.28;
      bodyGroup.add(bl);
      const bl2 = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.09), brakeMat);
      bl2.position.set(side * (w * 0.328), grilleY + 0.145, hl - 0.046);
      bl2.rotation.y = side * 0.28;
      bodyGroup.add(bl2);

      // Lower bumper safety reflector strip
      const ref = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.030, 0.04), brakeMat);
      ref.position.set(side * (w * 0.29), groundClear + 0.18, hl - 0.008);
      ref.rotation.y = side * 0.16;
      bodyGroup.add(ref);

      const iMat = side < 0 ? leftIndMat : rightIndMat;
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.095), iMat);
      indF.position.set(side * (w * 0.39), grilleY + 0.01, -hl + 0.03);
      indF.rotation.y = side * -0.26;
      bodyGroup.add(indF);
      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.036, 0.09), iMat);
      indR.position.set(side * (w * 0.348), grilleY + 0.115, hl - 0.044);
      indR.rotation.y = side * 0.28;
      bodyGroup.add(indR);

      // Hollowed chrome exhaust finisher tips (zero tailpipes on EV!)
      if (!isEvCar) {
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.16, 14), chromeMat);
        exh.rotation.x = Math.PI / 2;
        exh.position.set(side * (w * 0.23), groundClear + 0.13, hl - 0.025);
        bodyGroup.add(exh);
        const exhIn = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.17, 12), linerMat);
        exhIn.rotation.x = Math.PI / 2;
        exhIn.position.set(side * (w * 0.23), groundClear + 0.13, hl - 0.023);
        bodyGroup.add(exhIn);
      }
    }

    // Authentic Indian HSRP license plates (Green for EV, White for private)
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex(spec.fuelType === 'electric' ? 'ev' : 'private') });
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), plateMat);
    fPlate.position.set(0, groundClear + 0.22, -hl - 0.056);
    fPlate.rotation.y = Math.PI;
    bodyGroup.add(fPlate);
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.48, 0.12), plateMat);
    rPlate.position.set(is4x4 ? -0.45 : 0, groundClear + 0.30, hl + 0.038);
    bodyGroup.add(rPlate);

    // Apply model-specific sculpted exterior variants (grilles, DRLs, connected tail bars, spare wheel, bullbar, snorkel, dual-tone roof, sunroof, rails, spoiler)
    applyCarVariantOverlays(
      bodyGroup,
      spec,
      {
        w,
        len,
        hl,
        groundClear,
        waistY,
        roofY,
        wheelBase: spec.wheelBase,
        wheelRadius: r,
        grilleY,
      },
      {
        paintMat,
        fritMat,
        claddingMat,
        chromeMat,
        glassMat,
        headMat,
        drlMat,
        brakeMat,
      },
    );

    // 4 Realistic Sculpted Alloy Wheels + Tires + Brake Calipers
    const wheelZFront = -spec.wheelBase * 0.5;
    const wheelZRear = spec.wheelBase * 0.5;
    const wheelX = w * 0.468;
    const wheelOpts = {
      spokes: spec.visualProfile?.car?.spokeCount ?? (isLargeSuv ? 6 : 5),
      caliperColor: spec.visualProfile?.caliperColor ?? (isSedan ? 0xc0392b : isSuv ? 0xd97706 : 0x9aa3ab),
      rimColor: spec.visualProfile?.rimColor ?? (isLargeSuv ? 0xc4cbd1 : 0xd5dbe0),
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

    // Rounded aerodynamic lofted lower chassis shell (low skirt on AC coach keeping wheel arches crisp)
    const skirtBottomY = isCoach ? 0.50 : floorY;
    const lowerBody = new THREE.Mesh(
      buildBusShellGeometry(len, w - (isCoach ? 0.08 : 0.02), skirtBottomY, floorY + 1.06, isCoach),
      paintMat,
    );
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    // Recessed dark bus wheel arches & flares
    addWheelArchFlares(
      bodyGroup,
      [
        [-w * 0.45, -spec.wheelBase * 0.52],
        [w * 0.45, -spec.wheelBase * 0.52],
        [-w * 0.45, spec.wheelBase * 0.48],
        [w * 0.45, spec.wheelBase * 0.48],
      ],
      w * 0.495,
      r,
      claddingMat,
      linerMat,
      0.06,
    );

    // Amber transit stripe wrapping sides, front, and rear
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.18, len * 0.94), stripeMat);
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

    // Upper panoramic curved reflective glass cabin + rounded cream roof crown (in exteriorCabinGroup)
    const upperGlass = new THREE.Mesh(
      buildBusShellGeometry(len - 0.12, w * 0.95, floorY + 1.04, floorY + 2.46, isCoach),
      glassMat,
    );
    upperGlass.renderOrder = 2;
    exteriorCabinGroup.add(upperGlass);

    // Structural rounded cream roof dome shell & twin aerodynamic HVAC condenser pods
    const roofCap = new THREE.Mesh(
      buildBusShellGeometry(len * 0.96, w * 0.95, floorY + 2.38, floorY + 2.58, isCoach),
      creamMat,
    );
    roofCap.castShadow = true;
    exteriorCabinGroup.add(roofCap);
    const busCm = spec.visualProfile?.commercial;
    const acPodCount = busCm?.acPods ?? 2;
    if (acPodCount > 0) {
      const podZs = acPodCount === 1 ? [0.1] : [-1.7, 2.0];
      for (const acZ of podZs) {
        const acPod = new THREE.Mesh(
          buildBusShellGeometry(1.9, 1.46, floorY + 2.54, floorY + 2.78, true),
          acMat,
        );
        acPod.position.z = acZ;
        exteriorCabinGroup.add(acPod);
      }
    }
    if (busCm?.roofCarrier) {
      const railMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.45, metalness: 0.72 });
      const rack = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.22, len * 0.62), railMat);
      rack.position.set(0, floorY + 2.66, 0.25);
      exteriorCabinGroup.add(rack);
    }
    if (busCm?.special === 'school_bus') {
      // Horizontal window guard rails & amber safety beacon
      const guardMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.5 });
      for (const side of [-1, 1]) {
        for (const gy of [floorY + 1.42, floorY + 1.62]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, len * 0.84), guardMat);
          bar.position.set(side * (w * 0.49), gy, 0.2);
          exteriorCabinGroup.add(bar);
        }
      }
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.14, 0.16, 12),
        new THREE.MeshStandardMaterial({ color: 0xffa600, emissive: 0xff9900, emissiveIntensity: 1.8 }),
      );
      beacon.position.set(0, floorY + 2.68, -hl + 1.2);
      exteriorCabinGroup.add(beacon);
    }

    // Window mullions + flush recessed rear panel
    for (const mz of [-4.4, -2.6, -0.8, 1.0, 2.8, 4.4]) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 1.38, 0.11), trimMat);
      mul.position.set(0, floorY + 1.74, mz);
      exteriorCabinGroup.add(mul);
    }
    const rearPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.80, 0.48, 0.08), creamMat);
    rearPanel.position.set(0, floorY + 2.18, hl - 0.07);
    exteriorCabinGroup.add(rearPanel);
    // Flush rear bus windshield bezel, tinted glass, bumper bar & upper amber marker lamps
    const rearGlassFrame = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.76, 0.07), trimMat);
    rearGlassFrame.position.set(0, floorY + 1.48, hl - 0.05);
    exteriorCabinGroup.add(rearGlassFrame);
    const rearBumperTrim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.11, 0.10), claddingMat);
    rearBumperTrim.position.set(0, floorY + 0.09, hl - 0.02);
    exteriorCabinGroup.add(rearBumperTrim);
    for (const sx of [-w * 0.34, w * 0.34]) {
      const marker = new THREE.Mesh(
        new THREE.BoxGeometry(0.14, 0.08, 0.06),
        new THREE.MeshBasicMaterial({ color: 0xffa629 }),
      );
      marker.position.set(sx, floorY + 2.38, hl - 0.01);
      exteriorCabinGroup.add(marker);
    }
    const rearTailpipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 10), chromeMat);
    rearTailpipe.rotation.x = Math.PI / 2;
    rearTailpipe.position.set(-w * 0.34, floorY + 0.02, hl + 0.04);
    exteriorCabinGroup.add(rearTailpipe);

    // Glowing bilingual Assamese/English LED matrix destination board
    const destBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(isCoach ? 1.92 : 1.78, 0.32),
      new THREE.MeshBasicMaterial({ map: getBusDestTex(isCoach) }),
    );
    destBoard.position.set(0, floorY + 2.28, -hl + 0.05);
    destBoard.rotation.y = Math.PI;
    exteriorCabinGroup.add(destBoard);

    if (isCoach) {
      // Underfloor intercity luggage bay seams & chrome handles
      for (const side of [-1, 1]) {
        for (const bz of [-1.4, 0.4, 2.2]) {
          const door = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.62, 1.5), trimMat);
          door.position.set(side * (w * 0.488), floorY + 0.42, bz);
          bodyGroup.add(door);
        }
      }
    }

    // Curb-side doors (-X Indian left side), flush with lofted body contour
    const doorPositions = isCoach ? [-3.85] : [-3.55, 1.95];
    for (const dz of doorPositions) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.88, 1.14), trimMat);
      frame.position.set(-w * 0.485, floorY + 1.12, dz);
      exteriorCabinGroup.add(frame);
      const dGlass = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.32, 0.84), glassMat);
      dGlass.position.set(-w * 0.488, floorY + 1.30, dz);
      exteriorCabinGroup.add(dGlass);
    }

    // Wide bus stalk wing mirrors
    for (const side of [-1, 1]) {
      const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.055), trimMat);
      stalk.position.set(side * (w * 0.5 + 0.16), floorY + 1.66, -hl + 0.25);
      bodyGroup.add(stalk);
      const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.12), trimMat);
      mHead.position.set(side * (w * 0.5 + 0.33), floorY + 1.50, -hl + 0.25);
      bodyGroup.add(mHead);

      // Headlights, taillights & indicators tucked into lofted bumper corners
      const hlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.09), headMat);
      hlMesh.position.set(side * 0.78, floorY + 0.34, -hl + 0.02);
      bodyGroup.add(hlMesh);
      const blMesh = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.20, 0.09), brakeMat);
      blMesh.position.set(side * 0.78, floorY + 0.46, hl - 0.04);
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

    // Heavy-duty commercial bus wheels (single or dual rear axle for Volvo 9400)
    const busDualRear = !!spec.visualProfile?.commercial?.dualRearAxle;
    const wzF = -spec.wheelBase * 0.52;
    const wzR = spec.wheelBase * 0.48;
    const wx = isCoach ? w * 0.48 : w * 0.455;
    const busWheelEntries: [number, number, boolean][] = [
      [-wx, wzF, true],
      [wx, wzF, true],
      [-wx + 0.08, wzR, false],
      [wx - 0.08, wzR, false],
    ];
    if (busDualRear) {
      busWheelEntries.push([-wx + 0.08, wzR - 1.18, false], [wx - 0.08, wzR - 1.18, false]);
    }
    for (const [px, pz, isFront] of busWheelEntries) {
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
    const tarpTop = new THREE.Mesh(
      buildArchedTarpGeometry(w * 1.02, bedLen * 1.01, 0.42),
      tarpBlueMat,
    );
    tarpTop.position.set(0, baseY + 2.52, bedZ);
    tarpTop.castShadow = true;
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

    // 6-wheel or dual-rear-axle layout (front steer + heavy dual rear axles)
    const truckDualRear = !!spec.visualProfile?.commercial?.dualRearAxle;
    const wzF = cabZ + 0.24;
    const wzR = wzF + spec.wheelBase;
    const wx = w * 0.45;
    const truckWheelEntries: [number, number, boolean][] = [
      [-wx, wzF, true],
      [wx, wzF, true],
      [-wx + 0.06, wzR, false],
      [wx - 0.06, wzR, false],
    ];
    if (truckDualRear) {
      truckWheelEntries.push([-wx + 0.06, wzR - 1.15, false], [wx - 0.06, wzR - 1.15, false]);
    }
    for (const [px, pz, isFront] of truckWheelEntries) {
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
      buildAutoCanopyGeometry(w * 0.96, hl - (-hl + 0.50), isEv ? 0.22 : 0.20),
      canopyMat,
    );
    roof.position.set(0, r + 1.38, 0.25);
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

    const bikeProf = spec.visualProfile?.bike;
    const isSpokedWheel = bikeProf?.wheel === 'spoked';
    const spokeCount = bikeProf?.wheel === 'alloy_multi' ? 10 : bikeProf?.wheel === 'alloy_6' ? 6 : 5;
    const fRadius = bikeProf?.frontWheelRadius ?? r;
    const rRadius = bikeProf?.rearWheelRadius ?? r;
    const rimCol = spec.visualProfile?.rimColor ?? (isSpokedWheel ? 0xdde2e8 : 0x3b4147);
    const calCol = spec.visualProfile?.caliperColor ?? (isSport ? 0xe05226 : 0x707880);

    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, fRadius, -wb * 0.5);
    const fWheel = makeRealisticWheel(fRadius, isScooter ? 0.10 : 0.12, {
      spokes: spokeCount,
      isBike: true,
      isSpoked: isSpokedWheel,
      rimColor: rimCol,
      caliperColor: calCol,
      tireTreadNormal: pbr?.tireTreadNormal ?? null,
    });
    frontPivot.add(fWheel);
    bodyGroup.add(frontPivot);
    frontSteerPivots.push(frontPivot);
    wheelMeshes.push(fWheel);

    const rWheel = makeRealisticWheel(rRadius, isSport ? 0.165 : isScooter ? 0.11 : 0.135, {
      spokes: spokeCount,
      isBike: true,
      isSpoked: isSpokedWheel,
      rimColor: rimCol,
      caliperColor: 0x707880,
      tireTreadNormal: pbr?.tireTreadNormal ?? null,
    });
    rWheel.position.set(0, rRadius, wb * 0.5);
    bodyGroup.add(rWheel);
    wheelMeshes.push(rWheel);

    // Front telescopic / rubber-gaitered / USD gold / USD black fork tubes
    const isUsdGold = bikeProf?.fork === 'usd_gold' || (!bikeProf && isSport);
    const isUsdBlack = bikeProf?.fork === 'usd_black';
    const forkMat = isUsdGold
      ? new THREE.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.2, metalness: 0.92 })
      : isUsdBlack
        ? new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.34, metalness: 0.85 })
        : chromeMat;
    for (const side of [-0.095, 0.095]) {
      const fork = new THREE.Mesh(
        new THREE.CylinderGeometry(isUsdGold || isUsdBlack ? 0.025 : 0.021, 0.021, isScooter ? 0.48 : isTourer ? 0.72 : 0.62, 10),
        forkMat,
      );
      fork.position.set(side, fRadius + (isScooter ? 0.22 : 0.29), -wb * 0.43);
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
      // Sculpted motorcycle finned engine, tubular frame cradle, swingarm, twin rear shocks & curved fenders
      const engMat = new THREE.MeshStandardMaterial({ color: isCruiser ? 0x3b4147 : 0x262a2f, roughness: isCruiser ? 0.34 : 0.48, metalness: 0.72 });
      const engGroup = new THREE.Group();
      engGroup.position.set(0, r + 0.16, 0.04);

      // Rounded lower crankcase / gearbox housing
      const crankcase = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.26, 16), engMat);
      crankcase.rotation.z = Math.PI / 2;
      crankcase.position.set(0, 0.0, 0.05);
      crankcase.castShadow = true;
      engGroup.add(crankcase);

      const gearbox = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.24, 14), engMat);
      gearbox.rotation.z = Math.PI / 2;
      gearbox.position.set(0, 0.01, -0.09);
      engGroup.add(gearbox);

      // Side brushed-chrome clutch & stator covers
      for (const side of [-1, 1]) {
        const cover = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.105, 0.055, 16), isCruiser ? chromeMat : engMat);
        cover.rotation.z = Math.PI / 2;
        cover.position.set(side * 0.14, 0.0, 0.04);
        engGroup.add(cover);
      }

      // Vertical air-cooled finned cylinder barrel + cylinder head
      const barrelTilt = isSport ? -0.28 : -0.10;
      const barrelGroup = new THREE.Group();
      barrelGroup.position.set(0, 0.14, -0.04);
      barrelGroup.rotation.x = barrelTilt;
      const coreBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.082, 0.22, 14), engMat);
      coreBarrel.castShadow = true;
      barrelGroup.add(coreBarrel);
      const numFins = isCruiser ? 8 : 6;
      for (let fi = 0; fi < numFins; fi++) {
        const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.010, 14), isCruiser ? chromeMat : engMat);
        fin.position.y = -0.085 + fi * (0.17 / Math.max(1, numFins - 1));
        barrelGroup.add(fin);
      }
      const headCap = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.065, 0.18), isCruiser ? chromeMat : engMat);
      headCap.position.y = 0.135;
      barrelGroup.add(headCap);
      engGroup.add(barrelGroup);
      bodyGroup.add(engGroup);

      // Tubular steel frame cradle (headstock -> downtube -> lower rails -> swingarm pivot)
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.44, metalness: 0.68 });
      const headTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.24, 10), frameMat);
      headTube.position.set(0, r + 0.56, -wb * 0.34);
      headTube.rotation.x = 0.34;
      bodyGroup.add(headTube);

      for (const side of [-1, 1]) {
        const cradleCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.035, r + 0.52, -wb * 0.33),
          new THREE.Vector3(side * 0.11, r + 0.28, -0.24),
          new THREE.Vector3(side * 0.115, r + 0.04, 0.08),
          new THREE.Vector3(side * 0.115, r + 0.18, 0.28),
        ]);
        bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(cradleCurve, 12, 0.016, 8, false), frameMat));

        // Rear swingarm connecting pivot directly to rear axle
        const swingarmCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(side * 0.105, r + 0.14, 0.24),
          new THREE.Vector3(side * 0.115, r, wb * 0.5),
        ]);
        bodyGroup.add(new THREE.Mesh(new THREE.TubeGeometry(swingarmCurve, 6, 0.020, 8, false), frameMat));

        // Twin rear chrome shock absorbers with coil spring rings
        const shockTop = new THREE.Vector3(side * 0.135, r + 0.44, wb * 0.34);
        const shockBot = new THREE.Vector3(side * 0.135, r + 0.06, wb * 0.48);
        const shockDir = new THREE.Vector3().subVectors(shockBot, shockTop);
        const shockLen = shockDir.length();
        const shockGroup = new THREE.Group();
        shockGroup.position.copy(shockTop).addScaledVector(shockDir, 0.5);
        shockGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), shockDir.clone().normalize());
        shockGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, shockLen, 8), chromeMat));
        const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, shockLen * 0.58, 10), trimMat);
        coil.position.y = 0.03;
        shockGroup.add(coil);
        bodyGroup.add(shockGroup);

        // Side triangular battery/airbox panel bridging engine to tail
        const sidePanel = new THREE.Mesh(
          buildExtrudedProfile(
            [
              [0.10, r + 0.44],
              [0.45, r + 0.44],
              [0.39, r + 0.27],
              [0.16, r + 0.29],
            ],
            0.032,
            0.01,
            0.01,
            1,
          ),
          paintMat,
        );
        sidePanel.position.set(side * 0.125, 0, 0);
        bodyGroup.add(sidePanel);
      }

      // Curved front & rear mudguard fenders hugging tyres cleanly
      const fenderMat = isCruiser ? paintMat : claddingMat;
      const fFender = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.026, r + 0.026, isCruiser ? 0.155 : 0.14, 18, 1, true, Math.PI * 0.18, Math.PI * 0.64),
        fenderMat.clone(),
      );
      fFender.rotation.z = Math.PI / 2;
      (fFender.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      frontPivot.add(fFender);

      const rFender = new THREE.Mesh(
        new THREE.CylinderGeometry(r + 0.032, r + 0.032, isCruiser ? 0.19 : 0.17, 18, 1, true, Math.PI * 0.04, Math.PI * 0.72),
        fenderMat.clone(),
      );
      rFender.rotation.z = Math.PI / 2;
      rFender.position.set(0, r, wb * 0.5);
      (rFender.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide;
      bodyGroup.add(rFender);

      const tank = new THREE.Mesh(
        buildMotorcycleTankGeometry(
          bikeProf?.tankLen ?? (isCruiser ? 0.64 : 0.58),
          bikeProf?.tankW ?? (isSport ? 0.36 : isTourer || isCruiser ? 0.40 : 0.31),
          bikeProf?.tankH ?? (isTourer ? 0.32 : isCruiser ? 0.27 : 0.25),
          bikeProf?.isCruiserTank ?? isCruiser,
        ),
        paintMat,
      );
      tank.position.set(0, r + 0.44, -0.14);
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
        bezel.position.set(0, r + 0.62, -wb * 0.41);
        bodyGroup.add(bezel);
      }

      const seatMat = isCruiser
        ? new THREE.MeshStandardMaterial({ color: 0x5d3922, roughness: 0.78 })
        : claddingMat;
      const seat = new THREE.Mesh(new THREE.BoxGeometry(isCruiser ? 0.29 : 0.26, 0.11, 0.68), seatMat);
      seat.position.set(0, r + 0.48, 0.38);
      seat.rotation.x = isSport ? 0.16 : isCruiser ? 0.0 : 0.04;
      bodyGroup.add(seat);

      const isCafeTail = bikeProf?.seat === 'cafe_humped';
      const tailEndZ = isCafeTail ? 0.84 : 0.90;
      const tailTopY = r + (isCruiser ? 0.49 : isCafeTail ? 0.51 : 0.56);
      const tail = new THREE.Mesh(
        buildExtrudedProfile(
          [
            [0.46, r + 0.43],
            [0.54, r + 0.52],
            [tailEndZ, tailTopY],
            [tailEndZ - 0.04, r + 0.43],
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
            new THREE.Vector3(0.11, r + 0.28, -0.14),
            new THREE.Vector3(0.22, r + 0.09, 0.18),
            new THREE.Vector3(0.23, r + 0.09, 0.92),
          ])
        : new THREE.CatmullRomCurve3([
            new THREE.Vector3(0.11, r + 0.22, -0.10),
            new THREE.Vector3(0.22, r + 0.10, 0.25),
            new THREE.Vector3(0.22, r + (isSport ? 0.26 : 0.18), 0.74),
          ]);
      const exh = new THREE.Mesh(new THREE.TubeGeometry(exhCurve, 14, isCruiser ? 0.042 : 0.038, 10, false), chromeMat);
      bodyGroup.add(exh);
    }

    // Handlebar, mirrors, headlight cowl & LED DRL
    const barY = r + (isScooter ? 0.80 : isTourer ? 0.84 : isCruiser ? 0.82 : 0.74);
    const barZ = -wb * (isScooter ? 0.28 : 0.34);
    const barW = isTourer ? 0.82 : 0.72;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, barW, 10), trimMat);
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

    if (!isScooter) {
      // Fork headlight mounting ears & triple-clamp bucket housing
      const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.032, 0.09), trimMat);
      clamp.position.set(0, r + 0.58, -wb * 0.38);
      bodyGroup.add(clamp);
      for (const side of [-0.092, 0.092]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.11), trimMat);
        ear.position.set(side, r + 0.61, -wb * 0.40);
        bodyGroup.add(ear);
      }
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.088, 0.11, 14), trimMat);
      bucket.rotation.x = Math.PI / 2;
      bucket.position.set(0, r + 0.62, -wb * 0.405);
      bodyGroup.add(bucket);
    }

    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 14), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, r + (isScooter ? 0.78 : 0.62), -wb * (isScooter ? 0.34 : 0.435));
    bodyGroup.add(hl);

    const isCafe = !isScooter && bikeProf?.seat === 'cafe_humped';
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.065, 0.055), brakeMat);
    bl.position.set(0, r + (isCafe ? 0.475 : 0.51), isScooter ? wb * 0.5 + 0.28 : isCafe ? 0.85 : 0.89);
    bodyGroup.add(bl);

    // Apply model-specific motorcycle & scooter overlays (fairings, gaiters, twin exhaust, crash/saree guards, panniers, rally tower, indicators, cafe hump, maxi apron)
    applyBikeVariantOverlays(
      bodyGroup,
      spec,
      { r, wb, barY, barZ, barW, isScooter },
      {
        paintMat,
        trimMat,
        claddingMat,
        chromeMat,
        glassMat,
        headMat,
        brakeMat,
        leftIndMat,
        rightIndMat,
      },
    );

    // Helper: connect exact 3D joints so limbs NEVER float away from seat or handlebars
    const makeLimbSegment = (a: THREE.Vector3, b: THREE.Vector3, rad: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = Math.max(0.02, dir.length());
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(rad, Math.max(0.01, len - rad * 1.4), 5, 10), mat);
      seg.position.copy(a).addScaledVector(dir, 0.5);
      seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      seg.castShadow = true;
      return seg;
    };

    // Grounded Articulated Rider seated squarely on the saddle matching bike posture (clip-on, cruiser, ADV, sport, upright!)
    const posture = bikeProf?.posture ?? (isSport ? 'sport_aggressive' : isScooter ? 'upright' : 'upright');
    const jacketMat = new THREE.MeshStandardMaterial({
      color: bikeProf?.riderJacketHex ?? (isSport ? 0x1e242c : isTourer ? 0x3f4a3d : 0x26323d),
      roughness: 0.72,
      metalness: 0.06,
    });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.85 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x141619, roughness: 0.65 });
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: bikeProf?.riderHelmetHex ?? (isSport ? 0x22262b : 0x313842),
      roughness: 0.16,
      metalness: 0.35,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const stripeMat = new THREE.MeshStandardMaterial({ color: isSport ? 0xe07a16 : 0xe8a33d, roughness: 0.25 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x090d12, roughness: 0.04, metalness: 0.92 });

    const seatTopY = r + (isScooter ? 0.62 : 0.535);
    const hipZ = isScooter ? 0.36 : 0.28;
    const shoulderY =
      seatTopY +
      (posture === 'clip_on_low'
        ? 0.29
        : posture === 'sport_aggressive'
          ? 0.34
          : posture === 'tall_adv'
            ? 0.44
            : isScooter
              ? 0.42
              : 0.40);
    const shoulderZ =
      posture === 'clip_on_low'
        ? -0.04
        : posture === 'sport_aggressive'
          ? 0.02
          : posture === 'wide_cruiser'
            ? 0.24
            : isScooter
              ? 0.29
              : 0.16;

    // Rounded pelvis resting directly on saddle (zero vertical gap!)
    const pelvis = new THREE.Mesh(new THREE.CapsuleGeometry(0.115, 0.12, 6, 10), pantsMat);
    pelvis.rotation.z = Math.PI / 2;
    pelvis.position.set(0, seatTopY + 0.04, hipZ);
    pelvis.castShadow = true;
    exteriorCabinGroup.add(pelvis);

    // Torso connecting pelvis cleanly to shoulders
    const torso = makeLimbSegment(
      new THREE.Vector3(0, seatTopY + 0.09, hipZ),
      new THREE.Vector3(0, shoulderY, shoulderZ),
      0.135,
      jacketMat,
    );
    torso.scale.set(1.15, 1.0, 0.78);
    exteriorCabinGroup.add(torso);

    const shoulders = new THREE.Mesh(new THREE.CapsuleGeometry(0.082, 0.22, 6, 10), jacketMat);
    shoulders.rotation.z = Math.PI / 2;
    shoulders.position.set(0, shoulderY, shoulderZ);
    shoulders.castShadow = true;
    exteriorCabinGroup.add(shoulders);

    // Neck connecting torso to helmet
    const neckPos = new THREE.Vector3(0, shoulderY + 0.08, shoulderZ - 0.01);
    const headPos = new THREE.Vector3(0, shoulderY + 0.175, shoulderZ - (isSport ? 0.05 : 0.02));
    exteriorCabinGroup.add(makeLimbSegment(new THREE.Vector3(0, shoulderY + 0.02, shoulderZ), neckPos, 0.055, jacketMat));

    // Exact articulated upper arm -> forearm -> gloved hand gripping handlebar, and thigh -> calf -> boot on footpeg
    for (const side of [-1, 1]) {
      const shoulderPt = new THREE.Vector3(side * 0.185, shoulderY, shoulderZ);
      const gripPt = new THREE.Vector3(side * (barW * 0.42), barY, barZ);
      const elbowPt = new THREE.Vector3(
        side * 0.26,
        (shoulderPt.y + gripPt.y) * 0.5 - 0.07,
        (shoulderPt.z + gripPt.z) * 0.5 + 0.04,
      );
      exteriorCabinGroup.add(makeLimbSegment(shoulderPt, elbowPt, 0.046, jacketMat));
      exteriorCabinGroup.add(makeLimbSegment(elbowPt, gripPt, 0.040, jacketMat));
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.040, 10, 8), bootMat);
      glove.position.copy(gripPt);
      exteriorCabinGroup.add(glove);

      const hipPt = new THREE.Vector3(side * 0.125, seatTopY + 0.03, hipZ - 0.02);
      const kneePt = isScooter
        ? new THREE.Vector3(side * 0.155, r + 0.46, 0.04)
        : new THREE.Vector3(side * 0.195, r + 0.40, -0.02);
      const footPt = isScooter
        ? new THREE.Vector3(side * 0.16, r + 0.21, -0.08)
        : new THREE.Vector3(side * 0.18, r + 0.17, isSport ? 0.24 : 0.08);
      exteriorCabinGroup.add(makeLimbSegment(hipPt, kneePt, 0.066, pantsMat));
      exteriorCabinGroup.add(makeLimbSegment(kneePt, footPt, 0.052, pantsMat));
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.065, 0.17), bootMat);
      boot.position.set(footPt.x, footPt.y - 0.01, footPt.z - 0.03);
      exteriorCabinGroup.add(boot);
    }

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.132, 18, 16), helmetMat);
    head.scale.set(0.95, 1.0, 1.12);
    head.position.copy(headPos);
    head.castShadow = true;
    exteriorCabinGroup.add(head);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.03, 0.22), stripeMat);
    stripe.position.set(0, head.position.y + 0.122, head.position.z + 0.02);
    exteriorCabinGroup.add(stripe);

    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.129, 0.080, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64), visorMat);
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

/** Shared cached sculpted geometries for ambient traffic vehicles (reused across spawns, zero per-spawn loft cost). */
interface TrafficGeoCache {
  carLower: Record<'hatchback' | 'sedan' | 'suv', THREE.BufferGeometry>;
  carGlass: Record<'hatchback' | 'sedan' | 'suv', THREE.BufferGeometry>;
  carRoof: Record<'hatchback' | 'sedan' | 'suv', THREE.BufferGeometry>;
  busLower: THREE.BufferGeometry;
  busGlass: THREE.BufferGeometry;
  busRoof: THREE.BufferGeometry;
  busAc: THREE.BufferGeometry;
  truckTarp: THREE.BufferGeometry;
  autoCanopy: THREE.BufferGeometry;
  eAutoCanopy: THREE.BufferGeometry;
  bikeTank: THREE.BufferGeometry;
}

let trafficGeoCache: TrafficGeoCache | null = null;

function getTrafficGeoCache(): TrafficGeoCache {
  if (trafficGeoCache) return trafficGeoCache;
  const buildCarSet = (style: 'hatchback' | 'sedan' | 'suv', length: number, width: number, wb: number, wr: number, gc: number, wy: number, ry: number) => {
    const preset = { length, width, wheelBase: wb, wheelRadius: wr, groundClear: gc, waistY: wy, roofY: ry, style };
    const gh = buildCarGreenhouseStations(preset);
    return {
      lower: buildLoftedShell(buildCarLowerStations(preset), 8),
      glass: buildLoftedShell(gh.stations, 6),
      roof: buildRoofCapGeometry(gh.glassZStart, gh.roofZStart, gh.roofZEnd, width, ry, false),
    };
  };
  const h = buildCarSet('hatchback', 3.74, 1.72, 2.42, 0.30, 0.15, 0.78, 1.32);
  const s = buildCarSet('sedan', 4.38, 1.76, 2.60, 0.32, 0.15, 0.79, 1.31);
  const u = buildCarSet('suv', 4.32, 1.86, 2.64, 0.37, 0.19, 0.90, 1.54);
  trafficGeoCache = {
    carLower: { hatchback: h.lower, sedan: s.lower, suv: u.lower },
    carGlass: { hatchback: h.glass, sedan: s.glass, suv: u.glass },
    carRoof: { hatchback: h.roof, sedan: s.roof, suv: u.roof },
    busLower: buildBusShellGeometry(9.2, 2.48, 0.56, 1.62, false),
    busGlass: buildBusShellGeometry(9.08, 2.38, 1.58, 2.94, false),
    busRoof: buildBusShellGeometry(8.9, 2.36, 2.86, 3.08, false),
    busAc: buildBusShellGeometry(1.75, 1.38, 3.04, 3.26, true),
    truckTarp: buildArchedTarpGeometry(2.30, 4.46, 0.34),
    autoCanopy: buildAutoCanopyGeometry(1.28, 2.08, 0.22),
    eAutoCanopy: buildAutoCanopyGeometry(1.18, 2.12, 0.24),
    bikeTank: buildMotorcycleTankGeometry(0.56, 0.30, 0.24, false),
  };
  return trafficGeoCache;
}

/** Helper to attach a mesh whose geometry is cached/shared across traffic spawns. */
function makeSharedMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.userData.sharedGeo = true;
  return m;
}

/** Disposes an ambient traffic mesh group safely when despawned (preserves shared cached geometries). */
export function disposeTrafficMesh(group: THREE.Group): void {
  const mats = new Set<THREE.Material>();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !mesh.userData.sharedGeo) mesh.geometry.dispose();
    if (mesh.material) {
      if (Array.isArray(mesh.material)) mesh.material.forEach((m) => mats.add(m));
      else mats.add(mesh.material);
    }
  });
  mats.forEach((m) => m.dispose());
}

/** Realistic lightweight sculpted ambient Indian traffic vehicles seen daily on Guwahati roads. */
export function buildTrafficVehicleMesh(
  kind: TrafficVehicleKind,
  colorHex: number,
  shadowTex: THREE.CanvasTexture | null,
): THREE.Group {
  const g = new THREE.Group();
  const cache = getTrafficGeoCache();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x15181c, roughness: 0.88 });
  const fritMat = new THREE.MeshStandardMaterial({ color: 0x0b0e12, roughness: 0.26, metalness: 0.16 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.22, metalness: 0.90 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.12, metalness: 0.95 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d1a26,
    roughness: 0.04,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.65,
  });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff6d4 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xf22822 });

  const addShadow = (w: number, l: number) => {
    if (!shadowTex) return;
    const s = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.38, l * 1.22),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.52, depthWrite: false }),
    );
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.025;
    g.add(s);
  };

  const addAlloyWheel = (x: number, y: number, z: number, r: number, w: number) => {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 16), darkMat);
    tire.rotation.z = Math.PI / 2;
    tire.position.set(x, y, z);
    g.add(tire);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.64, r * 0.64, w + 0.012, 14), fritMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(x, y, z);
    g.add(barrel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.24, r * 0.24, w + 0.028, 10), rimMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.set(x, y, z);
    g.add(hub);
    for (const side of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.018, r * 1.18, r * 0.13), rimMat);
        spoke.position.set(x + side * (w * 0.49), y, z);
        spoke.rotation.x = ang;
        g.add(spoke);
      }
    }
  };

  if (kind === 'auto' || kind === 'erickshaw') {
    const isEv = kind === 'erickshaw';
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: isEv ? colorHex : 0x17703c, roughness: 0.28, metalness: 0.25, clearcoat: 0.85 });
    const canopyMat = new THREE.MeshStandardMaterial({ color: isEv ? 0xf0eee7 : 0xe8b92c, roughness: isEv ? 0.44 : 0.68 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(isEv ? 1.12 : 1.20, 0.1, 2.38), fritMat);
    floor.position.set(0, 0.30, 0.04);
    g.add(floor);
    const frontCowl = new THREE.Mesh(
      buildExtrudedProfile([[-1.24, 0.32], [-1.28, 0.86], [-0.94, 1.00], [-0.72, 0.98], [-0.72, 0.32]], isEv ? 1.12 : 1.22, 0.04, 0.04, 2),
      bodyMat,
    );
    frontCowl.castShadow = true;
    g.add(frontCowl);
    const rearTub = new THREE.Mesh(
      buildExtrudedProfile([[0.12, 0.32], [0.14, 0.92], [1.18, 0.94], [1.24, 0.32]], isEv ? 1.14 : 1.26, 0.04, 0.04, 2),
      bodyMat,
    );
    rearTub.castShadow = true;
    g.add(rearTub);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(isEv ? 0.96 : 1.06, 0.2, 0.42), darkMat);
    bench.position.set(0, 0.66, 0.88);
    g.add(bench);
    const drvSeat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.36), darkMat);
    drvSeat.position.set(0, 0.64, -0.34);
    g.add(drvSeat);
    const canopy = makeSharedMesh(isEv ? cache.eAutoCanopy : cache.autoCanopy, canopyMat);
    canopy.position.set(0, isEv ? 1.54 : 1.48, 0.18);
    canopy.castShadow = true;
    g.add(canopy);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(isEv ? 0.98 : 1.04, 0.56, 0.04), glassMat);
    ws.position.set(0, 1.24, -0.78);
    ws.rotation.x = -0.22;
    g.add(ws);
    for (const sx of [isEv ? -0.52 : -0.56, isEv ? 0.52 : 0.56]) {
      for (const pz of [-0.74, 0.14, 1.10]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.86, 6), fritMat);
        post.position.set(sx, 1.18, pz);
        g.add(post);
      }
    }
    addAlloyWheel(0, 0.23, -1.04, 0.23, 0.13);
    addAlloyWheel(-0.54, 0.23, 0.9, 0.23, 0.14);
    addAlloyWheel(0.54, 0.23, 0.9, 0.23, 0.14);
    const hlRing = new THREE.Mesh(new THREE.CylinderGeometry(0.098, 0.098, 0.06, 12), chromeMat);
    hlRing.rotation.x = Math.PI / 2;
    hlRing.position.set(0, 0.68, -1.29);
    g.add(hlRing);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.07, 12), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, 0.68, -1.30);
    g.add(hl);
    for (const sx of [-0.44, 0.44]) {
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.06), tailMat);
      tl.position.set(sx, 0.62, 1.24);
      g.add(tl);
    }
    const pMat = new THREE.MeshBasicMaterial({ map: getPlateTex(isEv ? 'ev' : 'commercial') });
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.09), pMat);
    rp.position.set(0, 0.50, 1.26);
    g.add(rp);
    addShadow(1.36, 2.6);
  } else if (kind === 'bus') {
    const bodyMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.28, metalness: 0.28, clearcoat: 0.8 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe69f28, roughness: 0.36 });
    const creamMat = new THREE.MeshStandardMaterial({ color: 0xebe6d8, roughness: 0.36 });
    const lower = makeSharedMesh(cache.busLower, bodyMat);
    lower.castShadow = true;
    g.add(lower);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.50, 0.18, 8.65), stripeMat);
    stripe.position.set(0, 1.40, 0);
    g.add(stripe);
    const upper = makeSharedMesh(cache.busGlass, glassMat);
    g.add(upper);
    const roof = makeSharedMesh(cache.busRoof, creamMat);
    roof.castShadow = true;
    g.add(roof);
    for (const acZ of [-1.6, 1.8]) {
      const ac = makeSharedMesh(cache.busAc, creamMat);
      ac.position.z = acZ;
      g.add(ac);
    }
    for (const mz of [-3.6, -1.8, 0, 1.8, 3.6]) {
      const mul = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.32, 0.10), fritMat);
      mul.position.set(0, 2.26, mz);
      g.add(mul);
    }
    const destBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(1.72, 0.28),
      new THREE.MeshBasicMaterial({ map: getBusDestTex(false) }),
    );
    destBoard.position.set(0, 2.74, -4.58);
    destBoard.rotation.y = Math.PI;
    g.add(destBoard);
    for (const side of [-1, 1]) {
      addAlloyWheel(side * 1.14, 0.48, -3.0, 0.48, 0.30);
      addAlloyWheel(side * 1.10, 0.48, 2.8, 0.48, 0.42);
      const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.045), fritMat);
      mArm.position.set(side * 1.36, 2.15, -4.35);
      g.add(mArm);
      const mHead = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.1), fritMat);
      mHead.position.set(side * 1.50, 2.02, -4.35);
      g.add(mHead);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.15, 0.08), headMat);
      hl.position.set(side * 0.86, 0.86, -4.58);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.32, 0.08), tailMat);
      tl.position.set(side * 0.90, 1.02, 4.58);
      g.add(tl);
    }
    const pMat = new THREE.MeshBasicMaterial({ map: getPlateTex('commercial') });
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.14), pMat);
    rp.position.set(0, 0.78, 4.62);
    g.add(rp);
    addShadow(2.5, 9.4);
  } else if (kind === 'mini_truck') {
    const cabMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.28, metalness: 0.35, clearcoat: 0.75 });
    const cab = new THREE.Mesh(
      buildExtrudedProfile([[-2.22, 0.42], [-2.26, 1.12], [-1.96, 1.98], [-0.72, 1.98], [-0.68, 0.42]], 1.78, 0.04, 0.05, 2),
      cabMat,
    );
    cab.castShadow = true;
    g.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.62, 0.06), glassMat);
    ws.position.set(0, 1.48, -2.14);
    ws.rotation.x = -0.32;
    g.add(ws);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.82, 2.84), new THREE.MeshStandardMaterial({ color: 0x7a5b38, roughness: 0.86 }));
    bed.position.set(0, 1.00, 0.84);
    bed.castShadow = true;
    g.add(bed);
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.18, 0.18), fritMat);
    fBumper.position.set(0, 0.46, -2.26);
    g.add(fBumper);
    for (const side of [-1, 1]) {
      addAlloyWheel(side * 0.84, 0.36, -1.35, 0.36, 0.22);
      addAlloyWheel(side * 0.84, 0.36, 1.35, 0.36, 0.26);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), headMat);
      hl.position.set(side * 0.62, 0.72, -2.26);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.08), tailMat);
      tl.position.set(side * 0.66, 0.66, 2.27);
      g.add(tl);
    }
    const pMat = new THREE.MeshBasicMaterial({ map: getPlateTex('commercial') });
    const rp = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.11), pMat);
    rp.position.set(0, 0.66, 2.28);
    g.add(rp);
    addShadow(1.9, 4.8);
  } else if (kind === 'truck') {
    const cabMat = new THREE.MeshPhysicalMaterial({ color: 0xd9881c, roughness: 0.3, metalness: 0.3, clearcoat: 0.72 });
    const bedMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.78 });
    const crownRedMat = new THREE.MeshStandardMaterial({ color: 0x8d1f1f, roughness: 0.38 });
    const tarpMat = new THREE.MeshStandardMaterial({ color: 0x1e4d7a, roughness: 0.84 });
    const cab = new THREE.Mesh(
      buildExtrudedProfile([[-3.04, 0.52], [-3.06, 1.50], [-2.74, 2.38], [-1.0, 2.38], [-1.0, 0.52]], 2.18, 0.05, 0.06, 2),
      cabMat,
    );
    cab.castShadow = true;
    g.add(cab);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.28, 1.85), crownRedMat);
    crown.position.set(0, 2.50, -1.90);
    g.add(crown);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.72, 0.08), glassMat);
    ws.position.set(0, 1.82, -2.92);
    ws.rotation.x = -0.26;
    g.add(ws);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.08, 4.4), bedMat);
    bed.position.set(0, 1.66, 1.28);
    bed.castShadow = true;
    g.add(bed);
    const tarp = makeSharedMesh(cache.truckTarp, tarpMat);
    tarp.position.set(0, 2.66, 1.28);
    g.add(tarp);
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.28, 0.22), chromeMat);
    fBumper.position.set(0, 0.58, -3.12);
    g.add(fBumper);
    const tailBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(2.1, 0.65),
      new THREE.MeshBasicMaterial({ map: getTruckTailBoardTex() }),
    );
    tailBoard.position.set(0, 1.28, 3.50);
    g.add(tailBoard);
    for (const side of [-1, 1]) {
      addAlloyWheel(side * 1.02, 0.45, -2.0, 0.45, 0.28);
      addAlloyWheel(side * 0.98, 0.45, 2.2, 0.45, 0.40);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), headMat);
      hl.position.set(side * 0.78, 0.88, -3.08);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), tailMat);
      tl.position.set(side * 0.84, 0.78, 3.50);
      g.add(tl);
    }
    addShadow(2.3, 6.6);
  } else if (kind === 'bike' || kind === 'scooter') {
    const isScoot = kind === 'scooter';
    const r = isScoot ? 0.24 : 0.30;
    const paintMat = new THREE.MeshPhysicalMaterial({ color: colorHex, roughness: 0.22, metalness: 0.46, clearcoat: 0.9 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: isScoot ? 0x2f4354 : 0x1e242c, roughness: 0.78 });
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xe8e6e0, roughness: 0.14, clearcoat: 1.0 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.04, metalness: 0.92 });

    // Front forks
    for (const sx of [-0.075, 0.075]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, isScoot ? 0.44 : 0.56, 8), chromeMat);
      fork.position.set(sx, r + (isScoot ? 0.20 : 0.27), -0.58);
      fork.rotation.x = 0.3;
      g.add(fork);
    }
    if (isScoot) {
      const apron = new THREE.Mesh(buildExtrudedProfile([[-0.56, r + 0.18], [-0.58, r + 0.62], [-0.34, r + 0.74], [-0.26, r + 0.18]], 0.42, 0.03, 0.03, 2), paintMat);
      g.add(apron);
      const floor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.52), fritMat);
      floor.position.set(0, r + 0.15, 0.04);
      g.add(floor);
      const body = new THREE.Mesh(buildExtrudedProfile([[0.12, r + 0.18], [0.22, r + 0.52], [0.78, r + 0.54], [0.84, r + 0.24]], 0.40, 0.04, 0.04, 2), paintMat);
      g.add(body);
    } else {
      const engine = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.32, 0.44), darkMat);
      engine.position.set(0, r + 0.20, 0.02);
      g.add(engine);
      const tank = makeSharedMesh(cache.bikeTank, paintMat);
      tank.position.set(0, r + 0.42, -0.14);
      g.add(tank);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.60), darkMat);
      seat.position.set(0, r + 0.46, 0.34);
      g.add(seat);
      const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.038, 0.62, 8), chromeMat);
      exh.rotation.x = Math.PI / 2 - 0.12;
      exh.position.set(0.18, r + 0.16, 0.38);
      g.add(exh);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.66, 8), fritMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, r + (isScoot ? 0.74 : 0.70), -0.44);
    g.add(bar);
    const hl = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.06, 12), headMat);
    hl.rotation.x = Math.PI / 2;
    hl.position.set(0, r + (isScoot ? 0.72 : 0.58), isScoot ? -0.48 : -0.68);
    g.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.055, 0.05), tailMat);
    tl.position.set(0, r + 0.48, 0.80);
    g.add(tl);

    // Articulated rider & full-face visor helmet
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.19), jacketMat);
    torso.position.set(0, r + 0.86, isScoot ? 0.24 : 0.16);
    torso.rotation.x = isScoot ? -0.06 : -0.22;
    g.add(torso);
    for (const sx of [-0.15, 0.15]) {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.32, 4, 8), darkMat);
      leg.position.set(sx, r + 0.44, isScoot ? 0.06 : 0.08);
      leg.rotation.x = 0.25;
      g.add(leg);
    }
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.132, 12, 12), helmetMat);
    helm.scale.set(0.95, 1, 1.1);
    helm.position.set(0, r + 1.18, isScoot ? 0.20 : 0.08);
    g.add(helm);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.136, 0.13, 0.075, 12, 1, true, Math.PI * 0.68, Math.PI * 0.64), visorMat);
    visor.position.set(0, r + 1.185, isScoot ? 0.185 : 0.065);
    g.add(visor);

    for (const wz of [-0.66, 0.66]) addAlloyWheel(0, r, wz, r, 0.11);
    addShadow(0.7, 2.0);
  } else {
    // Sculpted Hatchback, Sedan, or SUV ambient Indian traffic car (shared cached lofted meshes!)
    const key: 'hatchback' | 'sedan' | 'suv' = kind === 'suv' ? 'suv' : kind === 'sedan' ? 'sedan' : 'hatchback';
    const isSuv = key === 'suv';
    const isHatch = key === 'hatchback';
    const lenHalf = isHatch ? 1.87 : isSuv ? 2.16 : 2.19;
    const width = isSuv ? 1.86 : isHatch ? 1.72 : 1.76;
    const wb = isHatch ? 2.42 : isSuv ? 2.64 : 2.60;
    const wR = isSuv ? 0.37 : isHatch ? 0.30 : 0.32;
    const gc = isSuv ? 0.19 : 0.15;
    const waistY = isSuv ? 0.90 : isHatch ? 0.78 : 0.79;
    const roofY = isSuv ? 1.54 : isHatch ? 1.32 : 1.31;

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: colorHex,
      map: getCarPaintMap() ?? undefined,
      roughness: 0.20,
      metalness: 0.56,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.3,
    });

    const lower = makeSharedMesh(cache.carLower[key], bodyMat);
    lower.castShadow = true;
    g.add(lower);

    const cab = makeSharedMesh(cache.carGlass[key], glassMat);
    g.add(cab);

    const roof = makeSharedMesh(cache.carRoof[key], bodyMat);
    roof.castShadow = true;
    g.add(roof);

    // Subtle B-pillar, C-pillar, dark underbody & wing mirrors
    const under = new THREE.Mesh(new THREE.BoxGeometry(width * 0.82, 0.09, wb * 1.1), darkMat);
    under.position.set(0, gc + 0.02, 0);
    g.add(under);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.50, 0.20, 0.08), fritMat);
    grille.position.set(0, gc + 0.34, -lenHalf - 0.005);
    g.add(grille);
    const rDiffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.68, 0.13, 0.08), darkMat);
    rDiffuser.position.set(0, gc + 0.16, lenHalf - 0.005);
    g.add(rDiffuser);
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex('private') });
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.105), plateMat);
    rPlate.position.set(0, gc + 0.30, lenHalf + 0.042);
    g.add(rPlate);
    if (isHatch || isSuv) {
      const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.024, 0.04), tailMat);
      chmsl.position.set(0, roofY + 0.02, isSuv ? lenHalf * 0.65 : lenHalf * 0.68);
      g.add(chmsl);
    }

    for (const side of [-1, 1]) {
      const mCap = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), bodyMat);
      mCap.scale.set(1.3, 0.72, 0.85);
      mCap.position.set(side * (width * 0.52), waistY + 0.08, -0.52);
      g.add(mCap);
      addAlloyWheel(side * (width * 0.45), wR, -wb * 0.5, wR, 0.22);
      addAlloyWheel(side * (width * 0.45), wR, wb * 0.5, wR, 0.22);
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.09), headMat);
      hl.position.set(side * (width * 0.31), gc + 0.40, -lenHalf + 0.02);
      hl.rotation.y = side * -0.22;
      g.add(hl);
      const tBez = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.09), fritMat);
      tBez.position.set(side * (width * 0.32), gc + 0.52, lenHalf - 0.015);
      tBez.rotation.y = side * 0.20;
      g.add(tBez);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.048, 0.095), tailMat);
      tl.position.set(side * (width * 0.32), gc + 0.54, lenHalf - 0.005);
      tl.rotation.y = side * 0.20;
      g.add(tl);
    }
    addShadow(width + 0.12, lenHalf * 2.08);
  }

  return g;
}

const specialTrafficGeoCache = new Map<string, THREE.BufferGeometry>();

/**
 * Builds a 2-tier LOD AI traffic mesh directly from any of the 109 VehicleSpec records.
 * Contains `lod_near` (sculpted distinct model + overlays) and `lod_far` (lightweight silhouette)
 * so TrafficSystem can swap visibility smoothly by distance without rebuilding geometry.
 */
export function buildTrafficMeshForSpec(
  spec: VehicleSpec,
  colorHex: number,
  shadowTex: THREE.CanvasTexture | null,
): THREE.Group {
  const container = new THREE.Group();
  container.userData.modelId = spec.id;

  const near = new THREE.Group();
  near.name = 'lod_near';

  const specialBuilt = applySpecialCommercialBody(near, spec, specialTrafficGeoCache);
  if (!specialBuilt) {
    // Map VehicleSpec to base traffic sculpted silhouette + attach unmistakable model-specific overlays
    const kind: TrafficVehicleKind =
      spec.category === 'bus'
        ? 'bus'
        : spec.bodyStyle === 'e_rickshaw'
          ? 'erickshaw'
          : spec.category === 'auto'
            ? 'auto'
            : spec.bodyStyle === 'heavy_truck'
              ? 'truck'
              : spec.category === 'truck'
                ? 'mini_truck'
                : spec.bodyStyle === 'scooter' || spec.bodyStyle === 'e_scooter'
                  ? 'scooter'
                  : spec.category === 'motorcycle'
                    ? 'bike'
                    : spec.bodyStyle === 'sedan'
                      ? 'sedan'
                      : spec.bodyStyle === 'suv' || spec.bodyStyle === 'large_suv' || spec.bodyStyle === 'offroad_4x4'
                        ? 'suv'
                        : 'hatchback';
    const base = buildTrafficVehicleMesh(kind, colorHex, shadowTex);

    // Subtle per-model scale so Alto K10 looks genuinely smaller than XUV700, Eeco taller than Swift, Viking longer than Cityride!
    const refL =
      kind === 'hatchback' ? 3.74 : kind === 'sedan' ? 4.38 : kind === 'suv' ? 4.32 : kind === 'bus' ? 9.2 : kind === 'truck' ? 6.6 : kind === 'mini_truck' ? 4.5 : spec.length;
    const refW =
      kind === 'hatchback' ? 1.72 : kind === 'sedan' ? 1.76 : kind === 'suv' ? 1.86 : kind === 'bus' ? 2.48 : kind === 'truck' ? 2.26 : kind === 'mini_truck' ? 1.82 : spec.width;
    const sx = THREE.MathUtils.clamp(spec.width / Math.max(0.5, refW), 0.82, 1.18);
    const sz = THREE.MathUtils.clamp(spec.length / Math.max(0.8, refL), 0.82, 1.24);
    const sy = kind === 'hatchback' && spec.bodyStyle === 'tallboy' ? 1.09 : kind === 'bike' && spec.bodyStyle === 'touring_bike' ? 1.08 : 1.0;
    base.scale.set(sx, sy, sz);

    // Model-specific quick landmark accents (zero extra draw calls on base parts)
    const accentMat = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.45 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.3, metalness: 0.72 });
    if (spec.visualProfile?.car?.spareWheelRear) {
      const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.20, 12), accentMat);
      sp.rotation.x = Math.PI / 2;
      sp.position.set(0.05, 0.88, refL * 0.5 + 0.1);
      base.add(sp);
    }
    if (spec.visualProfile?.car?.roofRails) {
      for (const side of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 1.6), railMat);
        rail.position.set(side * 0.60, 1.56, 0.1);
        base.add(rail);
      }
    }
    if (spec.visualProfile?.car?.spoiler) {
      const sp = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.045, 0.20), accentMat);
      sp.position.set(0, kind === 'sedan' ? 0.90 : 1.38, refL * 0.36);
      base.add(sp);
    }
    if (spec.visualProfile?.bike?.fairing === 'full_fairing') {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.38, 0.52), new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.25, metalness: 0.45 }));
      f.position.set(0, 0.74, -0.26);
      base.add(f);
    }
    if (spec.visualProfile?.bike?.panniers) {
      for (const side of [-0.28, 0.28]) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.38), railMat);
        p.position.set(side, 0.78, 0.66);
        base.add(p);
      }
    }
    if (spec.visualProfile?.commercial?.special === 'school_bus') {
      const beacon = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.14, 0.16, 10),
        new THREE.MeshBasicMaterial({ color: 0xffaa00 }),
      );
      beacon.position.set(0, 3.16, -3.5);
      base.add(beacon);
    }

    near.add(base);
  } else if (shadowTex) {
    const s = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.width * 1.3, spec.length * 1.15),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.50, depthWrite: false }),
    );
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.025;
    near.add(s);
  }

  const far = buildTrafficLodMesh(spec, colorHex);
  far.name = 'lod_far';
  far.visible = false;

  container.add(near);
  container.add(far);
  return container;
}
