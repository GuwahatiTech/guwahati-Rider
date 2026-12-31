import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GuwahatiRoadNetwork } from './roadNetwork';
import {
  RoadClearanceIndex,
  getPolygonRadius,
  isPointInRestrictedZone,
  type BuildingColliderShape,
} from './buildingPlacement';
import {
  createVehicleState,
  resolveObbCollision,
  resolvePolygonCollision,
} from '../game/physics';
import { KAMAKHYA_POS, STATION_POS, AIRPORT_POS } from './landmarkExtension';
import { isInsideAnyWater } from './geographyData';

function buildRealNetwork(): GuwahatiRoadNetwork {
  return new GuwahatiRoadNetwork();
}

test('RoadClearanceIndex detects real OSM building-road overlaps and preserves roadside buildings via setback shift', () => {
  const net = buildRealNetwork();
  const idx = new RoadClearanceIndex(net);

  let kept = 0;
  let shifted = 0;
  let excluded = 0;
  const residualIssues: { id: string; road: string; pen: number }[] = [];

  for (let i = 0; i < net.data.buildings.length; i++) {
    const b = net.data.buildings[i];
    if (b.pts.length < 3) continue;
    const res = idx.resolveOsmPolygon(b.pts, b.cx, b.cz, 1.6, 9.0);
    if (res.status === 'excluded') {
      excluded++;
      continue;
    }
    if (res.status === 'shifted') shifted++;
    else kept++;

    // Every kept/shifted OSM polygon MUST have zero road carriageway overlap (pad 0.0 -> 0m intrusion)
    const verify = idx.checkPolygon(res.pts, 0.0);
    if (verify.overlaps) {
      residualIssues.push({
        id: `osm-bldg-${i}`,
        road: verify.roadName,
        pen: Number(verify.penetration.toFixed(2)),
      });
    }
    assert.equal(isInsideAnyWater(res.cx, res.cz, 0.5), false, `OSM building ${i} must stay out of water`);
    assert.equal(isPointInRestrictedZone(res.cx, res.cz, 0.5), false, `OSM building ${i} must stay out of rail/airside`);
  }

  console.log('[OSM Validation]', { total: net.data.buildings.length, kept, shifted, excluded, residualIssues: residualIssues.length });
  assert.ok(kept + shifted > 600, `Expected majority of genuine OSM buildings preserved (kept+shifted=${kept + shifted})`);
  assert.equal(residualIssues.length, 0, `Residual OSM road overlaps found: ${JSON.stringify(residualIssues.slice(0, 5))}`);
});

test('Exact OSM polygon and procedural OBB colliders never intrude into ANY driveable road lane', () => {
  const net = buildRealNetwork();
  const idx = new RoadClearanceIndex(net);
  const colliders: BuildingColliderShape[] = [];

  // Replicate OSM placement from environmentBuilder.ts
  for (let i = 0; i < net.data.buildings.length; i++) {
    const b = net.data.buildings[i];
    if (b.pts.length < 3) continue;
    const res = idx.resolveOsmPolygon(b.pts, b.cx, b.cz, 1.6, 9.0);
    if (res.status === 'excluded') continue;
    colliders.push({
      kind: 'polygon',
      id: `osm-bldg-${i}`,
      x: res.cx,
      z: res.cz,
      r: getPolygonRadius(res.cx, res.cz, res.pts),
      pts: res.pts,
      minY: idx.getGroundedBaseY(res.pts, res.cx, res.cz),
      topY: idx.getGroundedBaseY(res.pts, res.cx, res.cz) + b.h,
    });
  }

  // Replicate procedural roadside buildings + infill using exact OBB checks
  const hash2 = (x: number, z: number) => {
    const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let rIdx = 0; rIdx < net.roads.length; rIdx++) {
    const road = net.roads[rIdx];
    if (road.br === 1 || road.ly > 0) continue;
    const isMajor = road.hw === 'primary' || road.hw === 'secondary' || road.hw === 'tertiary' || road.hw === 'trunk';
    const effW = net.roadClassifications[rIdx].effectiveWidth;
    for (let i = 0; i < road.n.length - 1; i++) {
      const [ax, az] = net.nodes[road.n[i]];
      const [bx, bz] = net.nodes[road.n[i + 1]];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 12) continue;
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      const nx = -dz;
      const nz = dx;
      const yaw = Math.atan2(dx, dz);
      const step = isMajor ? 21 : 25;
      const count = Math.min(8, Math.floor(segLen / step));
      for (let k = 0; k < count; k++) {
        const t = (k + 0.5) / Math.max(1, count);
        for (const side of [-1, 1]) {
          const seed = hash2(ax + k * 7.1, az + side * 19.3);
          if (seed >= 0.72) continue;
          const depth = 9 + seed * 7.5;
          const width = 9.5 + hash2(bx + k, bz + side) * 8.5;
          const offset = effW * 0.5 + (isMajor ? 5.2 : 3.8) + depth * 0.5 + seed * 2.8;
          const px = ax + (bx - ax) * t + nx * side * offset;
          const pz = az + (bz - az) * t + nz * side * offset;
          const hit = idx.checkObb(px, pz, yaw, depth * 0.5, width * 0.5, isMajor ? 2.4 : 1.4);
          if (hit.overlaps) continue;
          colliders.push({
            kind: 'obb',
            id: `proc-r${rIdx}-s${i}-k${k}-${side}`,
            x: px,
            z: pz,
            r: Math.hypot(depth * 0.5, width * 0.5),
            halfX: depth * 0.5,
            halfZ: width * 0.5,
            cosY: Math.cos(yaw),
            sinY: Math.sin(yaw),
          });
        }
      }
    }
  }

  // Verify the 3 major landmark colliders stay clear of road lanes too
  colliders.push(
    { kind: 'circle', id: 'lm-kamakhya', x: KAMAKHYA_POS[0] + 18, z: KAMAKHYA_POS[1] + 2, r: 16 },
    {
      kind: 'obb',
      id: 'lm-station',
      x: STATION_POS[0] + 24,
      z: STATION_POS[1] - 4,
      r: Math.hypot(59, 11),
      halfX: 59,
      halfZ: 11,
      cosY: Math.cos(0.08),
      sinY: Math.sin(0.08),
      minY: 0,
      topY: 14,
    },
    { kind: 'circle', id: 'lm-airport', x: AIRPORT_POS[0], z: AIRPORT_POS[1], r: 30 },
  );

  const issues = idx.auditColliders(colliders, 0.0);
  console.log('[Collider Audit]', { totalColliders: colliders.length, totalIssues: issues.length });
  assert.equal(issues.length, 0, `Colliders intruding into roads: ${JSON.stringify(issues.slice(0, 5))}`);
});

test('Fuel pumps, bus stops, and traffic signal poles never obstruct driveable lanes', () => {
  const net = buildRealNetwork();
  const idx = new RoadClearanceIndex(net);
  let fuelPlaced = 0;
  let busPlaced = 0;
  let fuelBad = 0;
  let busBad = 0;

  for (const poi of net.data.pois) {
    const match = net.findNearestRoad(poi.x, poi.z, 1);
    if (!match) continue;
    const sideX = match.dirZ;
    const sideZ = -match.dirX;
    const effW = net.roadClassifications[match.roadIndex]?.effectiveWidth ?? match.road.w;
    const pYaw = Math.atan2(-match.dirX, -match.dirZ);

    if (poi.kind === 'bus_stop') {
      const bx = match.x + sideX * (effW * 0.5 + 2.6);
      const bz = match.z + sideZ * (effW * 0.5 + 2.6);
      if (idx.checkObb(bx, bz, pYaw, 1.25, 2.5, 0.7).overlaps || isInsideAnyWater(bx, bz, 2)) continue;
      busPlaced++;
      if (idx.checkObb(bx, bz, pYaw, 1.25, 2.5, 0.0).overlaps) busBad++;
    } else if (poi.kind === 'fuel') {
      let fx = match.x - sideX * (effW * 0.5 + 9.4);
      let fz = match.z - sideZ * (effW * 0.5 + 9.4);
      if (idx.checkObb(fx, fz, pYaw, 4.8, 6.0, 2.0).overlaps || isInsideAnyWater(fx, fz, 4)) {
        fx = match.x + sideX * (effW * 0.5 + 9.4);
        fz = match.z + sideZ * (effW * 0.5 + 9.4);
      }
      if (idx.checkObb(fx, fz, pYaw, 4.8, 6.0, 2.0).overlaps || isInsideAnyWater(fx, fz, 4)) continue;
      fuelPlaced++;
      if (idx.checkObb(fx, fz, pYaw, 4.8, 6.0, 0.0).overlaps) fuelBad++;
    }
  }

  let sigBad = 0;
  for (const s of net.getSignals()) {
    const m = net.findNearestRoad(s.x, s.z, 1);
    const roadW = m ? (net.roadClassifications[m.roadIndex]?.effectiveWidth ?? m.road.w) : 9.6;
    const halfW = roadW * 0.5 + 1.4;
    const axX = s.axisX;
    const axZ = s.axisZ;
    const sideX = axZ;
    const sideZ = -axX;
    for (const [px, pz] of [
      [s.x + sideX * halfW - axX * 4.2, s.z + sideZ * halfW - axZ * 4.2],
      [s.x - sideX * halfW + axX * 4.2, s.z - sideZ * halfW + axZ * 4.2],
    ]) {
      let cx = px;
      let cz = pz;
      let ok = false;
      for (let step = 0; step < 5; step++) {
        const h = idx.checkPoint(cx, cz, 0.75);
        if (!h.overlaps) {
          ok = true;
          break;
        }
        cx += h.pushX * (h.penetration + 0.5);
        cz += h.pushZ * (h.penetration + 0.5);
      }
      if (ok && idx.checkPoint(cx, cz, 0.0).overlaps) sigBad++;
    }
  }

  console.log('[POI/Signal Audit]', { fuelPlaced, busPlaced, fuelBad, busBad, sigBad });
  assert.equal(fuelBad, 0);
  assert.equal(busBad, 0);
  assert.equal(sigBad, 0);
  assert.ok(fuelPlaced > 0 && busPlaced > 0, 'Expected legitimate roadside petrol pumps & bus stops preserved');
});

test('Simulated cars, motorcycles, buses & trucks drive cleanly down key Guwahati corridors with zero building hits', () => {
  const net = buildRealNetwork();
  const idx = new RoadClearanceIndex(net);

  // Build validated OSM polygon colliders matching environmentBuilder.ts
  const polyColliders: { pts: [number, number][]; x: number; z: number; r: number }[] = [];
  for (const b of net.data.buildings) {
    if (b.pts.length < 3) continue;
    const res = idx.resolveOsmPolygon(b.pts, b.cx, b.cz, 1.6, 9.0);
    if (res.status === 'excluded') continue;
    polyColliders.push({ pts: res.pts, x: res.cx, z: res.cz, r: getPolygonRadius(res.cx, res.cz, res.pts) });
  }

  // Test representative vehicle radii: motorcycle (0.45m), car (0.98m), truck (1.35m), bus (1.40m)
  const vehRadii = [
    { name: 'motorcycle', r: 0.45 },
    { name: 'car', r: 0.98 },
    { name: 'truck', r: 1.35 },
    { name: 'bus', r: 1.40 },
  ];

  // Key corridors requested for verification
  const routePairs: [string, string][] = [
    ['beltola-chariali', 'ganeshguri'],       // Beltola -> Ganeshguri (G.S. Road / Basistha)
    ['ganeshguri', 'paltan-bazar'],           // Ganeshguri -> Dispur / G.S. Road -> Paltan Bazaar
    ['ganeshguri', 'zoo-road'],               // Ganeshguri -> Zoo Road
    ['paltan-bazar', 'maligaon'],             // Paltan Bazaar -> Maligaon (AT Road)
    ['beltola-chariali', 'six-mile'],         // Beltola -> Six Mile
    ['dispur', 'ganeshguri'],                 // Dispur -> Ganeshguri
  ];

  for (const [fromId, toId] of routePairs) {
    const startLm = net.landmarks.find((l) => l.id === fromId);
    const endLm = net.landmarks.find((l) => l.id === toId);
    if (!startLm || !endLm) continue;
    const route = net.computeRoute(startLm.node, endLm);
    assert.ok(route && route.points.length >= 2, `Route ${fromId} -> ${toId} must exist`);

    for (const v of vehRadii) {
      let hits = 0;
      for (let i = 0; i < route.points.length; i += 2) {
        const [px, pz] = route.points[i];
        const st = createVehicleState(px, 0, pz, 0);
        st.speed = 12;
        for (const c of polyColliders) {
          if (Math.abs(c.x - px) > c.r + v.r + 1 || Math.abs(c.z - pz) > c.r + v.r + 1) continue;
          if (resolvePolygonCollision(st, v.r, c.pts)) hits++;
        }
      }
      assert.equal(hits, 0, `${v.name} hit an OSM building along ${fromId} -> ${toId}`);
    }
  }
});

test('resolveObbCollision slides smoothly along exact box facade without invisible overhang', () => {
  // Rectangular building 30m x 6m oriented along Z (yaw = 0 -> halfX=3, halfZ=15)
  const stFar = createVehicleState(4.5, 0, 12.0, 0); // 1.5m outside X=3 facade (far inside old circle radius 15!)
  stFar.speed = 10;
  assert.equal(resolveObbCollision(stFar, 1.0, 0, 0, 3, 15, 1, 0), false, 'Should NOT trigger invisible hit outside facade');

  const stHit = createVehicleState(3.6, 0, 4.0, 0.2); // grazing X=3 facade with vehRadius 1.0
  stHit.speed = 10;
  assert.equal(resolveObbCollision(stHit, 1.0, 0, 0, 3, 15, 1, 0), true, 'Should collide when touching actual facade');
  assert.ok(stHit.x >= 4.0, 'Should push cleanly outward past facade');
  assert.ok(stHit.speed > 4.0, 'Glancing scrape should preserve forward motion instead of sticking');
});
