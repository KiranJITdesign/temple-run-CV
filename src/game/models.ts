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

/**
 * Smooth athletic explorer inspired by the reference screenshot:
 * sculpted dark hair, leather expedition pack with rolled canvas bedroll,
 * tanned arms with fingerless gloves, tapered trousers & laced boots.
 */
export function createRunnerRig(skin: ExplorerSkin): RunnerRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.96;
  root.add(body);

  const shirtMat = new THREE.MeshStandardMaterial({ color: '#4c798c', roughness: 0.72 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: '#463226', roughness: 0.85 });
  const hatMat = new THREE.MeshStandardMaterial({ color: '#8f5f32', roughness: 0.76 });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#c4833e', roughness: 0.65 });
  const skinMat = new THREE.MeshStandardMaterial({ color: skin.skinTone, roughness: 0.62 });
  const hairMat = new THREE.MeshStandardMaterial({ color: '#241a14', roughness: 0.9 });
  const bedrollMat = new THREE.MeshStandardMaterial({ color: '#cbb68a', roughness: 0.88 });
  const gloveMat = new THREE.MeshStandardMaterial({ color: '#2f2219', roughness: 0.88 });
  const bootMat = new THREE.MeshStandardMaterial({ color: '#3b241a', roughness: 0.9 });

  // Athletic rounded chest & hips
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.34, 8, 12), shirtMat);
  torso.scale.set(1.18, 1.0, 0.78);
  torso.position.y = 0.34;
  torso.castShadow = true;
  body.add(torso);

  const pelvis = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), pantsMat);
  pelvis.scale.set(1.06, 0.78, 0.82);
  pelvis.position.y = 0.04;
  pelvis.castShadow = true;
  body.add(pelvis);

  // Leather belt with brass buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.24, 0.08, 12), gloveMat);
  belt.scale.set(1.08, 1, 0.82);
  belt.position.y = 0.14;
  body.add(belt);

  // Detailed tan leather explorer backpack (prominent from chase camera!)
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.2), accentMat);
  pack.position.set(0, 0.36, 0.24);
  pack.castShadow = true;
  body.add(pack);

  const packFlap = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.22), hatMat);
  packFlap.position.set(0, 0.52, 0.25);
  body.add(packFlap);

  // Leather vertical backpack straps
  for (const side of [-1, 1]) {
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.46, 0.04), bootMat);
    strap.position.set(side * 0.12, 0.36, 0.345);
    body.add(strap);
  }

  // Rolled canvas bedroll strapped across bottom of backpack!
  const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.48, 10), bedrollMat);
  bedroll.rotation.z = Math.PI / 2;
  bedroll.position.set(0, 0.12, 0.28);
  bedroll.castShadow = true;
  body.add(bedroll);

  // Rope/strap handle peeking beside shoulder
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.46, 6), bootMat);
  rope.position.set(-0.22, 0.48, 0.2);
  rope.rotation.z = 0.18;
  body.add(rope);

  // Head & dark sculpted hair
  const head = new THREE.Group();
  head.position.y = 0.72;
  body.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.14, 8), skinMat);
  neck.position.y = -0.02;
  head.add(neck);

  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), skinMat);
  skull.scale.set(0.92, 1.06, 0.98);
  skull.position.y = 0.16;
  skull.castShadow = true;
  head.add(skull);

  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), hairMat);
  hair.scale.set(0.94, 0.85, 0.98);
  hair.position.set(0, 0.22, 0.03);
  head.add(hair);

  // Smooth articulated arms with fingerless leather gloves
  const createArm = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.31, 0.54, 0);

    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.12, 6, 8), shirtMat);
    sleeve.position.y = -0.06;
    pivot.add(sleeve);

    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.32, 6, 8), skinMat);
    arm.position.y = -0.26;
    arm.castShadow = true;
    pivot.add(arm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), gloveMat);
    glove.position.y = -0.46;
    pivot.add(glove);

    return pivot;
  };
  const leftArm = createArm(-1);
  const rightArm = createArm(1);
  body.add(leftArm, rightArm);

  // Smooth articulated legs & laced boots
  const createLeg = (side: -1 | 1): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, -0.02, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.44, 6, 8), pantsMat);
    thigh.position.y = -0.26;
    thigh.castShadow = true;
    pivot.add(thigh);

    const boot = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.12, 6, 8), bootMat);
    boot.rotation.x = Math.PI * 0.5;
    boot.position.set(0, -0.62, -0.05);
    boot.castShadow = true;
    pivot.add(boot);

    return pivot;
  };
  const leftLeg = createLeg(-1);
  const rightLeg = createLeg(1);
  body.add(leftLeg, rightLeg);

  // Shield dome aura
  const shieldBubble = new THREE.Mesh(
    new THREE.SphereGeometry(1.18, 20, 16),
    new THREE.MeshBasicMaterial({
      color: '#4ade80',
      transparent: true,
      opacity: 0.25,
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
      opacity: 0.82,
    }),
  );
  magnetRing.rotation.x = Math.PI / 2;
  magnetRing.position.y = 1.0;
  magnetRing.visible = false;
  root.add(magnetRing);

  // Sprint flame aura cone
  const sprintAura = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 2.5, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  sprintAura.rotation.x = -Math.PI / 2;
  sprintAura.position.set(0, 1.05, 0.55);
  sprintAura.visible = false;
  root.add(sprintAura);

  const applySkin = (next: ExplorerSkin) => {
    if (next.id === 'scout') {
      shirtMat.color.set('#4c798c');
      pantsMat.color.set('#463226');
      hatMat.color.set('#8f5f32');
      accentMat.color.set('#c4833e');
    } else {
      shirtMat.color.set(next.shirt);
      pantsMat.color.set(next.pants);
      hatMat.color.set(next.hat);
      accentMat.color.set(next.accent);
    }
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

/** Smooth hulking muscular Demon Monkey chasing behind */
export function createDemonMonkey(scale = 1): MonkeyRig {
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const body = new THREE.Group();
  body.position.y = 0.85;
  root.add(body);

  const furMat = new THREE.MeshStandardMaterial({ color: '#2b221e', roughness: 0.92 });
  const ruffMat = new THREE.MeshStandardMaterial({ color: '#4c3a30', roughness: 0.9 });
  const boneMat = new THREE.MeshStandardMaterial({ color: '#e6d8b5', roughness: 0.7 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#86efac' });

  // Muscular hunched torso
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), furMat);
  chest.scale.set(1.05, 1.0, 0.88);
  chest.position.y = 0.36;
  chest.castShadow = true;
  body.add(chest);

  const backHump = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 8), ruffMat);
  backHump.scale.set(1.15, 0.8, 0.9);
  backHump.position.set(0, 0.62, 0.14);
  body.add(backHump);

  // Bone spine spikes visible from behind
  for (let i = 0; i < 3; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 6), boneMat);
    spike.position.set(0, 0.56 - i * 0.2, 0.44);
    spike.rotation.x = 0.9;
    body.add(spike);
  }

  // Head & bone mask
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), furMat);
  head.position.set(0, 0.88, -0.22);
  head.castShadow = true;
  body.add(head);

  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.16), boneMat);
  mask.position.set(0, 0.86, -0.46);
  body.add(mask);

  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), eyeMat);
  eyeL.position.set(-0.11, 0.92, -0.53);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.11;
  body.add(eyeL, eyeR);

  // Curved horns
  const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.36, 6), boneMat);
  hornL.position.set(-0.26, 1.18, -0.14);
  hornL.rotation.z = 0.42;
  const hornR = hornL.clone();
  hornR.position.x = 0.26;
  hornR.rotation.z = -0.42;
  body.add(hornL, hornR);

  const createLimb = (x: number, y: number, r: number, len: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 6, 8), furMat);
    mesh.position.y = -len * 0.52;
    mesh.castShadow = true;
    g.add(mesh);
    return g;
  };

  const leftArm = createLimb(-0.56, 0.65, 0.14, 0.72);
  const rightArm = createLimb(0.56, 0.65, 0.14, 0.72);
  const leftLeg = createLimb(-0.26, 0.0, 0.15, 0.46);
  const rightLeg = createLimb(0.26, 0.0, 0.15, 0.46);
  body.add(leftArm, rightArm, leftLeg, rightLeg);

  return { root, body, leftArm, rightArm, leftLeg, rightLeg };
}

/** Iconic sculpted lotus-bud finial pillar lining the temple path! */
let cachedLotusGeo: THREE.LatheGeometry | null = null;
export function createLotusFinial(textures: TempleTextures, scale = 1): THREE.Group {
  if (!cachedLotusGeo) {
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, 0.05),
      new THREE.Vector2(0.46, 0.26),
      new THREE.Vector2(0.5, 0.48),
      new THREE.Vector2(0.42, 0.76),
      new THREE.Vector2(0.26, 1.02),
      new THREE.Vector2(0.09, 1.22),
      new THREE.Vector2(0.0, 1.32),
    ];
    cachedLotusGeo = new THREE.LatheGeometry(pts, 14);
  }

  const g = new THREE.Group();
  g.scale.setScalar(scale);

  const plinthMat = new THREE.MeshStandardMaterial({
    map: textures.stoneSide,
    color: '#9fa286',
    roughness: 0.88,
  });
  const budMat = new THREE.MeshStandardMaterial({
    map: textures.lotusBud,
    color: '#e0dfc4',
    roughness: 0.76,
  });

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.46, 0.92), plinthMat);
  plinth.position.y = 0.23;
  plinth.castShadow = true;
  plinth.receiveShadow = true;
  g.add(plinth);

  const cap = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.14, 1.04), plinthMat);
  cap.position.y = 0.52;
  g.add(cap);

  const bud = new THREE.Mesh(cachedLotusGeo, budMat);
  bud.position.y = 0.58;
  bud.castShadow = true;
  g.add(bud);

  return g;
}

/**
 * Colossal weathered stone Temple Elephant statue with ornate purple/gold/teal
 * saddle tapestry, curved trunk, bronze-tipped tusks & ankle cuffs (from reference!).
 */
export function createStoneElephant(textures: TempleTextures, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.scale.setScalar(scale);

  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneSide,
    color: '#b2b092',
    roughness: 0.86,
  });
  const mossTintMat = new THREE.MeshStandardMaterial({
    map: textures.mossStone,
    color: '#949d76',
    roughness: 0.9,
  });
  const blanketMat = new THREE.MeshStandardMaterial({
    map: textures.elephantBlanket,
    roughness: 0.78,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: '#5c3b6c',
    metalness: 0.25,
    roughness: 0.65,
  });
  const tuskMat = new THREE.MeshStandardMaterial({
    color: '#c9a66b',
    roughness: 0.5,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: '#1b2b18' });

  // Massive rounded body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(2.6, 14, 12), stoneMat);
  torso.scale.set(1.42, 0.95, 0.92);
  torso.position.y = 4.6;
  torso.castShadow = true;
  g.add(torso);

  // Ornate draped saddle blanket over back!
  const saddle = new THREE.Mesh(new THREE.CylinderGeometry(2.62, 2.75, 2.7, 14, 1, false, -Math.PI * 0.5, Math.PI), blanketMat);
  saddle.rotation.z = Math.PI / 2;
  saddle.position.set(-0.2, 4.9, 0);
  saddle.scale.set(0.95, 1.0, 0.95);
  g.add(saddle);

  // 4 sculpted pillar legs with ornate purple-gold ankle cuffs
  const legOffsets: Array<[number, number]> = [
    [-1.85, -1.2],
    [-1.85, 1.2],
    [1.75, -1.2],
    [1.75, 1.2],
  ];
  legOffsets.forEach(([lx, lz], idx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.9, 4.2, 10), mossTintMat);
    leg.position.set(lx, 2.1, lz);
    if (idx === 3) {
      // Iconic lifted front leg like the reference!
      leg.rotation.z = -0.35;
      leg.position.y = 2.6;
      leg.position.x = 2.1;
    }
    leg.castShadow = true;
    g.add(leg);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.95, 0.45, 10), cuffMat);
    cuff.position.set(leg.position.x, leg.position.y - 1.35, lz);
    if (idx === 3) cuff.rotation.z = -0.35;
    g.add(cuff);
  });

  // Sculpted head & decorative forehead caparison
  const head = new THREE.Mesh(new THREE.SphereGeometry(1.75, 14, 12), stoneMat);
  head.scale.set(1.08, 1.0, 0.92);
  head.position.set(3.2, 5.5, 0);
  head.castShadow = true;
  g.add(head);

  const headCloth = new THREE.Mesh(new THREE.SphereGeometry(1.52, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), blanketMat);
  headCloth.position.set(3.15, 5.85, 0);
  g.add(headCloth);

  // Broad flapping stone ears
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(1.25, 10, 8), stoneMat);
    ear.scale.set(0.32, 1.12, 0.9);
    ear.position.set(2.55, 5.45, side * 1.48);
    ear.rotation.y = side * 0.35;
    g.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 6, 6), eyeMat);
    eye.position.set(4.15, 5.75, side * 0.95);
    g.add(eye);
  }

  // Sweeping raised curved trunk (iconic silhouette!)
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(4.5, 5.2, 0),
    new THREE.Vector3(5.6, 5.35, 0),
    new THREE.Vector3(6.8, 5.95, 0),
    new THREE.Vector3(7.6, 6.8, 0),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 14, 0.42, 8, false), stoneMat);
  trunk.castShadow = true;
  g.add(trunk);

  // Twin curved bronze-ivory tusks
  for (const side of [-1, 1]) {
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.18, 2.2, 7), tuskMat);
    tusk.position.set(5.2, 4.4, side * 0.72);
    tusk.rotation.z = -1.18;
    tusk.rotation.y = side * 0.14;
    g.add(tusk);
  }

  return g;
}

/** Lush gnarled jungle tree with sweeping moss-green canopy */
export function createJungleTree(textures: TempleTextures, scale = 1): THREE.Group {
  const tree = new THREE.Group();
  tree.scale.setScalar(scale);

  const barkMat = new THREE.MeshStandardMaterial({ color: '#4f4634', roughness: 0.95 });
  const leafDark = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: '#346920',
    roughness: 0.85,
  });
  const leafBright = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: '#5a9430',
    roughness: 0.78,
  });

  // Thick gnarled banyan trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.95, 9.5, 8), barkMat);
  trunk.position.y = 4.7;
  tree.add(trunk);

  // Broad multi-cluster overhead leafy canopy
  const offsets: Array<[number, number, number, number]> = [
    [0, 9.6, 0, 3.1],
    [-2.4, 8.8, 1.2, 2.3],
    [2.5, 9.0, -0.9, 2.4],
    [0.8, 10.6, 1.6, 2.2],
  ];
  offsets.forEach(([x, y, z, r], i) => {
    const blob = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), i % 2 === 0 ? leafDark : leafBright);
    blob.scale.set(1.25, 0.65, 1.15);
    blob.position.set(x, y, z);
    tree.add(blob);
  });

  return tree;
}

/** Lush sunlit grass tuft sprouting along mossy stone seams */
export function createGrassTuft(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#4d7c24', roughness: 0.88, side: THREE.DoubleSide });
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.52 + (i % 2) * 0.16, 4), mat);
    const angle = (i / 5) * Math.PI * 2;
    blade.position.set(Math.cos(angle) * 0.08, 0.24, Math.sin(angle) * 0.08);
    blade.rotation.z = Math.cos(angle) * 0.35;
    blade.rotation.x = Math.sin(angle) * 0.35;
    g.add(blade);
  }
  return g;
}

/** Colossal jungle canopy horizon ring: giant banyan trunks, sunlit misty ridge & stone temple silhouettes */
export function createHorizonRing(textures: TempleTextures): THREE.Group {
  const ring = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#4b4933', roughness: 0.96 });
  const canopyMat = new THREE.MeshStandardMaterial({
    map: textures.foliage,
    color: '#3c6826',
    roughness: 0.92,
  });
  const templeMat = new THREE.MeshStandardMaterial({
    map: textures.mossStone,
    color: '#8f8b6d',
    roughness: 0.9,
  });

  // Ring of colossal ancient jungle tree trunks fading into golden sunlit mist
  for (let i = 0; i < 18; i++) {
    const angle = (i / 18) * Math.PI * 2;
    const dist = 62 + (i % 3) * 14;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 5.2, 48, 7), trunkMat);
    trunk.position.set(Math.cos(angle) * dist, 12, Math.sin(angle) * dist);
    ring.add(trunk);

    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(16 + (i % 3) * 4, 1), canopyMat);
    crown.scale.set(1.4, 0.55, 1.3);
    crown.position.set(Math.cos(angle) * dist, 34, Math.sin(angle) * dist);
    ring.add(crown);
  }

  // Towering carved Indian jungle temple sanctuaries overlooking the mist
  for (let i = 0; i < 4; i++) {
    const angle = i * (Math.PI / 2) + 0.42;
    const dist = 78;
    const shrine = new THREE.Group();
    for (let t = 0; t < 4; t++) {
      const sz = 22 - t * 4.2;
      const tier = new THREE.Mesh(new THREE.BoxGeometry(sz, 6.5, sz), templeMat);
      tier.position.y = t * 6.5 - 6;
      shrine.add(tier);
    }
    shrine.position.set(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    shrine.rotation.y = angle;
    ring.add(shrine);
  }

  return ring;
}

export function createBrazier(): THREE.Group {
  const g = new THREE.Group();
  const bowlMat = new THREE.MeshStandardMaterial({ color: '#474334', roughness: 0.85, metalness: 0.25 });
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 0.85, 8), bowlMat);
  ped.position.y = 0.42;
  g.add(ped);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.28, 0.3, 8), bowlMat);
  bowl.position.y = 0.98;
  g.add(bowl);

  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.3, 0.82, 6),
    new THREE.MeshBasicMaterial({ color: '#ff921f' }),
  );
  flame.position.y = 1.48;
  flame.name = 'flame';
  g.add(flame);

  const inner = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.5, 6),
    new THREE.MeshBasicMaterial({ color: '#fff3a1' }),
  );
  inner.position.y = 1.38;
  inner.name = 'flameInner';
  g.add(inner);

  return g;
}

export function createPowerUpMesh(type: PowerUpType): THREE.Group {
  const g = new THREE.Group();
  const colorMap: Record<PowerUpType, string> = {
    magnet: '#facc15',
    shield: '#4ade80',
    sprint: '#fb923c',
    bonus: '#34d399',
  };
  const col = colorMap[type];

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.6, 0.07, 8, 20),
    new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.88 }),
  );
  g.add(halo);

  const mat = new THREE.MeshStandardMaterial({
    color: col,
    emissive: col,
    emissiveIntensity: 0.72,
    metalness: 0.6,
    roughness: 0.2,
  });

  let core: THREE.Mesh;
  if (type === 'magnet') {
    core = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.095, 8, 16, Math.PI * 1.25), mat);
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
