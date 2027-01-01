import * as THREE from 'three';
import type { ExplorerSkin, PowerUpType } from '../types/game';
import type { TempleTextures } from './textures';

export interface RunnerRig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  shieldBubble: THREE.Mesh;
  magnetRing: THREE.Mesh;
  sprintAura: THREE.Mesh;
  shirtMat: THREE.MeshStandardMaterial;
  pantsMat: THREE.MeshStandardMaterial;
  hatMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  skinMat: THREE.MeshStandardMaterial;
  applySkin: (skin: ExplorerSkin) => void;
}

export function createRunnerRig(skin: ExplorerSkin): RunnerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.98;
  root.add(body);

  const shirtMat = new THREE.MeshStandardMaterial({ color: skin.shirt, roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: skin.pants, roughness: 0.85 });
  const hatMat = new THREE.MeshStandardMaterial({ color: skin.hat, roughness: 0.78 });
  const accentMat = new THREE.MeshStandardMaterial({ color: skin.accent, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skin.skinTone, roughness: 0.65 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#2b1e16', roughness: 0.9 });

  // Torso
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.64, 0.3), shirtMat);
  torso.position.y = 0.28;
  torso.castShadow = true;
  body.add(torso);

  // Explorer scarf / bandana
  const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.34), accentMat);
  scarf.position.y = 0.6;
  scarf.castShadow = true;
  body.add(scarf);

  // Backpack / satchel
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.44, 0.2), hatMat);
  pack.position.set(0, 0.3, 0.24);
  pack.castShadow = true;
  body.add(pack);

  // Idol glowing inside satchel pocket!
  const idolGlow = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({
      color: '#ffd166',
      emissive: '#f59e0b',
      emissiveIntensity: 0.9,
      metalness: 0.8,
      roughness: 0.2,
    }),
  );
  idolGlow.position.set(0, 0.54, 0.24);
  body.add(idolGlow);

  // Head
  const head = new THREE.Group();
  head.position.y = 0.72;
  body.add(head);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.4), skinMat);
  skull.position.y = 0.16;
  skull.castShadow = true;
  head.add(skull);

  // Explorer hat brim & crown
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.06, 12), hatMat);
  brim.position.y = 0.37;
  brim.castShadow = true;
  head.add(brim);

  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.22, 12), hatMat);
  crown.position.y = 0.49;
  crown.castShadow = true;
  head.add(crown);

  const hatBand = new THREE.Mesh(new THREE.CylinderGeometry(0.275, 0.285, 0.055, 12), accentMat);
  hatBand.position.y = 0.41;
  head.add(hatBand);

  // Arms
  const createArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.36, 0.54, 0);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.46, 0.17), shirtMat);
    upper.position.y = -0.21;
    upper.castShadow = true;
    pivot.add(upper);
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.16, 0.15), skinMat);
    hand.position.y = -0.49;
    pivot.add(hand);
    return pivot;
  };
  const leftArm = createArm(-1);
  const rightArm = createArm(1);
  body.add(leftArm, rightArm);

  // Legs
  const createLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.15, -0.02, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.56, 0.21), pantsMat);
    thigh.position.y = -0.28;
    thigh.castShadow = true;
    pivot.add(thigh);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.29), bootMat);
    boot.position.set(0, -0.62, -0.04);
    boot.castShadow = true;
    pivot.add(boot);
    return pivot;
  };
  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);
  body.add(leftLeg, rightLeg);

  // Shield dome aura
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 18, 14),
    new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.28,
      wireframe: false,
      depthWrite: false,
    }),
  );
  shieldBubble.position.y = 1.0;
  shieldBubble.visible = false;
  root.add(shieldBubble);

  // Magnet halo ring
  const magnetRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.05, 0.06, 8, 28),
    new THREE.MeshBasicMaterial({
      color: '#facc15',
      transparent: true,
      opacity: 0.78,
    }),
  );
  magnetRing.rotation.x = Math.PI / 2;
  magnetRing.position.y = 1.0;
  magnetRing.visible = false;
  root.add(magnetRing);

  // Sprint flame aura cone
  const sprintAura = new THREE.Mesh(
    new THREE.ConeGeometry(1.15, 2.5, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#ff922b',
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  sprintAura.rotation.x = -Math.PI / 2;
  sprintAura.position.set(0, 1.05, 0.55);
  sprintAura.visible = false;
  root.add(sprintAura);

  const applySkin = (next: ExplorerSkin) => {
    shirtMat.color.set(next.shirt);
    pantsMat.color.set(next.pants);
    hatMat.color.set(next.hat);
    accentMat.color.set(next.accent);
    skinMat.color.set(next.skinTone);
  };

  return {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    shieldBubble,
    magnetRing,
    sprintAura,
    shirtMat,
    pantsMat,
    hatMat,
    accentMat,
    skinMat,
    applySkin,
  };
}

export interface MonkeyRig {
  root: THREE.Group;
  body: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
}

export function createDemonMonkey(scale = 1): MonkeyRig {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const body = new THREE.Group();
  body.position.y = 0.85;
  root.add(body);

  const furMat = new THREE.MeshStandardMaterial({ color: '#2b2422', roughness: 0.9 });
  const furRimMat = new THREE.MeshStandardMaterial({ color: '#453732', roughness: 0.88 });
  const boneMat = new THREE.MeshStandardMaterial({ color: '#e6d7b8', roughness: 0.72 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#ffae00' });

  // Hulking chest
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.88, 0.74), furMat);
  chest.position.y = 0.36;
  chest.castShadow = true;
  body.add(chest);

  // Shaggy shoulder ruff so monkeys read vividly from behind!
  const ruff = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.36, 0.62), furRimMat);
  ruff.position.set(0, 0.64, 0.06);
  body.add(ruff);

  // Bone spine spikes visible from behind!
  for (let i = 0; i < 3; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 5), boneMat);
    spike.position.set(0, 0.56 - i * 0.2, 0.38);
    spike.rotation.x = 0.85;
    body.add(spike);
  }

  // Skull mask head
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.56, 0.56), furMat);
  head.position.set(0, 0.86, -0.18);
  head.castShadow = true;
  body.add(head);

  const faceMask = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.44, 0.14), boneMat);
  faceMask.position.set(0, 0.84, -0.44);
  body.add(faceMask);

  // Glowing amber eyes
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), eyeMat);
  eyeL.position.set(-0.12, 0.9, -0.5);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.12;
  body.add(eyeL, eyeR);

  // Curved horns
  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.38, 6), boneMat);
  hornL.position.set(-0.26, 1.2, -0.12);
  hornL.rotation.z = 0.4;
  const hornR = hornL.clone();
  hornR.position.x = 0.26;
  hornR.rotation.z = -0.4;
  body.add(hornL, hornR);

  const createLimb = (x: number, y: number, w: number, h: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), furMat);
    mesh.position.y = -h * 0.48;
    mesh.castShadow = true;
    g.add(mesh);
    return g;
  };

  const leftArm = createLimb(-0.56, 0.68, 0.24, 0.95);
  const rightArm = createLimb(0.56, 0.68, 0.24, 0.95);
  const leftLeg = createLimb(-0.28, -0.02, 0.26, 0.68);
  const rightLeg = createLimb(0.28, -0.02, 0.26, 0.68);

  body.add(leftArm, rightArm, leftLeg, rightLeg);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg };
}

export function createPalmTree(textures: TempleTextures, scale = 1): THREE.Group {
  const tree = new THREE.Group();
  tree.scale.setScalar(scale);

  const trunkMat = new THREE.MeshStandardMaterial({ color: '#6b4c30', roughness: 0.95 });
  const leafDarkMat = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: '#3f8c35',
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const leafBrightMat = new THREE.MeshStandardMaterial({
    color: '#63b846',
    roughness: 0.72,
    side: THREE.DoubleSide,
  });

  const segs = 4;
  let y = 0;
  let x = 0;
  for (let i = 0; i < segs; i++) {
    const seg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28 - i * 0.035, 0.38 - i * 0.035, 1.85, 7),
      trunkMat,
    );
    seg.position.set(x, y + 0.92, 0);
    seg.rotation.z = (i - 1.2) * 0.06;
    tree.add(seg);
    y += 1.65;
    x -= 0.1 * i;
  }

  // Lush layered jungle canopy crown
  const crown = new THREE.Group();
  crown.position.set(x, y + 0.25, 0);
  tree.add(crown);

  // Inner fluffy green tufts so crown looks full from every angle
  const tuft = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), leafDarkMat);
  tuft.scale.set(1.2, 0.65, 1.2);
  tuft.position.y = 0.15;
  crown.add(tuft);

  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const frondGroup = new THREE.Group();
    frondGroup.rotation.y = angle;
    const blade = new THREE.Mesh(
      new THREE.ConeGeometry(0.72, 3.3, 4),
      i % 2 === 0 ? leafBrightMat : leafDarkMat,
    );
    blade.scale.set(1.0, 1.0, 0.22);
    blade.rotation.x = Math.PI * 0.62;
    blade.position.set(0, -0.32, 1.65);
    frondGroup.add(blade);
    crown.add(frondGroup);
  }

  return tree;
}

export function createHorizonRing(textures: TempleTextures): THREE.Group {
  const ring = new THREE.Group();
  const zigguratMat = new THREE.MeshStandardMaterial({
    map: textures.mossStone,
    color: '#9b9178',
    roughness: 0.88,
  });
  const cliffRockMat = new THREE.MeshStandardMaterial({
    map: textures.stoneSide,
    color: '#6b7768',
    roughness: 0.94,
    flatShading: true,
  });
  const grassCapMat = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: '#4f9e3a',
    roughness: 0.85,
    flatShading: true,
  });
  const waterfallMat = new THREE.MeshBasicMaterial({
    color: '#9ee8ff',
    transparent: true,
    opacity: 0.82,
    side: THREE.DoubleSide,
  });
  const cloudMat = new THREE.MeshBasicMaterial({
    color: '#eef8fc',
    transparent: true,
    opacity: 0.58,
  });

  // Dramatic sky-high Temple Run 2 jagged rocky cliff peaks with lush moss caps & waterfalls!
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const dist = 92 + (i % 3) * 18;
    const h = 42 + (i % 4) * 14;
    const r = 18 + (i % 3) * 6;
    const spire = new THREE.Group();

    const rock = new THREE.Mesh(new THREE.ConeGeometry(r * 1.15, h, 7), cliffRockMat);
    rock.position.y = h * 0.28 - 22;
    rock.scale.set(1.15, 1, 0.95);
    spire.add(rock);

    const shoulder = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, h * 0.65, 6), cliffRockMat);
    shoulder.position.set(r * 0.45, h * 0.14 - 22, 0);
    spire.add(shoulder);

    const mossPeak = new THREE.Mesh(new THREE.ConeGeometry(r * 0.68, h * 0.34, 7), grassCapMat);
    mossPeak.position.y = h * 0.62 - 22;
    spire.add(mossPeak);

    // Every 3rd peak gets a shimmering turquoise waterfall plunging into the clouds!
    if (i % 3 === 1) {
      const fall = new THREE.Mesh(new THREE.PlaneGeometry(3.8, h * 0.72), waterfallMat);
      fall.position.set(0, h * 0.18 - 22, r * 0.55);
      spire.add(fall);
    }

    spire.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    spire.lookAt(0, 0, 0);
    ring.add(spire);
  }

  // Towering ancient sunlit stepped Mayan temples firmly seated in the mist!
  for (let i = 0; i < 4; i++) {
    const angle = i * (Math.PI / 2) + 0.48;
    const dist = 102;
    const temple = new THREE.Group();
    for (let tier = 0; tier < 5; tier++) {
      const size = 34 - tier * 5.6;
      const block = new THREE.Mesh(new THREE.BoxGeometry(size, 6.0, size), zigguratMat);
      block.position.y = tier * 5.8;
      temple.add(block);
    }
    const sanctuary = new THREE.Mesh(new THREE.BoxGeometry(7.2, 5.5, 7.2), zigguratMat);
    sanctuary.position.y = 30.5;
    temple.add(sanctuary);
    const goldSpire = new THREE.Mesh(
      new THREE.OctahedronGeometry(2.1, 0),
      new THREE.MeshStandardMaterial({ color: '#ffd15c', emissive: '#d97706', emissiveIntensity: 0.5 }),
    );
    goldSpire.position.y = 36.2;
    temple.add(goldSpire);
    temple.position.set(Math.cos(angle) * dist, -20, Math.sin(angle) * dist);
    temple.rotation.y = angle;
    ring.add(temple);
  }

  // Fluffy floating cloud puffs ringing the deep chasm beneath the cliffs
  for (let i = 0; i < 20; i++) {
    const angle = (i / 20) * Math.PI * 2;
    const dist = 38 + (i % 4) * 16;
    const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(9 + (i % 3) * 4, 1), cloudMat);
    puff.scale.set(2.2, 0.48, 1.5);
    puff.position.set(Math.cos(angle) * dist, -18 + (i % 3) * 2.5, Math.sin(angle) * dist);
    ring.add(puff);
  }

  return ring;
}

export function createBrazier(): THREE.Group {
  const g = new THREE.Group();
  const bowlMat = new THREE.MeshStandardMaterial({ color: '#3b332b', roughness: 0.8, metalness: 0.3 });
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.9, 6), bowlMat);
  ped.position.y = 0.45;
  g.add(ped);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.28, 0.35, 6), bowlMat);
  bowl.position.y = 1.05;
  g.add(bowl);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 0.9, 6),
    new THREE.MeshBasicMaterial({ color: '#ff8a1f' }),
  );
  flame.position.y = 1.55;
  flame.name = 'flame';
  g.add(flame);

  const inner = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.55, 6),
    new THREE.MeshBasicMaterial({ color: '#fff3a1' }),
  );
  inner.position.y = 1.45;
  inner.name = 'flameInner';
  g.add(inner);

  return g;
}

export function createPowerUpMesh(type: PowerUpType): THREE.Group {
  const g = new THREE.Group();

  const colorMap: Record<PowerUpType, string> = {
    magnet: '#facc15',
    shield: '#38bdf8',
    sprint: '#fb923c',
    bonus: '#34d399',
  };
  const col = colorMap[type];

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.62, 0.07, 8, 20),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.85 }),
  );
  g.add(halo);

  let core: THREE.Mesh;
  const mat = new THREE.MeshStandardMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: 0.7,
    metalness: 0.65,
    roughness: 0.2,
  });

  if (type === 'magnet') {
    core = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.1, 8, 16, Math.PI * 1.25), mat);
    core.rotation.z = Math.PI * 0.85;
  } else if (type === 'shield') {
    core = new THREE.Mesh(new THREE.OctahedronGeometry(0.38, 0), mat);
  } else if (type === 'sprint') {
    core = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.78, 6), mat);
    core.rotation.z = -Math.PI / 5;
  } else {
    core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), mat);
  }
  g.add(core);

  return g;
}
