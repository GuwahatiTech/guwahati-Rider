import * as THREE from 'three';
import {
  AIRPORT_POS,
  AIRPORT_RUNWAY_ANGLE,
  AIRPORT_RUNWAY_CENTER,
  AIRPORT_RUNWAY_LENGTH,
  AIRPORT_RUNWAY_WIDTH,
  KAMAKHYA_POS,
  NILACHAL_CENTER,
  NILACHAL_SUMMIT_Y,
  STATION_POS,
  getNilachalTerrainElevation,
} from './landmarkExtension';
import { LANDMARK_ANCHORS } from './roadNetwork';
import type { PbrTextureSet } from './pbrTextures';
import type { BuildingColliderShape } from './buildingPlacement';

export type LandmarkCollider = BuildingColliderShape;

export interface LandmarksBuildResult {
  group: THREE.Group;
  colliders: LandmarkCollider[];
  emissiveNightMats: THREE.MeshStandardMaterial[];
}

function makeSignTexture(
  w: number,
  h: number,
  bg: string,
  border: string,
  lines: { text: string; color: string; font: string; y: number }[],
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = border;
  ctx.lineWidth = Math.max(4, Math.floor(h * 0.05));
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ln of lines) {
    ctx.font = ln.font;
    ctx.fillStyle = ln.color;
    ctx.fillText(ln.text, w * 0.5, ln.y * h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeRunwayTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 2048;
  const ctx = c.getContext('2d')!;
  // Rich dark weathered runway asphalt
  ctx.fillStyle = '#33383e';
  ctx.fillRect(0, 0, 512, 2048);

  // Subtle tire rubber skid zone along center
  for (const tx of [210, 302]) {
    const g = ctx.createLinearGradient(tx - 46, 0, tx + 46, 0);
    g.addColorStop(0, 'rgba(20,22,25,0)');
    g.addColorStop(0.5, 'rgba(18,20,24,0.42)');
    g.addColorStop(1, 'rgba(20,22,25,0)');
    ctx.fillStyle = g;
    ctx.fillRect(tx - 46, 160, 92, 1728);
  }

  // Crisp edge lines
  ctx.fillStyle = '#f0f2f4';
  ctx.fillRect(24, 24, 14, 2000);
  ctx.fillRect(474, 24, 14, 2000);

  // Piano-key threshold markings at both ends
  for (const endY of [58, 1898]) {
    for (let i = 0; i < 8; i++) {
      const bx = 66 + i * 48;
      if (bx >= 220 && bx <= 265) continue;
      ctx.fillRect(bx, endY, 26, 92);
    }
  }

  // Dashed centerline
  for (let y = 340; y < 1700; y += 110) {
    ctx.fillRect(248, y, 16, 62);
  }

  // Touchdown zone paired bars
  for (const ty of [340, 480, 1520, 1660]) {
    ctx.fillRect(108, ty, 58, 28);
    ctx.fillRect(346, ty, 58, 28);
  }

  // Crisp Runway Numbers: 20 (north/top) & 02 (south/bottom)
  ctx.fillStyle = '#f4f6f8';
  ctx.font = 'bold 124px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.translate(256, 232);
  ctx.rotate(Math.PI);
  ctx.fillText('20', 0, 0);
  ctx.restore();
  ctx.fillText('02', 256, 1816);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

function makeRailBallastTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5c5851';
  ctx.fillRect(0, 0, 512, 512);
  // Crushed granite gravel speckles
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const s = 1 + Math.random() * 2.5;
    const v = 68 + Math.floor(Math.random() * 56);
    ctx.fillStyle = `rgb(${v},${v - 4},${v - 9})`;
    ctx.fillRect(x, y, s, s);
  }
  // Concrete sleepers across width
  ctx.fillStyle = '#736c61';
  for (let y = 0; y < 512; y += 32) {
    ctx.fillRect(48, y + 8, 416, 12);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 24);
  tex.needsUpdate = true;
  return tex;
}

function buildStationTreeCluster(
  parent: THREE.Group,
  positions: [number, number, number, number][], // x, y, z, scale
  textures: PbrTextureSet,
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): void {
  if (positions.length === 0) return;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.34, 4.6, 6);
  trunkGeo.translate(0, 2.3, 0);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c432d, roughness: 0.96, metalness: 0.0 });
  const leafGeo = new THREE.PlaneGeometry(6.8, 5.4);
  const leafMat = new THREE.MeshStandardMaterial({
    map: textures.treeLeafAlpha,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    roughness: 0.92,
    metalness: 0.0,
  });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, positions.length);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, positions.length * 3);
  trunks.castShadow = true;
  leaves.castShadow = true;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  positions.forEach(([x, y, z, sc], i) => {
    const yaw = (i * 1.93) % (Math.PI * 2);
    q.setFromAxisAngle(up, yaw);
    v.set(x, y, z);
    s.set(sc, sc, sc);
    m.compose(v, q, s);
    trunks.setMatrixAt(i, m);
    for (let k = 0; k < 3; k++) {
      q.setFromAxisAngle(up, yaw + (k * Math.PI) / 3);
      v.set(x, y + 4.9 * sc, z);
      s.set(sc * 1.05, sc * 1.0, sc * 1.05);
      m.compose(v, q, s);
      leaves.setMatrixAt(i * 3 + k, m);
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;
  parent.add(trunks, leaves);
  disposables.push(trunkGeo, trunkMat, leafGeo, leafMat);
}

// ===========================================================================
// 1. KAMAKHYA TEMPLE, NILACHAL HILL (lat: 26.166426, lon: 91.705509)
// ===========================================================================
function buildKamakhyaLandmark(
  textures: PbrTextureSet,
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
  colliders: LandmarkCollider[],
  emissiveNightMats: THREE.MeshStandardMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'landmark-kamakhya-temple';
  const track = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // --- A. Elevated Nilachal Hill Sculpted Terrain Mesh ---
  const hillSize = 1400;
  const hillSegs = 68;
  const hillGeo = track(new THREE.PlaneGeometry(hillSize, hillSize, hillSegs, hillSegs));
  hillGeo.rotateX(-Math.PI / 2);
  const posAttr = hillGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cGrass = new THREE.Color(0x334d2c);
  const cDeepForest = new THREE.Color(0x21361c);
  const cRock = new THREE.Color(0x6d6152);
  const tmpC = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const lx = posAttr.getX(i);
    const lz = posAttr.getZ(i);
    const wx = NILACHAL_CENTER[0] + lx;
    const wz = NILACHAL_CENTER[1] + lz;
    const y = getNilachalTerrainElevation(wx, wz);
    posAttr.setY(i, Math.max(-0.55, y > 1.0 ? y - 0.04 : y - 0.45)); // slightly above regional mesh on slopes, tucked cleanly below flat valley roads
    const slopeBlend = Math.min(1, Math.max(0, (y - 6) / (NILACHAL_SUMMIT_Y - 6)));
    tmpC.copy(cGrass).lerp(cDeepForest, slopeBlend * 0.65);
    if (y > 22 && y < 52 && Math.sin(wx * 0.045) * Math.cos(wz * 0.045) > 0.25) {
      tmpC.lerp(cRock, 0.52);
    }
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }
  hillGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  hillGeo.computeVertexNormals();
  const hillMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrain,
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const hillMesh = new THREE.Mesh(hillGeo, hillMat);
  hillMesh.position.set(NILACHAL_CENTER[0], 0, NILACHAL_CENTER[1]);
  hillMesh.receiveShadow = true;
  g.add(hillMesh);

  // --- B. Temple Complex Plateau (Courtyard, Walls & Parking Terrace) ---
  const [tx, tz] = KAMAKHYA_POS;
  const ty = NILACHAL_SUMMIT_Y;

  const stoneMat = track(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.86, metalness: 0.02 }));
  const sandstoneMat = track(new THREE.MeshStandardMaterial({ color: 0xc47b49, roughness: 0.84, metalness: 0.03 }));
  const redOchreMat = track(new THREE.MeshStandardMaterial({ color: 0x993422, roughness: 0.82, metalness: 0.04 }));
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xdca538, roughness: 0.28, metalness: 0.88 }));
  const darkSlateMat = track(new THREE.MeshStandardMaterial({ color: 0x3b3530, roughness: 0.9, metalness: 0.05 }));
  const courtyardMat = track(new THREE.MeshStandardMaterial({ color: 0xd9cfc0, map: textures.paverAlbedo, roughness: 0.88 }));
  const lampGlowMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffd27a, emissive: 0xffaa38, emissiveIntensity: 0.8, roughness: 0.3 }),
  );
  emissiveNightMats.push(lampGlowMat);

  // Raised stone temple courtyard deck
  const deckGeo = track(new THREE.BoxGeometry(108, 2.4, 96));
  const deck = new THREE.Mesh(deckGeo, courtyardMat);
  deck.position.set(tx, ty - 0.9, tz);
  deck.receiveShadow = true;
  deck.castShadow = true;
  g.add(deck);

  // Boundary compound walls with crenellated caps
  const wallH = 3.4;
  const wallSpecs: [number, number, number, number][] = [
    [tx, tz - 47, 108, 1.8], // north wall
    [tx - 53, tz, 1.8, 94], // west wall
    [tx + 53, tz, 1.8, 94], // east wall
    [tx - 30, tz + 47, 46, 1.8], // south-west wall
    [tx + 30, tz + 47, 46, 1.8], // south-east wall (leaving grand Torana gate opening)
  ];
  for (const [wx, wz, ww, wd] of wallSpecs) {
    const wall = new THREE.Mesh(track(new THREE.BoxGeometry(ww, wallH, wd)), redOchreMat);
    wall.position.set(wx, ty + 0.3 + wallH * 0.5, wz);
    wall.castShadow = true;
    wall.receiveShadow = true;
    g.add(wall);
    const cap = new THREE.Mesh(track(new THREE.BoxGeometry(ww + 0.5, 0.45, wd + 0.5)), stoneMat);
    cap.position.set(wx, ty + 0.3 + wallH + 0.22, wz);
    g.add(cap);
  }

  // --- C. Iconic Nilachal-Style Main Kamakhya Temple (Garbhagriha Shikhara + Mandapas) ---
  const tGroup = new THREE.Group();
  tGroup.position.set(tx, ty + 0.3, tz - 4);
  g.add(tGroup);

  // Raised carved stone plinth (adhishthana)
  const plinth = new THREE.Mesh(track(new THREE.BoxGeometry(28, 2.8, 42)), sandstoneMat);
  plinth.position.set(0, 1.4, 6);
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  tGroup.add(plinth);
  colliders.push({ kind: 'circle', id: 'lm-kamakhya', x: tx, z: tz + 2, r: 16 });

  // Main Garbhagriha octagonal/stepped base (sanctum)
  const sanctumBase = new THREE.Mesh(track(new THREE.CylinderGeometry(9.6, 10.6, 7.6, 12)), sandstoneMat);
  sanctumBase.position.set(0, 6.6, -7);
  sanctumBase.castShadow = true;
  sanctumBase.receiveShadow = true;
  tGroup.add(sanctumBase);

  const sanctumRing = new THREE.Mesh(track(new THREE.CylinderGeometry(10.1, 10.3, 1.2, 16)), redOchreMat);
  sanctumRing.position.set(0, 10.4, -7);
  tGroup.add(sanctumRing);

  // Distinctive Nilachal-style hemispherical ribbed whitewashed beehive SHIKHARA dome!
  const shikharaPts: THREE.Vector2[] = [
    new THREE.Vector2(9.4, 0),
    new THREE.Vector2(9.0, 2.5),
    new THREE.Vector2(8.1, 5.2),
    new THREE.Vector2(6.6, 7.9),
    new THREE.Vector2(4.6, 10.2),
    new THREE.Vector2(2.4, 11.8),
    new THREE.Vector2(0.95, 12.6),
  ];
  const mainDomeGeo = track(new THREE.LatheGeometry(shikharaPts, 24));
  const mainDome = new THREE.Mesh(mainDomeGeo, stoneMat);
  mainDome.position.set(0, 10.8, -7);
  mainDome.castShadow = true;
  mainDome.receiveShadow = true;
  tGroup.add(mainDome);

  // Gold lotus amalaka & sacred kalasha spire atop main Nilachal dome
  const amalaka = new THREE.Mesh(track(new THREE.CylinderGeometry(1.5, 1.9, 0.9, 14)), goldMat);
  amalaka.position.set(0, 23.6, -7);
  tGroup.add(amalaka);
  const kalasha = new THREE.Mesh(track(new THREE.ConeGeometry(0.9, 3.4, 12)), goldMat);
  kalasha.position.set(0, 25.7, -7);
  kalasha.castShadow = true;
  tGroup.add(kalasha);
  const kalashaOrb = new THREE.Mesh(track(new THREE.SphereGeometry(0.62, 12, 10)), goldMat);
  kalashaOrb.position.set(0, 24.4, -7);
  tGroup.add(kalashaOrb);

  // Surrounding ring of 8 miniature ribbed urushringa domes (signature Kamakhya silhouette!)
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const ux = Math.cos(ang) * 7.8;
    const uz = -7 + Math.sin(ang) * 7.8;
    const miniBase = new THREE.Mesh(track(new THREE.CylinderGeometry(1.65, 1.85, 2.2, 10)), sandstoneMat);
    miniBase.position.set(ux, 11.8, uz);
    tGroup.add(miniBase);
    const miniDome = new THREE.Mesh(
      track(new THREE.SphereGeometry(1.65, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.58)),
      stoneMat,
    );
    miniDome.scale.set(1, 1.25, 1);
    miniDome.position.set(ux, 12.9, uz);
    miniDome.castShadow = true;
    tGroup.add(miniDome);
    const miniTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.28, 1.1, 8)), goldMat);
    miniTip.position.set(ux, 15.2, uz);
    tGroup.add(miniTip);
  }

  // Three stepped Mandapa domes extending southward (Calanta, Pancharatna & Natamandira)
  const mandapaSpecs: [number, number, number, number][] = [
    [6.5, 15.5, 12.5, 5.2], // z offset, width, length, dome radius
    [16.8, 17.5, 11.0, 4.4],
    [24.5, 14.2, 7.6, 3.0],
  ];
  for (const [mz, mw, ml, dr] of mandapaSpecs) {
    const hall = new THREE.Mesh(track(new THREE.BoxGeometry(mw, 6.6, ml)), sandstoneMat);
    hall.position.set(0, 6.1, mz);
    hall.castShadow = true;
    hall.receiveShadow = true;
    tGroup.add(hall);
    const cornice = new THREE.Mesh(track(new THREE.BoxGeometry(mw + 1.2, 0.75, ml + 1.2)), redOchreMat);
    cornice.position.set(0, 9.5, mz);
    tGroup.add(cornice);
    const mDome = new THREE.Mesh(
      track(new THREE.SphereGeometry(dr, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
      stoneMat,
    );
    mDome.scale.set(1.05, 0.88, 1.05);
    mDome.position.set(0, 9.8, mz);
    mDome.castShadow = true;
    tGroup.add(mDome);
    const mTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.42, 1.8, 8)), goldMat);
    mTip.position.set(0, 9.8 + dr * 0.88 + 0.8, mz);
    tGroup.add(mTip);
  }

  // Ornate Entrance Doorway Pillars facing south toward Torana gate
  for (const px of [-3.6, 3.6]) {
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.48, 0.58, 6.4, 10)), stoneMat);
    p.position.set(px, 5.9, 28.6);
    tGroup.add(p);
  }

  // --- D. Grand Ornate Torana Entrance Gate + Bilingual Signage ---
  const gateZ = tz + 47;
  for (const gx of [-8.2, 8.2]) {
    const gPillar = new THREE.Mesh(track(new THREE.BoxGeometry(3.4, 11.2, 3.8)), redOchreMat);
    gPillar.position.set(tx + gx, ty + 5.9, gateZ);
    gPillar.castShadow = true;
    g.add(gPillar);
    const gCap = new THREE.Mesh(track(new THREE.ConeGeometry(2.2, 3.0, 4)), goldMat);
    gCap.rotation.y = Math.PI / 4;
    gCap.position.set(tx + gx, ty + 13.0, gateZ);
    g.add(gCap);
  }
  const lintel = new THREE.Mesh(track(new THREE.BoxGeometry(19.8, 3.2, 3.9)), stoneMat);
  lintel.position.set(tx, ty + 10.6, gateZ);
  lintel.castShadow = true;
  g.add(lintel);
  const kSignTex = track(
    makeSignTexture(768, 192, '#7b2217', '#e5b34b', [
      { text: 'মা কামাখ্যা মন্দিৰ', color: '#fff3d4', font: 'bold 52px sans-serif', y: 0.36 },
      { text: 'KAMAKHYA TEMPLE · NILACHAL HILL', color: '#f4d37c', font: 'bold 30px sans-serif', y: 0.72 },
    ]),
  );
  const kSignMat = track(new THREE.MeshBasicMaterial({ map: kSignTex }));
  const kSign = new THREE.Mesh(track(new THREE.PlaneGeometry(14.6, 3.6)), kSignMat);
  kSign.position.set(tx, ty + 10.6, gateZ + 2.04);
  g.add(kSign);

  // --- E. Sacred Stepped Water Tank (Saubhagya Kunda) ---
  const kundaX = tx - 34;
  const kundaZ = tz + 14;
  const kundaRim = new THREE.Mesh(track(new THREE.BoxGeometry(22, 1.1, 22)), sandstoneMat);
  kundaRim.position.set(kundaX, ty + 0.55, kundaZ);
  g.add(kundaRim);
  const kundaWaterMat = track(new THREE.MeshStandardMaterial({ color: 0x1e4d46, roughness: 0.14, metalness: 0.25 }));
  const kundaWater = new THREE.Mesh(track(new THREE.PlaneGeometry(17.5, 17.5)), kundaWaterMat);
  kundaWater.rotation.x = -Math.PI / 2;
  kundaWater.position.set(kundaX, ty + 1.12, kundaZ);
  g.add(kundaWater);

  // --- F. Brass Lamp Pillars (Deepstambha), Vermilion Temple Flags & Prasad Stalls ---
  for (const [lx, lz] of [[-12, 34], [12, 34], [-14, 10], [14, 10]]) {
    const pole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.34, 6.2, 8)), goldMat);
    pole.position.set(tx + lx, ty + 3.4, tz + lz);
    g.add(pole);
    const bowl = new THREE.Mesh(track(new THREE.SphereGeometry(0.45, 8, 8)), lampGlowMat);
    bowl.position.set(tx + lx, ty + 6.6, tz + lz);
    g.add(bowl);
  }
  // Saffron-vermilion flags flying on bamboo poles
  const flagMat = track(new THREE.MeshStandardMaterial({ color: 0xe64d19, side: THREE.DoubleSide, roughness: 0.85 }));
  const poleMat = track(new THREE.MeshStandardMaterial({ color: 0x8f714a, roughness: 0.9 }));
  for (const [fx, fz] of [[-24, 38], [24, 38], [-38, -28], [38, -28], [0, -34]]) {
    const fp = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.12, 9.5, 6)), poleMat);
    fp.position.set(tx + fx, ty + 4.9, tz + fz);
    g.add(fp);
    const flag = new THREE.Mesh(track(new THREE.PlaneGeometry(2.6, 1.5)), flagMat);
    flag.position.set(tx + fx + 1.3, ty + 8.6, tz + fz);
    g.add(flag);
  }

  // --- G. Drivable Parking Plaza Terrace + Prasad/Flower Stalls ---
  const [kpX, kpZ] = LANDMARK_ANCHORS.kamakhyaParkingPos;
  const parkGeo = track(new THREE.BoxGeometry(74, 3.0, 56));
  const parkMat = track(new THREE.MeshStandardMaterial({ color: 0x4b4e52, roughness: 0.92 }));
  const parkMesh = new THREE.Mesh(parkGeo, parkMat);
  parkMesh.position.set(kpX, ty - 1.48, kpZ - 8);
  parkMesh.receiveShadow = true;
  g.add(parkMesh);

  // Connecting pedestrian promenade from Parking Plaza up to Torana Gate
  const promGeo = track(new THREE.BoxGeometry(16, 1.4, 48));
  const prom = new THREE.Mesh(promGeo, courtyardMat);
  prom.position.set(tx + 28, ty - 0.55, tz + 68);
  prom.rotation.y = -0.62;
  g.add(prom);

  // Colorful prasad/flower stalls beside the walkway (with dark open counter bays & timber awning posts)
  const stallAwningColors = [0xc94222, 0xd89624, 0x226956, 0x8f2238];
  const counterMat = track(new THREE.MeshStandardMaterial({ color: 0x2b201a, roughness: 0.9 }));
  const woodPostMat = track(new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.92 }));
  for (let s = 0; s < 4; s++) {
    const sx = kpX - 30 + s * 10;
    const sz = kpZ - 32;
    const stall = new THREE.Mesh(track(new THREE.BoxGeometry(5.5, 2.8, 3.8)), stoneMat);
    stall.position.set(sx, ty + 1.4, sz);
    g.add(stall);
    const opening = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 1.55, 0.25)), counterMat);
    opening.position.set(sx, ty + 1.55, sz + 1.88);
    g.add(opening);
    for (const pxOff of [-2.4, 2.4]) {
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.08, 0.1, 2.7, 6)), woodPostMat);
      post.position.set(sx + pxOff, ty + 1.35, sz + 2.45);
      g.add(post);
    }
    const awn = new THREE.Mesh(
      track(new THREE.BoxGeometry(6.2, 0.22, 4.6)),
      track(new THREE.MeshStandardMaterial({ color: stallAwningColors[s], roughness: 0.85 })),
    );
    awn.position.set(sx, ty + 2.95, sz + 0.5);
    awn.rotation.x = 0.18;
    g.add(awn);
  }

  // White parking bay lines
  const lineMat = track(new THREE.MeshBasicMaterial({ color: 0xe6e4dc }));
  for (let b = -3; b <= 3; b++) {
    const bar = new THREE.Mesh(track(new THREE.PlaneGeometry(0.22, 5.2)), lineMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(kpX + b * 4.5, ty + 0.04, kpZ + 12);
    g.add(bar);
  }

  // --- H. Lush Tropical Trees & Vegetation Covering Nilachal Hill Slopes ---
  const hillTrees: [number, number, number, number][] = [];
  for (let i = 0; i < 150; i++) {
    const ang = (i * 2.39996) % (Math.PI * 2);
    const dist = 128 + ((i * 37) % 340);
    const wx = NILACHAL_CENTER[0] + Math.cos(ang) * dist;
    const wz = NILACHAL_CENTER[1] + Math.sin(ang) * dist * 0.88;
    // Keep parking plaza & temple courtyard clear
    if (Math.hypot(wx - kpX, wz - kpZ) < 55) continue;
    if (Math.hypot(wx - tx, wz - tz) < 78) continue;
    const wy = getNilachalTerrainElevation(wx, wz);
    if (wy < 1.5) continue;
    hillTrees.push([wx, wy - 0.3, wz, 1.35 + (i % 5) * 0.28]);
  }
  buildStationTreeCluster(g, hillTrees, textures, disposables);

  void darkSlateMat;
  return g;
}

// ===========================================================================
// 2. GUWAHATI RAILWAY STATION, PALTAN BAZAAR (lat: 26.1821, lon: 91.7504)
// ===========================================================================
function buildRailwayStationLandmark(
  textures: PbrTextureSet,
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
  colliders: LandmarkCollider[],
  emissiveNightMats: THREE.MeshStandardMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'landmark-guwahati-railway-station';
  const track = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // Orient station gently parallel to the real E-W rail corridor, positioned cleanly south of Guwahati Station Forecourt
  const root = new THREE.Group();
  root.position.set(STATION_POS[0] + 24, 0.05, STATION_POS[1] + 20);
  root.rotation.y = 0.08;
  g.add(root);

  const creamMat = track(new THREE.MeshStandardMaterial({ color: 0xeee5d3, roughness: 0.78 }));
  const maroonMat = track(new THREE.MeshStandardMaterial({ color: 0x7b2420, roughness: 0.74 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x3f4a54, roughness: 0.45, metalness: 0.65 }));
  const roofGreenMat = track(new THREE.MeshStandardMaterial({ color: 0x264b42, roughness: 0.56, metalness: 0.45 }));
  const concreteMat = track(new THREE.MeshStandardMaterial({ color: 0xbcb9b0, roughness: 0.9 }));
  const yellowTactileMat = track(new THREE.MeshStandardMaterial({ color: 0xdca82b, roughness: 0.85 }));
  const glassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1d3f52,
      emissive: 0xffd282,
      emissiveIntensity: 0.45,
      roughness: 0.14,
      metalness: 0.55,
    }),
  );
  emissiveNightMats.push(glassMat);

  // --- A. Grand Heritage-Modern Station Building (North side facing Forecourt) ---
  const mainHall = new THREE.Mesh(track(new THREE.BoxGeometry(118, 13.5, 22)), creamMat);
  mainHall.position.set(0, 6.75, -24);
  mainHall.castShadow = true;
  mainHall.receiveShadow = true;
  root.add(mainHall);
  colliders.push({
    kind: 'obb',
    id: 'lm-station',
    x: STATION_POS[0] + 24,
    z: STATION_POS[1] - 4,
    r: Math.hypot(59, 11),
    halfX: 59,
    halfZ: 11,
    cosY: Math.cos(0.08),
    sinY: Math.sin(0.08),
    minY: 0,
    topY: 14,
  });

  // Maroon horizontal heritage plinth & cornice bands
  const baseBand = new THREE.Mesh(track(new THREE.BoxGeometry(119, 3.0, 22.8)), maroonMat);
  baseBand.position.set(0, 1.5, -24);
  root.add(baseBand);
  const topCornice = new THREE.Mesh(track(new THREE.BoxGeometry(121, 1.6, 23.6)), maroonMat);
  topCornice.position.set(0, 13.8, -24);
  root.add(topCornice);

  // Central Clock & Emblem Tower
  const tower = new THREE.Mesh(track(new THREE.BoxGeometry(22, 11.5, 16)), creamMat);
  tower.position.set(0, 19.2, -24);
  tower.castShadow = true;
  root.add(tower);
  const towerRoof = new THREE.Mesh(track(new THREE.ConeGeometry(16, 6.5, 4)), maroonMat);
  towerRoof.rotation.y = Math.PI / 4;
  towerRoof.position.set(0, 28.0, -24);
  towerRoof.castShadow = true;
  root.add(towerRoof);

  // Warm backlit clock face on both north & south faces
  const clockTex = track(
    makeSignTexture(256, 256, '#fff7e0', '#3d211b', [
      { text: '12', color: '#261a16', font: 'bold 34px sans-serif', y: 0.16 },
      { text: '•', color: '#8f251b', font: 'bold 48px sans-serif', y: 0.5 },
      { text: 'GUWAHATI', color: '#6b221a', font: 'bold 20px sans-serif', y: 0.72 },
    ]),
  );
  const clockMat = track(new THREE.MeshBasicMaterial({ map: clockTex }));
  for (const cz of [-32.2, -15.8]) {
    const clock = new THREE.Mesh(track(new THREE.CircleGeometry(3.1, 20)), clockMat);
    clock.position.set(0, 20.5, cz);
    if (cz < -20) clock.rotation.y = Math.PI;
    root.add(clock);
  }

  // Arched Entrance Colonnade & Glowing Concourse Windows facing Forecourt (-Z)
  for (let i = -4; i <= 4; i++) {
    const wx = i * 11.5;
    const win = new THREE.Mesh(track(new THREE.BoxGeometry(7.2, 5.4, 0.5)), glassMat);
    win.position.set(wx, 6.8, -35.1);
    root.add(win);
    const col = new THREE.Mesh(track(new THREE.BoxGeometry(1.4, 12.2, 2.2)), creamMat);
    col.position.set(wx + 5.75, 6.1, -35.8);
    col.castShadow = true;
    root.add(col);
  }

  // Porte-cochère Entrance Canopy projecting toward taxi/auto forecourt
  const canopy = new THREE.Mesh(track(new THREE.BoxGeometry(44, 0.9, 11.5)), roofGreenMat);
  canopy.position.set(0, 5.6, -40.5);
  canopy.castShadow = true;
  root.add(canopy);
  for (const cx of [-18, -6, 6, 18]) {
    const cPole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.28, 0.34, 5.6, 8)), steelMat);
    cPole.position.set(cx, 2.8, -45.2);
    root.add(cPole);
  }

  // Authentic Indian Railways Multilingual Station Nameboard mounted flush on canopy fascia (reveals heritage clock tower!)
  const stSignTex = track(
    makeSignTexture(1024, 224, '#f0b624', '#181818', [
      { text: 'গুৱাহাটী   GUWAHATI   गुवाहाटी', color: '#141414', font: 'bold 54px sans-serif', y: 0.42 },
      { text: 'NORTHEAST FRONTIER RAILWAY · ELEV. 55m', color: '#2b1b12', font: 'bold 26px sans-serif', y: 0.78 },
    ]),
  );
  const stSignMat = track(new THREE.MeshBasicMaterial({ map: stSignTex }));
  const stSign = new THREE.Mesh(track(new THREE.PlaneGeometry(20, 4.0)), stSignMat);
  stSign.rotation.y = Math.PI;
  stSign.position.set(0, 7.6, -46.0);
  root.add(stSign);

  // --- B. Ballasted Track Bed, 6 Parallel Steel Tracks & 4 Covered Platforms ---
  const ballastTex = track(makeRailBallastTexture());
  const ballastMat = track(new THREE.MeshStandardMaterial({ map: ballastTex, roughness: 0.98 }));
  const railMat = track(new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 0.35, metalness: 0.85 }));

  const yardBed = new THREE.Mesh(track(new THREE.BoxGeometry(278, 0.25, 86)), ballastMat);
  yardBed.position.set(18, 0.08, 30);
  yardBed.receiveShadow = true;
  root.add(yardBed);

  // 4 long raised concrete platforms + yellow safety edge stripes + corrugated shelters
  const platformZs = [-7, 17, 41, 65];
  for (let p = 0; p < platformZs.length; p++) {
    const pz = platformZs[p];
    const plat = new THREE.Mesh(track(new THREE.BoxGeometry(246, 1.35, 9.2)), concreteMat);
    plat.position.set(16, 0.68, pz);
    plat.receiveShadow = true;
    plat.castShadow = true;
    root.add(plat);

    // Yellow safety stripes on both track edges
    for (const sOff of [-4.2, 4.2]) {
      const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(244, 0.06, 0.42)), yellowTactileMat);
      stripe.position.set(16, 1.38, pz + sOff);
      root.add(stripe);
    }

    // Corrugated steel platform canopy
    const shed = new THREE.Mesh(track(new THREE.BoxGeometry(196, 0.35, 8.2)), roofGreenMat);
    shed.position.set(12, 6.2, pz);
    shed.castShadow = true;
    root.add(shed);
    for (let sx = -76; sx <= 100; sx += 22) {
      const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.18, 0.22, 5.0, 6)), steelMat);
      col.position.set(sx, 3.8, pz);
      root.add(col);
    }
  }

  // 6 parallel railway tracks (pairs of metallic rails running east-west)
  const trackZs = [3, 9, 27, 33, 51, 57];
  for (const tz of trackZs) {
    for (const rOff of [-0.78, 0.78]) {
      const rail = new THREE.Mesh(track(new THREE.BoxGeometry(278, 0.22, 0.14)), railMat);
      rail.position.set(18, 0.32, tz + rOff);
      root.add(rail);
    }
  }

  // --- C. Overhead 25kV OHE Catenary Portals & Foot-Over-Bridge (FOB) ---
  for (let ox = -96; ox <= 132; ox += 38) {
    for (const mz of [-13, 72]) {
      const mast = new THREE.Mesh(track(new THREE.BoxGeometry(0.45, 9.2, 0.45)), steelMat);
      mast.position.set(ox, 4.6, mz);
      root.add(mast);
    }
    const crossBeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.42, 0.42, 86)), steelMat);
    crossBeam.position.set(ox, 8.8, 29.5);
    root.add(crossBeam);
  }
  // Overhead steel Foot-Over-Bridge spanning all platforms
  const fobDeck = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 0.65, 92)), concreteMat);
  fobDeck.position.set(-14, 9.6, 26);
  fobDeck.castShadow = true;
  root.add(fobDeck);
  const fobRoof = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.35, 92)), roofGreenMat);
  fobRoof.position.set(-14, 13.0, 26);
  root.add(fobRoof);
  for (const fx of [-16.6, -11.4]) {
    const wallSide = new THREE.Mesh(track(new THREE.BoxGeometry(0.25, 2.2, 92)), steelMat);
    wallSide.position.set(fx, 10.9, 26);
    root.add(wallSide);
  }

  // --- D. Two Realistic Multi-Coach Indian Railways Passenger Trains ---
  const buildTrain = (
    startX: number,
    zPos: number,
    dir: 1 | -1,
    locoColor: number,
    coachColor: number,
    coachStripe: number,
    coachCount: number,
  ) => {
    const tr = new THREE.Group();
    const lMat = track(new THREE.MeshStandardMaterial({ color: locoColor, roughness: 0.36, metalness: 0.35 }));
    const cMat = track(new THREE.MeshStandardMaterial({ color: coachColor, roughness: 0.4, metalness: 0.25 }));
    const sMat = track(new THREE.MeshStandardMaterial({ color: coachStripe, roughness: 0.45 }));
    const darkMat = track(new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.72 }));
    const roofMat = track(new THREE.MeshStandardMaterial({ color: 0x7e8388, roughness: 0.62, metalness: 0.35 }));

    // Detailed WAP-7 / WDP-4 Locomotive
    const loco = new THREE.Group();
    loco.position.set(startX, 0.45, zPos);
    const lBody = new THREE.Mesh(track(new THREE.BoxGeometry(19.2, 3.65, 3.15)), lMat);
    lBody.position.y = 2.4;
    lBody.castShadow = true;
    loco.add(lBody);
    const lStripe = new THREE.Mesh(track(new THREE.BoxGeometry(19.3, 0.55, 3.22)), sMat);
    lStripe.position.y = 1.65;
    loco.add(lStripe);
    const lBogie = new THREE.Mesh(track(new THREE.BoxGeometry(17.8, 0.9, 2.5)), darkMat);
    lBogie.position.y = 0.55;
    loco.add(lBogie);
    // Warm twin loco headlight
    const headLight = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.62, 0.85)), glassMat);
    headLight.position.set(dir * 9.65, 3.3, 0);
    loco.add(headLight);
    // Raised pantograph frame touching OHE catenary
    const panto = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.14, 1.8)), steelMat);
    panto.position.set(0, 6.2, 0);
    loco.add(panto);
    const pArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 2.1, 0.16)), steelMat);
    pArm.position.set(0, 5.15, 0);
    loco.add(pArm);
    tr.add(loco);

    // Passenger coaches with recessed windows, stripes, bogies, roof AC pods
    for (let i = 1; i <= coachCount; i++) {
      const cx = startX - dir * (20.4 * i);
      const cg = new THREE.Group();
      cg.position.set(cx, 0.45, zPos);
      const body = new THREE.Mesh(track(new THREE.BoxGeometry(19.4, 3.35, 3.12)), cMat);
      body.position.y = 2.25;
      body.castShadow = true;
      cg.add(body);
      const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(19.48, 0.58, 3.18)), sMat);
      stripe.position.y = 1.48;
      cg.add(stripe);
      const roof = new THREE.Mesh(track(new THREE.BoxGeometry(19.2, 0.45, 2.9)), roofMat);
      roof.position.y = 4.08;
      cg.add(roof);
      const under = new THREE.Mesh(track(new THREE.BoxGeometry(18.0, 0.82, 2.45)), darkMat);
      under.position.y = 0.52;
      cg.add(under);
      // Row of dark passenger windows on both sides
      for (let w = -7; w <= 7; w += 2) {
        const win = new THREE.Mesh(track(new THREE.BoxGeometry(1.15, 0.82, 3.2)), glassMat);
        win.position.set(w * 1.15, 2.68, 0);
        cg.add(win);
      }
      // Flexible vestibule bellow between coaches
      const bellow = new THREE.Mesh(track(new THREE.BoxGeometry(1.1, 2.8, 1.85)), darkMat);
      bellow.position.set(dir * 10.2, 2.15, 0);
      cg.add(bellow);
      tr.add(cg);
    }
    root.add(tr);
  };

  // Classic Red/Silver LHB Rajdhani / Vande-style Express on Track 1 (Platform 1/2)
  buildTrain(74, 3, 1, 0xc82c26, 0xba2826, 0xd8dce0, 6);
  // Northeast Frontier Railway Navy-Blue/Cream ICF Express on Track 3 (Platform 2/3)
  buildTrain(-32, 27, -1, 0x1d4a7a, 0x224c85, 0xe8e2d2, 6);

  // --- E. Safety Barrier Fence Sealing Tracks from Road Vehicles ---
  const fenceBar = track(new THREE.MeshStandardMaterial({ color: 0x2a2d30, roughness: 0.7, metalness: 0.4 }));
  for (const [fx, fz, fw, fd] of [
    [-118, 28, 0.5, 92],
    [154, 28, 0.5, 92],
    [18, 74, 274, 0.5],
  ]) {
    const f = new THREE.Mesh(track(new THREE.BoxGeometry(fw, 2.2, fd)), fenceBar);
    f.position.set(fx, 1.1, fz);
    root.add(f);
  }

  // --- F. Nearby Paltan Bazaar Hotels, Taxi/Auto Bay Markings & Forecourt Plaza ---
  const forecourtPave = new THREE.Mesh(track(new THREE.PlaneGeometry(148, 36)), track(new THREE.MeshStandardMaterial({ color: 0x45494e, roughness: 0.9 })));
  forecourtPave.rotation.x = -Math.PI / 2;
  forecourtPave.position.set(0, 0.04, -52);
  forecourtPave.receiveShadow = true;
  root.add(forecourtPave);

  const hotelTex = track(
    makeSignTexture(512, 128, '#1e4260', '#e5b34b', [
      { text: 'HOTEL BRAHMAPUTRA & LODGE', color: '#ffffff', font: 'bold 30px sans-serif', y: 0.42 },
      { text: 'TAXI / AUTO STAND · PALTAN BAZAAR', color: '#f4d37c', font: 'bold 20px sans-serif', y: 0.75 },
    ]),
  );
  const hotelSign = new THREE.Mesh(track(new THREE.PlaneGeometry(16, 4.0)), track(new THREE.MeshBasicMaterial({ map: hotelTex })));
  hotelSign.rotation.y = Math.PI;
  hotelSign.position.set(-76, 13.5, -24.5);
  root.add(hotelSign);

  const hotelBox = new THREE.Mesh(track(new THREE.BoxGeometry(26, 16, 18)), track(new THREE.MeshStandardMaterial({ color: 0xdccbb2, roughness: 0.85 })));
  hotelBox.position.set(-76, 8.0, -15);
  hotelBox.castShadow = true;
  root.add(hotelBox);

  // Taxi / Auto Stand green roofed shelter on forecourt
  const autoShelter = new THREE.Mesh(track(new THREE.BoxGeometry(18, 0.35, 5.2)), roofGreenMat);
  autoShelter.position.set(-34, 3.3, -64);
  root.add(autoShelter);
  for (const ax of [-41, -34, -27]) {
    const p = new THREE.Mesh(track(new THREE.CylinderGeometry(0.14, 0.16, 3.3, 6)), steelMat);
    p.position.set(ax, 1.65, -64);
    root.add(p);
  }

  return g;
}

// ===========================================================================
// 3. LGBI INTERNATIONAL AIRPORT, BORJHAR, AZARA (lat: 26.11133, lon: 91.58532)
// ===========================================================================
function buildAirportLandmark(
  textures: PbrTextureSet,
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
  colliders: LandmarkCollider[],
  emissiveNightMats: THREE.MeshStandardMaterial[],
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'landmark-lgbi-airport';
  const track = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // Orient entire airport complex to real Runway 02/20 heading (20° clockwise from north)
  const root = new THREE.Group();
  root.position.set(AIRPORT_POS[0], 0.05, AIRPORT_POS[1]);
  root.rotation.y = AIRPORT_RUNWAY_ANGLE;
  g.add(root);

  const concreteMat = track(new THREE.MeshStandardMaterial({ color: 0xc2c4c6, roughness: 0.9 }));
  const apronMat = track(new THREE.MeshStandardMaterial({ color: 0x9c9fa3, roughness: 0.92 }));
  const bambooWoodMat = track(new THREE.MeshStandardMaterial({ color: 0xb7844c, roughness: 0.72, metalness: 0.05 }));
  const whiteCladMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f3f5, roughness: 0.42, metalness: 0.15 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x3b454e, roughness: 0.38, metalness: 0.72 }));
  const terminalGlassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a6988,
      emissive: 0xffe0a8,
      emissiveIntensity: 0.38,
      roughness: 0.1,
      metalness: 0.65,
    }),
  );
  const beaconRedMat = track(
    new THREE.MeshStandardMaterial({ color: 0xff3b2f, emissive: 0xff2b1f, emissiveIntensity: 2.2, roughness: 0.3 }),
  );
  const yellowLineMat = track(new THREE.MeshBasicMaterial({ color: 0xf0be32 }));
  emissiveNightMats.push(terminalGlassMat, beaconRedMat);

  // --- A. Modern Sweeping Bamboo-Wave Glass Terminal Building ---
  const termMain = new THREE.Mesh(track(new THREE.BoxGeometry(62, 14.5, 250)), terminalGlassMat);
  termMain.position.set(0, 7.25, 0);
  termMain.castShadow = true;
  termMain.receiveShadow = true;
  root.add(termMain);
  colliders.push({ kind: 'circle', id: 'lm-airport', x: AIRPORT_POS[0], z: AIRPORT_POS[1], r: 30 });

  // Vertical steel facade mullions along departure (east +X) & airside (west -X) glass walls
  for (let mz = -118; mz <= 118; mz += 14) {
    for (const mx of [-31.2, 31.2]) {
      const mul = new THREE.Mesh(track(new THREE.BoxGeometry(0.85, 14.6, 0.85)), steelMat);
      mul.position.set(mx, 7.3, mz);
      root.add(mul);
    }
  }

  // Sweeping Curved Wave Roof with Warm Assam Bamboo Soffit (signature Guwahati T2 design!)
  const roofShell = new THREE.Mesh(track(new THREE.BoxGeometry(86, 2.2, 272)), whiteCladMat);
  roofShell.position.set(6, 15.6, 0);
  roofShell.castShadow = true;
  root.add(roofShell);
  const soffit = new THREE.Mesh(track(new THREE.BoxGeometry(82, 0.6, 266)), bambooWoodMat);
  soffit.position.set(6, 14.3, 0);
  root.add(soffit);
  // Sculpted wave skylights running length of roof
  for (let wz = -100; wz <= 100; wz += 40) {
    const wave = new THREE.Mesh(
      track(new THREE.CylinderGeometry(18, 18, 30, 14, 1, false, 0, Math.PI)),
      whiteCladMat,
    );
    wave.rotation.z = Math.PI / 2;
    wave.scale.set(0.35, 1, 1.45);
    wave.position.set(4, 16.5, wz);
    root.add(wave);
  }

  // Departure & Arrival Porte-Cochère Canopy + Glowing Signage facing Approach Road (+X)
  const dropCanopy = new THREE.Mesh(track(new THREE.BoxGeometry(22, 1.1, 184)), bambooWoodMat);
  dropCanopy.position.set(41, 7.2, 0);
  dropCanopy.castShadow = true;
  root.add(dropCanopy);
  for (let cz = -82; cz <= 82; cz += 27.3) {
    const col = new THREE.Mesh(track(new THREE.CylinderGeometry(0.42, 0.56, 7.2, 10)), whiteCladMat);
    col.position.set(50, 3.6, cz);
    root.add(col);
  }

  const aptSignTex = track(
    makeSignTexture(1024, 192, '#0e3758', '#f2bd46', [
      { text: 'GUWAHATI INTERNATIONAL AIRPORT · GAU', color: '#ffffff', font: 'bold 42px sans-serif', y: 0.38 },
      { text: 'লোকপ্ৰিয় গোপীনাথ বৰদলৈ আন্তঃৰাষ্ট্ৰীয় বিমানবন্দৰ · DEPARTURES / ARRIVALS', color: '#f2cb6b', font: 'bold 24px sans-serif', y: 0.74 },
    ]),
  );
  const aptSignMat = track(new THREE.MeshBasicMaterial({ map: aptSignTex }));
  const aptSign = new THREE.Mesh(track(new THREE.PlaneGeometry(30, 4.8)), aptSignMat);
  aptSign.rotation.y = Math.PI / 2;
  aptSign.position.set(52.2, 8.6, -12);
  root.add(aptSign);

  // --- B. Air Traffic Control (ATC) Tower ---
  const atcX = -56;
  const atcZ = -195;
  const atcShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(4.2, 6.2, 42, 12)), whiteCladMat);
  atcShaft.position.set(atcX, 21, atcZ);
  atcShaft.castShadow = true;
  root.add(atcShaft);
  const atcCab = new THREE.Mesh(track(new THREE.CylinderGeometry(9.6, 6.4, 6.8, 12)), terminalGlassMat);
  atcCab.position.set(atcX, 45.2, atcZ);
  root.add(atcCab);
  const atcCap = new THREE.Mesh(track(new THREE.CylinderGeometry(10.8, 10.2, 1.4, 12)), whiteCladMat);
  atcCap.position.set(atcX, 49.2, atcZ);
  root.add(atcCap);
  const radarDome = new THREE.Mesh(track(new THREE.SphereGeometry(2.6, 12, 10)), whiteCladMat);
  radarDome.position.set(atcX, 51.8, atcZ);
  root.add(radarDome);
  const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.65, 8, 8)), beaconRedMat);
  beacon.position.set(atcX, 54.8, atcZ);
  root.add(beacon);

  // --- C. Concrete Apron, Taxiways & Runway 02/20 (West Side / Airside) ---
  const apronMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(180, 480)), apronMat);
  apronMesh.rotation.x = -Math.PI / 2;
  apronMesh.position.set(-122, 0.08, 0);
  apronMesh.receiveShadow = true;
  root.add(apronMesh);

  // Yellow taxiway guideline stripes connecting apron to parallel taxiway
  const taxiPave = new THREE.Mesh(track(new THREE.PlaneGeometry(28, 1620)), track(new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.92 })));
  taxiPave.rotation.x = -Math.PI / 2;
  taxiPave.position.set(-228, 0.07, 10);
  taxiPave.receiveShadow = true;
  root.add(taxiPave);
  const taxiCenterLine = new THREE.Mesh(track(new THREE.PlaneGeometry(0.55, 1600)), yellowLineMat);
  taxiCenterLine.rotation.x = -Math.PI / 2;
  taxiCenterLine.position.set(-228, 0.11, 10);
  root.add(taxiCenterLine);

  // Taxiway connector links from parallel taxiway to Runway 02/20
  for (const lz of [-560, 0, 580]) {
    const conn = new THREE.Mesh(track(new THREE.PlaneGeometry(98, 26)), track(new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.92 })));
    conn.rotation.x = -Math.PI / 2;
    conn.position.set(-275, 0.07, lz);
    root.add(conn);
  }

  // Runway 02/20 (scaled play-ready 1,750m x 44m with crisp threshold markings & edge lights)
  const rwyTex = track(makeRunwayTexture());
  const rwyMat = track(new THREE.MeshStandardMaterial({ map: rwyTex, roughness: 0.88 }));
  const runway = new THREE.Mesh(track(new THREE.PlaneGeometry(AIRPORT_RUNWAY_WIDTH, AIRPORT_RUNWAY_LENGTH)), rwyMat);
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(-320, 0.1, 10);
  runway.receiveShadow = true;
  root.add(runway);
  void AIRPORT_RUNWAY_CENTER;

  // Runway edge lights (subtle white/amber beacons along length)
  const rwyLightMat = track(new THREE.MeshBasicMaterial({ color: 0xfff0c4 }));
  const rwyEdgeGeo = track(new THREE.SphereGeometry(0.42, 6, 6));
  const rwyLightInst = new THREE.InstancedMesh(rwyEdgeGeo, rwyLightMat, 60);
  const m = new THREE.Matrix4();
  let lIdx = 0;
  for (let lz = -840; lz <= 860 && lIdx < 59; lz += 60) {
    m.makeTranslation(-320 - AIRPORT_RUNWAY_WIDTH * 0.5 - 1.2, 0.55, lz);
    rwyLightInst.setMatrixAt(lIdx++, m);
    m.makeTranslation(-320 + AIRPORT_RUNWAY_WIDTH * 0.5 + 1.2, 0.55, lz);
    rwyLightInst.setMatrixAt(lIdx++, m);
  }
  rwyLightInst.count = lIdx;
  rwyLightInst.instanceMatrix.needsUpdate = true;
  root.add(rwyLightInst);

  // --- D. Four Realistic Passenger Aircraft + Aerobridges + Ground Support Vehicles ---
  const buildAircraft = (ax: number, az: number, yaw: number, tailColor: number, stripeColor: number) => {
    const ac = new THREE.Group();
    ac.position.set(ax, 0, az);
    ac.rotation.y = yaw;

    const fuseMat = track(new THREE.MeshStandardMaterial({ color: 0xf4f5f7, roughness: 0.28, metalness: 0.25 }));
    const tailMat = track(new THREE.MeshStandardMaterial({ color: tailColor, roughness: 0.35, metalness: 0.22 }));
    const stMat = track(new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.38 }));
    const engMat = track(new THREE.MeshStandardMaterial({ color: 0x454c54, roughness: 0.32, metalness: 0.72 }));

    // Fuselage tube + tapered nose & tail cones
    const fuse = new THREE.Mesh(track(new THREE.CylinderGeometry(2.15, 2.15, 34, 16)), fuseMat);
    fuse.rotation.x = Math.PI / 2;
    fuse.position.y = 4.4;
    fuse.castShadow = true;
    ac.add(fuse);
    const nose = new THREE.Mesh(track(new THREE.ConeGeometry(2.15, 5.2, 16)), fuseMat);
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 4.4, -19.6);
    ac.add(nose);
    const tailCone = new THREE.Mesh(track(new THREE.ConeGeometry(2.15, 6.8, 16)), fuseMat);
    tailCone.rotation.x = Math.PI / 2;
    tailCone.position.set(0, 4.4, 20.4);
    ac.add(tailCone);
    // Dark cockpit visor windows
    const cockpit = new THREE.Mesh(track(new THREE.BoxGeometry(2.6, 0.72, 1.8)), steelMat);
    cockpit.position.set(0, 5.3, -17.6);
    ac.add(cockpit);
    // Airline livery cheatline stripe along fuselage
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(4.4, 0.48, 30)), stMat);
    stripe.position.set(0, 4.0, 0);
    ac.add(stripe);

    // Swept main wings + winglets + dual under-wing turbofan engine pods
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(track(new THREE.BoxGeometry(16.5, 0.55, 5.2)), fuseMat);
      wing.position.set(side * 9.2, 3.65, 1.5);
      wing.rotation.y = side * -0.32;
      wing.castShadow = true;
      ac.add(wing);
      const winglet = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 2.3, 1.5)), tailMat);
      winglet.position.set(side * 16.9, 4.85, 4.1);
      winglet.rotation.z = side * -0.18;
      ac.add(winglet);
      const eng = new THREE.Mesh(track(new THREE.CylinderGeometry(1.18, 1.05, 3.9, 14)), engMat);
      eng.rotation.x = Math.PI / 2;
      eng.position.set(side * 6.2, 2.45, -0.5);
      ac.add(eng);
      // Horizontal stabilizer
      const hStab = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.34, 2.8)), fuseMat);
      hStab.position.set(side * 3.4, 4.65, 19.6);
      hStab.rotation.y = side * -0.3;
      ac.add(hStab);
    }

    // Tall vertical tail fin
    const vFin = new THREE.Mesh(track(new THREE.BoxGeometry(0.46, 6.9, 5.8)), tailMat);
    vFin.position.set(0, 8.2, 18.4);
    vFin.rotation.x = -0.28;
    vFin.castShadow = true;
    ac.add(vFin);

    // Nose & main landing gear struts
    for (const [gx, gz] of [[0, -14.2], [-3.4, 1.6], [3.4, 1.6]]) {
      const strut = new THREE.Mesh(track(new THREE.CylinderGeometry(0.22, 0.22, 2.4, 8)), engMat);
      strut.position.set(gx, 1.35, gz);
      ac.add(strut);
    }
    root.add(ac);
  };

  // 3 narrowbody passenger jets parked at terminal aerobridges + 1 on taxiway
  const standZs = [-86, -2, 82];
  const liveries: [number, number][] = [
    [0x153e90, 0x1e56c2], // Indigo-style blue
    [0xb82025, 0xce2a2f], // Crimson/red
    [0x186a5e, 0xe8a331], // Teal & gold
  ];
  standZs.forEach((sz, idx) => {
    buildAircraft(-82, sz, -Math.PI / 2, liveries[idx][0], liveries[idx][1]);
    // Jet bridge (aerobridge) connecting terminal gate to aircraft door
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(36, 3.1, 3.2)), whiteCladMat);
    bridge.position.set(-48, 4.5, sz - 6);
    bridge.castShadow = true;
    root.add(bridge);
    const bLeg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.36, 4.2, 8)), steelMat);
    bLeg.position.set(-64, 2.1, sz - 6);
    root.add(bLeg);

    // Ground support vehicles (baggage tractor tug + yellow dollies + tarmac bus + fuel tanker)
    const bus = new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 2.9, 10.2)), track(new THREE.MeshStandardMaterial({ color: 0xe8a328, roughness: 0.48 })));
    bus.position.set(-108, 1.5, sz + 18);
    root.add(bus);
    const fuelTruck = new THREE.Mesh(track(new THREE.CylinderGeometry(1.2, 1.2, 7.6, 12)), whiteCladMat);
    fuelTruck.rotation.z = Math.PI / 2;
    fuelTruck.position.set(-86, 1.55, sz - 18);
    root.add(fuelTruck);
    for (let d = 0; d < 2; d++) {
      const dolly = new THREE.Mesh(track(new THREE.BoxGeometry(2.1, 1.4, 3.2)), steelMat);
      dolly.position.set(-96 - d * 4, 0.85, sz + 12);
      root.add(dolly);
    }
  });
  // 4th aircraft holding near taxiway intersection
  buildAircraft(-228, -280, 0, 0x153e90, 0x1e56c2);

  // High-mast apron floodlight towers
  for (const fz of [-135, -45, 45, 135]) {
    const mast = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.62, 22, 8)), steelMat);
    mast.position.set(-148, 11, fz);
    root.add(mast);
    const head = new THREE.Mesh(track(new THREE.BoxGeometry(4.6, 1.0, 1.8)), whiteCladMat);
    head.position.set(-148, 22.2, fz);
    root.add(head);
  }

  // --- E. Landside Parking Plaza, Security Gatehouse & Airside Perimeter Fence ---
  const parkPadMat = track(new THREE.MeshStandardMaterial({ color: 0x4b5056, roughness: 0.92 }));
  const parkPad = new THREE.Mesh(track(new THREE.PlaneGeometry(82, 270)), parkPadMat);
  parkPad.rotation.x = -Math.PI / 2;
  parkPad.position.set(116, 0.04, 0);
  parkPad.receiveShadow = true;
  root.add(parkPad);

  // Subtle painted parking bay stripes across landside airport car park
  const bayMat = track(new THREE.MeshBasicMaterial({ color: 0xd8dce0 }));
  for (let bz = -95; bz <= 95; bz += 12) {
    const line = new THREE.Mesh(track(new THREE.PlaneGeometry(9.0, 0.22)), bayMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(106, 0.06, bz);
    root.add(line);
  }

  // Airside security perimeter fence (west & north/south boundary separating landside from runway/apron)
  const fenceMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4046, roughness: 0.72, metalness: 0.5 }));
  const fenceSpecs: [number, number, number, number][] = [
    [-34, 0, 0.6, 390], // between terminal/parking and north/south apron extensions
    [-210, -240, 350, 0.6],
    [-210, 240, 350, 0.6],
  ];
  for (const [fx, fz, fw, fd] of fenceSpecs) {
    const fence = new THREE.Mesh(track(new THREE.BoxGeometry(fw, 3.2, fd)), fenceMat);
    fence.position.set(fx, 1.6, fz);
    root.add(fence);
  }

  // Security Gatehouse near main landside approach
  const gateHouse = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 4.2, 14.2)), whiteCladMat);
  gateHouse.position.set(158, 2.1, 45);
  gateHouse.castShadow = true;
  root.add(gateHouse);

  // Tropical trees framing landside parking & approach road
  const aptTrees: [number, number, number, number][] = [];
  for (let i = 0; i < 24; i++) {
    aptTrees.push([162 + (i % 3) * 14, 0, -135 + i * 11.5, 1.25 + (i % 3) * 0.2]);
  }
  buildStationTreeCluster(g, aptTrees.map(([lx, ly, lz, sc]) => {
    const cosA = Math.cos(AIRPORT_RUNWAY_ANGLE);
    const sinA = Math.sin(AIRPORT_RUNWAY_ANGLE);
    return [AIRPORT_POS[0] + lx * cosA + lz * sinA, ly, AIRPORT_POS[1] - lx * sinA + lz * cosA, sc];
  }), textures, disposables);

  return g;
}

export function buildLandmarksGroup(
  textures: PbrTextureSet,
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): LandmarksBuildResult {
  const group = new THREE.Group();
  group.name = 'guwahati-major-landmarks';
  const colliders: LandmarkCollider[] = [];
  const emissiveNightMats: THREE.MeshStandardMaterial[] = [];

  group.add(buildKamakhyaLandmark(textures, disposables, colliders, emissiveNightMats));
  group.add(buildRailwayStationLandmark(textures, disposables, colliders, emissiveNightMats));
  group.add(buildAirportLandmark(textures, disposables, colliders, emissiveNightMats));

  return { group, colliders, emissiveNightMats };
}
