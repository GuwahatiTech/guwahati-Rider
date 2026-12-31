import * as THREE from 'three';
import type { GuwahatiRoadNetwork } from './roadNetwork';
import type { PbrTextureSet } from './pbrTextures';
import type { TimeOfDay, WeatherMode } from '../game/types';
import {
  BAHINI_CHANNEL,
  BHARALU_CHANNEL,
  BASISTHA_CHANNEL,
  BRAHMAPUTRA_NORTH_BANK,
  BRAHMAPUTRA_SANDBARS,
  BRAHMAPUTRA_SOUTH_BANK,
  DEEPOR_BEEL_POLY,
  DEEPOR_BEEL_POS,
  FANCY_BAZAAR_GHAT_POS,
  FERRY_CROSSINGS,
  MINOR_RIVER_CHANNELS,
  MORA_BHARALU_CHANNEL,
  NORTH_GUWAHATI_GHAT_POS,
  SARAIGHAT_BRIDGE_SPEC,
  UMANANDA_POS,
  fbm2D,
  getBrahmaputraNorthZ,
  getBrahmaputraSouthZ,
  getGuwahatiTerrainElevation,
  isInBrahmaputra,
  isInDeeporBeel,
  isInMinorRiverChannel,
  isInsideAnyWater,
  isOnSandbar,
  isOnUmanandaIsland,
  type RiverChannelSpec,
} from './geographyData';
import { isInsideLandmarkExclusion } from './landmarkExtension';
import { RoadClearanceIndex } from './buildingPlacement';

export interface HydrologyTerrainController {
  group: THREE.Group;
  colliders: { x: number; z: number; r: number }[];
  emissiveNightMats: THREE.MeshStandardMaterial[];
  update: (dt: number, elapsed: number, weather: WeatherMode, timeOfDay: TimeOfDay) => void;
}

function hash2(a: number, b: number): number {
  const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeSignCanvas(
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
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const l of lines) {
    ctx.fillStyle = l.color;
    ctx.font = l.font;
    ctx.fillText(l.text, w / 2, h * l.y);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/** Creates a water ribbon BufferGeometry along any river channel polyline with world-meter UVs */
function createChannelRibbonGeometry(
  channel: RiverChannelSpec,
  yOffset = 0,
  widthMul = 1.0,
): THREE.BufferGeometry {
  const pts = channel.points;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let runningLen = 0;

  for (let i = 0; i < pts.length; i++) {
    const [x, z] = pts[i];
    if (i > 0) {
      runningLen += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
    }
    const [px, pz] = i === 0 ? pts[0] : pts[i - 1];
    const [nx, nz] = i === pts.length - 1 ? pts[pts.length - 1] : pts[i + 1];
    let tx = nx - px;
    let tz = nz - pz;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const rx = -tz;
    const rz = tx;
    const hw = channel.widths[i] * 0.5 * widthMul;
    const y = channel.waterLevel + yOffset;

    positions.push(x - rx * hw, y, z - rz * hw);
    positions.push(x + rx * hw, y, z + rz * hw);
    uvs.push(0, runningLen * 0.045);
    uvs.push(1, runningLen * 0.045);

    if (i < pts.length - 1) {
      const b = i * 2;
      indices.push(b, b + 2, b + 1);
      indices.push(b + 1, b + 2, b + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Creates left/right concrete retaining embankment walls for constrained urban channels (Bharalu & Bahini) */
function createChannelWallsGeometry(channel: RiverChannelSpec): THREE.BufferGeometry {
  const pts = channel.points;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const wallH = 3.2;
  const wallTopY = 0.28;
  let running = 0;

  for (let side = -1; side <= 1; side += 2) {
    const startBase = pos.length / 3;
    running = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i];
      if (i > 0) running += Math.hypot(x - pts[i - 1][0], z - pts[i - 1][1]);
      const [px, pz] = i === 0 ? pts[0] : pts[i - 1];
      const [nx, nz] = i === pts.length - 1 ? pts[pts.length - 1] : pts[i + 1];
      let tx = nx - px;
      let tz = nz - pz;
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      const rx = -tz * side;
      const rz = tx * side;
      const hw = channel.widths[i] * 0.5 + 0.45;
      const wx = x + rx * hw;
      const wz = z + rz * hw;

      pos.push(wx, wallTopY - wallH, wz);
      pos.push(wx, wallTopY, wz);
      // Slight horizontal parapet lip
      pos.push(wx + rx * 0.85, wallTopY, wz + rz * 0.85);
      uv.push(running * 0.08, 0);
      uv.push(running * 0.08, 1);
      uv.push(running * 0.08, 1.3);

      if (i < pts.length - 1) {
        const b = startBase + i * 3;
        const n = startBase + (i + 1) * 3;
        if (side === 1) {
          idx.push(b, b + 1, n, n, b + 1, n + 1);
          idx.push(b + 1, b + 2, n + 1, n + 1, b + 2, n + 2);
        } else {
          idx.push(b, n, b + 1, b + 1, n, n + 1);
          idx.push(b + 1, n + 1, b + 2, b + 2, n + 1, n + 2);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Builds a realistic Assamese river passenger ferry mesh (double-deck steel hull + cabin + canopy) */
function buildAssamFerry(
  track: <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T) => T,
): THREE.Group {
  const g = new THREE.Group();
  const hullMat = track(new THREE.MeshStandardMaterial({ color: 0x263848, roughness: 0.62, metalness: 0.35 }));
  const stripeMat = track(new THREE.MeshStandardMaterial({ color: 0xc9422c, roughness: 0.55, metalness: 0.1 }));
  const whiteMat = track(new THREE.MeshStandardMaterial({ color: 0xedeae2, roughness: 0.5, metalness: 0.08 }));
  const roofMat = track(new THREE.MeshStandardMaterial({ color: 0x1b6288, roughness: 0.45, metalness: 0.25 }));
  const glassMat = track(new THREE.MeshStandardMaterial({ color: 0x1f3644, roughness: 0.15, metalness: 0.72 }));

  // Tapered steel hull
  const hull = new THREE.Mesh(track(new THREE.BoxGeometry(6.8, 1.9, 21.5)), hullMat);
  hull.position.set(0, 0.55, 0);
  hull.castShadow = true;
  g.add(hull);
  const bow = new THREE.Mesh(track(new THREE.ConeGeometry(4.6, 5.2, 4)), hullMat);
  bow.rotation.x = -Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.scale.set(1.04, 1.0, 0.41);
  bow.position.set(0, 0.55, -13.1);
  g.add(bow);

  // Red waterline trim
  const trim = new THREE.Mesh(track(new THREE.BoxGeometry(7.0, 0.35, 22.0)), stripeMat);
  trim.position.set(0, 1.15, 0);
  g.add(trim);

  // Passenger cabin
  const cabin = new THREE.Mesh(track(new THREE.BoxGeometry(5.6, 2.35, 14.5)), whiteMat);
  cabin.position.set(0, 2.65, 0.5);
  cabin.castShadow = true;
  g.add(cabin);
  const winBand = new THREE.Mesh(track(new THREE.BoxGeometry(5.72, 0.85, 13.0)), glassMat);
  winBand.position.set(0, 2.85, 0.5);
  g.add(winBand);

  // Upper deck canopy & wheelhouse
  const roof = new THREE.Mesh(track(new THREE.BoxGeometry(6.2, 0.26, 15.8)), roofMat);
  roof.position.set(0, 4.05, 0.4);
  g.add(roof);
  const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(3.2, 1.7, 3.6)), whiteMat);
  bridge.position.set(0, 4.95, -4.4);
  g.add(bridge);
  const bridgeWin = new THREE.Mesh(track(new THREE.BoxGeometry(3.28, 0.65, 2.8)), glassMat);
  bridgeWin.position.set(0, 5.15, -4.7);
  g.add(bridgeWin);
  return g;
}

/** Builds a detailed double-deck steel Warren/Pratt truss Saraighat Rail-cum-Road Bridge */
function buildSaraighatBridge(
  track: <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T) => T,
  emissiveNightMats: THREE.MeshStandardMaterial[],
  colliders: { x: number; z: number; r: number }[],
): THREE.Group {
  const g = new THREE.Group();
  g.name = 'saraighat-bridge';
  const sp = SARAIGHAT_BRIDGE_SPEC;
  const dx = sp.northPt[0] - sp.southPt[0];
  const dz = sp.northPt[1] - sp.southPt[1];
  const spanLen = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz); // local +Z runs south -> north

  g.position.set((sp.southPt[0] + sp.northPt[0]) * 0.5, 0, (sp.southPt[1] + sp.northPt[1]) * 0.5);
  g.rotation.y = angle;

  const concreteMat = track(new THREE.MeshStandardMaterial({ color: 0xa29d93, roughness: 0.9, metalness: 0.04 }));
  const steelMat = track(new THREE.MeshStandardMaterial({ color: 0x4b5856, roughness: 0.56, metalness: 0.72 }));
  const steelDarkMat = track(new THREE.MeshStandardMaterial({ color: 0x323b3a, roughness: 0.6, metalness: 0.78 }));
  const railMat = track(new THREE.MeshStandardMaterial({ color: 0x8b9296, roughness: 0.35, metalness: 0.88 }));
  const ballastMat = track(new THREE.MeshStandardMaterial({ color: 0x57524b, roughness: 0.96, metalness: 0.0 }));
  const lampGlowMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffe49e, emissive: 0xffb84a, emissiveIntensity: 0.75, roughness: 0.25 }),
  );
  emissiveNightMats.push(lampGlowMat);

  // 1. Massive oval concrete piers with upstream/downstream cutwaters into Brahmaputra bed
  const pierGeo = track(new THREE.CylinderGeometry(3.3, 4.1, 29.0, 12));
  pierGeo.scale(2.4, 1, 1.0);
  const cutGeo = track(new THREE.ConeGeometry(3.5, 28.0, 4));
  cutGeo.scale(1.1, 1, 1.0);
  const capGeo = track(new THREE.BoxGeometry(16.6, 2.2, 5.4));
  const numPiers = sp.pierCount;
  for (let i = 0; i < numPiers; i++) {
    const lz = -spanLen * 0.5 + (i / (numPiers - 1)) * spanLen;
    const pier = new THREE.Mesh(pierGeo, concreteMat);
    pier.position.set(0, -14.5 + sp.railElevation - 0.6, lz);
    pier.castShadow = true;
    pier.receiveShadow = true;
    g.add(pier);

    // Cutwater nose east/west (upstream Brahmaputra flow from east!)
    const cutE = new THREE.Mesh(cutGeo, concreteMat);
    cutE.position.set(7.2, -14.0 + sp.railElevation - 1.2, lz);
    cutE.rotation.y = Math.PI / 4;
    g.add(cutE);

    const cap = new THREE.Mesh(capGeo, concreteMat);
    cap.position.set(0, sp.railElevation - 0.4, lz);
    g.add(cap);
  }

  // 2. Lower Railway Deck (ballast + dual steel rail tracks strictly BELOW upper road deck!)
  const railDeckSlab = new THREE.Mesh(track(new THREE.BoxGeometry(12.2, 0.9, spanLen + 14)), steelDarkMat);
  railDeckSlab.position.set(0, sp.railElevation + 0.5, 0);
  g.add(railDeckSlab);

  const ballast = new THREE.Mesh(track(new THREE.BoxGeometry(10.6, 0.35, spanLen + 12)), ballastMat);
  ballast.position.set(0, sp.railElevation + 1.1, 0);
  g.add(ballast);

  const railGeo = track(new THREE.BoxGeometry(0.16, 0.24, spanLen + 16));
  for (const trackX of [-2.4, 2.4]) {
    for (const rOff of [-0.84, 0.84]) {
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(trackX + rOff, sp.railElevation + 1.38, 0);
      g.add(rail);
    }
  }

  // 3. Upper Road Deck structural girder slab (sits cleanly flush right under driveable OSM road at y=18.0m)
  const roadSlab = new THREE.Mesh(track(new THREE.BoxGeometry(14.8, 0.95, spanLen + 18)), concreteMat);
  roadSlab.position.set(0, sp.roadElevation - 0.44, 0);
  roadSlab.receiveShadow = true;
  roadSlab.castShadow = true;
  g.add(roadSlab);

  // Side concrete crash parapets + steel guardrails flanking road deck
  const parapetGeo = track(new THREE.BoxGeometry(0.65, 1.15, spanLen + 18));
  for (const side of [-1, 1]) {
    const parapet = new THREE.Mesh(parapetGeo, concreteMat);
    parapet.position.set(side * 6.55, sp.roadElevation + 0.55, 0);
    g.add(parapet);
  }

  // 4. Steel Pratt/Warren Double-Deck Trusses (instanced for razor-sharp silhouettes + minimal draw calls!)
  const bayCount = sp.trussSpans;
  const bayLen = spanLen / bayCount;
  const trussBottomY = sp.railElevation + 0.6;
  const trussTopY = sp.roadElevation + 7.2; // high overhead clearances well above buses/trucks!
  const trussH = trussTopY - trussBottomY;
  const halfTrussX = 7.45;

  // Longitudinal top & bottom steel chords
  const chordGeo = track(new THREE.BoxGeometry(0.68, 0.68, spanLen + 12));
  for (const sx of [-halfTrussX, halfTrussX]) {
    const topChord = new THREE.Mesh(chordGeo, steelMat);
    topChord.position.set(sx, trussTopY, 0);
    g.add(topChord);
    const botChord = new THREE.Mesh(chordGeo, steelMat);
    botChord.position.set(sx, trussBottomY, 0);
    g.add(botChord);
  }

  // Vertical posts, diagonal Warren web members & overhead cross-braces
  const subPerBay = 4;
  const totalPosts = bayCount * subPerBay + 1;
  const stepZ = spanLen / (bayCount * subPerBay);
  const diagLen = Math.hypot(stepZ, trussH);
  const diagAngle = Math.atan2(stepZ, trussH);

  const postGeo = track(new THREE.BoxGeometry(0.55, trussH, 0.55));
  const diagGeo = track(new THREE.BoxGeometry(0.38, diagLen, 0.42));
  const crossTopGeo = track(new THREE.BoxGeometry(halfTrussX * 2 + 0.7, 0.58, 0.52));
  const lampPostGeo = track(new THREE.CylinderGeometry(0.08, 0.1, 4.6, 6));
  const lampBulbGeo = track(new THREE.BoxGeometry(0.45, 0.14, 0.28));

  const postInst = new THREE.InstancedMesh(postGeo, steelMat, totalPosts * 2);
  const diagInst = new THREE.InstancedMesh(diagGeo, steelDarkMat, (totalPosts - 1) * 2);
  const crossInst = new THREE.InstancedMesh(crossTopGeo, steelMat, totalPosts);
  const lampPostInst = new THREE.InstancedMesh(lampPostGeo, steelDarkMat, Math.ceil(totalPosts / 2) * 2);
  const lampBulbInst = new THREE.InstancedMesh(lampBulbGeo, lampGlowMat, Math.ceil(totalPosts / 2) * 2);

  const dummy = new THREE.Object3D();
  let pIdx = 0;
  let dIdx = 0;
  let cIdx = 0;
  let lIdx = 0;
  for (let i = 0; i < totalPosts; i++) {
    const lz = -spanLen * 0.5 + i * stepZ;
    for (const sx of [-halfTrussX, halfTrussX]) {
      dummy.position.set(sx, (trussTopY + trussBottomY) * 0.5, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx++, dummy.matrix);
    }
    dummy.position.set(0, trussTopY, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    crossInst.setMatrixAt(cIdx++, dummy.matrix);

    if (i < totalPosts - 1) {
      const midZ = lz + stepZ * 0.5;
      const flip = i % 2 === 0 ? 1 : -1;
      for (const sx of [-halfTrussX, halfTrussX]) {
        dummy.position.set(sx, (trussTopY + trussBottomY) * 0.5, midZ);
        dummy.rotation.set(flip * diagAngle, 0, 0);
        dummy.updateMatrix();
        diagInst.setMatrixAt(dIdx++, dummy.matrix);
      }
    }

    if (i % 2 === 0) {
      for (const side of [-1, 1]) {
        dummy.position.set(side * 6.85, sp.roadElevation + 2.35, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        lampPostInst.setMatrixAt(lIdx, dummy.matrix);

        dummy.position.set(side * 6.15, sp.roadElevation + 4.55, lz);
        dummy.updateMatrix();
        lampBulbInst.setMatrixAt(lIdx, dummy.matrix);
        lIdx++;
      }
    }
  }
  postInst.count = pIdx;
  diagInst.count = dIdx;
  crossInst.count = cIdx;
  lampPostInst.count = lIdx;
  lampBulbInst.count = lIdx;
  for (const m of [postInst, diagInst, crossInst, lampPostInst, lampBulbInst]) {
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
    g.add(m);
  }

  // Portal header plaques at south & north entrances
  const plaqueTex = track(
    makeSignCanvas(1024, 160, '#1f4d3b', '#f2bd46', [
      { text: 'SARAIGHAT BRIDGE · BRAHMAPUTRA', color: '#ffffff', font: 'bold 44px sans-serif', y: 0.36 },
      { text: 'শৰাইঘাট দলং · RAIL-CUM-ROAD BRIDGE (1962)', color: '#f4d37e', font: 'bold 28px sans-serif', y: 0.72 },
    ]),
  );
  const plaqueMat = track(new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.38 }));
  const plaqueGeo = track(new THREE.PlaneGeometry(13.2, 2.05));
  const pSouth = new THREE.Mesh(plaqueGeo, plaqueMat);
  pSouth.position.set(0, trussTopY - 1.15, -spanLen * 0.5 - 0.5);
  pSouth.rotation.y = Math.PI;
  g.add(pSouth);
  const pNorth = new THREE.Mesh(plaqueGeo, plaqueMat);
  pNorth.position.set(0, trussTopY - 1.15, spanLen * 0.5 + 0.5);
  g.add(pNorth);

  // Subtle decorative approach embankment piers on south & north ends
  const appPierGeo = track(new THREE.CylinderGeometry(1.15, 1.35, 14, 10));
  for (const [endZ, dir] of [[-spanLen * 0.5, -1], [spanLen * 0.5, 1]] as [number, number][]) {
    for (let k = 1; k <= 5; k++) {
      const yTop = sp.roadElevation * (1 - k * 0.16);
      const pz = endZ + dir * k * 90;
      const pL = new THREE.Mesh(appPierGeo, concreteMat);
      pL.position.set(-4.2, yTop - 7, pz);
      const pR = new THREE.Mesh(appPierGeo, concreteMat);
      pR.position.set(4.2, yTop - 7, pz);
      g.add(pL, pR);
    }
  }

  // Keep vehicle colliders slightly outside road deck side rails so players don't hit piers
  void colliders;
  void bayLen;
  return g;
}

export function buildHydrologyTerrainGroup(
  network: GuwahatiRoadNetwork,
  textures: PbrTextureSet,
  disposables: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[],
): HydrologyTerrainController {
  const group = new THREE.Group();
  group.name = 'guwahati-hydrology-terrain';
  const colliders: { x: number; z: number; r: number }[] = [];
  const emissiveNightMats: THREE.MeshStandardMaterial[] = [];

  const track = <T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(x: T): T => {
    disposables.push(x);
    return x;
  };

  // =========================================================================
  // 1. OUTER HORIZON VALLEY SKIRT + HIGH-RESOLUTION GUWAHATI TERRAIN MESH
  // =========================================================================
  const skirtGeo = track(new THREE.PlaneGeometry(52000, 42000, 8, 8));
  skirtGeo.rotateX(-Math.PI / 2);
  const skirtMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4e38,
      roughness: 0.98,
      metalness: 0.0,
    }),
  );
  const skirt = new THREE.Mesh(skirtGeo, skirtMat);
  skirt.position.set(-6000, -0.55, -2400);
  skirt.receiveShadow = true;
  group.add(skirt);

  // High-detail sculpted terrain mesh covering Airport (-22500) -> Narengi/Chandrapur (+7000)
  // and Basistha South (+6000) -> North Guwahati Hills (-11500)
  const tWidth = 29500;
  const tDepth = 18000;
  const tCenterX = -7800;
  const tCenterZ = -2600;
  const segX = 210;
  const segZ = 140;
  const terrainGeo = track(new THREE.PlaneGeometry(tWidth, tDepth, segX, segZ));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const uvAttr = terrainGeo.attributes.uv as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);

  for (let i = 0; i < posAttr.count; i++) {
    const wx = tCenterX + posAttr.getX(i);
    const wz = tCenterZ + posAttr.getZ(i);
    const rawY = getGuwahatiTerrainElevation(wx, wz);
    // Slightly drop flat ground below asphalt/pavers so zero Z-fighting ever happens
    const y = Math.abs(rawY) < 0.25 ? rawY - 0.14 : rawY - 0.06;
    posAttr.setY(i, y);
    uvAttr.setXY(i, wx * 0.014, wz * 0.014);
  }
  terrainGeo.computeVertexNormals();
  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;

  // Bright multiplicative tints so textures.terrain grass/rock/sand detail pops vividly
  const cValley = new THREE.Color(0xcfd6be);
  const cDryGrass = new THREE.Color(0xd8d6a8);
  const cForest = new THREE.Color(0x6b8f5c);
  const cDeepForest = new THREE.Color(0x456b40);
  const cRock = new THREE.Color(0xb5a692);
  const cLaterite = new THREE.Color(0xb37f5e);
  const cSand = new THREE.Color(0xe3cfa8);
  const cWetSand = new THREE.Color(0xa89778);
  const cWetland = new THREE.Color(0x6e8562);
  const cRiverBed = new THREE.Color(0x5c6e68);
  const tmpC = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const wx = tCenterX + posAttr.getX(i);
    const wz = tCenterZ + posAttr.getZ(i);
    const y = posAttr.getY(i);
    const ny = normAttr.getY(i);
    const nPatch = fbm2D(wx * 0.0022 + 3.1, wz * 0.0022 - 1.7, 2);

    if (isInDeeporBeel(wx, wz, 140)) {
      tmpC.copy(cWetland).lerp(cValley, nPatch * 0.35);
    } else if (wx >= -22500 && wx <= 12000 && wz > getBrahmaputraNorthZ(wx) - 80 && wz < getBrahmaputraSouthZ(wx) + 80) {
      if (isOnUmanandaIsland(wx, wz, 35)) {
        tmpC.copy(ny < 0.85 ? cRock : cForest);
      } else if (isOnSandbar(wx, wz, 35) || y > -0.25) {
        tmpC.copy(y > 0.45 ? cSand : cWetSand);
      } else {
        tmpC.copy(cRiverBed);
      }
    } else if (y > 4) {
      const hBlend = Math.min(1, y / 115);
      tmpC.copy(cForest).lerp(cDeepForest, hBlend * 0.6 + nPatch * 0.25);
      if (ny < 0.90) {
        const rockMix = Math.min(1, (0.90 - ny) / 0.16);
        tmpC.lerp(nPatch > 0.52 ? cRock : cLaterite, rockMix * 0.82);
      } else if (nPatch > 0.68 && y > 18) {
        tmpC.lerp(cRock, 0.24);
      }
    } else {
      tmpC.copy(cValley).lerp(cDryGrass, nPatch * 0.42);
    }
    colors[i * 3] = tmpC.r;
    colors[i * 3 + 1] = tmpC.g;
    colors[i * 3 + 2] = tmpC.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.terrain,
      normalMap: textures.terrainNormal,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughness: 0.96,
      metalness: 0.0,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.position.set(tCenterX, 0, tCenterZ);
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // =========================================================================
  // 2. BRAHMAPUTRA RIVER POLYGON (EXACT NORTH/SOUTH BANKS + FLOWING WATER)
  // =========================================================================
  const riverShape = new THREE.Shape();
  const sb = BRAHMAPUTRA_SOUTH_BANK;
  const nb = BRAHMAPUTRA_NORTH_BANK;
  riverShape.moveTo(sb[0][0], -sb[0][1]);
  for (let i = 1; i < sb.length; i++) riverShape.lineTo(sb[i][0], -sb[i][1]);
  for (let i = nb.length - 1; i >= 0; i--) riverShape.lineTo(nb[i][0], -nb[i][1]);
  riverShape.closePath();

  const brahmaGeo = track(new THREE.ShapeGeometry(riverShape, 12));
  brahmaGeo.rotateX(-Math.PI / 2);
  const brPos = brahmaGeo.attributes.position as THREE.BufferAttribute;
  const brUv = brahmaGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < brPos.count; i++) {
    brUv.setXY(i, brPos.getX(i) * 0.0028, brPos.getZ(i) * 0.0028);
  }
  const brahmaMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x265b73,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.14,
      metalness: 0.72,
      envMapIntensity: 1.55,
      transparent: true,
      opacity: 0.93,
      side: THREE.DoubleSide,
    }),
  );
  const brahmaMesh = new THREE.Mesh(brahmaGeo, brahmaMat);
  brahmaMesh.position.y = 0.04;
  brahmaMesh.frustumCulled = false;
  brahmaMesh.receiveShadow = true;
  group.add(brahmaMesh);

  // Subtle sandy shoreline apron & bank stones on Fancy Bazaar / Panbazar / Uzan Bazaar riverfront
  const ghatStoneMat = track(new THREE.MeshStandardMaterial({ color: 0x9b9282, roughness: 0.92, metalness: 0.02 }));
  const promGeo = track(new THREE.BoxGeometry(1100, 1.4, 24));
  const promFancy = new THREE.Mesh(promGeo, ghatStoneMat);
  promFancy.position.set(-5120, -0.35, -5895);
  promFancy.rotation.y = Math.atan2(5696 - 4297, 6337 - 5628) - Math.PI * 0.5;
  group.add(promFancy);

  // =========================================================================
  // 3. UMANANDA (PEACOCK) ISLAND & SAND BARS
  // =========================================================================
  const umaGroup = new THREE.Group();
  umaGroup.position.set(UMANANDA_POS[0], 0, UMANANDA_POS[1]);
  const templeStoneMat = track(new THREE.MeshStandardMaterial({ color: 0xe6dac4, roughness: 0.85 }));
  const terracottaMat = track(new THREE.MeshStandardMaterial({ color: 0xa6462e, roughness: 0.82 }));
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xdca538, roughness: 0.28, metalness: 0.88 }));
  const umaBase = new THREE.Mesh(track(new THREE.CylinderGeometry(20, 26, 5, 8)), templeStoneMat);
  umaBase.position.y = 22.0;
  umaGroup.add(umaBase);
  const umaShikhara = new THREE.Mesh(track(new THREE.ConeGeometry(12, 22, 10)), terracottaMat);
  umaShikhara.position.y = 35.0;
  umaGroup.add(umaShikhara);
  const umaKalasha = new THREE.Mesh(track(new THREE.SphereGeometry(2.2, 8, 8)), goldMat);
  umaKalasha.position.y = 46.8;
  umaGroup.add(umaKalasha);
  group.add(umaGroup);

  // Sparse river-grass tufts on sandy chars
  const sandGrassGeo = track(new THREE.PlaneGeometry(5.5, 2.8));
  sandGrassGeo.translate(0, 1.4, 0);
  const sandGrassMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.grassTuftAlpha,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.94,
    }),
  );
  const sandGrassMats: THREE.Matrix4[] = [];
  const dObj = new THREE.Object3D();
  for (const bar of BRAHMAPUTRA_SANDBARS) {
    for (let k = 0; k < 28; k++) {
      const ang = hash2(k, bar.cx) * Math.PI * 2;
      const rad = 0.2 + hash2(k + 9, bar.cz) * 0.55;
      const lx = Math.cos(ang) * bar.rx * rad;
      const lz = Math.sin(ang) * bar.rz * rad;
      const wx = bar.cx + lx * Math.cos(bar.angle) + lz * Math.sin(bar.angle);
      const wz = bar.cz - lx * Math.sin(bar.angle) + lz * Math.cos(bar.angle);
      const wy = getGuwahatiTerrainElevation(wx, wz);
      if (wy < 0.35) continue;
      dObj.position.set(wx, wy - 0.1, wz);
      dObj.rotation.set(0, hash2(k, 4) * Math.PI, 0);
      dObj.scale.setScalar(0.8 + hash2(k, 7) * 0.8);
      dObj.updateMatrix();
      sandGrassMats.push(dObj.matrix.clone());
    }
  }
  if (sandGrassMats.length > 0) {
    const sgInst = new THREE.InstancedMesh(sandGrassGeo, sandGrassMat, sandGrassMats.length);
    for (let i = 0; i < sandGrassMats.length; i++) sgInst.setMatrixAt(i, sandGrassMats[i]);
    sgInst.instanceMatrix.needsUpdate = true;
    sgInst.computeBoundingSphere();
    group.add(sgInst);
  }

  // =========================================================================
  // 4. BHARALU + BAHINI URBAN DRAINAGE & BASISTHA -> MORA BHARALU -> DEEPOR BEEL
  // =========================================================================
  const urbanWaterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x354d47, // constrained greenish-slate urban Bharalu water
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.22,
      metalness: 0.55,
      envMapIntensity: 1.1,
      side: THREE.DoubleSide,
    }),
  );
  const hillStreamMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c616a, // clearer rocky Basistha hill stream
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.16,
      metalness: 0.62,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide,
    }),
  );
  const wallMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8d887e,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );

  for (const ch of MINOR_RIVER_CHANNELS) {
    const isUrban = ch.id === 'bharalu-river' || ch.id === 'bahini-river';
    const rGeo = track(createChannelRibbonGeometry(ch, 0.82, 1.0)); // raised slightly inside carved bed so visible from road!
    const rMesh = new THREE.Mesh(rGeo, isUrban ? urbanWaterMat : hillStreamMat);
    rMesh.name = ch.id;
    rMesh.receiveShadow = true;
    group.add(rMesh);

    if (ch.hasRetainingWall) {
      const wGeo = track(createChannelWallsGeometry(ch));
      const wMesh = new THREE.Mesh(wGeo, wallMat);
      wMesh.receiveShadow = true;
      group.add(wMesh);
    }
  }

  // Bharalumukh Sluice Gate complex where Bharalu River discharges into the Brahmaputra!
  const sluiceMat = track(new THREE.MeshStandardMaterial({ color: 0x7e7a72, roughness: 0.86, metalness: 0.1 }));
  const sluiceGate = new THREE.Mesh(track(new THREE.BoxGeometry(36, 7.2, 6.5)), sluiceMat);
  sluiceGate.position.set(-6438, 2.2, -4900);
  sluiceGate.rotation.y = 0.25;
  group.add(sluiceGate);

  // Deepor Beel Ramsar Freshwater Wetland Polygon
  const beelShape = new THREE.Shape();
  beelShape.moveTo(DEEPOR_BEEL_POLY[0][0], -DEEPOR_BEEL_POLY[0][1]);
  for (let i = 1; i < DEEPOR_BEEL_POLY.length; i++) {
    beelShape.lineTo(DEEPOR_BEEL_POLY[i][0], -DEEPOR_BEEL_POLY[i][1]);
  }
  beelShape.closePath();
  const beelGeo = track(new THREE.ShapeGeometry(beelShape, 8));
  beelGeo.rotateX(-Math.PI / 2);
  const bPos = beelGeo.attributes.position as THREE.BufferAttribute;
  const bUv = beelGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) bUv.setXY(i, bPos.getX(i) * 0.005, bPos.getZ(i) * 0.005);
  const beelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c5652,
      normalMap: textures.waterNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.18,
      metalness: 0.58,
      envMapIntensity: 1.3,
      side: THREE.DoubleSide,
    }),
  );
  const beelMesh = new THREE.Mesh(beelGeo, beelMat);
  beelMesh.position.y = 0.02;
  group.add(beelMesh);

  // Add subtle culvert side parapets wherever flat OSM roads cross Bharalu, Bahini, Basistha or Mora Bharalu!
  const parapetRailMat = track(new THREE.MeshStandardMaterial({ color: 0xd9d3c7, roughness: 0.78 }));
  const parapetGeo = track(new THREE.BoxGeometry(0.45, 1.05, 1.0));
  const culvertMats: THREE.Matrix4[] = [];
  // Build lightweight spatial grid of ground road segments so culvert parapets never block crossing roads
  const culvCell = 60;
  const groundSegGrid = new Map<string, number[]>();
  for (let si = 0; si < network.segments.length; si++) {
    const gs = network.segments[si];
    const gr = network.roads[gs.roadIndex];
    if (!gr || gr.br === 1 || gr.ly > 0) continue;
    const pad = gs.halfWidth + 2.0;
    const minX = Math.floor((Math.min(gs.ax, gs.bx) - pad) / culvCell);
    const maxX = Math.floor((Math.max(gs.ax, gs.bx) + pad) / culvCell);
    const minZ = Math.floor((Math.min(gs.az, gs.bz) - pad) / culvCell);
    const maxZ = Math.floor((Math.max(gs.az, gs.bz) + pad) / culvCell);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cz = minZ; cz <= maxZ; cz++) {
        const key = `${cx},${cz}`;
        let arr = groundSegGrid.get(key);
        if (!arr) {
          arr = [];
          groundSegGrid.set(key, arr);
        }
        arr.push(si);
      }
    }
  }
  const parapetHitsOtherRoad = (px: number, pz: number, ownRoadIdx: number): boolean => {
    const arr = groundSegGrid.get(`${Math.floor(px / culvCell)},${Math.floor(pz / culvCell)}`);
    if (!arr) return false;
    for (let k = 0; k < arr.length; k++) {
      const gs = network.segments[arr[k]];
      if (gs.roadIndex === ownRoadIdx) continue;
      const dx = gs.bx - gs.ax;
      const dz = gs.bz - gs.az;
      const t = Math.max(0, Math.min(1, ((px - gs.ax) * dx + (pz - gs.az) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(px - (gs.ax + dx * t), pz - (gs.az + dz * t)) < gs.halfWidth + 0.65) {
        return true;
      }
    }
    return false;
  };

  for (let rIdx = 0; rIdx < network.roads.length; rIdx++) {
    const road = network.roads[rIdx];
    if (road.br === 1 || road.ly > 0 || road.hw.endsWith('_link')) continue;
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = network.nodes[road.n[i]];
      const [bx, bz] = network.nodes[road.n[i + 1]];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 1.5) continue;
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      const ch = isInMinorRiverChannel(mx, mz, 3);
      if (!ch) continue;
      const len = Math.max(8, Math.min(44, segLen));
      const tx = (bx - ax) / segLen;
      const tz = (bz - az) / segLen;
      const yaw = Math.atan2(bx - ax, bz - az);
      const rx = -tz;
      const rz = tx;
      const hw = (network.roadClassifications[rIdx]?.effectiveWidth ?? road.w) * 0.5 + 0.6;
      for (const side of [-1, 1]) {
        const px = mx + rx * hw * side;
        const pz = mz + rz * hw * side;
        let blocked = false;
        for (const frac of [-0.45, -0.22, 0, 0.22, 0.45]) {
          if (parapetHitsOtherRoad(px + tx * len * frac, pz + tz * len * frac, rIdx)) {
            blocked = true;
            break;
          }
        }
        if (blocked) continue;
        dObj.position.set(px, 0.62, pz);
        dObj.rotation.set(0, yaw, 0);
        dObj.scale.set(1, 1, len);
        dObj.updateMatrix();
        culvertMats.push(dObj.matrix.clone());
      }
    }
  }
  if (culvertMats.length > 0) {
    const culvInst = new THREE.InstancedMesh(parapetGeo, parapetRailMat, culvertMats.length);
    for (let i = 0; i < culvertMats.length; i++) culvInst.setMatrixAt(i, culvertMats[i]);
    culvInst.instanceMatrix.needsUpdate = true;
    culvInst.computeBoundingSphere();
    group.add(culvInst);
  }

  // =========================================================================
  // 5. SARAIGHAT ROAD-AND-RAIL BRIDGE (JALUKBARI <-> AMINGAON / NORTH GUWAHATI)
  // =========================================================================
  const saraighat = buildSaraighatBridge(track, emissiveNightMats, colliders);
  group.add(saraighat);

  // =========================================================================
  // 6. FANCY BAZAAR GHAT <-> NORTH GUWAHATI FERRY TERMINALS (NO ROAD BRIDGE!)
  // =========================================================================
  const pontoonMat = track(new THREE.MeshStandardMaterial({ color: 0x3b4852, roughness: 0.6, metalness: 0.5 }));
  const canopyMat = track(new THREE.MeshStandardMaterial({ color: 0x1a5f7a, roughness: 0.48, metalness: 0.25 }));
  const deckWoodMat = track(new THREE.MeshStandardMaterial({ color: 0x735940, roughness: 0.9 }));

  const buildGhatTerminal = (x: number, z: number, facesNorth: boolean, title: string, sub: string) => {
    const gg = new THREE.Group();
    gg.position.set(x, 0, z);
    const dirZ = facesNorth ? -1 : 1;

    // Stepped concrete landing apron
    const pad = new THREE.Mesh(track(new THREE.BoxGeometry(36, 1.4, 24)), ghatStoneMat);
    pad.position.set(0, 0.2, 0);
    gg.add(pad);

    // Waiting passenger canopy shelter
    const shelterRoof = new THREE.Mesh(track(new THREE.BoxGeometry(20, 0.35, 9)), canopyMat);
    shelterRoof.position.set(0, 4.3, -dirZ * 3);
    gg.add(shelterRoof);
    const postGeo = track(new THREE.CylinderGeometry(0.14, 0.16, 4.2, 8));
    for (const px of [-8.5, -2.8, 2.8, 8.5]) {
      for (const pz of [-dirZ * 6.5, dirZ * 0.5]) {
        const post = new THREE.Mesh(postGeo, pontoonMat);
        post.position.set(px, 2.1, pz);
        gg.add(post);
      }
    }

    // Steel gangway & floating pontoon jutting into the Brahmaputra
    const gangway = new THREE.Mesh(track(new THREE.BoxGeometry(4.2, 0.32, 34)), deckWoodMat);
    gangway.position.set(0, 0.72, dirZ * 26);
    gangway.rotation.x = facesNorth ? 0.04 : -0.04;
    gg.add(gangway);
    const pontoon = new THREE.Mesh(track(new THREE.BoxGeometry(28, 1.6, 8.5)), pontoonMat);
    pontoon.position.set(0, 0.35, dirZ * 45);
    gg.add(pontoon);

    // Signage board
    const signTex = track(
      makeSignCanvas(768, 160, '#0d475d', '#f2bd46', [
        { text: title, color: '#ffffff', font: 'bold 34px sans-serif', y: 0.36 },
        { text: sub, color: '#f4d37e', font: 'bold 24px sans-serif', y: 0.72 },
      ]),
    );
    const signMesh = new THREE.Mesh(
      track(new THREE.PlaneGeometry(14.5, 3.0)),
      track(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4, side: THREE.DoubleSide })),
    );
    signMesh.position.set(0, 5.9, -dirZ * 3);
    gg.add(signMesh);
    group.add(gg);
  };

  buildGhatTerminal(
    FANCY_BAZAAR_GHAT_POS[0],
    -5885,
    true,
    'FANCY BAZAAR / KACHARI GHAT',
    'FERRY TO NORTH GUWAHATI & UMANANDA (NO ROAD BRIDGE)',
  );
  buildGhatTerminal(
    NORTH_GUWAHATI_GHAT_POS[0],
    -7530,
    false,
    'NORTH GUWAHATI FERRY GHAT',
    'উত্তৰ গুৱাহাটী · FERRY TO FANCY BAZAAR',
  );

  // Two active Assamese passenger ferries gliding across the Brahmaputra crossing!
  const ferryCrossing = FERRY_CROSSINGS[0];
  const ferryA = buildAssamFerry(track);
  const ferryB = buildAssamFerry(track);
  group.add(ferryA, ferryB);

  // =========================================================================
  // 7. DENSE OPTIMIZED HILL VEGETATION, BAMBOO, SHRUBS & ROCK OUTCROPS
  // =========================================================================
  const treeTrunkGeo = track(new THREE.CylinderGeometry(0.45, 0.72, 6.2, 6));
  treeTrunkGeo.translate(0, 3.1, 0);
  const treeLeafGeo = track(new THREE.PlaneGeometry(13.5, 11.2));
  treeLeafGeo.translate(0, 8.2, 0);
  const bambooGeo = track(new THREE.PlaneGeometry(9.0, 12.5));
  bambooGeo.translate(0, 6.25, 0);
  const rockGeo = track(new THREE.DodecahedronGeometry(6.5, 0));

  const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x523b28, roughness: 0.96 }));
  const leafMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.treeLeafAlpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.92,
    }),
  );
  const bambooMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.bambooAlpha,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.9,
    }),
  );
  const boulderMat = track(new THREE.MeshStandardMaterial({ color: 0x6f6457, roughness: 0.94, metalness: 0.04 }));

  const treeTransforms: THREE.Matrix4[] = [];
  const treeColors: THREE.Color[] = [];
  const bambooTransforms: THREE.Matrix4[] = [];
  const rockTransforms: THREE.Matrix4[] = [];
  const fPalette = [0xc2dab0, 0x9fc28e, 0xd4e4be, 0x8bb07d, 0xbad09c];

  // Scatter dense foliage & rocks across hill zones (Basistha, Narakasur, Hengrabari, Chandmari-Narengi, Nilachal-Bhootnath, North Guwahati)
  const scatterBoxes: [number, number, number, number, number][] = [
    [-10100, -7000, -4000, -2900, 340], // Nilachal & Bhootnath
    [-7500, -1900, -2100, -850, 420],   // Fatasil, Kalapahar & Narakasur
    [550, 2600, -3100, -700, 280],      // Hengrabari / Ganeshguri east
    [-3150, 5600, -6500, -3100, 580],   // Nabagraha, Chandmari, Noonmati, Narengi
    [-3500, 5500, 2600, 5400, 520],     // Basistha & Garbhanga foothills
    [-13500, -4200, -9600, -6400, 360], // North Guwahati hills & bank
    [-15600, -12400, 1000, 2650, 90],   // Deepor Beel riparian edges
  ];

  for (let bIdx = 0; bIdx < scatterBoxes.length; bIdx++) {
    const [x0, x1, z0, z1, count] = scatterBoxes[bIdx];
    for (let i = 0; i < count; i++) {
      const wx = x0 + hash2(bIdx * 1000 + i, 1.3) * (x1 - x0);
      const wz = z0 + hash2(bIdx * 1000 + i, 7.9) * (z1 - z0);
      if (isInsideLandmarkExclusion(wx, wz, 22)) continue;
      if (isInBrahmaputra(wx, wz, 24)) continue;
      if (isInDeeporBeel(wx, wz, -40)) continue;
      if (isInMinorRiverChannel(wx, wz, 14)) continue;
      const wy = getGuwahatiTerrainElevation(wx, wz);
      if (wy < 1.8 && bIdx !== 6) continue;
      const roadCheck = network.findNearestRoad(wx, wz, 1);
      if (roadCheck && roadCheck.dist < roadCheck.road.w * 0.5 + 16) continue;

      const s = 0.85 + hash2(i, bIdx * 17 + 3) * 1.15;
      const yaw = hash2(i, bIdx * 23 + 9) * Math.PI * 2;
      dObj.position.set(wx, wy - 0.55, wz);
      dObj.rotation.set(0, yaw, 0);
      dObj.scale.set(s, s * (0.9 + hash2(i, 5) * 0.25), s);
      dObj.updateMatrix();

      if (i % 7 === 0) {
        bambooTransforms.push(dObj.matrix.clone());
      } else {
        treeTransforms.push(dObj.matrix.clone());
        treeColors.push(new THREE.Color(fPalette[(i + bIdx) % fPalette.length]));
      }
      if (i % 13 === 0 && wy > 14) {
        dObj.scale.set(0.7 + hash2(i, 2) * 1.2, 0.45 + hash2(i, 6) * 0.5, 0.7 + hash2(i, 8) * 1.1);
        dObj.updateMatrix();
        rockTransforms.push(dObj.matrix.clone());
      }
    }
  }

  // Umananda Island trees
  for (let i = 0; i < 42; i++) {
    const ang = hash2(i, 91) * Math.PI * 2;
    const rad = 0.15 + hash2(i, 93) * 0.75;
    const wx = UMANANDA_POS[0] + Math.cos(ang) * 145 * rad;
    const wz = UMANANDA_POS[1] + Math.sin(ang) * 85 * rad;
    const wy = getGuwahatiTerrainElevation(wx, wz);
    if (wy < 2.0) continue;
    dObj.position.set(wx, wy - 0.4, wz);
    dObj.rotation.set(0, hash2(i, 97) * Math.PI, 0);
    dObj.scale.setScalar(0.8 + hash2(i, 99) * 0.65);
    dObj.updateMatrix();
    treeTransforms.push(dObj.matrix.clone());
    treeColors.push(new THREE.Color(fPalette[i % fPalette.length]));
  }

  // Basistha rocky boulders lining the hill stream banks
  for (let i = 0; i < BASISTHA_CHANNEL.points.length - 1; i++) {
    const [ax, az] = BASISTHA_CHANNEL.points[i];
    const [bx, bz] = BASISTHA_CHANNEL.points[i + 1];
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      const side = k % 2 === 0 ? 1 : -1;
      const wx = ax + (bx - ax) * t + side * (BASISTHA_CHANNEL.widths[i] * 0.5 + 3.5 + hash2(i, k) * 5);
      const wz = az + (bz - az) * t + hash2(k, i) * 6 - 3;
      const wy = getGuwahatiTerrainElevation(wx, wz);
      dObj.position.set(wx, wy - 0.35, wz);
      dObj.rotation.set(hash2(i, k) * 0.4, hash2(k, 3) * Math.PI, 0);
      dObj.scale.set(0.35 + hash2(i, k + 2) * 0.45, 0.22 + hash2(k, 8) * 0.25, 0.35 + hash2(k, 5) * 0.4);
      dObj.updateMatrix();
      rockTransforms.push(dObj.matrix.clone());
    }
  }

  if (treeTransforms.length > 0) {
    const tInst = new THREE.InstancedMesh(treeTrunkGeo, trunkMat, treeTransforms.length);
    const lInstA = new THREE.InstancedMesh(treeLeafGeo, leafMat, treeTransforms.length);
    const lInstB = new THREE.InstancedMesh(treeLeafGeo, leafMat, treeTransforms.length);
    const rot90 = new THREE.Matrix4().makeRotationY(Math.PI * 0.5);
    const m2 = new THREE.Matrix4();
    for (let i = 0; i < treeTransforms.length; i++) {
      tInst.setMatrixAt(i, treeTransforms[i]);
      lInstA.setMatrixAt(i, treeTransforms[i]);
      m2.multiplyMatrices(treeTransforms[i], rot90);
      lInstB.setMatrixAt(i, m2);
      lInstA.setColorAt(i, treeColors[i]);
      lInstB.setColorAt(i, treeColors[i]);
    }
    for (const im of [tInst, lInstA, lInstB]) {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      group.add(im);
    }
  }
  if (bambooTransforms.length > 0) {
    const bInst = new THREE.InstancedMesh(bambooGeo, bambooMat, bambooTransforms.length);
    for (let i = 0; i < bambooTransforms.length; i++) bInst.setMatrixAt(i, bambooTransforms[i]);
    bInst.instanceMatrix.needsUpdate = true;
    bInst.computeBoundingSphere();
    group.add(bInst);
  }
  if (rockTransforms.length > 0) {
    const rInst = new THREE.InstancedMesh(rockGeo, boulderMat, rockTransforms.length);
    for (let i = 0; i < rockTransforms.length; i++) rInst.setMatrixAt(i, rockTransforms[i]);
    rInst.instanceMatrix.needsUpdate = true;
    rInst.computeBoundingSphere();
    group.add(rInst);
  }

  // North Guwahati riverfront settlements (grounded Assam houses along Amingaon & North Guwahati road)
  const ngHouseGeo = track(new THREE.BoxGeometry(11.5, 5.2, 8.8));
  ngHouseGeo.translate(0, 2.6, 0);
  const ngRoofGeo = track(new THREE.ConeGeometry(8.2, 3.2, 4));
  ngRoofGeo.rotateY(Math.PI / 4);
  ngRoofGeo.translate(0, 6.75, 0);
  const ngHouseMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.buildingAssamHouse,
      normalMap: textures.buildingAssamHouseNormal,
      roughness: 0.88,
    }),
  );
  const ngRoofMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.corrugatedRoof,
      color: 0xa44b38,
      roughness: 0.65,
      metalness: 0.25,
    }),
  );
  const ngClearance = new RoadClearanceIndex(network);
  const ngPlacements: { x: number; z: number; yaw: number; s: number }[] = [];
  for (let i = 0; i < 65; i++) {
    const wx = -11400 + hash2(i, 41) * 5900;
    const nBank = getBrahmaputraNorthZ(wx);
    const wz = nBank - 140 - hash2(i, 43) * 520;
    const wy = getGuwahatiTerrainElevation(wx, wz);
    if (wy > 6.5) continue;
    const s = 0.8 + hash2(i, 51) * 0.65;
    const yaw = hash2(i, 53) * Math.PI;
    if (ngClearance.checkObb(wx, wz, yaw, 5.75 * s, 4.4 * s, 3.0).overlaps) continue;
    if (isInsideAnyWater(wx, wz, 8)) continue;
    ngPlacements.push({ x: wx, z: wz, yaw, s });
  }
  if (ngPlacements.length > 0) {
    const hInst = new THREE.InstancedMesh(ngHouseGeo, ngHouseMat, ngPlacements.length);
    const rfInst = new THREE.InstancedMesh(ngRoofGeo, ngRoofMat, ngPlacements.length);
    for (let i = 0; i < ngPlacements.length; i++) {
      const { x: wx, z: wz, yaw, s } = ngPlacements[i];
      const wy = getGuwahatiTerrainElevation(wx, wz);
      dObj.position.set(wx, Math.max(0, wy - 0.1), wz);
      dObj.rotation.set(0, yaw, 0);
      dObj.scale.set(s, 0.85 + hash2(i, 55) * 0.45, s);
      dObj.updateMatrix();
      hInst.setMatrixAt(i, dObj.matrix);
      rfInst.setMatrixAt(i, dObj.matrix);
    }
    hInst.instanceMatrix.needsUpdate = true;
    rfInst.instanceMatrix.needsUpdate = true;
    hInst.computeBoundingSphere();
    rfInst.computeBoundingSphere();
    group.add(hInst, rfInst);
  }

  // Reusable color helpers for GC-free per-frame weather/time river updates
  const targetWaterCol = new THREE.Color();
  const targetBeelCol = new THREE.Color();

  return {
    group,
    colliders,
    emissiveNightMats,
    update: (dt: number, elapsed: number, weather: WeatherMode, timeOfDay: TimeOfDay) => {
      // Animate Brahmaputra & tributary water ripple flow
      const isMonsoon = weather === 'monsoon';
      const isRain = weather === 'rain' || isMonsoon;
      const flowSpeed = isMonsoon ? 0.056 : isRain ? 0.036 : 0.022;
      textures.waterNormal.offset.x += dt * flowSpeed; // Brahmaputra flows west (-X)
      textures.waterNormal.offset.y += dt * (isMonsoon ? 0.015 : 0.006);

      // Realistic river tint & monsoon surge level
      if (timeOfDay === 'night') {
        targetWaterCol.setHex(isMonsoon ? 0x201d19 : 0x0f2030);
        targetBeelCol.setHex(0x102122);
      } else if (isMonsoon) {
        // Silty muddy Brahmaputra monsoon surge!
        targetWaterCol.setHex(0x635541);
        targetBeelCol.setHex(0x3a4a3f);
      } else if (isRain) {
        targetWaterCol.setHex(0x3f5359);
        targetBeelCol.setHex(0x2d4a48);
      } else if (timeOfDay === 'sunset') {
        targetWaterCol.setHex(0x475664);
        targetBeelCol.setHex(0x30494a);
      } else {
        targetWaterCol.setHex(0x255b73);
        targetBeelCol.setHex(0x2c5652);
      }
      brahmaMat.color.lerp(targetWaterCol, Math.min(1, dt * 1.8));
      beelMat.color.lerp(targetBeelCol, Math.min(1, dt * 1.8));
      brahmaMat.normalScale.setScalar(isMonsoon ? 1.55 : isRain ? 1.25 : 0.92);
      const targetWaterY = isMonsoon ? 0.95 : isRain ? 0.42 : 0.04;
      brahmaMesh.position.y += (targetWaterY - brahmaMesh.position.y) * Math.min(1, dt * 1.2);

      // Animate both Assamese passenger ferries smoothly shuttling between Fancy Bazaar & North Guwahati
      const southZ = -5865;
      const northZ = -7455;
      const baseX = ferryCrossing.southGhat[0];
      const phaseA = (elapsed * 0.028) % 2;
      const tA = phaseA <= 1 ? phaseA : 2 - phaseA;
      ferryA.position.set(baseX - 24, brahmaMesh.position.y + Math.sin(elapsed * 1.8) * 0.08, southZ + (northZ - southZ) * tA);
      ferryA.rotation.y = phaseA <= 1 ? 0 : Math.PI;
      ferryA.rotation.z = Math.sin(elapsed * 1.4) * 0.015;

      const phaseB = (elapsed * 0.028 + 1.0) % 2;
      const tB = phaseB <= 1 ? phaseB : 2 - phaseB;
      ferryB.position.set(baseX + 46, brahmaMesh.position.y + Math.sin(elapsed * 1.7 + 1) * 0.08, southZ + (northZ - southZ) * tB);
      ferryB.rotation.y = phaseB <= 1 ? 0 : Math.PI;
      ferryB.rotation.z = Math.sin(elapsed * 1.3 + 2) * 0.015;
    },
  };
}
