import * as THREE from 'three';

function createCanvas(size = 256): [HTMLCanvasElement, CanvasRenderingContext2D] {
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
  const rand = seededRand(1337);

  // 1. Carved ancient sandstone temple floor
  const [floorCanvas, fCtx] = createCanvas(512);
  const [bumpCanvas, bCtx] = createCanvas(512);
  fCtx.fillStyle = '#a89270';
  fCtx.fillRect(0, 0, 512, 512);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, 512, 512);

  // Stone block grid
  const rows = 4;
  const rowH = 512 / rows;
  for (let r = 0; r < rows; r++) {
    const cols = r % 2 === 0 ? 3 : 4;
    const offset = r % 2 === 0 ? 0 : 48;
    const colW = 512 / cols;
    for (let c = -1; c <= cols; c++) {
      const x = c * colW + offset;
      const y = r * rowH;
      const shade = 0.85 + rand() * 0.25;
      const R = Math.min(255, Math.round(176 * shade));
      const G = Math.min(255, Math.round(151 * shade));
      const B = Math.min(255, Math.round(112 * shade));
      fCtx.fillStyle = `rgb(${R},${G},${B})`;
      fCtx.fillRect(x + 4, y + 4, colW - 8, rowH - 8);

      // Subtle bevel highlight
      fCtx.fillStyle = `rgba(255, 240, 210, 0.16)`;
      fCtx.fillRect(x + 4, y + 4, colW - 8, 6);
      fCtx.fillStyle = `rgba(55, 42, 26, 0.26)`;
      fCtx.fillRect(x + 4, y + rowH - 10, colW - 8, 6);

      // Carved inner trim
      fCtx.strokeStyle = 'rgba(72, 56, 36, 0.22)';
      fCtx.lineWidth = 2;
      fCtx.strokeRect(x + 14, y + 14, colW - 28, rowH - 28);

      // Bump block
      const bv = Math.round(155 + rand() * 70);
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x + 5, y + 5, colW - 10, rowH - 10);
    }
  }

  // Grit & weathering
  for (let i = 0; i < 1600; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const sz = 1 + rand() * 3.5;
    const dark = rand() > 0.45;
    fCtx.fillStyle = dark ? 'rgba(62,48,30,0.14)' : 'rgba(240,224,185,0.12)';
    fCtx.fillRect(px, py, sz, sz);
    bCtx.fillStyle = dark ? 'rgba(40,40,40,0.22)' : 'rgba(220,220,220,0.18)';
    bCtx.fillRect(px, py, sz, sz);
  }

  // Moss patches in seams
  for (let i = 0; i < 28; i++) {
    const mx = rand() * 512;
    const my = Math.floor(rand() * rows) * rowH + (rand() - 0.5) * 14;
    const rad = 10 + rand() * 24;
    const grad = fCtx.createRadialGradient(mx, my, 2, mx, my, rad);
    grad.addColorStop(0, 'rgba(68, 108, 48, 0.72)');
    grad.addColorStop(1, 'rgba(68, 108, 48, 0)');
    fCtx.fillStyle = grad;
    fCtx.beginPath();
    fCtx.arc(mx, my, rad, 0, Math.PI * 2);
    fCtx.fill();
  }

  const stoneFloor = configureTexture(new THREE.CanvasTexture(floorCanvas), 1, 1);
  const stoneBump = new THREE.CanvasTexture(bumpCanvas);
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;

  // 2. Temple cliffside / curb carved stone
  const [sideCanvas, sCtx] = createCanvas(256);
  sCtx.fillStyle = '#6f5c44';
  sCtx.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 4; c++) {
      const x = c * 64 + (r % 2 === 0 ? 0 : 20);
      const y = r * 42;
      const sh = 0.78 + rand() * 0.32;
      sCtx.fillStyle = `rgb(${Math.round(122 * sh)},${Math.round(101 * sh)},${Math.round(74 * sh)})`;
      sCtx.fillRect(x + 2, y + 2, 60, 38);
      // Aztec step motif every other brick
      if ((r + c) % 3 === 0) {
        sCtx.strokeStyle = 'rgba(218, 178, 92, 0.25)';
        sCtx.lineWidth = 2;
        sCtx.strokeRect(x + 12, y + 10, 40, 22);
      }
    }
  }
  for (let i = 0; i < 400; i++) {
    sCtx.fillStyle = rand() > 0.5 ? 'rgba(54,88,39,0.2)' : 'rgba(30,22,14,0.18)';
    sCtx.fillRect(rand() * 256, rand() * 256, 3 + rand() * 6, 3 + rand() * 6);
  }
  const stoneSide = configureTexture(new THREE.CanvasTexture(sideCanvas), 1, 1);

  // 3. Mossy pillar stone
  const [mossCanvas, mCtx] = createCanvas(256);
  mCtx.fillStyle = '#8b7a5e';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    mCtx.fillStyle = 'rgba(42,32,20,0.25)';
    mCtx.fillRect(0, y, 256, 4);
    mCtx.strokeStyle = 'rgba(220,185,112,0.18)';
    mCtx.lineWidth = 2;
    mCtx.strokeRect(12, y + 8, 232, 16);
  }
  for (let i = 0; i < 32; i++) {
    const mx = rand() * 256;
    const my = rand() * 256;
    const g = mCtx.createRadialGradient(mx, my, 2, mx, my, 22 + rand() * 18);
    g.addColorStop(0, 'rgba(65,112,48,0.65)');
    g.addColorStop(1, 'rgba(65,112,48,0)');
    mCtx.fillStyle = g;
    mCtx.beginPath();
    mCtx.arc(mx, my, 40, 0, Math.PI * 2);
    mCtx.fill();
  }
  const mossStone = configureTexture(new THREE.CanvasTexture(mossCanvas), 1, 1);

  // 4. Crumbling rope-bridge wood planks
  const [woodCanvas, wCtx] = createCanvas(256);
  wCtx.fillStyle = '#4e3522';
  wCtx.fillRect(0, 0, 256, 256);
  for (let p = 0; p < 6; p++) {
    const y = p * 42;
    const sh = 0.8 + rand() * 0.35;
    wCtx.fillStyle = `rgb(${Math.round(118 * sh)},${Math.round(78 * sh)},${Math.round(46 * sh)})`;
    wCtx.fillRect(4, y + 3, 248, 36);
    // Grain streaks
    for (let g = 0; g < 14; g++) {
      wCtx.fillStyle = rand() > 0.5 ? 'rgba(52,30,16,0.28)' : 'rgba(182,135,88,0.18)';
      wCtx.fillRect(4, y + 4 + rand() * 32, 248, 1.5);
    }
    // Iron nail heads
    wCtx.fillStyle = '#2d2420';
    wCtx.beginPath();
    wCtx.arc(20, y + 21, 3.5, 0, Math.PI * 2);
    wCtx.arc(236, y + 21, 3.5, 0, Math.PI * 2);
    wCtx.fill();
  }
  const woodPlank = configureTexture(new THREE.CanvasTexture(woodCanvas), 1, 1);

  // 5. Turn junction glowing golden chevron floor textures
  function makeChevron(kind: 'left' | 'right' | 'both'): THREE.CanvasTexture {
    const [c, ctx] = createCanvas(512);
    ctx.drawImage(floorCanvas, 0, 0);
    // Warm golden ring border
    ctx.strokeStyle = 'rgba(255, 204, 72, 0.55)';
    ctx.lineWidth = 14;
    ctx.strokeRect(24, 24, 464, 464);

    const drawArrow = (dir: -1 | 1, offsetY: number) => {
      ctx.save();
      ctx.translate(256, 256 + offsetY);
      ctx.scale(dir, 1);
      ctx.fillStyle = '#ffd15c';
      ctx.shadowColor = '#ff9900';
      ctx.shadowBlur = 22;
      ctx.beginPath();
      ctx.moveTo(-110, -28);
      ctx.lineTo(25, -28);
      ctx.lineTo(25, -72);
      ctx.lineTo(135, 0);
      ctx.lineTo(25, 72);
      ctx.lineTo(25, 28);
      ctx.lineTo(-110, 28);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };

    if (kind === 'left') drawArrow(-1, 0);
    else if (kind === 'right') drawArrow(1, 0);
    else {
      drawArrow(-1, -78);
      drawArrow(1, 78);
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  const turnChevronLeft = makeChevron('left');
  const turnChevronRight = makeChevron('right');
  const turnChevronBoth = makeChevron('both');

  // 6. Jungle foliage texture
  const [folCanvas, flCtx] = createCanvas(128);
  flCtx.fillStyle = '#2d5a27';
  flCtx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 80; i++) {
    flCtx.fillStyle = rand() > 0.4 ? 'rgba(72,135,45,0.55)' : 'rgba(28,68,24,0.5)';
    flCtx.beginPath();
    flCtx.ellipse(rand() * 128, rand() * 128, 8 + rand() * 16, 4 + rand() * 8, rand() * Math.PI, 0, Math.PI * 2);
    flCtx.fill();
  }
  const foliage = configureTexture(new THREE.CanvasTexture(folCanvas), 1, 1);

  // 7. Temple Run 2 sunlit cerulean sky with soft sunlit clouds & distant alpine mist
  const [skyCanvas, skCtx] = createCanvas(512);
  const grad = skCtx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#0f5c9c');
  grad.addColorStop(0.28, '#2d8ac4');
  grad.addColorStop(0.52, '#78c3dc');
  grad.addColorStop(0.68, '#d4edf0');
  grad.addColorStop(0.8, '#e8efe2');
  grad.addColorStop(1.0, '#96bcc4');
  skCtx.fillStyle = grad;
  skCtx.fillRect(0, 0, 512, 512);

  // Soft painterly cumulus clouds across the sky band
  for (let i = 0; i < 24; i++) {
    const cx = rand() * 512;
    const cy = 120 + rand() * 190;
    const rw = 42 + rand() * 68;
    const rh = 16 + rand() * 24;
    const cg = skCtx.createRadialGradient(cx, cy - 4, 4, cx, cy, rw);
    cg.addColorStop(0, 'rgba(255, 255, 252, 0.72)');
    cg.addColorStop(0.55, 'rgba(235, 248, 255, 0.34)');
    cg.addColorStop(1, 'rgba(255, 255, 255, 0)');
    skCtx.fillStyle = cg;
    skCtx.beginPath();
    skCtx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    skCtx.fill();
  }

  // Crisp glowing sunlit halo
  const sun = skCtx.createRadialGradient(256, 235, 6, 256, 235, 115);
  sun.addColorStop(0, 'rgba(255, 254, 232, 0.98)');
  sun.addColorStop(0.22, 'rgba(255, 240, 178, 0.75)');
  sun.addColorStop(0.55, 'rgba(255, 224, 150, 0.28)');
  sun.addColorStop(1, 'rgba(255, 224, 150, 0)');
  skCtx.fillStyle = sun;
  skCtx.fillRect(0, 0, 512, 512);

  const skyBackdrop = new THREE.CanvasTexture(skyCanvas);
  skyBackdrop.colorSpace = THREE.SRGBColorSpace;
  skyBackdrop.needsUpdate = true;

  const all = [
    stoneFloor,
    stoneBump,
    stoneSide,
    mossStone,
    woodPlank,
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
