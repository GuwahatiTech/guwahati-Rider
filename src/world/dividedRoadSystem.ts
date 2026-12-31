import type { OsmRoad } from '../game/types';

export type RoadLayoutKind =
  | 'dual_oneway'      // One carriageway of a real OSM paired opposite-direction divided road (2 lanes same dir)
  | 'divided_4lane'    // Single-centerline wide ow=0 road upgraded to 2+2 with central physical median
  | 'oneway_single'    // Unpaired one-way road / ramp / single-deck flyover
  | 'undivided_2lane'; // Standard two-way undivided road

export type MedianStyle = 'landscaped' | 'concrete_barrier' | 'kerb_painted';

export interface RoadClassification {
  roadIndex: number;
  layout: RoadLayoutKind;
  effectiveWidth: number;
  laneCount: number; // lanes in ONE driving direction on this carriageway
  pairRoadIndex: number; // >= 0 if paired with opposite-direction OSM carriageway
  pairSeparation: number; // center-to-center distance to opposing carriageway (m)
  isBridge: boolean;
  medianSideRight: boolean; // true for dual_oneway (India LHT: median is on the RIGHT)
}

export interface MedianSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  yA: number;
  yB: number;
  width: number;
  height: number;
  style: MedianStyle;
  isBridge: boolean;
  capStart: boolean;
  capEnd: boolean;
  dirX: number;
  dirZ: number;
  len: number;
  roadIndex: number;
  placeStreetlights: boolean;
}

export interface MedianSpatialIndex {
  cellSize: number;
  cells: Map<string, number[]>;
  medians: MedianSegment[];
}

export interface DividedRoadAnalysis {
  classifications: RoadClassification[];
  medians: MedianSegment[];
  medianIndex: MedianSpatialIndex;
  stats: {
    dualOneWayCount: number;
    divided4LaneCount: number;
    undividedCount: number;
    oneWaySingleCount: number;
    medianSegmentCount: number;
    landscapedCount: number;
    barrierCount: number;
  };
}

interface SegCandidate {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  mx: number;
  mz: number;
  dirX: number;
  dirZ: number;
  len: number;
  roadIndex: number;
  segIndex: number;
  yA: number;
  yB: number;
  isBridge: boolean;
}

function getElev(
  road: OsmRoad,
  nodeId: number,
  progress: number,
  customNodeElevations?: Map<number, number>,
): number {
  const custom = customNodeElevations?.get(nodeId);
  if (custom !== undefined) return custom;
  if (!road.br && road.ly <= 0) return 0.06;
  const peak = road.ly >= 2 ? 6.6 : 5.4;
  const ramp = Math.sin(Math.max(0, Math.min(1, progress)) * Math.PI);
  return 0.06 + peak * Math.pow(ramp, 0.72);
}

/**
 * Computes distance from point (px, pz) to segment (ax, az) -> (bx, bz), returning projection t and signed right offset.
 */
function projectPointToSeg(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; t: number; qx: number; qz: number; rightSign: number } {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 0.001) {
    return { dist: Math.hypot(px - ax, pz - az), t: 0, qx: ax, qz: az, rightSign: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lenSq));
  const qx = ax + dx * t;
  const qz = az + dz * t;
  const len = Math.sqrt(lenSq);
  const rx = -dz / len;
  const rz = dx / len;
  const rightSign = (px - qx) * rx + (pz - qz) * rz;
  return { dist: Math.hypot(px - qx, pz - qz), t, qx, qz, rightSign };
}

function isMajorTier(hw: string): boolean {
  return hw === 'trunk' || hw === 'motorway' || hw === 'primary' || hw === 'secondary';
}

function isArterialPriority(hw: string, name: string): boolean {
  if (hw === 'trunk' || hw === 'motorway' || hw === 'primary') return true;
  return /G\.?S\.?\s*Road|Zoo Road|Radha Gobinda Baruah|VIP Road|NH\s*27|NH\s*37|Beltola|Dispur|Supermarket|Ganeshguri|Sixmile|Khanapara/i.test(
    name,
  );
}

/**
 * Analyzes real OpenStreetMap roads to classify Indian divided 4-lane (2+2)
 * carriageways, paired OSM dual-carriageways, undivided roads, and physical
 * central medians with real junction openings.
 */
export function classifyGuwahatiRoads(
  nodes: [number, number][],
  roads: OsmRoad[],
  junctionNodeIds: number[],
  customNodeElevations?: Map<number, number>,
): DividedRoadAnalysis {
  const classifications: RoadClassification[] = roads.map((r, i) => ({
    roadIndex: i,
    layout: r.ow === 1 ? 'oneway_single' : 'undivided_2lane',
    effectiveWidth: r.w,
    laneCount: r.ow === 1 ? (r.w >= 9.0 ? 2 : 1) : 1,
    pairRoadIndex: -1,
    pairSeparation: 0,
    isBridge: r.br === 1 || r.ly > 0,
    medianSideRight: false,
  }));

  // Spatial bucket of one-way road segments for fast opposing carriageway pairing
  const cellSize = 60;
  const cellKey = (cx: number, cz: number) => `${cx},${cz}`;
  const owSegs: SegCandidate[] = [];
  const owGrid = new Map<string, number[]>();
  const roadCumLens: number[][] = [];
  const roadTotals: number[] = [];

  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx];
    const cum: number[] = [0];
    let total = 0;
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = nodes[road.n[i]];
      const [bx, bz] = nodes[road.n[i + 1]];
      total += Math.hypot(bx - ax, bz - az);
      cum.push(total);
    }
    const safeTotal = Math.max(1, total);
    roadCumLens.push(cum);
    roadTotals.push(safeTotal);

    if (road.ow !== 1 || !(isMajorTier(road.hw) || road.hw === 'tertiary')) continue;
    const isBridge = road.br === 1 || road.ly > 0;
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = nodes[road.n[i]];
      const [bx, bz] = nodes[road.n[i + 1]];
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1.5) continue;
      const cand: SegCandidate = {
        ax,
        az,
        bx,
        bz,
        mx: (ax + bx) * 0.5,
        mz: (az + bz) * 0.5,
        dirX: (bx - ax) / len,
        dirZ: (bz - az) / len,
        len,
        roadIndex: rIdx,
        segIndex: i,
        yA: getElev(road, road.n[i], cum[i] / safeTotal, customNodeElevations),
        yB: getElev(road, road.n[i + 1], cum[i + 1] / safeTotal, customNodeElevations),
        isBridge,
      };
      const idx = owSegs.length;
      owSegs.push(cand);

      const minCx = Math.floor((Math.min(ax, bx) - 28) / cellSize);
      const maxCx = Math.floor((Math.max(ax, bx) + 28) / cellSize);
      const minCz = Math.floor((Math.min(az, bz) - 28) / cellSize);
      const maxCz = Math.floor((Math.max(az, bz) + 28) / cellSize);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const k = cellKey(cx, cz);
          let arr = owGrid.get(k);
          if (!arr) {
            arr = [];
            owGrid.set(k, arr);
          }
          arr.push(idx);
        }
      }
    }
  }

  // Pair each one-way segment with its opposing carriageway on the RIGHT (Indian LHT!)
  const findOpposingPair = (
    seg: SegCandidate,
    road: OsmRoad,
  ): { otherSeg: SegCandidate; qx: number; qz: number; sep: number } | null => {
    const cx = Math.floor(seg.mx / cellSize);
    const cz = Math.floor(seg.mz / cellSize);
    const list = owGrid.get(cellKey(cx, cz));
    if (!list) return null;

    let best: { otherSeg: SegCandidate; qx: number; qz: number; sep: number } | null = null;
    let bestDist = Infinity;
    for (let k = 0; k < list.length; k++) {
      const o = owSegs[list[k]];
      if (o.roadIndex === seg.roadIndex) continue;
      if (o.isBridge !== seg.isBridge) continue;
      const oRoad = roads[o.roadIndex];
      // Must be opposing direction
      const dot = seg.dirX * o.dirX + seg.dirZ * o.dirZ;
      if (dot > -0.66) continue;
      // Same broad tier (avoid pairing primary highway with tiny residential alley)
      if ((road.hw === 'trunk' || road.hw === 'primary') && oRoad.hw === 'tertiary') continue;
      if (road.hw === 'tertiary' && (oRoad.hw === 'trunk' || oRoad.hw === 'primary')) continue;

      const proj = projectPointToSeg(seg.mx, seg.mz, o.ax, o.az, o.bx, o.bz);
      if (proj.dist < 4.5 || proj.dist > 28) continue;
      // On elevated flyovers, only pair matching carriageway decks — never pair oblique Y-ramps across decks
      if (seg.isBridge) {
        const my = (seg.yA + seg.yB) * 0.5;
        const oy = (o.yA + o.yB) * 0.5;
        if (Math.abs(my - oy) > 1.25) continue;
        if (dot > -0.82) continue;
        if (road.name !== oRoad.name) continue;
      }
      // Opposing carriageway must be strictly on our RIGHT side (Indian LHT)
      const rx = -seg.dirZ;
      const rz = seg.dirX;
      const sideRight = (proj.qx - seg.mx) * rx + (proj.qz - seg.mz) * rz;
      if (sideRight <= 1.5) continue;

      if (proj.dist < bestDist) {
        bestDist = proj.dist;
        best = { otherSeg: o, qx: proj.qx, qz: proj.qz, sep: proj.dist };
      }
    }
    return best;
  };

  // Collect junction coordinates for cutting clean median openings
  const junctions: [number, number][] = junctionNodeIds.map((nid) => nodes[nid]);

  const rawMedians: MedianSegment[] = [];
  const pairDistAccum = new Map<number, { sum: number; count: number; bestPartner: number; bestPartnerHits: Map<number, number> }>();

  // Pass 1: Match segments and compute paired carriageway widths
  const matchedPairs: {
    seg: SegCandidate;
    otherSeg: SegCandidate;
    qx: number;
    qz: number;
    sep: number;
  }[] = [];

  for (const seg of owSegs) {
    const road = roads[seg.roadIndex];
    const match = findOpposingPair(seg, road);
    if (!match) continue;
    matchedPairs.push({ seg, ...match });

    let acc = pairDistAccum.get(seg.roadIndex);
    if (!acc) {
      acc = { sum: 0, count: 0, bestPartner: match.otherSeg.roadIndex, bestPartnerHits: new Map() };
      pairDistAccum.set(seg.roadIndex, acc);
    }
    acc.sum += match.sep;
    acc.count += 1;
    acc.bestPartnerHits.set(match.otherSeg.roadIndex, (acc.bestPartnerHits.get(match.otherSeg.roadIndex) ?? 0) + 1);
  }

  for (const [rIdx, acc] of pairDistAccum.entries()) {
    const road = roads[rIdx];
    const avgSep = acc.sum / Math.max(1, acc.count);
    let topPartner = -1;
    let topHits = 0;
    for (const [pIdx, hits] of acc.bestPartnerHits.entries()) {
      if (hits > topHits) {
        topHits = hits;
        topPartner = pIdx;
      }
    }
    const c = classifications[rIdx];
    c.layout = 'dual_oneway';
    c.pairRoadIndex = topPartner;
    c.pairSeparation = avgSep;
    c.medianSideRight = true;
    // Target ~3.5m/lane -> 7.0-7.2m carriageway, clamped so paired carriageways leave >= 1.25m for physical divider
    const targetW = road.hw === 'trunk' || road.hw === 'primary' ? 7.2 : 6.8;
    c.effectiveWidth = Math.max(5.8, Math.min(targetW, avgSep - 1.25));
    c.laneCount = 2;
  }

  // Classify single-centerline wide ow=0 arterials as divided 4-lane (2+2)
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const road = roads[rIdx];
    const c = classifications[rIdx];
    if (c.layout === 'dual_oneway') continue;
    if (road.ow === 0 && road.w >= 13.5 && isMajorTier(road.hw)) {
      c.layout = 'divided_4lane';
      c.effectiveWidth = Math.max(15.2, road.w); // 2x3.5m + 1.2m median + 2x3.5m
      c.laneCount = 2;
    } else if (road.ow === 1) {
      c.layout = 'oneway_single';
      // Ensure wide unpaired arterial/bridge ow=1 stays clean and proportional
      if (road.w >= 13.5 && !c.isBridge) {
        c.effectiveWidth = 7.4;
        c.laneCount = 2;
      } else {
        c.effectiveWidth = road.w;
        c.laneCount = road.w >= 9.0 ? 2 : 1;
      }
    } else {
      c.layout = 'undivided_2lane';
      c.effectiveWidth = road.w;
      c.laneCount = 1;
    }
  }

  // Build deduplicated physical medians for paired dual_oneway carriageways
  const seenMedianGrid = new Set<string>();
  for (const mp of matchedPairs) {
    const { seg, otherSeg, sep } = mp;
    // Deduplicate across the two opposing ways using quantized midpoint key
    const r = roads[seg.roadIndex];
    const rx = -seg.dirZ;
    const rz = seg.dirX;
    // Project start and end of seg onto opposing segment's midpoint line -> median strip
    const pA = projectPointToSeg(seg.ax, seg.az, otherSeg.ax, otherSeg.az, otherSeg.bx, otherSeg.bz);
    const pB = projectPointToSeg(seg.bx, seg.bz, otherSeg.ax, otherSeg.az, otherSeg.bx, otherSeg.bz);
    const ax = (seg.ax + pA.qx) * 0.5;
    const az = (seg.az + pA.qz) * 0.5;
    const bx = (seg.bx + pB.qx) * 0.5;
    const bz = (seg.bz + pB.qz) * 0.5;

    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    const dKey = `${Math.round(midX / 4)},${Math.round(midZ / 4)},${seg.isBridge ? 1 : 0}`;
    if (seenMedianGrid.has(dKey)) continue;
    seenMedianGrid.add(dKey);

    // Confirm separation keeps real non-overlapping median width
    const effA = classifications[seg.roadIndex].effectiveWidth;
    const effB = classifications[otherSeg.roadIndex].effectiveWidth;
    const gap = Math.max(0.7, sep - (effA + effB) * 0.5);
    const mWidth = Math.max(0.65, Math.min(2.8, gap - 0.12));
    const isArterial = isArterialPriority(r.hw, r.name);
    const style: MedianStyle = seg.isBridge
      ? 'concrete_barrier'
      : mWidth >= 1.45 && isArterial
        ? 'landscaped'
        : mWidth >= 1.15
          ? 'kerb_painted'
          : 'concrete_barrier';

    // Keep median strictly perpendicular-safe (ignore weird crossing stubs)
    if (Math.hypot((midX - seg.mx) * rx + (midZ - seg.mz) * rz, 0) < 2.0) continue;

    rawMedians.push(...clipMedianAtJunctions(
      ax, az, bx, bz, seg.yA, seg.yB,
      mWidth, style === 'concrete_barrier' ? 0.78 : style === 'landscaped' ? 0.36 : 0.42,
      style, seg.isBridge, seg.roadIndex,
      junctions,
    ));
  }

  // Build physical central medians down the centerline of single-centerline divided_4lane roads
  for (let rIdx = 0; rIdx < roads.length; rIdx++) {
    const c = classifications[rIdx];
    if (c.layout !== 'divided_4lane') continue;
    const road = roads[rIdx];
    const cum = roadCumLens[rIdx];
    const total = roadTotals[rIdx];
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = nodes[road.n[i]];
      const [bx, bz] = nodes[road.n[i + 1]];
      const yA = getElev(road, road.n[i], cum[i] / total, customNodeElevations);
      const yB = getElev(road, road.n[i + 1], cum[i + 1] / total, customNodeElevations);
      const style: MedianStyle = c.isBridge ? 'concrete_barrier' : 'landscaped';
      rawMedians.push(...clipMedianAtJunctions(
        ax, az, bx, bz, yA, yB,
        c.isBridge ? 0.72 : 1.15,
        c.isBridge ? 0.78 : 0.38,
        style, c.isBridge, rIdx,
        junctions,
      ));
    }
  }

  // Spatial index for fast runtime collision queries
  const mCellSize = 64;
  const mCells = new Map<string, number[]>();
  for (let i = 0; i < rawMedians.length; i++) {
    const m = rawMedians[i];
    const pad = m.width + 4;
    const minCx = Math.floor((Math.min(m.ax, m.bx) - pad) / mCellSize);
    const maxCx = Math.floor((Math.max(m.ax, m.bx) + pad) / mCellSize);
    const minCz = Math.floor((Math.min(m.az, m.bz) - pad) / mCellSize);
    const maxCz = Math.floor((Math.max(m.az, m.bz) + pad) / mCellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const k = `${cx},${cz}`;
        let list = mCells.get(k);
        if (!list) {
          list = [];
          mCells.set(k, list);
        }
        list.push(i);
      }
    }
  }

  let dualOneWayCount = 0;
  let divided4LaneCount = 0;
  let undividedCount = 0;
  let oneWaySingleCount = 0;
  for (const c of classifications) {
    if (c.layout === 'dual_oneway') dualOneWayCount++;
    else if (c.layout === 'divided_4lane') divided4LaneCount++;
    else if (c.layout === 'oneway_single') oneWaySingleCount++;
    else undividedCount++;
  }

  return {
    classifications,
    medians: rawMedians,
    medianIndex: { cellSize: mCellSize, cells: mCells, medians: rawMedians },
    stats: {
      dualOneWayCount,
      divided4LaneCount,
      undividedCount,
      oneWaySingleCount,
      medianSegmentCount: rawMedians.length,
      landscapedCount: rawMedians.filter((m) => m.style === 'landscaped').length,
      barrierCount: rawMedians.filter((m) => m.style === 'concrete_barrier').length,
    },
  };
}

/**
 * Splits a median segment cleanly around nearby real intersections/turning gaps
 * so vehicles can legally turn at junctions while solid medians block illegal crossing.
 */
function clipMedianAtJunctions(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  yA: number,
  yB: number,
  width: number,
  height: number,
  style: MedianStyle,
  isBridge: boolean,
  roadIndex: number,
  junctions: [number, number][],
): MedianSegment[] {
  const segLen = Math.hypot(bx - ax, bz - az);
  if (segLen < 8.5) return [];
  const dirX = (bx - ax) / segLen;
  const dirZ = (bz - az) / segLen;

  // Collect blocked parameter intervals [t0, t1] where real junctions cut across the median
  const blocked: [number, number][] = [];
  const gapRadius = isBridge ? 0 : 12.5;
  if (!isBridge && gapRadius > 0) {
    for (let i = 0; i < junctions.length; i++) {
      const [jx, jz] = junctions[i];
      const dx = jx - ax;
      const dz = jz - az;
      const along = dx * dirX + dz * dirZ;
      if (along < -gapRadius || along > segLen + gapRadius) continue;
      const perp = Math.abs(-dx * dirZ + dz * dirX);
      if (perp > 9.5) continue;
      const halfT = gapRadius / segLen;
      const tMid = along / segLen;
      blocked.push([Math.max(0, tMid - halfT), Math.min(1, tMid + halfT)]);
    }
  }

  // Always reserve tiny clean clearance at raw road segment start/end junctions
  const endClear = isBridge ? 0 : Math.min(0.18, 3.0 / segLen);
  let intervals: [number, number][] = [[endClear, 1 - endClear]];
  for (const [b0, b1] of blocked) {
    const next: [number, number][] = [];
    for (const [s0, s1] of intervals) {
      if (b1 <= s0 || b0 >= s1) {
        next.push([s0, s1]);
      } else {
        if (b0 > s0) next.push([s0, b0]);
        if (b1 < s1) next.push([b1, s1]);
      }
    }
    intervals = next;
  }

  const out: MedianSegment[] = [];
  for (const [t0, t1] of intervals) {
    const subLen = (t1 - t0) * segLen;
    if (subLen < 6.0) continue;
    out.push({
      ax: ax + (bx - ax) * t0,
      az: az + (bz - az) * t0,
      bx: ax + (bx - ax) * t1,
      bz: az + (bz - az) * t1,
      yA: yA + (yB - yA) * t0,
      yB: yA + (yB - yA) * t1,
      width,
      height,
      style,
      isBridge,
      capStart: true,
      capEnd: true,
      dirX,
      dirZ,
      len: subLen,
      roadIndex,
      placeStreetlights: !isBridge && subLen >= 18 && style !== 'concrete_barrier',
    });
  }
  return out;
}

/**
 * Returns legal left-hand traffic lane center offsets (measured positively toward LEFT of edge direction)
 * for a given road classification.
 * - dual_oneway (2 lanes same dir): [outerLeft, innerRightFast]
 * - divided_4lane (2 lanes left of central median): [outerLeft, innerRightFast]
 * - oneway_single (1 or 2 lanes same dir)
 * - undivided_2lane (1 left-hand lane)
 */
export function getLegalLaneOffsets(cls: RoadClassification): number[] {
  const hw = cls.effectiveWidth * 0.5;
  if (cls.layout === 'dual_oneway') {
    const laneShift = Math.max(1.45, Math.min(2.15, hw * 0.48));
    return [laneShift, -laneShift]; // [slow outer left, fast overtaking right]
  }
  if (cls.layout === 'divided_4lane') {
    // 1.15m median -> half median = 0.575m; remaining carriageway = hw - 0.575m
    const innerEdge = 0.65;
    const laneW = (hw - innerEdge) * 0.5;
    return [innerEdge + laneW * 1.5, innerEdge + laneW * 0.5]; // [outer left, inner fast right]
  }
  if (cls.layout === 'oneway_single') {
    if (cls.laneCount >= 2) {
      const shift = Math.max(1.45, hw * 0.44);
      return [shift, -shift];
    }
    return [0];
  }
  // Undivided two-way road: Indian left-hand traffic
  return [Math.min(2.35, Math.max(1.3, cls.effectiveWidth * 0.24))];
}

/**
 * Physical collision against central road dividers so the player cannot drive
 * across solid medians into opposing traffic (respects vertical elevation so
 * ground-level medians never block flyover decks above).
 */
export function resolveMedianCollision(
  state: { x: number; y: number; z: number; yaw: number; speed: number; damageRatio: number; collidedSpeedDrop: number },
  vehRadius: number,
  index: MedianSpatialIndex,
): { hit: boolean; scrapeSpeed: number } {
  const cx = Math.floor(state.x / index.cellSize);
  const cz = Math.floor(state.z / index.cellSize);
  let hit = false;
  let maxDrop = 0;

  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const list = index.cells.get(`${cx + ox},${cz + oz}`);
      if (!list) continue;
      for (let k = 0; k < list.length; k++) {
        const m = index.medians[list[k]];
        const dx = m.bx - m.ax;
        const dz = m.bz - m.az;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 0.01) continue;
        const t = Math.max(0, Math.min(1, ((state.x - m.ax) * dx + (state.z - m.az) * dz) / lenSq));
        const qx = m.ax + dx * t;
        const qz = m.az + dz * t;
        const my = m.yA + (m.yB - m.yA) * t;
        // Skip medians on a different vertical deck (flyover vs ground road)
        if (Math.abs(state.y - my) > 1.8) continue;

        const minSep = m.width * 0.5 + vehRadius;
        const px = state.x - qx;
        const pz = state.z - qz;
        const dist = Math.hypot(px, pz);
        if (dist >= minSep) continue;

        // Compute outward push normal (prefer perpendicular if right on centerline)
        let nx = px;
        let nz = pz;
        if (dist > 0.001) {
          nx /= dist;
          nz /= dist;
        } else {
          nx = -m.dirZ;
          nz = m.dirX;
        }

        const pen = minSep - dist + 0.04;
        state.x += nx * pen;
        state.z += nz * pen;

        // Damp perpendicular velocity & gently deflect nose away so glancing scrapes slide cleanly instead of sticking
        const fwdX = -Math.sin(state.yaw);
        const fwdZ = -Math.cos(state.yaw);
        const motionSign = state.speed >= 0 ? 1 : -1;
        const intoDot = -(fwdX * motionSign * nx + fwdZ * motionSign * nz);
        if (Math.abs(state.speed) > 0.6 && intoDot > 0.03) {
          const drop = Math.abs(state.speed) * Math.min(0.36, intoDot * 0.44);
          state.speed -= Math.sign(state.speed) * drop;
          maxDrop = Math.max(maxDrop, drop);
          state.damageRatio = Math.min(1, state.damageRatio + drop * 0.0026);
          const cross = fwdX * nz - fwdZ * nx;
          state.yaw += Math.sign(cross) * Math.min(0.038, intoDot * 0.065 * Math.min(1, Math.abs(state.speed) / 6));
          if ('yawVel' in state && typeof state.yawVel === 'number') {
            state.yawVel *= 0.45;
          }
        }
        hit = true;
      }
    }
  }

  if (hit && maxDrop > state.collidedSpeedDrop) {
    state.collidedSpeedDrop = maxDrop;
  }
  return { hit, scrapeSpeed: maxDrop };
}
