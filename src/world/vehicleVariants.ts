import * as THREE from 'three';
import type { VehicleSpec } from '../game/types';

/**
 * Modular procedural PBR variant builders and 2-tier LOD generators for the
 * 109-vehicle Indian fleet. Every vehicle model receives unmistakable
 * silhouette, lighting, trim, accessory, and cargo geometry driven by
 * `spec.visualProfile` (zero primitive-only color reskins).
 */

function hexToInt(hex?: string, fallback = 0x22262b): number {
  if (!hex) return fallback;
  return parseInt(hex.replace('#', ''), 16) || fallback;
}

/**
 * Adds model-specific sculpted exterior details to any playable Car / SUV / MPV rig.
 */
export function applyCarVariantOverlays(
  bodyGroup: THREE.Group,
  spec: VehicleSpec,
  dims: {
    w: number;
    len: number;
    hl: number;
    groundClear: number;
    waistY: number;
    roofY: number;
    wheelBase: number;
    wheelRadius: number;
    grilleY: number;
  },
  mats: {
    paintMat: THREE.Material;
    fritMat: THREE.Material;
    claddingMat: THREE.Material;
    chromeMat: THREE.Material;
    glassMat: THREE.Material;
    headMat: THREE.Material;
    drlMat: THREE.Material;
    brakeMat: THREE.Material;
  },
): void {
  const c = spec.visualProfile?.car;
  if (!c) return;

  const { w, hl, groundClear, waistY, roofY, wheelBase } = dims;
  const trimDark = mats.fritMat;
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xc8ced4, roughness: 0.32, metalness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: hexToInt(spec.visualProfile?.accentHex, 0xd9a426),
    roughness: 0.25,
    metalness: 0.55,
  });

  // 1. Distinct front grille treatment
  const gY = groundClear + (c.silhouette === 'offroad_3d' || c.silhouette === 'offroad_5d' ? 0.52 : 0.38);
  if (c.grille === 'vertical_7') {
    for (let i = -3; i <= 3; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.06), c.silhouette.includes('offroad') ? trimDark : mats.chromeMat);
      slat.position.set(i * (w * 0.072), gY, -hl - 0.015);
      bodyGroup.add(slat);
    }
  } else if (c.grille === 'closed_ev') {
    const evPanel = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, 0.20, 0.05), mats.paintMat);
    evPanel.position.set(0, gY, -hl - 0.008);
    bodyGroup.add(evPanel);
    const evStrip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 0.025, 0.055), accentMat);
    evStrip.position.set(0, gY - 0.09, -hl - 0.012);
    bodyGroup.add(evStrip);
  } else if (c.grille === 'parametric_block') {
    for (let row = 0; row < 2; row++) {
      for (let col = -3; col <= 3; col++) {
        const blk = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.055, 0.05), trimDark);
        blk.position.set(col * (w * 0.085), gY - 0.04 + row * 0.08, -hl - 0.014);
        bodyGroup.add(blk);
      }
    }
  } else if (c.grille === 'slat_chrome') {
    for (let row = 0; row < 3; row++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.50, 0.020, 0.055), mats.chromeMat);
      bar.position.set(0, gY - 0.06 + row * 0.065, -hl - 0.016);
      bodyGroup.add(bar);
    }
  }

  // 2. Distinct headlight & DRL signatures
  if (c.connectedFrontDrl) {
    const hBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.032, 0.06), mats.drlMat);
    hBar.position.set(0, gY + 0.16, -hl + 0.012);
    bodyGroup.add(hBar);
  }
  if (c.headlight === 'round') {
    for (const side of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.016, 8, 18), mats.drlMat);
      ring.position.set(side * (w * 0.34), gY + 0.08, -hl - 0.012);
      bodyGroup.add(ring);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.04, 16), mats.headMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.set(side * (w * 0.34), gY + 0.08, -hl - 0.005);
      bodyGroup.add(disc);
    }
  } else if (c.headlight === 'stacked_quad') {
    for (const side of [-1, 1]) {
      for (let q = 0; q < 2; q++) {
        const pod = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.065, 0.07), mats.headMat);
        pod.position.set(side * (w * 0.36), gY - 0.02 + q * 0.085, -hl + 0.01);
        pod.rotation.y = side * -0.22;
        bodyGroup.add(pod);
      }
    }
  }

  // 3. Connected rear LED taillight bar
  if (c.connectedTailBar) {
    const tBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.80, 0.042, 0.07), mats.brakeMat);
    tBar.position.set(0, gY + 0.25, hl - 0.015);
    bodyGroup.add(tBar);
  }

  // 4. Dual-tone contrast roof is applied directly to the sculpted curved roofCap loft in vehicleModels.ts

  // 5. Panoramic sunroof glass pane (flush inside curved roof crown)
  if (c.sunroof) {
    const sr = new THREE.Mesh(new THREE.BoxGeometry(w * 0.50, 0.020, hl * 0.40), mats.glassMat);
    sr.position.set(0, roofY + 0.098, 0.02);
    bodyGroup.add(sr);
  }

  // 6. Roof rails (for MPVs / off-roaders where base SUV builder omits them)
  if (c.roofRails && c.silhouette === 'offroad_5d') {
    const railLen = hl * 1.02;
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, railLen), silverMat);
      rail.position.set(side * (w * 0.33), roofY + 0.088, 0.14);
      bodyGroup.add(rail);
    }
  }

  // 7. Boot-lid lip spoiler for sedans (hatchbacks/SUVs already get sculpted roof spoiler + CHMSL)
  if (c.spoiler && (c.silhouette === 'compact_sedan' || c.silhouette === 'mid_sedan')) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.036, 0.16), trimDark);
    sp.position.set(0, waistY + 0.068, hl - 0.14);
    sp.rotation.x = 0.10;
    bodyGroup.add(sp);
  }

  // 8. Front & rear silver skid plates
  if (c.skidPlate) {
    const fSkid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.10, 0.10), silverMat);
    fSkid.position.set(0, groundClear + 0.09, -hl + 0.02);
    bodyGroup.add(fSkid);
    const rSkid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.11, 0.09), silverMat);
    rSkid.position.set(0, groundClear + 0.12, hl - 0.02);
    bodyGroup.add(rSkid);
  }

  // 9. Running side steps (large/ladder/off-road SUVs)
  if (c.sideSteps) {
    for (const side of [-1, 1]) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, wheelBase * 0.62), mats.claddingMat);
      step.position.set(side * (w * 0.51), groundClear + 0.07, 0);
      bodyGroup.add(step);
    }
  }

  // 10. Front off-road bullbar & raised air snorkel (Thar!)
  if (c.bullbar) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.24, 0.10), trimDark);
    bar.position.set(0, groundClear + 0.36, -hl - 0.09);
    bodyGroup.add(bar);
    for (const sx of [-0.28, 0.28]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.34, 8), trimDark);
      post.position.set(sx, groundClear + 0.32, -hl - 0.11);
      bodyGroup.add(post);
    }
  }
  if (c.snorkel) {
    const snk = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.85, 10), trimDark);
    snk.position.set(w * 0.49, waistY + 0.30, -hl * 0.25);
    snk.rotation.x = 0.22;
    bodyGroup.add(snk);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.11, 0.12), trimDark);
    intake.position.set(w * 0.49, waistY + 0.72, -hl * 0.16);
    bodyGroup.add(intake);
  }

  // 11. Tailgate-mounted spare wheel (Bolero, Bolero Neo, Thar, Thar Roxx)
  if (c.spareWheelRear) {
    const spR = Math.min(0.36, dims.wheelRadius * 0.92);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(spR, spR, 0.22, 18), mats.claddingMat);
    tire.rotation.x = Math.PI / 2;
    tire.position.set(0.08, waistY - 0.02, hl + 0.12);
    tire.castShadow = true;
    bodyGroup.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(spR * 0.62, spR * 0.62, 0.23, 14), silverMat);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(0.08, waistY - 0.02, hl + 0.125);
    bodyGroup.add(hub);
  }

  // 12. Utility van vertical rear door split & boxy rear profile accents (Eeco)
  if (c.silhouette === 'van_mpv') {
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.025, roofY - groundClear - 0.15, 0.04), trimDark);
    seam.position.set(0, (roofY + groundClear) * 0.52, hl + 0.01);
    bodyGroup.add(seam);
    const drip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.04, 0.06), trimDark);
    drip.position.set(0, roofY + 0.04, hl - 0.05);
    bodyGroup.add(drip);
  }
}

/**
 * Adds model-specific fairing, lighting, fork gaiters, guards, exhaust,
 * indicators, gauges, and cafe/ADV hardware across all 30 motorcycles & 12 scooters.
 */
export function applyBikeVariantOverlays(
  bodyGroup: THREE.Group,
  spec: VehicleSpec,
  dims: {
    r: number;
    wb: number;
    barY: number;
    barZ: number;
    barW: number;
    isScooter: boolean;
  },
  mats: {
    paintMat: THREE.Material;
    trimMat: THREE.Material;
    claddingMat: THREE.Material;
    chromeMat: THREE.Material;
    glassMat: THREE.Material;
    headMat: THREE.Material;
    brakeMat: THREE.Material;
    leftIndMat: THREE.Material;
    rightIndMat: THREE.Material;
  },
): void {
  const b = spec.visualProfile?.bike;
  if (!b) return;

  const { r, wb, barY, barZ, isScooter } = dims;
  const darkMetal = mats.trimMat;
  const screenMat = new THREE.MeshPhysicalMaterial({
    color: b.windscreenColor ?? 0x1e2c3a,
    transparent: true,
    opacity: 0.62,
    roughness: 0.08,
    metalness: 0.25,
  });

  // 1. Fork gaiters for classic retro motorcycles (Bullet / Classic / Hunter / CB350 / Ronin / Platina / Guerrilla)
  if (!isScooter && b.fork === 'telescopic_gaitered') {
    for (const side of [-0.095, 0.095]) {
      for (let g = 0; g < 5; g++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.009, 6, 12), mats.claddingMat);
        ring.rotation.x = Math.PI / 2 - 0.34;
        ring.position.set(side, r + 0.16 + g * 0.036, -wb * 0.45 + g * 0.012);
        bodyGroup.add(ring);
      }
    }
  }

  // 2. Distinct headlight mask / cowl / fairing
  const hlZ = -wb * (isScooter ? 0.39 : 0.435);
  const hlY = r + (isScooter ? 0.76 : 0.62);
  if (b.headlight === 'vintage_nacelle') {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.18, 16), mats.paintMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(0, hlY + 0.02, hlZ + 0.05);
    bodyGroup.add(nacelle);
  } else if (b.headlight === 'sharp_streetfighter' || b.headlight === 'split_led') {
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.20, 0.14), mats.paintMat);
    mask.position.set(0, hlY + 0.02, hlZ + 0.04);
    mask.rotation.x = 0.24;
    bodyGroup.add(mask);
    for (const side of [-1, 1]) {
      const fang = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.022, 0.06), mats.headMat);
      fang.position.set(side * 0.065, hlY + 0.06, hlZ - 0.03);
      fang.rotation.z = side * -0.35;
      bodyGroup.add(fang);
    }
  } else if (b.headlight === 'faired_twin') {
    for (const side of [-0.075, 0.075]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.045, 0.05), mats.headMat);
      eye.position.set(side, hlY + 0.01, hlZ - 0.05);
      eye.rotation.y = side * -0.22;
      bodyGroup.add(eye);
    }
  } else if (b.headlight === 'adv_rally_tower') {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.30, 0.12), darkMetal);
    tower.position.set(0, hlY + 0.12, hlZ + 0.06);
    tower.rotation.x = -0.18;
    bodyGroup.add(tower);
  }

  // 3. Fairing panels (Full fairing for Karizma XMR, Semi fairing, Flyscreen, Tall ADV screen)
  if (b.fairing === 'full_fairing') {
    const nose = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.30, 0.36), mats.paintMat);
    nose.position.set(0, r + 0.62, -wb * 0.36);
    nose.rotation.x = 0.18;
    bodyGroup.add(nose);
    for (const side of [-1, 1]) {
      const sideF = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.44, 0.62), mats.paintMat);
      sideF.position.set(side * 0.21, r + 0.42, -0.18);
      sideF.rotation.x = 0.08;
      sideF.castShadow = true;
      bodyGroup.add(sideF);
    }
    const ws = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.24, 0.025), screenMat);
    ws.position.set(0, r + 0.86, -wb * 0.40);
    ws.rotation.x = -0.62;
    bodyGroup.add(ws);
  } else if (b.fairing === 'semi_fairing') {
    for (const side of [-1, 1]) {
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.24, 0.30), mats.paintMat);
      shroud.position.set(side * 0.19, r + 0.54, -0.22);
      shroud.rotation.y = side * -0.15;
      bodyGroup.add(shroud);
    }
  } else if (b.fairing === 'bikini_visor') {
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.17, 0.025), screenMat);
    visor.position.set(0, hlY + 0.13, hlZ + 0.055);
    visor.rotation.x = -0.45;
    bodyGroup.add(visor);
  } else if (b.fairing === 'flyscreen') {
    const fly = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.19, 12, 1, true, Math.PI * 0.55, Math.PI * 0.9), screenMat);
    fly.position.set(0, hlY + 0.145, hlZ + 0.065);
    fly.rotation.x = -0.35;
    bodyGroup.add(fly);
  } else if (b.fairing === 'tall_adv_screen') {
    const tall = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.025), screenMat);
    tall.position.set(0, hlY + (isScooter ? 0.28 : 0.32), hlZ + 0.08);
    tall.rotation.x = -0.28;
    bodyGroup.add(tall);
  }

  // 4. Maxi-scooter wide front apron extension (Suzuki Burgman Street)
  if (isScooter && b.maxiApron) {
    for (const side of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.50, 0.24), mats.paintMat);
      pod.position.set(side * 0.24, r + 0.52, -wb * 0.32);
      bodyGroup.add(pod);
    }
  }

  // 5. Lower belly pan / engine bash cowl
  if (!isScooter && b.bellyPan) {
    const pan = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.36), mats.paintMat);
    pan.position.set(0, r + 0.09, -0.06);
    pan.rotation.x = -0.18;
    bodyGroup.add(pan);
  }

  // 6. Parallel-twin engine extra cylinder & dual chrome exhaust (Continental GT 650!)
  if (!isScooter && b.engine === 'parallel_twin_650') {
    const twinHead = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.18), mats.chromeMat);
    twinHead.position.set(0, r + 0.34, -0.02);
    bodyGroup.add(twinHead);
  }
  if (!isScooter && b.exhaust === 'dual_chrome_twin') {
    const leftExh = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.044, 0.78, 12), mats.chromeMat);
    leftExh.rotation.x = Math.PI / 2;
    leftExh.position.set(-0.22, r + 0.12, 0.48);
    bodyGroup.add(leftExh);
  } else if (!isScooter && b.exhaust === 'high_scrambler') {
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.40, 10), mats.chromeMat);
    shield.rotation.x = Math.PI / 2 - 0.25;
    shield.position.set(0.23, r + 0.30, 0.56);
    bodyGroup.add(shield);
  }

  // 7. Cafe-racer rear hump seat cowl (Continental GT 650)
  if (!isScooter && b.seat === 'cafe_humped') {
    const hump = new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10), mats.paintMat);
    hump.scale.set(0.92, 0.66, 1.48);
    hump.position.set(0, r + 0.525, 0.65);
    bodyGroup.add(hump);
  }

  // 8. Tubular crash guard & rear saree guard (commuters, cruisers, ADVs)
  if (!isScooter && b.crashGuard) {
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.015, 8, 18), b.engine === 'air_retro_350' ? mats.chromeMat : darkMetal);
    guard.rotation.y = Math.PI / 2;
    guard.scale.set(0.75, 1.15, 1.0);
    guard.position.set(0, r + 0.28, -0.26);
    guard.rotation.y = 0;
    bodyGroup.add(guard);
  }
  if (!isScooter && b.sareeGuard) {
    const sBar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.26, 0.34), darkMetal);
    sBar.position.set(-0.18, r + 0.28, wb * 0.44);
    bodyGroup.add(sBar);
  }

  // 9. Rear luggage rack & side panniers
  if (b.rearRack) {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.28), darkMetal);
    rack.position.set(0, r + (isScooter ? 0.66 : 0.60), wb * 0.5 + 0.22);
    bodyGroup.add(rack);
  }
  if (!isScooter && b.panniers) {
    const panMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.42, metalness: 0.70 });
    for (const side of [-0.30, 0.30]) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.30, 0.40), panMat);
      box.position.set(side, r + 0.48, 0.68);
      box.castShadow = true;
      bodyGroup.add(box);
    }
  }

  // 10. Handguards / knuckle guards
  if (b.handguards) {
    for (const side of [-1, 1]) {
      const hg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.06), mats.claddingMat);
      hg.position.set(side * (dims.barW * 0.45), barY + 0.01, barZ - 0.05);
      bodyGroup.add(hg);
    }
  }

  // 11. Twin chrome gauge pods (Meteor 350, CB350, GT 650)
  if (b.twinRoundGauges) {
    for (const sx of [-0.055, 0.055]) {
      const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.045, 14), mats.chromeMat);
      pod.position.set(sx, barY + 0.07, barZ - 0.11);
      pod.rotation.x = 0.55;
      bodyGroup.add(pod);
    }
  }

  // 12. Amber front & rear turn indicators
  for (const side of [-1, 1]) {
    const iMat = side < 0 ? mats.leftIndMat : mats.rightIndMat;
    const fInd = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.028), iMat);
    fInd.position.set(side * 0.19, hlY - 0.05, hlZ + 0.04);
    bodyGroup.add(fInd);
    const rInd = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.028, 0.028), iMat);
    rInd.position.set(side * 0.16, r + 0.46, isScooter ? wb * 0.5 + 0.24 : b.seat === 'cafe_humped' ? 0.79 : 0.84);
    bodyGroup.add(rInd);
  }
}

/**
 * Adds a roof emergency / hazard lightbar to ambulances, police SUVs, fire engines, school buses, and work trucks.
 */
function addLightbar(
  parent: THREE.Group,
  mode: NonNullable<NonNullable<VehicleSpec['visualProfile']>['commercial']>['lightbarMode'],
  y: number,
  z: number,
  width = 1.05,
): void {
  if (!mode || mode === 'none') return;
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.4, metalness: 0.5 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width, 0.075, 0.20), baseMat);
  bar.position.set(0, y, z);
  parent.add(bar);

  const leftColor = mode === 'hazard_amber' ? 0xffa600 : 0xff2222;
  const rightColor = mode === 'hazard_amber' ? 0xffa600 : mode === 'fire' ? 0xff2222 : 0x1e78ff;

  const lMat = new THREE.MeshStandardMaterial({ color: leftColor, emissive: leftColor, emissiveIntensity: 1.8 });
  const rMat = new THREE.MeshStandardMaterial({ color: rightColor, emissive: rightColor, emissiveIntensity: 1.8 });

  const lPod = new THREE.Mesh(new THREE.BoxGeometry(width * 0.36, 0.095, 0.18), lMat);
  lPod.position.set(-width * 0.28, y + 0.04, z);
  parent.add(lPod);

  const rPod = new THREE.Mesh(new THREE.BoxGeometry(width * 0.36, 0.095, 0.18), rMat);
  rPod.position.set(width * 0.28, y + 0.04, z);
  parent.add(rPod);
}

/**
 * Adds special commercial / emergency body modules to traffic & playable vehicles
 * (water/fuel tankers, cement mixers, garbage trucks, tippers, delivery vans,
 * ambulances, police SUVs, fire engines, school bus bars, roof carriers).
 */
export function applySpecialCommercialBody(
  parent: THREE.Group,
  spec: VehicleSpec,
  sharedGeo?: Map<string, THREE.BufferGeometry>,
): boolean {
  const cm = spec.visualProfile?.commercial;
  const special = cm?.special ?? 'none';
  if (special === 'none') return false;

  const len = spec.length;
  const w = spec.width;
  const hl = len * 0.5;
  const r = spec.wheelRadius;
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.78 });
  const cabMat = new THREE.MeshPhysicalMaterial({ color: hexToInt(spec.defaultPaint, 0xd9881c), roughness: 0.28, metalness: 0.3, clearcoat: 0.75 });
  const cargoMat = new THREE.MeshStandardMaterial({ color: cm?.cargoHex ?? 0x62686e, roughness: 0.48, metalness: 0.35 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1a26, roughness: 0.05, metalness: 0.45, clearcoat: 1.0 });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff5d4 });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xf22822 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.18, metalness: 0.90 });

  const getCyl = (key: string, rt: number, rb: number, h: number, seg = 18) => {
    if (sharedGeo?.has(key)) return sharedGeo.get(key)!;
    const g = new THREE.CylinderGeometry(rt, rb, h, seg);
    if (sharedGeo) sharedGeo.set(key, g);
    return g;
  };

  // Wheels helper
  const addWheels = (dualRear = false) => {
    const fZ = -spec.wheelBase * 0.5;
    const rZ = spec.wheelBase * 0.5;
    const wGeo = getCyl(`w_${r.toFixed(2)}`, r, r, 0.28, 16);
    const rimGeo = getCyl(`rm_${r.toFixed(2)}`, r * 0.58, r * 0.58, 0.30, 12);
    for (const side of [-1, 1]) {
      const fTire = new THREE.Mesh(wGeo, darkMat);
      fTire.rotation.z = Math.PI / 2;
      fTire.position.set(side * (w * 0.44), r, fZ);
      fTire.userData.sharedGeo = !!sharedGeo;
      parent.add(fTire);
      const fRim = new THREE.Mesh(rimGeo, chromeMat);
      fRim.rotation.z = Math.PI / 2;
      fRim.position.set(side * (w * 0.44), r, fZ);
      fRim.userData.sharedGeo = !!sharedGeo;
      parent.add(fRim);

      const rearOffsets = dualRear ? [rZ - 0.56, rZ + 0.56] : [rZ];
      for (const rz of rearOffsets) {
        const rTire = new THREE.Mesh(wGeo, darkMat);
        rTire.rotation.z = Math.PI / 2;
        rTire.position.set(side * (w * 0.43), r, rz);
        rTire.userData.sharedGeo = !!sharedGeo;
        parent.add(rTire);
        const rRim = new THREE.Mesh(rimGeo, chromeMat);
        rRim.rotation.z = Math.PI / 2;
        rRim.position.set(side * (w * 0.43), r, rz);
        rRim.userData.sharedGeo = !!sharedGeo;
        parent.add(rRim);
      }
    }
  };

  if (special === 'water_tanker' || special === 'fuel_tanker') {
    const isFuel = special === 'fuel_tanker';
    // Chassis + Cab
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.28, len * 0.94), darkMat);
    chassis.position.set(0, r + 0.22, 0);
    parent.add(chassis);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, 1.85, 2.05), cabMat);
    cab.position.set(0, r + 1.24, -hl + 1.15);
    cab.castShadow = true;
    parent.add(cab);

    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.68, 0.06), glassMat);
    ws.position.set(0, r + 1.56, -hl + 0.12);
    parent.add(ws);

    // Cylindrical steel tank body
    const tankLen = len * 0.64;
    const tankR = w * 0.40;
    const tankMat = new THREE.MeshPhysicalMaterial({
      color: isFuel ? 0xd9dee4 : 0x2682b5,
      roughness: isFuel ? 0.22 : 0.36,
      metalness: isFuel ? 0.82 : 0.35,
      clearcoat: 0.75,
    });
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(tankR, tankR, tankLen, 20), tankMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, r + 0.38 + tankR, 0.85);
    tank.castShadow = true;
    parent.add(tank);

    // Hazard stripe band
    const bandMat = new THREE.MeshStandardMaterial({ color: isFuel ? 0xd95f1e : 0xf2f0ec, roughness: 0.4 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(tankR + 0.012, tankR + 0.012, tankLen * 0.32, 20), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.set(0, r + 0.38 + tankR, 0.85);
    parent.add(band);

    // Top hatch domes
    for (const hz of [-0.6, 0.85, 2.2]) {
      const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 12), darkMat);
      hatch.position.set(0, r + 0.42 + tankR * 2, hz);
      parent.add(hatch);
    }
    addWheels(!!cm?.dualRearAxle);
  } else if (special === 'cement_mixer') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.30, len * 0.94), darkMat);
    chassis.position.set(0, r + 0.24, 0);
    parent.add(chassis);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.90, 1.95, 2.05), cabMat);
    cab.position.set(0, r + 1.30, -hl + 1.15);
    cab.castShadow = true;
    parent.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.70, 0.06), glassMat);
    ws.position.set(0, r + 1.62, -hl + 0.12);
    parent.add(ws);
    // Angled conical concrete mixer drum
    const drumGroup = new THREE.Group();
    drumGroup.position.set(0, r + 1.52, 0.82);
    drumGroup.rotation.x = 0.22;
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.86, 1.05, 3.85, 18), cargoMat);
    drum.rotation.x = Math.PI / 2;
    drum.castShadow = true;
    drumGroup.add(drum);
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xd96b1e, roughness: 0.42 });
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.99, 1.03, 0.55, 18), stripeMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = 0.2;
    drumGroup.add(ring);
    parent.add(drumGroup);
    addLightbar(parent, 'hazard_amber', r + 2.32, -hl + 1.2, 0.75);
    addWheels(true);
  } else if (special === 'garbage_truck' || special === 'construction_tipper') {
    const isGarbage = special === 'garbage_truck';
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.28, len * 0.94), darkMat);
    chassis.position.set(0, r + 0.22, 0);
    parent.add(chassis);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.90, 1.85, 1.95), cabMat);
    cab.position.set(0, r + 1.24, -hl + 1.08);
    cab.castShadow = true;
    parent.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.68, 0.06), glassMat);
    ws.position.set(0, r + 1.56, -hl + 0.10);
    parent.add(ws);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, isGarbage ? 1.88 : 1.48, len * 0.64), cargoMat);
    bed.position.set(0, r + (isGarbage ? 1.32 : 1.12), 0.92);
    bed.castShadow = true;
    parent.add(bed);
    if (!isGarbage) {
      // Gravel heap + cab protector canopy
      const visor = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.10, 0.90), cargoMat);
      visor.position.set(0, r + 2.28, -hl + 1.45);
      parent.add(visor);
      const gravel = new THREE.Mesh(new THREE.SphereGeometry(w * 0.42, 10, 8), new THREE.MeshStandardMaterial({ color: 0x6c665c, roughness: 0.95 }));
      gravel.scale.set(1.0, 0.35, 2.1);
      gravel.position.set(0, r + 1.92, 0.95);
      parent.add(gravel);
    }
    addLightbar(parent, 'hazard_amber', r + 2.22, -hl + 1.15, 0.72);
    addWheels(!isGarbage);
  } else if (special === 'fire_engine') {
    const redMat = new THREE.MeshPhysicalMaterial({ color: 0xc41e1e, roughness: 0.24, metalness: 0.32, clearcoat: 0.9 });
    const shutterMat = new THREE.MeshStandardMaterial({ color: 0xd0d6dc, roughness: 0.35, metalness: 0.78 });
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 2.08, 2.45), redMat);
    cab.position.set(0, r + 1.32, -hl + 1.32);
    cab.castShadow = true;
    parent.add(cab);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.78, 0.06), glassMat);
    ws.position.set(0, r + 1.72, -hl + 0.08);
    parent.add(ws);
    const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.95, 2.02, len * 0.64), redMat);
    body.position.set(0, r + 1.30, 1.12);
    body.castShadow = true;
    parent.add(body);
    // Aluminum roller shutters along flanks
    for (const side of [-1, 1]) {
      for (const lz of [-0.2, 1.2, 2.6]) {
        const sh = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.22, 1.02), shutterMat);
        sh.position.set(side * (w * 0.48), r + 1.18, lz);
        parent.add(sh);
      }
    }
    // Roof extension ladder
    const ladder = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, len * 0.56), shutterMat);
    ladder.position.set(0, r + 2.40, 1.05);
    parent.add(ladder);
    addLightbar(parent, 'fire', r + 2.42, -hl + 1.25, 1.38);
    addWheels(true);
  } else if (special === 'ambulance' || special === 'delivery_van') {
    const isAmb = special === 'ambulance';
    const whiteMat = new THREE.MeshPhysicalMaterial({ color: isAmb ? 0xf5f4f0 : hexToInt(spec.defaultPaint, 0xecebe6), roughness: 0.24, metalness: 0.15, clearcoat: 0.85 });
    const body = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 1.78, len * 0.94), whiteMat);
    body.position.set(0, r + 1.06, 0.04);
    body.castShadow = true;
    parent.add(body);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.64, 0.06), glassMat);
    ws.position.set(0, r + 1.36, -hl + 0.14);
    ws.rotation.x = -0.22;
    parent.add(ws);
    // Reflective stripe band
    const stripeMat = new THREE.MeshStandardMaterial({ color: cm?.liveryStripeHex ?? (isAmb ? 0xd62828 : 0x2466a8), roughness: 0.3 });
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.16, len * 0.92), stripeMat);
    stripe.position.set(0, r + 0.86, 0.04);
    parent.add(stripe);
    if (isAmb) {
      // Medical red cross emblem on both sides & rear
      for (const side of [-1, 1]) {
        const cv = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.38, 0.11), stripeMat);
        cv.position.set(side * (w * 0.48), r + 1.44, 0.85);
        parent.add(cv);
        const ch = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.38), stripeMat);
        ch.position.set(side * (w * 0.48), r + 1.44, 0.85);
        parent.add(ch);
      }
      addLightbar(parent, 'ambulance', r + 2.02, -hl + 0.85, 1.15);
    }
    addWheels(false);
  } else if (special === 'police_suv') {
    const navyMat = new THREE.MeshPhysicalMaterial({ color: 0x1e3557, roughness: 0.22, metalness: 0.45, clearcoat: 0.9 });
    const whiteMat = new THREE.MeshPhysicalMaterial({ color: 0xf2f0ec, roughness: 0.22, metalness: 0.15, clearcoat: 0.85 });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.72, len * 0.94), navyMat);
    lower.position.set(0, r + 0.48, 0);
    lower.castShadow = true;
    parent.add(lower);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, 0.72, len * 0.64), whiteMat);
    cabin.position.set(0, r + 1.16, 0.28);
    cabin.castShadow = true;
    parent.add(cabin);
    const ws = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.56, 0.06), glassMat);
    ws.position.set(0, r + 1.18, -hl * 0.34);
    ws.rotation.x = -0.35;
    parent.add(ws);
    const redBand = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.10, len * 0.92), new THREE.MeshStandardMaterial({ color: 0xd62828 }));
    redBand.position.set(0, r + 0.72, 0);
    parent.add(redBand);
    addLightbar(parent, 'police', r + 1.58, 0.18, 1.10);
    addWheels(false);
  } else {
    return false;
  }

  // Headlights & Taillights
  for (const side of [-1, 1]) {
    const hlM = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.08), headMat);
    hlM.position.set(side * (w * 0.34), r + 0.52, -hl + 0.04);
    parent.add(hlM);
    const tlM = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), tailMat);
    tlM.position.set(side * (w * 0.34), r + 0.58, hl - 0.04);
    parent.add(tlM);
  }

  return true;
}

/**
 * Lightweight far-distance LOD silhouette (3-5 boxes, zero draw-call bloat)
 * swapped in automatically for AI traffic vehicles > 58m from camera.
 */
export function buildTrafficLodMesh(spec: VehicleSpec, colorHex: number): THREE.Group {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: colorHex });
  const darkMat = new THREE.MeshLambertMaterial({ color: 0x16191e });

  const w = spec.width;
  const h = spec.height;
  const len = spec.length;
  const r = spec.wheelRadius;

  if (spec.category === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, h * 0.72, len * 0.88), bodyMat);
    frame.position.set(0, r + h * 0.34, 0);
    g.add(frame);
    const rider = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.65, 0.36), darkMat);
    rider.position.set(0, r + h * 0.78, 0.12);
    g.add(rider);
    return g;
  }

  if (spec.category === 'bus') {
    const box = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.82, len), bodyMat);
    box.position.set(0, r + h * 0.42, 0);
    g.add(box);
    const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, h * 0.34, len * 0.94), darkMat);
    band.position.set(0, r + h * 0.54, 0);
    g.add(band);
    return g;
  }

  if (spec.category === 'truck' || spec.category === 'auto') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.78, len * 0.95), bodyMat);
    body.position.set(0, r + h * 0.38, 0);
    g.add(body);
    return g;
  }

  // Car / SUV / Sedan LOD
  const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.42, len), bodyMat);
  lower.position.set(0, r + h * 0.20, 0);
  g.add(lower);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, h * 0.34, len * 0.54), darkMat);
  cab.position.set(0, r + h * 0.56, len * 0.05);
  g.add(cab);
  return g;
}
