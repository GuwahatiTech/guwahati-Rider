import { ORIGIN, latLonToWorld } from './landmarkExtension';

// ============================================================================
// REAL-WORLD GUWAHATI GEOGRAPHY: HILLS, BRAHMAPUTRA, BHARALU, BASISTHA,
// MORA BHARALU, DEEPOR BEEL, UMANANDA ISLAND, SARAIGHAT BRIDGE & FERRY GHATS
// ============================================================================

export type TerrainSurfaceType = 'valley' | 'river_sand' | 'river_bed' | 'wetland' | 'slope_forest' | 'rock_cliff' | 'hill_ridge';

export interface RidgeSpine {
  id: string;
  region: 'nilachal' | 'basistha' | 'narakasur' | 'hengrabari' | 'chandmari_narengi' | 'fatasil_kalapahar' | 'north_guwahati';
  name: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  widthA: number;
  widthB: number;
  heightA: number;
  heightB: number;
  noiseAmp: number;
  ridgeSharpness: number;
}

export interface RiverChannelSpec {
  id: string;
  name: string;
  points: [number, number][];
  widths: number[]; // full water channel width in meters at each point
  bankDepth: number; // recessed bed depth below y=0
  waterLevel: number; // surface Y
  hasRetainingWall: boolean;
}

export interface SandbarSpec {
  id: string;
  cx: number;
  cz: number;
  rx: number;
  rz: number;
  angle: number;
  height: number;
}

export interface BridgeSpec {
  id: string;
  name: string;
  southPt: [number, number];
  northPt: [number, number];
  deckWidth: number;
  roadElevation: number; // upper road deck above water
  railElevation: number; // lower railway deck above water (Saraighat double-deck)
  pierCount: number;
  trussSpans: number;
}

export interface FerryCrossingSpec {
  id: string;
  name: string;
  southGhat: [number, number];
  northGhat: [number, number];
  southLabel: string;
  northLabel: string;
}

// ============================================================================
// 1. EXACT GEOGRAPHICAL COORDINATES (OSM & SURVEY REFERENCES)
// ============================================================================

export const SARAIGHAT_CENTER_LL = { lat: 26.1754, lon: 91.6722 };
export const SARAIGHAT_SOUTH_LL = { lat: 26.1668, lon: 91.6684 };
export const SARAIGHAT_NORTH_LL = { lat: 26.1832, lon: 91.6758 };
export const AMINGAON_LL = { lat: 26.1912, lon: 91.6798 };
export const NORTH_GUWAHATI_LL = { lat: 26.2008, lon: 91.7215 };
export const NORTH_GUWAHATI_GHAT_LL = { lat: 26.2008, lon: 91.7418 };
export const FANCY_BAZAAR_GHAT_LL = { lat: 26.1862, lon: 91.7415 };
export const UMANANDA_LL = { lat: 26.1964, lon: 91.7448 };
export const BHARALUMUKH_MOUTH_LL = { lat: 26.1749, lon: 91.7297 };
export const BASISTHA_TEMPLE_LL = { lat: 26.1032, lon: 91.8152 };
export const DEEPOR_BEEL_LL = { lat: 26.1205, lon: 91.6560 };

export const SARAIGHAT_SOUTH_POS = latLonToWorld(SARAIGHAT_SOUTH_LL.lat, SARAIGHAT_SOUTH_LL.lon);
export const SARAIGHAT_NORTH_POS = latLonToWorld(SARAIGHAT_NORTH_LL.lat, SARAIGHAT_NORTH_LL.lon);
export const AMINGAON_POS = latLonToWorld(AMINGAON_LL.lat, AMINGAON_LL.lon);
export const NORTH_GUWAHATI_POS = latLonToWorld(NORTH_GUWAHATI_LL.lat, NORTH_GUWAHATI_LL.lon);
export const NORTH_GUWAHATI_GHAT_POS = latLonToWorld(NORTH_GUWAHATI_GHAT_LL.lat, NORTH_GUWAHATI_GHAT_LL.lon);
export const FANCY_BAZAAR_GHAT_POS = latLonToWorld(FANCY_BAZAZAAR_LAT_SAFE(), FANCY_BAZAAR_GHAT_LL.lon);
function FANCY_BAZAZAAR_LAT_SAFE() { return FANCY_BAZAAR_GHAT_LL.lat; }
export const UMANANDA_POS = latLonToWorld(UMANANDA_LL.lat, UMANANDA_LL.lon);
export const BHARALUMUKH_MOUTH_POS = latLonToWorld(BHARALUMUKH_MOUTH_LL.lat, BHARALUMUKH_MOUTH_LL.lon);
export const BASISTHA_TEMPLE_POS = latLonToWorld(BASISTHA_TEMPLE_LL.lat, BASISTHA_TEMPLE_LL.lon);
export const DEEPOR_BEEL_POS = latLonToWorld(DEEPOR_BEEL_LL.lat, DEEPOR_BEEL_LL.lon);

/** Saraighat Rail-cum-Road Bridge specification (~1.4–1.9 km span incl. abutments) */
export const SARAIGHAT_BRIDGE_SPEC: BridgeSpec = {
  id: 'saraighat-bridge',
  name: 'Saraighat Bridge',
  southPt: SARAIGHAT_SOUTH_POS,
  northPt: SARAIGHAT_NORTH_POS,
  deckWidth: 15.6,
  roadElevation: 18.0, // upper road carriageway deck clearance above Brahmaputra water
  railElevation: 10.6, // lower double-track railway deck strictly separated below road
  pierCount: 11,
  trussSpans: 10,
};

/** Real passenger ferry crossing between Fancy Bazaar / Kachari Ghat and North Guwahati (NO road bridge!) */
export const FERRY_CROSSINGS: FerryCrossingSpec[] = [
  {
    id: 'fancy-bazaar-north-guwahati-ferry',
    name: 'Fancy Bazaar – North Guwahati Ferry',
    southGhat: FANCY_BAZAAR_GHAT_POS,
    northGhat: NORTH_GUWAHATI_GHAT_POS,
    southLabel: 'Fancy Bazaar / Kachari Ghat',
    northLabel: 'North Guwahati Ghat (Mazgaon)',
  },
];

// ============================================================================
// 2. BRAHMAPUTRA RIVER POLYGON (REAL SOUTH BANK, NORTH BANK, ISLANDS & CHARS)
//    South bank anchored directly on Phase 2 OSM riverBank polyline!
// ============================================================================

export const BRAHMAPUTRA_SOUTH_BANK: [number, number][] = [
  [-22500, -1800], // Far west Palasbari/Mirza side
  [-19500, -2500],
  [-16500, -3100],
  [-14200, -3450],
  [-12950, -3560], // Pandu / Saraighat South abutment flank
  [-12050, -3720],
  [-10400, -4020], // Pandu Port / Kamakhya northern foot
  [-8800, -4220],  // Kamakhya / Nilachal northern river cliff
  [-7395.4, -4708.6], // <-- OSM riverBank[0] Bharalumukh west
  [-6496.0, -5151.7], // <-- OSM riverBank[1] Bharalumukh mouth
  [-5696.5, -5628.1], // <-- OSM riverBank[2] Machkhowa / Fancy Bazaar
  [-4996.9, -6004.8], // <-- OSM riverBank[3] Fancy Bazaar / Kachari Ghat
  [-4297.4, -6337.2], // <-- OSM riverBank[4] Panbazar
  [-3397.9, -6813.6], // <-- OSM riverBank[5] Uzan Bazaar / Latasil
  [-1998.8, -7312.1], // <-- OSM riverBank[6] Kharghuli
  [-199.9, -7699.9],  // <-- OSM riverBank[7] Noonmati riverfront
  [3098.1, -7866.1],  // <-- OSM riverBank[8] Narengi / Chandrapur bank
  [7200, -8200],
  [12000, -8600],
];

// North bank reproduces real narrow gorge at Saraighat (~1.45 km) & wider braided channel near Fancy Bazaar / eastern Guwahati (~1.9–3.2 km)
export const BRAHMAPUTRA_NORTH_BANK: [number, number][] = [
  [-22500, -5200],
  [-19500, -5550],
  [-16500, -5500],
  [-14100, -5320],
  [-12800, -5280],
  [-11820, -5320], // Amingaon / Saraighat North abutment (narrow gorge!)
  [-10850, -5950],
  [-9950, -7200],
  [-9380, -8380],  // Just south of Kumar Bhaskar Varma Setu north end (-9428, -9503)
  [-8150, -8180],
  [-6950, -7520],  // Madhyamkhanda / North Guwahati West
  [-5600, -7360],  // Rajaduar / North Guwahati Ferry Ghat
  [-4450, -7720],  // Opposite Umananda / Uzan Bazaar
  [-3100, -8480],
  [-1400, -9620],  // Widening dramatically east of Guwahati
  [1200, -10650],
  [4500, -11250],
  [8500, -11650],
  [12000, -11950],
];

/** Sandy alluvial char islands / monsoon-sensitive sandbars inside the braided Brahmaputra */
export const BRAHMAPUTRA_SANDBARS: SandbarSpec[] = [
  { id: 'char-west-1', cx: -15800, cz: -4350, rx: 680, rz: 195, angle: 0.14, height: 1.9 },
  { id: 'char-pandu', cx: -9850, cz: -5380, rx: 520, rz: 150, angle: 0.25, height: 1.65 },
  { id: 'char-fancy-mid', cx: -6180, cz: -6420, rx: 340, rz: 95, angle: 0.34, height: 1.35 },
  { id: 'char-uzan-east', cx: -2150, cz: -8460, rx: 640, rz: 185, angle: 0.22, height: 1.85 },
  { id: 'char-noonmati-1', cx: 880, cz: -9180, rx: 880, rz: 245, angle: 0.16, height: 2.1 },
  { id: 'char-narengi-1', cx: 3680, cz: -9550, rx: 740, rz: 210, angle: 0.1, height: 1.95 },
];

// ============================================================================
// 3. BHARALU + BAHINI URBAN DRAINAGE CHANNEL (CONNECTS TO BRAHMAPUTRA AT BHARALUMUKH)
// ============================================================================

/**
 * Bahini (upstream headwater drainage from Basistha/Beltola through Dispur & Ganeshguri to Jonali confluence)
 */
export const BAHINI_CHANNEL: RiverChannelSpec = {
  id: 'bahini-river',
  name: 'Bahini River',
  points: [
    [1380, 2240],   // Upstream near Basistha/Beltola southern edge
    [820, 1480],    // Beltola / Rukminigaon fringe
    [320, 740],     // Survey / Rukminigaon
    [-120, 180],    // Wireless / Dispur flank
    [-540, -680],   // Dispur / Last Gate drainage channel
    [-760, -1420],  // Ganeshguri east-side constrained culvert
    [-1120, -2140], // Christian Basti / Zoo Road approach
    [-1480, -2880], // Jonali confluence point (meets Bharalu!)
  ],
  widths: [11, 12, 13, 14, 15, 14, 16, 17],
  bankDepth: 2.6,
  waterLevel: -0.78,
  hasRetainingWall: true,
};

/**
 * Bharalu River main channel (Jonali / Bhangagarh -> Ulubari -> Rehabari -> Chatribari -> Machkhowa -> Bharalumukh mouth)
 * Strictly narrow urban drainage channel (16-28m), NOT a lake or wide river!
 */
export const BHARALU_CHANNEL: RiverChannelSpec = {
  id: 'bharalu-river',
  name: 'Bharalu River',
  points: [
    [-1480, -2880], // Jonali point (Bahini confluence)
    [-2080, -3120], // Bhangagarh
    [-2760, -3380], // ABC / G.S. Road crossing
    [-3390, -3650], // Ulubari
    [-4080, -3880], // Rehabari
    [-4790, -4080], // Chatribari
    [-5420, -4310], // Athgaon / Fatasil fringe
    [-5980, -4560], // Machkhowa / Bharalumukh south
    [-6426, -4820], // Bharalumukh sluice gate
    [-6510, -5140], // Connects directly into Brahmaputra River at Bharalumukh!
  ],
  widths: [17, 18, 19, 20, 21, 22, 24, 25, 27, 30],
  bankDepth: 3.1,
  waterLevel: -0.74,
  hasRetainingWall: true,
};

// ============================================================================
// 4. BASISTHA RIVER -> MORA BHARALU -> DEEPOR BEEL (NO DIRECT BRAHMAPUTRA CONNECTION!)
// ============================================================================

/**
 * Basistha River descending from Garbhanga / Meghalaya foothills through Basistha Temple
 * past Basistha Chariali and southern Beltola towards Mora Bharalu & Deepor Beel.
 */
export const BASISTHA_CHANNEL: RiverChannelSpec = {
  id: 'basistha-river',
  name: 'Basistha River',
  points: [
    [2750, 4650],   // Upper Sandhya/Lalita/Kanta hill streams (Garbhanga foothills)
    [2260, 3820],   // Basistha Ashram / Temple ravine
    [1680, 3260],   // Basistha foothills exit
    [980, 2860],    // Basistha Chariali south side
    [180, 2680],    // Southern Beltola / Kerakuchi
    [-760, 2520],   // Bhetapara / Nalapara south
    [-1980, 2320],  // Lokhra / Lalganesh south drainage
    [-3450, 2180],  // Saukuchi / Gorchuk fringe
  ],
  widths: [10, 14, 17, 19, 21, 22, 24, 25],
  bankDepth: 2.3,
  waterLevel: -0.68,
  hasRetainingWall: false,
};

/**
 * Mora Bharalu paleo-channel receiving Basistha River overflow and draining west into Deepor Beel
 * (Strictly NOT connected directly to the Brahmaputra River!)
 */
export const MORA_BHARALU_CHANNEL: RiverChannelSpec = {
  id: 'mora-bharalu-river',
  name: 'Mora Bharalu',
  points: [
    [-3450, 2180],  // Continues from Basistha River
    [-5150, 2040],  // Gorchuk / Pamohi east
    [-7180, 1920],  // Tetelia / NH-27 south flank
    [-9450, 1840],  // Pamohi approach
    [-11450, 1720], // Mikirpara / Deepor Beel east inlet
    [-12850, 1620], // Opens directly into Deepor Beel wetland!
  ],
  widths: [24, 26, 28, 32, 38, 52],
  bankDepth: 2.4,
  waterLevel: -0.66,
  hasRetainingWall: false,
};

/** Deepor Beel freshwater Ramsar wetland polygon (south-west Guwahati, south of Airport road) */
export const DEEPOR_BEEL_POLY: [number, number][] = [
  [-15200, 1180],
  [-14250, 960],
  [-13150, 1080],
  [-12350, 1520],
  [-12500, 2180],
  [-13400, 2620],
  [-14550, 2580],
  [-15550, 2140],
  [-15750, 1560],
];

export const MINOR_RIVER_CHANNELS: RiverChannelSpec[] = [
  BAHINI_CHANNEL,
  BHARALU_CHANNEL,
  BASISTHA_CHANNEL,
  MORA_BHARALU_CHANNEL,
];

// ============================================================================
// 5. GUWAHATI REAL-WORLD HILL RANGES (NATURAL RIDGELINES & VALLEYS, NO CONES!)
// ============================================================================

export const HILL_RANGES: RidgeSpine[] = [
  // 1. Nilachal Hill & Bhootnath western/eastern spur (Kamakhya Temple sits cleanly at y=58 plateau)
  {
    id: 'nilachal-bhootnath-spur',
    region: 'nilachal',
    name: 'Bhootnath Ridge',
    ax: -8350, az: -3550,
    bx: -7180, bz: -3860,
    widthA: 420, widthB: 320,
    heightA: 72, heightB: 54,
    noiseAmp: 12, ridgeSharpness: 1.25,
  },
  {
    id: 'nilachal-west-shoulder',
    region: 'nilachal',
    name: 'Nilachal West Spur',
    ax: -9180, az: -3460,
    bx: -10280, bz: -3150,
    widthA: 440, widthB: 380,
    heightA: 64, heightB: 48,
    noiseAmp: 14, ridgeSharpness: 1.2,
  },

  // 2. Basistha & Garbhanga Southern Hill Ranges (dramatic Meghalaya foothills)
  {
    id: 'basistha-east-garbhanga',
    region: 'basistha',
    name: 'Basistha–Garbhanga Range',
    ax: 560, az: 4320,
    bx: 4200, bz: 5350,
    widthA: 1200, widthB: 1650,
    heightA: 138, heightB: 215,
    noiseAmp: 28, ridgeSharpness: 1.15,
  },
  {
    id: 'basistha-central-south',
    region: 'basistha',
    name: 'Basistha South Ridge',
    ax: -1950, az: 4780,
    bx: 950, bz: 4520,
    widthA: 1120, widthB: 1040,
    heightA: 142, heightB: 158,
    noiseAmp: 26, ridgeSharpness: 1.15,
  },
  {
    id: 'khanapara-south-hills',
    region: 'basistha',
    name: 'Khanapara–Jorabat Hills',
    ax: 3150, az: 2450,
    bx: 5800, bz: 3600,
    widthA: 1100, widthB: 1450,
    heightA: 124, heightB: 185,
    noiseAmp: 24, ridgeSharpness: 1.2,
  },
  {
    id: 'lokhra-far-south',
    region: 'basistha',
    name: 'Garbhanga West Hills',
    ax: -5800, az: 4250,
    bx: -2100, bz: 4950,
    widthA: 1380, widthB: 1220,
    heightA: 136, heightB: 162,
    noiseAmp: 24, ridgeSharpness: 1.15,
  },

  // 3. Narakasur, Kalapahar & Fatasil Hill Massifs (south-central Guwahati)
  {
    id: 'narakasur-ridge',
    region: 'narakasur',
    name: 'Narakasur Hill',
    ax: -2920, az: -1580,
    bx: -1920, bz: -920,
    widthA: 560, widthB: 520,
    heightA: 112, heightB: 104,
    noiseAmp: 18, ridgeSharpness: 1.3,
  },
  {
    id: 'kalapahar-ridge',
    region: 'fatasil_kalapahar',
    name: 'Kalapahar Hill',
    ax: -5220, az: -1780,
    bx: -3850, bz: -1180,
    widthA: 640, widthB: 540,
    heightA: 122, heightB: 96,
    noiseAmp: 20, ridgeSharpness: 1.25,
  },
  {
    id: 'fatasil-ridge',
    region: 'fatasil_kalapahar',
    name: 'Fatasil Reserve Hill',
    ax: -7450, az: -2020,
    bx: -6120, bz: -1460,
    widthA: 720, widthB: 620,
    heightA: 146, heightB: 124,
    noiseAmp: 22, ridgeSharpness: 1.25,
  },

  // 4. Ganeshguri & Hengrabari Hills (eastern backdrop of Dispur / Ganeshguri / Super Market)
  {
    id: 'hengrabari-north-ridge',
    region: 'hengrabari',
    name: 'Hengrabari Hill',
    ax: 620, az: -2950,
    bx: 2150, bz: -1750,
    widthA: 660, widthB: 820,
    heightA: 88, heightB: 118,
    noiseAmp: 18, ridgeSharpness: 1.2,
  },
  {
    id: 'ganeshguri-east-knoll',
    region: 'hengrabari',
    name: 'Saru Motoria / Hengrabari West',
    ax: 850, az: -1180,
    bx: 2550, bz: -760,
    widthA: 560, widthB: 720,
    heightA: 72, heightB: 96,
    noiseAmp: 16, ridgeSharpness: 1.15,
  },

  // 5. Nabagraha / Chitrachal, Chandmari, Bamunimaidam, Noonmati & Narengi Hill Chain
  {
    id: 'nabagraha-chitrachal',
    region: 'chandmari_narengi',
    name: 'Chitrachal / Nabagraha Hill',
    ax: -3150, az: -6020,
    bx: -2220, bz: -5780,
    widthA: 340, widthB: 320,
    heightA: 78, heightB: 72,
    noiseAmp: 12, ridgeSharpness: 1.32,
  },
  {
    id: 'chandmari-bamunimaidam-ridge',
    region: 'chandmari_narengi',
    name: 'Chandmari–Bamunimaidam Ridge',
    ax: -1480, az: -6480,
    bx: 320, bz: -6020,
    widthA: 480, widthB: 620,
    heightA: 86, heightB: 108,
    noiseAmp: 16, ridgeSharpness: 1.25,
  },
  {
    id: 'noonmati-sunsali-range',
    region: 'chandmari_narengi',
    name: 'Noonmati–Sunsali Hills',
    ax: 1120, az: -6180,
    bx: 3280, bz: -5680,
    widthA: 640, widthB: 820,
    heightA: 122, heightB: 148,
    noiseAmp: 22, ridgeSharpness: 1.2,
  },
  {
    id: 'narengi-east-hills',
    region: 'chandmari_narengi',
    name: 'Narengi / Satgaon Hills',
    ax: 3580, az: -5220,
    bx: 5850, bz: -3650,
    widthA: 840, widthB: 1180,
    heightA: 142, heightB: 192,
    noiseAmp: 26, ridgeSharpness: 1.18,
  },
  {
    id: 'narengi-south-arm',
    region: 'chandmari_narengi',
    name: 'Narengi South Spur',
    ax: 4120, az: -2850,
    bx: 5600, bz: -1150,
    widthA: 880, widthB: 1050,
    heightA: 128, heightB: 168,
    noiseAmp: 22, ridgeSharpness: 1.15,
  },

  // 6. North Guwahati Hills (framing the Brahmaputra north bank cleanly behind Amingaon/North Guwahati)
  {
    id: 'north-guwahati-agyathuri',
    region: 'north_guwahati',
    name: 'Agyathuri Hill',
    ax: -13600, az: -6850,
    bx: -11400, bz: -7650,
    widthA: 780, widthB: 920,
    heightA: 98, heightB: 116,
    noiseAmp: 18, ridgeSharpness: 1.25,
  },
  {
    id: 'north-guwahati-dirgheswari',
    region: 'north_guwahati',
    name: 'Dirgheswari–North Guwahati Hills',
    ax: -7850, az: -9450,
    bx: -4250, bz: -9650,
    widthA: 860, widthB: 940,
    heightA: 104, heightB: 128,
    noiseAmp: 20, ridgeSharpness: 1.22,
  },
];

// ============================================================================
// 6. DETERMINISTIC FAST NOISE & POLYLINE HELPERS
// ============================================================================

function hash2D(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 3): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise2D(x * freq, z * freq);
    norm += amp;
    freq *= 2.07;
    amp *= 0.48;
  }
  return sum / norm;
}

function ridgedNoise2D(x: number, z: number): number {
  const n1 = 1 - Math.abs(valueNoise2D(x, z) * 2 - 1);
  const n2 = 1 - Math.abs(valueNoise2D(x * 2.13 + 7.1, z * 2.13 - 3.4) * 2 - 1);
  return n1 * 0.68 + n2 * 0.32;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

function interpolatePolylineZ(poly: [number, number][], x: number): number {
  if (x <= poly[0][0]) return poly[0][1];
  const last = poly.length - 1;
  if (x >= poly[last][0]) return poly[last][1];
  for (let i = 0; i < last; i++) {
    const [x0, z0] = poly[i];
    const [x1, z1] = poly[i + 1];
    if (x >= x0 && x <= x1) {
      const t = (x - x0) / (x1 - x0 || 1e-6);
      return z0 + (z1 - z0) * t;
    }
  }
  return poly[last][1];
}

export function getBrahmaputraSouthZ(x: number): number {
  return interpolatePolylineZ(BRAHMAPUTRA_SOUTH_BANK, x);
}

export function getBrahmaputraNorthZ(x: number): number {
  return interpolatePolylineZ(BRAHMAPUTRA_NORTH_BANK, x);
}

export function getBrahmaputraWidthAt(x: number): number {
  return Math.max(0, getBrahmaputraSouthZ(x) - getBrahmaputraNorthZ(x));
}

export function isOnUmanandaIsland(x: number, z: number, pad = 0): boolean {
  const dx = (x - UMANANDA_POS[0]) / (185 + pad);
  const dz = (z - UMANANDA_POS[1]) / (115 + pad);
  return dx * dx + dz * dz <= 1;
}

export function isOnSandbar(x: number, z: number, pad = 0): SandbarSpec | null {
  for (let i = 0; i < BRAHMAPUTRA_SANDBARS.length; i++) {
    const s = BRAHMAPUTRA_SANDBARS[i];
    const dx = x - s.cx;
    const dz = z - s.cz;
    const c = Math.cos(s.angle);
    const sn = Math.sin(s.angle);
    const lx = (dx * c - dz * sn) / (s.rx + pad);
    const lz = (dx * sn + dz * c) / (s.rz + pad);
    if (lx * lx + lz * lz <= 1) return s;
  }
  return null;
}

export function isInBrahmaputra(x: number, z: number, margin = 0): boolean {
  if (x < -22500 || x > 12000) return false;
  const southZ = getBrahmaputraSouthZ(x);
  const northZ = getBrahmaputraNorthZ(x);
  if (z < northZ + margin || z > southZ - margin) return false;
  if (isOnUmanandaIsland(x, z, -margin)) return false;
  return true;
}

/** Distance from point to a channel polyline, plus interpolated channel width */
export function queryRiverChannel(
  x: number,
  z: number,
  channel: RiverChannelSpec,
): { dist: number; halfWidth: number; t: number } {
  const pts = channel.points;
  let bestDist = Infinity;
  let bestHW = channel.widths[0] * 0.5;
  let bestT = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i];
    const [bx, bz] = pts[i + 1];
    const abx = bx - ax;
    const abz = bz - az;
    const abLenSq = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (z - az) * abz) / abLenSq));
    const px = ax + abx * t;
    const pz = az + abz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < bestDist) {
      bestDist = d;
      bestHW = (channel.widths[i] + (channel.widths[i + 1] - channel.widths[i]) * t) * 0.5;
      bestT = (i + t) / (pts.length - 1);
    }
  }
  return { dist: bestDist, halfWidth: bestHW, t: bestT };
}

export function isInMinorRiverChannel(x: number, z: number, pad = 0): RiverChannelSpec | null {
  for (let i = 0; i < MINOR_RIVER_CHANNELS.length; i++) {
    const ch = MINOR_RIVER_CHANNELS[i];
    const q = queryRiverChannel(x, z, ch);
    if (q.dist <= q.halfWidth + pad) return ch;
  }
  return null;
}

/** Point-in-polygon check for Deepor Beel */
export function isInDeeporBeel(x: number, z: number, margin = 0): boolean {
  const poly = DEEPOR_BEEL_POLY;
  // Quick bounding box
  if (x < -15900 - margin || x > -12200 + margin || z < 850 - margin || z > 2750 + margin) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1];
    const xj = poly[j][0], zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isInsideAnyWater(x: number, z: number, pad = 0): boolean {
  if (isInBrahmaputra(x, z, -pad)) {
    if (isOnSandbar(x, z, -pad)) return false;
    return true;
  }
  if (isInMinorRiverChannel(x, z, pad)) return true;
  if (isInDeeporBeel(x, z, pad)) return true;
  return false;
}

// ============================================================================
// 7. SPATIAL FLAT-ROAD CORRIDOR MASK (KEEPS ALL EXISTING ROADS/BUILDINGS FLUSH!)
// ============================================================================

interface FlatSeg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  halfW: number;
}

const FLAT_CELL = 360;
let flatGrid: Map<string, FlatSeg[]> | null = null;
let nilachalElevFn: ((x: number, z: number) => number) | null = null;

export function setNilachalElevationCallback(fn: (x: number, z: number) => number): void {
  nilachalElevFn = fn;
}

/**
 * Registers all flat urban road segments so natural hills automatically blend down
 * smoothly to y = 0 along roadsides (no buried streets, no floating buildings).
 */
export function registerFlatRoadCorridors(segs: FlatSeg[]): void {
  const grid = new Map<string, FlatSeg[]>();
  const pad = 360;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    const minCx = Math.floor((Math.min(s.ax, s.bx) - pad) / FLAT_CELL);
    const maxCx = Math.floor((Math.max(s.ax, s.bx) + pad) / FLAT_CELL);
    const minCz = Math.floor((Math.min(s.az, s.bz) - pad) / FLAT_CELL);
    const maxCz = Math.floor((Math.max(s.az, s.bz) + pad) / FLAT_CELL);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let bucket = grid.get(key);
        if (!bucket) {
          bucket = [];
          grid.set(key, bucket);
        }
        bucket.push(s);
      }
    }
  }
  flatGrid = grid;
}

function getRoadFlattenFactor(x: number, z: number): number {
  if (!flatGrid) return 1;
  const cx = Math.floor(x / FLAT_CELL);
  const cz = Math.floor(z / FLAT_CELL);
  const bucket = flatGrid.get(`${cx},${cz}`);
  if (!bucket || bucket.length === 0) return 1;
  let minClearDist = Infinity;
  for (let i = 0; i < bucket.length; i++) {
    const s = bucket[i];
    const abx = s.bx - s.ax;
    const abz = s.bz - s.az;
    const abLenSq = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * abx + (z - s.az) * abz) / abLenSq));
    const d = Math.hypot(x - (s.ax + abx * t), z - (s.az + abz * t)) - s.halfW;
    if (d < minClearDist) minClearDist = d;
  }
  // Keep 0 height within 45m of road curb, smooth gentle ramp up to full hill height by 340m
  return smoothstep(45, 340, minClearDist);
}

// Default Nilachal elevation fallback if callback isn't wired (matches landmarkExtension.ts)
const KAMAKHYA_FALLBACK_CENTER = latLonToWorld(26.166426, 91.705509);
function defaultNilachalElev(x: number, z: number): number {
  const cx = KAMAKHYA_FALLBACK_CENTER[0] + 20;
  const cz = KAMAKHYA_FALLBACK_CENTER[1] + 55;
  const dx = (x - cx) / 1.12;
  const dz = (z - cz) / 0.92;
  const dist = Math.hypot(dx, dz);
  const flatR = 138;
  const outerR = 620;
  if (dist >= outerR) return 0;
  if (dist <= flatR) return 58.0;
  const t = (dist - flatR) / (outerR - flatR);
  const base = 0.5 * (1 + Math.cos(t * Math.PI));
  const ang = Math.atan2(dz, dx);
  const ridge = Math.sin(ang * 3 + 0.7) * 0.08 + Math.cos(ang * 5 - 0.4) * 0.04;
  return Math.max(0, Math.min(58.0, 58.0 * Math.pow(base, 1.35) * (1 + ridge * Math.sin(t * Math.PI))));
}

/** Raw natural multi-range hill elevation without road flattening (used for skyline inspection & hill tests) */
export function getRawGuwahatiHillElevation(x: number, z: number): number {
  let maxH = (nilachalElevFn ?? defaultNilachalElev)(x, z);

  // Subtle domain warp so ridges never look like straight mathematical sausages
  const wx = x + (fbm2D(x * 0.00055 + 1.3, z * 0.00055 - 2.1, 2) - 0.5) * 320;
  const wz = z + (fbm2D(x * 0.00055 - 4.2, z * 0.00055 + 3.7, 2) - 0.5) * 320;
  const rNoise = ridgedNoise2D(wx * 0.0014, wz * 0.0014);
  const fineNoise = fbm2D(x * 0.0038 + 5.2, z * 0.0038 - 1.9, 2) - 0.5;

  for (let i = 0; i < HILL_RANGES.length; i++) {
    const sp = HILL_RANGES[i];
    // Fast bbox reject
    const pad = Math.max(sp.widthA, sp.widthB) * 1.45;
    if (
      x < Math.min(sp.ax, sp.bx) - pad ||
      x > Math.max(sp.ax, sp.bx) + pad ||
      z < Math.min(sp.az, sp.bz) - pad ||
      z > Math.max(sp.az, sp.bz) + pad
    ) {
      continue;
    }
    const abx = sp.bx - sp.ax;
    const abz = sp.bz - sp.az;
    const lenSq = abx * abx + abz * abz || 1;
    const t = Math.max(0, Math.min(1, ((wx - sp.ax) * abx + (wz - sp.az) * abz) / lenSq));
    const px = sp.ax + abx * t;
    const pz = sp.az + abz * t;
    const dist = Math.hypot(wx - px, wz - pz);
    const width = sp.widthA + (sp.widthB - sp.widthA) * t;
    if (dist >= width) continue;
    const u = dist / width;
    const profile = Math.pow(0.5 * (1 + Math.cos(u * Math.PI)), sp.ridgeSharpness);
    const spineH = sp.heightA + (sp.heightB - sp.heightA) * t;
    const h = profile * (spineH + (rNoise - 0.45) * sp.noiseAmp + fineNoise * sp.noiseAmp * 0.55);
    if (h > maxH) maxH = h;
  }

  return Math.max(0, maxH);
}

/**
 * Master Guwahati terrain heightfield (single source of truth for rendering, vegetation, buildings & vehicle physics).
 * - Preserves Kamakhya Temple summit plateau (58m) & winding Nilachal Hill approach
 * - Carves realistic Brahmaputra riverbed, Umananda Island, alluvial sandbars, Bharalu, Basistha & Deepor Beel
 * - Smoothly flattens ground beneath existing urban road corridors so nothing floats or gets buried
 */
export function getGuwahatiTerrainElevation(x: number, z: number): number {
  // 1. Inside Brahmaputra River channel
  if (x >= -22500 && x <= 12000) {
    const southZ = getBrahmaputraSouthZ(x);
    const northZ = getBrahmaputraNorthZ(x);
    if (z > northZ && z < southZ) {
      // Umananda (Peacock) Island rises dramatically from the mid-channel
      if (isOnUmanandaIsland(x, z, 28)) {
        const dx = (x - UMANANDA_POS[0]) / 185;
        const dz = (z - UMANANDA_POS[1]) / 115;
        const d = Math.hypot(dx, dz);
        if (d < 1.12) {
          const rock = Math.pow(Math.max(0, 1 - d / 1.12), 1.05);
          return -1.4 + rock * 24.5 + (fbm2D(x * 0.015, z * 0.015, 2) - 0.4) * 3.5;
        }
      }
      // Alluvial sandy char bars
      const bar = isOnSandbar(x, z, 30);
      if (bar) {
        const dx = x - bar.cx;
        const dz = z - bar.cz;
        const c = Math.cos(bar.angle);
        const sn = Math.sin(bar.angle);
        const d = Math.hypot((dx * c - dz * sn) / bar.rx, (dx * sn + dz * c) / bar.rz);
        if (d < 1.08) {
          return -1.6 + Math.pow(Math.max(0, 1 - d / 1.08), 0.72) * (bar.height + 1.6);
        }
      }
      // Riverbed deepening away from sandy banks
      const distBank = Math.min(z - northZ, southZ - z);
      const bankFade = smoothstep(0, 140, distBank);
      return -0.2 - bankFade * 5.8;
    }
    // Keep narrow beach margin right beside Brahmaputra water flat
    const bankDist = Math.min(Math.abs(z - northZ), Math.abs(z - southZ));
    if (bankDist < 90 && (z <= northZ || z >= southZ)) {
      const slope = smoothstep(0, 90, bankDist);
      return getRawGuwahatiHillElevation(x, z) * slope * getRoadFlattenFactor(x, z);
    }
  }

  // 2. Deepor Beel wetland depression
  if (isInDeeporBeel(x, z, 55)) {
    const dx = (x - DEEPOR_BEEL_POS[0]) / 1600;
    const dz = (z - DEEPOR_BEEL_POS[1]) / 820;
    const d = Math.hypot(dx, dz);
    return -0.2 - smoothstep(1.05, 0.25, d) * 1.9;
  }

  // 3. Preserve Kamakhya Temple exact plateau & uphill slopes (already sculpted clear of AT Road)
  const nilachal = (nilachalElevFn ?? defaultNilachalElev)(x, z);
  const hillRaw = getRawGuwahatiHillElevation(x, z);
  const flatten = getRoadFlattenFactor(x, z);
  // Keep airport runway/terminal campus strictly flat
  const aptFlatten = x < -19400 && x > -22600 && z > 1200 && z < 4100 ? 0 : 1;

  // Minor river channels carve neat recessed drainage beds (unless under Kamakhya summit)
  let channelCarve = 0;
  for (let i = 0; i < MINOR_RIVER_CHANNELS.length; i++) {
    const ch = MINOR_RIVER_CHANNELS[i];
    const q = queryRiverChannel(x, z, ch);
    if (q.dist < q.halfWidth + 8) {
      const factor = 1 - smoothstep(q.halfWidth * 0.65, q.halfWidth + 8, q.dist);
      channelCarve = Math.max(channelCarve, factor * ch.bankDepth);
    }
  }

  // On Nilachal summit/slopes retain smooth shape without cutting the temple plateau
  if (nilachal > 4) {
    return Math.max(nilachal, hillRaw * Math.max(0.85, flatten)) * aptFlatten;
  }

  return hillRaw * flatten * aptFlatten - channelCarve;
}

/** Classifies surface material type for PBR vertex coloring & vegetation scattering */
export function getTerrainSurfaceType(x: number, z: number, elev: number, slopeY = 1): TerrainSurfaceType {
  if (isInDeeporBeel(x, z, 20)) return 'wetland';
  if (x >= -22500 && x <= 12000) {
    const nZ = getBrahmaputraNorthZ(x);
    const sZ = getBrahmaputraSouthZ(x);
    if (z > nZ && z < sZ) {
      if (isOnUmanandaIsland(x, z)) return elev > 14 ? 'rock_cliff' : 'slope_forest';
      if (isOnSandbar(x, z) && elev > 0.05) return 'river_sand';
      return 'river_bed';
    }
    if (Math.abs(z - nZ) < 65 || Math.abs(z - sZ) < 65) return 'river_sand';
  }
  if (elev > 18 && slopeY < 0.84) return 'rock_cliff';
  if (elev > 90) return 'hill_ridge';
  if (elev > 8) return 'slope_forest';
  return 'valley';
}

export const GEOGRAPHY_ORIGIN = ORIGIN;
