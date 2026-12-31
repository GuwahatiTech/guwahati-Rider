import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seedInit: number): () => number {
  let s = seedInit % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function finalizeTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
  clamp = false,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/** Generate a tangent-space normal map from a grayscale height canvas using Sobel sampling. */
function heightCanvasToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.2): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = createCanvas(w, h);
  const out = nCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;
      const i = (y * w + x) * 4;
      dst[i] = Math.floor((nx * 0.5 + 0.5) * 255);
      dst[i + 1] = Math.floor((ny * 0.5 + 0.5) * 255);
      dst[i + 2] = Math.floor((nz * 0.5 + 0.5) * 255);
      dst[i + 3] = 255;
    }
  }
  nCtx.putImageData(out, 0, 0);
  return nCanvas;
}

export interface PbrTextureSet {
  asphaltPrimary: THREE.CanvasTexture;
  asphaltPrimaryRough: THREE.CanvasTexture;
  asphaltDualOneWay: THREE.CanvasTexture;
  asphaltDualOneWayRough: THREE.CanvasTexture;
  asphaltDivided4Lane: THREE.CanvasTexture;
  asphaltDivided4LaneRough: THREE.CanvasTexture;
  asphaltSecondary: THREE.CanvasTexture;
  asphaltLocal: THREE.CanvasTexture;
  asphaltNormal: THREE.CanvasTexture;
  asphaltWetPuddleRough: THREE.CanvasTexture;
  medianKerb: THREE.CanvasTexture;
  paverAlbedo: THREE.CanvasTexture;
  paverNormal: THREE.CanvasTexture;
  drainGrate: THREE.CanvasTexture;
  terrain: THREE.CanvasTexture;
  terrainNormal: THREE.CanvasTexture;
  buildingCommercial: THREE.CanvasTexture;
  buildingCommercialNormal: THREE.CanvasTexture;
  buildingCommercialEmissive: THREE.CanvasTexture;
  buildingCommercialRough: THREE.CanvasTexture;
  buildingResidential: THREE.CanvasTexture;
  buildingResidentialNormal: THREE.CanvasTexture;
  buildingResidentialEmissive: THREE.CanvasTexture;
  buildingResidentialRough: THREE.CanvasTexture;
  buildingAssamHouse: THREE.CanvasTexture;
  buildingAssamHouseNormal: THREE.CanvasTexture;
  buildingAssamHouseEmissive: THREE.CanvasTexture;
  buildingCivic: THREE.CanvasTexture;
  buildingCivicNormal: THREE.CanvasTexture;
  buildingCivicEmissive: THREE.CanvasTexture;
  corrugatedRoof: THREE.CanvasTexture;
  corrugatedRoofNormal: THREE.CanvasTexture;
  waterNormal: THREE.CanvasTexture;
  treeLeafAlpha: THREE.CanvasTexture;
  palmFrondAlpha: THREE.CanvasTexture;
  bambooAlpha: THREE.CanvasTexture;
  grassTuftAlpha: THREE.CanvasTexture;
  bushAlpha: THREE.CanvasTexture;
  dashLeather: THREE.CanvasTexture;
  gaugeClusterCar: THREE.CanvasTexture;
  gaugeClusterBike: THREE.CanvasTexture;
  infotainmentScreen: THREE.CanvasTexture;
  tireTreadNormal: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  streetLightPool: THREE.CanvasTexture;
  shopSigns: THREE.CanvasTexture[];
  dispose: () => void;
}

const ASSAM_SHOP_SIGNS: { as: string; en: string; bg: string; fg: string; accent: string }[] = [
  { as: 'কামৰূপ ফাৰ্মাচী', en: 'KAMRUP PHARMACY', bg: '#0f4c3a', fg: '#f8f6f0', accent: '#f4c542' },
  { as: 'অসম চাহ ঘৰ', en: 'ASSAM TEA HOUSE', bg: '#5c2618', fg: '#faf3e3', accent: '#e8a33d' },
  { as: 'বেলতলা বজাৰ', en: 'BELTOLA BAZAR', bg: '#1e3a5f', fg: '#f7f8fa', accent: '#f2b84b' },
  { as: 'ব্ৰহ্মপুত্ৰ মটৰ্ছ', en: 'BRAHMAPUTRA MOTORS', bg: '#21262b', fg: '#f4f4f2', accent: '#e0632f' },
  { as: 'কাজিৰঙা হোটেল', en: 'HOTEL KAZIRANGA', bg: '#6e1d26', fg: '#fff6e8', accent: '#e8b954' },
  { as: 'দিস্পুৰ বেকাৰী', en: 'DISPUR BAKERY', bg: '#3e2723', fg: '#fff8ec', accent: '#f0b84e' },
  { as: 'গুৱাহাটী ইলেক্ট্ৰনিক্স', en: 'GUWAHATI ELECTRONICS', bg: '#102d47', fg: '#ffffff', accent: '#36b5d8' },
  { as: 'শংকৰদেৱ বুক ষ্টল', en: 'SANKARDEV BOOKS', bg: '#2f4538', fg: '#f6f2e9', accent: '#d99e32' },
];

export function createShopSignTexture(idx: number): THREE.CanvasTexture {
  const s = ASSAM_SHOP_SIGNS[idx % ASSAM_SHOP_SIGNS.length];
  const [c, ctx] = createCanvas(512, 128);
  ctx.fillStyle = s.bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.fillStyle = s.accent;
  ctx.fillRect(0, 0, 512, 9);
  ctx.fillRect(0, 119, 512, 9);
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 16, 492, 96);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = s.accent;
  ctx.font = 'bold 34px "Noto Sans Bengali", "DM Sans", sans-serif';
  ctx.fillText(s.as, 256, 48);

  ctx.fillStyle = s.fg;
  ctx.font = '700 28px "DM Sans", sans-serif';
  ctx.fillText(s.en, 256, 88);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createRoadSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(640, 192);
  // Subtle metallic gradient Indian NH/PWD green sign
  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, '#0f6a44');
  g.addColorStop(1, '#094a2e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 640, 192);

  // Retro-reflective white inner border with rounded corners feel
  ctx.strokeStyle = '#f4f2eb';
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 616, 168);

  // Subtle corner bolts
  ctx.fillStyle = '#a0afa6';
  for (const [bx, by] of [[28, 28], [612, 28], [28, 164], [612, 164]]) {
    ctx.beginPath();
    ctx.arc(bx, by, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 48px "DM Sans", sans-serif';
  ctx.fillText(title.toUpperCase(), 320, 68);

  ctx.fillStyle = '#f0cb6c';
  ctx.font = '600 26px "DM Sans", sans-serif';
  ctx.fillText(subtitle, 320, 128);

  // Subtle upward route arrow badge on right
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(576, 130);
  ctx.lineTo(576, 62);
  ctx.lineTo(558, 84);
  ctx.moveTo(576, 62);
  ctx.lineTo(594, 84);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createBusDestTexture(text = 'পল্টন বজাৰ · PALTAN BAZAR', accent = '#ffbb38'): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(640, 104);
  ctx.fillStyle = '#0f1215';
  ctx.fillRect(0, 0, 640, 104);
  ctx.strokeStyle = '#2a3036';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 632, 96);

  // LED matrix dot grid backing
  ctx.fillStyle = 'rgba(255, 175, 48, 0.08)';
  for (let x = 14; x < 626; x += 8) {
    for (let y = 14; y < 90; y += 8) {
      ctx.fillRect(x, y, 4, 4);
    }
  }
  ctx.fillStyle = accent;
  ctx.font = 'bold 31px "Noto Sans Bengali", "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 320, 53);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTruckTailBoardTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 160);
  // Classic painted Indian highway truck marigold/amber/maroon panel
  ctx.fillStyle = '#d98a1c';
  ctx.fillRect(0, 0, 512, 160);
  ctx.fillStyle = '#7e1d1d';
  ctx.fillRect(0, 0, 512, 22);
  ctx.fillRect(0, 138, 512, 22);
  ctx.strokeStyle = '#1b1d20';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 26, 500, 108);

  // Decorative folk side lotus diamonds
  for (const lx of [34, 478]) {
    ctx.fillStyle = '#1d6b47';
    ctx.beginPath();
    ctx.arc(lx, 80, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f6df6e';
    ctx.beginPath();
    ctx.arc(lx, 80, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#16181c';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText('HORN', 132, 62);
  ctx.fillText('PLEASE', 376, 62);
  ctx.fillStyle = '#f8f4e8';
  ctx.strokeStyle = '#7e1d1d';
  ctx.lineWidth = 4;
  ctx.font = 'bold 40px sans-serif';
  ctx.strokeText('OK', 256, 60);
  ctx.fillText('OK', 256, 60);
  ctx.fillStyle = '#16181c';
  ctx.font = 'bold 19px "Noto Sans Bengali", sans-serif';
  ctx.fillText('অসম পৰিবহণ · USE DIPPER AT NIGHT', 256, 108);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLicensePlateTexture(
  text = 'AS 01 GR 2026',
  variant: boolean | 'private' | 'commercial' | 'ev' = false,
): THREE.CanvasTexture {
  const mode = variant === true ? 'commercial' : variant === false ? 'private' : variant;
  const [c, ctx] = createCanvas(384, 96);
  ctx.fillStyle = mode === 'ev' ? '#1e7b45' : mode === 'commercial' ? '#f4be2a' : '#f4f2ec';
  ctx.fillRect(0, 0, 384, 96);

  // IND blue band + hologram
  ctx.fillStyle = '#13499e';
  ctx.fillRect(0, 0, 46, 96);
  ctx.fillStyle = '#9dd4ff';
  ctx.beginPath();
  ctx.arc(23, 24, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('IND', 23, 66);

  ctx.strokeStyle = mode === 'ev' ? '#0e3c21' : '#1e2226';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, 378, 90);

  ctx.fillStyle = mode === 'ev' ? '#ffffff' : '#15181c';
  ctx.font = 'bold 42px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 214, 51);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildGaugeClusterCar(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(1024, 320);
  ctx.fillStyle = '#0a0e12';
  ctx.fillRect(0, 0, 1024, 320);

  // Carbon brushed backing vignette
  const bg = ctx.createRadialGradient(512, 160, 40, 512, 160, 540);
  bg.addColorStop(0, '#141c24');
  bg.addColorStop(1, '#080b0e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 320);

  const drawDial = (cx: number, cy: number, r: number, label: string, ticks: number, maxVal: number, step: number, needleAng: number, redFrom = 0.8) => {
    ctx.strokeStyle = '#2c3944';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0e141a';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    const startA = Math.PI * 0.78;
    const endA = Math.PI * 2.22;
    for (let i = 0; i <= ticks; i++) {
      const f = i / ticks;
      const a = startA + (endA - startA) * f;
      const isMajor = i % 2 === 0;
      const isRed = f >= redFrom;
      ctx.strokeStyle = isRed ? '#ef4444' : isMajor ? '#eaf4ff' : '#6c8294';
      ctx.lineWidth = isMajor ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - (isMajor ? 22 : 13)), cy + Math.sin(a) * (r - (isMajor ? 22 : 13)));
      ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.stroke();

      if (isMajor) {
        const val = Math.round((i / ticks) * maxVal / step) * step;
        ctx.fillStyle = isRed ? '#ff6f6f' : '#d6e6f5';
        ctx.font = '600 18px "DM Sans", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(val), cx + Math.cos(a) * (r - 40), cy + Math.sin(a) * (r - 40));
      }
    }

    ctx.fillStyle = '#8fa6ba';
    ctx.font = '700 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 44);

    // Glowing needle
    ctx.strokeStyle = '#ff6b2b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(needleAng) * 14, cy - Math.sin(needleAng) * 14);
    ctx.lineTo(cx + Math.cos(needleAng) * (r - 20), cy + Math.sin(needleAng) * (r - 20));
    ctx.stroke();

    ctx.fillStyle = '#1f2830';
    ctx.beginPath();
    ctx.arc(cx, cy, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a4b8ca';
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  drawDial(230, 165, 118, 'RPM ×1000', 16, 8, 1, Math.PI * 0.96, 0.78);
  drawDial(794, 165, 118, 'KM/H', 18, 180, 20, Math.PI * 0.85, 0.88);

  // Center Multi-Information Display (MID)
  ctx.fillStyle = '#0f1c29';
  ctx.strokeStyle = '#2d455c';
  ctx.lineWidth = 3;
  ctx.fillRect(392, 68, 240, 186);
  ctx.strokeRect(392, 68, 240, 186);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6ec2ff';
  ctx.font = '700 17px monospace';
  ctx.fillText('GUWAHATI RIDER', 512, 100);
  ctx.fillStyle = '#f3efe6';
  ctx.font = 'bold 46px monospace';
  ctx.fillText('AS·01', 512, 152);
  ctx.fillStyle = '#68d391';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('ECO · 28°C', 512, 198);

  // Fuel & Temp bars
  ctx.fillStyle = '#33485a';
  ctx.fillRect(424, 222, 176, 10);
  ctx.fillStyle = '#38d39f';
  ctx.fillRect(424, 222, 152, 10);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildGaugeClusterBike(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 220);
  ctx.fillStyle = '#0a0f14';
  ctx.fillRect(0, 0, 512, 220);
  const g = ctx.createLinearGradient(0, 0, 512, 220);
  g.addColorStop(0, '#102130');
  g.addColorStop(1, '#0b141c');
  ctx.fillStyle = g;
  ctx.fillRect(10, 10, 492, 200);
  ctx.strokeStyle = '#3282b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, 492, 200);

  // Tach arc
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = i > 15 ? '#ef4444' : i < 7 ? '#5fd4ff' : '#2a4154';
    ctx.fillRect(28 + i * 23, 28, 17, 26);
  }
  ctx.fillStyle = '#d9f1ff';
  ctx.font = 'bold 90px monospace';
  ctx.textAlign = 'left';
  ctx.fillText('00', 48, 156);
  ctx.font = '700 26px sans-serif';
  ctx.fillStyle = '#7db5d8';
  ctx.fillText('KM/H', 180, 150);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#f5a623';
  ctx.font = 'bold 62px monospace';
  ctx.fillText('N', 452, 134);
  ctx.fillStyle = '#68d391';
  ctx.font = '600 20px monospace';
  ctx.fillText('FUEL FULL', 452, 178);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildInfotainmentTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 288);
  ctx.fillStyle = '#121820';
  ctx.fillRect(0, 0, 512, 288);
  // Stylized navigation map panel
  ctx.fillStyle = '#192630';
  ctx.fillRect(14, 14, 300, 260);
  ctx.strokeStyle = '#334e61';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(40, 260);
  ctx.lineTo(130, 170);
  ctx.lineTo(220, 120);
  ctx.lineTo(295, 28);
  ctx.stroke();
  ctx.strokeStyle = '#e8a33d';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(80, 260);
  ctx.lineTo(160, 155);
  ctx.lineTo(195, 60);
  ctx.stroke();
  ctx.fillStyle = '#38d39f';
  ctx.beginPath();
  ctx.arc(160, 155, 8, 0, Math.PI * 2);
  ctx.fill();

  // Right status card
  ctx.fillStyle = '#1c242e';
  ctx.fillRect(328, 14, 170, 260);
  ctx.fillStyle = '#e8a33d';
  ctx.font = '700 22px sans-serif';
  ctx.fillText('GS ROAD', 346, 56);
  ctx.fillStyle = '#c8d2dc';
  ctx.font = '600 18px sans-serif';
  ctx.fillText('Guwahati GPS', 346, 86);
  ctx.fillStyle = '#68d391';
  ctx.font = '700 20px monospace';
  ctx.fillText('28°C · 10:14', 346, 138);
  ctx.fillStyle = '#2d3a46';
  ctx.fillRect(346, 168, 134, 42);
  ctx.fillStyle = '#f3efe6';
  ctx.font = '600 16px sans-serif';
  ctx.fillText('♫ AIR Guwahati', 356, 195);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildTreeLeafClusterTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  const rand = seededRand(404);

  // Subtle dark interior branches
  ctx.strokeStyle = '#3d2e1f';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 480);
  ctx.quadraticCurveTo(240, 320, 256, 200);
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    ctx.lineWidth = 5;
    const ang = -Math.PI * 0.85 + (i / 5) * Math.PI * 0.7;
    ctx.beginPath();
    ctx.moveTo(256, 300 - i * 16);
    ctx.lineTo(256 + Math.cos(ang) * 140, 260 + Math.sin(ang) * 130);
    ctx.stroke();
  }

  // Dense layered tropical rain-tree leaflets (varied natural Assam greens)
  for (let i = 0; i < 420; i++) {
    const r = Math.pow(rand(), 0.58) * 208;
    const a = rand() * Math.PI * 2;
    const lx = 256 + Math.cos(a) * r;
    const ly = 240 + Math.sin(a) * r * 0.88;
    const w = 14 + rand() * 24;
    const h = 8 + rand() * 14;
    const rot = rand() * Math.PI;
    // Darker greens near base/interior, sunlit warm olive greens near crown
    const heightShade = 1 - Math.min(1, ly / 460);
    const gCol = Math.floor(68 + heightShade * 48 + rand() * 24);
    const rCol = Math.floor(38 + heightShade * 34 + rand() * 18);
    const bCol = Math.floor(24 + heightShade * 16 + rand() * 14);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, w, h, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildPalmFrondTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);

  // Central arching rachis stem
  ctx.strokeStyle = '#5c7233';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(128, 508);
  ctx.lineTo(128, 24);
  ctx.stroke();

  // Bilateral serrated pinnate leaflets
  for (let i = 0; i < 34; i++) {
    const t = i / 33;
    const y = 490 - t * 450;
    const span = Math.sin(t * Math.PI * 0.96 + 0.08) * 116;
    const g = Math.floor(84 + t * 32 + (i % 3) * 8);
    const r = Math.floor(42 + t * 24);
    const b = Math.floor(24 + t * 10);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(128, y);
      ctx.quadraticCurveTo(128 + side * span * 0.65, y - 18, 128 + side * span, y + 6);
      ctx.quadraticCurveTo(128 + side * span * 0.5, y + 4, 128, y + 9);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildBushTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 160);
  ctx.clearRect(0, 0, 256, 160);
  const rand = seededRand(812);
  for (let i = 0; i < 160; i++) {
    const x = 32 + rand() * 192;
    const y = 46 + rand() * 104;
    const distCenter = Math.hypot((x - 128) / 108, (y - 122) / 90);
    if (distCenter > 1.0) continue;
    const g = 62 + Math.floor(rand() * 48);
    const r = 34 + Math.floor(rand() * 28);
    const b = 24 + Math.floor(rand() * 18);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand() * Math.PI);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11 + rand() * 12, 7 + rand() * 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildBambooTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);
  const rand = seededRand(931);

  // Clustered curving Assam bamboo culms with distinctive pale nodal rings
  const culms = [
    { bx: 94, lean: -42, w: 12 },
    { bx: 118, lean: -16, w: 14 },
    { bx: 138, lean: 14, w: 13 },
    { bx: 162, lean: 40, w: 11 },
  ];
  for (const cm of culms) {
    ctx.strokeStyle = '#6c8542';
    ctx.lineWidth = cm.w;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cm.bx, 512);
    ctx.quadraticCurveTo(cm.bx + cm.lean * 0.4, 240, cm.bx + cm.lean, 24);
    ctx.stroke();

    // Nodal rings
    for (let ny = 460; ny > 60; ny -= 56) {
      const t = 1 - ny / 512;
      const nx = cm.bx + cm.lean * (t * 0.9);
      ctx.fillStyle = '#a6b472';
      ctx.fillRect(nx - cm.w * 0.6, ny, cm.w * 1.2, 4);
    }
  }

  // Feathery lance-shaped green bamboo leaf sprays on upper two-thirds
  for (let i = 0; i < 165; i++) {
    const t = 0.25 + rand() * 0.72;
    const lx = 128 + (rand() - 0.5) * (95 + t * 130);
    const ly = 512 - t * 475 + (rand() - 0.5) * 44;
    const ang = (rand() - 0.5) * 1.8 + (lx < 128 ? -0.6 : 0.6);
    const g = 92 + Math.floor(rand() * 48);
    const r = 52 + Math.floor(rand() * 28);
    const b = 30 + Math.floor(rand() * 18);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(ang);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.beginPath();
    ctx.moveTo(-22, 0);
    ctx.quadraticCurveTo(0, -6, 26, 0);
    ctx.quadraticCurveTo(0, 6, -22, 0);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildGrassTuftTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  const rand = seededRand(517);
  for (let i = 0; i < 28; i++) {
    const bx = 20 + rand() * 88;
    const topX = bx + (rand() - 0.5) * 52;
    const topY = 18 + rand() * 58;
    const g = 78 + Math.floor(rand() * 48);
    const r = 54 + Math.floor(rand() * 28);
    const b = 28 + Math.floor(rand() * 16);
    ctx.strokeStyle = `rgb(${r},${g},${b})`;
    ctx.lineWidth = 3.2 + rand() * 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(bx, 128);
    ctx.quadraticCurveTo((bx + topX) * 0.5, 86, topX, topY);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildWetPuddleRoughnessTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  // Damp asphalt base (~0.70 roughness — rich dark wet bitumen without flat white glare)
  ctx.fillStyle = '#b2b2b2';
  ctx.fillRect(0, 0, 512, 512);
  const rand = seededRand(777);

  // Subtle damp wheel ruts
  for (const tx of [96, 178, 334, 416]) {
    const g = ctx.createLinearGradient(tx - 36, 0, tx + 36, 0);
    g.addColorStop(0, 'rgba(178,178,178,0)');
    g.addColorStop(0.5, 'rgba(132,132,132,0.62)');
    g.addColorStop(1, 'rgba(178,178,178,0)');
    ctx.fillStyle = g;
    ctx.fillRect(tx - 36, 0, 72, 512);
  }

  // Organic irregular standing rainwater puddles (subtle dark reflective patches)
  for (let i = 0; i < 24; i++) {
    const px = 36 + rand() * 440;
    const py = rand() * 512;
    const rx = 22 + rand() * 56;
    const ry = 28 + rand() * 88;
    const g = ctx.createRadialGradient(px, py, rx * 0.12, px, py, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(98,98,98,0.82)');
    g.addColorStop(0.58, 'rgba(128,128,128,0.66)');
    g.addColorStop(1, 'rgba(178,178,178,0)');
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(rx / Math.max(rx, ry), ry / Math.max(rx, ry));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(rx, ry), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildStreetLightPoolTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  g.addColorStop(0, 'rgba(255, 224, 150, 0.9)');
  g.addColorStop(0.32, 'rgba(255, 186, 92, 0.45)');
  g.addColorStop(0.68, 'rgba(240, 145, 58, 0.12)');
  g.addColorStop(1, 'rgba(240, 145, 58, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildDrainGrateTexture(): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(128, 128);
  ctx.fillStyle = '#363b40';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#555c63';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);
  ctx.fillStyle = '#121518';
  for (let y = 18; y < 112; y += 16) {
    ctx.fillRect(16, y, 42, 8);
    ctx.fillRect(70, y, 42, 8);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createPbrTextures(maxAniso: number): PbrTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAniso));

  // 1. High-resolution Asphalt PBR Set (1024x1024) with tire polish, repair patches, cat's-eyes & markings
  const makeAsphalt = (mode: 'primary' | 'dual_oneway' | 'divided_4lane' | 'secondary' | 'local') => {
    const size = 1024;
    const [c, ctx] = createCanvas(size, size);
    const [hC, hCtx] = createCanvas(512, 512);
    const [rC, rCtx] = createCanvas(512, 512);
    const rand = seededRand(
      mode === 'primary' ? 101
        : mode === 'dual_oneway' ? 151
          : mode === 'divided_4lane' ? 171
            : mode === 'secondary' ? 202
              : 303,
    );

    ctx.fillStyle =
      mode === 'primary' || mode === 'dual_oneway' || mode === 'divided_4lane'
        ? '#2c3036'
        : mode === 'secondary'
          ? '#33373d'
          : '#3d4043';
    ctx.fillRect(0, 0, size, size);
    hCtx.fillStyle = '#808080';
    hCtx.fillRect(0, 0, 512, 512);
    rCtx.fillStyle = '#dadada'; // ~0.85 roughness default
    rCtx.fillRect(0, 0, 512, 512);

    // Subtle dark asphalt patching (realistic Indian municipal repair patches)
    for (let p = 0; p < 4; p++) {
      const px = rand() * (size - 220) + 60;
      const py = rand() * (size - 200);
      const pw = 90 + rand() * 140;
      const ph = 70 + rand() * 140;
      ctx.fillStyle = `rgba(26, 28, 32, ${0.28 + rand() * 0.22})`;
      ctx.fillRect(px, py, pw, ph);
      rCtx.fillStyle = '#b4b4b4'; // slightly smoother fresh bitumen patch
      rCtx.fillRect(px * 0.5, py * 0.5, pw * 0.5, ph * 0.5);
    }

    // Fine aggregate mineral grain
    for (let i = 0; i < 24000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const s = 1 + rand() * 2.4;
      const v = 32 + Math.floor(rand() * 48);
      ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},0.34)`;
      ctx.fillRect(x, y, s, s);
      if (i % 2 === 0) {
        const hv = 95 + Math.floor(rand() * 75);
        hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hCtx.fillRect(x * 0.5, y * 0.5, 2, 2);
      }
    }

    // Subtle tar cracks
    ctx.strokeStyle = 'rgba(14, 15, 18, 0.55)';
    ctx.lineWidth = 2;
    for (let cr = 0; cr < 7; cr++) {
      let cx = 80 + rand() * (size - 160);
      let cy = rand() * size;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let st = 0; st < 12; st++) {
        cx += (rand() - 0.5) * 44;
        cy += (rand() - 0.3) * 48;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }

    // Occasional worn shallow pothole & asphalt edge spalling (realistic Indian city road surface)
    for (let ph = 0; ph < (mode === 'local' ? 3 : 2); ph++) {
      const px = 110 + rand() * (size - 220);
      const py = 80 + rand() * (size - 160);
      const pr = 14 + rand() * 20;
      const pg = ctx.createRadialGradient(px, py, 2, px, py, pr);
      pg.addColorStop(0, 'rgba(15, 16, 18, 0.62)');
      pg.addColorStop(0.7, 'rgba(58, 52, 46, 0.34)');
      pg.addColorStop(1, 'rgba(58, 52, 46, 0)');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.25, pr * 0.85, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
      hCtx.fillStyle = '#505050';
      hCtx.beginPath();
      hCtx.arc(px * 0.5, py * 0.5, pr * 0.45, 0, Math.PI * 2);
      hCtx.fill();
    }

    // Cast-iron circular manhole cover (subtle, offset near lane shoulder/middle)
    if (mode !== 'divided_4lane') {
      const mx = mode === 'dual_oneway' ? 210 : 300;
      const my = 320 + Math.floor(rand() * 340);
      ctx.fillStyle = '#2d3033';
      ctx.beginPath();
      ctx.arc(mx, my, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#5a5f66';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = '#1b1d20';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 15, 0, Math.PI * 2);
      ctx.stroke();
      rCtx.fillStyle = '#686868';
      rCtx.beginPath();
      rCtx.arc(mx * 0.5, my * 0.5, 12, 0, Math.PI * 2);
      rCtx.fill();
    }

    // Faint oil drip darkening in center of active lanes
    const oilLanes = mode === 'divided_4lane' ? [206, 392, 632, 818] : mode === 'dual_oneway' ? [276, 748] : [264, 756];
    for (const ox of oilLanes) {
      const og = ctx.createLinearGradient(ox - 24, 0, ox + 24, 0);
      og.addColorStop(0, 'rgba(10,12,14,0)');
      og.addColorStop(0.5, 'rgba(10,12,14,0.16)');
      og.addColorStop(1, 'rgba(10,12,14,0)');
      ctx.fillStyle = og;
      ctx.fillRect(ox - 24, 0, 48, size);
    }

    // Worn polished longitudinal tire tracks (darker albedo + lower roughness for real wet/sun glint)
    const tracks =
      mode === 'divided_4lane' ? [146, 266, 360, 424, 600, 664, 758, 878]
        : mode === 'dual_oneway' ? [196, 356, 668, 828]
          : mode === 'primary' ? [184, 344, 678, 838]
            : [220, 760];
    for (const tx of tracks) {
      const tg = ctx.createLinearGradient(tx - 48, 0, tx + 48, 0);
      tg.addColorStop(0, 'rgba(12,14,16,0)');
      tg.addColorStop(0.5, 'rgba(12,14,16,0.26)');
      tg.addColorStop(1, 'rgba(12,14,16,0)');
      ctx.fillStyle = tg;
      ctx.fillRect(tx - 48, 0, 96, size);

      const rg = rCtx.createLinearGradient((tx - 44) * 0.5, 0, (tx + 44) * 0.5, 0);
      rg.addColorStop(0, 'rgba(218,218,218,0)');
      rg.addColorStop(0.5, 'rgba(194,194,194,0.52)');
      rg.addColorStop(1, 'rgba(218,218,218,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect((tx - 44) * 0.5, 0, 44, 512);
    }

    // Crisp faded thermoplastic edge lines & dust accumulation on outer shoulders
    const shGradL = ctx.createLinearGradient(0, 0, 64, 0);
    shGradL.addColorStop(0, 'rgba(115, 104, 86, 0.36)');
    shGradL.addColorStop(1, 'rgba(115, 104, 86, 0)');
    ctx.fillStyle = shGradL;
    ctx.fillRect(0, 0, 64, size);
    const shGradR = ctx.createLinearGradient(size, 0, size - 64, 0);
    shGradR.addColorStop(0, 'rgba(115, 104, 86, 0.36)');
    shGradR.addColorStop(1, 'rgba(115, 104, 86, 0)');
    ctx.fillStyle = shGradR;
    ctx.fillRect(size - 64, 0, 64, size);

    const drawArrow = (cx: number, cy: number, up: boolean) => {
      ctx.save();
      ctx.translate(cx, cy);
      if (!up) ctx.rotate(Math.PI);
      ctx.fillStyle = 'rgba(240, 238, 228, 0.56)';
      ctx.fillRect(-10, -14, 20, 90);
      ctx.beginPath();
      ctx.moveTo(0, -68);
      ctx.lineTo(-34, -10);
      ctx.lineTo(34, -10);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    if (mode === 'dual_oneway') {
      // Real Indian 2-lane ONE-WAY carriageway of a divided 4-lane road (LHT: u=0 outer left, u=1 median edge right)
      ctx.fillStyle = 'rgba(242,240,232,0.92)';
      ctx.fillRect(28, 0, 18, size); // Outer left solid white shoulder line
      // Inner right solid yellow median-edge line
      ctx.fillStyle = '#e5b232';
      ctx.fillRect(size - 52, 0, 20, size);
      // Center dashed white lane divider between Lane 1 (slow left) and Lane 2 (fast right)
      ctx.fillStyle = 'rgba(245,243,236,0.92)';
      for (let y = 26; y < size; y += 204) {
        ctx.fillRect(503, y, 18, 106);
      }
      // Subtle forward lane arrows (one per lane)
      drawArrow(268, 520, true);
      drawArrow(756, 520, true);
      // Reflective cat's-eye road studs (white center, amber median edge)
      for (let y = 128; y < size; y += 256) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(504, y, 16, 12);
        ctx.fillStyle = '#ffd55a';
        ctx.fillRect(size - 48, y, 14, 14);
      }
    } else if (mode === 'divided_4lane') {
      // Single-centerline 4-lane divided road (2 left + central median reservation + 2 right)
      ctx.fillStyle = 'rgba(242,240,232,0.92)';
      ctx.fillRect(22, 0, 14, size);
      ctx.fillRect(size - 36, 0, 14, size);
      // Central dark concrete reservation under the 3D median
      ctx.fillStyle = '#404347';
      ctx.fillRect(468, 0, 88, size);
      // Inner yellow lines bordering the central divider on BOTH carriageways
      ctx.fillStyle = '#e5b232';
      ctx.fillRect(450, 0, 14, size);
      ctx.fillRect(560, 0, 14, size);
      // Dashed white lane dividers on each 2-lane carriageway
      ctx.fillStyle = 'rgba(245,243,236,0.92)';
      for (let y = 24; y < size; y += 204) {
        ctx.fillRect(236, y, 14, 102);
        ctx.fillRect(774, y, 14, 102);
      }
      // Opposite directional arrows (Indian LHT: left side goes forward UP, right side comes toward viewer DOWN)
      drawArrow(134, 520, true);
      drawArrow(352, 520, true);
      drawArrow(672, 520, false);
      drawArrow(890, 520, false);
      for (let y = 128; y < size; y += 256) {
        ctx.fillStyle = '#ffd55a';
        ctx.fillRect(450, y, 14, 12);
        ctx.fillRect(560, y, 14, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(236, y, 14, 10);
        ctx.fillRect(774, y, 14, 10);
      }
    } else if (mode === 'primary') {
      ctx.fillStyle = 'rgba(240,236,222,0.88)';
      ctx.fillRect(42, 0, 16, size);
      ctx.fillRect(size - 58, 0, 16, size);
      // Double yellow center line for undivided primary arterials
      ctx.fillStyle = '#e0aa2e';
      ctx.fillRect(492, 0, 14, size);
      ctx.fillRect(518, 0, 14, size);
      for (let y = 24; y < size; y += 192) {
        ctx.fillRect(264, y, 12, 92);
        ctx.fillRect(748, y, 12, 92);
      }
      for (let y = 128; y < size; y += 256) {
        ctx.fillStyle = '#ffd55a';
        ctx.fillRect(505, y, 14, 14);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(263, y, 14, 10);
        ctx.fillRect(747, y, 14, 10);
      }
    } else if (mode === 'secondary') {
      ctx.fillStyle = 'rgba(222,218,205,0.68)';
      ctx.fillRect(36, 0, 14, size);
      ctx.fillRect(size - 50, 0, 14, size);
      ctx.fillStyle = 'rgba(240,236,224,0.84)';
      for (let y = 32; y < size; y += 192) {
        ctx.fillRect(504, y, 14, 104);
      }
    } else {
      ctx.fillStyle = 'rgba(218,214,204,0.34)';
      for (let y = 60; y < size; y += 256) {
        ctx.fillRect(506, y, 10, 82);
      }
    }

    return {
      albedo: finalizeTex(c, aniso, true, 1, 1),
      normal: finalizeTex(heightCanvasToNormalCanvas(hC, 1.8), aniso, false, 1, 1),
      rough: finalizeTex(rC, aniso, false, 1, 1),
    };
  };

  const pAsp = makeAsphalt('primary');
  const dOwAsp = makeAsphalt('dual_oneway');
  const d4Asp = makeAsphalt('divided_4lane');
  const sAsp = makeAsphalt('secondary');
  const lAsp = makeAsphalt('local');

  // Painted Indian black & amber-yellow concrete median kerb texture (stripes along U so box sides along Z alternate crisply)
  const [mkC, mkCtx] = createCanvas(512, 128);
  for (let x = 0; x < 512; x += 64) {
    mkCtx.fillStyle = (x / 64) % 2 === 0 ? '#e8ac22' : '#1b1e22';
    mkCtx.fillRect(x, 0, 64, 128);
    mkCtx.fillStyle = 'rgba(255,255,255,0.09)';
    mkCtx.fillRect(x, 0, 64, 10);
    mkCtx.fillStyle = 'rgba(0,0,0,0.28)';
    mkCtx.fillRect(x, 114, 64, 14);
  }
  const medianKerb = finalizeTex(mkC, aniso, true, 1, 1);

  // 2. Interlocking Concrete Paver Footpath (512x512)
  const [pvC, pvCtx] = createCanvas(512, 512);
  const [pvH, pvHCtx] = createCanvas(256, 256);
  pvCtx.fillStyle = '#8b887e';
  pvCtx.fillRect(0, 0, 512, 512);
  pvHCtx.fillStyle = '#404040';
  pvHCtx.fillRect(0, 0, 256, 256);
  const pvRand = seededRand(505);
  for (let row = 0; row < 16; row++) {
    const offset = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 17; col++) {
      const x = col * 32 + offset;
      const y = row * 32;
      const shade = 148 + Math.floor(pvRand() * 34);
      const warm = Math.floor(pvRand() * 14);
      pvCtx.fillStyle = `rgb(${shade + warm},${shade + Math.floor(warm * 0.5)},${shade - 8})`;
      pvCtx.fillRect(x + 2, y + 2, 28, 28);
      pvHCtx.fillStyle = '#e0e0e0';
      pvHCtx.fillRect((x + 2) * 0.5, (y + 2) * 0.5, 14, 14);
    }
  }
  const paverAlbedo = finalizeTex(pvC, aniso, true, 1, 1);
  const paverNormal = finalizeTex(heightCanvasToNormalCanvas(pvH, 2.2), aniso, false, 1, 1);

  // 3. Rich Assam Valley Terrain PBR (1024x1024)
  const [tC, tCtx] = createCanvas(1024, 1024);
  const [tH, tHCtx] = createCanvas(512, 512);
  tCtx.fillStyle = '#314128';
  tCtx.fillRect(0, 0, 1024, 1024);
  tHCtx.fillStyle = '#808080';
  tHCtx.fillRect(0, 0, 512, 512);
  const tRand = seededRand(71);
  for (let i = 0; i < 720; i++) {
    const rx = tRand() * 1024;
    const ry = tRand() * 1024;
    const rad = 24 + tRand() * 88;
    const g = 56 + Math.floor(tRand() * 34);
    const r = 44 + Math.floor(tRand() * 28);
    const b = 30 + Math.floor(tRand() * 18);
    const gr = tCtx.createRadialGradient(rx, ry, 2, rx, ry, rad);
    gr.addColorStop(0, `rgba(${r},${g},${b},0.38)`);
    gr.addColorStop(1, 'rgba(46,62,36,0)');
    tCtx.fillStyle = gr;
    tCtx.beginPath();
    tCtx.arc(rx, ry, rad, 0, Math.PI * 2);
    tCtx.fill();
  }
  for (let i = 0; i < 6500; i++) {
    const x = tRand() * 1024;
    const y = tRand() * 1024;
    tCtx.fillStyle = tRand() > 0.62 ? 'rgba(84,65,44,0.28)' : 'rgba(34,54,26,0.32)';
    tCtx.fillRect(x, y, 4 + tRand() * 4, 4 + tRand() * 4);
    const hv = 100 + Math.floor(tRand() * 60);
    tHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    tHCtx.fillRect(x * 0.5, y * 0.5, 3, 3);
  }
  const terrain = finalizeTex(tC, aniso, true, 160, 160);
  const terrainNormal = finalizeTex(heightCanvasToNormalCanvas(tH, 1.4), aniso, false, 160, 160);

  // 4. Commercial Complex Facade PBR (512x512 albedo + normal + roughness + emissive)
  const [cc, cCtx] = createCanvas(512, 512);
  const [ch, cHCtx] = createCanvas(512, 512);
  const [ce, cECtx] = createCanvas(512, 512);
  const [cr, cRCtx] = createCanvas(512, 512);
  const cRand = seededRand(901);

  cCtx.fillStyle = '#d3cbb8';
  cCtx.fillRect(0, 0, 512, 512);
  cHCtx.fillStyle = '#c8c8c8';
  cHCtx.fillRect(0, 0, 512, 512);
  cECtx.fillStyle = '#000000';
  cECtx.fillRect(0, 0, 512, 512);
  cRCtx.fillStyle = '#dcdcdc'; // concrete high roughness
  cRCtx.fillRect(0, 0, 512, 512);

  // Subtle monsoon plaster weathering streaks
  for (let i = 0; i < 48; i++) {
    const x = cRand() * 512;
    const wg = cCtx.createLinearGradient(x, 0, x, 512);
    wg.addColorStop(0, 'rgba(65,62,55,0.2)');
    wg.addColorStop(0.5, 'rgba(65,62,55,0.06)');
    wg.addColorStop(1, 'rgba(48,46,42,0.18)');
    cCtx.fillStyle = wg;
    ctxFillRect(cCtx, x, 0, 8 + cRand() * 14, 512);
  }

  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    // Recessed slab shadow & projecting concrete lintel
    cCtx.fillStyle = 'rgba(48,44,38,0.45)';
    cCtx.fillRect(0, y, 512, 10);
    cCtx.fillStyle = '#e5dfd2';
    cCtx.fillRect(0, y + 10, 512, 5);
    cHCtx.fillStyle = '#ffffff';
    cHCtx.fillRect(0, y + 4, 512, 8);

    if (row === 3) {
      // Clean architectural stone/granite ground-floor fascia band (no baked-in text so 3D bilingual signboards stay crisp!)
      cCtx.fillStyle = '#363b40';
      cCtx.fillRect(0, y + 14, 512, 26);
      cCtx.fillStyle = '#c8bfad';
      cCtx.fillRect(0, y + 40, 512, 6);
      cCtx.fillStyle = '#525960';
      for (let col = 0; col < 4; col++) {
        cCtx.fillRect(col * 128 + 2, y + 14, 10, 114);
      }

      for (let col = 0; col < 4; col++) {
        const sx = col * 128 + 14;
        const sy = y + 48;
        if (col === 1 || col === 2) {
          // Open illuminated glass showroom front
          cCtx.fillStyle = '#20323d';
          cCtx.fillRect(sx, sy, 100, 78);
          cCtx.fillStyle = 'rgba(210, 178, 128, 0.36)';
          cCtx.fillRect(sx + 6, sy + 6, 88, 66);
          cRCtx.fillStyle = '#222222'; // glossy glass
          cRCtx.fillRect(sx + 4, sy + 4, 92, 70);
          cECtx.fillStyle = '#d99e4e';
          cECtx.fillRect(sx + 8, sy + 10, 84, 58);
          // Glass mullion
          cCtx.fillStyle = '#283036';
          cCtx.fillRect(sx + 48, sy, 5, 78);
        } else {
          // Corrugated steel rolling shutter
          cCtx.fillStyle = '#4c565e';
          cCtx.fillRect(sx, sy, 100, 78);
          for (let ry = sy + 4; ry < sy + 76; ry += 7) {
            cCtx.fillStyle = ry % 2 === 0 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.22)';
            cCtx.fillRect(sx + 2, ry, 96, 3);
            cHCtx.fillStyle = ry % 2 === 0 ? '#a8a8a8' : '#646464';
            cHCtx.fillRect(sx + 2, ry, 96, 3);
          }
          cRCtx.fillStyle = '#707070';
          cRCtx.fillRect(sx, sy, 100, 78);
        }
      }
    } else {
      for (let col = 0; col < 4; col++) {
        const wx = col * 128 + 22;
        const wy = y + 26;
        // Deep recessed window box
        cHCtx.fillStyle = '#2a2a2a';
        cHCtx.fillRect(wx, wy, 84, 68);
        cCtx.fillStyle = '#1d2d38';
        cCtx.fillRect(wx, wy, 84, 68);

        // Reflective glass sky gradient
        const gg = cCtx.createLinearGradient(wx, wy, wx + 84, wy + 68);
        gg.addColorStop(0, 'rgba(130, 175, 205, 0.42)');
        gg.addColorStop(0.55, 'rgba(38, 60, 76, 0.25)');
        gg.addColorStop(1, 'rgba(18, 30, 40, 0.5)');
        cCtx.fillStyle = gg;
        cCtx.fillRect(wx + 4, wy + 4, 76, 60);

        // Aluminum window frames
        cCtx.strokeStyle = '#9aa3aa';
        cCtx.lineWidth = 4;
        cCtx.strokeRect(wx + 2, wy + 2, 80, 64);
        cCtx.fillStyle = '#8b949c';
        cCtx.fillRect(wx + 40, wy + 2, 4, 64);

        // Roughness glossy glass
        cRCtx.fillStyle = '#1c1c1c';
        cRCtx.fillRect(wx + 4, wy + 4, 76, 60);

        // Projecting sunshade / chajja ledge
        cCtx.fillStyle = '#bfb6a4';
        cCtx.fillRect(wx - 8, wy - 7, 100, 8);
        cCtx.fillStyle = '#9e9585';
        cCtx.fillRect(wx - 6, wy + 68, 96, 8);
        cHCtx.fillStyle = '#f5f5f5';
        cHCtx.fillRect(wx - 8, wy - 7, 100, 8);

        // Split AC outdoor unit + subtle rust drip stain mounted on alternate bays
        if ((row + col) % 3 === 0) {
          cCtx.fillStyle = '#e4e0d8';
          cCtx.fillRect(wx + 86, wy + 44, 24, 20);
          cCtx.fillStyle = '#363c42';
          cCtx.beginPath();
          cCtx.arc(wx + 95, wy + 54, 7, 0, Math.PI * 2);
          cCtx.fill();
          const dg = cCtx.createLinearGradient(0, wy + 64, 0, wy + 96);
          dg.addColorStop(0, 'rgba(84, 62, 46, 0.38)');
          dg.addColorStop(1, 'rgba(84, 62, 46, 0)');
          cCtx.fillStyle = dg;
          cCtx.fillRect(wx + 90, wy + 64, 10, 32);
        }

        // Security iron grill bars inside commercial windows
        cCtx.strokeStyle = 'rgba(30, 36, 40, 0.55)';
        cCtx.lineWidth = 2;
        for (let gy = wy + 18; gy < wy + 62; gy += 15) {
          cCtx.beginPath();
          cCtx.moveTo(wx + 4, gy);
          cCtx.lineTo(wx + 80, gy);
          cCtx.stroke();
        }

        // Warm interior night glow
        if ((row * 5 + col * 3) % 3 !== 0) {
          cECtx.fillStyle = (row + col) % 2 === 0 ? '#ffd085' : '#bdd8ff';
          cECtx.fillRect(wx + 6, wy + 6, 72, 56);
        }
      }
    }
  }

  // Base monsoon dampness & grounded AO splash-zone darkening at street level
  const cBaseAo = cCtx.createLinearGradient(0, 448, 0, 512);
  cBaseAo.addColorStop(0, 'rgba(26, 28, 22, 0)');
  cBaseAo.addColorStop(1, 'rgba(26, 28, 22, 0.52)');
  cCtx.fillStyle = cBaseAo;
  cCtx.fillRect(0, 448, 512, 64);

  const buildingCommercial = finalizeTex(cc, aniso, true, 1, 1);
  const buildingCommercialNormal = finalizeTex(heightCanvasToNormalCanvas(ch, 2.8), aniso, false, 1, 1);
  const buildingCommercialEmissive = finalizeTex(ce, aniso, true, 1, 1);
  const buildingCommercialRough = finalizeTex(cr, aniso, false, 1, 1);

  // 5. Residential Apartment Facade with Balconies, Iron Railings, Night Lights, AC & Weathering (512x512)
  const [rc, rCtx] = createCanvas(512, 512);
  const [rh, rHCtx] = createCanvas(512, 512);
  const [re, rECtx] = createCanvas(512, 512);
  const [rr, rRCtx] = createCanvas(512, 512);
  const rRand = seededRand(444);
  rCtx.fillStyle = '#e2d7c5';
  rCtx.fillRect(0, 0, 512, 512);
  rHCtx.fillStyle = '#c4c4c4';
  rHCtx.fillRect(0, 0, 512, 512);
  rECtx.fillStyle = '#000000';
  rECtx.fillRect(0, 0, 512, 512);
  rRCtx.fillStyle = '#dadada';
  rRCtx.fillRect(0, 0, 512, 512);

  // Subtle monsoon rainwater stains
  for (let i = 0; i < 36; i++) {
    const sx = rRand() * 512;
    const wg = rCtx.createLinearGradient(sx, 0, sx, 512);
    wg.addColorStop(0, 'rgba(62,58,50,0.18)');
    wg.addColorStop(0.5, 'rgba(62,58,50,0.05)');
    wg.addColorStop(1, 'rgba(46,44,38,0.16)');
    rCtx.fillStyle = wg;
    rCtx.fillRect(sx, 0, 6 + rRand() * 14, 512);
  }

  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    // Balcony slab shadow
    rCtx.fillStyle = 'rgba(55,48,40,0.38)';
    rCtx.fillRect(0, y, 512, 9);
    for (let col = 0; col < 2; col++) {
      const bx = col * 256 + 18;
      // Balcony recess interior
      rCtx.fillStyle = '#5c544a';
      rCtx.fillRect(bx, y + 18, 220, 74);
      rHCtx.fillStyle = '#303030';
      rHCtx.fillRect(bx, y + 18, 220, 74);

      // Door & sliding glass window inside balcony
      rCtx.fillStyle = '#243642';
      rCtx.fillRect(bx + 26, y + 26, 68, 66);
      rCtx.fillRect(bx + 124, y + 26, 66, 52);
      rRCtx.fillStyle = '#1e1e1e';
      rRCtx.fillRect(bx + 26, y + 26, 68, 66);
      rRCtx.fillRect(bx + 124, y + 26, 66, 52);
      rCtx.strokeStyle = '#efe9de';
      rCtx.lineWidth = 4;
      rCtx.strokeRect(bx + 26, y + 26, 68, 66);
      rCtx.strokeRect(bx + 124, y + 26, 66, 52);

      // Warm lit apartment windows at night
      if ((row * 3 + col) % 2 === 0 || (row === 2 && col === 1)) {
        rECtx.fillStyle = row % 2 === 0 ? '#ffcf84' : '#ffe3ad';
        rECtx.fillRect(bx + 30, y + 30, 60, 56);
        rECtx.fillRect(bx + 128, y + 30, 58, 44);
      }

      // Balcony potted plant accent & AC unit on alternate floors
      if ((row + col) % 2 === 0) {
        rCtx.fillStyle = '#2c5b34';
        rCtx.beginPath();
        rCtx.arc(bx + 194, y + 80, 11, 0, Math.PI * 2);
        rCtx.fill();
        rCtx.fillStyle = '#8b4e38';
        rCtx.fillRect(bx + 186, y + 82, 16, 10);
      } else {
        rCtx.fillStyle = '#e4e0d8';
        rCtx.fillRect(bx + 194, y + 34, 20, 18);
      }

      // Balcony parapet + iron railing bars
      rCtx.fillStyle = '#c7bba6';
      rCtx.fillRect(bx - 6, y + 86, 232, 24);
      rHCtx.fillStyle = '#f8f8f8';
      rHCtx.fillRect(bx - 6, y + 86, 232, 24);
      rCtx.strokeStyle = '#2d3338';
      rCtx.lineWidth = 3;
      rCtx.beginPath();
      rCtx.moveTo(bx - 2, y + 72);
      rCtx.lineTo(bx + 222, y + 72);
      rCtx.stroke();
      for (let bar = bx; bar < bx + 222; bar += 16) {
        rCtx.beginPath();
        rCtx.moveTo(bar, y + 72);
        rCtx.lineTo(bar, y + 86);
        rCtx.stroke();
      }
    }
  }
  const rBaseAo = rCtx.createLinearGradient(0, 448, 0, 512);
  rBaseAo.addColorStop(0, 'rgba(26,28,22,0)');
  rBaseAo.addColorStop(1, 'rgba(26,28,22,0.48)');
  rCtx.fillStyle = rBaseAo;
  rCtx.fillRect(0, 448, 512, 64);

  const buildingResidential = finalizeTex(rc, aniso, true, 1, 1);
  const buildingResidentialNormal = finalizeTex(heightCanvasToNormalCanvas(rh, 2.8), aniso, false, 1, 1);
  const buildingResidentialEmissive = finalizeTex(re, aniso, true, 1, 1);
  const buildingResidentialRough = finalizeTex(rr, aniso, false, 1, 1);

  // 6. Traditional Assamese House Facade (warm cream lime plaster, teak windows, brick plinth, night glow)
  const [ac, aCtx] = createCanvas(512, 512);
  const [ah, aHCtx] = createCanvas(512, 512);
  const [ae, aECtx] = createCanvas(512, 512);
  aCtx.fillStyle = '#eae0c8';
  aCtx.fillRect(0, 0, 512, 512);
  aHCtx.fillStyle = '#c4c4c4';
  aHCtx.fillRect(0, 0, 512, 512);
  aECtx.fillStyle = '#000000';
  aECtx.fillRect(0, 0, 512, 512);
  // Subtle brick plinth along bottom + monsoon moss tint
  aCtx.fillStyle = '#8b4e38';
  aCtx.fillRect(0, 412, 512, 100);
  for (let by = 416; by < 512; by += 18) {
    aCtx.fillStyle = 'rgba(0,0,0,0.18)';
    aCtx.fillRect(0, by, 512, 2);
  }
  const aMoss = aCtx.createLinearGradient(0, 456, 0, 512);
  aMoss.addColorStop(0, 'rgba(42,54,32,0)');
  aMoss.addColorStop(1, 'rgba(32,44,24,0.52)');
  aCtx.fillStyle = aMoss;
  aCtx.fillRect(0, 456, 512, 56);
  // Wooden framing beams (Assamese Ikra architecture nod)
  aCtx.fillStyle = '#4e3524';
  aCtx.fillRect(0, 200, 512, 14);
  for (let bx = 0; bx < 512; bx += 128) {
    aCtx.fillRect(bx, 0, 12, 412);
  }
  for (let row = 0; row < 2; row++) {
    const wy = row === 0 ? 52 : 254;
    for (let col = 0; col < 4; col++) {
      const wx = col * 128 + 34;
      aCtx.fillStyle = '#3d281c';
      aCtx.fillRect(wx, wy, 60, 88);
      aCtx.fillStyle = '#20323a';
      aCtx.fillRect(wx + 8, wy + 8, 44, 72);
      // Teak shutter louvers
      aCtx.fillStyle = '#6d4c33';
      aCtx.fillRect(wx - 10, wy + 4, 10, 80);
      aCtx.fillRect(wx + 60, wy + 4, 10, 80);
      aCtx.strokeStyle = '#6d4c33';
      aCtx.lineWidth = 4;
      aCtx.strokeRect(wx + 4, wy + 4, 52, 80);
      aHCtx.fillStyle = '#383838';
      aHCtx.fillRect(wx, wy, 60, 88);
      if ((row + col) % 2 === 0) {
        aECtx.fillStyle = '#ffc773';
        aECtx.fillRect(wx + 10, wy + 10, 40, 68);
      }
    }
  }
  const buildingAssamHouse = finalizeTex(ac, aniso, true, 1, 1);
  const buildingAssamHouseNormal = finalizeTex(heightCanvasToNormalCanvas(ah, 2.2), aniso, false, 1, 1);
  const buildingAssamHouseEmissive = finalizeTex(ae, aniso, true, 1, 1);

  // 7. Civic / Dispur Sandstone Secretariat Facade (512x512)
  const [vc, vCtx] = createCanvas(512, 512);
  const [vh, vHCtx] = createCanvas(512, 512);
  const [ve, vECtx] = createCanvas(512, 512);
  vCtx.fillStyle = '#d9ccb4';
  vCtx.fillRect(0, 0, 512, 512);
  vHCtx.fillStyle = '#c8c8c8';
  vHCtx.fillRect(0, 0, 512, 512);
  vECtx.fillStyle = '#000000';
  vECtx.fillRect(0, 0, 512, 512);
  for (let row = 0; row < 4; row++) {
    const y = row * 128;
    vCtx.fillStyle = '#995338';
    vCtx.fillRect(0, y, 512, 16);
    vHCtx.fillStyle = '#f8f8f8';
    vHCtx.fillRect(0, y, 512, 16);
    for (let col = 0; col < 4; col++) {
      const wx = col * 128 + 24;
      vCtx.fillStyle = '#20303b';
      vCtx.fillRect(wx, y + 32, 80, 74);
      vHCtx.fillStyle = '#303030';
      vHCtx.fillRect(wx, y + 32, 80, 74);
      vCtx.fillStyle = '#e4dac5';
      vCtx.fillRect(col * 128 + 4, y + 16, 16, 112);
      vHCtx.fillStyle = '#ffffff';
      vHCtx.fillRect(col * 128 + 4, y + 16, 16, 112);
      if ((row + col) % 3 !== 0) {
        vECtx.fillStyle = '#d9e6ff';
        vECtx.fillRect(wx + 6, y + 38, 68, 62);
      }
    }
  }
  const buildingCivic = finalizeTex(vc, aniso, true, 1, 1);
  const buildingCivicNormal = finalizeTex(heightCanvasToNormalCanvas(vh, 2.8), aniso, false, 1, 1);
  const buildingCivicEmissive = finalizeTex(ve, aniso, true, 1, 1);

  // 8. Corrugated CGI Tin Roof Texture (classic Assam weathered red/green/galvanized sheeting)
  const [rfC, rfCtx] = createCanvas(256, 256);
  const [rfH, rfHCtx] = createCanvas(256, 256);
  const rfRand = seededRand(321);
  for (let x = 0; x < 256; x++) {
    const wave = Math.sin((x / 16) * Math.PI * 2);
    const v = Math.floor(110 + wave * 34);
    rfCtx.fillStyle = `rgb(${v + 18},${Math.floor(v * 0.62)},${Math.floor(v * 0.5)})`;
    rfCtx.fillRect(x, 0, 1, 256);
    const hv = Math.floor(128 + wave * 110);
    rfHCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    rfHCtx.fillRect(x, 0, 1, 256);
  }
  for (let i = 0; i < 24; i++) {
    const rx = rfRand() * 256;
    rfCtx.fillStyle = i % 2 === 0 ? 'rgba(68,46,26,0.2)' : 'rgba(38,54,32,0.16)';
    rfCtx.fillRect(rx, 0, 6 + rfRand() * 14, 256);
  }
  const corrugatedRoof = finalizeTex(rfC, aniso, true, 2, 2);
  const corrugatedRoofNormal = finalizeTex(heightCanvasToNormalCanvas(rfH, 2.5), aniso, false, 2, 2);

  // 9. Brahmaputra River Ripple Normal Map
  const [wH, wHCtx] = createCanvas(256, 256);
  const wRand = seededRand(615);
  wHCtx.fillStyle = '#808080';
  wHCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const x = wRand() * 256;
    const y = wRand() * 256;
    const rw = 18 + wRand() * 38;
    const rh = 3 + wRand() * 6;
    const v = 90 + Math.floor(wRand() * 88);
    wHCtx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    wHCtx.beginPath();
    wHCtx.ellipse(x, y, rw, rh, 0, 0, Math.PI * 2);
    wHCtx.fill();
  }
  const waterNormal = finalizeTex(heightCanvasToNormalCanvas(wH, 2.2), aniso, false, 16, 10);

  // 10. Dashboard leather grain & tire tread normal maps
  const [dlC, dlCtx] = createCanvas(256, 256);
  dlCtx.fillStyle = '#1b1e22';
  dlCtx.fillRect(0, 0, 256, 256);
  const dlRand = seededRand(999);
  for (let i = 0; i < 5000; i++) {
    const v = 22 + Math.floor(dlRand() * 20);
    dlCtx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    dlCtx.fillRect(dlRand() * 256, dlRand() * 256, 2, 2);
  }
  const dashLeather = finalizeTex(dlC, aniso, true, 3, 3);

  const [ttH, ttHCtx] = createCanvas(128, 128);
  ttHCtx.fillStyle = '#a0a0a0';
  ttHCtx.fillRect(0, 0, 128, 128);
  ttHCtx.fillStyle = '#282828';
  for (let y = 0; y < 128; y += 16) {
    ttHCtx.fillRect(28, y, 8, 16);
    ttHCtx.fillRect(92, y, 8, 16);
    ttHCtx.fillRect(6, y + 3, 18, 4);
    ttHCtx.fillRect(104, y + 3, 18, 4);
    ttHCtx.fillRect(42, y + 7, 18, 5);
    ttHCtx.fillRect(68, y + 7, 18, 5);
  }
  const tireTreadNormal = finalizeTex(heightCanvasToNormalCanvas(ttH, 2.4), aniso, false, 1, 6);

  // 11. Contact shadow soft disc
  const [sC, sCtx] = createCanvas(128, 128);
  const sg = sCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  sg.addColorStop(0, 'rgba(0,0,0,0.68)');
  sg.addColorStop(0.52, 'rgba(0,0,0,0.34)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = sg;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTex(sC, 1, true, 1, 1, true);

  const treeLeafAlpha = buildTreeLeafClusterTexture();
  const palmFrondAlpha = buildPalmFrondTexture();
  const bambooAlpha = buildBambooTexture();
  const grassTuftAlpha = buildGrassTuftTexture();
  const bushAlpha = buildBushTexture();
  const asphaltWetPuddleRough = buildWetPuddleRoughnessTexture();
  const streetLightPool = buildStreetLightPoolTexture();
  const drainGrate = buildDrainGrateTexture();
  const gaugeClusterCar = buildGaugeClusterCar();
  const gaugeClusterBike = buildGaugeClusterBike();
  const infotainmentScreen = buildInfotainmentTexture();
  const shopSigns = ASSAM_SHOP_SIGNS.map((_, i) => createShopSignTexture(i));

  const pack: PbrTextureSet = {
    asphaltPrimary: pAsp.albedo,
    asphaltPrimaryRough: pAsp.rough,
    asphaltDualOneWay: dOwAsp.albedo,
    asphaltDualOneWayRough: dOwAsp.rough,
    asphaltDivided4Lane: d4Asp.albedo,
    asphaltDivided4LaneRough: d4Asp.rough,
    asphaltSecondary: sAsp.albedo,
    asphaltLocal: lAsp.albedo,
    asphaltNormal: pAsp.normal,
    asphaltWetPuddleRough,
    medianKerb,
    paverAlbedo,
    paverNormal,
    drainGrate,
    terrain,
    terrainNormal,
    buildingCommercial,
    buildingCommercialNormal,
    buildingCommercialEmissive,
    buildingCommercialRough,
    buildingResidential,
    buildingResidentialNormal,
    buildingResidentialEmissive,
    buildingResidentialRough,
    buildingAssamHouse,
    buildingAssamHouseNormal,
    buildingAssamHouseEmissive,
    buildingCivic,
    buildingCivicNormal,
    buildingCivicEmissive,
    corrugatedRoof,
    corrugatedRoofNormal,
    waterNormal,
    treeLeafAlpha,
    palmFrondAlpha,
    bambooAlpha,
    grassTuftAlpha,
    bushAlpha,
    dashLeather,
    gaugeClusterCar,
    gaugeClusterBike,
    infotainmentScreen,
    tireTreadNormal,
    contactShadow,
    streetLightPool,
    shopSigns,
    dispose: () => {
      [
        pack.asphaltPrimary, pack.asphaltPrimaryRough, pack.asphaltDualOneWay, pack.asphaltDualOneWayRough,
        pack.asphaltDivided4Lane, pack.asphaltDivided4LaneRough, pack.asphaltSecondary, pack.asphaltLocal,
        pack.asphaltNormal, pack.asphaltWetPuddleRough, pack.medianKerb, pack.paverAlbedo, pack.paverNormal,
        pack.drainGrate, pack.terrain, pack.terrainNormal,
        pack.buildingCommercial, pack.buildingCommercialNormal, pack.buildingCommercialEmissive,
        pack.buildingCommercialRough, pack.buildingResidential, pack.buildingResidentialNormal,
        pack.buildingResidentialEmissive, pack.buildingResidentialRough,
        pack.buildingAssamHouse, pack.buildingAssamHouseNormal, pack.buildingAssamHouseEmissive,
        pack.buildingCivic, pack.buildingCivicNormal, pack.buildingCivicEmissive,
        pack.corrugatedRoof, pack.corrugatedRoofNormal,
        pack.waterNormal, pack.treeLeafAlpha, pack.palmFrondAlpha, pack.bambooAlpha,
        pack.grassTuftAlpha, pack.bushAlpha,
        pack.dashLeather, pack.gaugeClusterCar, pack.gaugeClusterBike, pack.infotainmentScreen,
        pack.tireTreadNormal, pack.contactShadow, pack.streetLightPool, ...pack.shopSigns,
      ].forEach((t) => t.dispose());
    },
  };
  return pack;
}

function ctxFillRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillRect(x, y, w, h);
}
