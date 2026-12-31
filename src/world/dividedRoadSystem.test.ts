import test from 'node:test';
import assert from 'node:assert/strict';
import rawData from '../data/guwahatiPhase2.json';
import type { GuwahatiOsmDataset } from '../game/types';
import {
  classifyGuwahatiRoads,
  getLegalLaneOffsets,
  resolveMedianCollision,
} from './dividedRoadSystem';

const data = rawData as unknown as GuwahatiOsmDataset;

function getIntersectionNodeIds(): number[] {
  const deg = new Map<number, number>();
  const major = new Set<number>();
  for (const r of data.roads) {
    for (let i = 0; i < r.n.length - 1; i++) {
      const a = r.n[i];
      const b = r.n[i + 1];
      deg.set(a, (deg.get(a) ?? 0) + 1);
      deg.set(b, (deg.get(b) ?? 0) + 1);
      if (r.hw !== 'residential') {
        major.add(a);
        major.add(b);
      }
    }
  }
  const out: number[] = [];
  for (const [nid, d] of deg.entries()) {
    if (d >= 3 && major.has(nid)) out.push(nid);
  }
  return out;
}

const analysis = classifyGuwahatiRoads(data.nodes, data.roads, getIntersectionNodeIds());

test('detects real paired dual-carriageway roads on G.S. Road, Zoo Road, VIP Road, and NH-27/37', () => {
  assert.ok(analysis.stats.dualOneWayCount >= 40, `expected >=40 paired dual_oneway carriageways, got ${analysis.stats.dualOneWayCount}`);
  assert.ok(analysis.stats.medianSegmentCount >= 80, `expected >=80 physical median segments, got ${analysis.stats.medianSegmentCount}`);
  assert.ok(analysis.stats.landscapedCount >= 10, `expected landscaped medians on arterial roads, got ${analysis.stats.landscapedCount}`);

  const gsRoads = analysis.classifications.filter((c) => /G\.S\. Road/i.test(data.roads[c.roadIndex].name));
  const gsDual = gsRoads.filter((c) => c.layout === 'dual_oneway');
  assert.ok(gsDual.length >= 6, `expected G.S. Road sections classified as dual_oneway, got ${gsDual.length}/${gsRoads.length}`);
  for (const c of gsDual) {
    assert.equal(c.laneCount, 2, 'each G.S. Road carriageway must have 2 lanes');
    assert.ok(c.effectiveWidth >= 5.8 && c.effectiveWidth <= 7.6, `expected realistic ~7m carriageway width on G.S. Road, got ${c.effectiveWidth.toFixed(2)}m`);
    assert.ok(c.pairSeparation >= c.effectiveWidth + 0.8, 'paired G.S. Road carriageways must not overlap');
  }

  const zooRoads = analysis.classifications.filter((c) => /Radha Gobinda Baruah Road/i.test(data.roads[c.roadIndex].name));
  assert.ok(zooRoads.some((c) => c.layout === 'dual_oneway'), 'expected Zoo Road (R.G. Baruah) to include dual_oneway sections');
});

test('preserves narrow undivided sections like Beltola College Road and residential streets', () => {
  const beltola = analysis.classifications.filter((c) => /Beltola College Road/i.test(data.roads[c.roadIndex].name));
  assert.ok(beltola.length > 0, 'expected Beltola College Road in dataset');
  for (const c of beltola) {
    assert.equal(c.layout, 'undivided_2lane', 'Beltola College Road must remain undivided');
  }

  const residentialDivided = analysis.classifications.filter(
    (c) => data.roads[c.roadIndex].hw === 'residential' && (c.layout === 'dual_oneway' || c.layout === 'divided_4lane'),
  );
  assert.equal(residentialDivided.length, 0, 'residential lanes must never be falsely converted to 4-lane divided roads');
});

test('getLegalLaneOffsets follows Indian Left-Hand Traffic (outer left slow, inner right fast)', () => {
  const dual = analysis.classifications.find((c) => c.layout === 'dual_oneway')!;
  const dualLanes = getLegalLaneOffsets(dual);
  assert.equal(dualLanes.length, 2);
  assert.ok(dualLanes[0] > dualLanes[1], 'outer left lane offset must be greater than inner right fast lane');

  const div4 = analysis.classifications.find((c) => c.layout === 'divided_4lane');
  if (div4) {
    const lanes = getLegalLaneOffsets(div4);
    assert.equal(lanes.length, 2);
    assert.ok(lanes[0] > lanes[1] && lanes[1] > 1.5, 'both lanes on divided_4lane must stay strictly left of central divider');
  }

  const undiv = analysis.classifications.find((c) => c.layout === 'undivided_2lane')!;
  const undivLanes = getLegalLaneOffsets(undiv);
  assert.equal(undivLanes.length, 1);
  assert.ok(undivLanes[0] > 1.0, 'undivided road lane must keep left');
});

test('resolveMedianCollision physically blocks vehicles from crossing central dividers while ignoring flyover elevation mismatch', () => {
  const m = analysis.medians.find((seg) => !seg.isBridge && seg.len > 15)!;
  const midX = (m.ax + m.bx) * 0.5;
  const midZ = (m.az + m.bz) * 0.5;
  const rightX = -m.dirZ;
  const rightZ = m.dirX;

  // Vehicle pushing slightly across median at ground elevation
  const st = {
    x: midX - rightX * 0.25,
    y: m.yA,
    z: midZ - rightZ * 0.25,
    yaw: Math.atan2(-rightX, -rightZ),
    speed: 12,
    damageRatio: 0,
    collidedSpeedDrop: 0,
  };
  const res = resolveMedianCollision(st, 0.9, analysis.medianIndex);
  assert.equal(res.hit, true, 'expected vehicle intersecting solid divider to collide');
  const distAfter = Math.hypot(st.x - midX, st.z - midZ);
  assert.ok(distAfter >= m.width * 0.5 + 0.89, `expected player pushed outside divider, got dist=${distAfter.toFixed(2)}`);
  assert.ok(st.speed < 12, 'expected impact damping when scraping divider');

  // Same XY on elevated flyover above ground median should NOT collide
  const elevated = {
    x: midX,
    y: m.yA + 5.6,
    z: midZ,
    yaw: 0,
    speed: 15,
    damageRatio: 0,
    collidedSpeedDrop: 0,
  };
  const resElev = resolveMedianCollision(elevated, 0.9, analysis.medianIndex);
  assert.equal(resElev.hit, false, 'flyover vehicle must not collide with ground median below');
});
