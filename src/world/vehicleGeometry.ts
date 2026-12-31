import * as THREE from 'three';

/**
 * Pure Three.js sculpted automotive geometry generators.
 * Replaces flat 2D side-extruded slabs with smooth 3D multi-station lofted
 * body shells featuring tumblehome, plan-view bumper wrap, bonnet crown,
 * flared wheel arches, rounded bus/truck domes, and curved automotive glazing.
 */

export interface LoftStation {
  /** Z coordinate along vehicle length (-Z is front, +Z is rear). */
  z: number;
  /** Half-width at the rocker sill (bottom edge). */
  halfWBottom: number;
  /** Half-width at the door shoulder / waist swell (widest point). */
  halfWMid: number;
  /** Half-width at the beltline (top of doors / base of glass). */
  halfWTop: number;
  /** Y coordinate of bottom sill / bumper chin. */
  yBottom: number;
  /** Y coordinate of mid-door character crease / shoulder swell. */
  yMid: number;
  /** Y coordinate of beltline / hood / trunk deck. */
  yTop: number;
  /** Plan-view Z pull-back at outer corners for rounded bumper wrap (+ curves toward center). */
  cornerCurveZ?: number;
  /** Center crown lift along Y for bonnet / deck curvature. */
  crownY?: number;
}

/**
 * Evaluates a closed smooth automotive cross-section loop for one longitudinal station.
 * Points run counter-clockwise looking from +Z toward -Z so outward triangle winding
 * points away from the body interior.
 */
function sampleStationLoop(st: LoftStation, segsHalf = 10): THREE.Vector3[] {
  const cZ = st.cornerCurveZ ?? 0;
  const crown = st.crownY ?? 0;

  // Build right-side contour (x >= 0) from bottom center -> right sill -> shoulder -> belt -> top center
  const ctrl: [number, number][] = [
    [0, st.yBottom],
    [st.halfWBottom * 0.72, st.yBottom + 0.006],
    [st.halfWBottom, st.yBottom + Math.min(0.055, (st.yMid - st.yBottom) * 0.25)],
    [st.halfWMid, st.yMid],
    [st.halfWTop, st.yTop - Math.min(0.045, (st.yTop - st.yMid) * 0.22)],
    [st.halfWTop * 0.76, st.yTop + crown * 0.55],
    [0, st.yTop + crown],
  ];

  const curve = new THREE.SplineCurve(ctrl.map(([x, y]) => new THREE.Vector2(x, y)));
  const halfPts = curve.getPoints(segsHalf);
  const fullW = Math.max(0.001, st.halfWMid);

  // Full closed loop: start at top-center? Better: bottom-center -> right side -> top-center -> left side
  const loop: THREE.Vector3[] = [];
  for (let i = 0; i < halfPts.length; i++) {
    const p = halfPts[i];
    const t = Math.min(1, Math.abs(p.x) / fullW);
    loop.push(new THREE.Vector3(Math.max(0, p.x), p.y, st.z + cZ * t * t));
  }
  for (let i = halfPts.length - 2; i >= 1; i--) {
    const p = halfPts[i];
    const t = Math.min(1, Math.abs(p.x) / fullW);
    loop.push(new THREE.Vector3(-Math.max(0, p.x), p.y, st.z + cZ * t * t));
  }
  return loop;
}

/**
 * Generates a closed, smoothly shaded 3D lofted automotive shell from ordered
 * longitudinal stations (`front -> rear`, increasing Z). Includes beveled end caps.
 */
export function buildLoftedShell(stations: LoftStation[], segsHalf = 10): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = stations.map((st) => sampleStationLoop(st, segsHalf));
  const ringLen = rings[0].length;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const zMin = stations[0].z;
  const zMax = stations[stations.length - 1].z;
  const zSpan = Math.max(0.001, zMax - zMin);

  for (let s = 0; s < rings.length; s++) {
    const ring = rings[s];
    const vCoord = (stations[s].z - zMin) / zSpan;
    for (let i = 0; i < ringLen; i++) {
      const p = ring[i];
      positions.push(p.x, p.y, p.z);
      uvs.push(i / ringLen, vCoord);
    }
  }

  for (let s = 0; s < rings.length - 1; s++) {
    const r0 = s * ringLen;
    const r1 = (s + 1) * ringLen;
    for (let i = 0; i < ringLen; i++) {
      const next = (i + 1) % ringLen;
      const a = r0 + i;
      const b = r0 + next;
      const c = r1 + next;
      const d = r1 + i;
      // Outward-facing winding (right-hand rule: v_loop x v_z points outward)
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  // Front cap (facing -Z) with center vertex
  const fRing = rings[0];
  let fy = 0;
  let fz = 0;
  for (const p of fRing) {
    fy += p.y;
    fz += p.z;
  }
  fy /= ringLen;
  fz /= ringLen;
  const fCenter = positions.length / 3;
  // Slight forward nose bulge on cap center
  positions.push(0, fy, fz - Math.min(0.055, zSpan * 0.015));
  uvs.push(0.5, 0);
  for (let i = 0; i < ringLen; i++) {
    const next = (i + 1) % ringLen;
    indices.push(fCenter, next, i);
  }

  // Rear cap (facing +Z) with center vertex
  const bRing = rings[rings.length - 1];
  let by = 0;
  let bz = 0;
  for (const p of bRing) {
    by += p.y;
    bz += p.z;
  }
  by /= ringLen;
  bz /= ringLen;
  const bCenter = positions.length / 3;
  const bStart = (rings.length - 1) * ringLen;
  positions.push(0, by, bz + Math.min(0.045, zSpan * 0.012));
  uvs.push(0.5, 1);
  for (let i = 0; i < ringLen; i++) {
    const next = (i + 1) % ringLen;
    indices.push(bCenter, bStart + i, bStart + next);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface CarBodyPreset {
  length: number;
  width: number;
  wheelBase: number;
  wheelRadius: number;
  groundClear: number;
  waistY: number;
  roofY: number;
  style: 'hatchback' | 'tallboy' | 'ev_hatch' | 'sedan' | 'suv' | 'offroad_4x4' | 'large_suv';
}

/**
 * Generates lower painted body stations with authentic Indian car proportions:
 * sculpted rounded front fascia, smooth fender haunches, rising shoulder beltline,
 * curved rear bumper corners, and crowned bonnet/boot.
 */
export function buildCarLowerStations(p: CarBodyPreset): LoftStation[] {
  const hl = p.length * 0.5;
  const hw = p.width * 0.5;
  const gc = p.groundClear;
  const wy = p.waistY;
  const is4x4 = p.style === 'offroad_4x4';
  const isLargeSuv = p.style === 'large_suv';
  const isSuv = isLargeSuv || is4x4 || p.style === 'suv';
  const isSedan = p.style === 'sedan';
  const isTallboy = p.style === 'tallboy';

  const noseCurve = is4x4 ? 0.06 : isLargeSuv ? 0.14 : isSuv ? 0.16 : isSedan ? 0.21 : 0.19;
  const tailCurve = is4x4 ? 0.04 : isLargeSuv ? 0.11 : isSuv ? 0.12 : isSedan ? 0.16 : 0.14;
  const hoodDrop = is4x4 ? 0.03 : isLargeSuv ? 0.08 : isSuv ? 0.10 : isSedan ? 0.14 : 0.13;
  const hoodZ = is4x4 ? -hl * 0.24 : isTallboy ? -hl * 0.56 : isSedan ? -hl * 0.36 : -hl * 0.44;
  const fAxle = -p.wheelBase * 0.5;
  const rAxle = p.wheelBase * 0.5;
  const rearDeckY = isSedan ? wy + 0.05 : wy + 0.03;

  return [
    // Front bumper tip
    {
      z: -hl,
      halfWBottom: hw * 0.78,
      halfWMid: hw * 0.84,
      halfWTop: hw * 0.78,
      yBottom: gc + 0.08,
      yMid: gc + (wy - gc) * 0.48,
      yTop: wy - hoodDrop - (is4x4 ? 0.02 : 0.14),
      cornerCurveZ: noseCurve,
      crownY: 0.025,
    },
    // Front fascia / headlight corner sweep
    {
      z: -hl + p.length * 0.075,
      halfWBottom: hw * 0.90,
      halfWMid: hw * 0.97,
      halfWTop: hw * 0.89,
      yBottom: gc + 0.02,
      yMid: gc + (wy - gc) * 0.52,
      yTop: wy - hoodDrop * 0.65,
      cornerCurveZ: noseCurve * 0.48,
      crownY: 0.04,
    },
    // Front wheel arch haunch
    {
      z: fAxle,
      halfWBottom: hw * 0.91,
      halfWMid: hw * (is4x4 ? 1.03 : 1.01),
      halfWTop: hw * 0.92,
      yBottom: gc + 0.02,
      yMid: gc + (wy - gc) * 0.58,
      yTop: wy - hoodDrop * 0.22,
      cornerCurveZ: 0.015,
      crownY: 0.042,
    },
    // A-pillar cowl / base of windshield
    {
      z: hoodZ,
      halfWBottom: hw * 0.91,
      halfWMid: hw * 0.99,
      halfWTop: hw * 0.91,
      yBottom: gc + 0.01,
      yMid: gc + (wy - gc) * 0.60,
      yTop: wy,
      cornerCurveZ: 0,
      crownY: 0.02,
    },
    // Mid doors (gentle waistline tuck + shoulder swell)
    {
      z: 0,
      halfWBottom: hw * 0.90,
      halfWMid: hw * 0.99,
      halfWTop: hw * 0.91,
      yBottom: gc + 0.01,
      yMid: gc + (wy - gc) * 0.62,
      yTop: wy + 0.015,
      cornerCurveZ: 0,
      crownY: 0.01,
    },
    // Rear wheel arch muscular haunch
    {
      z: rAxle,
      halfWBottom: hw * 0.91,
      halfWMid: hw * (is4x4 ? 1.03 : 1.02),
      halfWTop: hw * 0.92,
      yBottom: gc + 0.02,
      yMid: gc + (wy - gc) * 0.60,
      yTop: rearDeckY,
      cornerCurveZ: -0.015,
      crownY: 0.015,
    },
    // Rear bumper wrap corner
    {
      z: hl - p.length * 0.075,
      halfWBottom: hw * 0.90,
      halfWMid: hw * 0.97,
      halfWTop: hw * 0.89,
      yBottom: gc + 0.06,
      yMid: gc + (rearDeckY - gc) * 0.56,
      yTop: rearDeckY - (isSedan ? 0.02 : 0.01),
      cornerCurveZ: -tailCurve * 0.48,
      crownY: 0.02,
    },
    // Tailgate / rear bumper face
    {
      z: hl,
      halfWBottom: hw * 0.80,
      halfWMid: hw * 0.86,
      halfWTop: hw * 0.82,
      yBottom: gc + 0.14,
      yMid: gc + (rearDeckY - gc) * 0.54,
      yTop: rearDeckY - (isSedan ? 0.05 : 0.02),
      cornerCurveZ: -tailCurve,
      crownY: 0.018,
    },
  ];
}

/**
 * Generates a realistic tapered cabin greenhouse core with curved tumblehome
 * (wider at the beltline, narrower at the roof cant rails) and sloped glass rakes.
 */
export function buildCarGreenhouseStations(p: CarBodyPreset): {
  stations: LoftStation[];
  glassZStart: number;
  roofZStart: number;
  roofZEnd: number;
  glassZEnd: number;
} {
  const hl = p.length * 0.5;
  const hw = p.width * 0.5;
  const wy = p.waistY;
  const ry = p.roofY;
  const is4x4 = p.style === 'offroad_4x4';
  const isLargeSuv = p.style === 'large_suv';
  const isTallboy = p.style === 'tallboy';
  const isSedan = p.style === 'sedan';

  const glassZStart = is4x4 ? -hl * 0.22 : isTallboy ? -hl * 0.52 : isSedan ? -hl * 0.34 : -hl * 0.42;
  const roofZStart = glassZStart + (is4x4 ? 0.22 : isTallboy ? 0.42 : isLargeSuv ? 0.56 : 0.64);
  const roofZEnd = is4x4 ? hl * 0.90 : isTallboy ? hl * 0.86 : isSedan ? hl * 0.20 : hl * 0.62;
  const glassZEnd = is4x4 ? hl * 0.95 : isTallboy ? hl * 0.93 : isSedan ? hl * 0.60 : hl * 0.88;

  const baseW = hw * (is4x4 ? 0.88 : 0.89);
  const topW = hw * (is4x4 ? 0.81 : isTallboy ? 0.78 : 0.73);

  const stations: LoftStation[] = [
    {
      z: glassZStart,
      halfWBottom: baseW * 0.96,
      halfWMid: baseW * 0.94,
      halfWTop: baseW * 0.88,
      yBottom: wy - 0.04,
      yMid: wy,
      yTop: wy + 0.03,
      cornerCurveZ: 0.12,
      crownY: 0.01,
    },
    {
      z: roofZStart,
      halfWBottom: baseW,
      halfWMid: (baseW + topW) * 0.51,
      halfWTop: topW,
      yBottom: wy - 0.04,
      yMid: (wy + ry) * 0.52,
      yTop: ry,
      cornerCurveZ: 0.09,
      crownY: 0.045,
    },
    {
      z: (roofZStart + roofZEnd) * 0.5,
      halfWBottom: baseW * 1.01,
      halfWMid: (baseW + topW) * 0.52,
      halfWTop: topW * 1.01,
      yBottom: wy - 0.03,
      yMid: (wy + ry) * 0.53,
      yTop: ry + 0.015,
      cornerCurveZ: 0,
      crownY: 0.055,
    },
    {
      z: roofZEnd,
      halfWBottom: baseW * 0.98,
      halfWMid: (baseW + topW) * 0.50,
      halfWTop: topW * 0.98,
      yBottom: wy - 0.02,
      yMid: (wy + ry) * 0.52,
      yTop: ry - 0.01,
      cornerCurveZ: -0.07,
      crownY: 0.04,
    },
    {
      z: glassZEnd,
      halfWBottom: baseW * 0.93,
      halfWMid: baseW * 0.89,
      halfWTop: baseW * 0.82,
      yBottom: wy - 0.02,
      yMid: wy + 0.02,
      yTop: wy + 0.05,
      cornerCurveZ: -0.10,
      crownY: 0.015,
    },
  ];

  return { stations, glassZStart, roofZStart, roofZEnd, glassZEnd };
}

/**
 * Generates a curved roof crown cap sitting flush on top of the greenhouse
 * with realistic tumblehome width and soft longitudinal arch.
 */
export function buildRoofCapGeometry(
  glassZStart: number,
  roofZStart: number,
  roofZEnd: number,
  width: number,
  roofY: number,
  isBoxy = false,
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const topW = hw * (isBoxy ? 0.83 : 0.75);
  const z0 = roofZStart - 0.03;
  const z1 = roofZEnd + 0.05;
  void glassZStart;
  return buildLoftedShell(
    [
      {
        z: z0,
        halfWBottom: topW * 0.97,
        halfWMid: topW * 0.99,
        halfWTop: topW * 0.90,
        yBottom: roofY - 0.02,
        yMid: roofY + 0.015,
        yTop: roofY + 0.045,
        cornerCurveZ: isBoxy ? 0.03 : 0.085,
        crownY: 0.035,
      },
      {
        z: (z0 + z1) * 0.5,
        halfWBottom: topW * 1.01,
        halfWMid: topW * 1.02,
        halfWTop: topW * 0.93,
        yBottom: roofY - 0.015,
        yMid: roofY + 0.028,
        yTop: roofY + 0.068,
        cornerCurveZ: 0,
        crownY: 0.045,
      },
      {
        z: z1,
        halfWBottom: topW * 0.96,
        halfWMid: topW * 0.98,
        halfWTop: topW * 0.89,
        yBottom: roofY - 0.025,
        yMid: roofY + 0.012,
        yTop: roofY + 0.04,
        cornerCurveZ: isBoxy ? -0.02 : -0.07,
        crownY: 0.03,
      },
    ],
    8,
  );
}

/**
 * Adds recessed pitch-black wheel-well inner liners and subtle flared arch eyebrows
 * so wheels visually sit inside sculpted fender openings rather than flat box sides.
 */
export function addWheelArchFlares(
  parent: THREE.Group,
  positions: [number, number][],
  halfWidth: number,
  wheelRadius: number,
  flareMat: THREE.Material,
  linerMat: THREE.Material,
  flareThickness = 0.055,
): void {
  const archR = wheelRadius * 1.15;
  const wellGeo = new THREE.CylinderGeometry(archR * 0.97, archR * 0.97, 0.24, 18, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);
  wellGeo.rotateX(-Math.PI / 2);

  const lipGeo = new THREE.TorusGeometry(archR, flareThickness, 8, 22, Math.PI * 1.04);
  lipGeo.rotateY(Math.PI / 2);

  for (const [wx, wz] of positions) {
    const side = wx < 0 ? -1 : 1;

    // Dark recessed wheel well drum inside the body flank
    const liner = new THREE.Mesh(wellGeo, linerMat);
    liner.position.set(side * (halfWidth - 0.14), wheelRadius + 0.01, wz);
    parent.add(liner);

    // Sculpted flared fender lip eyebrow
    const lip = new THREE.Mesh(lipGeo, flareMat);
    lip.position.set(side * (halfWidth - 0.015), wheelRadius + 0.01, wz);
    lip.rotation.x = -0.02;
    parent.add(lip);
  }
}

/** Generates a rounded aerodynamic bus or coach shell via multi-station lofting. */
export function buildBusShellGeometry(length: number, width: number, bottomY: number, topY: number, isCoach = false): THREE.BufferGeometry {
  const hl = length * 0.5;
  const hw = width * 0.5;
  const midY = bottomY + (topY - bottomY) * 0.42;
  const rNose = isCoach ? 0.28 : 0.18;
  return buildLoftedShell(
    [
      {
        z: -hl,
        halfWBottom: hw * 0.88,
        halfWMid: hw * 0.92,
        halfWTop: hw * 0.82,
        yBottom: bottomY + 0.06,
        yMid: midY,
        yTop: topY - (isCoach ? 0.18 : 0.12),
        cornerCurveZ: rNose,
        crownY: 0.08,
      },
      {
        z: -hl + 0.42,
        halfWBottom: hw * 0.98,
        halfWMid: hw * 1.0,
        halfWTop: hw * 0.94,
        yBottom: bottomY,
        yMid: midY,
        yTop: topY,
        cornerCurveZ: rNose * 0.35,
        crownY: 0.11,
      },
      {
        z: 0,
        halfWBottom: hw * 0.98,
        halfWMid: hw * 1.0,
        halfWTop: hw * 0.95,
        yBottom: bottomY,
        yMid: midY,
        yTop: topY + 0.02,
        cornerCurveZ: 0,
        crownY: 0.12,
      },
      {
        z: hl - 0.34,
        halfWBottom: hw * 0.98,
        halfWMid: hw * 1.0,
        halfWTop: hw * 0.94,
        yBottom: bottomY,
        yMid: midY,
        yTop: topY,
        cornerCurveZ: -0.08,
        crownY: 0.10,
      },
      {
        z: hl,
        halfWBottom: hw * 0.90,
        halfWMid: hw * 0.94,
        halfWTop: hw * 0.86,
        yBottom: bottomY + 0.08,
        yMid: midY,
        yTop: topY - 0.08,
        cornerCurveZ: -0.14,
        crownY: 0.07,
      },
    ],
    10,
  );
}

/** Generates a curved motorcycle fuel tank using spline lofting (smooth teardrop profile!). */
export function buildMotorcycleTankGeometry(
  length: number,
  width: number,
  height: number,
  isCruiser = false,
): THREE.BufferGeometry {
  const hl = length * 0.5;
  const hw = width * 0.5;
  return buildLoftedShell(
    [
      {
        z: -hl,
        halfWBottom: hw * 0.42,
        halfWMid: hw * 0.65,
        halfWTop: hw * 0.36,
        yBottom: 0.04,
        yMid: height * 0.55,
        yTop: height * 0.82,
        cornerCurveZ: 0.06,
        crownY: 0.02,
      },
      {
        z: -hl * 0.35,
        halfWBottom: hw * 0.72,
        halfWMid: hw,
        halfWTop: hw * 0.52,
        yBottom: 0,
        yMid: height * 0.52,
        yTop: height,
        cornerCurveZ: 0.03,
        crownY: 0.035,
      },
      {
        z: hl * 0.25,
        halfWBottom: hw * 0.62,
        halfWMid: hw * 0.82,
        halfWTop: hw * 0.42,
        yBottom: 0,
        yMid: height * (isCruiser ? 0.42 : 0.48),
        yTop: height * (isCruiser ? 0.72 : 0.82),
        cornerCurveZ: 0,
        crownY: 0.025,
      },
      {
        z: hl,
        halfWBottom: hw * 0.35,
        halfWMid: hw * 0.45,
        halfWTop: hw * 0.26,
        yBottom: 0.02,
        yMid: height * 0.26,
        yTop: height * (isCruiser ? 0.42 : 0.46),
        cornerCurveZ: -0.04,
        crownY: 0.015,
      },
    ],
    8,
  );
}

/** Generates an arched canvas tarpaulin roof for Indian highway goods trucks. */
export function buildArchedTarpGeometry(width: number, length: number, archHeight: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hl = length * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(-hw, archHeight * 0.35);
  shape.quadraticCurveTo(0, archHeight * 1.35, hw, archHeight * 0.35);
  shape.lineTo(hw, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -hl);
  geo.computeVertexNormals();
  return geo;
}

/** Generates a subtle curved auto-rickshaw canvas canopy dome with gentle arch & bevel. */
export function buildAutoCanopyGeometry(width: number, length: number, height: number): THREE.BufferGeometry {
  const hw = width * 0.5;
  const hl = length * 0.5;
  return buildLoftedShell(
    [
      {
        z: -hl,
        halfWBottom: hw * 0.88,
        halfWMid: hw * 0.90,
        halfWTop: hw * 0.72,
        yBottom: 0,
        yMid: height * 0.65,
        yTop: height * 0.92,
        cornerCurveZ: 0.14,
        crownY: 0.05,
      },
      {
        z: -hl * 0.35,
        halfWBottom: hw,
        halfWMid: hw * 1.0,
        halfWTop: hw * 0.82,
        yBottom: 0,
        yMid: height * 0.70,
        yTop: height,
        cornerCurveZ: 0.04,
        crownY: 0.075,
      },
      {
        z: hl * 0.55,
        halfWBottom: hw,
        halfWMid: hw * 1.0,
        halfWTop: hw * 0.82,
        yBottom: 0,
        yMid: height * 0.70,
        yTop: height,
        cornerCurveZ: 0,
        crownY: 0.07,
      },
      {
        z: hl,
        halfWBottom: hw * 0.92,
        halfWMid: hw * 0.93,
        halfWTop: hw * 0.74,
        yBottom: 0,
        yMid: height * 0.62,
        yTop: height * 0.90,
        cornerCurveZ: -0.09,
        crownY: 0.04,
      },
    ],
    8,
  );
}

/**
 * Generates a subtle automotive panel-seam & ambient-occlusion shading CanvasTexture
 * (white base multiplied by paint color, dark lower rocker gradient, subtle shut lines).
 */
export function createCarPaintMapTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Base neutral bright white (multiplies with paintMat.color without darkening midtones)
  ctx.fillStyle = '#fcfcfc';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical body-curl shading (slightly richer near sills & roof edges)
  const g = ctx.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0.0, 'rgba(0,0,0,0.20)');
  g.addColorStop(0.12, 'rgba(0,0,0,0.03)');
  g.addColorStop(0.32, 'rgba(255,255,255,0.06)');
  g.addColorStop(0.50, 'rgba(0,0,0,0.02)');
  g.addColorStop(0.68, 'rgba(255,255,255,0.06)');
  g.addColorStop(0.88, 'rgba(0,0,0,0.03)');
  g.addColorStop(1.0, 'rgba(0,0,0,0.20)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Crisp subtle door shut lines / bonnet & tailgate seam grooves along V
  ctx.strokeStyle = 'rgba(0,0,0,0.22)';
  ctx.lineWidth = 2;
  for (const vy of [0.22, 0.48, 0.72, 0.90]) {
    const y = vy * h;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Faint metallic micro-flake variation
  for (let i = 0; i < 4200; i++) {
    const fx = (i * 197.3) % w;
    const fy = (i * 311.7) % h;
    const bright = (i % 2 === 0);
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.025)';
    ctx.fillRect(fx, fy, 1.2, 1.2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}
