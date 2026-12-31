import assert from 'node:assert/strict';
import test from 'node:test';
import { getRoadNetwork, getRoadNodeElevation } from './roadNetwork';
import {
  BAHINI_CHANNEL,
  BASISTHA_CHANNEL,
  BHARALU_CHANNEL,
  BRAHMAPUTRA_NORTH_BANK,
  BRAHMAPUTRA_SOUTH_BANK,
  DEEPOR_BEEL_POS,
  FERRY_CROSSINGS,
  MORA_BHARALU_CHANNEL,
  SARAIGHAT_BRIDGE_SPEC,
  UMANANDA_POS,
  getBrahmaputraNorthZ,
  getBrahmaputraSouthZ,
  getBrahmaputraWidthAt,
  getGuwahatiTerrainElevation,
  getRawGuwahatiHillElevation,
  isInBrahmaputra,
  isInDeeporBeel,
  isOnUmanandaIsland,
} from './geographyData';
import { AIRPORT_POS, KAMAKHYA_POS, STATION_POS } from './landmarkExtension';

test('Guwahati hill ranges rise naturally across all specified real-world zones', () => {
  // Ensure road network initializes flat corridor mask
  getRoadNetwork();
  const nilachalH = getGuwahatiTerrainElevation(KAMAKHYA_POS[0], KAMAKHYA_POS[1]);
  const basisthaH = getRawGuwahatiHillElevation(2200, 4400);
  const hengrabariH = getRawGuwahatiHillElevation(1400, -2300);
  const narakasurH = getRawGuwahatiHillElevation(-2450, -1300);
  const noonmatiH = getRawGuwahatiHillElevation(2200, -5950);
  const narengiH = getRawGuwahatiHillElevation(4500, -4550);
  const fatasilH = getRawGuwahatiHillElevation(-6800, -1750);
  const bhootnathH = getRawGuwahatiHillElevation(-7500, -3780);
  const northGhyH = getRawGuwahatiHillElevation(-12400, -7250);

  assert.ok(nilachalH >= 55 && nilachalH <= 60, `Nilachal summit expected ~58m, got ${nilachalH}`);
  assert.ok(basisthaH >= 80, `Basistha-Garbhanga hill expected >=80m, got ${basisthaH}`);
  assert.ok(hengrabariH >= 45, `Hengrabari hill expected >=45m, got ${hengrabariH}`);
  assert.ok(narakasurH >= 55, `Narakasur hill expected >=55m, got ${narakasurH}`);
  assert.ok(noonmatiH >= 65, `Noonmati hill expected >=65m, got ${noonmatiH}`);
  assert.ok(narengiH >= 80, `Narengi hill expected >=80m, got ${narengiH}`);
  assert.ok(fatasilH >= 75, `Fatasil hill expected >=75m, got ${fatasilH}`);
  assert.ok(bhootnathH >= 30, `Bhootnath ridge expected >=30m, got ${bhootnathH}`);
  assert.ok(northGhyH >= 50, `North Guwahati hill expected >=50m, got ${northGhyH}`);
});

test('Flat urban valley roads, railway station, and LGBI airport runway remain unburied', () => {
  const net = getRoadNetwork();
  // Check major flat landmarks stay near y = 0
  for (const id of ['beltola-chariali', 'dispur', 'ganeshguri', 'paltan-bazar', 'fancy-bazar', 'panbazar']) {
    const lm = net.landmarks.find((l) => l.id === id);
    assert.ok(lm, `Missing landmark ${id}`);
    const e = getGuwahatiTerrainElevation(lm.x, lm.z);
    assert.ok(Math.abs(e) < 1.2, `Landmark ${id} should remain flat near 0m, got ${e.toFixed(2)}m`);
  }
  const aptE = getGuwahatiTerrainElevation(AIRPORT_POS[0] - 250, AIRPORT_POS[1]);
  assert.ok(Math.abs(aptE) < 0.5, `Airport runway must stay flat, got ${aptE}`);
  const stE = getGuwahatiTerrainElevation(STATION_POS[0], STATION_POS[1]);
  assert.ok(Math.abs(stE) < 1.2, `Railway station must stay flat, got ${stE}`);
});

test('Brahmaputra geometry spans south & north banks, narrows at Saraighat, and hosts Umananda Island', () => {
  assert.ok(BRAHMAPUTRA_SOUTH_BANK.length >= 15);
  assert.ok(BRAHMAPUTRA_NORTH_BANK.length >= 15);
  const wSaraighat = getBrahmaputraWidthAt(-12170);
  const wEast = getBrahmaputraWidthAt(1200);
  assert.ok(wSaraighat > 1100 && wSaraighat < 2300, `Saraighat gorge width should be ~1.2-2.2km, got ${wSaraighat}`);
  assert.ok(wEast > wSaraighat, `Brahmaputra should widen east of Guwahati (${wEast} > ${wSaraighat})`);
  assert.ok(isOnUmanandaIsland(UMANANDA_POS[0], UMANANDA_POS[1]));
  assert.ok(!isInBrahmaputra(UMANANDA_POS[0], UMANANDA_POS[1])); // Island sits above water
  assert.ok(getGuwahatiTerrainElevation(UMANANDA_POS[0], UMANANDA_POS[1]) > 15);
  assert.ok(isInBrahmaputra(-5200, -6500)); // Open Brahmaputra channel north of Fancy Bazaar
});

test('Bharalu connects via Bahini to Brahmaputra at Bharalumukh; Basistha drains to Mora Bharalu & Deepor Beel (NOT Brahmaputra)', () => {
  // Bahini downstream meets Bharalu upstream at Jonali
  const bahiniEnd = BAHINI_CHANNEL.points[BAHINI_CHANNEL.points.length - 1];
  const bharaluStart = BHARALU_CHANNEL.points[0];
  assert.ok(Math.hypot(bahiniEnd[0] - bharaluStart[0], bahiniEnd[1] - bharaluStart[1]) < 5);

  // Bharalu mouth empties into the Brahmaputra south bank at Bharalumukh
  const bharaluMouth = BHARALU_CHANNEL.points[BHARALU_CHANNEL.points.length - 1];
  const southBankAtMouth = getBrahmaputraSouthZ(bharaluMouth[0]);
  assert.ok(Math.abs(bharaluMouth[1] - southBankAtMouth) < 80, 'Bharalu must discharge into Brahmaputra at Bharalumukh');

  // Basistha drains into Mora Bharalu -> Deepor Beel
  const basisthaEnd = BASISTHA_CHANNEL.points[BASISTHA_CHANNEL.points.length - 1];
  const moraStart = MORA_BHARALU_CHANNEL.points[0];
  assert.ok(Math.hypot(basisthaEnd[0] - moraStart[0], basisthaEnd[1] - moraStart[1]) < 5);
  const moraEnd = MORA_BHARALU_CHANNEL.points[MORA_BHARALU_CHANNEL.points.length - 1];
  assert.ok(isInDeeporBeel(moraEnd[0], moraEnd[1], 100), 'Mora Bharalu must feed into Deepor Beel');

  // Basistha & Mora Bharalu must stay FAR south of Brahmaputra (never directly connected!)
  for (const [bx, bz] of [...BASISTHA_CHANNEL.points, ...MORA_BHARALU_CHANNEL.points]) {
    const northGap = bz - getBrahmaputraSouthZ(bx);
    assert.ok(northGap > 4000, `Basistha/Mora Bharalu point (${bx},${bz}) must stay south of Brahmaputra (gap=${northGap})`);
  }
  assert.ok(isInDeeporBeel(DEEPOR_BEEL_POS[0], DEEPOR_BEEL_POS[1]));
});

test('Saraighat Bridge clears Brahmaputra with separate lower rail deck, and Fancy Bazaar uses ferry (NO road bridge)', () => {
  const net = getRoadNetwork();
  assert.ok(SARAIGHAT_BRIDGE_SPEC.roadElevation >= 16);
  assert.ok(SARAIGHAT_BRIDGE_SPEC.railElevation < SARAIGHAT_BRIDGE_SPEC.roadElevation - 5);

  const sgRoad = net.roads.find((r) => r.name === 'Saraighat Bridge');
  assert.ok(sgRoad && sgRoad.br === 1, 'Saraighat Bridge road must exist with br=1');
  const midNode = sgRoad.n[Math.floor(sgRoad.n.length / 2)];
  const midElev = getRoadNodeElevation(midNode, sgRoad, 0.5);
  assert.ok(midElev >= 17.5, `Saraighat road deck should be ~18m above water, got ${midElev}`);

  // Confirm NO road bridge connects Fancy Bazaar (-5280..-4900) directly across the Brahmaputra to North Guwahati
  for (const r of net.roads) {
    if (!r.br) continue;
    const xs = r.n.map((ni) => net.nodes[ni][0]);
    const zs = r.n.map((ni) => net.nodes[ni][1]);
    const crossesFancyX = xs.some((x) => x >= -5650 && x <= -4700);
    if (!crossesFancyX) continue;
    const crossesNorth = zs.some((z) => z < getBrahmaputraNorthZ(-5200) + 120);
    const crossesSouth = zs.some((z) => z > getBrahmaputraSouthZ(-5200) - 120);
    assert.ok(!(crossesNorth && crossesSouth), `Forbidden road bridge across Brahmaputra at Fancy Bazaar: ${r.name}`);
  }
  assert.ok(FERRY_CROSSINGS.some((f) => f.id === 'fancy-bazaar-north-guwahati-ferry'));
});

test('A* GPS routing connects Guwahati & Jalukbari to Amingaon and North Guwahati via Saraighat Bridge', () => {
  const net = getRoadNetwork();
  const pairs: [string, string][] = [
    ['jalukbari', 'amingaon'],
    ['jalukbari', 'north-guwahati'],
    ['maligaon', 'north-guwahati'],
    ['beltola-chariali', 'north-guwahati'],
  ];
  for (const [fromId, toId] of pairs) {
    const start = net.landmarks.find((l) => l.id === fromId)!;
    const end = net.landmarks.find((l) => l.id === toId)!;
    assert.ok(start && end, `Missing landmark ${fromId} or ${toId}`);
    const route = net.computeRoute(start.node, end);
    assert.ok(route && route.points.length >= 2 && route.distanceMeters > 500, `Route ${fromId} -> ${toId} failed`);
  }
});
