import * as THREE from 'three';
import type { GuwahatiRoadNetwork } from './roadNetwork';
import { getRoadNodeElevation } from './roadNetwork';
import { createRoadSignTexture, type PbrTextureSet } from './pbrTextures';
import { isInsideLandmarkExclusion } from './landmarkExtension';
import { getGuwahatiTerrainElevation, isInsideAnyWater } from './geographyData';
import { buildLandmarksGroup } from './landmarksBuilder';
import { buildHydrologyTerrainGroup, type HydrologyTerrainController } from './hydrologyTerrainBuilder';
import {
  RoadClearanceIndex,
  getPolygonRadius,
  type BuildingAuditEntry,
  type BuildingColliderShape,
  type BuildingValidationReport,
} from './buildingPlacement';

export type BuildingCollider = BuildingColliderShape;

export interface SignalMeshGroup {
  index: number;
  phase: 'A' | 'B';
  redMat: THREE.MeshBasicMaterial;
  amberMat: THREE.MeshBasicMaterial;
  greenMat: THREE.MeshBasicMaterial;
}

export interface VegetationInstanceEntry {
  mesh: THREE.InstancedMesh;
  maxCount: number;
}

export interface BuiltGuwahatiWorld {
  root: THREE.Group;
  colliders: BuildingCollider[];
  signalMeshes: SignalMeshGroup[];
  streetLightBulbMat: THREE.MeshStandardMaterial;
  streetLightPoolMat: THREE.MeshBasicMaterial;
  commercialBuildingMat: THREE.MeshStandardMaterial;
  buildingEmissiveMats: THREE.MeshStandardMaterial[];
  roadMaterials: THREE.MeshStandardMaterial[];
  roadDryRoughMaps: (THREE.CanvasTexture | null)[];
  aoStripMeshes: THREE.InstancedMesh[];
  vegetationEntries: VegetationInstanceEntry[];
  windUniform: { value: number };
  riverWaterNormal: THREE.CanvasTexture | null;
  hydrology: HydrologyTerrainController;
  routeLineMesh: THREE.Mesh;
  routeBeacon: THREE.Mesh;
  validationReport: BuildingValidationReport;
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
  const roadClearance = new RoadClearanceIndex(network);
  const auditIssues: BuildingAuditEntry[] = [];
  let osmKeptDirect = 0;
  let osmShifted = 0;
  let osmExcluded = 0;
  let proceduralExcluded = 0;
  let poiExcluded = 0;

  // 1. Real Guwahati Geography: Multi-range Hills, Brahmaputra, Bharalu, Basistha, Deepor Beel,
  //    Umananda Island, Saraighat Rail-cum-Road Bridge & Fancy Bazaar <-> North Guwahati Ferry
  const hydrology = buildHydrologyTerrainGroup(
    network,
    textures,
    disposables as (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
  );
  root.add(hydrology.group);
  for (const c of hydrology.colliders) colliders.push({ kind: 'circle', x: c.x, z: c.z, r: c.r });
  const riverWaterNormal: THREE.CanvasTexture | null = textures.waterNormal;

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
    normalScale: new THREE.Vector2(0.85, 0.85),
    color: 0xb7b1a6,
    roughness: 0.94,
    metalness: 0.01,
    side: THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMaterials = [matPrimary, matDualOneWay, matDivided4Lane, matSecondary, matLocal];
  const roadDryRoughMaps: (THREE.CanvasTexture | null)[] = [
    textures.asphaltPrimaryRough,
    textures.asphaltDualOneWayRough,
    textures.asphaltDivided4LaneRough,
    null,
    null,
  ];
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
  const pierCapGeo = new THREE.BoxGeometry(5.8, 0.85, 1.85);
  const pierMatrices: THREE.Matrix4[] = [];
  const pierCapMatrices: THREE.Matrix4[] = [];
  const dividerKerbGeo = new THREE.BoxGeometry(1, 1, 1);
  const dividerCoreGeo = new THREE.BoxGeometry(1, 1, 1);
  const reflectorGeo = new THREE.BoxGeometry(0.14, 0.26, 0.14);
  const capGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  const medianKerbMatrices: THREE.Matrix4[] = [];
  const medianBarrierMatrices: THREE.Matrix4[] = [];
  const medianGrassMatrices: THREE.Matrix4[] = [];
  const medianCapMatrices: THREE.Matrix4[] = [];
  const medianReflectorMatrices: THREE.Matrix4[] = [];
  disposables.push(pierGeo, pierCapGeo, dividerKerbGeo, dividerCoreGeo, reflectorGeo, capGeo);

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
    const baseLayerBias = network.getRoadSurfaceBias(rIdx);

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

      const isHillGuardrail = !isBridge && /Kamakhya Temple Road/i.test(road.name) && y > 2.2;
      if ((isBridge || isHillGuardrail) && i > 0) {
        const [px, pz] = network.nodes[road.n[i - 1]];
        const py = elevs[i - 1] + baseLayerBias;
        const sideW = hw + 0.16;
        const railH = isBridge ? 0.94 : 0.72;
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

        // Skip generic flyover piers under Saraighat Bridge (it has its own massive concrete river piers + cutwaters + lower rail deck)
        if (y > 2.2 && !/Saraighat Bridge/i.test(road.name)) {
          const hitsGroundLane = network.segments.some((gs) => {
            const gr = network.roads[gs.roadIndex];
            if (!gr || gr.br === 1 || gr.ly > 0) return false;
            const sdx = gs.bx - gs.ax;
            const sdz = gs.bz - gs.az;
            const t = Math.max(0, Math.min(1, ((cx - gs.ax) * sdx + (cz - gs.az) * sdz) / (sdx * sdx + sdz * sdz || 1)));
            return Math.hypot(cx - (gs.ax + sdx * t), cz - (gs.az + sdz * t)) < gs.halfWidth + 0.9;
          });
          if (!hitsGroundLane) {
            tmpVec.set(cx, y * 0.5, cz);
            tmpQuat.identity();
            tmpScale.set(1, y, 1);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            pierMatrices.push(tmpMat.clone());
          }

          // Structural concrete pier cap crosshead under flyover soffit slab
          tmpVec.set(cx, y - 0.58, cz);
          tmpQuat.setFromAxisAngle(upAxis, Math.atan2(tx, tz));
          tmpScale.set(Math.min(1.5, Math.max(0.85, (hw * 1.4) / 5.8)), 1, 1);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          pierCapMatrices.push(tmpMat.clone());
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
  if (pierCapMatrices.length) {
    const pierCaps = new THREE.InstancedMesh(pierCapGeo, curbMat, pierCapMatrices.length);
    pierCapMatrices.forEach((m, i) => pierCaps.setMatrixAt(i, m));
    pierCaps.instanceMatrix.needsUpdate = true;
    pierCaps.computeBoundingSphere();
    root.add(pierCaps);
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
    roughnessMap: textures.buildingResidentialRough,
    emissive: 0xffd28c,
    emissiveMap: textures.buildingResidentialEmissive,
    emissiveIntensity: 0.06,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.03,
  });
  const assamHouseMat = new THREE.MeshStandardMaterial({
    map: textures.buildingAssamHouse,
    normalMap: textures.buildingAssamHouseNormal,
    normalScale: new THREE.Vector2(0.75, 0.75),
    emissive: 0xffc773,
    emissiveMap: textures.buildingAssamHouseEmissive,
    emissiveIntensity: 0.06,
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.01,
  });
  const civicMat = new THREE.MeshStandardMaterial({
    map: textures.buildingCivic,
    normalMap: textures.buildingCivicNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    emissive: 0xdce8ff,
    emissiveMap: textures.buildingCivicEmissive,
    emissiveIntensity: 0.05,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.04,
  });
  const buildingEmissiveMats = [commercialMat, residentialMat, assamHouseMat, civicMat];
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
  const awningMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.05 });
  const aoStripMat = new THREE.MeshBasicMaterial({
    color: 0x090b0c,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  disposables.push(
    commercialMat, residentialMat, assamHouseMat, civicMat, roofMat,
    parapetMat, sintexMat, awningMat, aoStripMat,
  );

  // Real OpenStreetMap extruded footprints (validated against ALL roads, divided 2+2 carriageways, flyovers, bridges, water & restricted zones)
  for (let bIdx = 0; bIdx < network.data.buildings.length; bIdx++) {
    const b = network.data.buildings[bIdx];
    if (b.pts.length < 3) continue;
    const bId = `osm-bldg-${bIdx}`;
    const res = roadClearance.resolveOsmPolygon(b.pts, b.cx, b.cz, 1.6, 9.0);
    if (res.status === 'excluded') {
      osmExcluded++;
      auditIssues.push({
        id: bId,
        source: 'osm',
        roadName: res.hit.roadName || 'environment',
        penetration: Number(res.hit.penetration.toFixed(2)),
        action: 'excluded',
        detail: res.reason,
      });
      continue;
    }
    if (res.status === 'shifted') {
      osmShifted++;
      auditIssues.push({
        id: bId,
        source: 'osm',
        roadName: res.hit.roadName,
        penetration: Number(res.hit.penetration.toFixed(2)),
        action: 'shifted',
        detail: `shifted_${res.shiftDist.toFixed(1)}m`,
      });
    } else {
      osmKeptDirect++;
    }

    const shape = new THREE.Shape();
    shape.moveTo(res.pts[0][0], -res.pts[0][1]);
    for (let i = 1; i < res.pts.length; i++) {
      shape.lineTo(res.pts[i][0], -res.pts[i][1]);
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
      const baseY = roadClearance.getGroundedBaseY(res.pts, res.cx, res.cz);
      if (baseY !== 0) mesh.position.y = baseY;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      root.add(mesh);
      disposables.push(geo);

      const polyR = getPolygonRadius(res.cx, res.cz, res.pts);
      colliders.push({
        kind: 'polygon',
        id: bId,
        x: res.cx,
        z: res.cz,
        r: polyR,
        pts: res.pts,
        minY: baseY,
        topY: baseY + b.h,
      });
    } catch {
      // Skip degenerate OSM polygons
    }
  }

  // 4. Procedural Guwahati Street-Front Architecture (3 distinct archetypes + bilingual signboards + Sintex tanks + corrugated roofs)
  //    plus Alpha-Cutout Rain Trees, Curved Assam Palms, Roadside Shrubs, and Cobra-Head Streetlights
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const parapetGeo = new THREE.BoxGeometry(1.03, 0.55, 1.03);
  const roofGeo = new THREE.ConeGeometry(0.78, 0.36, 4);
  roofGeo.rotateY(Math.PI / 4);
  const tankGeo = new THREE.CylinderGeometry(0.62, 0.62, 1.35, 10);
  const tankStandGeo = new THREE.BoxGeometry(1.15, 0.7, 1.15);
  const mumtyGeo = new THREE.BoxGeometry(2.8, 2.55, 2.6);
  const awningGeo = new THREE.BoxGeometry(1.45, 0.14, 1);
  const balconySlabGeo = new THREE.BoxGeometry(0.9, 0.22, 1);
  const aoStripGeo = new THREE.PlaneGeometry(1, 1);
  aoStripGeo.rotateX(-Math.PI / 2);
  const signPlaneGeo = new THREE.PlaneGeometry(5.8, 1.42);
  const drainGrateGeo = new THREE.PlaneGeometry(0.75, 1.05);
  drainGrateGeo.rotateX(-Math.PI / 2);

  // Curved cobra-head streetlight pole + arm + housing + lens + ground light pool
  const poleGeo = new THREE.CylinderGeometry(0.075, 0.12, 7.6, 8);
  const armGeo = new THREE.BoxGeometry(0.11, 0.11, 1.65);
  const fixtureGeo = new THREE.BoxGeometry(0.36, 0.14, 0.82);
  const bulbGeo = new THREE.BoxGeometry(0.28, 0.06, 0.62);
  const lightPoolGeo = new THREE.CircleGeometry(4.4, 20);
  lightPoolGeo.rotateX(-Math.PI / 2);

  // Alpha-cutout botanical geometries
  const trunkGeo = new THREE.CylinderGeometry(0.19, 0.34, 4.1, 8);
  const treeCardGeo = buildCurvedTreeCardGeo(6.4, 5.9);
  const palmTrunkGeo = buildCurvedPalmTrunkGeo(8.5);
  const palmFrondGeo = buildPalmFrondGeo(1.38, 3.85);
  const bambooCardGeo = new THREE.PlaneGeometry(3.4, 8.8);
  bambooCardGeo.translate(0, 4.4, 0);
  const grassCardGeo = new THREE.PlaneGeometry(1.25, 0.82);
  grassCardGeo.translate(0, 0.41, 0);
  const shrubCardGeo = new THREE.PlaneGeometry(2.6, 1.65);

  // Pedestrians, tea stalls, and parked scooters/bikes
  const pedTorsoGeo = new THREE.CylinderGeometry(0.19, 0.23, 0.72, 7);
  const pedHeadGeo = new THREE.SphereGeometry(0.14, 7, 6);
  const pedLegGeo = new THREE.CylinderGeometry(0.14, 0.12, 0.78, 6);
  const stallBodyGeo = new THREE.BoxGeometry(2.6, 1.05, 1.5);
  const stallRoofGeo = new THREE.BoxGeometry(3.2, 0.12, 2.3);
  const parkedBikeGeo = new THREE.BoxGeometry(0.56, 0.92, 1.72);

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
  const tankStandMatrices: THREE.Matrix4[] = [];
  const mumtyMatrices: THREE.Matrix4[] = [];
  const awningMatrices: THREE.Matrix4[] = [];
  const awningColors: THREE.Color[] = [];
  const balconyMatrices: THREE.Matrix4[] = [];
  const aoStripMatrices: THREE.Matrix4[] = [];
  const drainGrateMatrices: THREE.Matrix4[] = [];
  const shopSignBuckets: THREE.Matrix4[][] = textures.shopSigns.map(() => []);

  const poleMatrices: THREE.Matrix4[] = [];
  const armMatrices: THREE.Matrix4[] = [];
  const fixtureMatrices: THREE.Matrix4[] = [];
  const bulbMatrices: THREE.Matrix4[] = [];
  const lightPoolMatrices: THREE.Matrix4[] = [];

  const treeTrunkMatr: THREE.Matrix4[] = [];
  const treeCardMatr: THREE.Matrix4[] = [];
  const treeCardColors: THREE.Color[] = [];
  const palmTrunkMatr: THREE.Matrix4[] = [];
  const palmFrondMatr: THREE.Matrix4[] = [];
  const palmFrondColors: THREE.Color[] = [];
  const bambooMatr: THREE.Matrix4[] = [];
  const bambooColors: THREE.Color[] = [];
  const grassMatr: THREE.Matrix4[] = [];
  const shrubMatr: THREE.Matrix4[] = [];

  const pedTorsoMatr: THREE.Matrix4[] = [];
  const pedTorsoColors: THREE.Color[] = [];
  const pedHeadMatr: THREE.Matrix4[] = [];
  const pedLegMatr: THREE.Matrix4[] = [];
  const stallBodyMatr: THREE.Matrix4[] = [];
  const stallRoofMatr: THREE.Matrix4[] = [];
  const stallRoofColors: THREE.Color[] = [];
  const parkedBikeMatr: THREE.Matrix4[] = [];
  const parkedBikeColors: THREE.Color[] = [];

  const commPalette = [0xf2ece0, 0xe8dfd0, 0xd9d6ce, 0xe4d5c3, 0xd4dcdd, 0xead8c8];
  const resPalette = [0xece2d2, 0xe0d2be, 0xd8c2af, 0xcad3d2, 0xe3d1c6, 0xcbd5c2, 0xe6dac4];
  const assamPalette = [0xf2ead6, 0xe9dfc5, 0xebd9be, 0xdfe4d3];
  const cgiRoofPalette = [0xb9533f, 0x9c4534, 0x4b7454, 0x899297, 0xaa6142];
  const awningPalette = [0x1c5947, 0x7c2724, 0x1e4268, 0xb86f22, 0x4e3529, 0x2c6375];
  const pedShirtPalette = [0xd64a38, 0x2b6cb0, 0xe8a33d, 0xf2eee6, 0x2d8560, 0x8c3b68, 0x3b444e, 0xd47d2a];
  const leafTintPalette = [0xdbe8ce, 0xc6ddb2, 0xe4eed2, 0xbad3a8, 0xd2e1c1];
  const palmTintPalette = [0xd8e8c4, 0xc2d8aa, 0xe0ecc9];
  const bambooTintPalette = [0xd8e6bd, 0xc2d89a, 0xe6f0cc];

  const isClearOfRoads = (x: number, z: number, minPad: number) => {
    if (isInsideLandmarkExclusion(x, z, 10)) return false;
    if (isInsideAnyWater(x, z, 10)) return false;
    if (getGuwahatiTerrainElevation(x, z) > 1.8) return false;
    return !roadClearance.checkPoint(x, z, minPad).overlaps;
  };
  const isBoxClearOfRoads = (x: number, z: number, yaw: number, halfX: number, halfZ: number, setbackPad: number) => {
    if (isInsideLandmarkExclusion(x, z, Math.max(halfX, halfZ) + 4)) return false;
    if (isInsideAnyWater(x, z, Math.max(halfX, halfZ) + 2)) return false;
    if (getGuwahatiTerrainElevation(x, z) > 1.8) return false;
    return !roadClearance.checkObb(x, z, yaw, halfX, halfZ, setbackPad).overlaps;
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

          if (lightPoolMatrices.length < 1800) {
            tmpVec.set(lx - nx * side * 2.1, 0.175, lz - nz * side * 2.1);
            tmpQuat.identity();
            tmpScale.set(1, 1, 1);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            lightPoolMatrices.push(tmpMat.clone());
          }
        }
      }

      // Cast-iron stormwater drainage grates near outer kerb on major roads
      if (isMajor && segLen > 24 && drainGrateMatrices.length < 480) {
        const dt = 0.5;
        const gx = ax + (bx - ax) * dt + nx * (effW * 0.5 - 0.52);
        const gz = az + (bz - az) * dt + nz * (effW * 0.5 - 0.52);
        tmpQuat.setFromAxisAngle(upAxis, yaw);
        tmpVec.set(gx, 0.165, gz);
        tmpScale.set(1, 1, 1);
        tmpMat.compose(tmpVec, tmpQuat, tmpScale);
        drainGrateMatrices.push(tmpMat.clone());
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
          // Respect true effectiveWidth (incl. widened divided 2+2 carriageways), footpath & building setback!
          const setbackBase = isMajor ? 5.2 : 3.8;
          const offset = effW * 0.5 + setbackBase + depth * 0.5 + seed * 2.8;
          const px = ax + (bx - ax) * t + nx * side * offset;
          const pz = az + (bz - az) * t + nz * side * offset;

          const bSetback = isMajor ? 2.4 : 1.4;
          const obbHit = roadClearance.checkObb(px, pz, yaw, depth * 0.5, width * 0.5, bSetback);
          if (
            obbHit.overlaps ||
            isInsideLandmarkExclusion(px, pz, Math.max(depth, width) * 0.5 + 4) ||
            isInsideAnyWater(px, pz, Math.max(depth, width) * 0.5 + 2) ||
            getGuwahatiTerrainElevation(px, pz) > 1.8
          ) {
            if (obbHit.overlaps && seed < 0.72) {
              proceduralExcluded++;
              if (auditIssues.length < 180) {
                auditIssues.push({
                  id: `proc-r${rIdx}-s${i}-k${k}-${side}`,
                  source: 'procedural',
                  roadName: obbHit.roadName,
                  penetration: Number(obbHit.penetration.toFixed(2)),
                  action: 'excluded',
                });
              }
            }
            continue;
          }

          if (seed < 0.72) {
            const hRand = hash2(px, pz);
            tmpQuat.setFromAxisAngle(upAxis, yaw);

            if (isMajor && seed < 0.40 && commMatrices.length < 780) {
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

              // Ground-floor base AO contact shadow skirt so building sits solidly grounded
              if (aoStripMatrices.length < 1800) {
                tmpVec.set(px, 0.04, pz);
                tmpScale.set(depth + 1.8, 1, width + 1.8);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                aoStripMatrices.push(tmpMat.clone());
              }

              // Protruding ground-floor shopfront canopy / awning
              if (awningMatrices.length < 700) {
                const awX = px - nx * side * (depth * 0.5 + 0.65);
                const awZ = pz - nz * side * (depth * 0.5 + 0.65);
                const awQ = new THREE.Quaternion().setFromAxisAngle(upAxis, yaw).multiply(
                  new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), side * 0.22),
                );
                tmpVec.set(awX, 2.95, awZ);
                tmpScale.set(1, 1, Math.max(4.5, width - 1.4));
                tmpMat.compose(tmpVec, awQ, tmpScale);
                awningMatrices.push(tmpMat.clone());
                awningColors.push(new THREE.Color(awningPalette[Math.floor(hRand * 97) % awningPalette.length]));
              }

              // Ground-floor bilingual Assamese + English shop signboard facing road
              const signBucketIdx = Math.floor(hRand * 100) % shopSignBuckets.length;
              if (width > 8.5 && shopSignBuckets[signBucketIdx].length < 72) {
                const faceYaw = Math.atan2(-nx * side, -nz * side);
                const sq = new THREE.Quaternion().setFromAxisAngle(upAxis, faceYaw);
                const sx = px - nx * side * (depth * 0.5 + 0.14);
                const sz = pz - nz * side * (depth * 0.5 + 0.14);
                tmpVec.set(sx, 3.85, sz);
                tmpScale.set(Math.min(1.08, width / 6.8), 1, 1);
                tmpMat.compose(tmpVec, sq, tmpScale);
                shopSignBuckets[signBucketIdx].push(tmpMat.clone());
              }

              // Rooftop stair-room / mumty & elevated Sintex water tank
              if (hRand > 0.35 && mumtyMatrices.length < 480) {
                tmpVec.set(px - dx * (width * 0.18), h + 1.28, pz - dz * (width * 0.18));
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                mumtyMatrices.push(tmpMat.clone());
              }
              if (hRand > 0.45 && tankMatrices.length < 680) {
                tmpVec.set(px + dx * (width * 0.22), h + 0.35, pz + dz * (width * 0.22));
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                tankStandMatrices.push(tmpMat.clone());
                tmpVec.set(px + dx * (width * 0.22), h + 1.38, pz + dz * (width * 0.22));
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                tankMatrices.push(tmpMat.clone());
              }

              // Roadside pedestrians & parked motorcycles outside commercial shops
              if (seed < 0.28 && pedTorsoMatr.length < 360) {
                const footX = px - nx * side * (depth * 0.5 + 2.15) + dx * ((hRand - 0.5) * 4.5);
                const footZ = pz - nz * side * (depth * 0.5 + 2.15) + dz * ((hRand - 0.5) * 4.5);
                if (isClearOfRoads(footX, footZ, 0.7)) {
                  const pQ = new THREE.Quaternion().setFromAxisAngle(upAxis, hRand * Math.PI * 2);
                  tmpScale.set(1, 1, 1);
                  tmpVec.set(footX, 0.4, footZ);
                  tmpMat.compose(tmpVec, pQ, tmpScale);
                  pedLegMatr.push(tmpMat.clone());
                  tmpVec.set(footX, 1.12, footZ);
                  tmpMat.compose(tmpVec, pQ, tmpScale);
                  pedTorsoMatr.push(tmpMat.clone());
                  pedTorsoColors.push(new THREE.Color(pedShirtPalette[Math.floor(hRand * 200) % pedShirtPalette.length]));
                  tmpVec.set(footX, 1.62, footZ);
                  tmpMat.compose(tmpVec, pQ, tmpScale);
                  pedHeadMatr.push(tmpMat.clone());
                }
              }
              if (seed > 0.20 && seed < 0.36 && parkedBikeMatr.length < 280) {
                const bxP = px - nx * side * (depth * 0.5 + 1.85);
                const bzP = pz - nz * side * (depth * 0.5 + 1.85);
                if (isClearOfRoads(bxP, bzP, 1.0)) {
                  tmpVec.set(bxP, 0.48, bzP);
                  tmpScale.set(1, 1, 1);
                  tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                  parkedBikeMatr.push(tmpMat.clone());
                  parkedBikeColors.push(new THREE.Color(awningPalette[Math.floor(seed * 200) % awningPalette.length]));
                }
              }
              const sinY = Math.sin(yaw);
              const cosY = Math.cos(yaw);
              colliders.push({
                kind: 'obb',
                id: `comm-r${rIdx}-s${i}-k${k}-${side}`,
                x: px,
                z: pz,
                r: Math.hypot(depth * 0.5, width * 0.5),
                halfX: depth * 0.5,
                halfZ: width * 0.5,
                cosY,
                sinY,
                minY: 0,
                topY: h,
              });
            } else if ((hRand > 0.34 || isMajor) && resMatrices.length < 780) {
              // Archetype 2: Multi-storey Residential Apartment with 3D balcony slabs + mumty + Sintex tank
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

              if (aoStripMatrices.length < 1800) {
                tmpVec.set(px, 0.04, pz);
                tmpScale.set(depth + 1.8, 1, width + 1.8);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                aoStripMatrices.push(tmpMat.clone());
              }

              // Protruding 3D concrete balcony / chajja slab bands facing the street
              const floors = Math.min(4, Math.max(2, Math.floor(h / 3.4)));
              for (let fl = 1; fl < floors; fl++) {
                if (balconyMatrices.length >= 1100) break;
                const balX = px - nx * side * (depth * 0.5 + 0.4);
                const balZ = pz - nz * side * (depth * 0.5 + 0.4);
                tmpVec.set(balX, fl * 3.3, balZ);
                tmpScale.set(1, 1, width * 0.86);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                balconyMatrices.push(tmpMat.clone());
              }

              if (hRand > 0.5 && mumtyMatrices.length < 480) {
                tmpVec.set(px + dx * (width * 0.16), h + 1.28, pz + dz * (width * 0.16));
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                mumtyMatrices.push(tmpMat.clone());
              }
              if (tankMatrices.length < 680) {
                tmpVec.set(px - dx * (width * 0.24), h + 0.35, pz - dz * (width * 0.24));
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                tankStandMatrices.push(tmpMat.clone());
                tmpVec.set(px - dx * (width * 0.24), h + 1.38, pz - dz * (width * 0.24));
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                tankMatrices.push(tmpMat.clone());
              }
              const sinY = Math.sin(yaw);
              const cosY = Math.cos(yaw);
              colliders.push({
                kind: 'obb',
                id: `res-r${rIdx}-s${i}-k${k}-${side}`,
                x: px,
                z: pz,
                r: Math.hypot(depth * 0.5, width * 0.5),
                halfX: depth * 0.5,
                halfZ: width * 0.5,
                cosY,
                sinY,
                minY: 0,
                topY: h,
              });
            } else if (assamMatrices.length < 560) {
              // Archetype 3: Traditional Assamese house with Ikra trim + corrugated CGI hip roof
              const h = 4.5 + hRand * 2.8;
              tmpVec.set(px, h * 0.5, pz);
              tmpScale.set(depth, h, width);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              assamMatrices.push(tmpMat.clone());
              assamColors.push(new THREE.Color(assamPalette[Math.floor(seed * 110) % assamPalette.length]));

              if (aoStripMatrices.length < 1800) {
                tmpVec.set(px, 0.04, pz);
                tmpScale.set(depth + 1.6, 1, width + 1.6);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                aoStripMatrices.push(tmpMat.clone());
              }

              tmpQuat.setFromAxisAngle(upAxis, yaw);
              const roofH = 5.4;
              tmpVec.set(px, h + roofH * 0.36 * 0.5 - 0.04, pz);
              tmpScale.set(depth * 1.02, roofH, width * 1.02);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              roofMatrices.push(tmpMat.clone());
              roofColors.push(new THREE.Color(cgiRoofPalette[Math.floor(hRand * 100) % cgiRoofPalette.length]));

              const sinY = Math.sin(yaw);
              const cosY = Math.cos(yaw);
              colliders.push({
                kind: 'obb',
                id: `assam-r${rIdx}-s${i}-k${k}-${side}`,
                x: px,
                z: pz,
                r: Math.hypot(depth * 0.5, width * 0.5),
                halfX: depth * 0.5,
                halfZ: width * 0.5,
                cosY,
                sinY,
                minY: 0,
                topY: h,
              });
            }

            // Second-row background infill building (validated full OBB against ALL intersecting roads & given exact OBB collider)
            if (isMajor && seed < 0.62 && resMatrices.length < 780) {
              const bOff = offset + depth + 12 + hash2(px + 9, pz + 3) * 8;
              const bpx = ax + (bx - ax) * t + nx * side * bOff;
              const bpz = az + (bz - az) * t + nz * side * bOff;
              const bh = 9 + hash2(bpx, bpz) * 14;
              const bw = 12 + hash2(bpx + 3, bpz) * 10;
              const bd = 11 + hash2(bpx, bpz + 5) * 9;
              if (isBoxClearOfRoads(bpx, bpz, yaw, bd * 0.5, bw * 0.5, 2.4)) {
                tmpQuat.setFromAxisAngle(upAxis, yaw);
                tmpVec.set(bpx, bh * 0.5, bpz);
                tmpScale.set(bd, bh, bw);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                resMatrices.push(tmpMat.clone());
                resColors.push(new THREE.Color(resPalette[Math.floor(hRand * 140) % resPalette.length]));
                colliders.push({
                  kind: 'obb',
                  id: `infill-r${rIdx}-s${i}-k${k}-${side}`,
                  x: bpx,
                  z: bpz,
                  r: Math.hypot(bd * 0.5, bw * 0.5),
                  halfX: bd * 0.5,
                  halfZ: bw * 0.5,
                  cosY: Math.cos(yaw),
                  sinY: Math.sin(yaw),
                  minY: 0,
                  topY: bh,
                });
              } else {
                proceduralExcluded++;
              }
            }
          } else if (seed >= 0.72 && seed < 0.87 && treeTrunkMatr.length < 1350) {
            // Alpha-cutout branching Rain / Banyan Tree (3 crossed curved canopy planes)
            const s = 0.94 + hash2(px + 2, pz) * 0.5;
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
              tmpScale.set(s * (1.06 + (p % 2) * 0.12), s * 1.0, s);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              treeCardMatr.push(tmpMat.clone());
              treeCardColors.push(tint);
            }
          } else if (seed >= 0.87 && seed < 0.94 && bambooMatr.length < 520) {
            // Iconic Assam Bamboo Clump (4 crossed feathery culm clusters + grounded shrub base)
            const s = 0.9 + hash2(px + 5, pz) * 0.44;
            const baseYaw = seed * Math.PI * 2;
            const bTint = new THREE.Color(bambooTintPalette[Math.floor(seed * 80) % bambooTintPalette.length]);
            for (let bp = 0; bp < 4; bp++) {
              tmpQuat.setFromAxisAngle(upAxis, baseYaw + (bp * Math.PI) / 4);
              tmpVec.set(px, 0, pz);
              tmpScale.set(s * 1.15, s * (0.9 + bp * 0.06), s * 1.15);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              bambooMatr.push(tmpMat.clone());
              bambooColors.push(bTint);
            }
            if (shrubMatr.length < 950) {
              tmpQuat.setFromAxisAngle(upAxis, baseYaw);
              tmpVec.set(px, 0.72, pz);
              tmpScale.set(1.25, 0.95, 1.25);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              shrubMatr.push(tmpMat.clone());
            }
          } else if (palmTrunkMatr.length < 360) {
            // Curved Assam Areca / Coconut Palm with 8 arching pinnate frond blades
            const s = 0.88 + hash2(px, pz + 4) * 0.36;
            const baseYaw = seed * Math.PI * 2;
            tmpQuat.setFromAxisAngle(upAxis, baseYaw);
            tmpVec.set(px, 0, pz);
            tmpScale.set(s, s, s);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            palmTrunkMatr.push(tmpMat.clone());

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

          // Extra green trees tucked behind road-facing row when space is open
          if (treeTrunkMatr.length < 1350 && seed >= 0.62 && seed < 0.90) {
            const tx = ax + (bx - ax) * t + nx * side * (offset + depth + 16 + (seed - 0.62) * 28);
            const tz = az + (bz - az) * t + nz * side * (offset + depth + 16 + (seed - 0.62) * 28);
            if (isClearOfRoads(tx, tz, 6.0)) {
              const ts = 1.1 + hash2(tx, tz) * 0.5;
              const tyaw = seed * Math.PI * 2;
              tmpQuat.setFromAxisAngle(upAxis, tyaw);
              tmpVec.set(tx, 2.05 * ts, tz);
              tmpScale.set(ts, ts, ts);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              treeTrunkMatr.push(tmpMat.clone());
              const tt = new THREE.Color(leafTintPalette[Math.floor(seed * 95) % leafTintPalette.length]);
              for (let p = 0; p < 3; p++) {
                tmpQuat.setFromAxisAngle(upAxis, tyaw + (p * Math.PI) / 3);
                tmpVec.set(tx, 5.2 * ts, tz);
                tmpScale.set(ts * 1.1, ts * 1.0, ts);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                treeCardMatr.push(tmpMat.clone());
                treeCardColors.push(tt);
              }
            }
          }

          // Low roadside tropical shrubs & wild grass tufts along avenues (strictly outside effectiveWidth!)
          if (isMajor && seed > 0.50 && seed < 0.82 && shrubMatr.length < 620) {
            const sx = ax + (bx - ax) * t + nx * side * (effW * 0.5 + 3.25);
            const sz = az + (bz - az) * t + nz * side * (effW * 0.5 + 3.25);
            if (!roadClearance.checkPoint(sx, sz, 1.2).overlaps) {
              for (let sp = 0; sp < 2; sp++) {
                tmpQuat.setFromAxisAngle(upAxis, yaw + sp * (Math.PI * 0.5));
                tmpVec.set(sx, 0.78, sz);
                tmpScale.set(1, 1, 1);
                tmpMat.compose(tmpVec, tmpQuat, tmpScale);
                shrubMatr.push(tmpMat.clone());
              }
            }
          }
          if (seed > 0.44 && seed < 0.94 && grassMatr.length < 950) {
            const gx = ax + (bx - ax) * t + nx * side * (effW * 0.5 + 2.55 + (seed - 0.44) * 2.0);
            const gz = az + (bz - az) * t + nz * side * (effW * 0.5 + 2.55 + (seed - 0.44) * 2.0);
            tmpQuat.setFromAxisAngle(upAxis, seed * Math.PI * 2);
            tmpVec.set(gx, 0, gz);
            const gs = 0.8 + hash2(gx, gz) * 0.55;
            tmpScale.set(gs, gs, gs);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            grassMatr.push(tmpMat.clone());
          }
          // Authentic roadside tea stall / market kiosk
          if (isMajor && seed > 0.88 && seed < 0.95 && stallBodyMatr.length < 75) {
            const kx = ax + (bx - ax) * t + nx * side * (effW * 0.5 + 3.6);
            const kz = az + (bz - az) * t + nz * side * (effW * 0.5 + 3.6);
            if (isClearOfRoads(kx, kz, 2.1)) {
              tmpQuat.setFromAxisAngle(upAxis, yaw);
              tmpVec.set(kx, 0.52, kz);
              tmpScale.set(1, 1, 1);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              stallBodyMatr.push(tmpMat.clone());
              tmpVec.set(kx, 2.15, kz);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              stallRoofMatr.push(tmpMat.clone());
              stallRoofColors.push(new THREE.Color(awningPalette[Math.floor(seed * 180) % awningPalette.length]));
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

          if (lightPoolMatrices.length < 1800) {
            tmpVec.set(lx + rx * side * 3.1, my + 0.04, lz + rz * side * 3.1);
            tmpQuat.identity();
            tmpScale.set(1.15, 1, 1.15);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            lightPoolMatrices.push(tmpMat.clone());
          }
        }
      }
    }
  }

  const aoStripMeshes: THREE.InstancedMesh[] = [];
  const vegetationEntries: VegetationInstanceEntry[] = [];
  const windUniform = { value: 0 };

  const attachWindSway = (mat: THREE.MeshStandardMaterial, amp: number, freq: number) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = windUniform;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>\nuniform float uWindTime;`,
      );
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float wPhase = 0.0;
        #ifdef USE_INSTANCING
          wPhase = instanceMatrix[3][0] * 0.13 + instanceMatrix[3][2] * 0.17;
        #endif
        float hFactor = clamp(position.y * 0.28 + 0.25, 0.0, 1.0);
        transformed.x += sin(uWindTime * ${freq.toFixed(2)} + wPhase) * ${amp.toFixed(3)} * hFactor;
        transformed.z += cos(uWindTime * ${(freq * 0.82).toFixed(2)} + wPhase * 1.3) * ${(amp * 0.65).toFixed(3)} * hFactor;`,
      );
    };
  };

  // Instantiate Buildings + Architectural Relief
  const addInst = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    matrices: THREE.Matrix4[],
    colors?: THREE.Color[],
  ): THREE.InstancedMesh | null => {
    if (!matrices.length) return null;
    const mesh = new THREE.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) {
      mesh.setMatrixAt(i, matrices[i]);
      if (colors) mesh.setColorAt(i, colors[i]);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    root.add(mesh);
    return mesh;
  };

  addInst(boxGeo, commercialMat, commMatrices, commColors);
  addInst(boxGeo, residentialMat, resMatrices, resColors);
  addInst(boxGeo, assamHouseMat, assamMatrices, assamColors);
  addInst(parapetGeo, parapetMat, parapetMatrices);
  addInst(boxGeo, parapetMat, mumtyMatrices);
  addInst(roofGeo, roofMat, roofMatrices, roofColors);
  addInst(tankStandGeo, parapetMat, tankStandMatrices);
  addInst(tankGeo, sintexMat, tankMatrices);
  addInst(awningGeo, awningMat, awningMatrices, awningColors);
  addInst(balconySlabGeo, parapetMat, balconyMatrices);
  const aoMesh = addInst(aoStripGeo, aoStripMat, aoStripMatrices);
  if (aoMesh) aoStripMeshes.push(aoMesh);

  const drainMat = new THREE.MeshStandardMaterial({
    map: textures.drainGrate,
    roughness: 0.65,
    metalness: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
  addInst(drainGrateGeo, drainMat, drainGrateMatrices);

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

  // Pedestrians, tea stalls & parked scooters along Guwahati shopfronts
  const pedSkinMat = new THREE.MeshStandardMaterial({ color: 0x8d5b3e, roughness: 0.85 });
  const pedPantsMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.9 });
  const pedShirtMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 });
  const stallWoodMat = new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.9 });
  const parkedBikeMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.62 });
  addInst(pedLegGeo, pedPantsMat, pedLegMatr);
  addInst(pedTorsoGeo, pedShirtMat, pedTorsoMatr, pedTorsoColors);
  addInst(pedHeadGeo, pedSkinMat, pedHeadMatr);
  addInst(stallBodyGeo, stallWoodMat, stallBodyMatr);
  addInst(stallRoofGeo, awningMat, stallRoofMatr, stallRoofColors);
  addInst(parkedBikeGeo, parkedBikeMat, parkedBikeMatr, parkedBikeColors);

  // Streetlights + warm night ground light pools
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x353c42, roughness: 0.52, metalness: 0.72 });
  const streetLightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffeed0,
    emissive: 0xffb85c,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  const streetLightPoolMat = new THREE.MeshBasicMaterial({
    map: textures.streetLightPool,
    color: 0xffc66e,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  addInst(poleGeo, poleMat, poleMatrices);
  addInst(armGeo, poleMat, armMatrices);
  addInst(fixtureGeo, poleMat, fixtureMatrices);
  addInst(bulbGeo, streetLightBulbMat, bulbMatrices);
  addInst(lightPoolGeo, streetLightPoolMat, lightPoolMatrices);

  // Alpha-cutout tropical trees, bamboo, palms, grass & shrubs with wind sway shader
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
  const bambooMat = new THREE.MeshStandardMaterial({
    map: textures.bambooAlpha,
    alphaTest: 0.36,
    side: THREE.DoubleSide,
    roughness: 0.74,
  });
  const grassMat = new THREE.MeshStandardMaterial({
    map: textures.grassTuftAlpha,
    alphaTest: 0.35,
    side: THREE.DoubleSide,
    roughness: 0.9,
  });
  const shrubMat = new THREE.MeshStandardMaterial({
    map: textures.bushAlpha,
    alphaTest: 0.42,
    side: THREE.DoubleSide,
    roughness: 0.88,
  });

  attachWindSway(leafCardMat, 0.14, 1.15);
  attachWindSway(palmFrondMat, 0.18, 1.35);
  attachWindSway(bambooMat, 0.22, 1.1);
  attachWindSway(grassMat, 0.09, 2.2);
  attachWindSway(shrubMat, 0.06, 1.7);

  const trackVeg = (m: THREE.InstancedMesh | null) => {
    if (m) vegetationEntries.push({ mesh: m, maxCount: m.count });
  };
  trackVeg(addInst(trunkGeo, barkMat, treeTrunkMatr));
  trackVeg(addInst(treeCardGeo, leafCardMat, treeCardMatr, treeCardColors));
  trackVeg(addInst(palmTrunkGeo, barkMat, palmTrunkMatr));
  trackVeg(addInst(palmFrondGeo, palmFrondMat, palmFrondMatr, palmFrondColors));
  trackVeg(addInst(bambooCardGeo, bambooMat, bambooMatr, bambooColors));
  trackVeg(addInst(grassCardGeo, grassMat, grassMatr));
  trackVeg(addInst(shrubCardGeo, shrubMat, shrubMatr));

  disposables.push(
    boxGeo, parapetGeo, roofGeo, tankGeo, tankStandGeo, mumtyGeo, awningGeo, balconySlabGeo,
    aoStripGeo, signPlaneGeo, drainGrateGeo,
    poleGeo, armGeo, fixtureGeo, bulbGeo, lightPoolGeo,
    trunkGeo, treeCardGeo, palmTrunkGeo, palmFrondGeo, bambooCardGeo, grassCardGeo, shrubCardGeo,
    pedTorsoGeo, pedHeadGeo, pedLegGeo, stallBodyGeo, stallRoofGeo, parkedBikeGeo,
    drainMat, pedSkinMat, pedPantsMat, pedShirtMat, stallWoodMat, parkedBikeMat,
    poleMat, streetLightBulbMat, streetLightPoolMat, barkMat, leafCardMat, palmFrondMat, bambooMat, grassMat, shrubMat,
  );

  // 5. Overhead Green Indian Highway Signboards (post cleanly outside sign face)
  const signGantryPostGeo = new THREE.CylinderGeometry(0.14, 0.16, 7.2, 8);
  const signArmGeo = new THREE.BoxGeometry(6.8, 0.18, 0.18);
  const signBoardGeo = new THREE.BoxGeometry(6.6, 2.05, 0.14);
  disposables.push(signGantryPostGeo, signArmGeo, signBoardGeo);

  for (const lm of network.landmarks) {
    if (
      lm.id === 'kamakhya-temple' ||
      lm.id === 'guwahati-railway-station' ||
      lm.id === 'lgbi-airport'
    ) {
      continue;
    }
    const match = network.findNearestRoad(lm.x, lm.z, 2);
    if (!match) continue;
    const grp = new THREE.Group();
    const yaw = Math.atan2(-match.dirX, -match.dirZ);
    const sideX = match.dirZ;
    const sideZ = -match.dirX;
    const effW = network.roadClassifications[match.roadIndex]?.effectiveWidth ?? match.road.w;
    let edgeOffset = effW * 0.5 + 1.9;
    let gx = match.x + sideX * edgeOffset;
    let gz = match.z + sideZ * edgeOffset;
    // Push gantry post cleanly outside intersecting or widened carriageways
    for (let sTry = 0; sTry < 3; sTry++) {
      if (!roadClearance.checkPoint(gx, gz, 0.8).overlaps) break;
      edgeOffset += 1.5;
      gx = match.x + sideX * edgeOffset;
      gz = match.z + sideZ * edgeOffset;
    }
    grp.position.set(gx, 0, gz);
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

  for (let pIdx = 0; pIdx < network.data.pois.length; pIdx++) {
    const poi = network.data.pois[pIdx];
    const match = network.findNearestRoad(poi.x, poi.z, 1);
    if (!match) continue;
    const sideX = match.dirZ;
    const sideZ = -match.dirX;
    const effW = network.roadClassifications[match.roadIndex]?.effectiveWidth ?? match.road.w;
    const pYaw = Math.atan2(-match.dirX, -match.dirZ);
    if (poi.kind === 'bus_stop') {
      const bx = match.x + sideX * (effW * 0.5 + 2.6);
      const bz = match.z + sideZ * (effW * 0.5 + 2.6);
      const hit = roadClearance.checkObb(bx, bz, pYaw, 1.25, 2.5, 0.7);
      if (hit.overlaps || isInsideAnyWater(bx, bz, 2)) {
        poiExcluded++;
        auditIssues.push({
          id: `bus-stop-${pIdx}`,
          source: 'bus_stop',
          roadName: hit.roadName,
          penetration: Number(hit.penetration.toFixed(2)),
          action: 'excluded',
        });
        continue;
      }
      const grp = new THREE.Group();
      grp.position.set(bx, 0, bz);
      grp.rotation.y = pYaw;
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
      // Try preferred side first, then opposite side if crossing/flyover blocks the canopy
      let fx = match.x - sideX * (effW * 0.5 + 9.4);
      let fz = match.z - sideZ * (effW * 0.5 + 9.4);
      let fHit = roadClearance.checkObb(fx, fz, pYaw, 4.8, 6.0, 2.0);
      if (fHit.overlaps || isInsideAnyWater(fx, fz, 4)) {
        fx = match.x + sideX * (effW * 0.5 + 9.4);
        fz = match.z + sideZ * (effW * 0.5 + 9.4);
        fHit = roadClearance.checkObb(fx, fz, pYaw, 4.8, 6.0, 2.0);
      }
      if (fHit.overlaps || isInsideAnyWater(fx, fz, 4) || isInsideLandmarkExclusion(fx, fz, 6)) {
        poiExcluded++;
        auditIssues.push({
          id: `fuel-pump-${pIdx}`,
          source: 'fuel',
          roadName: fHit.roadName,
          penetration: Number(fHit.penetration.toFixed(2)),
          action: 'excluded',
        });
        continue;
      }
      const grp = new THREE.Group();
      grp.position.set(fx, 0, fz);
      grp.rotation.y = pYaw;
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
    const roadW = m ? (network.roadClassifications[m.roadIndex]?.effectiveWidth ?? m.road.w) : 9.6;
    const halfW = roadW * 0.5 + 1.4;
    const axX = s.axisX;
    const axZ = s.axisZ;
    const sideX = axZ;
    const sideZ = -axX;
    const pushClear = (px: number, pz: number): [number, number] | null => {
      let cx = px;
      let cz = pz;
      for (let step = 0; step < 5; step++) {
        const h = roadClearance.checkPoint(cx, cz, 0.75);
        if (!h.overlaps) return [cx, cz];
        cx += h.pushX * (h.penetration + 0.5);
        cz += h.pushZ * (h.penetration + 0.5);
      }
      return null;
    };
    const posA = pushClear(s.x + sideX * halfW - axX * 4.2, s.z + sideZ * halfW - axZ * 4.2);
    const posB = pushClear(s.x - sideX * halfW + axX * 4.2, s.z - sideZ * halfW + axZ * 4.2);
    if (posA) addSignalPole(i, 'A', posA[0], posA[1], Math.atan2(-axX, -axZ));
    if (posB) addSignalPole(i, 'B', posB[0], posB[1], Math.atan2(-sideX, -sideZ));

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

  // 9. Major Real-World Guwahati Landmarks (Kamakhya Temple, Railway Station, LGBI Airport)
  const landmarksRes = buildLandmarksGroup(textures, disposables as (THREE.BufferGeometry | THREE.Material | THREE.Texture)[]);
  root.add(landmarksRes.group);
  for (const c of landmarksRes.colliders) colliders.push(c);
  for (const em of landmarksRes.emissiveNightMats) buildingEmissiveMats.push(em);
  for (const em of hydrology.emissiveNightMats) buildingEmissiveMats.push(em);

  const validationReport: BuildingValidationReport = {
    osmTotal: network.data.buildings.length,
    osmKeptDirect,
    osmShifted,
    osmExcluded,
    proceduralExcluded,
    poiExcluded,
    issues: auditIssues,
  };

  return {
    root,
    colliders,
    signalMeshes,
    streetLightBulbMat,
    streetLightPoolMat,
    commercialBuildingMat: commercialMat,
    buildingEmissiveMats,
    roadMaterials,
    roadDryRoughMaps,
    aoStripMeshes,
    vegetationEntries,
    windUniform,
    riverWaterNormal,
    hydrology,
    routeLineMesh,
    routeBeacon,
    validationReport,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
