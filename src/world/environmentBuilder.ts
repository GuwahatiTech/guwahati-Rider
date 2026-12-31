import * as THREE from 'three';
import type { GuwahatiRoadNetwork } from './roadNetwork';
import { getRoadNodeElevation } from './roadNetwork';
import { createRoadSignTexture, type PbrTextureSet } from './pbrTextures';

export interface BuildingCollider {
  x: number;
  z: number;
  r: number;
}

export interface SignalMeshGroup {
  index: number;
  phase: 'A' | 'B';
  redMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  greenMat: THREE.MeshBasicMaterial;
}

export interface BuiltGuwahatiWorld {
  root: THREE.Group;
  colliders: BuildingCollider[];
  signalMeshes: SignalMeshGroup[];
  streetLightBulbMat: THREE.MeshStandardMaterial;
  commercialBuildingMat: THREE.MeshStandardMaterial;
  roadMaterials: THREE.MeshStandardMaterial[];
  riverWaterNormal: THREE.CanvasTexture | null;
  routeLineMesh: THREE.Mesh;
  routeBeacon: THREE.Mesh;
  dispose: () => void;
}

// Deterministic pseudo-random helper for repeatable Assam streetscapes
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Gently curved foliage card so alpha-cutout trees show layered 3D volume from every angle. */
function buildCurvedTreeCardGeo(w: number, h: number): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(w, h, 3, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const bow = Math.cos((x / (w * 0.5)) * Math.PI * 0.45) * 0.55 + Math.cos((y / (h * 0.5)) * Math.PI * 0.4) * 0.35;
    pos.setZ(i, bow - 0.35);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Arched pinnate palm frond starting at crown origin (0,0,0) and drooping naturally along +Z. */
function buildPalmFrondGeo(width = 1.35, length = 3.9): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(width, length, 1, 6);
  geo.translate(0, length * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const t = pos.getY(i) / length;
    const z = t * length * 0.92;
    const y = Math.sin(t * Math.PI * 0.72) * 1.18 - t * t * 0.72 - Math.abs(x) * 0.14;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gently curved slender palm trunk rising from y=0 to y=height. */
function buildCurvedPalmTrunkGeo(height = 8.4): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(0.11, 0.22, height, 7, 6);
  geo.translate(0, height * 0.5, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / height;
    const sway = Math.sin(t * Math.PI * 0.85) * 0.48;
    pos.setX(i, pos.getX(i) + sway);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildGuwahatiEnvironment(
  network: GuwahatiRoadNetwork,
  textures: PbrTextureSet,
): BuiltGuwahatiWorld {
  const root = new THREE.Group();
  const colliders: BuildingCollider[] = [];
  const signalMeshes: SignalMeshGroup[] = [];
  const disposables: { dispose: () => void }[] = [];

  // 1. Rich Assam valley terrain PBR plane subdivided to avoid single-quad depth interpolation artifacts
  const terrainGeo = new THREE.PlaneGeometry(14000, 14000, 16, 16);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    normalMap: textures.terrainNormal,
    normalScale: new THREE.Vector2(0.55, 0.55),
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = -0.08;
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // Distant layered green hills (Narakasur, Basistha, Nilachal & Meghalaya foothills)
  const hillMatNear = new THREE.MeshStandardMaterial({ color: 0x385038, roughness: 0.96, metalness: 0 });
  const hillMatFar = new THREE.MeshStandardMaterial({ color: 0x455f52, roughness: 0.98, metalness: 0 });
  const hillGeo = new THREE.ConeGeometry(1, 1, 11);
  disposables.push(hillMatNear, hillMatFar, hillGeo);
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    const isFar = i % 2 === 0;
    const dist = (isFar ? 7800 : 6200) + hash2(i, 3) * 1600;
    const hill = new THREE.Mesh(hillGeo, isFar ? hillMatFar : hillMatNear);
    const w = (isFar ? 1350 : 960) + hash2(i, 7) * 900;
    const h = (isFar ? 320 : 210) + hash2(i, 11) * 290;
    hill.scale.set(w, h, w * (0.72 + hash2(i, 5) * 0.52));
    hill.position.set(Math.cos(ang) * dist, h * 0.4, Math.sin(ang) * dist);
    hill.rotation.y = ang + hash2(i, 9);
    root.add(hill);
  }

  // Brahmaputra River along northern Guwahati riverfront with animated ripple normal map
  let riverWaterNormal: THREE.CanvasTexture | null = null;
  if (network.data.riverBank && network.data.riverBank.length >= 2) {
    const riverShape = new THREE.Shape();
    const rb = network.data.riverBank;
    riverShape.moveTo(rb[0][0] - 4500, -rb[0][1]);
    for (let i = 0; i < rb.length; i++) {
      riverShape.lineTo(rb[i][0], -rb[i][1]);
    }
    riverShape.lineTo(rb[rb.length - 1][0] + 4500, -rb[rb.length - 1][1]);
    riverShape.lineTo(rb[rb.length - 1][0] + 4500, -(rb[rb.length - 1][1] - 3200));
    riverShape.lineTo(rb[0][0] - 4500, -(rb[0][1] - 3200));
    riverShape.closePath();

    const riverGeo = new THREE.ShapeGeometry(riverShape);
    riverGeo.rotateX(-Math.PI / 2);
    // Normalize river UVs to real world meters so water ripples tile crisply
    const rPos = riverGeo.attributes.position;
    const rUv = riverGeo.attributes.uv;
    for (let i = 0; i < rPos.count; i++) {
      rUv.setXY(i, rPos.getX(i) * 0.0045, rPos.getZ(i) * 0.0045);
    }
    riverWaterNormal = textures.waterNormal;
    const riverMat = new THREE.MeshStandardMaterial({
      color: 0x26546c,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.14,
      metalness: 0.68,
      envMapIntensity: 1.45,
      side: THREE.DoubleSide,
    });
    const riverMesh = new THREE.Mesh(riverGeo, riverMat);
    riverMesh.position.y = 0.04;
    riverMesh.frustumCulled = false;
    root.add(riverMesh);
    disposables.push(riverGeo, riverMat);
  }

  // 2. Real OpenStreetMap PBR Road Ribbons + Interlocking Paver Footpaths + Flyovers + Dividers
  const matPrimary = new THREE.MeshStandardMaterial({
    map: textures.asphaltPrimary,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltPrimaryRough,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.04,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const matDualOneWay = new THREE.MeshStandardMaterial({
    map: textures.asphaltDualOneWay,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltDualOneWayRough,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.04,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const matDivided4Lane = new THREE.MeshStandardMaterial({
    map: textures.asphaltDivided4Lane,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.65, 0.65),
    roughnessMap: textures.asphaltDivided4LaneRough,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.04,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const matSecondary = new THREE.MeshStandardMaterial({
    map: textures.asphaltSecondary,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.03,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const matLocal = new THREE.MeshStandardMaterial({
    map: textures.asphaltLocal,
    normalMap: textures.asphaltNormal,
    normalScale: new THREE.Vector2(0.35, 0.35),
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const matShoulder = new THREE.MeshStandardMaterial({
    map: textures.paverAlbedo,
    normalMap: textures.paverNormal,
    normalScale: new THREE.Vector2(0.7, 0.7),
    color: 0xd8d3c8,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMaterials = [matPrimary, matDualOneWay, matDivided4Lane, matSecondary, matLocal];
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xb7b1a5, roughness: 0.88 });
  const medianKerbMat = new THREE.MeshStandardMaterial({ map: textures.medianKerb, roughness: 0.78, metalness: 0.04 });
  const dividerConcreteMat = new THREE.MeshStandardMaterial({ color: 0xb5afa3, roughness: 0.86 });
  const medianGrassMat = new THREE.MeshStandardMaterial({ color: 0x3b6a38, roughness: 0.94, metalness: 0.0 });
  const reflectorAmberMat = new THREE.MeshStandardMaterial({ color: 0xf7b928, emissive: 0xd98a10, emissiveIntensity: 0.45, roughness: 0.25 });
  const hazardCapMat = new THREE.MeshStandardMaterial({ color: 0xe6aa20, roughness: 0.65 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x85898c, roughness: 0.86 });
  disposables.push(
    matPrimary, matDualOneWay, matDivided4Lane, matSecondary, matLocal, matShoulder,
    curbMat, medianKerbMat, dividerConcreteMat, medianGrassMat, reflectorAmberMat, hazardCapMat, pierMat,
  );

  const buildBucket = (hwCategory: 'dualOneWay' | 'divided4Lane' | 'primary' | 'secondary' | 'local' | 'shoulder') => ({
    key: hwCategory,
    pos: [] as number[],
    norm: [] as number[],
    uv: [] as number[],
    idx: [] as number[],
  });

  const buckets = {
    dualOneWay: buildBucket('dualOneWay'),
    divided4Lane: buildBucket('divided4Lane'),
    primary: buildBucket('primary'),
    secondary: buildBucket('secondary'),
    local: buildBucket('local'),
    shoulder: buildBucket('shoulder'),
  };
  const curbPos: number[] = [];
  const curbIdx: number[] = [];

  const pierGeo = new THREE.CylinderGeometry(0.65, 0.8, 1, 10);
  const pierMatrices: THREE.Matrix4[] = [];
  const dividerKerbGeo = new THREE.BoxGeometry(1, 1, 1);
  const dividerCoreGeo = new THREE.BoxGeometry(1, 1, 1);
  const reflectorGeo = new THREE.BoxGeometry(0.14, 0.26, 0.14);
  const capGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const medianKerbMatrices: THREE.Matrix4[] = [];
  const medianBarrierMatrices: THREE.Matrix4[] = [];
  const medianGrassMatrices: THREE.Matrix4[] = [];
  const medianCapMatrices: THREE.Matrix4[] = [];
  const medianReflectorMatrices: THREE.Matrix4[] = [];
  disposables.push(pierGeo, dividerKerbGeo, dividerCoreGeo, reflectorGeo, capGeo);

  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpVec = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  for (let rIdx = 0; rIdx < network.roads.length; rIdx++) {
    const road = network.roads[rIdx];
    const cls = network.roadClassifications[rIdx];
    const bucketKey =
      cls.layout === 'dual_oneway'
        ? 'dualOneWay'
        : cls.layout === 'divided_4lane'
          ? 'divided4Lane'
          : road.hw === 'primary' || road.hw === 'trunk' || road.hw === 'motorway'
            ? 'primary'
            : road.hw === 'secondary' || road.hw === 'tertiary' || road.hw.endsWith('_link')
              ? 'secondary'
              : 'local';
    const b = buckets[bucketKey];
    const sh = buckets.shoulder;
    const hw = cls.effectiveWidth * 0.5;
    const isBridge = cls.isBridge;
    const addShoulder = !isBridge && bucketKey !== 'local';
    // On dual_oneway carriageways keep paver footpath ONLY on outer left (-rx) side so pavers never cover the median!
    const rightShoulderPad = cls.layout === 'dual_oneway' ? 0.0 : 2.4;

    const cum: number[] = [0];
    let total = 0;
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = network.nodes[road.n[i]];
      const [bx, bz] = network.nodes[road.n[i + 1]];
      total += Math.hypot(bx - ax, bz - az);
      cum.push(total);
    }
    const safeTotal = Math.max(1, total);
    const elevs = road.n.map((nid, idx) => getRoadNodeElevation(nid, road, cum[idx] / safeTotal));
    const baseLayerBias =
      bucketKey === 'dualOneWay' || bucketKey === 'divided4Lane' || bucketKey === 'primary'
        ? 0.14
        : bucketKey === 'secondary'
          ? 0.10
          : 0.06;

    let runningV = 0;
    let runningShV = 0;
    const baseVert = b.pos.length / 3;
    const shBaseVert = sh.pos.length / 3;

    for (let i = 0; i < road.n.length; i++) {
      const [cx, cz] = network.nodes[road.n[i]];
      const y = elevs[i] + baseLayerBias;
      let tx = 0;
      let tz = -1;
      if (i === 0) {
        const [nx, nz] = network.nodes[road.n[1]];
        tx = nx - cx;
        tz = nz - cz;
      } else if (i === road.n.length - 1) {
        const [px, pz] = network.nodes[road.n[i - 1]];
        tx = cx - px;
        tz = cz - pz;
      } else {
        const [px, pz] = network.nodes[road.n[i - 1]];
        const [nx, nz] = network.nodes[road.n[i + 1]];
        tx = nx - px;
        tz = nz - pz;
      }
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const rx = -tz;
      const rz = tx;

      if (i > 0) {
        const [px, pz] = network.nodes[road.n[i - 1]];
        const segD = Math.hypot(cx - px, cz - pz);
        runningV += segD / 14;
        runningShV += segD / 4.2;
      }

      b.pos.push(cx - rx * hw, y, cz - rz * hw);
      b.pos.push(cx + rx * hw, y, cz + rz * hw);
      b.norm.push(0, 1, 0, 0, 1, 0);
      b.uv.push(0, runningV, 1, runningV);

      if (i > 0) {
        const v0 = baseVert + (i - 1) * 2;
        b.idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }

      if (addShoulder) {
        const shL = hw + 2.4;
        const shR = hw + rightShoulderPad;
        const sy = Math.max(0.02, y - 0.032);
        sh.pos.push(cx - rx * shL, sy, cz - rz * shL);
        sh.pos.push(cx + rx * shR, sy, cz + rz * shR);
        sh.norm.push(0, 1, 0, 0, 1, 0);
        sh.uv.push(0, runningShV, (shL + shR) / 4.2, runningShV);
        if (i > 0) {
          const s0 = shBaseVert + (i - 1) * 2;
          sh.idx.push(s0, s0 + 1, s0 + 2, s0 + 1, s0 + 3, s0 + 2);
        }
      }

      if (isBridge && i > 0) {
        const [px, pz] = network.nodes[road.n[i - 1]];
        const py = elevs[i - 1] + baseLayerBias;
        const sideW = hw + 0.16;
        const railH = 0.94;
        const cBase = curbPos.length / 3;
        curbPos.push(
          px - rx * sideW, py, pz - rz * sideW,
          cx - rx * sideW, y, cz - rz * sideW,
          px - rx * sideW, py + railH, pz - rz * sideW,
          cx - rx * sideW, y + railH, cz - rz * sideW,
          px + rx * sideW, py, pz + rz * sideW,
          cx + rx * sideW, y, cz + rz * sideW,
          px + rx * sideW, py + railH, pz + rz * sideW,
          cx + rx * sideW, y + railH, cz + rz * sideW,
        );
        // Solid concrete underside bridge soffit slab so road lane stripes never appear upside-down underneath flyovers
        const uBase = curbPos.length / 3;
        curbPos.push(
          px - rx * sideW, py - 0.24, pz - rz * sideW,
          px + rx * sideW, py - 0.24, pz + rz * sideW,
          cx - rx * sideW, y - 0.24, cz - rz * sideW,
          cx + rx * sideW, y - 0.24, cz + rz * sideW,
        );
        curbIdx.push(
          cBase, cBase + 1, cBase + 2, cBase + 2, cBase + 1, cBase + 3,
          cBase, cBase + 2, cBase + 1, cBase + 2, cBase + 3, cBase + 1,
          cBase + 4, cBase + 5, cBase + 6, cBase + 6, cBase + 5, cBase + 7,
          cBase + 4, cBase + 6, cBase + 5, cBase + 6, cBase + 7, cBase + 5,
          uBase, uBase + 1, uBase + 2, uBase + 1, uBase + 3, uBase + 2,
          uBase, uBase + 2, uBase + 1, uBase + 2, uBase + 3, uBase + 1,
        );

        if (y > 2.2) {
          tmpVec.set(cx, y * 0.5, cz);
          tmpQuat.identity();
          tmpScale.set(1, y, 1);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          pierMatrices.push(tmpMat.clone());
        }
      }
    }
  }

  for (const [key, mat] of [
    ['shoulder', matShoulder],
    ['local', matLocal],
    ['secondary', matSecondary],
    ['primary', matPrimary],
    ['divided4Lane', matDivided4Lane],
    ['dualOneWay', matDualOneWay],
  ] as const) {
    const b = buckets[key];
    if (!b.idx.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(b.norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
    geo.setIndex(b.idx);
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    root.add(mesh);
    disposables.push(geo);
  }

  if (curbIdx.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(curbPos, 3));
    geo.setIndex(curbIdx);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, curbMat);
    mesh.receiveShadow = true;
    root.add(mesh);
    disposables.push(geo);
  }

  if (pierMatrices.length) {
    const piers = new THREE.InstancedMesh(pierGeo, pierMat, pierMatrices.length);
    pierMatrices.forEach((m, i) => piers.setMatrixAt(i, m));
    piers.instanceMatrix.needsUpdate = true;
    piers.computeBoundingSphere();
    root.add(piers);
  }

  // Build physical Indian central road dividers from classified median segments
  for (let i = 0; i < network.medians.length; i++) {
    const m = network.medians[i];
    const mx = (m.ax + m.bx) * 0.5;
    const mz = (m.az + m.bz) * 0.5;
    const my = (m.yA + m.yB) * 0.5 + 0.14;
    const yaw = Math.atan2(m.dirX, m.dirZ);
    const pitch = -Math.atan2(m.yB - m.yA, m.len);
    const baseQ = new THREE.Quaternion().setFromAxisAngle(upAxis, yaw);
    const slopeQ = baseQ.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), pitch));

      if (m.style === 'concrete_barrier') {
      // Highway / Flyover New-Jersey concrete crash barrier + reflective amber top markers
      const bH = m.isBridge ? 0.68 : 0.72;
      tmpVec.set(mx, my + bH * 0.5 + (m.isBridge ? 0.12 : 0), mz);
      tmpScale.set(Math.min(0.68, m.width * 0.9), bH, m.len);
      tmpMat.compose(tmpVec, slopeQ, tmpScale);
      medianBarrierMatrices.push(tmpMat.clone());

      tmpVec.set(mx, my + 0.14 + (m.isBridge ? 0.08 : 0), mz);
      tmpScale.set(Math.min(0.92, m.width), 0.28, m.len);
      tmpMat.compose(tmpVec, slopeQ, tmpScale);
      medianKerbMatrices.push(tmpMat.clone());
    } else if (m.style === 'landscaped') {
      // Wide landscaped Indian arterial median: black/yellow painted kerb base + green turf top + bullnose caps
      tmpVec.set(mx, my + 0.17, mz);
      tmpScale.set(m.width, 0.34, m.len);
      tmpMat.compose(tmpVec, slopeQ, tmpScale);
      medianKerbMatrices.push(tmpMat.clone());

      tmpVec.set(mx, my + 0.36, mz);
      tmpScale.set(Math.max(0.35, m.width - 0.34), 0.08, Math.max(0.5, m.len - 0.3));
      tmpMat.compose(tmpVec, slopeQ, tmpScale);
      medianGrassMatrices.push(tmpMat.clone());
    } else {
      // Painted kerb concrete median
      tmpVec.set(mx, my + 0.19, mz);
      tmpScale.set(m.width, 0.38, m.len);
      tmpMat.compose(tmpVec, slopeQ, tmpScale);
      medianKerbMatrices.push(tmpMat.clone());

      tmpVec.set(mx, my + 0.44, mz);
      tmpScale.set(Math.max(0.28, m.width * 0.45), 0.16, m.len);
      tmpMat.compose(tmpVec, slopeQ, tmpScale);
      medianBarrierMatrices.push(tmpMat.clone());
    }

    // Bullnose painted caps where medians break at real junction openings
    if (!m.isBridge && m.len > 6.5) {
      for (const endT of [0, 1]) {
        const ex = endT === 0 ? m.ax : m.bx;
        const ez = endT === 0 ? m.az : m.bz;
        const ey = (endT === 0 ? m.yA : m.yB) + 0.14;
        tmpVec.set(ex, ey + 0.18, ez);
        tmpScale.set(m.width * 0.96, 0.36, m.width * 0.96);
        tmpMat.compose(tmpVec, baseQ, tmpScale);
        medianCapMatrices.push(tmpMat.clone());

        tmpVec.set(ex, ey + 0.52, ez);
        tmpScale.set(1.15, 1.35, 1.15);
        tmpMat.compose(tmpVec, baseQ, tmpScale);
        medianReflectorMatrices.push(tmpMat.clone());
      }
    }

    // Retro-reflective amber median markers spaced every ~16m along divider (skip underneath flyovers)
    if (!m.isBridge) {
      const refSteps = Math.max(1, Math.floor(m.len / 16));
      const refY = my + (m.style === 'concrete_barrier' ? 0.80 : m.style === 'landscaped' ? 0.48 : 0.60);
      for (let k = 0; k < refSteps; k++) {
        const rt = (k + 0.5) / refSteps;
        tmpVec.set(m.ax + (m.bx - m.ax) * rt, refY, m.az + (m.bz - m.az) * rt);
        tmpScale.set(1, 1, 1);
        tmpMat.compose(tmpVec, baseQ, tmpScale);
        medianReflectorMatrices.push(tmpMat.clone());
      }
    }
  }

  if (medianKerbMatrices.length) {
    const kerbs = new THREE.InstancedMesh(dividerKerbGeo, medianKerbMat, medianKerbMatrices.length);
    medianKerbMatrices.forEach((m, i) => kerbs.setMatrixAt(i, m));
    kerbs.instanceMatrix.needsUpdate = true;
    kerbs.computeBoundingSphere();
    root.add(kerbs);
  }
  if (medianBarrierMatrices.length) {
    const barriers = new THREE.InstancedMesh(dividerCoreGeo, dividerConcreteMat, medianBarrierMatrices.length);
    medianBarrierMatrices.forEach((m, i) => barriers.setMatrixAt(i, m));
    barriers.instanceMatrix.needsUpdate = true;
    barriers.computeBoundingSphere();
    root.add(barriers);
  }
  if (medianGrassMatrices.length) {
    const turf = new THREE.InstancedMesh(dividerCoreGeo, medianGrassMat, medianGrassMatrices.length);
    medianGrassMatrices.forEach((m, i) => turf.setMatrixAt(i, m));
    turf.instanceMatrix.needsUpdate = true;
    turf.computeBoundingSphere();
    root.add(turf);
  }
  if (medianCapMatrices.length) {
    const caps = new THREE.InstancedMesh(capGeo, hazardCapMat, medianCapMatrices.length);
    medianCapMatrices.forEach((m, i) => caps.setMatrixAt(i, m));
    caps.instanceMatrix.needsUpdate = true;
    caps.computeBoundingSphere();
    root.add(caps);
  }
  if (medianReflectorMatrices.length) {
    const refs = new THREE.InstancedMesh(reflectorGeo, reflectorAmberMat, medianReflectorMatrices.length);
    medianReflectorMatrices.forEach((m, i) => refs.setMatrixAt(i, m));
    refs.instanceMatrix.needsUpdate = true;
    refs.computeBoundingSphere();
    root.add(refs);
  }

  // 3. Multi-Archetype PBR Building Materials (Commercial, Residential Apartments, Assam House, Civic)
  const commercialMat = new THREE.MeshStandardMaterial({
    map: textures.buildingCommercial,
    normalMap: textures.buildingCommercialNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.buildingCommercialRough,
    emissive: 0xffd088,
    emissiveMap: textures.buildingCommercialEmissive,
    emissiveIntensity: 0.08,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.08,
  });
  const residentialMat = new THREE.MeshStandardMaterial({
    map: textures.buildingResidential,
    normalMap: textures.buildingResidentialNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  const assamHouseMat = new THREE.MeshStandardMaterial({
    map: textures.buildingAssamHouse,
    normalMap: textures.buildingAssamHouseNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.01,
  });
  const civicMat = new THREE.MeshStandardMaterial({
    map: textures.buildingCivic,
    normalMap: textures.buildingCivicNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.04,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.corrugatedRoof,
    normalMap: textures.corrugatedRoofNormal,
    normalScale: new THREE.Vector2(0.9, 0.9),
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.42,
  });
  const parapetMat = new THREE.MeshStandardMaterial({ color: 0xc2b9aa, roughness: 0.88 });
  const sintexMat = new THREE.MeshStandardMaterial({ color: 0x16191c, roughness: 0.46, metalness: 0.08 });
  disposables.push(commercialMat, residentialMat, assamHouseMat, civicMat, roofMat, parapetMat, sintexMat);

  // Real OpenStreetMap extruded footprints
  for (const b of network.data.buildings) {
    if (b.pts.length < 3) continue;
    const shape = new THREE.Shape();
    shape.moveTo(b.pts[0][0], -b.pts[0][1]);
    for (let i = 1; i < b.pts.length; i++) {
      shape.lineTo(b.pts[i][0], -b.pts[i][1]);
    }
    shape.closePath();
    try {
      const geo = new THREE.ExtrudeGeometry(shape, { depth: b.h, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + pos.getZ(i)) * 0.06, pos.getY(i) * 0.075);
      }
      const mat =
        b.t === 'commercial'
          ? commercialMat
          : b.t === 'civic'
            ? civicMat
            : b.h < 7.2
              ? assamHouseMat
              : residentialMat;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      root.add(mesh);
      disposables.push(geo);

      let maxR = 4;
      for (const [px, pz] of b.pts) {
        const d = Math.hypot(px - b.cx, pz - b.cz);
        if (d > maxR) maxR = d;
      }
      colliders.push({ x: b.cx, z: b.cz, r: Math.min(28, maxR * 0.82) });
    } catch {
      // Skip degenerate OSM polygons
    }
  }

  // 4. Procedural Guwahati Street-Front Architecture (3 distinct archetypes + bilingual signboards + Sintex tanks + corrugated roofs)
  //    plus Alpha-Cutout Rain Trees, Curved Assam Palms, Roadside Shrubs, and Cobra-Head Streetlights
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const parapetGeo = new THREE.BoxGeometry(1.03, 0.55, 1.03);
  const roofGeo = new THREE.ConeGeometry(0.78, 0.36, 4);
  const tankGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.35, 10);
  const signPlaneGeo = new THREE.PlaneGeometry(5.8, 1.42);

  // Curved cobra-head streetlight pole + arm + housing + lens
  const poleGeo = new THREE.CylinderGeometry(0.075, 0.12, 7.6, 8);
  const armGeo = new THREE.BoxGeometry(0.11, 0.11, 1.65);
  const fixtureGeo = new THREE.BoxGeometry(0.36, 0.14, 0.82);
  const bulbGeo = new THREE.BoxGeometry(0.28, 0.06, 0.62);

  // Alpha-cutout botanical geometries
  const trunkGeo = new THREE.CylinderGeometry(0.19, 0.34, 4.1, 8);
  const treeCardGeo = buildCurvedTreeCardGeo(6.4, 5.9);
  const palmTrunkGeo = buildCurvedPalmTrunkGeo(8.5);
  const palmFrondGeo = buildPalmFrondGeo(1.38, 3.85);
  const shrubCardGeo = new THREE.PlaneGeometry(2.6, 1.65);

  const commMatrices: THREE.Matrix4[] = [];
  const commColors: THREE.Color[] = [];
  const resMatrices: THREE.Matrix4[] = [];
  const resColors: THREE.Color[] = [];
  const assamMatrices: THREE.Matrix4[] = [];
  const assamColors: THREE.Color[] = [];
  const parapetMatrices: THREE.Matrix4[] = [];
  const roofMatrices: THREE.Matrix4[] = [];
  const roofColors: THREE.Color[] = [];
  const tankMatrices: THREE.Matrix4[] = [];
  const shopSignBuckets: THREE.Matrix4[][] = textures.shopSigns.map(() => []);

  const poleMatrices: THREE.Matrix4[] = [];
  const armMatrices: THREE.Matrix4[] = [];
  const fixtureMatrices: THREE.Matrix4[] = [];
  const bulbMatrices: THREE.Matrix4[] = [];

  const treeTrunkMatr: THREE.Matrix4[] = [];
  const treeCardMatr: THREE.Matrix4[] = [];
  const treeCardColors: THREE.Color[] = [];
  const palmTrunkMatr: THREE.Matrix4[] = [];
  const palmFrondMatr: THREE.Matrix4[] = [];
  const palmFrondColors: THREE.Color[] = [];
  const shrubMatr: THREE.Matrix4[] = [];

  const commPalette = [0xf2ece0, 0xe8dfd0, 0xd9d6ce, 0xe4d5c3, 0xd4dcdd, 0xead8c8];
  const resPalette = [0xece2d2, 0xe0d2be, 0xd8c2af, 0xcad3d2, 0xe3d1c6, 0xcbd5c2, 0xe6dac4];
  const assamPalette = [0xf2ead6, 0xe9dfc5, 0xebd9be, 0xdfe4d3];
  const cgiRoofPalette = [0xb9533f, 0x9c4534, 0x4b7454, 0x899297, 0xaa6142];
  const leafTintPalette = [0xdbe8ce, 0xc6ddb2, 0xe4eed2, 0xbad3a8, 0xd2e1c1];
  const palmTintPalette = [0xd8e8c4, 0xc2d8aa, 0xe0ecc9];

  const isClearOfRoads = (x: number, z: number, minPad: number) => {
    const m = network.findNearestRoad(x, z, 1);
    return !m || m.dist > m.road.w * 0.5 + minPad;
  };

  for (let rIdx = 0; rIdx < network.roads.length; rIdx++) {
    const road = network.roads[rIdx];
    const isBridge = road.br === 1 || road.ly > 0;
    if (isBridge) continue;
    const isMajor = road.hw === 'primary' || road.hw === 'secondary' || road.hw === 'tertiary' || road.hw === 'trunk';

    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = network.nodes[road.n[i]];
      const [bx, bz] = network.nodes[road.n[i + 1]];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 12) continue;
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      const nx = -dz;
      const nz = dx;
      const yaw = Math.atan2(dx, dz);

      const cls = network.roadClassifications[rIdx];
      const effW = cls.effectiveWidth;
      // Cobra-head streetlights along outer edges of undivided/secondary avenues (divided roads use central median poles!)
      if (isMajor && cls.layout !== 'dual_oneway' && cls.layout !== 'divided_4lane') {
        const numLights = Math.floor(segLen / 36);
        for (let k = 0; k < numLights; k++) {
          const t = (k + 0.5) / Math.max(1, numLights);
          const side = (rIdx + k) % 2 === 0 ? 1 : -1;
          const lx = ax + (bx - ax) * t + nx * side * (effW * 0.5 + 1.35);
          const lz = az + (bz - az) * t + nz * side * (effW * 0.5 + 1.35);
          const armYaw = Math.atan2(-nx * side, -nz * side);
          tmpQuat.setFromAxisAngle(upAxis, armYaw);
          tmpScale.set(1, 1, 1);

          tmpVec.set(lx, 3.8, lz);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          poleMatrices.push(tmpMat.clone());

          tmpVec.set(lx - nx * side * 0.78, 7.55, lz - nz * side * 0.78);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          armMatrices.push(tmpMat.clone());

          tmpVec.set(lx - nx * side * 1.48, 7.46, lz - nz * side * 1.48);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          fixtureMatrices.push(tmpMat.clone());

          tmpVec.set(lx - nx * side * 1.48, 7.36, lz - nz * side * 1.48);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          bulbMatrices.push(tmpMat.clone());
        }
      }

      // Buildings, signboards, water tanks, alpha-cutout trees, palms & shrubs
      const step = isMajor ? 21 : 25;
      const count = Math.min(8, Math.floor(segLen / step));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / Math.max(1, count);
        for (const side of [-1, 1]) {
          const seed = hash2(ax + k * 7.1, az + side * 19.3);
          const depth = 9 + seed * 7.5;
          const width = 9.5 + hash2(bx + k, bz + side) * 8.5;
          const offset = road.w * 0.5 + 4.9 + depth * 0.5 + seed * 2.8;
          const px = ax + (bx - ax) * t + nx * side * offset;
          const pz = az + (bz - az) * t + nz * side * offset;

          if (!isClearOfRoads(px, pz, depth * 0.48)) continue;

          if (seed < 0.66) {
            const hRand = hash2(px, pz);
            tmpQuat.setFromAxisAngle(upAxis, yaw);

            if (isMajor && seed < 0.36 && commMatrices.length < 440) {
              // Archetype 1: Commercial Guwahati mid-rise / shopfront + bilingual signboard
              const h = 10.5 + hRand * 12.5;
              tmpVec.set(px, h * 0.5, pz);
              tmpScale.set(depth, h, width);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              commMatrices.push(tmpMat.clone());
              commColors.push(new THREE.Color(commPalette[Math.floor(seed * 100) % commPalette.length]));

              tmpVec.set(px, h + 0.25, pz);
              tmpScale.set(depth, 1, width);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              parapetMatrices.push(tmpMat.clone());

              // Ground-floor bilingual Assamese + English shop signboard facing road
              const signBucketIdx = Math.floor(hRand * 100) % shopSignBuckets.length;
              if (width > 8.5 && shopSignBuckets[signBucketIdx].length < 48) {
                const faceYaw = Math.atan2(-nx * side, -nz * side);
                const sq = new THREE.Quaternion().setFromAxisAngle(upAxis, faceYaw);
                const sx = px - nx * side * (depth * 0.5 + 0.14);
                const sz = pz - nz * side * (depth * 0.5 + 0.14);
                tmpVec.set(sx, 3.65, sz);
                tmpScale.set(Math.min(1.08, width / 6.8), 1, 1);
                tmpMat.compose(tmpVec, sq, tmpScale);
                shopSignBuckets[signBucketIdx].push(tmpMat.clone());
              }

              // Rooftop Sintex water tank on half the buildings
              if (hRand > 0.45 && tankMatrices.length < 360) {
                tmpVec.set(px + dx * (width * 0.22), h + 0.92, pz + dz * (width * 0.22));
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                tankMatrices.push(tmpMat.clone());
              }
              colliders.push({ x: px, z: pz, r: Math.min(width, depth) * 0.46 });
            } else if ((hRand > 0.34 || isMajor) && resMatrices.length < 420) {
              // Archetype 2: Multi-storey Residential Apartment with balconies + rooftop Sintex tank
              const h = isMajor ? 11 + hRand * 11 : 7.8 + hRand * 8.4;
              tmpVec.set(px, h * 0.5, pz);
              tmpScale.set(depth, h, width);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              resMatrices.push(tmpMat.clone());
              resColors.push(new THREE.Color(resPalette[Math.floor(seed * 130) % resPalette.length]));

              tmpVec.set(px, h + 0.25, pz);
              tmpScale.set(depth, 1, width);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              parapetMatrices.push(tmpMat.clone());

              if (tankMatrices.length < 360) {
                tmpVec.set(px - dx * (width * 0.24), h + 0.92, pz - dz * (width * 0.24));
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                tankMatrices.push(tmpMat.clone());
              }
              colliders.push({ x: px, z: pz, r: Math.min(width, depth) * 0.46 });
            } else if (assamMatrices.length < 340) {
              // Archetype 3: Traditional Assamese house with Ikra trim + corrugated CGI hip roof
              const h = 4.5 + hRand * 2.8;
              tmpVec.set(px, h * 0.5, pz);
              tmpScale.set(depth, h, width);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              assamMatrices.push(tmpMat.clone());
              assamColors.push(new THREE.Color(assamPalette[Math.floor(seed * 110) % assamPalette.length]));

              tmpQuat.setFromAxisAngle(upAxis, yaw + Math.PI / 4);
              const roofH = 6.2;
              tmpVec.set(px, h + roofH * 0.36 * 0.5 - 0.04, pz);
              tmpScale.set(depth * 1.1, roofH, width * 1.1);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              roofMatrices.push(tmpMat.clone());
              roofColors.push(new THREE.Color(cgiRoofPalette[Math.floor(hRand * 100) % cgiRoofPalette.length]));

              colliders.push({ x: px, z: pz, r: Math.min(width, depth) * 0.46 });
            }
          } else if (seed >= 0.66 && seed < 0.87 && treeTrunkMatr.length < 780) {
            // Alpha-cutout branching Rain / Banyan Tree (3 crossed curved canopy planes)
            const s = 0.86 + hash2(px + 2, pz) * 0.44;
            const baseYaw = seed * Math.PI * 2;
            tmpQuat.setFromAxisAngle(upAxis, baseYaw);
            tmpVec.set(px, 2.05 * s, pz);
            tmpScale.set(s, s, s);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            treeTrunkMatr.push(tmpMat.clone());

            const tint = new THREE.Color(leafTintPalette[Math.floor(seed * 90) % leafTintPalette.length]);
            for (let p = 0; p < 3; p++) {
              const cardYaw = baseYaw + (p * Math.PI) / 3;
              const qTilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), p === 2 ? -0.14 : 0.08);
              tmpQuat.setFromAxisAngle(upAxis, cardYaw).multiply(qTilt);
              tmpVec.set(px, (5.15 + (p === 2 ? 0.35 : 0)) * s, pz);
              tmpScale.set(s * (0.98 + (p % 2) * 0.1), s * 0.94, s);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              treeCardMatr.push(tmpMat.clone());
              treeCardColors.push(tint);
            }
          } else if (palmTrunkMatr.length < 240) {
            // Curved Assam Areca / Coconut Palm with 8 arching pinnate frond blades
            const s = 0.84 + hash2(px, pz + 4) * 0.34;
            const baseYaw = seed * Math.PI * 2;
            tmpQuat.setFromAxisAngle(upAxis, baseYaw);
            tmpVec.set(px, 0, pz);
            tmpScale.set(s, s, s);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            palmTrunkMatr.push(tmpMat.clone());

            // Top of curved trunk sits offset by sin(PI * 0.85) * 0.48 along local +X
            const swayTop = Math.sin(Math.PI * 0.85) * 0.48 * s;
            const crownX = px + Math.cos(baseYaw) * swayTop;
            const crownZ = pz - Math.sin(baseYaw) * swayTop;
            const crownY = 8.42 * s;
            const pTint = new THREE.Color(palmTintPalette[Math.floor(seed * 77) % palmTintPalette.length]);

            for (let f = 0; f < 8; f++) {
              const fYaw = baseYaw + (f / 8) * Math.PI * 2 + (f % 2) * 0.12;
              const fPitch = f % 2 === 0 ? -0.18 : 0.12;
              tmpQuat
                .setFromAxisAngle(upAxis, fYaw)
                .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), fPitch));
              tmpVec.set(crownX, crownY, crownZ);
              tmpScale.set(s, s, s * (f % 2 === 0 ? 1.0 : 0.88));
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              palmFrondMatr.push(tmpMat.clone());
              palmFrondColors.push(pTint);
            }
          }

          // Low roadside tropical shrubs along major avenues
          if (isMajor && seed > 0.50 && seed < 0.82 && shrubMatr.length < 580) {
            const sx = ax + (bx - ax) * t + nx * side * (road.w * 0.5 + 3.15);
            const sz = az + (bz - az) * t + nz * side * (road.w * 0.5 + 3.15);
            for (let sp = 0; sp < 2; sp++) {
              tmpQuat.setFromAxisAngle(upAxis, yaw + sp * (Math.PI * 0.5));
              tmpVec.set(sx, 0.78, sz);
              tmpScale.set(1, 1, 1);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              shrubMatr.push(tmpMat.clone());
            }
          }
        }
      }
    }
  }

  // Populate landscaped median shrubs + double-arm cobra-head streetlights directly on central dividers (guaranteed budget!)
  let medianPoleCount = 0;
  for (let i = 0; i < network.medians.length; i++) {
    const m = network.medians[i];
    if (m.isBridge) continue;
    const my = (m.yA + m.yB) * 0.5 + 0.14;
    const mYaw = Math.atan2(m.dirX, m.dirZ);

    // Trimmed Assamese median hedge shrubs along landscaped medians
    if (m.style === 'landscaped' && m.len >= 9.5 && shrubMatr.length < 1600) {
      const shrubCount = Math.min(8, Math.floor(m.len / 7.5));
      for (let k = 0; k < shrubCount; k++) {
        const st = (k + 0.5) / Math.max(1, shrubCount);
        const sx = m.ax + (m.bx - m.ax) * st;
        const sz = m.az + (m.bz - m.az) * st;
        const sc = Math.min(0.72, Math.max(0.45, (m.width - 0.35) * 0.46));
        for (let sp = 0; sp < 2; sp++) {
          tmpQuat.setFromAxisAngle(upAxis, mYaw + sp * (Math.PI * 0.5));
          tmpVec.set(sx, my + 0.38 + 0.52 * sc, sz);
          tmpScale.set(sc, sc * 0.72, sc);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          shrubMatr.push(tmpMat.clone());
        }
      }
    }

    // Double-arm streetlights mounted on the central median lighting BOTH carriageways!
    if (m.placeStreetlights && medianPoleCount < 900) {
      const lCount = Math.max(1, Math.floor(m.len / 32));
      const rx = -m.dirZ;
      const rz = m.dirX;
      for (let k = 0; k < lCount; k++) {
        const lt = (k + 0.5) / lCount;
        const lx = m.ax + (m.bx - m.ax) * lt;
        const lz = m.az + (m.bz - m.az) * lt;
        tmpQuat.setFromAxisAngle(upAxis, mYaw);
        tmpScale.set(1, 1, 1);
        tmpVec.set(lx, my + 3.85, lz);
        tmpMat.compose(tmpVec, tmpQuat, tmpScale);
        poleMatrices.push(tmpMat.clone());
        medianPoleCount++;

        for (const side of [-1, 1]) {
          const armYaw = Math.atan2(rx * side, rz * side);
          tmpQuat.setFromAxisAngle(upAxis, armYaw);
          tmpVec.set(lx + rx * side * 0.85, my + 7.62, lz + rz * side * 0.85);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          armMatrices.push(tmpMat.clone());

          tmpVec.set(lx + rx * side * 1.62, my + 7.53, lz + rz * side * 1.62);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          fixtureMatrices.push(tmpMat.clone());

          tmpVec.set(lx + rx * side * 1.62, my + 7.42, lz + rz * side * 1.62);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          bulbMatrices.push(tmpMat.clone());
        }
      }
    }
  }

  // Instantiate Buildings
  const addInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: THREE.Matrix4[],
    colors?: THREE.Color[],
  ) => {
    if (!matrices.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]);
      if (colors) mesh.setColorAt(i, colors[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    root.add(mesh);
  };

  addInst(boxGeo, commercialMat, commMatrices, commColors);
  addInst(boxGeo, residentialMat, resMatrices, resColors);
  addInst(boxGeo, assamHouseMat, assamMatrices, assamColors);
  addInst(parapetGeo, parapetMat, parapetMatrices);
  addInst(roofGeo, roofMat, roofMatrices, roofColors);
  addInst(tankGeo, sintexMat, tankMatrices);

  // Bilingual Assamese + English shopfront signboards
  for (let i = 0; i < shopSignBuckets.length; i++) {
    if (!shopSignBuckets[i].length) continue;
    const sMat = new THREE.MeshStandardMaterial({
      map: textures.shopSigns[i],
      roughness: 0.45,
      metalness: 0.08,
    });
    disposables.push(sMat);
    addInst(signPlaneGeo, sMat, shopSignBuckets[i]);
  }

  // Streetlights
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x353c42, roughness: 0.52, metalness: 0.72 });
  const streetLightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffeed0,
    emissive: 0xffb85c,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  addInst(poleGeo, poleMat, poleMatrices);
  addInst(armGeo, poleMat, armMatrices);
  addInst(fixtureGeo, poleMat, fixtureMatrices);
  addInst(bulbGeo, streetLightBulbMat, bulbMatrices);

  // Alpha-cutout tropical trees, palms & shrubs
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x52402f, roughness: 0.95 });
  const leafCardMat = new THREE.MeshStandardMaterial({
    map: textures.treeLeafAlpha,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.86,
    metalness: 0.0,
  });
  const palmFrondMat = new THREE.MeshStandardMaterial({
    map: textures.palmFrondAlpha,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.02,
  });
  const shrubMat = new THREE.MeshStandardMaterial({
    map: textures.bushAlpha,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
  });

  addInst(trunkGeo, barkMat, treeTrunkMatr);
  addInst(treeCardGeo, leafCardMat, treeCardMatr, treeCardColors);
  addInst(palmTrunkGeo, barkMat, palmTrunkMatr);
  addInst(palmFrondGeo, palmFrondMat, palmFrondMatr, palmFrondColors);
  addInst(shrubCardGeo, shrubMat, shrubMatr);

  disposables.push(
    boxGeo, parapetGeo, roofGeo, tankGeo, signPlaneGeo,
    poleGeo, armGeo, fixtureGeo, bulbGeo,
    trunkGeo, treeCardGeo, palmTrunkGeo, palmFrondGeo, shrubCardGeo,
    poleMat, streetLightBulbMat, barkMat, leafCardMat, palmFrondMat, shrubMat,
  );

  // 5. Overhead Green Indian Highway Signboards (post cleanly outside sign face)
  const signGantryPostGeo = new THREE.CylinderGeometry(0.14, 0.16, 7.2, 8);
  const signArmGeo = new THREE.BoxGeometry(6.8, 0.18, 0.18);
  const signBoardGeo = new THREE.BoxGeometry(6.6, 2.05, 0.14);
  disposables.push(signGantryPostGeo, signArmGeo, signBoardGeo);

  for (const lm of network.landmarks) {
    const match = network.findNearestRoad(lm.x, lm.z, 2);
    if (!match) continue;
    const grp = new THREE.Group();
    const yaw = Math.atan2(-match.dirX, -match.dirZ);
    const sideX = match.dirZ;
    const sideZ = -match.dirX;
    const edgeOffset = match.road.w * 0.5 + 1.4;
    grp.position.set(match.x + sideX * edgeOffset, 0, match.z + sideZ * edgeOffset);
    grp.rotation.y = yaw;

    const post = new THREE.Mesh(signGantryPostGeo, poleMat);
    post.position.set(0.25, 3.6, 0);
    grp.add(post);

    const arm = new THREE.Mesh(signArmGeo, poleMat);
    arm.position.set(-3.15, 7.05, 0);
    grp.add(arm);

    const signTex = createRoadSignTexture(lm.name, `${lm.area} · Guwahati`);
    disposables.push(signTex);
    const boardMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
    disposables.push(boardMat);
    const board = new THREE.Mesh(signBoardGeo, [poleMat, poleMat, poleMat, poleMat, boardMat, boardMat]);
    board.position.set(-3.2, 5.95, 0);
    grp.add(board);
    root.add(grp);
  }

  // 6. Detailed Bus Stop Shelters & Petrol Pumps from Real OSM POIs
  const shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0x1b5c46, roughness: 0.42, metalness: 0.35 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x6b4d32, roughness: 0.85 });
  const pumpAccentMat = new THREE.MeshStandardMaterial({ color: 0xd96124, roughness: 0.36, metalness: 0.25 });
  const pumpWhiteMat = new THREE.MeshStandardMaterial({ color: 0xeae6de, roughness: 0.4 });
  const shelterRoofGeo = new THREE.BoxGeometry(2.3, 0.16, 4.8);
  const shelterBackGeo = new THREE.BoxGeometry(0.14, 2.5, 4.6);
  const shelterPostGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8);
  const shelterBenchGeo = new THREE.BoxGeometry(0.55, 0.1, 3.4);
  const pumpCanopyGeo = new THREE.BoxGeometry(8.8, 0.48, 11.4);
  const pumpFasciaGeo = new THREE.BoxGeometry(9.0, 0.72, 11.6);
  const pumpColGeo = new THREE.BoxGeometry(0.46, 4.6, 0.46);
  const pumpIslandGeo = new THREE.BoxGeometry(1.1, 0.22, 5.6);
  const pumpUnitGeo = new THREE.BoxGeometry(0.68, 1.45, 0.72);
  disposables.push(
    shelterRoofMat, benchMat, pumpAccentMat, pumpWhiteMat,
    shelterRoofGeo, shelterBackGeo, shelterPostGeo, shelterBenchGeo,
    pumpCanopyGeo, pumpFasciaGeo, pumpColGeo, pumpIslandGeo, pumpUnitGeo,
  );

  for (const poi of network.data.pois) {
    const match = network.findNearestRoad(poi.x, poi.z, 1);
    if (!match) continue;
    const sideX = match.dirZ;
    const sideZ = -match.dirX;
    if (poi.kind === 'bus_stop') {
      const grp = new THREE.Group();
      grp.position.set(match.x + sideX * (match.road.w * 0.5 + 2.3), 0, match.z + sideZ * (match.road.w * 0.5 + 2.3));
      grp.rotation.y = Math.atan2(-match.dirX, -match.dirZ);
      const roof = new THREE.Mesh(shelterRoofGeo, shelterRoofMat);
      roof.position.y = 2.54;
      grp.add(roof);
      const back = new THREE.Mesh(shelterBackGeo, curbMat);
      back.position.set(1.0, 1.25, 0);
      grp.add(back);
      const bench = new THREE.Mesh(shelterBenchGeo, benchMat);
      bench.position.set(0.55, 0.5, 0);
      grp.add(bench);
      for (const pz of [-2.05, 2.05]) {
        const frontPost = new THREE.Mesh(shelterPostGeo, poleMat);
        frontPost.position.set(-0.96, 1.25, pz);
        grp.add(frontPost);
      }
      root.add(grp);
    } else if (poi.kind === 'fuel') {
      const grp = new THREE.Group();
      grp.position.set(match.x - sideX * (match.road.w * 0.5 + 8.8), 0, match.z - sideZ * (match.road.w * 0.5 + 8.8));
      grp.rotation.y = Math.atan2(-match.dirX, -match.dirZ);
      const canopy = new THREE.Mesh(pumpCanopyGeo, pumpWhiteMat);
      canopy.position.y = 4.6;
      grp.add(canopy);
      const fascia = new THREE.Mesh(pumpFasciaGeo, pumpAccentMat);
      fascia.position.y = 4.92;
      grp.add(fascia);
      for (const [px, pz] of [[-3.4, -4.0], [3.4, -4.0], [-3.4, 4.0], [3.4, 4.0]]) {
        const col = new THREE.Mesh(pumpColGeo, poleMat);
        col.position.set(px, 2.3, pz);
        grp.add(col);
      }
      for (const ix of [-1.45, 1.45]) {
        const island = new THREE.Mesh(pumpIslandGeo, curbMat);
        island.position.set(ix, 0.11, 0);
        grp.add(island);
        for (const pz of [-1.6, 1.6]) {
          const unit = new THREE.Mesh(pumpUnitGeo, pumpAccentMat);
          unit.position.set(ix, 0.94, pz);
          grp.add(unit);
        }
      }
      root.add(grp);
    }
  }

  // 7. Two-Phase Traffic Signal Poles + Zebra Crossings at Real OSM Intersections
  const signals = network.getSignals();
  const sigPoleGeo = new THREE.CylinderGeometry(0.09, 0.11, 5.4, 8);
  const sigBoxGeo = new THREE.BoxGeometry(0.48, 1.38, 0.36);
  const sigBulbGeo = new THREE.SphereGeometry(0.135, 10, 10);
  const zebraGeo = new THREE.PlaneGeometry(0.56, 3.2);
  zebraGeo.rotateX(-Math.PI / 2);
  const zebraMat = new THREE.MeshStandardMaterial({
    color: 0xf1ede4,
    roughness: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
  });
  disposables.push(sigPoleGeo, sigBoxGeo, sigBulbGeo, zebraGeo, zebraMat);
  const zebraMatrices: THREE.Matrix4[] = [];

  const addSignalPole = (idx: number, phase: 'A' | 'B', sx: number, sz: number, rotY: number) => {
    const grp = new THREE.Group();
    grp.position.set(sx, 0, sz);
    grp.rotation.y = rotY;

    const pole = new THREE.Mesh(sigPoleGeo, poleMat);
    pole.position.y = 2.7;
    grp.add(pole);

    const box = new THREE.Mesh(sigBoxGeo, poleMat);
    box.position.set(0, 4.6, 0);
    grp.add(box);

    const redMat = new THREE.MeshBasicMaterial({ color: 0x3a1010 });
    const amberMat = new THREE.MeshBasicMaterial({ color: 0x3d2a08 });
    const greenMat = new THREE.MeshBasicMaterial({ color: 0x0f3b22 });
    const red = new THREE.Mesh(sigBulbGeo, redMat);
    red.position.set(0, 4.98, 0.17);
    const amber = new THREE.Mesh(sigBulbGeo, amberMat);
    amber.position.set(0, 4.6, 0.17);
    const green = new THREE.Mesh(sigBulbGeo, greenMat);
    green.position.set(0, 4.22, 0.17);
    grp.add(red, amber, green);
    root.add(grp);

    signalMeshes.push({ index: idx, phase, redMat, amberMat, greenMat });
    disposables.push(redMat, amberMat, greenMat);
  };

  for (let i = 0; i < signals.length; i++) {
    const s = signals[i];
    const m = network.findNearestRoad(s.x, s.z, 1);
    const roadW = m ? m.road.w : 9.6;
    const halfW = roadW * 0.5 + 1.2;
    const axX = s.axisX;
    const axZ = s.axisZ;
    const sideX = axZ;
    const sideZ = -axX;
    addSignalPole(i, 'A', s.x + sideX * halfW - axX * 4.2, s.z + sideZ * halfW - axZ * 4.2, Math.atan2(-axX, -axZ));
    addSignalPole(i, 'B', s.x - sideX * halfW + axX * 4.2, s.z - sideZ * halfW + axZ * 4.2, Math.atan2(-sideX, -sideZ));

    // Crisp zebra crossing stripes across approach lane
    const zYaw = Math.atan2(axX, axZ);
    tmpQuat.setFromAxisAngle(upAxis, zYaw);
    tmpScale.set(1, 1, 1);
    const stripeCount = Math.max(4, Math.floor((roadW - 1.4) / 1.15));
    for (let st = 0; st < stripeCount; st++) {
      const off = (st - (stripeCount - 1) * 0.5) * 1.1;
      tmpVec.set(s.x + sideX * off - axX * 3.8, 0.165, s.z + sideZ * off - axZ * 3.8);
      tmpMat.compose(tmpVec, tmpQuat, tmpScale);
      zebraMatrices.push(tmpMat.clone());
    }
  }
  addInst(zebraGeo, zebraMat, zebraMatrices);

  // 8. Active GPS Route 3D Ribbon Mesh
  const routeGeo = new THREE.BufferGeometry();
  routeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  const routeMat = new THREE.MeshBasicMaterial({
    color: 0xf0aa3c,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  const routeLineMesh = new THREE.Mesh(routeGeo, routeMat);
  routeLineMesh.frustumCulled = false;
  routeLineMesh.visible = false;
  root.add(routeLineMesh);

  const beaconGeo = new THREE.CylinderGeometry(2.6, 2.6, 26, 16, 1, true);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0xe8a33d,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const routeBeacon = new THREE.Mesh(beaconGeo, beaconMat);
  routeBeacon.visible = false;
  root.add(routeBeacon);
  disposables.push(routeGeo, routeMat, beaconGeo, beaconMat);

  return {
    root,
    colliders,
    signalMeshes,
    streetLightBulbMat,
    commercialBuildingMat: commercialMat,
    roadMaterials,
    riverWaterNormal,
    routeLineMesh,
    routeBeacon,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
