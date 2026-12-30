import * as THREE from 'three';
import type { VehicleSpec } from '../game/types';
import { createLicensePlateTexture } from './textures';

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelMeshes: THREE.Object3D[];
  frontSteerPivots: THREE.Object3D[];
  headlightMats: THREE.MeshStandardMaterial[];
  brakeLightMats: THREE.MeshStandardMaterial[];
  leftIndMats: THREE.MeshStandardMaterial[];
  rightIndMats: THREE.MeshStandardMaterial[];
  paintMat: THREE.MeshPhysicalMaterial;
  headlightBeam: THREE.SpotLight | null;
}

let cachedPlateTex: THREE.CanvasTexture | null = null;
function getPlateTex(): THREE.CanvasTexture {
  if (!cachedPlateTex) cachedPlateTex = createLicensePlateTexture('AS 01 GR 2026');
  return cachedPlateTex;
}

function makeWheel(radius: number, width: number, isBike: boolean): THREE.Group {
  const g = new THREE.Group();
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1b1d20, roughness: 0.9, metalness: 0.05 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xc2c8ce, roughness: 0.25, metalness: 0.85 });

  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, isBike ? 18 : 16), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);

  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.62, radius * 0.62, width + 0.02, 12), rimMat);
  rim.rotation.z = Math.PI / 2;
  g.add(rim);

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 8), tireMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);

  // Spoke bar so rotation is unmistakably readable
  const spoke = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, radius * 1.16, radius * 0.14), rimMat);
  g.add(spoke);
  const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, radius * 0.14, radius * 1.16), rimMat);
  g.add(spoke2);

  return g;
}

export function buildPlayableVehicleRig(
  spec: VehicleSpec,
  paintHex: string,
  shadowTex: THREE.CanvasTexture | null,
  withSpotLight = false,
): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const wheelMeshes: THREE.Object3D[] = [];
  const frontSteerPivots: THREE.Object3D[] = [];
  const headlightMats: THREE.MeshStandardMaterial[] = [];
  const brakeLightMats: THREE.MeshStandardMaterial[] = [];
  const leftIndMats: THREE.MeshStandardMaterial[] = [];
  const rightIndMats: THREE.MeshStandardMaterial[] = [];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(paintHex),
    roughness: 0.28,
    metalness: 0.42,
    clearcoat: 0.85,
    clearcoatRoughness: 0.16,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x20252a, roughness: 0.78, metalness: 0.12 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.18, metalness: 0.92 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x1e2c36,
    roughness: 0.08,
    metalness: 0.25,
    transparent: true,
    opacity: 0.78,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: 0xfff8df,
    emissive: 0xfff1be,
    emissiveIntensity: 0.35,
    roughness: 0.15,
  });
  headlightMats.push(headMat);

  const brakeMat = new THREE.MeshStandardMaterial({
    color: 0xa52220,
    emissive: 0xee2e22,
    emissiveIntensity: 0.18,
    roughness: 0.25,
  });
  brakeLightMats.push(brakeMat);

  const leftIndMat = new THREE.MeshStandardMaterial({
    color: 0xb87616,
    emissive: 0xffa61a,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  const rightIndMat = new THREE.MeshStandardMaterial({
    color: 0xb87616,
    emissive: 0xffa61a,
    emissiveIntensity: 0.0,
    roughness: 0.25,
  });
  leftIndMats.push(leftIndMat);
  rightIndMats.push(rightIndMat);

  // Soft contact shadow disc
  if (shadowTex) {
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(spec.width * 1.48, spec.length * 1.24),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.025;
    root.add(sh);
  }

  if (spec.category === 'car') {
    const isSuv = spec.bodyStyle === 'suv';
    const w = spec.width;
    const len = spec.length;
    const r = spec.wheelRadius;
    const baseY = r + (isSuv ? 0.18 : 0.1);

    // Lower chassis & cladding
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w * 0.99, 0.26, len * 0.94), trimMat);
    skirt.position.set(0, baseY - 0.02, 0);
    skirt.castShadow = true;
    bodyGroup.add(skirt);

    // Main lower sculpted body
    const lowerH = isSuv ? 0.62 : 0.5;
    const lowerBody = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, len), paintMat);
    lowerBody.position.set(0, baseY + lowerH * 0.5, 0);
    lowerBody.castShadow = true;
    lowerBody.receiveShadow = true;
    bodyGroup.add(lowerBody);

    // Hood slope accent
    const hood = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.12, len * 0.3), paintMat);
    hood.position.set(0, baseY + lowerH + 0.02, -len * 0.31);
    hood.rotation.x = 0.08;
    bodyGroup.add(hood);

    // Cabin greenhouse
    const cabH = isSuv ? 0.58 : 0.48;
    const cabLen = isSuv ? len * 0.6 : len * 0.54;
    const cabZ = isSuv ? len * 0.12 : len * 0.1;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, cabH, cabLen), paintMat);
    cabin.position.set(0, baseY + lowerH + cabH * 0.48, cabZ);
    cabin.castShadow = true;
    bodyGroup.add(cabin);

    // Roof cap slightly inset + rear spoiler lip
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, 0.07, cabLen * 0.88), paintMat);
    roof.position.set(0, baseY + lowerH + cabH * 0.98, cabZ);
    bodyGroup.add(roof);

    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.06, 0.22), trimMat);
    spoiler.position.set(0, baseY + lowerH + cabH * 0.98, cabZ + cabLen * 0.46);
    spoiler.rotation.x = 0.14;
    bodyGroup.add(spoiler);

    // Subtle wheel-arch fenders & dark bumpers
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.22, 0.28), trimMat);
    fBumper.position.set(0, baseY + 0.08, -len * 0.48);
    bodyGroup.add(fBumper);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(w * 1.01, 0.24, 0.26), trimMat);
    rBumper.position.set(0, baseY + 0.1, len * 0.48);
    bodyGroup.add(rBumper);

    // Front & rear sloped windshields + side glass band
    const fGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.8, cabH * 0.84, 0.08), glassMat);
    fGlass.position.set(0, baseY + lowerH + cabH * 0.44, cabZ - cabLen * 0.51);
    fGlass.rotation.x = -0.38;
    bodyGroup.add(fGlass);

    const rGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, cabH * 0.74, 0.08), glassMat);
    rGlass.position.set(0, baseY + lowerH + cabH * 0.46, cabZ + cabLen * 0.5);
    rGlass.rotation.x = 0.28;
    bodyGroup.add(rGlass);

    const sGlass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, cabH * 0.62, cabLen * 0.82), glassMat);
    sGlass.position.set(0, baseY + lowerH + cabH * 0.52, cabZ);
    bodyGroup.add(sGlass);

    // B-pillar trim divider on side windows
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.89, cabH * 0.64, 0.12), trimMat);
    bPillar.position.set(0, baseY + lowerH + cabH * 0.52, cabZ - cabLen * 0.04);
    bodyGroup.add(bPillar);

    // Front grille + chrome bar
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, 0.24, 0.06), trimMat);
    grille.position.set(0, baseY + 0.26, -len * 0.5 - 0.01);
    bodyGroup.add(grille);

    const chromeBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.5, 0.04, 0.08), chromeMat);
    chromeBar.position.set(0, baseY + 0.34, -len * 0.5 - 0.01);
    bodyGroup.add(chromeBar);

    // Headlights & Taillights
    for (const side of [-1, 1]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.08), headMat);
      hl.position.set(side * (w * 0.36), baseY + 0.35, -len * 0.5);
      bodyGroup.add(hl);

      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), brakeMat);
      bl.position.set(side * (w * 0.35), baseY + 0.38, len * 0.5);
      bodyGroup.add(bl);

      const iMat = side < 0 ? leftIndMat : rightIndMat;
      const indF = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.09), iMat);
      indF.position.set(side * (w * 0.44), baseY + 0.22, -len * 0.5);
      bodyGroup.add(indF);

      const indR = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.09), iMat);
      indR.position.set(side * (w * 0.44), baseY + 0.24, len * 0.5);
      bodyGroup.add(indR);

      // Wing mirrors
      const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.12), trimMat);
      mirror.position.set(side * (w * 0.54), baseY + lowerH + 0.08, cabZ - cabLen * 0.36);
      bodyGroup.add(mirror);

      if (isSuv) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, cabLen * 0.78), chromeMat);
        rail.position.set(side * (w * 0.34), baseY + lowerH + cabH + 0.04, cabZ);
        bodyGroup.add(rail);
      }
    }

    // Assam AS 01 License Plates
    const plateMat = new THREE.MeshBasicMaterial({ map: getPlateTex() });
    const fPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115), plateMat);
    fPlate.position.set(0, baseY + 0.11, -len * 0.5 - 0.02);
    fPlate.rotation.y = Math.PI;
    bodyGroup.add(fPlate);

    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.115), plateMat);
    rPlate.position.set(0, baseY + 0.18, len * 0.5 + 0.02);
    bodyGroup.add(rPlate);

    // 4 Rotating Wheels (front pair steerable)
    const wheelZFront = -spec.wheelBase * 0.5;
    const wheelZRear = spec.wheelBase * 0.5;
    const wheelX = w * 0.48;
    for (const [wx, wz, isFront] of [
      [-wheelX, wheelZFront, true],
      [wheelX, wheelZFront, true],
      [-wheelX, wheelZRear, false],
      [wheelX, wheelZRear, false],
    ] as [number, number, boolean][]) {
      const wheel = makeWheel(r, 0.24, false);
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
  } else {
    // Motorcycle (Commuter or Sports Bike + Rider!)
    const isSport = spec.bodyStyle === 'sports_bike';
    const r = spec.wheelRadius;
    const wb = spec.wheelBase;

    // Front & rear wheels
    const frontPivot = new THREE.Group();
    frontPivot.position.set(0, r, -wb * 0.5);
    const fWheel = makeWheel(r, 0.12, true);
    frontPivot.add(fWheel);
    bodyGroup.add(frontPivot);
    frontSteerPivots.push(frontPivot);
    wheelMeshes.push(fWheel);

    const rWheel = makeWheel(r, isSport ? 0.16 : 0.13, true);
    rWheel.position.set(0, r, wb * 0.5);
    bodyGroup.add(rWheel);
    wheelMeshes.push(rWheel);

    // Fork tubes
    const forkMat = isSport
      ? new THREE.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.24, metalness: 0.85 })
      : chromeMat;
    for (const side of [-0.1, 0.1]) {
      const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.62, 8), forkMat);
      fork.position.set(side, r + 0.28, -wb * 0.42);
      fork.rotation.x = 0.34;
      bodyGroup.add(fork);
    }

    // Main engine block + chassis spine
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.52), trimMat);
    engine.position.set(0, r + 0.22, 0.02);
    engine.castShadow = true;
    bodyGroup.add(engine);

    // Sculpted fuel tank
    const tank = new THREE.Mesh(new THREE.BoxGeometry(isSport ? 0.38 : 0.32, 0.28, 0.56), paintMat);
    tank.position.set(0, r + 0.54, -0.14);
    tank.rotation.x = isSport ? -0.12 : -0.05;
    tank.castShadow = true;
    bodyGroup.add(tank);

    // Tail cowl & seat
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.66), trimMat);
    seat.position.set(0, r + 0.48, 0.36);
    seat.rotation.x = isSport ? 0.16 : 0.04;
    bodyGroup.add(seat);

    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.34), paintMat);
    tail.position.set(0, r + 0.52, 0.72);
    tail.rotation.x = 0.24;
    bodyGroup.add(tail);

    // Handlebar + Headlight cowl
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.74, 8), trimMat);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, r + 0.72, -wb * 0.32);
    bodyGroup.add(bar);

    const cowl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.24), paintMat);
    cowl.position.set(0, r + 0.62, -wb * 0.46);
    bodyGroup.add(cowl);

    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.06), headMat);
    hl.position.set(0, r + 0.6, -wb * 0.58);
    bodyGroup.add(hl);

    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), brakeMat);
    bl.position.set(0, r + 0.52, 0.89);
    bodyGroup.add(bl);

    const lInd = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.05), leftIndMat);
    lInd.position.set(-0.18, r + 0.56, 0.82);
    bodyGroup.add(lInd);
    const rInd = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.04, 0.05), rightIndMat);
    rInd.position.set(0.18, r + 0.56, 0.82);
    bodyGroup.add(rInd);

    // Exhaust muffler
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.66, 10), chromeMat);
    exhaust.rotation.x = Math.PI / 2 - 0.14;
    exhaust.position.set(0.2, r + 0.18, 0.42);
    bodyGroup.add(exhaust);

    // Stylized Rider with Helmet
    const jacketMat = new THREE.MeshStandardMaterial({ color: isSport ? 0x262e36 : 0x354e5d, roughness: 0.78 });
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: 0xeae8e2, roughness: 0.18, clearcoat: 0.9 });
    const visorMat = new THREE.MeshStandardMaterial({ color: 0x161c22, roughness: 0.08, metalness: 0.6 });

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.48, 0.24), jacketMat);
    torso.position.set(0, r + 0.86, 0.16);
    torso.rotation.x = isSport ? -0.45 : -0.18;
    torso.castShadow = true;
    bodyGroup.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), helmetMat);
    head.position.set(0, r + 1.18, isSport ? -0.02 : 0.08);
    head.castShadow = true;
    bodyGroup.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.1), visorMat);
    visor.position.set(0, r + 1.17, isSport ? -0.13 : -0.03);
    bodyGroup.add(visor);
  }

  let headlightBeam: THREE.SpotLight | null = null;
  if (withSpotLight) {
    headlightBeam = new THREE.SpotLight(0xfff1cf, 0, 52, Math.PI / 4.8, 0.55, 1.3);
    headlightBeam.position.set(0, spec.category === 'motorcycle' ? 0.92 : 0.78, -spec.length * 0.45);
    const target = new THREE.Object3D();
    target.position.set(0, -0.35, -24);
    root.add(target);
    headlightBeam.target = target;
    root.add(headlightBeam);
  }

  return {
    root,
    bodyGroup,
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

export type TrafficVehicleKind = 'auto' | 'sedan' | 'bike' | 'bus' | 'truck';

export function buildTrafficVehicleMesh(
  kind: TrafficVehicleKind,
  colorHex: number,
  shadowTex: THREE.CanvasTexture | null,
): THREE.Group {
  const g = new THREE.Group();
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.85 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x20303b, roughness: 0.12, metalness: 0.3 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff3c8 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xdd3328 });

  const addShadow = (w: number, l: number) => {
    if (!shadowTex) return;
    const s = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 1.32, l * 1.18),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.025;
    g.add(s);
  };

  if (kind === 'auto') {
    // Iconic Guwahati green & yellow auto-rickshaw
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x1b7a43, roughness: 0.45 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xe3b42b, roughness: 0.42 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.72, 2.55), greenMat);
    body.position.set(0, 0.62, 0);
    body.castShadow = true;
    g.add(body);
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.72, 2.0), yellowMat);
    canopy.position.set(0, 1.34, 0.22);
    g.add(canopy);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.56, 0.08), glassMat);
    ws.position.set(0, 1.24, -0.82);
    ws.rotation.x = -0.18;
    g.add(ws);
    for (const [wx, wz] of [
      [0, -1.05],
      [-0.58, 0.92],
      [0.58, 0.92],
    ]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 10), darkMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.24, wz);
      g.add(w);
    }
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.06), headMat);
    hl.position.set(0, 0.68, -1.29);
    g.add(hl);
    addShadow(1.35, 2.6);
  } else if (kind === 'bus') {
    // Assam-style city bus (ivory + green/amber livery)
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45 });
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xe69f28, roughness: 0.45 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.48, 2.68, 9.2), bodyMat);
    body.position.set(0, 1.82, 0);
    body.castShadow = true;
    g.add(body);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.52, 0.34, 9.24), stripeMat);
    stripe.position.set(0, 1.25, 0);
    g.add(stripe);
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.51, 0.85, 8.6), glassMat);
    winBand.position.set(0, 2.28, -0.05);
    g.add(winBand);
    for (const side of [-1, 1]) {
      for (const wz of [-3.0, 2.8]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.3, 12), darkMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(side * 1.18, 0.48, wz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.08), headMat);
      hl.position.set(side * 0.88, 0.85, -4.62);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.24, 0.08), tailMat);
      tl.position.set(side * 0.92, 0.95, 4.62);
      g.add(tl);
    }
    addShadow(2.5, 9.4);
  } else if (kind === 'truck') {
    const cabMat = new THREE.MeshStandardMaterial({ color: 0xd99b26, roughness: 0.46 });
    const bedMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.68 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.9, 2.0), cabMat);
    cab.position.set(0, 1.42, -2.0);
    cab.castShadow = true;
    g.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.08), glassMat);
    ws.position.set(0, 1.72, -3.01);
    g.add(ws);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.25, 4.4), bedMat);
    bed.position.set(0, 1.72, 1.28);
    bed.castShadow = true;
    g.add(bed);
    for (const side of [-1, 1]) {
      for (const wz of [-2.0, 2.2]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.28, 12), darkMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(side * 1.04, 0.45, wz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.08), headMat);
      hl.position.set(side * 0.78, 0.85, -3.02);
      g.add(hl);
    }
    addShadow(2.3, 6.6);
  } else if (kind === 'bike') {
    const tankMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.35 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.56, 1.5), tankMat);
    frame.position.set(0, 0.64, 0);
    g.add(frame);
    const rider = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.65, 0.3), darkMat);
    rider.position.set(0, 1.12, 0.08);
    g.add(rider);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.25 }));
    helm.position.set(0, 1.56, 0.02);
    g.add(helm);
    for (const wz of [-0.66, 0.66]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.12, 10), darkMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(0, 0.3, wz);
      g.add(w);
    }
    addShadow(0.7, 2.0);
  } else {
    // Sedan / Hatchback
    const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.32, metalness: 0.35 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.58, 4.1), bodyMat);
    lower.position.set(0, 0.62, 0);
    lower.castShadow = true;
    g.add(lower);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.5, 2.1), bodyMat);
    cab.position.set(0, 1.14, 0.15);
    g.add(cab);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.38, 1.85), glassMat);
    glass.position.set(0, 1.16, 0.15);
    g.add(glass);
    for (const side of [-1, 1]) {
      for (const wz of [-1.26, 1.26]) {
        const w = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10), darkMat);
        w.rotation.z = Math.PI / 2;
        w.position.set(side * 0.84, 0.32, wz);
        g.add(w);
      }
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.08), headMat);
      hl.position.set(side * 0.62, 0.66, -2.06);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.08), tailMat);
      tl.position.set(side * 0.62, 0.68, 2.06);
      g.add(tl);
    }
    addShadow(1.82, 4.2);
  }

  return g;
}
