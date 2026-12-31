import type { GuwahatiRoadNetwork } from './roadNetwork';
import { isInsideLandmarkExclusion, isPointInOrientedRect, RESTRICTED_ZONES } from './landmarkExtension';
import { getGuwahatiTerrainElevation, isInsideAnyWater } from './geographyData';

export type BuildingColliderShape =
  | {
      kind: 'circle';
      x: number;
      z: number;
      r: number;
      minY?: number;
      topY?: number;
      id?: string;
    }
  | {
      kind: 'obb';
      x: number;
      z: number;
      r: number; // bounding circle radius for broad-phase reject
      halfX: number;
      halfZ: number;
      cosY: number;
      sinY: number;
      minY?: number;
      topY?: number;
      id?: string;
    }
  | {
      kind: 'polygon';
      x: number;
      z: number;
      r: number; // bounding circle radius for broad-phase reject
      pts: [number, number][];
      minY?: number;
      topY?: number;
      id?: string;
    };

export interface OverlapHit {
  overlaps: boolean;
  roadIndex: number;
  roadName: string;
  isElevated: boolean;
  isBridge: boolean;
  clearance: number; // negative => intrudes into road surface/setback buffer
  penetration: number; // positive => depth of intrusion into (halfWidth + setbackPad)
  pushX: number; // unit vector pointing away from offending road centerline
  pushZ: number;
}

export interface BuildingAuditEntry {
  id: string;
  source: 'osm' | 'procedural' | 'infill' | 'north_guwahati' | 'fuel' | 'bus_stop' | 'signal';
  roadName: string;
  penetration: number;
  action: 'shifted' | 'excluded';
  detail?: string;
}

export interface BuildingValidationReport {
  osmTotal: number;
  osmKeptDirect: number;
  osmShifted: number;
  osmExcluded: number;
  proceduralExcluded: number;
  poiExcluded: number;
  issues: BuildingAuditEntry[];
}

export function pointToSegmentInfo(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; cx: number; cz: number; t: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) {
    return { dist: Math.hypot(px - ax, pz - az), cx: ax, cz: az, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return { dist: Math.hypot(px - cx, pz - cz), cx, cz, t };
}

export function segmentsIntersect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): boolean {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return false;
}

export function isPointInPolygon2D(px: number, pz: number, pts: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i];
    const [xj, zj] = pts[j];
    const intersects = (zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Computes world-space 4 corners matching Three.js rotation.y = yaw with BoxGeometry(halfX*2, h, halfZ*2). */
export function getObbCorners(
  cx: number,
  cz: number,
  yaw: number,
  halfX: number,
  halfZ: number,
): [number, number][] {
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  // Three.js rotation.y(yaw): local +X -> (cosY, -sinY), local +Z -> (sinY, cosY)
  const xx = cosY * halfX;
  const xz = -sinY * halfX;
  const zx = sinY * halfZ;
  const zz = cosY * halfZ;
  return [
    [cx + xx + zx, cz + xz + zz],
    [cx - xx + zx, cz - xz + zz],
    [cx - xx - zx, cz - xz - zz],
    [cx + xx - zx, cz + xz - zz],
  ];
}

export function isPointInRestrictedZone(x: number, z: number, pad = 0): boolean {
  for (let i = 0; i < RESTRICTED_ZONES.length; i++) {
    if (isPointInOrientedRect(x, z, RESTRICTED_ZONES[i], pad)) return true;
  }
  return false;
}

/** Returns polygon bounding radius around (cx, cz). */
export function getPolygonRadius(cx: number, cz: number, pts: [number, number][]): number {
  let maxR = 1;
  for (let i = 0; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - cx, pts[i][1] - cz);
    if (d > maxR) maxR = d;
  }
  return maxR;
}

/** Exact minimum distance between a closed 2D polygon and a line segment (0 if intersecting or containing). */
export function polygonToSegmentDistance(
  pts: [number, number][],
  ax: number,
  az: number,
  bx: number,
  bz: number,
): { dist: number; closestRoadX: number; closestRoadZ: number; closestPolyX: number; closestPolyZ: number } {
  const n = pts.length;
  if (isPointInPolygon2D(ax, az, pts)) {
    return { dist: 0, closestRoadX: ax, closestRoadZ: az, closestPolyX: ax, closestPolyZ: az };
  }
  if (isPointInPolygon2D(bx, bz, pts)) {
    return { dist: 0, closestRoadX: bx, closestRoadZ: bz, closestPolyX: bx, closestPolyZ: bz };
  }

  let bestDist = Infinity;
  let bestRX = ax;
  let bestRZ = az;
  let bestPX = pts[0][0];
  let bestPZ = pts[0][1];

  for (let i = 0; i < n; i++) {
    const [p1x, p1z] = pts[i];
    const [p2x, p2z] = pts[(i + 1) % n];
    if (segmentsIntersect(p1x, p1z, p2x, p2z, ax, az, bx, bz)) {
      const mx = (p1x + p2x) * 0.5;
      const mz = (p1z + p2z) * 0.5;
      const ri = pointToSegmentInfo(mx, mz, ax, az, bx, bz);
      return { dist: 0, closestRoadX: ri.cx, closestRoadZ: ri.cz, closestPolyX: mx, closestPolyZ: mz };
    }
    // Vertex -> road segment
    const vToR = pointToSegmentInfo(p1x, p1z, ax, az, bx, bz);
    if (vToR.dist < bestDist) {
      bestDist = vToR.dist;
      bestRX = vToR.cx;
      bestRZ = vToR.cz;
      bestPX = p1x;
      bestPZ = p1z;
    }
    // Road endpoints -> polygon edge
    const aToE = pointToSegmentInfo(ax, az, p1x, p1z, p2x, p2z);
    if (aToE.dist < bestDist) {
      bestDist = aToE.dist;
      bestRX = ax;
      bestRZ = az;
      bestPX = aToE.cx;
      bestPZ = aToE.cz;
    }
    const bToE = pointToSegmentInfo(bx, bz, p1x, p1z, p2x, p2z);
    if (bToE.dist < bestDist) {
      bestDist = bToE.dist;
      bestRX = bx;
      bestRZ = bz;
      bestPX = bToE.cx;
      bestPZ = bToE.cz;
    }
  }

  return { dist: bestDist, closestRoadX: bestRX, closestRoadZ: bestRZ, closestPolyX: bestPX, closestPolyZ: bestPZ };
}

/**
 * High-speed spatial grid over EVERY driveable road segment (using effectiveWidth for divided 2+2 roads,
 * plus flyovers, bridges, and intersections) for exact building, POI, and prop clearance validation.
 */
export class RoadClearanceIndex {
  private readonly cellSize = 80;
  private readonly grid = new Map<string, number[]>();
  private readonly network: GuwahatiRoadNetwork;

  constructor(network: GuwahatiRoadNetwork) {
    this.network = network;
    for (let si = 0; si < network.segments.length; si++) {
      const s = network.segments[si];
      const pad = s.halfWidth + 8;
      const minX = Math.floor((Math.min(s.ax, s.bx) - pad) / this.cellSize);
      const maxX = Math.floor((Math.max(s.ax, s.bx) + pad) / this.cellSize);
      const minZ = Math.floor((Math.min(s.az, s.bz) - pad) / this.cellSize);
      const maxZ = Math.floor((Math.max(s.az, s.bz) + pad) / this.cellSize);
      for (let cx = minX; cx <= maxX; cx++) {
        for (let cz = minZ; cz <= maxZ; cz++) {
          const key = `${cx},${cz}`;
          let arr = this.grid.get(key);
          if (!arr) {
            arr = [];
            this.grid.set(key, arr);
          }
          arr.push(si);
        }
      }
    }
  }

  private collectCandidateSegments(minX: number, maxX: number, minZ: number, maxZ: number): number[] {
    const cx0 = Math.floor(minX / this.cellSize);
    const cx1 = Math.floor(maxX / this.cellSize);
    const cz0 = Math.floor(minZ / this.cellSize);
    const cz1 = Math.floor(maxZ / this.cellSize);
    const seen = new Set<number>();
    const out: number[] = [];
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cz = cz0; cz <= cz1; cz++) {
        const list = this.grid.get(`${cx},${cz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const si = list[i];
          if (!seen.has(si)) {
            seen.add(si);
            out.push(si);
          }
        }
      }
    }
    return out;
  }

  /**
   * Checks a closed world-space polygon against ALL nearby road carriageways, junctions, flyovers, and bridges.
   * Returns exact worst intrusion and outward unit normal pointing away from the offending road centerline.
   */
  public checkPolygon(
    pts: [number, number][],
    setbackPad = 1.6,
    opts?: { allowElevatedDeckClearance?: boolean; buildingTopY?: number },
  ): OverlapHit {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let cxSum = 0;
    let czSum = 0;
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
      cxSum += px;
      czSum += pz;
    }
    const polyCx = cxSum / pts.length;
    const polyCz = czSum / pts.length;

    const searchPad = setbackPad + 4;
    const candidates = this.collectCandidateSegments(minX - searchPad, maxX + searchPad, minZ - searchPad, maxZ + searchPad);

    let worstPen = -Infinity;
    let worstSegIdx = -1;
    let worstClearance = Infinity;
    let worstPushX = 1;
    let worstPushZ = 0;

    for (let i = 0; i < candidates.length; i++) {
      const si = candidates[i];
      const s = this.network.segments[si];
      const road = this.network.roads[s.roadIndex];
      const isBridge = road.br === 1 || road.ly > 0;
      const segMinY = Math.min(s.yA, s.yB);

      // On bridges/flyovers keep horizontal clearance against elevated deck & piers
      if (opts?.allowElevatedDeckClearance && isBridge && segMinY > 5.0 && (opts.buildingTopY ?? 99) < segMinY - 1.5) {
        continue;
      }

      const required = s.halfWidth + setbackPad;
      const rMinX = Math.min(s.ax, s.bx) - required;
      const rMaxX = Math.max(s.ax, s.bx) + required;
      const rMinZ = Math.min(s.az, s.bz) - required;
      const rMaxZ = Math.max(s.az, s.bz) + required;
      if (maxX < rMinX || minX > rMaxX || maxZ < rMinZ || minZ > rMaxZ) continue;

      const dInfo = polygonToSegmentDistance(pts, s.ax, s.az, s.bx, s.bz);
      const clearance = dInfo.dist - s.halfWidth;
      const pen = required - dInfo.dist;
      if (pen > worstPen) {
        worstPen = pen;
        worstClearance = clearance;
        worstSegIdx = si;

        // Push vector points from closest point on road centerline toward polygon centroid
        let px = polyCx - dInfo.closestRoadX;
        let pz = polyCz - dInfo.closestRoadZ;
        let pLen = Math.hypot(px, pz);
        if (pLen < 0.05) {
          // Centroid sits right on centerline -> push perpendicular to road
          const rdx = s.bx - s.ax;
          const rdz = s.bz - s.az;
          const rLen = Math.hypot(rdx, rdz) || 1;
          px = -rdz / rLen;
          pz = rdx / rLen;
          pLen = 1;
        }
        worstPushX = px / pLen;
        worstPushZ = pz / pLen;
      }
    }

    if (worstSegIdx === -1 || worstPen <= 0) {
      return {
        overlaps: false,
        roadIndex: -1,
        roadName: '',
        isElevated: false,
        isBridge: false,
        clearance: worstSegIdx === -1 ? Infinity : worstClearance,
        penetration: 0,
        pushX: 0,
        pushZ: 0,
      };
    }

    const s = this.network.segments[worstSegIdx];
    const road = this.network.roads[s.roadIndex];
    const isBridge = road.br === 1 || road.ly > 0;
    const isElevated = Math.max(s.yA, s.yB) > 1.8;
    return {
      overlaps: true,
      roadIndex: s.roadIndex,
      roadName: road.name || road.hw || 'Unnamed road',
      isElevated,
      isBridge,
      clearance: worstClearance,
      penetration: worstPen,
      pushX: worstPushX,
      pushZ: worstPushZ,
    };
  }

  /** Checks an oriented rectangular footprint against all nearby roads. */
  public checkObb(
    cx: number,
    cz: number,
    yaw: number,
    halfX: number,
    halfZ: number,
    setbackPad = 1.6,
  ): OverlapHit {
    return this.checkPolygon(getObbCorners(cx, cz, yaw, halfX, halfZ), setbackPad);
  }

  /** Checks a single point (e.g., pole, bollard, pedestrian, parked bike) against ALL nearby roads. */
  public checkPoint(x: number, z: number, pad = 0.6): OverlapHit {
    const candidates = this.collectCandidateSegments(x - pad - 2, x + pad + 2, z - pad - 2, z + pad + 2);
    let worstPen = -Infinity;
    let worstSegIdx = -1;
    let worstClearance = Infinity;
    let pushX = 1;
    let pushZ = 0;

    for (let i = 0; i < candidates.length; i++) {
      const si = candidates[i];
      const s = this.network.segments[si];
      const req = s.halfWidth + pad;
      const ri = pointToSegmentInfo(x, z, s.ax, s.az, s.bx, s.bz);
      const pen = req - ri.dist;
      if (pen > worstPen) {
        worstPen = pen;
        worstClearance = ri.dist - s.halfWidth;
        worstSegIdx = si;
        const dx = x - ri.cx;
        const dz = z - ri.cz;
        const len = Math.hypot(dx, dz);
        if (len > 0.05) {
          pushX = dx / len;
          pushZ = dz / len;
        } else {
          const rdx = s.bx - s.ax;
          const rdz = s.bz - s.az;
          const rLen = Math.hypot(rdx, rdz) || 1;
          pushX = -rdz / rLen;
          pushZ = rdx / rLen;
        }
      }
    }

    if (worstSegIdx === -1 || worstPen <= 0) {
      return {
        overlaps: false,
        roadIndex: -1,
        roadName: '',
        isElevated: false,
        isBridge: false,
        clearance: worstSegIdx === -1 ? Infinity : worstClearance,
        penetration: 0,
        pushX: 0,
        pushZ: 0,
      };
    }

    const s = this.network.segments[worstSegIdx];
    const road = this.network.roads[s.roadIndex];
    return {
      overlaps: true,
      roadIndex: s.roadIndex,
      roadName: road.name || road.hw || 'Unnamed road',
      isElevated: Math.max(s.yA, s.yB) > 1.8,
      isBridge: road.br === 1 || road.ly > 0,
      clearance: worstClearance,
      penetration: worstPen,
      pushX,
      pushZ,
    };
  }

  /** Checks if a polygon is clear of landmark exclusions, water bodies, and restricted zones (rail tracks / airport airside). */
  public isFootprintEnvironmentSafe(pts: [number, number][], cx: number, cz: number, pad = 2.0): boolean {
    if (isInsideLandmarkExclusion(cx, cz, 6)) return false;
    if (isInsideAnyWater(cx, cz, 4)) return false;
    if (isPointInRestrictedZone(cx, cz, pad)) return false;
    for (let i = 0; i < pts.length; i++) {
      const [px, pz] = pts[i];
      if (isInsideAnyWater(px, pz, 1.5)) return false;
      if (isPointInRestrictedZone(px, pz, 0.5)) return false;
    }
    return true;
  }

  /**
   * For genuine OSM buildings that graze a road setback, attempts up to 3 gentle perpendicular setback shifts
   * (max total shift <= maxShift) to preserve the building cleanly outside ALL road lanes, water, and restricted zones.
   */
  public resolveOsmPolygon(
    pts: [number, number][],
    cx: number,
    cz: number,
    setbackPad = 1.6,
    maxShift = 9.0,
  ): {
    status: 'ok' | 'shifted' | 'excluded';
    pts: [number, number][];
    cx: number;
    cz: number;
    shiftDist: number;
    hit: OverlapHit;
    reason?: string;
  } {
    if (!this.isFootprintEnvironmentSafe(pts, cx, cz, 2.0)) {
      return {
        status: 'excluded',
        pts,
        cx,
        cz,
        shiftDist: 0,
        hit: {
          overlaps: true,
          roadIndex: -1,
          roadName: 'Water / Restricted / Landmark Exclusion',
          isElevated: false,
          isBridge: false,
          clearance: 0,
          penetration: 0,
          pushX: 0,
          pushZ: 0,
        },
        reason: 'environment_exclusion',
      };
    }

    const firstHit = this.checkPolygon(pts, setbackPad);
    if (!firstHit.overlaps) {
      return { status: 'ok', pts, cx, cz, shiftDist: 0, hit: firstHit };
    }

    // Attempt iterative gentle push out of road boundary (preserves legitimate roadside OSM buildings!)
    let curPts = pts.map((p): [number, number] => [p[0], p[1]]);
    let curCx = cx;
    let curCz = cz;
    let totalShiftX = 0;
    let totalShiftZ = 0;

    for (let iter = 0; iter < 3; iter++) {
      const h = this.checkPolygon(curPts, setbackPad);
      if (!h.overlaps) {
        const shiftDist = Math.hypot(totalShiftX, totalShiftZ);
        if (shiftDist <= maxShift && this.isFootprintEnvironmentSafe(curPts, curCx, curCz, 1.5)) {
          return { status: 'shifted', pts: curPts, cx: curCx, cz: curCz, shiftDist, hit: firstHit };
        }
        return { status: 'excluded', pts, cx, cz, shiftDist, hit: firstHit, reason: 'shift_too_far_or_blocked' };
      }
      const step = Math.min(maxShift, h.penetration + 0.65);
      const sx = h.pushX * step;
      const sz = h.pushZ * step;
      totalShiftX += sx;
      totalShiftZ += sz;
      if (Math.hypot(totalShiftX, totalShiftZ) > maxShift) {
        return { status: 'excluded', pts, cx, cz, shiftDist: Math.hypot(totalShiftX, totalShiftZ), hit: firstHit, reason: 'exceeds_max_shift' };
      }
      curCx += sx;
      curCz += sz;
      curPts = curPts.map(([px, pz]): [number, number] => [px + sx, pz + sz]);
    }

    const finalHit = this.checkPolygon(curPts, setbackPad);
    if (!finalHit.overlaps && this.isFootprintEnvironmentSafe(curPts, curCx, curCz, 1.5)) {
      return {
        status: 'shifted',
        pts: curPts,
        cx: curCx,
        cz: curCz,
        shiftDist: Math.hypot(totalShiftX, totalShiftZ),
        hit: firstHit,
      };
    }

    return {
      status: 'excluded',
      pts,
      cx,
      cz,
      shiftDist: Math.hypot(totalShiftX, totalShiftZ),
      hit: firstHit,
      reason: 'unresolvable_road_overlap',
    };
  }

  /** Computes safe grounded Y for a building footprint without letting hillside vertices float or sink. */
  public getGroundedBaseY(pts: [number, number][], cx: number, cz: number): number {
    let minY = Math.max(0, getGuwahatiTerrainElevation(cx, cz));
    for (let i = 0; i < pts.length; i++) {
      const y = Math.max(0, getGuwahatiTerrainElevation(pts[i][0], pts[i][1]));
      if (y < minY) minY = y;
    }
    return minY > 0.25 ? minY - 0.35 : 0;
  }

  /**
   * Validates any generated collider array against all driveable road carriageways (0m surface tolerance).
   * Used by automated tests and diagnostics to guarantee ZERO invisible road-blocking collision boxes.
   */
  public auditColliders(colliders: BuildingColliderShape[], roadClearancePad = 0.0): BuildingAuditEntry[] {
    const issues: BuildingAuditEntry[] = [];
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (c.kind === 'polygon') {
        const hit = this.checkPolygon(c.pts, roadClearancePad);
        if (hit.overlaps) {
          issues.push({
            id: c.id ?? `poly-${i}`,
            source: 'osm',
            roadName: hit.roadName,
            penetration: Number(hit.penetration.toFixed(2)),
            action: 'excluded',
            detail: 'polygon_collider_overlaps_road',
          });
        }
      } else if (c.kind === 'obb') {
        const yaw = Math.atan2(c.sinY, c.cosY);
        const hit = this.checkObb(c.x, c.z, yaw, c.halfX, c.halfZ, roadClearancePad);
        if (hit.overlaps) {
          issues.push({
            id: c.id ?? `obb-${i}`,
            source: 'procedural',
            roadName: hit.roadName,
            penetration: Number(hit.penetration.toFixed(2)),
            action: 'excluded',
            detail: 'obb_collider_overlaps_road',
          });
        }
      } else {
        const hit = this.checkPoint(c.x, c.z, c.r + roadClearancePad);
        if (hit.overlaps) {
          issues.push({
            id: c.id ?? `circle-${i}`,
            source: 'osm',
            roadName: hit.roadName,
            penetration: Number(hit.penetration.toFixed(2)),
            action: 'excluded',
            detail: 'circle_collider_overlaps_road',
          });
        }
      }
    }
    return issues;
  }
}
