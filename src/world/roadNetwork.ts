import rawData from '../data/guwahatiPhase1.json';
import type { GuwahatiOsmDataset, Landmark, OsmRoad, RouteResult } from '../game/types';

export const OSM_DATA = rawData as unknown as GuwahatiOsmDataset;

export interface GraphEdge {
  to: number;
  dist: number;
  roadIndex: number;
  road: OsmRoad;
  dirX: number;
  dirZ: number;
  isReverse: boolean;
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
  if (!road.br && road.ly <= 0) return 0.06;
  const peak = road.ly >= 2 ? 6.6 : 5.4;
  // Smooth arch along the flyover bridge length
  const ramp = Math.sin(Math.max(0, Math.min(1, segmentProgress)) * Math.PI);
  void nodeIdx;
  return 0.06 + peak * Math.pow(ramp, 0.72);
}

export class GuwahatiRoadNetwork {
  public readonly data: GuwahatiOsmDataset = OSM_DATA;
  public readonly nodes: [number, number][] = OSM_DATA.nodes;
  public readonly roads: OsmRoad[] = OSM_DATA.roads;
  public readonly landmarks: Landmark[] = OSM_DATA.landmarks;
  public readonly adj: Map<number, GraphEdge[]> = new Map();
  public readonly intersectionNodes: number[] = [];
  public readonly majorNodes: number[] = [];
  public readonly segments: RoadSegmentRef[] = [];

  private readonly cellSize = 160;
  private readonly spatialGrid: Map<string, number[]> = new Map();
  private readonly roadCumulativeLen: number[][] = [];
  private readonly roadTotalLen: number[] = [];
  private readonly signalPositions: { x: number; z: number; node: number; phaseOffset: number }[] = [];

  constructor() {
    this.buildGraph();
    this.buildSignals();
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

        if (!this.adj.has(a)) this.adj.set(a, []);
        if (!this.adj.has(b)) this.adj.set(b, []);
        this.adj.get(a)!.push({ to: b, dist, roadIndex: rIdx, road, dirX, dirZ, isReverse: false });
        // Allow bidirectional navigation in graph so player/GPS is never stranded on one-way link tags
        this.adj.get(b)!.push({ to: a, dist, roadIndex: rIdx, road, dirX: -dirX, dirZ: -dirZ, isReverse: true });

        degree.set(a, (degree.get(a) || 0) + 1);
        degree.set(b, (degree.get(b) || 0) + 1);

        if (road.hw !== 'residential') {
          majorSet.add(a);
          majorSet.add(b);
        }

        const pA = cum[i] / Math.max(1, total);
        const pB = cum[i + 1] / Math.max(1, total);
        const segRef: RoadSegmentRef = {
          roadIndex: rIdx,
          segIndex: i,
          ax,
          az,
          bx,
          bz,
          yA: getRoadNodeElevation(a, road, pA),
          yB: getRoadNodeElevation(b, road, pB),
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
          this.signalPositions.push({ x: nx, z: nz, node: nid, phaseOffset: (nid * 7.3) % 24 });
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
      if (!tooClose && this.signalPositions.length < 28) {
        usedNodes.add(nid);
        this.signalPositions.push({ x: nx, z: nz, node: nid, phaseOffset: (nid * 5.1) % 24 });
      }
    }
  }

  public getSignals() {
    return this.signalPositions;
  }

  public getSignalStateAt(signalIndex: number, elapsedSec: number): 'green' | 'amber' | 'red' {
    const sig = this.signalPositions[signalIndex];
    if (!sig) return 'green';
    const cycle = (elapsedSec + sig.phaseOffset) % 22;
    if (cycle < 10) return 'green';
    if (cycle < 12.5) return 'amber';
    return 'red';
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

  public findNearestRoad(x: number, z: number, maxCells = 2): NearestRoadMatch | null {
    const cx0 = Math.floor(x / this.cellSize);
    const cz0 = Math.floor(z / this.cellSize);
    let best: NearestRoadMatch | null = null;
    let bestDist = Infinity;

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
      }
    };

    searchRadius(maxCells);
    if (!best) {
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
    const laneOffset = chosen ? Math.min(2.2, chosen.road.w * 0.22) : 1.8;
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
    const prev = new Map<number, { from: number; road: OsmRoad }>();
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
        const roadNamesSet = new Set<string>();
        let k: number | undefined = cur;
        while (k !== undefined && k !== startNode) {
          pathNodes.push(k);
          const p = prev.get(k);
          if (!p) break;
          if (p.road.name) roadNamesSet.add(p.road.name);
          k = p.from;
        }
        pathNodes.push(startNode);
        pathNodes.reverse();
        const points = pathNodes.map((nid) => this.nodes[nid]);
        return {
          nodes: pathNodes,
          points,
          distanceMeters: Math.round(gScore.get(goal) ?? 0),
          roadNames: [...roadNamesSet],
          destinationName: goalLandmark.name,
          destinationId: goalLandmark.id,
        };
      }

      closed.add(cur);
      const edges = this.adj.get(cur) || [];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (closed.has(e.to)) continue;
        // Slight preference for arterial roads over narrow residential lanes
        const weightFactor =
          e.road.hw === 'primary' || e.road.hw === 'trunk'
            ? 0.92
            : e.road.hw === 'secondary'
              ? 0.96
              : e.road.hw === 'tertiary'
                ? 1.0
                : 1.18;
        const tentative = (gScore.get(cur) ?? Infinity) + e.dist * weightFactor;
        if (tentative < (gScore.get(e.to) ?? Infinity)) {
          prev.set(e.to, { from: cur, road: e.road });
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

  public getRoadElevationAt(x: number, z: number): number {
    const m = this.findNearestRoad(x, z, 1);
    if (m && m.dist <= m.road.w * 0.65) {
      return m.y;
    }
    return 0.0;
  }

  public getTrafficDensityFactor(x: number, z: number): number {
    const { landmark, dist } = this.getNearestLandmark(x, z);
    const busy = new Set(['ganeshguri', 'super-market', 'dispur', 'last-gate', 'six-mile', 'christian-basti']);
    if (busy.has(landmark.id) && dist < 450) return 1.35;
    if (landmark.id === 'beltola-chariali' && dist < 350) return 1.15;
    return 0.85;
  }
}

let singletonNetwork: GuwahatiRoadNetwork | null = null;
export function getRoadNetwork(): GuwahatiRoadNetwork {
  if (!singletonNetwork) singletonNetwork = new GuwahatiRoadNetwork();
  return singletonNetwork;
}
