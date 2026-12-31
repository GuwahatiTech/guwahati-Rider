import rawData from '../data/guwahatiPhase2.json';
import type { GuwahatiOsmDataset, Landmark, OsmRoad, RouteResult } from '../game/types';
import {
  classifyGuwahatiRoads,
  getLegalLaneOffsets,
  type DividedRoadAnalysis,
  type MedianSegment,
  type MedianSpatialIndex,
  type RoadClassification,
} from './dividedRoadSystem';

import {
  buildExtendedGuwahatiDataset,
  getNilachalTerrainElevation,
} from './landmarkExtension';
import {
  getGuwahatiTerrainElevation,
  registerFlatRoadCorridors,
  setNilachalElevationCallback,
} from './geographyData';

setNilachalElevationCallback(getNilachalTerrainElevation);

const EXTENDED = buildExtendedGuwahatiDataset(rawData as unknown as GuwahatiOsmDataset);
export const OSM_DATA: GuwahatiOsmDataset = EXTENDED.dataset;
export const CUSTOM_NODE_ELEVATIONS: Map<number, number> = EXTENDED.customNodeElevations;

// Keep elevated Ganeshguri Y-ramps connected flush to Kalaguru Bishnuprasad Rabha Flyover
// instead of plunging down to y=0.06 through Ganeshguri Lane / Radha Gobinda Baruah Road.
(function alignGaneshguriFlyoverRamps(): void {
  const nodes = OSM_DATA.nodes;
  const roads = OSM_DATA.roads;
  const computeCumProgress = (road: OsmRoad): number[] => {
    const cum: number[] = [0];
    let total = 0;
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = nodes[road.n[i]];
      const [bx, bz] = nodes[road.n[i + 1]];
      total += Math.hypot(bx - ax, bz - az);
      cum.push(total);
    }
    const safe = Math.max(1, total);
    return cum.map((d) => d / safe);
  };
  const archElev = (road: OsmRoad, prog: number): number => {
    const peak = road.ly >= 2 ? 6.6 : 5.4;
    return 0.06 + peak * Math.pow(Math.sin(Math.max(0, Math.min(1, prog)) * Math.PI), 0.72);
  };

  // Reference main elevated carriageway (Kalaguru Bishnuprasad Rabha Flyover)
  const mainBridges = roads.filter((r) => (r.br === 1 || r.ly > 0) && /Kalaguru Bishnuprasad Rabha Flyover$/i.test(r.name));
  const sharedBridgeY = new Map<number, number>();
  for (const r of mainBridges) {
    const progs = computeCumProgress(r);
    for (let i = 1; i < r.n.length - 1; i++) {
      sharedBridgeY.set(r.n[i], archElev(r, progs[i]));
    }
  }

  // Lift Ganeshguri Flyover's north merge end where it joins an interior node of the main flyover
  const ganeshguriRamp = roads.find((r) => (r.br === 1 || r.ly > 0) && /^Ganeshguri Flyover$/i.test(r.name));
  if (ganeshguriRamp && ganeshguriRamp.n.length >= 4) {
    const progs = computeCumProgress(ganeshguriRamp);
    const endNode = ganeshguriRamp.n[ganeshguriRamp.n.length - 1];
    const targetEndY = sharedBridgeY.get(endNode);
    if (targetEndY !== undefined) {
      let peakIdx = 0;
      let peakY = 0;
      for (let i = 0; i < ganeshguriRamp.n.length; i++) {
        const y = archElev(ganeshguriRamp, progs[i]);
        if (y > peakY) {
          peakY = y;
          peakIdx = i;
        }
      }
      const pPeak = progs[peakIdx];
      for (let i = peakIdx; i < ganeshguriRamp.n.length; i++) {
        const frac = progs[i] <= pPeak ? 0 : (progs[i] - pPeak) / Math.max(1e-4, 1 - pPeak);
        const y = peakY + (targetEndY - peakY) * frac;
        CUSTOM_NODE_ELEVATIONS.set(ganeshguriRamp.n[i], y);
        sharedBridgeY.set(ganeshguriRamp.n[i], y);
      }
    }
  }

  // Lift Kalaguru Bishnuprasad Rabha Flyover Ramp between its two elevated bridge junctions
  const slipRamp = roads.find((r) => (r.br === 1 || r.ly > 0) && /Kalaguru Bishnuprasad Rabha Flyover Ramp$/i.test(r.name));
  if (slipRamp && slipRamp.n.length >= 3) {
    const startY = sharedBridgeY.get(slipRamp.n[0]);
    const endY = sharedBridgeY.get(slipRamp.n[slipRamp.n.length - 1]);
    if (startY !== undefined && endY !== undefined) {
      const progs = computeCumProgress(slipRamp);
      for (let i = 0; i < slipRamp.n.length; i++) {
        const y = startY + (endY - startY) * progs[i];
        if (!CUSTOM_NODE_ELEVATIONS.has(slipRamp.n[i])) {
          CUSTOM_NODE_ELEVATIONS.set(slipRamp.n[i], y);
        }
      }
    }
  }
})();

export const LANDMARK_ANCHORS = {
  stationForecourtPos: EXTENDED.stationForecourtPos,
  kamakhyaParkingPos: EXTENDED.kamakhyaParkingPos,
  airportForecourtPos: EXTENDED.airportForecourtPos,
  kamakhyaGateNode: EXTENDED.kamakhyaGateNode,
  maligaonNode: EXTENDED.maligaonNode,
  azaraNode: EXTENDED.azaraNode,
};

export interface GraphEdge {
  to: number;
  dist: number;
  roadIndex: number;
  segIndex: number;
  road: OsmRoad;
  dirX: number;
  dirZ: number;
  isReverse: boolean;
  yA: number;
  yB: number;
}

export interface SignalInfo {
  x: number;
  z: number;
  node: number;
  phaseOffset: number;
  axisX: number;
  axisZ: number;
}

export interface NearestRoadMatch {
  x: number;
  z: number;
  y: number;
  dist: number;
  road: OsmRoad;
  roadIndex: number;
  segmentIndex: number;
  t: number;
  dirX: number;
  dirZ: number;
  nodeA: number;
  nodeB: number;
}

export interface RoadSegmentRef {
  roadIndex: number;
  segIndex: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  yA: number;
  yB: number;
  halfWidth: number;
}

/**
 * Computes road elevation Y based on OSM bridge/flyover layer tags so real
 * flyovers (Sixmile, Dispur, Ganeshguri, Supermarket, Basistha) rise cleanly.
 */
export function getRoadNodeElevation(
  nodeIdx: number,
  road: OsmRoad,
  segmentProgress: number,
): number {
  const custom = CUSTOM_NODE_ELEVATIONS.get(nodeIdx);
  if (custom !== undefined) return custom;
  if (!road.br && road.ly <= 0) return 0.06;
  const peak = road.ly >= 2 ? 6.6 : 5.4;
  // Smooth arch along the flyover bridge length
  const ramp = Math.sin(Math.max(0, Math.min(1, segmentProgress)) * Math.PI);
  return 0.06 + peak * Math.pow(ramp, 0.72);
}

export class GuwahatiRoadNetwork {
  public readonly data: GuwahatiOsmDataset = OSM_DATA;
  public readonly nodes: [number, number][] = OSM_DATA.nodes;
  public readonly roads: OsmRoad[] = OSM_DATA.roads;
  public readonly landmarks: Landmark[] = OSM_DATA.landmarks;
  public readonly adj: Map<number, GraphEdge[]> = new Map();
  public readonly trafficAdj: Map<number, GraphEdge[]> = new Map();
  public readonly intersectionNodes: number[] = [];
  public readonly majorNodes: number[] = [];
  public readonly segments: RoadSegmentRef[] = [];
  public readonly dividedAnalysis: DividedRoadAnalysis;
  public readonly roadClassifications: RoadClassification[];
  public readonly medians: MedianSegment[];
  public readonly medianIndex: MedianSpatialIndex;

  private readonly cellSize = 160;
  private readonly spatialGrid: Map<string, number[]> = new Map();
  private readonly roadCumulativeLen: number[][] = [];
  private readonly roadTotalLen: number[] = [];
  private readonly signalPositions: SignalInfo[] = [];

  constructor() {
    this.buildGraph();
    this.dividedAnalysis = classifyGuwahatiRoads(this.nodes, this.roads, this.intersectionNodes, CUSTOM_NODE_ELEVATIONS);
    this.roadClassifications = this.dividedAnalysis.classifications;
    this.medians = this.dividedAnalysis.medians;
    this.medianIndex = this.dividedAnalysis.medianIndex;
    // Update segment half-widths to match real effective carriageway widths
    for (let i = 0; i < this.segments.length; i++) {
      this.segments[i].halfWidth = this.roadClassifications[this.segments[i].roadIndex].effectiveWidth * 0.5;
    }
    // Register all flat ground road corridors so hills blend down cleanly along every street
    const flatCorridors: { ax: number; az: number; bx: number; bz: number; halfW: number }[] = [];
    for (let i = 0; i < this.segments.length; i++) {
      const seg = this.segments[i];
      const road = this.roads[seg.roadIndex];
      if (!road) continue;
      // Exclude steep uphill Kamakhya Temple approach & Saraighat bridge approaches
      if (/Kamakhya Temple Road|Kamakhya Parking|Saraighat/i.test(road.name)) continue;
      if (seg.yA > 1.5 || seg.yB > 1.5) continue;
      flatCorridors.push({ ax: seg.ax, az: seg.az, bx: seg.bx, bz: seg.bz, halfW: seg.halfWidth });
    }
    registerFlatRoadCorridors(flatCorridors);
    this.buildSignals();
  }

  public getRoadClassification(roadIndex: number): RoadClassification {
    return this.roadClassifications[roadIndex];
  }

  public getLaneOffsetsForRoad(roadIndex: number): number[] {
    const cls = this.roadClassifications[roadIndex];
    return cls ? getLegalLaneOffsets(cls) : [1.8];
  }

  public getRoadSurfaceBias(roadIndex: number): number {
    const road = this.roads[roadIndex];
    const cls = this.roadClassifications[roadIndex];
    if (!road || !cls) return 0.06;
    if (
      cls.layout === 'dual_oneway' ||
      cls.layout === 'divided_4lane' ||
      road.hw === 'primary' ||
      road.hw === 'trunk' ||
      road.hw === 'motorway'
    ) {
      return 0.14;
    }
    if (road.hw === 'secondary' || road.hw === 'tertiary' || road.hw.endsWith('_link')) {
      return 0.10;
    }
    return 0.06;
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private buildGraph(): void {
    const degree = new Map<number, number>();
    const majorSet = new Set<number>();

    for (let rIdx = 0; rIdx < this.roads.length; rIdx++) {
      const road = this.roads[rIdx];
      const cum: number[] = [0];
      let total = 0;
      for (let i = 0; i < road.n.length - 1; i++) {
        const a = road.n[i];
        const b = road.n[i + 1];
        const [ax, az] = this.nodes[a];
        const [bx, bz] = this.nodes[b];
        total += Math.hypot(bx - ax, bz - az);
        cum.push(total);
      }
      this.roadCumulativeLen.push(cum);
      this.roadTotalLen.push(Math.max(1, total));

      for (let i = 0; i < road.n.length - 1; i++) {
        const a = road.n[i];
        const b = road.n[i + 1];
        const [ax, az] = this.nodes[a];
        const [bx, bz] = this.nodes[b];
        const dist = Math.hypot(bx - ax, bz - az);
        if (dist < 0.1) continue;
        const dirX = (bx - ax) / dist;
        const dirZ = (bz - az) / dist;

        const pA = cum[i] / Math.max(1, total);
        const pB = cum[i + 1] / Math.max(1, total);
        const yA = getRoadNodeElevation(a, road, pA);
        const yB = getRoadNodeElevation(b, road, pB);

        if (!this.adj.has(a)) this.adj.set(a, []);
        if (!this.adj.has(b)) this.adj.set(b, []);
        const fwdEdge: GraphEdge = { to: b, dist, roadIndex: rIdx, segIndex: i, road, dirX, dirZ, isReverse: false, yA, yB };
        const revEdge: GraphEdge = { to: a, dist, roadIndex: rIdx, segIndex: i, road, dirX: -dirX, dirZ: -dirZ, isReverse: true, yA: yB, yB: yA };
        this.adj.get(a)!.push(fwdEdge);
        // Keep reverse edges in adj (penalized in A*) so player is never stranded on clipped one-way stubs
        this.adj.get(b)!.push(revEdge);

        // Strict one-way graph for AI traffic (never drives wrong-way on ow=1 flyovers or divided carriageways)
        if (!this.trafficAdj.has(a)) this.trafficAdj.set(a, []);
        if (!this.trafficAdj.has(b)) this.trafficAdj.set(b, []);
        this.trafficAdj.get(a)!.push(fwdEdge);
        if (road.ow !== 1) {
          this.trafficAdj.get(b)!.push(revEdge);
        }

        degree.set(a, (degree.get(a) || 0) + 1);
        degree.set(b, (degree.get(b) || 0) + 1);

        if (road.hw !== 'residential') {
          majorSet.add(a);
          majorSet.add(b);
        }

        const segRef: RoadSegmentRef = {
          roadIndex: rIdx,
          segIndex: i,
          ax,
          az,
          bx,
          bz,
          yA,
          yB,
          halfWidth: road.w * 0.5,
        };
        const sIdx = this.segments.length;
        this.segments.push(segRef);

        const minCx = Math.floor(Math.min(ax, bx) / this.cellSize);
        const maxCx = Math.floor(Math.max(ax, bx) / this.cellSize);
        const minCz = Math.floor(Math.min(az, bz) / this.cellSize);
        const maxCz = Math.floor(Math.max(az, bz) / this.cellSize);
        for (let cx = minCx; cx <= maxCx; cx++) {
          for (let cz = minCz; cz <= maxCz; cz++) {
            const k = this.cellKey(cx, cz);
            let list = this.spatialGrid.get(k);
            if (!list) {
              list = [];
              this.spatialGrid.set(k, list);
            }
            list.push(sIdx);
          }
        }
      }
    }

    for (const [nid, deg] of degree.entries()) {
      if (deg >= 3 && majorSet.has(nid)) this.intersectionNodes.push(nid);
    }
    this.majorNodes.push(...majorSet);
  }

  private computeSignalAxis(nodeId: number): { axisX: number; axisZ: number } {
    const edges = this.adj.get(nodeId) || [];
    if (!edges.length) return { axisX: 0, axisZ: -1 };
    let best = edges[0];
    let bestRank = -1;
    for (const e of edges) {
      const rank = e.road.hw === 'primary' || e.road.hw === 'trunk' ? 3 : e.road.hw === 'secondary' ? 2 : 1;
      if (rank > bestRank) {
        bestRank = rank;
        best = e;
      }
    }
    return { axisX: best.dirX, axisZ: best.dirZ };
  }

  private buildSignals(): void {
    const usedNodes = new Set<number>();
    // Add real OSM traffic signal POIs first
    for (const poi of this.data.pois) {
      if (poi.kind !== 'signal') continue;
      const match = this.findNearestRoad(poi.x, poi.z);
      if (match) {
        const nid = match.nodeA;
        if (!usedNodes.has(nid)) {
          usedNodes.add(nid);
          const [nx, nz] = this.nodes[nid];
          const axis = this.computeSignalAxis(nid);
          this.signalPositions.push({ x: nx, z: nz, node: nid, phaseOffset: (nid * 7.3) % 25, ...axis });
        }
      }
    }
    // Add major 3+/4-way junctions along the corridor (well-spaced >= 180m)
    for (const nid of this.intersectionNodes) {
      if (usedNodes.has(nid)) continue;
      const [nx, nz] = this.nodes[nid];
      let tooClose = false;
      for (const s of this.signalPositions) {
        if (Math.hypot(s.x - nx, s.z - nz) < 180) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose && this.signalPositions.length < 56) {
        usedNodes.add(nid);
        const axis = this.computeSignalAxis(nid);
        this.signalPositions.push({ x: nx, z: nz, node: nid, phaseOffset: (nid * 5.1) % 25, ...axis });
      }
    }
  }

  public getSignals(): SignalInfo[] {
    return this.signalPositions;
  }

  /**
   * Two-phase signal cycle (25s total with 0.5s all-red clearance):
   * Phase A (primary road axis): 0..9.5s green, 9.5..12s amber, 12..25s red
   * Phase B (cross street axis): 0..12.5s red, 12.5..22s green, 22..24.5s amber, 24.5..25s red
   */
  public getSignalPhaseState(
    signalIndex: number,
    elapsedSec: number,
    phase: 'A' | 'B',
  ): 'green' | 'amber' | 'red' {
    const sig = this.signalPositions[signalIndex];
    if (!sig) return 'green';
    const cycle = ((elapsedSec + sig.phaseOffset) % 25 + 25) % 25;
    if (phase === 'A') {
      if (cycle < 9.5) return 'green';
      if (cycle < 12.0) return 'amber';
      return 'red';
    }
    if (cycle < 12.5) return 'red';
    if (cycle < 22.0) return 'green';
    if (cycle < 24.5) return 'amber';
    return 'red';
  }

  public getSignalStateForApproach(
    signalIndex: number,
    elapsedSec: number,
    approachDirX: number,
    approachDirZ: number,
  ): 'green' | 'amber' | 'red' {
    const sig = this.signalPositions[signalIndex];
    if (!sig) return 'green';
    const align = Math.abs(approachDirX * sig.axisX + approachDirZ * sig.axisZ);
    return this.getSignalPhaseState(signalIndex, elapsedSec, align >= 0.65 ? 'A' : 'B');
  }

  public getSignalStateAt(signalIndex: number, elapsedSec: number): 'green' | 'amber' | 'red' {
    return this.getSignalPhaseState(signalIndex, elapsedSec, 'A');
  }

  public getRoadProgress(roadIndex: number, segIndex: number, t: number): number {
    const cum = this.roadCumulativeLen[roadIndex];
    const total = this.roadTotalLen[roadIndex];
    if (!cum || cum.length <= segIndex + 1 || total <= 0) return 0;
    const len = cum[segIndex] + (cum[segIndex + 1] - cum[segIndex]) * t;
    return len / total;
  }

  public worldToLatLon(x: number, z: number): { lat: number; lon: number } {
    const { lat: oLat, lon: oLon, mPerLat, mPerLon } = this.data.origin;
    return {
      lat: oLat - z / mPerLat,
      lon: oLon + x / mPerLon,
    };
  }

  public findNearestRoad(x: number, z: number, maxCells = 2, preferElevated?: boolean): NearestRoadMatch | null {
    const cx0 = Math.floor(x / this.cellSize);
    const cz0 = Math.floor(z / this.cellSize);
    let best: NearestRoadMatch | null = null;
    let bestScore = Infinity;

    const searchRadius = (r: number) => {
      for (let cx = cx0 - r; cx <= cx0 + r; cx++) {
        for (let cz = cz0 - r; cz <= cz0 + r; cz++) {
          const list = this.spatialGrid.get(this.cellKey(cx, cz));
          if (!list) continue;
          for (let k = 0; k < list.length; k++) {
            const seg = this.segments[list[k]];
            const dx = seg.bx - seg.ax;
            const dz = seg.bz - seg.az;
            const lenSq = dx * dx + dz * dz;
            if (lenSq < 0.001) continue;
            const t = Math.max(0, Math.min(1, ((x - seg.ax) * dx + (z - seg.az) * dz) / lenSq));
            const px = seg.ax + dx * t;
            const pz = seg.az + dz * t;
            const d = Math.hypot(x - px, z - pz);
            const y = seg.yA + (seg.yB - seg.yA) * t;
            let score = d;
            if (preferElevated !== undefined && d <= this.roads[seg.roadIndex].w * 0.7) {
              const isSegElevated = y > 1.8;
              if (preferElevated !== isSegElevated) score += 12;
            }
            if (score < bestScore) {
              bestScore = score;
              const len = Math.sqrt(lenSq);
              const road = this.roads[seg.roadIndex];
              best = {
                x: px,
                z: pz,
                y,
                dist: d,
                road,
                roadIndex: seg.roadIndex,
                segmentIndex: seg.segIndex,
                t,
                dirX: dx / len,
                dirZ: dz / len,
                nodeA: road.n[seg.segIndex],
                nodeB: road.n[seg.segIndex + 1],
              };
            }
          }
        }
      }
    };

    searchRadius(maxCells);
    if (!best) {
      let bestDist = Infinity;
      // Fallback scan over all segments when far outside urban center
      for (let k = 0; k < this.segments.length; k++) {
        const seg = this.segments[k];
        const dx = seg.bx - seg.ax;
        const dz = seg.bz - seg.az;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 0.001) continue;
        const t = Math.max(0, Math.min(1, ((x - seg.ax) * dx + (z - seg.az) * dz) / lenSq));
        const px = seg.ax + dx * t;
        const pz = seg.az + dz * t;
        const d = Math.hypot(x - px, z - pz);
        if (d < bestDist) {
          bestDist = d;
          const len = Math.sqrt(lenSq);
          const road = this.roads[seg.roadIndex];
          best = {
            x: px,
            z: pz,
            y: seg.yA + (seg.yB - seg.yA) * t,
            dist: d,
            road,
            roadIndex: seg.roadIndex,
            segmentIndex: seg.segIndex,
            t,
            dirX: dx / len,
            dirZ: dz / len,
            nodeA: road.n[seg.segIndex],
            nodeB: road.n[seg.segIndex + 1],
          };
        }
      }
    }

    return best;
  }

  public getSpawnPoint(landmarkId = 'beltola-chariali'): {
    x: number;
    z: number;
    y: number;
    yaw: number;
    node: number;
    landmark: Landmark;
  } {
    const landmark = this.landmarks.find((l) => l.id === landmarkId) ?? this.landmarks[0];
    const [lx, lz] = this.nodes[landmark.node];
    const edges = this.adj.get(landmark.node) || [];
    // Prefer heading northward (-Z) along main arterial (e.g., Beltola -> Survey -> Last Gate)
    let chosen = edges[0];
    let bestScore = -Infinity;
    for (const e of edges) {
      const roadBoost = e.road.hw === 'primary' ? 2 : e.road.hw === 'secondary' ? 1.5 : e.road.hw === 'tertiary' ? 1 : 0;
      const northScore = -e.dirZ * 1.6 + roadBoost;
      if (northScore > bestScore) {
        bestScore = northScore;
        chosen = e;
      }
    }
    const dirX = chosen ? chosen.dirX : 0;
    const dirZ = chosen ? chosen.dirZ : -1;
    // Left-hand traffic lane offset (India drives on the left!)
    const laneLeftX = dirZ;
    const laneLeftZ = -dirX;
    const laneOffset = chosen
      ? this.getLaneOffsetsForRoad(chosen.roadIndex)[0]
      : 1.8;
    const yaw = Math.atan2(-dirX, -dirZ); // Three.js forward = -Z when yaw=0
    return {
      x: lx + laneLeftX * laneOffset,
      z: lz + laneLeftZ * laneOffset,
      y: 0.06,
      yaw,
      node: landmark.node,
      landmark,
    };
  }

  public getNearestLandmark(x: number, z: number): { landmark: Landmark; dist: number } {
    let best = this.landmarks[0];
    let bestD = Infinity;
    for (const lm of this.landmarks) {
      const d = Math.hypot(lm.x - x, lm.z - z);
      if (d < bestD) {
        bestD = d;
        best = lm;
      }
    }
    return { landmark: best, dist: bestD };
  }

  public getReadableRoadName(match: NearestRoadMatch | null): string {
    if (!match) return 'Off Road';
    if (match.road.name && match.road.name.trim()) return match.road.name;
    const lm = this.getNearestLandmark(match.x, match.z);
    if (match.road.hw === 'primary' || match.road.hw === 'trunk') return `G.S. Road (${lm.landmark.name})`;
    if (match.road.hw === 'secondary') return `${lm.landmark.name} Arterial Rd`;
    if (match.road.hw === 'tertiary') return `${lm.landmark.name} Connector`;
    return `${lm.landmark.name} Lane`;
  }

  public findNearestNode(x: number, z: number): number {
    const match = this.findNearestRoad(x, z, 3);
    if (match) {
      const [ax, az] = this.nodes[match.nodeA];
      const [bx, bz] = this.nodes[match.nodeB];
      return Math.hypot(x - ax, z - az) <= Math.hypot(x - bx, z - bz) ? match.nodeA : match.nodeB;
    }
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.nodes.length; i++) {
      const d = Math.hypot(this.nodes[i][0] - x, this.nodes[i][1] - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * Computes a shortest path using A* on the real OpenStreetMap road graph.
   */
  public computeRoute(startNode: number, goalLandmark: Landmark): RouteResult | null {
    const goal = goalLandmark.node;
    if (startNode === goal) {
      return {
        nodes: [goal],
        points: [this.nodes[goal]],
        distanceMeters: 0,
        roadNames: [],
        destinationName: goalLandmark.name,
        destinationId: goalLandmark.id,
      };
    }

    const [gx, gz] = this.nodes[goal];
    const gScore = new Map<number, number>([[startNode, 0]]);
    const fScore = new Map<number, number>([
      [startNode, Math.hypot(this.nodes[startNode][0] - gx, this.nodes[startNode][1] - gz)],
    ]);
    const prev = new Map<number, { from: number; road: OsmRoad; yAtTo: number }>();
    const open: number[] = [startNode];
    const inOpen = new Set<number>([startNode]);
    const closed = new Set<number>();

    while (open.length > 0) {
      let bestIdx = 0;
      let bestF = fScore.get(open[0]) ?? Infinity;
      for (let i = 1; i < open.length; i++) {
        const f = fScore.get(open[i]) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          bestIdx = i;
        }
      }
      const cur = open[bestIdx];
      open[bestIdx] = open[open.length - 1];
      open.pop();
      inOpen.delete(cur);

      if (cur === goal) {
        const pathNodes: number[] = [];
        const pathElevs: number[] = [];
        const roadNamesRev: string[] = [];
        let k: number | undefined = cur;
        while (k !== undefined && k !== startNode) {
          pathNodes.push(k);
          const p = prev.get(k);
          if (!p) break;
          pathElevs.push(p.yAtTo);
          if (p.road.name && p.road.name.trim()) roadNamesRev.push(p.road.name.trim());
          k = p.from;
        }
        pathNodes.push(startNode);
        pathElevs.push(0.06);
        pathNodes.reverse();
        pathElevs.reverse();
        // Reverse collected road names to match start -> destination driving order
        const roadNamesOrdered: string[] = [];
        const seen = new Set<string>();
        for (let i = roadNamesRev.length - 1; i >= 0; i--) {
          const rn = roadNamesRev[i];
          if (!seen.has(rn)) {
            seen.add(rn);
            roadNamesOrdered.push(rn);
          }
        }
        const points = pathNodes.map((nid) => this.nodes[nid]);
        return {
          nodes: pathNodes,
          points,
          distanceMeters: Math.round(gScore.get(goal) ?? 0),
          roadNames: roadNamesOrdered,
          destinationName: goalLandmark.name,
          destinationId: goalLandmark.id,
          segmentElevations: pathElevs,
        };
      }

      closed.add(cur);
      const edges = this.adj.get(cur) || [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (closed.has(e.to)) continue;
        // Prefer arterial roads and strongly penalize wrong-way traversal on OSM one-way roads
        const baseWeight =
          e.road.hw === 'primary' || e.road.hw === 'trunk'
            ? 0.92
            : e.road.hw === 'secondary'
              ? 0.96
              : e.road.hw === 'tertiary'
                ? 1.0
                : 1.18;
        const onewayPenalty = e.road.ow === 1 && e.isReverse ? 6.0 : 1.0;
        const tentative = (gScore.get(cur) ?? Infinity) + e.dist * baseWeight * onewayPenalty;
        if (tentative < (gScore.get(e.to) ?? Infinity)) {
          prev.set(e.to, { from: cur, road: e.road, yAtTo: e.yB });
          gScore.set(e.to, (gScore.get(cur) ?? 0) + e.dist);
          const h = Math.hypot(this.nodes[e.to][0] - gx, this.nodes[e.to][1] - gz);
          fScore.set(e.to, tentative + h);
          if (!inOpen.has(e.to)) {
            open.push(e.to);
            inOpen.add(e.to);
          }
        }
      }
    }

    return null;
  }

  public computeRemainingRouteDistance(x: number, z: number, route: RouteResult): number {
    const pts = route.points;
    if (pts.length < 2) return 0;
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = Math.hypot(pts[i][0] - x, pts[i][1] - z);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    let rem = Math.hypot(pts[bestIdx][0] - x, pts[bestIdx][1] - z);
    for (let i = bestIdx; i < pts.length - 1; i++) {
      rem += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    }
    return Math.round(rem);
  }

  public getRoadElevationAt(x: number, z: number, preferElevated?: boolean): number {
    const m = this.findNearestRoad(x, z, 1, preferElevated);
    if (m) {
      const effW = this.roadClassifications[m.roadIndex]?.effectiveWidth ?? m.road.w;
      if (m.dist <= effW * 0.65) return m.y;
    }
    return getGuwahatiTerrainElevation(x, z);
  }

  public getTrafficDensityFactor(x: number, z: number): number {
    const { landmark, dist } = this.getNearestLandmark(x, z);
    const busy = new Set([
      'ganeshguri', 'super-market', 'dispur', 'last-gate', 'six-mile', 'christian-basti',
      'paltan-bazar', 'fancy-bazar', 'panbazar', 'bharalumukh', 'ulubari', 'bhangagarh',
      'abc-point', 'chandmari', 'zoo-tiniali', 'guwahati-club',
    ]);
    if (busy.has(landmark.id) && dist < 480) return 1.35;
    if (landmark.id === 'beltola-chariali' && dist < 350) return 1.15;
    return 0.85;
  }
}

let singletonNetwork: GuwahatiRoadNetwork | null = null;
export function getRoadNetwork(): GuwahatiRoadNetwork {
  if (!singletonNetwork) singletonNetwork = new GuwahatiRoadNetwork();
  return singletonNetwork;
}
