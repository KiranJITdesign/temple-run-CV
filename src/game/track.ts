import * as THREE from 'three';
import type { Lane, PowerUpType, TurnDirection } from '../types/game';
import type { TempleTextures } from './textures';
import {
  createBrazier,
  createGrassTuft,
  createJungleTree,
  createLotusFinial,
  createPowerUpMesh,
  createStoneElephant,
} from './models';

export const TRACK_WIDTH = 6.6;
export const LANE_WIDTH = 1.95; // lanes at -1.95, 0, +1.95
export const TILE_LENGTH = 10;

export interface ObstacleData {
  id: number;
  kind: 'hurdle' | 'low_beam' | 'fire_bar' | 'pillar';
  sStart: number; // local distance along segment from entry
  sEnd: number;
  lane: Lane | 'all';
  halfWidth: number;
  requires: 'jump' | 'slide' | 'avoid';
  mesh: THREE.Object3D;
  hit: boolean;
}

export interface GapData {
  sStart: number;
  sEnd: number;
}

export interface CoinData {
  mesh: THREE.Mesh;
  localS: number;
  localLaneX: number;
  localY: number;
  value: number;
  isGem: boolean;
  collected: boolean;
  worldPos: THREE.Vector3;
}

export interface PowerUpData {
  type: PowerUpType;
  mesh: THREE.Group;
  localS: number;
  localLaneX: number;
  localY: number;
  collected: boolean;
  worldPos: THREE.Vector3;
}

export interface TrackSegment {
  id: number;
  group: THREE.Group;
  origin: THREE.Vector3;
  forward: THREE.Vector3;
  right: THREE.Vector3;
  yaw: number;
  length: number;
  kind: 'straight' | 'bridge' | 'turn_left' | 'turn_right' | 'turn_both' | 'narrow';
  turnType: TurnDirection;
  turnUsed: boolean;
  narrowLanes?: Lane[]; // allowed lanes for cliff-edge narrow path
  gaps: GapData[];
  obstacles: ObstacleData[];
  coins: CoinData[];
  powerUps: PowerUpData[];
  braziers: THREE.Group[];
}

export class TrackBuilder {
  private textures: TempleTextures;
  private nextSegId = 1;
  private nextObsId = 1;

  // Shared materials & geometries
  private stoneFloorMat: THREE.MeshStandardMaterial;
  private stoneSideMat: THREE.MeshStandardMaterial;
  private mossMat: THREE.MeshStandardMaterial;
  private woodMat: THREE.MeshStandardMaterial;
  private coinGeo: THREE.CylinderGeometry;
  private coinMat: THREE.MeshStandardMaterial;
  private gemGeo: THREE.OctahedronGeometry;
  private emeraldMat: THREE.MeshStandardMaterial;
  private rubyMat: THREE.MeshStandardMaterial;
  private flameMat: THREE.MeshBasicMaterial;
  private curbGeo: THREE.BoxGeometry;

  constructor(textures: TempleTextures) {
    this.textures = textures;
    this.stoneFloorMat = new THREE.MeshStandardMaterial({
      map: textures.stoneFloor,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
      roughness: 0.88,
      metalness: 0.05,
    });
    this.stoneSideMat = new THREE.MeshStandardMaterial({
      map: textures.stoneSide,
      roughness: 0.92,
    });
    this.mossMat = new THREE.MeshStandardMaterial({
      map: textures.mossStone,
      roughness: 0.9,
    });
    this.woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodPlank,
      roughness: 0.92,
    });
    this.coinGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 14);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: '#ffd15c',
      emissive: '#d97706',
      emissiveIntensity: 0.45,
      metalness: 0.88,
      roughness: 0.18,
    });
    this.gemGeo = new THREE.OctahedronGeometry(0.42, 0);
    this.emeraldMat = new THREE.MeshStandardMaterial({
      color: '#34d399',
      emissive: '#059669',
      emissiveIntensity: 0.65,
      metalness: 0.3,
      roughness: 0.15,
    });
    this.rubyMat = new THREE.MeshStandardMaterial({
      color: '#fb7185',
      emissive: '#e11d48',
      emissiveIntensity: 0.7,
      metalness: 0.3,
      roughness: 0.15,
    });
    this.flameMat = new THREE.MeshBasicMaterial({ color: '#ff7b1c' });
    this.curbGeo = new THREE.BoxGeometry(0.55, 0.42, 1);
  }

  public yawFromForward(forward: THREE.Vector3): number {
    return Math.atan2(-forward.x, -forward.z);
  }

  public createStartingRunway(): TrackSegment[] {
    const segs: TrackSegment[] = [];
    const origin = new THREE.Vector3(0, 0, 12);
    const forward = new THREE.Vector3(0, 0, -1);
    const right = new THREE.Vector3(1, 0, 0);

    // 4 clean starting segments (no traps right away so player gets comfortable!)
    for (let i = 0; i < 4; i++) {
      const segOrigin = origin.clone().addScaledVector(forward, i * 16);
      const seg = this.buildStraight(segOrigin, forward, right, 16, i >= 2 ? 0.35 : 0, i === 0);
      segs.push(seg);
    }
    return segs;
  }

  public createNextSegment(
    prev: TrackSegment,
    turnChoice: 'straight' | 'left' | 'right',
    difficulty: number,
    segmentsSinceTurn: number,
  ): TrackSegment {
    // Compute exit frame of previous segment
    const forward = prev.forward.clone();
    const right = prev.right.clone();
    const origin = prev.origin.clone().addScaledVector(prev.forward, prev.length);

    if (prev.kind === 'turn_left' || (prev.kind === 'turn_both' && turnChoice === 'left')) {
      // Turn left 90° around Y: newF = -oldR, newR = oldF
      // Branch joins from the center of the junction tile!
      const center = prev.origin.clone().addScaledVector(prev.forward, prev.length * 0.5);
      const newF = prev.right.clone().negate();
      const newR = prev.forward.clone();
      const start = center.clone().addScaledVector(newF, prev.length * 0.5);
      return this.pickNormalSegment(start, newF, newR, difficulty);
    }

    if (prev.kind === 'turn_right' || (prev.kind === 'turn_both' && turnChoice === 'right')) {
      const center = prev.origin.clone().addScaledVector(prev.forward, prev.length * 0.5);
      const newF = prev.right.clone();
      const newR = prev.forward.clone().negate();
      const start = center.clone().addScaledVector(newF, prev.length * 0.5);
      return this.pickNormalSegment(start, newF, newR, difficulty);
    }

    // Decide whether to spawn a 90° turn junction (classic Temple Run excitement!)
    if (segmentsSinceTurn >= 3 && Math.random() < 0.28 + Math.min(0.16, difficulty * 0.1)) {
      const r = Math.random();
      const turnKind: TurnDirection = r < 0.38 ? 'left' : r < 0.76 ? 'right' : 'both';
      return this.buildTurnJunction(origin, forward, right, turnKind);
    }

    return this.pickNormalSegment(origin, forward, right, difficulty);
  }

  private pickNormalSegment(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    difficulty: number,
  ): TrackSegment {
    const roll = Math.random();
    if (roll < 0.18) {
      return this.buildBridge(origin, forward, right, 22, difficulty);
    }
    if (roll < 0.33 && difficulty > 0.12) {
      return this.buildNarrowCliff(origin, forward, right, 18);
    }
    return this.buildStraight(origin, forward, right, 18, Math.min(1, 0.45 + difficulty * 0.5), false);
  }

  private buildStraight(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    length: number,
    hazardChance: number,
    includeIdolTemple: boolean,
  ): TrackSegment {
    const group = new THREE.Group();
    const yaw = this.yawFromForward(forward);
    group.position.copy(origin);
    group.rotation.y = yaw;

    const gaps: GapData[] = [];
    const obstacles: ObstacleData[] = [];
    const coins: CoinData[] = [];
    const powerUps: PowerUpData[] = [];
    const braziers: THREE.Group[] = [];

    // Decide hazard type for this segment
    let hazardType: 'none' | 'gap' | 'hurdle' | 'low_beam' | 'fire_bar' | 'pillar' = 'none';
    if (hazardChance > 0 && Math.random() < hazardChance) {
      const r = Math.random();
      if (r < 0.24) hazardType = 'gap';
      else if (r < 0.48) hazardType = 'hurdle';
      else if (r < 0.72) hazardType = 'low_beam';
      else if (r < 0.88) hazardType = 'fire_bar';
      else hazardType = 'pillar';
    }

    const gapSStart = length * 0.38;
    const gapLength = 4.6;
    const gapSEnd = gapSStart + gapLength;

    if (hazardType === 'gap') {
      gaps.push({ sStart: gapSStart, sEnd: gapSEnd });
      this.addDeckBox(group, 0, gapSStart, TRACK_WIDTH, this.stoneFloorMat, true);
      this.addDeckBox(group, gapSEnd, length, TRACK_WIDTH, this.stoneFloorMat, true);
      // Glowing jump edge warning strips
      const stripMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
      const strip = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH - 0.6, 0.08, 0.35), stripMat);
      strip.position.set(0, 0.02, -(gapSStart - 0.22));
      group.add(strip);

      // Jump coin arc over gap!
      const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
      this.spawnCoinArc(group, coins, origin, forward, right, gapSStart - 1.2, gapSEnd + 1.2, lane * LANE_WIDTH, 5, 2.35);
    } else {
      this.addDeckBox(group, 0, length, TRACK_WIDTH, this.stoneFloorMat, true);
    }

    // Add obstacle
    const obsS = length * 0.55;
    if (hazardType === 'hurdle') {
      const log = this.createHurdleObstacle();
      log.position.set(0, 0, -obsS);
      group.add(log);
      obstacles.push({
        id: this.nextObsId++,
        kind: 'hurdle',
        sStart: obsS - 0.55,
        sEnd: obsS + 0.55,
        lane: 'all',
        halfWidth: TRACK_WIDTH * 0.5,
        requires: 'jump',
        mesh: log,
        hit: false,
      });
      const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
      this.spawnCoinArc(group, coins, origin, forward, right, obsS - 2.6, obsS + 2.6, lane * LANE_WIDTH, 5, 2.3);
    } else if (hazardType === 'low_beam') {
      const arch = this.createLowBeamObstacle();
      arch.position.set(0, 0, -obsS);
      group.add(arch);
      obstacles.push({
        id: this.nextObsId++,
        kind: 'low_beam',
        sStart: obsS - 0.55,
        sEnd: obsS + 0.55,
        lane: 'all',
        halfWidth: TRACK_WIDTH * 0.5,
        requires: 'slide',
        mesh: arch,
        hit: false,
      });
      const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
      this.spawnCoinLine(group, coins, origin, forward, right, obsS - 4.0, obsS + 4.0, lane * LANE_WIDTH, 5, 0.55);
    } else if (hazardType === 'fire_bar') {
      const fire = this.createFireTrapObstacle();
      fire.position.set(0, 0, -obsS);
      group.add(fire);
      obstacles.push({
        id: this.nextObsId++,
        kind: 'fire_bar',
        sStart: obsS - 0.5,
        sEnd: obsS + 0.5,
        lane: 'all',
        halfWidth: TRACK_WIDTH * 0.5,
        requires: 'slide',
        mesh: fire,
        hit: false,
      });
      const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
      this.spawnCoinLine(group, coins, origin, forward, right, obsS - 3.0, obsS + 3.0, lane * LANE_WIDTH, 4, 0.55);
    } else if (hazardType === 'pillar') {
      const blockedLane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.65, 3.6, 1.4), this.mossMat);
      pillar.position.set(blockedLane * LANE_WIDTH, 1.8, -obsS);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      group.add(pillar);
      obstacles.push({
        id: this.nextObsId++,
        kind: 'pillar',
        sStart: obsS - 0.72,
        sEnd: obsS + 0.72,
        lane: blockedLane,
        halfWidth: 0.85,
        requires: 'avoid',
        mesh: pillar,
        hit: false,
      });
      const safeLane: Lane = blockedLane === 0 ? (Math.random() < 0.5 ? -1 : 1) : 0;
      this.spawnCoinLine(group, coins, origin, forward, right, 3.2, length - 2.6, safeLane * LANE_WIDTH, 5, 1.1);
    } else if (!includeIdolTemple) {
      // Safe coin line
      if (Math.random() < 0.82) {
        const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
        this.spawnCoinLine(group, coins, origin, forward, right, 2.5, length - 2.5, lane * LANE_WIDTH, 6, 1.1);
      }
      // Occasional power-up pickup!
      if (Math.random() < 0.24) {
        const types: PowerUpType[] = ['magnet', 'shield', 'sprint', 'bonus'];
        const pType = types[Math.floor(Math.random() * types.length)];
        const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
        this.spawnPowerUp(group, powerUps, origin, forward, right, length * 0.52, lane * LANE_WIDTH, pType);
      }
    }

    // Scenic starting temple archway, lotus finials & iconic giant stone Temple Elephant!
    if (includeIdolTemple) {
      this.addTempleArchway(group, 1.2);
      const ele = createStoneElephant(this.textures, 0.92);
      ele.position.set(-10.5, -3.2, -13.5);
      ele.rotation.y = 0.25;
      group.add(ele);

      const bL = createBrazier();
      bL.position.set(-3.1, 0.22, -3.5);
      const bR = createBrazier();
      bR.position.set(3.1, 0.22, -3.5);
      group.add(bL, bR);
      braziers.push(bL, bR);
    }
    this.decorateSides(group, braziers, length, false);

    return {
      id: this.nextSegId++,
      group,
      origin: origin.clone(),
      forward: forward.clone(),
      right: right.clone(),
      yaw,
      length,
      kind: 'straight',
      turnType: null,
      turnUsed: false,
      gaps,
      obstacles,
      coins,
      powerUps,
      braziers,
    };
  }

  private buildBridge(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    length: number,
    difficulty: number,
  ): TrackSegment {
    const group = new THREE.Group();
    const yaw = this.yawFromForward(forward);
    group.position.copy(origin);
    group.rotation.y = yaw;

    const obstacles: ObstacleData[] = [];
    const coins: CoinData[] = [];
    const powerUps: PowerUpData[] = [];
    const braziers: THREE.Group[] = [];

    // Wooden rope bridge planks
    const plankCount = Math.floor(length / 1.15);
    for (let i = 0; i < plankCount; i++) {
      const z = -(i * 1.15 + 0.55);
      const w = 5.4 + (Math.random() - 0.5) * 0.35;
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w, 0.32, 0.92), this.woodMat);
      plank.position.set((Math.random() - 0.5) * 0.14, -0.16, z);
      plank.rotation.z = (Math.random() - 0.5) * 0.03;
      plank.receiveShadow = true;
      group.add(plank);
    }

    // Side rope handrails & wooden posts
    const ropeMat = new THREE.MeshStandardMaterial({ color: '#9c7848', roughness: 0.95 });
    for (const side of [-1, 1]) {
      const rope = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, length), ropeMat);
      rope.position.set(side * 2.85, 1.05, -length * 0.5);
      group.add(rope);
      for (let z = 1; z < length; z += 5.2) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 1.55, 6), this.woodMat);
        post.position.set(side * 2.85, 0.55, -z);
        group.add(post);
      }
    }

    // Center coin line or hurdle on bridge
    const lane = ([-1, 0, 1] as Lane[])[Math.floor(Math.random() * 3)];
    if (difficulty > 0.15 && Math.random() < 0.5) {
      const obsS = length * 0.5;
      const hurdle = this.createHurdleObstacle();
      hurdle.scale.x = 0.85;
      hurdle.position.set(0, 0, -obsS);
      group.add(hurdle);
      obstacles.push({
        id: this.nextObsId++,
        kind: 'hurdle',
        sStart: obsS - 0.55,
        sEnd: obsS + 0.55,
        lane: 'all',
        halfWidth: 2.8,
        requires: 'jump',
        mesh: hurdle,
        hit: false,
      });
      this.spawnCoinArc(group, coins, origin, forward, right, obsS - 2.6, obsS + 2.6, lane * LANE_WIDTH * 0.85, 5, 2.3);
    } else {
      this.spawnCoinLine(group, coins, origin, forward, right, 2.5, length - 2.5, 0, 6, 1.15);
    }

    this.decorateSides(group, braziers, length, true);

    return {
      id: this.nextSegId++,
      group,
      origin: origin.clone(),
      forward: forward.clone(),
      right: right.clone(),
      yaw,
      length,
      kind: 'bridge',
      turnType: null,
      turnUsed: false,
      gaps: [],
      obstacles,
      coins,
      powerUps,
      braziers,
    };
  }

  private buildNarrowCliff(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    length: number,
  ): TrackSegment {
    const group = new THREE.Group();
    const yaw = this.yawFromForward(forward);
    group.position.copy(origin);
    group.rotation.y = yaw;

    const coins: CoinData[] = [];
    const powerUps: PowerUpData[] = [];
    const braziers: THREE.Group[] = [];

    // Narrow 1.4-lane crumbling stone ledge on left or right side!
    const side: Lane = Math.random() < 0.5 ? -1 : 1;
    const allowed: Lane[] = side === -1 ? [-1, 0] : [0, 1];
    const centerX = side === -1 ? -LANE_WIDTH * 0.5 : LANE_WIDTH * 0.5;
    const ledgeWidth = 3.2;

    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(ledgeWidth, 2.4, length),
      this.stoneFloorMat,
    );
    deck.position.set(centerX, -1.2, -length * 0.5);
    deck.receiveShadow = true;
    group.add(deck);

    const cliffBody = new THREE.Mesh(
      new THREE.BoxGeometry(ledgeWidth + 0.4, 14, length),
      this.stoneSideMat,
    );
    cliffBody.position.set(centerX, -9.2, -length * 0.5);
    group.add(cliffBody);

    // Subtle warning stones along the drop edge
    const edgeX = side === -1 ? centerX + ledgeWidth * 0.5 - 0.14 : centerX - ledgeWidth * 0.5 + 0.14;
    const edge = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.08, length),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' }),
    );
    edge.position.set(edgeX, 0.04, -length * 0.5);
    group.add(edge);

    // High-reward coin line with gem at the end!
    this.spawnCoinLine(group, coins, origin, forward, right, 2.4, length - 3.6, side * LANE_WIDTH * 0.72, 5, 1.15);
    this.spawnGem(group, coins, origin, forward, right, length - 2.0, side * LANE_WIDTH * 0.72, 1.2, Math.random() < 0.5);

    this.decorateSides(group, braziers, length, true);

    return {
      id: this.nextSegId++,
      group,
      origin: origin.clone(),
      forward: forward.clone(),
      right: right.clone(),
      yaw,
      length,
      kind: 'narrow',
      turnType: null,
      turnUsed: false,
      narrowLanes: allowed,
      gaps: [],
      obstacles: [],
      coins,
      powerUps,
      braziers,
    };
  }

  private buildTurnJunction(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    turnType: Exclude<TurnDirection, null>,
  ): TrackSegment {
    const size = TRACK_WIDTH + 4.4; // generous 11x11 turning plaza!
    const group = new THREE.Group();
    const yaw = this.yawFromForward(forward);
    group.position.copy(origin);
    group.rotation.y = yaw;

    const braziers: THREE.Group[] = [];

    const chevronTex =
      turnType === 'left'
        ? this.textures.turnChevronLeft
        : turnType === 'right'
          ? this.textures.turnChevronRight
          : this.textures.turnChevronBoth;

    const floorMat = new THREE.MeshStandardMaterial({
      map: chevronTex,
      roughness: 0.8,
      emissive: '#92400e',
      emissiveIntensity: 0.16,
    });

    const plaza = new THREE.Mesh(new THREE.BoxGeometry(size, 1.6, size), floorMat);
    plaza.position.set(0, -0.8, -size * 0.5);
    plaza.receiveShadow = true;
    group.add(plaza);

    const base = new THREE.Mesh(new THREE.BoxGeometry(size + 0.5, 16, size + 0.5), this.stoneSideMat);
    base.position.set(0, -9.6, -size * 0.5);
    group.add(base);

    // Back wall barrier with glowing temple trim so player clearly sees the turn!
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(size, 2.2, 1.2), this.mossMat);
    backWall.position.set(0, 1.1, -size + 0.55);
    backWall.castShadow = true;
    group.add(backWall);

    // Side guard walls where you CANNOT turn
    if (turnType === 'right') {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, size), this.mossMat);
      w.position.set(-size * 0.5 + 0.5, 1.0, -size * 0.5);
      group.add(w);
    } else if (turnType === 'left') {
      const w = new THREE.Mesh(new THREE.BoxGeometry(1.0, 2.0, size), this.mossMat);
      w.position.set(size * 0.5 - 0.5, 1.0, -size * 0.5);
      group.add(w);
    }

    // Iconic carved lotus-bud finials framing the turn junction & colossal Stone Elephant!
    for (const sx of [-size * 0.44, size * 0.44]) {
      for (const sz of [-1.2, -size + 1.2]) {
        const fin = createLotusFinial(this.textures, 1.05);
        fin.position.set(sx, 0.05, sz);
        group.add(fin);
      }
    }

    const giantEle = createStoneElephant(this.textures, 0.95);
    giantEle.position.set(-size * 0.5 - 3.6, -2.8, -size - 6.8);
    giantEle.rotation.y = 0.12;
    group.add(giantEle);

    // Ornate sanctuary gate pillar standing beside the elephant (matching reference!)
    const shrinePillar = new THREE.Mesh(new THREE.BoxGeometry(5.2, 13, 5.2), this.mossMat);
    shrinePillar.position.set(size * 0.5 + 1.6, 5.0, -size - 5.2);
    shrinePillar.castShadow = true;
    group.add(shrinePillar);

    // Glowing corner braziers framing the turn entrance
    const b1 = createBrazier();
    b1.position.set(-size * 0.36, 0.05, -0.9);
    const b2 = createBrazier();
    b2.position.set(size * 0.36, 0.05, -0.9);
    group.add(b1, b2);
    braziers.push(b1, b2);

    // Only add short decorative ledge trim along closed edges (next real segment visibly extends out!)
    const trimStub = (dir: -1 | 1) => {
      const col1 = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.2, 0.9), this.mossMat);
      col1.position.set(dir * (size * 0.5 - 0.1), 1.6, -(size * 0.5 - 3.6));
      const col2 = col1.clone();
      col2.position.z = -(size * 0.5 + 3.6);
      group.add(col1, col2);
    };
    if (turnType === 'left' || turnType === 'both') trimStub(-1);
    if (turnType === 'right' || turnType === 'both') trimStub(1);

    const kind =
      turnType === 'left' ? 'turn_left' : turnType === 'right' ? 'turn_right' : 'turn_both';

    return {
      id: this.nextSegId++,
      group,
      origin: origin.clone(),
      forward: forward.clone(),
      right: right.clone(),
      yaw,
      length: size,
      kind,
      turnType,
      turnUsed: false,
      gaps: [],
      obstacles: [],
      coins: [],
      powerUps: [],
      braziers,
    };
  }

  private addDeckBox(
    group: THREE.Group,
    sStart: number,
    sEnd: number,
    width: number,
    mat: THREE.Material,
    withCurbs: boolean,
  ): void {
    const len = sEnd - sStart;
    if (len <= 0.1) return;
    const mid = -(sStart + sEnd) * 0.5;

    const top = new THREE.Mesh(new THREE.BoxGeometry(width, 1.5, len), mat);
    top.position.set(0, -0.75, mid);
    top.receiveShadow = true;
    group.add(top);

    const cliff = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 16, len), this.stoneSideMat);
    cliff.position.set(0, -9.5, mid);
    group.add(cliff);

    if (withCurbs) {
      const curbMat = new THREE.MeshStandardMaterial({
        map: this.textures.stoneSide,
        color: '#a3a888',
        roughness: 0.88,
      });
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(this.curbGeo, curbMat);
        curb.scale.set(1.15, 1.15, len);
        curb.position.set(side * (width * 0.5 - 0.25), 0.24, mid);
        curb.receiveShadow = true;
        group.add(curb);

        // Rhythmic sculpted lotus-bud finials along both curbs!
        for (let s = sStart + 2.2; s < sEnd - 1.4; s += 5.4) {
          const fin = createLotusFinial(this.textures, 0.92);
          fin.position.set(side * (width * 0.5 + 0.05), 0.0, -s);
          group.add(fin);
        }

        // Tiny emerald grass tufts sprouting from mossy cracks
        for (let s = sStart + 1.1; s < sEnd - 0.8; s += 4.3) {
          const tuft = createGrassTuft();
          tuft.position.set(side * (width * 0.5 - 0.85), 0.0, -s);
          group.add(tuft);
        }
      }
    }
  }

  private createHurdleObstacle(): THREE.Group {
    const g = new THREE.Group();
    // Fallen carved log / mossy root barrier across the path (jump over!)
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, TRACK_WIDTH - 0.6, 8), this.woodMat);
    log.rotation.z = Math.PI / 2;
    log.position.y = 0.5;
    log.castShadow = true;
    g.add(log);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH - 0.8, 0.12, 0.9),
      new THREE.MeshBasicMaterial({ color: '#f59e0b' }),
    );
    trim.position.y = 0.96;
    g.add(trim);
    return g;
  }

  private createLowBeamObstacle(): THREE.Group {
    const g = new THREE.Group();
    // Side pillars
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.75, 4.2, 0.95), this.mossMat);
      p.position.set(side * (TRACK_WIDTH * 0.5 - 0.2), 2.1, 0);
      p.castShadow = true;
      g.add(p);
    }
    // Overhead carved stone bar (slide under!)
    const beam = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH + 0.4, 1.55, 0.9), this.stoneSideMat);
    beam.position.set(0, 2.35, 0);
    beam.castShadow = true;
    g.add(beam);

    // Warning stripe along bottom edge + golden carved chevron lintel
    const warn = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH - 0.6, 0.16, 0.96),
      new THREE.MeshBasicMaterial({ color: '#fb923c' }),
    );
    warn.position.set(0, 1.56, 0);
    g.add(warn);

    const goldBand = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_WIDTH + 0.5, 0.16, 0.98),
      this.coinMat,
    );
    goldBand.position.set(0, 2.98, 0);
    g.add(goldBand);
    return g;
  }

  private createFireTrapObstacle(): THREE.Group {
    const g = this.createLowBeamObstacle();
    // Hanging flames beneath the stone arch!
    for (let x = -2.2; x <= 2.2; x += 1.1) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.72, 6), this.flameMat);
      flame.rotation.x = Math.PI;
      flame.position.set(x, 1.68, 0);
      g.add(flame);
    }
    return g;
  }

  private addTempleArchway(group: THREE.Group, s: number): void {
    const arch = new THREE.Group();
    arch.position.set(0, 0, -s);
    for (const side of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.4, 7.2, 1.6), this.mossMat);
      col.position.set(side * 4.1, 3.6, 0);
      col.castShadow = true;
      arch.add(col);
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(10.6, 1.6, 2.0), this.stoneSideMat);
    lintel.position.set(0, 7.6, 0);
    lintel.castShadow = true;
    arch.add(lintel);
    // Golden sun emblem on lintel
    const emblem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 0.85, 0.3, 12),
      this.coinMat,
    );
    emblem.rotation.x = Math.PI / 2;
    emblem.position.set(0, 7.6, 1.05);
    arch.add(emblem);
    group.add(arch);
  }

  private decorateSides(
    group: THREE.Group,
    braziers: THREE.Group[],
    length: number,
    sparse: boolean,
  ): void {
    const step = sparse ? 11 : 8;
    for (let s = 3.5; s < length - 1; s += step) {
      for (const side of [-1, 1]) {
        const dist = 7.2 + Math.random() * 6.5;
        if (Math.random() < 0.72) {
          const tree = createJungleTree(this.textures, 0.85 + Math.random() * 0.65);
          tree.position.set(side * dist, -3.5, -s);
          tree.rotation.y = Math.random() * Math.PI * 2;
          group.add(tree);
        } else if (!sparse && Math.random() < 0.45) {
          const pillar = new THREE.Mesh(
            new THREE.BoxGeometry(2.2, 4.5 + Math.random() * 4.5, 2.2),
            this.mossMat,
          );
          pillar.position.set(side * (dist + 1.2), 0.0, -s);
          group.add(pillar);
        }
      }
    }
    if (!sparse && Math.random() < 0.45) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const b = createBrazier();
      b.position.set(side * 2.95, 0.42, -length * 0.5);
      group.add(b);
      braziers.push(b);
    }
  }

  private toWorld(
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    s: number,
    laneX: number,
    y: number,
  ): THREE.Vector3 {
    return origin
      .clone()
      .addScaledVector(forward, s)
      .addScaledVector(right, laneX)
      .add(new THREE.Vector3(0, y, 0));
  }

  private spawnCoinLine(
    group: THREE.Group,
    coins: CoinData[],
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    sStart: number,
    sEnd: number,
    laneX: number,
    count: number,
    y: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const s = sStart + (sEnd - sStart) * t;
      const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
      mesh.position.set(laneX, y, -s);
      group.add(mesh);
      coins.push({
        mesh,
        localS: s,
        localLaneX: laneX,
        localY: y,
        value: 1,
        isGem: false,
        collected: false,
        worldPos: this.toWorld(origin, forward, right, s, laneX, y),
      });
    }
  }

  private spawnCoinArc(
    group: THREE.Group,
    coins: CoinData[],
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    sStart: number,
    sEnd: number,
    laneX: number,
    count: number,
    peakY: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const s = sStart + (sEnd - sStart) * t;
      const y = 1.0 + Math.sin(t * Math.PI) * (peakY - 0.8);
      const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
      mesh.position.set(laneX, y, -s);
      group.add(mesh);
      coins.push({
        mesh,
        localS: s,
        localLaneX: laneX,
        localY: y,
        value: 1,
        isGem: false,
        collected: false,
        worldPos: this.toWorld(origin, forward, right, s, laneX, y),
      });
    }
  }

  private spawnGem(
    group: THREE.Group,
    coins: CoinData[],
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    s: number,
    laneX: number,
    y: number,
    emerald: boolean,
  ): void {
    const mesh = new THREE.Mesh(this.gemGeo, emerald ? this.emeraldMat : this.rubyMat);
    mesh.position.set(laneX, y, -s);
    group.add(mesh);
    coins.push({
      mesh,
      localS: s,
      localLaneX: laneX,
      localY: y,
      value: emerald ? 3 : 5,
      isGem: true,
      collected: false,
      worldPos: this.toWorld(origin, forward, right, s, laneX, y),
    });
  }

  private spawnPowerUp(
    group: THREE.Group,
    powerUps: PowerUpData[],
    origin: THREE.Vector3,
    forward: THREE.Vector3,
    right: THREE.Vector3,
    s: number,
    laneX: number,
    type: PowerUpType,
  ): void {
    const mesh = createPowerUpMesh(type);
    mesh.position.set(laneX, 1.35, -s);
    group.add(mesh);
    powerUps.push({
      type,
      mesh,
      localS: s,
      localLaneX: laneX,
      localY: 1.35,
      collected: false,
      worldPos: this.toWorld(origin, forward, right, s, laneX, 1.35),
    });
  }
}
