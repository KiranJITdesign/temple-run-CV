import * as THREE from 'three';

function createCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface TempleTextures {
  stoneFloor: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  stoneSide: THREE.CanvasTexture;
  mossStone: THREE.CanvasTexture;
  woodPlank: THREE.CanvasTexture;
  lotusBud: THREE.CanvasTexture;
  elephantBlanket: THREE.CanvasTexture;
  pondWater: THREE.CanvasTexture;
  turnChevronLeft: THREE.CanvasTexture;
  turnChevronRight: THREE.CanvasTexture;
  turnChevronBoth: THREE.CanvasTexture;
  foliage: THREE.CanvasTexture;
  skyBackdrop: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(tex: THREE.CanvasTexture, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createTempleTextures(): TempleTextures {
  const rand = seededRand(4242);

  // 1. Cream-ivory weathered temple flagstones with deep emerald moss seams (matching reference!)
  const [floorCanvas, fCtx] = createCanvas(512);
  const [bumpCanvas, bCtx] = createCanvas(512);

  // Deep mossy base grout
  fCtx.fillStyle = '#3f6928';
  fCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, 512, 512);

  // Center large cream slabs (authentic to reference path!)
  const slabRows = 3;
  const slabH = 512 / slabRows;
  for (let r = 0; r < slabRows; r++) {
    const y = r * slabH;
    // Left & right cobblestone border tiles
    for (const side of [0, 1]) {
      const bx = side === 0 ? 8 : 424;
      const bw = 78;
      for (let sub = 0; sub < 2; sub++) {
        const sy = y + sub * (slabH * 0.5) + 5;
        const sh = slabH * 0.5 - 10;
        const shade = 0.86 + rand() * 0.2;
        fCtx.fillStyle = `rgb(${Math.round(166 * shade)},${Math.round(176 * shade)},${Math.round(126 * shade)})`;
        fCtx.beginPath();
        fCtx.roundRect(bx, sy, bw, sh, 10);
        fCtx.fill();
        fCtx.strokeStyle = 'rgba(54, 88, 30, 0.55)';
        fCtx.lineWidth = 4;
        fCtx.stroke();
        bCtx.fillStyle = '#d4d4d4';
        bCtx.beginPath();
        bCtx.roundRect(bx, sy, bw, sh, 10);
        bCtx.fill();
      }
    }

    // Center wide cream limestone slab
    const cx = 96;
    const cw = 320;
    const grad = fCtx.createLinearGradient(cx, y, cx + cw, y + slabH);
    const v = 0.92 + rand() * 0.12;
    grad.addColorStop(0, `rgb(${Math.round(218 * v)},${Math.round(215 * v)},${Math.round(182 * v)})`);
    grad.addColorStop(0.5, `rgb(${Math.round(202 * v)},${Math.round(204 * v)},${Math.round(165 * v)})`);
    grad.addColorStop(1, `rgb(${Math.round(176 * v)},${Math.round(188 * v)},${Math.round(138 * v)})`);
    fCtx.fillStyle = grad;
    fCtx.beginPath();
    fCtx.roundRect(cx, y + 6, cw, slabH - 12, 16);
    fCtx.fill();

    // Inner pale highlight bevel
    fCtx.strokeStyle = 'rgba(255, 253, 232, 0.42)';
    fCtx.lineWidth = 4;
    fCtx.beginPath();
    fCtx.roundRect(cx + 8, y + 14, cw - 16, slabH - 28, 12);
    fCtx.stroke();

    // Moss creep softly around slab edges
    for (let i = 0; i < 16; i++) {
      const edgeSide = i % 2 === 0 ? cx + rand() * 34 : cx + cw - rand() * 34;
      const ey = y + 8 + rand() * (slabH - 16);
      const rad = 10 + rand() * 22;
      const mg = fCtx.createRadialGradient(edgeSide, ey, 2, edgeSide, ey, rad);
      mg.addColorStop(0, 'rgba(66, 118, 38, 0.78)');
      mg.addColorStop(1, 'rgba(66, 118, 38, 0)');
      fCtx.fillStyle = mg;
      fCtx.beginPath();
      fCtx.arc(edgeSide, ey, rad, 0, Math.PI * 2);
      fCtx.fill();
    }

    bCtx.fillStyle = '#e5e5e5';
    bCtx.beginPath();
    bCtx.roundRect(cx, y + 6, cw, slabH - 12, 16);
    bCtx.fill();
  }

  // Natural hairline stone weathering & specks
  for (let i = 0; i < 1400; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const sz = 1 + rand() * 3.5;
    fCtx.fillStyle = rand() > 0.4 ? 'rgba(64, 82, 42, 0.14)' : 'rgba(255, 252, 230, 0.16)';
    fCtx.fillRect(px, py, sz, sz);
    bCtx.fillStyle = rand() > 0.5 ? 'rgba(55,55,55,0.2)' : 'rgba(245,245,245,0.18)';
    bCtx.fillRect(px, py, sz, sz);
  }

  const stoneFloor = configureTexture(new THREE.CanvasTexture(floorCanvas), 1, 1);
  const stoneBump = new THREE.CanvasTexture(bumpCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;

  // 2. Carved dark temple cliffside & stepped molding stone
  const [sideCanvas, sCtx] = createCanvas(256);
  sCtx.fillStyle = '#6c735a';
  sCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 6; r++) {
    const y = r * 42;
    for (let c = 0; c < 4; c++) {
      const x = c * 64 + (r % 2 === 0 ? 0 : 18);
      const sh = 0.8 + rand() * 0.28;
      sCtx.fillStyle = `rgb(${Math.round(134 * sh)},${Math.round(138 * sh)},${Math.round(108 * sh)})`;
      sCtx.fillRect(x + 2, y + 2, 60, 38);
      sCtx.strokeStyle = 'rgba(48, 62, 34, 0.45)';
      sCtx.lineWidth = 2;
      sCtx.strokeRect(x + 8, y + 8, 48, 26);
    }
  }
  for (let i = 0; i < 320; i++) {
    sCtx.fillStyle = rand() > 0.45 ? 'rgba(54, 96, 36, 0.28)' : 'rgba(32, 30, 22, 0.2)';
    sCtx.fillRect(rand() * 256, rand() * 256, 3 + rand() * 7, 3 + rand() * 7);
  }
  const stoneSide = configureTexture(new THREE.CanvasTexture(sideCanvas), 1, 1);

  // 3. Mossy carved temple pillar stone with red/purple/gold band accent
  const [mossCanvas, mCtx] = createCanvas(256);
  mCtx.fillStyle = '#8b8a72';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    mCtx.fillStyle = 'rgba(36, 42, 28, 0.32)';
    mCtx.fillRect(0, y, 256, 4);
    mCtx.strokeStyle = 'rgba(232, 224, 186, 0.24)';
    mCtx.lineWidth = 2;
    mCtx.strokeRect(10, y + 7, 236, 18);
  }
  // Ornate ancient band trim (crimson & indigo motif from reference!)
  mCtx.fillStyle = '#6c2d2c';
  mCtx.fillRect(0, 198, 256, 14);
  mCtx.fillStyle = '#3b4a7a';
  mCtx.fillRect(0, 214, 256, 18);
  for (let x = 16; x < 256; x += 32) {
    mCtx.fillStyle = '#d4a656';
    mCtx.beginPath();
    mCtx.arc(x, 223, 5, 0, Math.PI * 2);
    mCtx.fill();
  }
  for (let i = 0; i < 24; i++) {
    const mx = rand() * 256;
    const my = rand() * 256;
    const g = mCtx.createRadialGradient(mx, my, 2, mx, my, 24);
    g.addColorStop(0, 'rgba(66, 114, 42, 0.58)');
    g.addColorStop(1, 'rgba(66, 114, 42, 0)');
    mCtx.fillStyle = g;
    mCtx.beginPath();
    mCtx.arc(mx, my, 24, 0, Math.PI * 2);
    mCtx.fill();
  }
  const mossStone = configureTexture(new THREE.CanvasTexture(mossCanvas), 1, 1);

  // 4. Sculpted Lotus-Bud Finial Petal Texture (iconic motif from reference!)
  const [lotusCanvas, lCtx] = createCanvas(256);
  lCtx.fillStyle = '#c8caab';
  lCtx.fillRect(0, 0, 256, 256);
  lCtx.strokeStyle = '#6a754c';
  lCtx.lineWidth = 4;
  for (let row = 0; row < 4; row++) {
    const count = 6;
    const y = 36 + row * 56;
    for (let i = 0; i < count; i++) {
      const x = (i / count) * 256 + (row % 2 === 0 ? 0 : 21);
      lCtx.fillStyle = row % 2 === 0 ? '#d8d9bc' : '#b7bf95';
      lCtx.beginPath();
      lCtx.ellipse(x, y, 22, 30, 0, 0, Math.PI * 2);
      lCtx.fill();
      lCtx.stroke();
      lCtx.strokeStyle = 'rgba(72, 92, 42, 0.45)';
      lCtx.beginPath();
      lCtx.ellipse(x, y, 11, 17, 0, 0, Math.PI * 2);
      lCtx.stroke();
      lCtx.strokeStyle = '#6a754c';
    }
  }
  const lotusBud = configureTexture(new THREE.CanvasTexture(lotusCanvas), 1, 1);

  // 5. Royal Ornate Elephant Saddle Blanket (terracotta, indigo, purple & gold swirls!)
  const [blanketCanvas, bkCtx] = createCanvas(256);
  bkCtx.fillStyle = '#73342c';
  bkCtx.fillRect(0, 0, 256, 256);
  // Purple border trim
  bkCtx.strokeStyle = '#5f3b6e';
  bkCtx.lineWidth = 24;
  bkCtx.strokeRect(12, 12, 232, 232);
  bkCtx.strokeStyle = '#d49d46';
  bkCtx.lineWidth = 6;
  bkCtx.strokeRect(24, 24, 208, 208);
  // Swirling paisley medallions
  for (let y = 64; y < 220; y += 64) {
    for (let x = 64; x < 220; x += 64) {
      bkCtx.fillStyle = '#3b6d8f';
      bkCtx.beginPath();
      bkCtx.arc(x, y, 22, 0, Math.PI * 2);
      bkCtx.fill();
      bkCtx.strokeStyle = '#f0c05a';
      bkCtx.lineWidth = 3;
      bkCtx.beginPath();
      bkCtx.arc(x, y, 14, 0, Math.PI * 1.5);
      bkCtx.stroke();
      bkCtx.fillStyle = '#c47b35';
      bkCtx.beginPath();
      bkCtx.arc(x, y, 6, 0, Math.PI * 2);
      bkCtx.fill();
    }
  }
  const elephantBlanket = configureTexture(new THREE.CanvasTexture(blanketCanvas), 1, 1);

  // 6. Sunlit Rippled Lagoon Pond Water
  const [waterCanvas, wtCtx] = createCanvas(512);
  const wg = wtCtx.createLinearGradient(0, 0, 512, 512);
  wg.addColorStop(0, '#5a8f88');
  wg.addColorStop(0.5, '#9ed0cb');
  wg.addColorStop(1, '#3b6959');
  wtCtx.fillStyle = wg;
  wtCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 90; i++) {
    const rx = rand() * 512;
    const ry = rand() * 512;
    wtCtx.fillStyle = rand() > 0.35 ? 'rgba(235, 255, 248, 0.25)' : 'rgba(38, 72, 60, 0.2)';
    wtCtx.beginPath();
    wtCtx.ellipse(rx, ry, 28 + rand() * 44, 4 + rand() * 8, 0, 0, Math.PI * 2);
    wtCtx.fill();
  }
  const pondWater = configureTexture(new THREE.CanvasTexture(waterCanvas), 12, 12);

  // 7. Wood bridge planks
  const [woodCanvas, wCtx] = createCanvas(256);
  wCtx.fillStyle = '#4e3522';
  wCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 6; p++) {
    const y = p * 42;
    const sh = 0.8 + rand() * 0.32;
    wCtx.fillStyle = `rgb(${Math.round(122 * sh)},${Math.round(82 * sh)},${Math.round(48 * sh)})`;
    wCtx.fillRect(4, y + 3, 248, 36);
    for (let g = 0; g < 12; g++) {
      wCtx.fillStyle = rand() > 0.5 ? 'rgba(48,28,14,0.28)' : 'rgba(186,142,92,0.18)';
      wCtx.fillRect(4, y + 4 + rand() * 32, 248, 1.5);
    }
  }
  const woodPlank = configureTexture(new THREE.CanvasTexture(woodCanvas), 1, 1);

  // 8. Ornate Carved Infinity/Spiral Knot Turn Plaza (direct homage to reference!)
  function makeChevron(kind: 'left' | 'right' | 'both'): THREE.CanvasTexture {
    const [c, ctx] = createCanvas(512);
    ctx.drawImage(floorCanvas, 0, 0);

    // Carved center figure-eight stone knot
    ctx.save();
    ctx.translate(256, 256);
    ctx.strokeStyle = '#536434';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.ellipse(-68, 0, 74, 42, 0, 0, Math.PI * 2);
    ctx.ellipse(68, 0, 74, 42, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 250, 224, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-68, 0, 62, 30, 0, 0, Math.PI * 2);
    ctx.ellipse(68, 0, 62, 30, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Subtle glowing gold directional chevrons for gameplay readability
    const drawArrow = (dir: -1 | 1, offsetY: number) => {
      ctx.save();
      ctx.translate(256, 256 + offsetY);
      ctx.scale(dir, 1);
      ctx.fillStyle = 'rgba(255, 206, 68, 0.92)';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(-105, -22);
      ctx.lineTo(28, -22);
      ctx.lineTo(28, -58);
      ctx.lineTo(126, 0);
      ctx.lineTo(28, 58);
      ctx.lineTo(28, 22);
      ctx.lineTo(-105, 22);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    if (kind === 'left') drawArrow(-1, 0);
    else if (kind === 'right') drawArrow(1, 0);
    else {
      drawArrow(-1, -72);
      drawArrow(1, 72);
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  const turnChevronLeft = makeChevron('left');
  const turnChevronRight = makeChevron('right');
  const turnChevronBoth = makeChevron('both');

  // 9. Rich lush sunlit jungle leaf texture
  const [folCanvas, flCtx] = createCanvas(128);
  flCtx.fillStyle = '#2d5c1e';
  flCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 95; i++) {
    flCtx.fillStyle = rand() > 0.4 ? 'rgba(92, 152, 46, 0.72)' : 'rgba(34, 78, 22, 0.6)';
    flCtx.beginPath();
    flCtx.ellipse(rand() * 128, rand() * 128, 9 + rand() * 18, 4 + rand() * 9, rand() * Math.PI, 0, Math.PI * 2);
    flCtx.fill();
  }
  const foliage = configureTexture(new THREE.CanvasTexture(folCanvas), 1, 1);

  // 10. Sunlit Golden-Green Jungle Canopy Sky (streaming amber sun shafts!)
  const [skyCanvas, skCtx] = createCanvas(512);
  const grad = skCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#2e4a22');
  grad.addColorStop(0.28, '#5a7838');
  grad.addColorStop(0.52, '#c8c46a');
  grad.addColorStop(0.68, '#f8e69a');
  grad.addColorStop(0.84, '#9ab268');
  grad.addColorStop(1.0, '#3f5732');
  skCtx.fillStyle = grad;
  skCtx.fillRect(0, 0, 512, 512);

  // Diagonal golden sunbeam shafts filtering through the canopy!
  for (let i = 0; i < 8; i++) {
    const bx = 40 + i * 62;
    const beam = skCtx.createLinearGradient(bx, 0, bx + 90, 420);
    beam.addColorStop(0, 'rgba(255, 248, 196, 0.32)');
    beam.addColorStop(0.6, 'rgba(255, 238, 165, 0.14)');
    beam.addColorStop(1, 'rgba(255, 238, 165, 0)');
    skCtx.fillStyle = beam;
    skCtx.beginPath();
    skCtx.moveTo(bx, 0);
    skCtx.lineTo(bx + 42, 0);
    skCtx.lineTo(bx + 150, 440);
    skCtx.lineTo(bx + 70, 440);
    skCtx.closePath();
    skCtx.fill();
  }

  const skyBackdrop = new THREE.CanvasTexture(skyCanvas);
  skyBackdrop.colorSpace = THREE.SRGBColorSpace;
  skyBackdrop.needsUpdate = true;

  const all = [
    stoneFloor,
    stoneBump,
    stoneSide,
    mossStone,
    woodPlank,
    lotusBud,
    elephantBlanket,
    pondWater,
    turnChevronLeft,
    turnChevronRight,
    turnChevronBoth,
    foliage,
    skyBackdrop,
  ];

  return {
    stoneFloor,
    stoneBump,
    stoneSide,
    mossStone,
    woodPlank,
    lotusBud,
    elephantBlanket,
    pondWater,
    turnChevronLeft,
    turnChevronRight,
    turnChevronBoth,
    foliage,
    skyBackdrop,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
