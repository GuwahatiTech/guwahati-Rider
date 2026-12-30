import * as THREE from 'three';
import type { GuwahatiRoadNetwork } from './roadNetwork';
import { getRoadNodeElevation } from './roadNetwork';
import { createRoadSignTexture, type ProceduralTexturePack } from './textures';

export interface BuildingCollider {
  x: number;
  z: number;
  r: number;
}

export interface SignalMeshGroup {
  index: number;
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
  routeLineMesh: THREE.Line;
  routeBeacon: THREE.Mesh;
  dispose: () => void;
}

// Deterministic pseudo-random helper for repeatable Assam streetscapes
function hash2(x: number, z: number): number {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
  return s - Math.floor(s);
}

export function buildGuwahatiEnvironment(
  network: GuwahatiRoadNetwork,
  textures: ProceduralTexturePack,
): BuiltGuwahatiWorld {
  const root = new THREE.Group();
  const colliders: BuildingCollider[] = [];
  const signalMeshes: SignalMeshGroup[] = [];
  const disposables: { dispose: () => void }[] = [];

  // 1. Lush Assam valley ground plane (vast extent so world never clips to void)
  const terrainGeo = new THREE.PlaneGeometry(14000, 14000, 1, 1);
  const terrainMat = new THREE.MeshStandardMaterial({
    map: textures.terrain,
    color: 0xffffff,
    roughness: 0.96,
    metalness: 0.0,
  });
  const terrain = new THREE.Mesh(terrainGeo, terrainMat);
  terrain.rotation.x = -Math.PI / 2;
  terrain.position.y = 0;
  terrain.receiveShadow = true;
  root.add(terrain);
  disposables.push(terrainGeo, terrainMat);

  // Distant green hills (Narakasur, Basistha & Meghalaya foothills framing Guwahati's natural valley)
  const hillMat = new THREE.MeshStandardMaterial({ color: 0x354d34, roughness: 0.95, metalness: 0 });
  const hillGeo = new THREE.ConeGeometry(1, 1, 9);
  disposables.push(hillMat, hillGeo);
  for (let i = 0; i < 28; i++) {
    const ang = (i / 28) * Math.PI * 2;
    const dist = 3400 + (hash2(i, 3) * 1400);
    const hill = new THREE.Mesh(hillGeo, hillMat);
    const w = 680 + hash2(i, 7) * 720;
    const h = 160 + hash2(i, 11) * 260;
    hill.scale.set(w, h, w * (0.75 + hash2(i, 5) * 0.5));
    hill.position.set(Math.cos(ang) * dist, h * 0.42, Math.sin(ang) * dist);
    hill.rotation.y = ang;
    root.add(hill);
  }

  // 2. Real OpenStreetMap 3D Road Ribbons + Flyover Decks + Concrete Piers + Dividers
  const matPrimary = new THREE.MeshStandardMaterial({
    map: textures.asphaltPrimary,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.035,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const matSecondary = new THREE.MeshStandardMaterial({
    map: textures.asphaltSecondary,
    bumpMap: textures.asphaltBump,
    bumpScale: 0.03,
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.03,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const matLocal = new THREE.MeshStandardMaterial({
    map: textures.asphaltLocal,
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const matShoulder = new THREE.MeshStandardMaterial({
    color: 0x9b978c,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const roadMaterials = [matPrimary, matSecondary, matLocal];
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xb9b4a8, roughness: 0.88 });
  const dividerMat = new THREE.MeshStandardMaterial({ color: 0xc2b9a2, roughness: 0.85 });
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x8e9193, roughness: 0.86 });
  disposables.push(matPrimary, matSecondary, matLocal, matShoulder, curbMat, dividerMat, pierMat);

  const buildBucket = (hwCategory: 'primary' | 'secondary' | 'local' | 'shoulder') => ({
    key: hwCategory,
    pos: [] as number[],
    norm: [] as number[],
    uv: [] as number[],
    idx: [] as number[],
  });

  const buckets = {
    primary: buildBucket('primary'),
    secondary: buildBucket('secondary'),
    local: buildBucket('local'),
    shoulder: buildBucket('shoulder'),
  };
  const curbPos: number[] = [];
  const curbIdx: number[] = [];

  const pierGeo = new THREE.CylinderGeometry(0.65, 0.78, 1, 8);
  const pierMatrices: THREE.Matrix4[] = [];
  const dividerGeo = new THREE.BoxGeometry(0.36, 0.42, 1);
  const dividerMatrices: THREE.Matrix4[] = [];
  disposables.push(pierGeo, dividerGeo);

  const tmpMat = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpVec = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const upAxis = new THREE.Vector3(0, 1, 0);

  for (const road of network.roads) {
    const bucketKey =
      road.hw === 'primary' || road.hw === 'trunk' || road.hw === 'motorway'
        ? 'primary'
        : road.hw === 'secondary' || road.hw === 'tertiary' || road.hw.endsWith('_link')
          ? 'secondary'
          : 'local';
    const b = buckets[bucketKey];
    const sh = buckets.shoulder;
    const hw = road.w * 0.5;
    const isBridge = road.br === 1 || road.ly > 0;
    const addShoulder = !isBridge && bucketKey !== 'local';

    // Precompute cumulative length for smooth bridge arch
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
    // Slight Y offset by road class so arterial intersections never Z-fight
    const baseLayerBias = bucketKey === 'primary' ? 0.08 : bucketKey === 'secondary' ? 0.05 : 0.025;

    let runningV = 0;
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
        runningV += Math.hypot(cx - px, cz - pz) / 14;
      }

      // Left and right vertices
      b.pos.push(cx - rx * hw, y, cz - rz * hw);
      b.pos.push(cx + rx * hw, y, cz + rz * hw);
      b.norm.push(0, 1, 0, 0, 1, 0);
      b.uv.push(0, runningV, 1, runningV);

      if (i > 0) {
        const v0 = baseVert + (i - 1) * 2;
        const v1 = v0 + 1;
        const v2 = v0 + 2;
        const v3 = v0 + 3;
        // Correct upward (+Y) CCW winding
        b.idx.push(v0, v1, v2, v1, v3, v2);
      }

      // Concrete footpath shoulder slightly wider and below asphalt
      if (addShoulder) {
        const shW = hw + 2.2;
        const sy = Math.max(0.015, y - 0.028);
        sh.pos.push(cx - rx * shW, sy, cz - rz * shW);
        sh.pos.push(cx + rx * shW, sy, cz + rz * shW);
        sh.norm.push(0, 1, 0, 0, 1, 0);
        sh.uv.push(0, runningV, 1, runningV);
        if (i > 0) {
          const s0 = shBaseVert + (i - 1) * 2;
          sh.idx.push(s0, s0 + 1, s0 + 2, s0 + 1, s0 + 3, s0 + 2);
        }
      }

      // Flyover concrete side guardrails & support piers
      if (isBridge && i > 0) {
        const [px, pz] = network.nodes[road.n[i - 1]];
        const py = elevs[i - 1] + baseLayerBias;
        const sideW = hw + 0.15;
        const railH = 0.88;
        const cBase = curbPos.length / 3;
        // Left & right parapet strips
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
        curbIdx.push(
          cBase, cBase + 1, cBase + 2, cBase + 2, cBase + 1, cBase + 3,
          cBase, cBase + 2, cBase + 1, cBase + 2, cBase + 3, cBase + 1,
          cBase + 4, cBase + 5, cBase + 6, cBase + 6, cBase + 5, cBase + 7,
          cBase + 4, cBase + 6, cBase + 5, cBase + 6, cBase + 7, cBase + 5,
        );

        if (y > 2.2) {
          tmpVec.set(cx, y * 0.5, cz);
          tmpQuat.identity();
          tmpScale.set(1, y, 1);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          pierMatrices.push(tmpMat.clone());
        }
      }

      // Median road dividers on primary non-bridge dual carriageways
      if (bucketKey === 'primary' && !isBridge && i > 0 && road.w >= 13.5) {
        const [px, pz] = network.nodes[road.n[i - 1]];
        const segLen = Math.hypot(cx - px, cz - pz);
        if (segLen > 12) {
          const mx = (px + cx) * 0.5;
          const mz = (pz + cz) * 0.5;
          const yaw = Math.atan2(cx - px, cz - pz);
          tmpQuat.setFromAxisAngle(upAxis, yaw);
          tmpVec.set(mx, 0.28, mz);
          tmpScale.set(1, 1, segLen * 0.72);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          dividerMatrices.push(tmpMat.clone());
        }
      }
    }
  }

  for (const [key, mat] of [
    ['shoulder', matShoulder],
    ['local', matLocal],
    ['secondary', matSecondary],
    ['primary', matPrimary],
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

  if (dividerMatrices.length) {
    const divs = new THREE.InstancedMesh(dividerGeo, dividerMat, dividerMatrices.length);
    dividerMatrices.forEach((m, i) => divs.setMatrixAt(i, m));
    divs.instanceMatrix.needsUpdate = true;
    divs.computeBoundingSphere();
    root.add(divs);
  }

  // 3. Real OpenStreetMap Building Footprints
  const commercialMat = new THREE.MeshStandardMaterial({
    map: textures.buildingCommercial,
    emissive: 0xffd088,
    emissiveMap: textures.buildingCommercialEmissive,
    emissiveIntensity: 0.08,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.06,
  });
  const residentialMat = new THREE.MeshStandardMaterial({
    map: textures.buildingResidential,
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });
  const civicMat = new THREE.MeshStandardMaterial({
    map: textures.buildingCivic,
    color: 0xffffff,
    roughness: 0.8,
    metalness: 0.05,
  });
  disposables.push(commercialMat, residentialMat, civicMat);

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
      // Simple box-like UV scaling
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        uv.setXY(i, (pos.getX(i) + pos.getZ(i)) * 0.045, pos.getY(i) * 0.065);
      }
      const mat = b.t === 'commercial' ? commercialMat : b.t === 'civic' ? civicMat : residentialMat;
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

  // 4. Procedural Guwahati Street-front Buildings (Shopfronts, Mid-rises & Assam Houses) + Trees + Streetlights
  //    Safely offset from real roads and verified not to collide with any road segment!
  const shopGeo = new THREE.BoxGeometry(1, 1, 1);
  const roofGeo = new THREE.ConeGeometry(0.76, 0.34, 4);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.11, 7.2, 6);
  const bulbGeo = new THREE.BoxGeometry(0.9, 0.18, 0.34);
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.32, 3.8, 7);
  const canopyGeo = new THREE.IcosahedronGeometry(2.75, 1);
  const palmTrunkGeo = new THREE.CylinderGeometry(0.11, 0.21, 8.6, 7);
  // Multi-frond palm crown built from crossed arched planes
  const palmTopGeo = new THREE.SphereGeometry(2.1, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.45);
  palmTopGeo.scale(1.25, 0.45, 1.25);

  const shopMatrices: THREE.Matrix4[] = [];
  const shopColors: THREE.Color[] = [];
  const roofMatrices: THREE.Matrix4[] = [];
  const poleMatrices: THREE.Matrix4[] = [];
  const bulbMatrices: THREE.Matrix4[] = [];
  const treeTrunkMatr: THREE.Matrix4[] = [];
  const treeCanopyMatr: THREE.Matrix4[] = [];
  const treeCanopyColors: THREE.Color[] = [];
  const palmTrunkMatr: THREE.Matrix4[] = [];
  const palmTopMatr: THREE.Matrix4[] = [];

  const wallPalette = [0xd8cebc, 0xcfc4b0, 0xceb89f, 0xbfc8c7, 0xd8c3b2, 0xc4cfb8, 0xe0d6c5];
  const foliagePalette = [0x3b6333, 0x437039, 0x2f542b, 0x4d753d, 0x35592f];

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

      // Streetlights along major roads every ~38m
      if (isMajor) {
        const numLights = Math.floor(segLen / 38);
        for (let k = 0; k < numLights; k++) {
          const t = (k + 0.5) / Math.max(1, numLights);
          const side = (rIdx + k) % 2 === 0 ? 1 : -1;
          const lx = ax + (bx - ax) * t + nx * side * (road.w * 0.5 + 1.2);
          const lz = az + (bz - az) * t + nz * side * (road.w * 0.5 + 1.2);
          tmpQuat.setFromAxisAngle(upAxis, yaw);
          tmpVec.set(lx, 3.6, lz);
          tmpScale.set(1, 1, 1);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          poleMatrices.push(tmpMat.clone());

          tmpVec.set(lx - nx * side * 0.75, 7.1, lz - nz * side * 0.75);
          tmpMat.compose(tmpVec, tmpQuat, tmpScale);
          bulbMatrices.push(tmpMat.clone());
        }
      }

      // Buildings & tropical trees flanking both sides
      const step = isMajor ? 22 : 26;
      const count = Math.min(8, Math.floor(segLen / step));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / Math.max(1, count);
        for (const side of [-1, 1]) {
          const seed = hash2(ax + k * 7.1, az + side * 19.3);
          const depth = 9 + seed * 8;
          const width = 9 + hash2(bx + k, bz + side) * 9;
          const offset = road.w * 0.5 + 4.8 + depth * 0.5 + seed * 3.5;
          const px = ax + (bx - ax) * t + nx * side * offset;
          const pz = az + (bz - az) * t + nz * side * offset;

          if (!isClearOfRoads(px, pz, depth * 0.48)) continue;

          if (seed < 0.64 && shopMatrices.length < 950) {
            const h = isMajor ? 8 + hash2(px, pz) * 14 : 4.6 + hash2(px, pz) * 7.2;
            tmpQuat.setFromAxisAngle(upAxis, yaw);
            tmpVec.set(px, h * 0.5, pz);
            tmpScale.set(depth, h, width);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            shopMatrices.push(tmpMat.clone());
            shopColors.push(new THREE.Color(wallPalette[Math.floor(seed * 100) % wallPalette.length]));

            // Assam-type pitched corrugated roof on shorter buildings
            if (h < 7.6) {
              tmpQuat.setFromAxisAngle(upAxis, yaw + Math.PI / 4);
              tmpVec.set(px, h + 1.15, pz);
              tmpScale.set(depth * 1.08, 6.2, width * 1.08);
              tmpMat.compose(tmpVec, tmpQuat, tmpScale);
              roofMatrices.push(tmpMat.clone());
            }
            colliders.push({ x: px, z: pz, r: Math.min(width, depth) * 0.46 });
          } else if (seed >= 0.64 && seed < 0.88 && treeTrunkMatr.length < 680) {
            const s = 0.82 + hash2(px + 2, pz) * 0.42;
            tmpQuat.setFromAxisAngle(upAxis, seed * Math.PI * 2);
            tmpVec.set(px, 1.9 * s, pz);
            tmpScale.set(s, s, s);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            treeTrunkMatr.push(tmpMat.clone());

            tmpVec.set(px, 4.9 * s, pz);
            tmpScale.set(s * (0.95 + seed * 0.25), s * 0.78, s * (0.95 + seed * 0.25));
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            treeCanopyMatr.push(tmpMat.clone());
            treeCanopyColors.push(new THREE.Color(foliagePalette[Math.floor(seed * 50) % foliagePalette.length]));
          } else if (palmTrunkMatr.length < 220) {
            const s = 0.85 + hash2(px, pz + 4) * 0.35;
            tmpQuat.setFromAxisAngle(upAxis, seed * Math.PI * 2);
            tmpVec.set(px, 4.3 * s, pz);
            tmpScale.set(s, s, s);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            palmTrunkMatr.push(tmpMat.clone());
            tmpVec.set(px, 8.6 * s, pz);
            tmpMat.compose(tmpVec, tmpQuat, tmpScale);
            palmTopMatr.push(tmpMat.clone());
          }
        }
      }
    }
  }

  const shopInst = new THREE.InstancedMesh(shopGeo, commercialMat, shopMatrices.length);
  shopMatrices.forEach((m, i) => {
    shopInst.setMatrixAt(i, m);
    shopInst.setColorAt(i, shopColors[i]);
  });
  shopInst.instanceMatrix.needsUpdate = true;
  if (shopInst.instanceColor) shopInst.instanceColor.needsUpdate = true;
  shopInst.computeBoundingSphere();
  root.add(shopInst);

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x7b3e2e, roughness: 0.72, metalness: 0.25 });
  const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, roofMatrices.length);
  roofMatrices.forEach((m, i) => roofInst.setMatrixAt(i, m));
  roofInst.instanceMatrix.needsUpdate = true;
  roofInst.computeBoundingSphere();
  root.add(roofInst);

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.6, metalness: 0.7 });
  const streetLightBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffeed0,
    emissive: 0xffb85c,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleMatrices.length);
  poleMatrices.forEach((m, i) => poles.setMatrixAt(i, m));
  poles.instanceMatrix.needsUpdate = true;
  poles.computeBoundingSphere();
  root.add(poles);

  const bulbs = new THREE.InstancedMesh(bulbGeo, streetLightBulbMat, bulbMatrices.length);
  bulbMatrices.forEach((m, i) => bulbs.setMatrixAt(i, m));
  bulbs.instanceMatrix.needsUpdate = true;
  bulbs.computeBoundingSphere();
  root.add(bulbs);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.94 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 });
  const tTrunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTrunkMatr.length);
  treeTrunkMatr.forEach((m, i) => tTrunks.setMatrixAt(i, m));
  tTrunks.instanceMatrix.needsUpdate = true;
  tTrunks.computeBoundingSphere();
  root.add(tTrunks);

  const tCanopies = new THREE.InstancedMesh(canopyGeo, canopyMat, treeCanopyMatr.length);
  treeCanopyMatr.forEach((m, i) => {
    tCanopies.setMatrixAt(i, m);
    tCanopies.setColorAt(i, treeCanopyColors[i]);
  });
  tCanopies.instanceMatrix.needsUpdate = true;
  if (tCanopies.instanceColor) tCanopies.instanceColor.needsUpdate = true;
  tCanopies.computeBoundingSphere();
  root.add(tCanopies);

  const pTopMat = new THREE.MeshStandardMaterial({ color: 0x386634, roughness: 0.88 });
  const pTrunks = new THREE.InstancedMesh(palmTrunkGeo, trunkMat, palmTrunkMatr.length);
  palmTrunkMatr.forEach((m, i) => pTrunks.setMatrixAt(i, m));
  pTrunks.instanceMatrix.needsUpdate = true;
  pTrunks.computeBoundingSphere();
  root.add(pTrunks);

  const pTops = new THREE.InstancedMesh(palmTopGeo, pTopMat, palmTopMatr.length);
  palmTopMatr.forEach((m, i) => pTops.setMatrixAt(i, m));
  pTops.instanceMatrix.needsUpdate = true;
  pTops.computeBoundingSphere();
  root.add(pTops);

  disposables.push(
    shopGeo, roofGeo, poleGeo, bulbGeo, trunkGeo, canopyGeo, palmTrunkGeo, palmTopGeo,
    roofMat, poleMat, streetLightBulbMat, trunkMat, canopyMat, pTopMat,
  );

  // 5. Overhead Green Indian Highway Signboards at Key Landmarks (Beltola, Survey, Last Gate, Dispur, Ganeshguri, Six Mile)
  const signGantryPostGeo = new THREE.CylinderGeometry(0.14, 0.16, 6.2, 8);
  const signBoardGeo = new THREE.BoxGeometry(6.8, 2.1, 0.14);
  disposables.push(signGantryPostGeo, signBoardGeo);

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
    post.position.set(0, 3.1, 0);
    grp.add(post);

    const signTex = createRoadSignTexture(lm.name, `${lm.area} · Guwahati`);
    disposables.push(signTex);
    const boardMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 });
    disposables.push(boardMat);
    const board = new THREE.Mesh(signBoardGeo, [poleMat, poleMat, poleMat, poleMat, boardMat, boardMat]);
    board.position.set(-2.4, 5.9, 0);
    grp.add(board);
    root.add(grp);
  }

  // 6. Bus Stop Shelters & Petrol Pumps from Real OSM POIs
  const shelterRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e6149, roughness: 0.48, metalness: 0.3 });
  const pumpAccentMat = new THREE.MeshStandardMaterial({ color: 0xd96124, roughness: 0.4 });
  disposables.push(shelterRoofMat, pumpAccentMat);

  for (const poi of network.data.pois) {
    const match = network.findNearestRoad(poi.x, poi.z, 1);
    if (!match) continue;
    const sideX = match.dirZ;
    const sideZ = -match.dirX;
    if (poi.kind === 'bus_stop') {
      const grp = new THREE.Group();
      grp.position.set(match.x + sideX * (match.road.w * 0.5 + 2.2), 0, match.z + sideZ * (match.road.w * 0.5 + 2.2));
      grp.rotation.y = Math.atan2(-match.dirX, -match.dirZ);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 4.6), shelterRoofMat);
      roof.position.y = 2.6;
      grp.add(roof);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.5, 4.4), curbMat);
      back.position.set(0.95, 1.25, 0);
      grp.add(back);
      root.add(grp);
    } else if (poi.kind === 'fuel') {
      const grp = new THREE.Group();
      grp.position.set(match.x - sideX * (match.road.w * 0.5 + 8.5), 0, match.z - sideZ * (match.road.w * 0.5 + 8.5));
      grp.rotation.y = Math.atan2(-match.dirX, -match.dirZ);
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.5, 11), curbMat);
      canopy.position.y = 4.6;
      grp.add(canopy);
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.72, 11.2), pumpAccentMat);
      fascia.position.y = 4.9;
      grp.add(fascia);
      for (const [px, pz] of [[-3.2, -3.8], [3.2, -3.8], [-3.2, 3.8], [3.2, 3.8]]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.6, 0.45), poleMat);
        col.position.set(px, 2.3, pz);
        grp.add(col);
      }
      root.add(grp);
    }
  }

  // 7. Traffic Signal Poles at Real OSM Intersections
  const signals = network.getSignals();
  const sigPoleGeo = new THREE.CylinderGeometry(0.09, 0.11, 5.4, 6);
  const sigBoxGeo = new THREE.BoxGeometry(0.46, 1.32, 0.34);
  const sigBulbGeo = new THREE.SphereGeometry(0.13, 8, 8);
  disposables.push(sigPoleGeo, sigBoxGeo, sigBulbGeo);

  for (let i = 0; i < signals.length; i++) {
    const s = signals[i];
    const m = network.findNearestRoad(s.x, s.z, 1);
    const sx = m ? m.x + m.dirZ * (m.road.w * 0.5 + 1.1) : s.x + 6;
    const sz = m ? m.z - m.dirX * (m.road.w * 0.5 + 1.1) : s.z + 6;
    const grp = new THREE.Group();
    grp.position.set(sx, 0, sz);
    if (m) grp.rotation.y = Math.atan2(-m.dirX, -m.dirZ);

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
    red.position.set(0, 4.98, 0.16);
    const amber = new THREE.Mesh(sigBulbGeo, amberMat);
    amber.position.set(0, 4.6, 0.16);
    const green = new THREE.Mesh(sigBulbGeo, greenMat);
    green.position.set(0, 4.22, 0.16);
    grp.add(red, amber, green);
    root.add(grp);

    signalMeshes.push({ index: i, redMat, amberMat, greenMat });
    disposables.push(redMat, amberMat, greenMat);
  }

  // 8. Active GPS Route Line (glowing amber floating ribbon along real OSM nodes)
  const routeGeo = new THREE.BufferGeometry();
  routeGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3), 3));
  const routeMat = new THREE.LineBasicMaterial({ color: 0xf0aa3c, linewidth: 2 });
  const routeLineMesh = new THREE.Line(routeGeo, routeMat);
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
    routeLineMesh,
    routeBeacon,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
