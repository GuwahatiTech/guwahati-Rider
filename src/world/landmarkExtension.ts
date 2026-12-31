import type { GuwahatiOsmDataset, Landmark, OsmRoad } from '../game/types';

export const ORIGIN = {
  lat: 26.135,
  lon: 91.794,
  mPerLat: 110790,
  mPerLon: 99938.49,
};

export function latLonToWorld(lat: number, lon: number): [number, number] {
  return [
    Number(((lon - ORIGIN.lon) * ORIGIN.mPerLon).toFixed(1)),
    Number((-(lat - ORIGIN.lat) * ORIGIN.mPerLat).toFixed(1)),
  ];
}

// Exact real-world geographical references
export const KAMAKHYA_LATLON = { lat: 26.166426, lon: 91.705509 };
export const STATION_LATLON = { lat: 26.1821, lon: 91.7504 };
export const AIRPORT_LATLON = { lat: 26.11133, lon: 91.58532 };
export const MALIGAON_LATLON = { lat: 26.1585, lon: 91.7055 };
export const JALUKBARI_LATLON = { lat: 26.1476, lon: 91.6626 };
export const AZARA_LATLON = { lat: 26.1225, lon: 91.6130 };

export const KAMAKHYA_POS = latLonToWorld(KAMAKHYA_LATLON.lat, KAMAKHYA_LATLON.lon);
export const STATION_POS = latLonToWorld(STATION_LATLON.lat, STATION_LATLON.lon);
export const AIRPORT_POS = latLonToWorld(AIRPORT_LATLON.lat, AIRPORT_LATLON.lon);
export const MALIGAON_POS = latLonToWorld(MALIGAON_LATLON.lat, MALIGAON_LATLON.lon);
export const JALUKBARI_POS = latLonToWorld(JALUKBARI_LATLON.lat, JALUKBARI_LATLON.lon);
export const AZARA_POS = latLonToWorld(AZARA_LATLON.lat, AZARA_LATLON.lon);

/** Peak plateau elevation (meters) of Nilachal Hill at Kamakhya Temple courtyard & parking plaza */
export const NILACHAL_SUMMIT_Y = 58.0;

/** Center of Nilachal Hill massif (shifted slightly around temple + parking plaza) */
export const NILACHAL_CENTER: [number, number] = [KAMAKHYA_POS[0] + 20, KAMAKHYA_POS[1] + 55];

/** Airport runway 02/20 heading (real ~020° magnetic, i.e., angled 20° clockwise from north) */
export const AIRPORT_RUNWAY_ANGLE = (20 * Math.PI) / 180;
/** Center of the runway airside strip positioned west-southwest of the terminal */
export const AIRPORT_RUNWAY_CENTER: [number, number] = [AIRPORT_POS[0] - 320, AIRPORT_POS[1] + 10];
export const AIRPORT_RUNWAY_LENGTH = 1750;
export const AIRPORT_RUNWAY_WIDTH = 44;

/** Oriented bounding box for collision restriction & procedural building exclusion */
export interface OrientedRectZone {
  id: string;
  label: string;
  cx: number;
  cz: number;
  halfW: number; // along local X
  halfL: number; // along local Z
  angle: number; // yaw rotation radians (same convention as Three.js rotation.y)
}

/** Restricted zones preventing road vehicles from entering railway tracks or airport airside */
export const RESTRICTED_ZONES: OrientedRectZone[] = [
  {
    id: 'guwahati-rail-tracks',
    label: 'Guwahati Railway Station Tracks (Restricted)',
    cx: STATION_POS[0] + 45,
    cz: STATION_POS[1] + 34,
    halfW: 155,
    halfL: 48,
    angle: 0.08,
  },
  {
    id: 'lgbi-airport-airside',
    label: 'LGBI Airport Airside & Runway (Restricted)',
    cx: AIRPORT_RUNWAY_CENTER[0] + 95,
    cz: AIRPORT_RUNWAY_CENTER[1],
    halfW: 165,
    halfL: 920,
    angle: AIRPORT_RUNWAY_ANGLE,
  },
];

/** Exclusion zones where random generic OSM/procedural buildings & trees must NOT spawn */
export const LANDMARK_EXCLUSION_ZONES: OrientedRectZone[] = [
  {
    id: 'kamakhya-complex-excl',
    label: 'Kamakhya Temple Complex',
    cx: KAMAKHYA_POS[0] + 20,
    cz: KAMAKHYA_POS[1] + 35,
    halfW: 145,
    halfL: 165,
    angle: 0,
  },
  {
    id: 'guwahati-station-excl',
    label: 'Guwahati Railway Station Precinct',
    cx: STATION_POS[0] + 30,
    cz: STATION_POS[1] + 10,
    halfW: 195,
    halfL: 98,
    angle: 0.08,
  },
  {
    id: 'lgbi-airport-excl',
    label: 'LGBI Airport Campus',
    cx: AIRPORT_POS[0] - 180,
    cz: AIRPORT_POS[1] + 10,
    halfW: 360,
    halfL: 1020,
    angle: AIRPORT_RUNWAY_ANGLE,
  },
  {
    id: 'fancy-bazaar-ghat-excl',
    label: 'Fancy Bazaar / Kachari Ghat Riverfront',
    cx: -5246,
    cz: -5920,
    halfW: 60,
    halfL: 95,
    angle: 0,
  },
];

/** Point-in-oriented-rect test (with optional padding margin) */
export function isPointInOrientedRect(x: number, z: number, zone: OrientedRectZone, pad = 0): boolean {
  const dx = x - zone.cx;
  const dz = z - zone.cz;
  const c = Math.cos(zone.angle);
  const s = Math.sin(zone.angle);
  // Transform world delta into zone local frame
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  return Math.abs(lx) <= zone.halfW + pad && Math.abs(lz) <= zone.halfL + pad;
}

/** Checks if a world position falls inside any landmark footprint exclusion zone */
export function isInsideLandmarkExclusion(x: number, z: number, pad = 12): boolean {
  for (let i = 0; i < LANDMARK_EXCLUSION_ZONES.length; i++) {
    if (isPointInOrientedRect(x, z, LANDMARK_EXCLUSION_ZONES[i], pad)) return true;
  }
  return false;
}

/** Pushes a road vehicle cleanly outside railway tracks or airport airside security fences */
export function resolveRestrictedZones(
  state: { x: number; z: number; speed: number; collidedSpeedDrop: number },
  vehicleRadius: number,
): { hit: boolean; zoneId: string | null } {
  for (let i = 0; i < RESTRICTED_ZONES.length; i++) {
    const z = RESTRICTED_ZONES[i];
    const dx = state.x - z.cx;
    const dz = state.z - z.cz;
    const c = Math.cos(z.angle);
    const s = Math.sin(z.angle);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;
    const hw = z.halfW + vehicleRadius;
    const hl = z.halfL + vehicleRadius;
    if (Math.abs(lx) < hw && Math.abs(lz) < hl) {
      const penX = hw - Math.abs(lx);
      const penZ = hl - Math.abs(lz);
      let newLx = lx;
      let newLz = lz;
      if (penX < penZ) {
        newLx = lx >= 0 ? hw : -hw;
      } else {
        newLz = lz >= 0 ? hl : -hl;
      }
      state.x = z.cx + (newLx * c + newLz * s);
      state.z = z.cz + (-newLx * s + newLz * c);
      state.collidedSpeedDrop = Math.max(state.collidedSpeedDrop, Math.abs(state.speed) * 0.45);
      state.speed *= 0.25;
      return { hit: true, zoneId: z.id };
    }
  }
  return { hit: false, zoneId: null };
}

/**
 * Smooth analytical terrain height function for Nilachal Hill (Kamakhya Temple massif).
 * Flat summit plateau holds the temple complex & parking plaza at NILACHAL_SUMMIT_Y.
 * Gently slopes down to ground level (y = 0) beyond radius ~640m without burying Maligaon/AT Road.
 */
export function getNilachalTerrainElevation(x: number, z: number): number {
  const dx = (x - NILACHAL_CENTER[0]) / 1.12;
  const dz = (z - NILACHAL_CENTER[1]) / 0.92;
  const dist = Math.hypot(dx, dz);
  const flatR = 138;
  const outerR = 620;
  if (dist >= outerR) return 0;
  if (dist <= flatR) return NILACHAL_SUMMIT_Y;

  const t = (dist - flatR) / (outerR - flatR);
  // Smooth raised-cosine ridge profile with subtle natural shoulder modulation
  const base = 0.5 * (1 + Math.cos(t * Math.PI));
  const ang = Math.atan2(dz, dx);
  const ridge = Math.sin(ang * 3 + 0.7) * 0.08 + Math.cos(ang * 5 - 0.4) * 0.04;
  const shape = Math.pow(base, 1.35) * (1 + ridge * Math.sin(t * Math.PI));
  return Math.max(0, Math.min(NILACHAL_SUMMIT_Y, NILACHAL_SUMMIT_Y * shape));
}

export interface ExtendedOsmResult {
  dataset: GuwahatiOsmDataset;
  customNodeElevations: Map<number, number>;
  stationForecourtPos: [number, number];
  kamakhyaParkingPos: [number, number];
  airportForecourtPos: [number, number];
  kamakhyaGateNode: number;
  maligaonNode: number;
  azaraNode: number;
}

/**
 * Deterministically extends the real Guwahati Phase 2 OSM dataset with:
 * - Assam Trunk Road -> Maligaon Chariali -> Adabari -> Jalukbari (divided 2+2)
 * - Kamakhya Temple winding uphill approach road climbing Nilachal Hill to Temple Parking Plaza
 * - Guwahati Railway Station approach loop connecting Panbazar & Paltan Bazaar / G.S. Road
 * - NH-27/17 Jalukbari -> Dharapur -> Azara -> LGBI Airport Borjhar divided 2+2 highway & terminal forecourt
 */
export function buildExtendedGuwahatiDataset(base: GuwahatiOsmDataset): ExtendedOsmResult {
  const nodes: [number, number][] = base.nodes.map((p) => [p[0], p[1]]);
  const roads: OsmRoad[] = base.roads.map((r) => ({ ...r, n: [...r.n] }));
  const landmarks: Landmark[] = base.landmarks.map((l) => ({ ...l }));
  const customNodeElevations = new Map<number, number>();

  const addNode = (x: number, z: number, elev?: number): number => {
    const idx = nodes.length;
    nodes.push([Number(x.toFixed(1)), Number(z.toFixed(1))]);
    if (elev !== undefined) customNodeElevations.set(idx, elev);
    return idx;
  };
  const addLL = (lat: number, lon: number, elev?: number): number => {
    const [x, z] = latLonToWorld(lat, lon);
    return addNode(x, z, elev);
  };
  const addRoad = (name: string, hw: string, ow: number, w: number, n: number[], br = 0, ly = 0): number => {
    const idx = roads.length;
    roads.push({ id: 900000000 + idx, name, hw, ow, w, n, br, ly });
    return idx;
  };

  // Helper to build paired divided 2+2 one-way carriageways (Indian Left-Hand Traffic)
  // forward = westbound/outgoing chain, return = eastbound/incoming chain
  const buildDividedChain = (
    name: string,
    pts: [number, number][],
    sepHalf: number,
    startFwd: number,
    startRet: number,
    hw = 'primary',
    w = 7.4,
  ): { fwdNodes: number[]; retNodes: number[] } => {
    const fwdNodes: number[] = [startFwd];
    const retNodes: number[] = [startRet];
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      const [prevX, prevZ] = i === 0 ? nodes[startFwd] : pts[i - 1];
      const [nextX, nextZ] = i === pts.length - 1 ? pts[i] : pts[i + 1];
      let tx = nextX - prevX;
      let tz = nextZ - prevZ;
      const l = Math.hypot(tx, tz) || 1;
      tx /= l;
      tz /= l;
      // Indian Left-Hand Traffic: left of forward vector (tx, tz) is (tz, -tx)
      const leftX = tz;
      const leftZ = -tx;
      fwdNodes.push(addNode(px + leftX * sepHalf, pz + leftZ * sepHalf));
      retNodes.push(addNode(px - leftX * sepHalf, pz - leftZ * sepHalf));
    }
    addRoad(name, hw, 1, w, fwdNodes);
    addRoad(name, hw, 1, w, [...retNodes].reverse());
    return { fwdNodes, retNodes };
  };

  // =========================================================================
  // 1. ASSAM TRUNK ROAD EXTENSION: Bharalumukh -> Kamakhya Gate -> Maligaon -> Jalukbari
  // =========================================================================
  // Existing western endpoints: node 5599 (westbound end at -7785.8,-3263.3) & 5467 (eastbound start at -7794.5,-3270.5)
  const atCenterPts: [number, number][] = [
    [-8120, -3040], // Kamakhya Gate / Foot of Nilachal Hill
    [-8480, -2805],
    [MALIGAON_POS[0], MALIGAON_POS[1]], // Maligaon Chariali (26.1585, 91.7055)
    [-9380, -2420], // Gosala / Kamakhya Rail Gate area
    [-10150, -2140], // Adabari
    [-11200, -1840], // Lankeshwar / Pandu link
    [-12220, -1580],
    [JALUKBARI_POS[0], JALUKBARI_POS[1]], // Jalukbari Rotary (26.1476, 91.6626)
  ];
  const atChain = buildDividedChain('Assam Trunk Road', atCenterPts, 5.2, 5599, 5467, 'trunk', 7.6);
  const kamakhyaGateFwd = atChain.fwdNodes[1];
  const kamakhyaGateRet = atChain.retNodes[1];
  const maligaonFwd = atChain.fwdNodes[3];
  const maligaonRet = atChain.retNodes[3];
  const adabariFwd = atChain.fwdNodes[5];
  const adabariRet = atChain.retNodes[5];
  const jalukbariFwd = atChain.fwdNodes[8];
  const jalukbariRet = atChain.retNodes[8];

  // Cross-links (median openings / junctions) at Kamakhya Gate, Maligaon, Adabari, Jalukbari
  addRoad('Kamakhya Gate Crossing', 'secondary', 0, 8.2, [kamakhyaGateFwd, kamakhyaGateRet]);
  addRoad('Maligaon Chariali', 'secondary', 0, 8.8, [maligaonFwd, maligaonRet]);
  addRoad('Adabari Junction', 'secondary', 0, 8.0, [adabariFwd, adabariRet]);
  addRoad('Jalukbari Rotary', 'trunk', 0, 9.5, [jalukbariFwd, jalukbariRet]);

  // =========================================================================
  // 2. KAMAKHYA TEMPLE, NILACHAL HILL (Winding Uphill Approach Road + Parking)
  // =========================================================================
  // Winds gently around the south-east and east flanks of Nilachal Hill from Kamakhya Gate (y=0.06) to Parking Plaza (y=58m)
  const kamakhyaParkingPos: [number, number] = [KAMAKHYA_POS[0] + 62, KAMAKHYA_POS[1] + 92];
  const kamakhyaWaypoints: [number, number, number][] = [
    [-8220, -3100, 3.0],
    [-8335, -3180, 7.5],
    [-8460, -3275, 13.0],
    [-8545, -3395, 19.5],
    [-8520, -3525, 25.5], // gentle eastern curve
    [-8455, -3610, 30.5], // hairpin 1 outer swing
    [-8535, -3685, 35.5], // climbing north-west
    [-8670, -3665, 41.0],
    [-8740, -3565, 46.5],
    [-8685, -3465, 51.5], // upper switchback overlooking hill
    [-8710, -3370, 55.2],
    [-8745, -3348, NILACHAL_SUMMIT_Y],
    [kamakhyaParkingPos[0], kamakhyaParkingPos[1], NILACHAL_SUMMIT_Y],
  ];
  const kRoadNodes: number[] = [kamakhyaGateFwd];
  for (const [kx, kz, ke] of kamakhyaWaypoints) {
    kRoadNodes.push(addNode(kx, kz, ke));
  }
  addRoad('Kamakhya Temple Road', 'secondary', 0, 7.6, kRoadNodes);

  // Parking Plaza turnaround loop right below Kamakhya Temple grand entrance gate
  const kpA = kRoadNodes[kRoadNodes.length - 1];
  const kpB = addNode(kamakhyaParkingPos[0] + 24, kamakhyaParkingPos[1] - 18, NILACHAL_SUMMIT_Y);
  const kpC = addNode(kamakhyaParkingPos[0] + 4, kamakhyaParkingPos[1] - 32, NILACHAL_SUMMIT_Y);
  const kpD = addNode(kamakhyaParkingPos[0] - 20, kamakhyaParkingPos[1] - 16, NILACHAL_SUMMIT_Y);
  addRoad('Kamakhya Parking Plaza', 'service', 0, 8.8, [kpA, kpB, kpC, kpD, kpA]);

  // Also link Maligaon side road (Kamakhya Nursery / Durgasarobar spur) so routes from Maligaon feel authentic
  const maligaonHillLink = addNode(-8595, -2960, 0.06);
  const durgaLink = addNode(-8495, -3170, 6.0);
  addRoad('Durgasarobar Approach', 'secondary', 0, 7.2, [maligaonFwd, maligaonHillLink, durgaLink, kRoadNodes[3]]);

  // =========================================================================
  // 3. GUWAHATI RAILWAY STATION, PALTAN BAZAAR (Approach Loop, NO Track Crossings)
  // =========================================================================
  // North approach connects to Panbazar/Station Road node 5489 (-4396.3, -5332.6)
  // South approach connects to Paltan Bazaar / G.S. Road nodes 5145 (-4346.9,-5083.1) & 5146 (-4311.8,-5086.6)
  // Forecourt sits north of the railway tracks at (-4357.3, -5218.2)
  const stNorthNode = 5489;
  const stSouthNode = 5145;
  const stForecourtCenter: [number, number] = [STATION_POS[0] - 14, STATION_POS[1] - 46];
  const stEntryW = addNode(stForecourtCenter[0] - 58, stForecourtCenter[1] - 14, 0.06);
  const stForecourtMid = addNode(stForecourtCenter[0], stForecourtCenter[1], 0.06);
  const stForecourtE = addNode(stForecourtCenter[0] + 62, stForecourtCenter[1] + 6, 0.06);
  const stDropLoopS = addNode(stForecourtCenter[0] + 40, stForecourtCenter[1] + 24, 0.06);
  const stDropLoopSW = addNode(stForecourtCenter[0] - 44, stForecourtCenter[1] + 18, 0.06);
  // Perimeter link on the far WEST edge outside the tracks connecting G.S. Road to Station forecourt (never crosses tracks!)
  const stWestBypass1 = addNode(STATION_POS[0] - 126, STATION_POS[1] + 95, 0.06);
  const stWestBypass2 = addNode(STATION_POS[0] - 132, STATION_POS[1] + 24, 0.06);
  const stWestBypass3 = addNode(STATION_POS[0] - 124, STATION_POS[1] - 42, 0.06);
  const stPanbazarSpur = addNode(STATION_POS[0] - 78, STATION_POS[1] - 96, 0.06);

  addRoad('Station Road', 'secondary', 0, 9.2, [stNorthNode, stPanbazarSpur, stEntryW, stForecourtMid, stForecourtE]);
  addRoad('Guwahati Station Forecourt', 'service', 0, 8.6, [stForecourtE, stDropLoopS, stDropLoopSW, stEntryW]);
  // Connects south G.S. Road / Paltan Bazaar around the west perimeter outside restricted track fence
  addRoad('Paltan Bazaar Station Approach', 'secondary', 0, 8.8, [stSouthNode, stWestBypass1, stWestBypass2, stWestBypass3, stEntryW]);

  // =========================================================================
  // 4. LOKPRIYA GOPINATH BORDOLOI INTERNATIONAL AIRPORT, BORJHAR, AZARA
  // =========================================================================
  // Real NH-27 / NH-17 divided 2+2 highway from Jalukbari -> Dharapur -> Azara -> Borjhar Airport Gate
  const airportHighwayPts: [number, number][] = [
    [-14150, -780], // Jalukbari West / University
    [-15280, -80], // Garigaon / Dharapur
    [-16550, 620],
    [-17420, 1080],
    [AZARA_POS[0], AZARA_POS[1]], // Azara (26.1225, 91.6130)
    [-19020, 1780],
    [-19860, 2180], // Airport Road / VIP Junction Borjhar
    [AIRPORT_POS[0] + 195, AIRPORT_POS[1] + 45], // Airport Main Security Gate
  ];
  const nhChain = buildDividedChain('NH-17 Airport Highway', airportHighwayPts, 5.4, jalukbariFwd, jalukbariRet, 'trunk', 7.6);
  const azaraFwd = nhChain.fwdNodes[5];
  const azaraRet = nhChain.retNodes[5];
  const borjharGateFwd = nhChain.fwdNodes[8];
  const borjharGateRet = nhChain.retNodes[8];

  addRoad('Azara Chariali', 'secondary', 0, 8.2, [azaraFwd, azaraRet]);
  addRoad('Airport Security Gate', 'secondary', 0, 8.8, [borjharGateFwd, borjharGateRet]);

  // Terminal Departure / Arrival Divided Approach Loop (east side of terminal, strictly outside airside security fence)
  const cosA = Math.cos(AIRPORT_RUNWAY_ANGLE);
  const sinA = Math.sin(AIRPORT_RUNWAY_ANGLE);
  const toAptWorld = (lx: number, lz: number): [number, number] => [
    AIRPORT_POS[0] + (lx * cosA + lz * sinA),
    AIRPORT_POS[1] + (-lx * sinA + lz * cosA),
  ];
  const [afX, afZ] = toAptWorld(62, 0);
  const [afNX, afNZ] = toAptWorld(66, -150);
  const [afSX, afSZ] = toAptWorld(66, 150);
  const [apPX, apPZ] = toAptWorld(126, 0);
  const [apPNX, apPNZ] = toAptWorld(126, -110);
  const [apPSX, apPSZ] = toAptWorld(126, 110);

  const aptN = addNode(afNX, afNZ, 0.06);
  const aptDrop = addNode(afX, afZ, 0.06);
  const aptS = addNode(afSX, afSZ, 0.06);
  const aptParkS = addNode(apPSX, apPSZ, 0.06);
  const aptPark = addNode(apPX, apPZ, 0.06);
  const aptParkN = addNode(apPNX, apPNZ, 0.06);

  addRoad('LGBI Airport Departure Road', 'primary', 0, 8.6, [borjharGateFwd, aptN, aptDrop, aptS, borjharGateRet]);
  addRoad('LGBI Airport Parking Loop', 'service', 0, 8.0, [aptS, aptParkS, aptPark, aptParkN, aptN]);

  // =========================================================================
  // 5. SARAIGHAT ROAD-AND-RAIL BRIDGE & NORTH GUWAHATI / AMINGAON NETWORK
  //    (NO direct road bridge from Fancy Bazaar to North Guwahati — ferry only!)
  // =========================================================================
  const sgSouth = latLonToWorld(26.1668, 91.6684); // Pandu / Jalukbari south abutment
  const sgNorth = latLonToWorld(26.1832, 91.6758); // Amingaon north abutment
  const amingaonPos = latLonToWorld(26.1912, 91.6798);
  const northGhyCenter = latLonToWorld(26.2008, 91.7215);
  const northGhyGhat = latLonToWorld(26.2008, 91.7418);
  const fancyGhatPos = latLonToWorld(26.1862, 91.7415);
  const umanandaPos = latLonToWorld(26.1964, 91.7448);
  const basisthaTemplePos = latLonToWorld(26.1032, 91.8152);
  const deeporBeelPos = latLonToWorld(26.1205, 91.6560);

  // Approach from Jalukbari Rotary northwards to Saraighat South Abutment (smooth ramp up to 18m deck!)
  const sgAppS1 = addNode(-12980, -2060, 0.06);
  const sgAppS2 = addNode(-12800, -2680, 4.2);
  const sgAppS3 = addNode(-12665, -3150, 11.4);
  const sgDeckS = addNode(sgSouth[0], sgSouth[1], 18.0);
  // Span intermediate deck nodes strictly at y = 18.0m across the Brahmaputra gorge
  const sgDeckM1 = addNode(sgSouth[0] + (sgNorth[0] - sgSouth[0]) * 0.25, sgSouth[1] + (sgNorth[1] - sgSouth[1]) * 0.25, 18.0);
  const sgDeckM2 = addNode(sgSouth[0] + (sgNorth[0] - sgSouth[0]) * 0.5, sgSouth[1] + (sgNorth[1] - sgSouth[1]) * 0.5, 18.0);
  const sgDeckM3 = addNode(sgSouth[0] + (sgNorth[0] - sgSouth[0]) * 0.75, sgSouth[1] + (sgNorth[1] - sgSouth[1]) * 0.75, 18.0);
  const sgDeckN = addNode(sgNorth[0], sgNorth[1], 18.0);
  // North bank ramp down cleanly into Amingaon
  const sgAppN1 = addNode(-11680, -5620, 11.2);
  const sgAppN2 = addNode(-11540, -5920, 4.4);
  const amingaonNode = addNode(amingaonPos[0], amingaonPos[1], 0.06);

  addRoad('Saraighat Approach South', 'trunk', 0, 11.2, [jalukbariFwd, sgAppS1, sgAppS2, sgAppS3, sgDeckS]);
  addRoad('Saraighat Bridge', 'trunk', 0, 11.6, [sgDeckS, sgDeckM1, sgDeckM2, sgDeckM3, sgDeckN], 1, 2);
  addRoad('Saraighat Approach North', 'trunk', 0, 11.2, [sgDeckN, sgAppN1, sgAppN2, amingaonNode]);

  // Connect Amingaon eastward across North Guwahati (also linking existing Kumar Bhaskar Varma Setu north end 5812/5862!)
  const ngWest1 = addNode(-10620, -6480, 0.06);
  const ngWest2 = addNode(-10120, -7620, 0.06);
  const ngKBLink = addNode(-9560, -8850, 0.06);
  // Keep 5812 & 5862 connected smoothly on North Guwahati side
  addRoad('Amingaon–North Guwahati Road', 'primary', 0, 9.6, [amingaonNode, ngWest1, ngWest2, ngKBLink, 5812]);
  addRoad('North Guwahati Link Road', 'primary', 0, 9.6, [5862, ngKBLink]);

  // North Guwahati Riverfront & Rajaduar Ferry Ghat Road
  const ngMid1 = addNode(-8720, -8560, 0.06);
  const ngMid2 = addNode(-7950, -7920, 0.06);
  const ngCenterNode = addNode(northGhyCenter[0], northGhyCenter[1], 0.06);
  const ngEast1 = addNode(-6180, -7340, 0.06);
  const ngGhatNode = addNode(northGhyGhat[0], -7540, 0.06);
  addRoad('North Guwahati Riverfront Road', 'secondary', 0, 8.6, [ngKBLink, ngMid1, ngMid2, ngCenterNode, ngEast1, ngGhatNode]);

  // Fancy Bazaar / Kachari Ghat South-Bank Ferry Approach (terminates at the south ferry jetty — NO bridge!)
  const fbGhatMid = addNode(-5165, -5835, 0.06);
  const fbGhatEnd = addNode(fancyGhatPos[0], -5790, 0.06);
  addRoad('Fancy Bazaar Ghat Road', 'secondary', 0, 7.6, [5182, fbGhatMid, fbGhatEnd]);

  // Basistha Ashram / Hill Stream approach spur (for exploring Basistha hills & river)
  const btNear = 1746; // Basistha Chariali landmark node
  const btSpur1 = addNode(1180, 2760, 0.06);
  const btSpur2 = addNode(1760, 3160, 0.06);
  const btSpur3 = addNode(basisthaTemplePos[0], basisthaTemplePos[1] - 80, 0.06);
  addRoad('Basistha Temple Road', 'secondary', 0, 7.4, [btNear, btSpur1, btSpur2, btSpur3]);

  // =========================================================================
  // 6. REGISTER NEW SEARCHABLE REAL-WORLD LANDMARKS
  // =========================================================================
  const newLandmarks: Landmark[] = [
    {
      id: 'kamakhya-temple',
      name: 'Kamakhya Temple',
      area: 'Nilachal Hill',
      lat: KAMAKHYA_LATLON.lat,
      lon: KAMAKHYA_LATLON.lon,
      desc: 'Sacred Nilachal-style Shakti Peetha atop Nilachal Hill (winding uphill approach & parking plaza)',
      x: kamakhyaParkingPos[0],
      z: kamakhyaParkingPos[1],
      node: kpA,
    },
    {
      id: 'guwahati-railway-station',
      name: 'Guwahati Railway Station',
      area: 'Paltan Bazaar',
      lat: STATION_LATLON.lat,
      lon: STATION_LATLON.lon,
      desc: 'Major Northeast Frontier Railway junction with platforms, trains & Paltan Bazaar forecourt',
      x: stForecourtCenter[0],
      z: stForecourtCenter[1],
      node: stForecourtMid,
    },
    {
      id: 'lgbi-airport',
      name: 'LGBI International Airport',
      area: 'Borjhar, Azara',
      lat: AIRPORT_LATLON.lat,
      lon: AIRPORT_LATLON.lon,
      desc: 'Lokpriya Gopinath Bordoloi International Airport (GAU) terminal, runway 02/20 & departure loop',
      x: afX,
      z: afZ,
      node: aptDrop,
    },
    {
      id: 'maligaon',
      name: 'Maligaon Chariali',
      area: 'Maligaon',
      lat: MALIGAON_LATLON.lat,
      lon: MALIGAON_LATLON.lon,
      desc: 'Gateway junction to Kamakhya Temple, NF Railway HQ & western Assam Trunk Road',
      x: nodes[maligaonFwd][0],
      z: nodes[maligaonFwd][1],
      node: maligaonFwd,
    },
    {
      id: 'jalukbari',
      name: 'Jalukbari',
      area: 'Jalukbari',
      lat: JALUKBARI_LATLON.lat,
      lon: JALUKBARI_LATLON.lon,
      desc: 'Major western roundabout linking Assam Trunk Road, Saraighat Bridge & NH-17 Airport Highway',
      x: nodes[jalukbariFwd][0],
      z: nodes[jalukbariFwd][1],
      node: jalukbariFwd,
    },
    {
      id: 'azara',
      name: 'Azara',
      area: 'Azara / Borjhar',
      lat: AZARA_LATLON.lat,
      lon: AZARA_LATLON.lon,
      desc: 'Western NH-17 approach corridor leading to LGBI International Airport',
      x: nodes[azaraFwd][0],
      z: nodes[azaraFwd][1],
      node: azaraFwd,
    },
    {
      id: 'saraighat-bridge',
      name: 'Saraighat Bridge',
      area: 'Jalukbari – Amingaon',
      lat: 26.1754,
      lon: 91.6722,
      desc: 'Historic double-deck steel rail-cum-road bridge spanning the Brahmaputra gorge',
      x: nodes[sgDeckM2][0],
      z: nodes[sgDeckM2][1],
      node: sgDeckM2,
    },
    {
      id: 'amingaon',
      name: 'Amingaon',
      area: 'North Guwahati',
      lat: 26.1912,
      lon: 91.6798,
      desc: 'Northern bridgehead of Saraighat Bridge connecting to North Guwahati & Kamrup',
      x: nodes[amingaonNode][0],
      z: nodes[amingaonNode][1],
      node: amingaonNode,
    },
    {
      id: 'north-guwahati',
      name: 'North Guwahati',
      area: 'North Bank',
      lat: 26.2008,
      lon: 91.7215,
      desc: 'Scenic north bank of the Brahmaputra linked via Saraighat Bridge and river ferries',
      x: nodes[ngCenterNode][0],
      z: nodes[ngCenterNode][1],
      node: ngCenterNode,
    },
    {
      id: 'fancy-bazaar-ghat',
      name: 'Fancy Bazaar Ferry Ghat',
      area: 'Brahmaputra Riverfront',
      lat: 26.1862,
      lon: 91.7415,
      desc: 'Historic passenger ferry ghat to North Guwahati & Umananda Island (no road bridge here)',
      x: nodes[fbGhatEnd][0],
      z: nodes[fbGhatEnd][1],
      node: fbGhatEnd,
    },
    {
      id: 'umananda-island',
      name: 'Umananda Island',
      area: 'Brahmaputra River',
      lat: 26.1964,
      lon: 91.7448,
      desc: 'Peacock Island — iconic granite river island with historic Shiva temple in the Brahmaputra',
      x: umanandaPos[0],
      z: umanandaPos[1],
      node: fbGhatEnd,
    },
    {
      id: 'basistha-river',
      name: 'Basistha River & Hills',
      area: 'Basistha / Garbhanga',
      lat: 26.1032,
      lon: 91.8152,
      desc: 'Hill-fed stream descending from Garbhanga range toward Mora Bharalu & Deepor Beel',
      x: nodes[btSpur2][0],
      z: nodes[btSpur2][1],
      node: btSpur2,
    },
    {
      id: 'deepor-beel',
      name: 'Deepor Beel',
      area: 'Southwest Guwahati',
      lat: 26.1205,
      lon: 91.6560,
      desc: 'Ramsar freshwater wetland receiving drainage from Basistha River & Mora Bharalu',
      x: deeporBeelPos[0],
      z: deeporBeelPos[1],
      node: azaraFwd,
    },
  ];
  for (const lm of newLandmarks) {
    if (!landmarks.some((x) => x.id === lm.id)) landmarks.push(lm);
  }

  let minX = base.bounds.minX;
  let maxX = base.bounds.maxX;
  let minZ = base.bounds.minZ;
  let maxZ = base.bounds.maxZ;
  for (const [x, z] of nodes) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  return {
    dataset: {
      ...base,
      bounds: { minX: Math.floor(minX - 600), maxX: Math.ceil(maxX + 600), minZ: Math.floor(minZ - 600), maxZ: Math.ceil(maxZ + 600) },
      nodes,
      roads,
      landmarks,
    },
    customNodeElevations,
    stationForecourtPos: stForecourtCenter,
    kamakhyaParkingPos,
    airportForecourtPos: [afX, afZ],
    kamakhyaGateNode: kamakhyaGateFwd,
    maligaonNode: maligaonFwd,
    azaraNode: azaraFwd,
  };
}
