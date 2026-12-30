import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  isColor: boolean,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTexturePack {
  asphaltPrimary: THREE.CanvasTexture;
  asphaltSecondary: THREE.CanvasTexture;
  asphaltLocal: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  terrain: THREE.CanvasTexture;
  buildingCommercial: THREE.CanvasTexture;
  buildingCommercialEmissive: THREE.CanvasTexture;
  buildingResidential: THREE.CanvasTexture;
  buildingCivic: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

export function createRoadSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 160);
  // Indian NH/PWD green highway sign board
  ctx.fillStyle = '#0e5c3b';
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#f4f2eb';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 140);

  ctx.fillStyle = '#f8f6f0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 46px "DM Sans", sans-serif';
  ctx.fillText(title.toUpperCase(), 256, 62);

  ctx.fillStyle = '#e8c266';
  ctx.font = '600 26px "DM Sans", sans-serif';
  ctx.fillText(subtitle, 256, 114);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createLicensePlateTexture(text = 'AS 01 GR 2026'): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(256, 64);
  ctx.fillStyle = '#f3f1eb';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#1b4f9c';
  ctx.fillRect(0, 0, 28, 64);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('IND', 2, 42);
  ctx.strokeStyle = '#202428';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = '#181c20';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 142, 34);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProceduralTextures(maxAniso: number): ProceduralTexturePack {
  const aniso = Math.min(8, Math.max(1, maxAniso));

  // 1. Primary multi-lane Indian arterial asphalt (double yellow center + white lane dashes + shoulder)
  const makeAsphalt = (mode: 'primary' | 'secondary' | 'local') => {
    const [canvas, ctx] = createCanvas(512, 512);
    ctx.fillStyle = mode === 'primary' ? '#2c3035' : mode === 'secondary' ? '#32363b' : '#3a3d40';
    ctx.fillRect(0, 0, 512, 512);

    // Subtle longitudinal tire tracks
    ctx.fillStyle = 'rgba(18, 20, 22, 0.24)';
    ctx.fillRect(92, 0, 48, 512);
    ctx.fillRect(372, 0, 48, 512);
    if (mode === 'primary') {
      ctx.fillRect(175, 0, 36, 512);
      ctx.fillRect(302, 0, 36, 512);
    }

    // Aggregate asphalt grain noise
    let seed = mode === 'primary' ? 11 : mode === 'secondary' ? 23 : 37;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 6500; i++) {
      const x = rand() * 512;
      const y = rand() * 512;
      const v = 34 + Math.floor(rand() * 34);
      ctx.fillStyle = `rgba(${v},${v + 1},${v + 2},0.35)`;
      ctx.fillRect(x, y, 2 + rand() * 2, 2 + rand() * 2);
    }

    // Edge kerb shoulder lines
    ctx.fillStyle = mode === 'primary' ? 'rgba(232,226,208,0.82)' : 'rgba(218,214,202,0.58)';
    ctx.fillRect(18, 0, 9, 512);
    ctx.fillRect(485, 0, 9, 512);

    if (mode === 'primary') {
      // Double yellow center line
      ctx.fillStyle = '#d9a432';
      ctx.fillRect(246, 0, 7, 512);
      ctx.fillRect(259, 0, 7, 512);
      // Dashed white lane dividers
      ctx.fillStyle = 'rgba(240,238,230,0.82)';
      for (let y = 16; y < 512; y += 96) {
        ctx.fillRect(132, y, 6, 48);
        ctx.fillRect(374, y, 6, 48);
      }
      // Subtle yellow-black curb edge strips
      for (let y = 0; y < 512; y += 64) {
        ctx.fillStyle = (y / 64) % 2 === 0 ? '#cf9e2e' : '#24272a';
        ctx.fillRect(0, y, 10, 64);
        ctx.fillRect(502, y, 10, 64);
      }
    } else if (mode === 'secondary') {
      ctx.fillStyle = 'rgba(242,238,225,0.8)';
      for (let y = 24; y < 512; y += 96) {
        ctx.fillRect(252, y, 8, 52);
      }
    } else {
      ctx.fillStyle = 'rgba(215,212,202,0.36)';
      for (let y = 40; y < 512; y += 128) {
        ctx.fillRect(253, y, 5, 42);
      }
    }

    return finalizeTexture(canvas, aniso, true, 1, 1);
  };

  // Asphalt micro-relief bump map (linear)
  const [bumpCanvas, bCtx] = createCanvas(256, 256);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 95 + Math.floor(Math.random() * 70);
    bCtx.fillStyle = `rgb(${v},${v},${v})`;
    bCtx.fillRect(x, y, 2, 2);
  }
  const asphaltBump = finalizeTexture(bumpCanvas, aniso, false, 2, 2);

  // Lush Assam tropical ground terrain
  const [tCanvas, tCtx] = createCanvas(512, 512);
  tCtx.fillStyle = '#475c3c';
  tCtx.fillRect(0, 0, 512, 512);
  let tSeed = 91;
  const tRand = () => {
    tSeed = (tSeed * 16807) % 2147483647;
    return (tSeed - 1) / 2147483646;
  };
  for (let i = 0; i < 240; i++) {
    const rx = tRand() * 512;
    const ry = tRand() * 512;
    const rad = 18 + tRand() * 48;
    const g = 78 + Math.floor(tRand() * 34);
    const r = 60 + Math.floor(tRand() * 28);
    const b = 46 + Math.floor(tRand() * 20);
    const grad = tCtx.createRadialGradient(rx, ry, 2, rx, ry, rad);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.34)`);
    grad.addColorStop(1, 'rgba(65,86,54,0)');
    tCtx.fillStyle = grad;
    tCtx.beginPath();
    tCtx.arc(rx, ry, rad, 0, Math.PI * 2);
    tCtx.fill();
  }
  // Subtle dry red-earth Assam soil speckles
  for (let i = 0; i < 900; i++) {
    tCtx.fillStyle = tRand() > 0.5 ? 'rgba(98,82,58,0.18)' : 'rgba(56,78,44,0.22)';
    tCtx.fillRect(tRand() * 512, tRand() * 512, 5, 5);
  }
  const terrain = finalizeTexture(tCanvas, aniso, true, 180, 180);

  // Guwahati Commercial Building Facade (shopfronts, shutters, balconies, night windows)
  const [cCanvas, cCtx] = createCanvas(256, 256);
  const [ceCanvas, ceCtx] = createCanvas(256, 256);
  cCtx.fillStyle = '#d4cbb8';
  cCtx.fillRect(0, 0, 256, 256);
  ceCtx.fillStyle = '#000000';
  ceCtx.fillRect(0, 0, 256, 256);

  // Horizontal concrete slab floor bands
  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    cCtx.fillStyle = 'rgba(72, 68, 60, 0.28)';
    cCtx.fillRect(0, y, 256, 5);
    if (row === 3) {
      // Ground floor rolling shutters & shop signage strip
      cCtx.fillStyle = '#2c5d4c';
      cCtx.fillRect(0, y + 6, 126, 14);
      cCtx.fillStyle = '#a8472f';
      cCtx.fillRect(130, y + 6, 126, 14);
      for (let col = 0; col < 4; col++) {
        cCtx.fillStyle = col % 2 === 0 ? '#4d5962' : '#3a4248';
        cCtx.fillRect(col * 64 + 8, y + 24, 48, 38);
        cCtx.strokeStyle = 'rgba(255,255,255,0.12)';
        cCtx.lineWidth = 1;
        for (let sy = y + 28; sy < y + 60; sy += 6) {
          cCtx.beginPath();
          cCtx.moveTo(col * 64 + 10, sy);
          cCtx.lineTo(col * 64 + 54, sy);
          cCtx.stroke();
        }
        if (col === 1 || col === 2) {
          ceCtx.fillStyle = '#d49a4c';
          ceCtx.fillRect(col * 64 + 12, y + 28, 40, 26);
        }
      }
    } else {
      for (let col = 0; col < 4; col++) {
        const wx = col * 64 + 12;
        const wy = y + 14;
        cCtx.fillStyle = '#283640';
        cCtx.fillRect(wx, wy, 40, 32);
        cCtx.fillStyle = 'rgba(135,172,190,0.34)';
        cCtx.fillRect(wx + 3, wy + 3, 16, 26);
        cCtx.fillStyle = '#b4ab99';
        cCtx.fillRect(wx - 3, wy + 32, 46, 5);
        if ((row * 5 + col * 3) % 3 !== 0) {
          ceCtx.fillStyle = (row + col) % 2 === 0 ? '#ffcf86' : '#c6dcff';
          ceCtx.fillRect(wx + 3, wy + 3, 34, 26);
        }
      }
    }
  }
  const buildingCommercial = finalizeTexture(cCanvas, aniso, true, 1, 1);
  const buildingCommercialEmissive = finalizeTexture(ceCanvas, aniso, true, 1, 1);

  // Residential concrete apartment facade
  const [rCanvas, rCtx] = createCanvas(256, 256);
  rCtx.fillStyle = '#dcd4c6';
  rCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    rCtx.fillStyle = '#b9b09f';
    rCtx.fillRect(0, y + 48, 256, 12);
    for (let col = 0; col < 4; col++) {
      const x = col * 64 + 14;
      rCtx.fillStyle = '#33424a';
      rCtx.fillRect(x, y + 14, 34, 28);
      rCtx.strokeStyle = '#ece6da';
      rCtx.lineWidth = 2;
      rCtx.strokeRect(x, y + 14, 34, 28);
    }
  }
  const buildingResidential = finalizeTexture(rCanvas, aniso, true, 1, 1);

  // Civic / Dispur Secretariat-inspired sandstone concrete facade
  const [vCanvas, vCtx] = createCanvas(256, 256);
  vCtx.fillStyle = '#d8d0c0';
  vCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 4; row++) {
    const y = row * 64;
    vCtx.fillStyle = '#996444';
    vCtx.fillRect(0, y, 256, 6);
    for (let col = 0; col < 4; col++) {
      vCtx.fillStyle = '#26343d';
      vCtx.fillRect(col * 64 + 12, y + 14, 40, 36);
      vCtx.fillStyle = '#d2c9b6';
      vCtx.fillRect(col * 64 + 2, y + 6, 8, 58);
    }
  }
  const buildingCivic = finalizeTexture(vCanvas, aniso, true, 1, 1);

  // Radial soft contact shadow disc
  const [sCanvas, sCtx] = createCanvas(128, 128);
  const sGrad = sCtx.createRadialGradient(64, 64, 12, 64, 64, 62);
  sGrad.addColorStop(0, 'rgba(0,0,0,0.58)');
  sGrad.addColorStop(0.55, 'rgba(0,0,0,0.28)');
  sGrad.addColorStop(1, 'rgba(0,0,0,0)');
  sCtx.fillStyle = sGrad;
  sCtx.fillRect(0, 0, 128, 128);
  const contactShadow = finalizeTexture(sCanvas, 1, true, 1, 1);
  contactShadow.wrapS = THREE.ClampToEdgeWrapping;
  contactShadow.wrapT = THREE.ClampToEdgeWrapping;

  const pack: ProceduralTexturePack = {
    asphaltPrimary: makeAsphalt('primary'),
    asphaltSecondary: makeAsphalt('secondary'),
    asphaltLocal: makeAsphalt('local'),
    asphaltBump,
    terrain,
    buildingCommercial,
    buildingCommercialEmissive,
    buildingResidential,
    buildingCivic,
    contactShadow,
    dispose: () => {
      pack.asphaltPrimary.dispose();
      pack.asphaltSecondary.dispose();
      pack.asphaltLocal.dispose();
      pack.asphaltBump.dispose();
      pack.terrain.dispose();
      pack.buildingCommercial.dispose();
      pack.buildingCommercialEmissive.dispose();
      pack.buildingResidential.dispose();
      pack.buildingCivic.dispose();
      pack.contactShadow.dispose();
    },
  };

  return pack;
}
