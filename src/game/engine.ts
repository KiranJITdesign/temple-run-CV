import * as THREE from 'three';
import {
  EXPLORER_SKINS,
  type ActivePowerUp,
  type DeathReason,
  type GamePhase,
  type HudSnapshot,
  type Lane,
  type PowerUpType,
  type RunTelemetry,
  type TurnDirection,
  type UpgradeLevels,
} from '../types/game';
import { TempleAudio } from './audio';
import { createDemonMonkey, createHorizonRing, createRunnerRig, type MonkeyRig, type RunnerRig } from './models';
import { createTempleTextures, type TempleTextures } from './textures';
import { LANE_WIDTH, TrackBuilder, type TrackSegment } from './track';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onRunFinished: (summary: {
    score: number;
    distance: number;
    coins: number;
    gemsEarned: number;
    isNewBest: boolean;
  }) => void;
}

export class TempleRunEngine {
  private container: HTMLElement;
  private audio: TempleAudio;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh;
  private textures: TempleTextures;
  private trackBuilder: TrackBuilder;

  private runner: RunnerRig;
  private monkeys: MonkeyRig[] = [];
  private particles: Particle[] = [];
  private particleGeo = new THREE.BoxGeometry(0.18, 0.18, 0.18);

  private segments: TrackSegment[] = [];
  private segmentsSinceTurn = 0;

  private rafId: number | null = null;
  private lastTs = 0;
  private elapsed = 0;
  private lastHudEmit = 0;

  // Game state
  private phase: GamePhase = 'title';
  private curSegIdx = 0;
  private sOnSeg = 4; // distance along current segment
  private lane: Lane = 0;
  private laneX = 0; // smooth world lateral offset
  private posY = 0;
  private velY = 0;
  private isGrounded = true;
  private slideTimer = 0;
  private jumpBufferTimer = 0;
  private queuedTurn: 'left' | 'right' | null = null;
  private queuedTurnTimer = 0;

  // Rotation & camera tracking
  private playerYaw = 0;
  private targetYaw = 0;
  private visualTurnOffset = new THREE.Vector3();
  private shakeTime = 0;
  private shakeStrength = 0;
  private footstepAccum = 0;

  // Scoring & stats
  private distance = 0;
  private scoreFloat = 0;
  private coins = 0;
  private gemsEarned = 0;
  private speed = 9.8;
  private baseStartSpeed = 9.8;
  private maxSpeed = 19.5;
  private jogEnergy = 0;
  private jogMode: 'sprint_boost' | 'pace_control' = 'sprint_boost';
  private sprintCharge = 0; // 0..1 filled by jogging in place!
  private monkeyDanger = 0.25; // 0..1 (1 = monkey catches you)
  private stumbleCooldown = 0;
  private deathReason: DeathReason = null;
  private isNewBest = false;
  private bestScore = 0;
  private saveMeTimer = 0;
  private saveMeCount = 0;
  private availableGems = 0;
  private countdownTimer = 0;
  private lastCountdownInt = 4;
  private statusBanner: string | null = null;
  private statusBannerTimer = 0;

  // Upgrades & power-ups
  private upgrades: UpgradeLevels = { magnet: 0, shield: 0, sprint: 0, multiplier: 0 };
  private magnetTimer = 0;
  private magnetDuration = 8;
  private shieldTimer = 0;
  private shieldDuration = 10;
  private sprintTimer = 0;
  private sprintDuration = 4.5;

  private telemetry: RunTelemetry = this.emptyTelemetry();

  // Temporary math vectors
  private tmpPos = new THREE.Vector3();
  private tmpCamTarget = new THREE.Vector3();
  private tmpLookAt = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();
  private tmpForward = new THREE.Vector3();
  private tmpUp = new THREE.Vector3(0, 1, 0);

  constructor(
    container: HTMLElement,
    audio: TempleAudio,
    initialSkinId: string,
    upgrades: UpgradeLevels,
    bestScore: number,
    availableGems: number,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.audio = audio;
    this.callbacks = callbacks;
    this.upgrades = { ...upgrades };
    this.bestScore = bestScore;
    this.availableGems = availableGems;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Scene & sunlit mossy Indian jungle temple atmosphere (matching reference!)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c0c27c');
    this.scene.fog = new THREE.FogExp2('#b5bc7c', 0.011);

    this.camera = new THREE.PerspectiveCamera(
      62,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.1,
      260,
    );

    // Textures & builder
    this.textures = createTempleTextures();
    this.trackBuilder = new TrackBuilder(this.textures);

    // Sky dome
    const skyGeo = new THREE.SphereGeometry(180, 20, 16);
    const skyMat = new THREE.MeshBasicMaterial({
      map: this.textures.skyBackdrop,
      side: THREE.BackSide,
      fog: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(this.skyMesh);

    // Shimmering sunlit temple lagoon / pond water flanking the causeway below
    const mistPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(480, 480),
      new THREE.MeshStandardMaterial({
        map: this.textures.pondWater,
        roughness: 0.22,
        metalness: 0.35,
      }),
    );
    mistPlane.rotation.x = -Math.PI / 2;
    mistPlane.position.y = -3.8;
    mistPlane.name = 'jungleMist';
    this.scene.add(mistPlane);

    // Colossal jungle trunks, canopy crowns & carved temple sanctuaries
    const horizon = createHorizonRing(this.textures);
    horizon.name = 'horizonRing';
    this.scene.add(horizon);

    // Warm golden-green canopy sunlight filtering through trees
    const hemi = new THREE.HemisphereLight('#fff5c9', '#4a6b30', 1.15);
    this.scene.add(hemi);

    this.sunLight = new THREE.DirectionalLight('#fff0be', 2.1);
    this.sunLight.position.set(22, 34, 18);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 95;
    const d = 26;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    const rim = new THREE.DirectionalLight('#60a5fa', 0.35);
    rim.position.set(-18, 12, -24);
    this.scene.add(rim);

    // Explorer hero
    const skin = EXPLORER_SKINS.find((s) => s.id === initialSkinId) ?? EXPLORER_SKINS[0];
    this.runner = createRunnerRig(skin);
    this.scene.add(this.runner.root);

    // 2 menacing Demon Monkeys chasing right behind!
    const m1 = createDemonMonkey(1.05);
    const m2 = createDemonMonkey(0.88);
    this.monkeys = [m1, m2];
    this.scene.add(m1.root, m2.root);

    this.resetTrack();
    this.bindResize();

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private emptyTelemetry(): RunTelemetry {
    return {
      jumps: 0,
      slides: 0,
      turns: 0,
      laneShifts: 0,
      sprints: 0,
      stumbles: 0,
      powerUps: 0,
    };
  }

  private bindResize(): void {
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  public setSkin(skinId: string): void {
    const skin = EXPLORER_SKINS.find((s) => s.id === skinId);
    if (skin) this.runner.applySkin(skin);
  }

  public setMeta(upgrades: UpgradeLevels, bestScore: number, availableGems: number): void {
    this.upgrades = { ...upgrades };
    this.bestScore = bestScore;
    this.availableGems = availableGems;
  }

  public setJogMode(mode: 'sprint_boost' | 'pace_control'): void {
    this.jogMode = mode;
  }

  public setJogEnergy(energy: number): void {
    this.jogEnergy = Math.max(0, Math.min(1, energy));
  }

  public startNewRun(withCountdown = true): void {
    this.resetTrack();
    this.distance = 0;
    this.scoreFloat = 0;
    this.coins = 0;
    this.gemsEarned = 0;
    this.speed = this.baseStartSpeed;
    this.sprintCharge = 0;
    this.monkeyDanger = 0.25;
    this.stumbleCooldown = 0;
    this.deathReason = null;
    this.isNewBest = false;
    this.saveMeCount = 0;
    this.saveMeTimer = 0;
    this.magnetTimer = 0;
    this.shieldTimer = 0;
    this.sprintTimer = 0;
    this.telemetry = this.emptyTelemetry();
    this.statusBanner = null;
    this.statusBannerTimer = 0;

    if (withCountdown) {
      this.phase = 'countdown';
      this.countdownTimer = 2.6;
      this.lastCountdownInt = 4;
    } else {
      this.phase = 'playing';
      this.showBanner('RUN!');
    }
    this.emitHud();
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.emitHud();
  }

  public togglePause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastTs = performance.now();
      this.emitHud();
    }
  }

  public returnToTitle(): void {
    this.resetTrack();
    this.phase = 'title';
    this.deathReason = null;
    this.emitHud();
  }

  public resurrectPlayer(): boolean {
    if (this.phase !== 'save_me') return false;
    const cost = this.getSaveMeCost();
    if (this.availableGems < cost) return false;
    this.availableGems -= cost;
    this.saveMeCount += 1;

    // Move safely onto start of next valid segment with brief shield!
    let targetIdx = this.curSegIdx;
    const seg = this.segments[targetIdx];
    if (seg && (seg.kind === 'narrow' || seg.gaps.length > 0 || seg.turnType)) {
      if (targetIdx + 1 < this.segments.length) targetIdx += 1;
    }
    this.curSegIdx = targetIdx;
    const safeSeg = this.segments[this.curSegIdx];
    if (safeSeg) {
      this.sOnSeg = 2.5;
      this.playerYaw = safeSeg.yaw;
      this.targetYaw = safeSeg.yaw;
      if (safeSeg.turnType && this.curSegIdx + 1 < this.segments.length) {
        this.curSegIdx += 1;
        this.sOnSeg = 2;
        this.playerYaw = this.segments[this.curSegIdx].yaw;
        this.targetYaw = this.playerYaw;
      }
    }
    this.lane = 0;
    this.laneX = 0;
    this.posY = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.slideTimer = 0;
    this.monkeyDanger = 0.2;
    this.shieldTimer = 4.0;
    this.shieldDuration = 4.0;
    this.deathReason = null;
    this.phase = 'playing';
    this.showBanner('SAVED BY THE IDOL!');
    this.audio.playPowerUp();
    this.spawnBurst(this.runner.root.position, '#38bdf8', 22);
    this.emitHud();
    return true;
  }

  public skipSaveMe(): void {
    if (this.phase !== 'save_me') return;
    this.finalizeGameOver();
  }

  public triggerJump(): void {
    if (this.phase === 'playing') {
      this.jumpBufferTimer = 0.16;
    }
  }

  public triggerSlide(): void {
    if (this.phase !== 'playing') return;
    if (!this.isGrounded) {
      // Fast-fall slam into slide!
      this.velY = Math.min(this.velY, -24);
    }
    this.slideTimer = 1.05;
    this.telemetry.slides += 1;
    this.audio.playSlide();
    this.spawnBurst(this.runner.root.position, '#d6b47c', 6);
  }

  public shiftLane(delta: -1 | 1): void {
    if (this.phase !== 'playing') return;
    const next = Math.max(-1, Math.min(1, this.lane + delta)) as Lane;
    if (next !== this.lane) {
      this.lane = next;
      this.telemetry.laneShifts += 1;
    }
  }

  public setTargetLane(lane: Lane): void {
    if (this.phase !== 'playing') return;
    if (lane !== this.lane) {
      this.lane = lane;
      this.telemetry.laneShifts += 1;
    }
  }

  public triggerTurn(dir: 'left' | 'right'): void {
    if (this.phase !== 'playing') return;
    this.queuedTurn = dir;
    this.queuedTurnTimer = 1.5;

    // Immediately check if we are already inside or very close to a turn junction
    const seg = this.segments[this.curSegIdx];
    if (seg && seg.turnType && !seg.turnUsed) {
      this.tryExecuteTurn(seg, dir);
    }
  }

  public triggerSprintBurst(): void {
    if (this.phase !== 'playing') return;
    if (this.sprintCharge >= 0.85 && this.sprintTimer <= 0.1) {
      this.activatePowerUp('sprint');
      this.sprintCharge = 0;
      this.telemetry.sprints += 1;
      this.showBanner('SOLAR SPRINT!');
    }
  }

  private getSaveMeCost(): number {
    return 1 + this.saveMeCount;
  }

  private showBanner(text: string): void {
    this.statusBanner = text;
    this.statusBannerTimer = 1.4;
  }

  private resetTrack(): void {
    for (const seg of this.segments) {
      this.scene.remove(seg.group);
    }
    this.segments = [];
    this.segmentsSinceTurn = 0;

    const startSegs = this.trackBuilder.createStartingRunway();
    for (const s of startSegs) {
      this.segments.push(s);
      this.scene.add(s.group);
      this.segmentsSinceTurn += 1;
    }

    this.curSegIdx = 0;
    this.sOnSeg = 4;
    this.lane = 0;
    this.laneX = 0;
    this.posY = 0;
    this.velY = 0;
    this.isGrounded = true;
    this.slideTimer = 0;
    this.jumpBufferTimer = 0;
    this.queuedTurn = null;
    this.queuedTurnTimer = 0;
    this.playerYaw = 0;
    this.targetYaw = 0;
    this.visualTurnOffset.set(0, 0, 0);

    this.ensureTrackAhead();
    this.syncRunnerTransform(0);
  }

  private ensureTrackAhead(): void {
    while (this.segments.length - this.curSegIdx < 8) {
      const last = this.segments[this.segments.length - 1];
      let turnChoice: 'straight' | 'left' | 'right' = 'straight';
      if (last.kind === 'turn_left') turnChoice = 'left';
      else if (last.kind === 'turn_right') turnChoice = 'right';
      else if (last.kind === 'turn_both') turnChoice = Math.random() < 0.5 ? 'left' : 'right';

      const difficulty = Math.min(1, this.distance / 1200);
      const next = this.trackBuilder.createNextSegment(
        last,
        turnChoice,
        difficulty,
        this.segmentsSinceTurn,
      );
      if (next.turnType) this.segmentsSinceTurn = 0;
      else this.segmentsSinceTurn += 1;

      this.segments.push(next);
      this.scene.add(next.group);
    }

    // Prune old segments far behind player
    while (this.curSegIdx > 2) {
      const old = this.segments.shift();
      if (old) this.scene.remove(old.group);
      this.curSegIdx -= 1;
    }
  }

  private loop = (ts: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;
    this.elapsed += dt;

    if (this.phase === 'playing') {
      this.stepGameplay(dt);
    } else if (this.phase === 'title' || this.phase === 'calibrating') {
      this.stepTitleDemo(dt);
    } else if (this.phase === 'countdown') {
      this.stepCountdown(dt);
    } else if (this.phase === 'save_me') {
      this.saveMeTimer -= dt;
      if (this.saveMeTimer <= 0) {
        this.finalizeGameOver();
      }
      this.updateParticles(dt);
    } else if (this.phase === 'gameover') {
      this.updateParticles(dt);
    }

    this.animateBraziersAndPickups(dt);
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);

    if (ts - this.lastHudEmit > 65) {
      this.lastHudEmit = ts;
      this.emitHud();
    }
  };

  private stepCountdown(dt: number): void {
    this.countdownTimer -= dt;
    const c = Math.ceil(this.countdownTimer);
    if (c !== this.lastCountdownInt && c > 0 && c <= 3) {
      this.lastCountdownInt = c;
      this.audio.playCountdown(false);
    }
    // Warm up camera behind explorer
    this.syncRunnerTransform(dt);
    this.updateMonkeys(dt);
    if (this.countdownTimer <= 0) {
      this.audio.playCountdown(true);
      this.phase = 'playing';
      this.showBanner('GO!');
      this.emitHud();
    }
  }

  private stepTitleDemo(dt: number): void {
    // Auto-playing scenic Temple Run demo behind the title menu!
    const demoSpeed = 9.5;
    const seg = this.segments[this.curSegIdx];
    if (!seg) return;

    // Auto-jump obstacles & gaps
    for (const gap of seg.gaps) {
      if (this.isGrounded && this.sOnSeg > gap.sStart - 1.8 && this.sOnSeg < gap.sStart) {
        this.velY = 13.5;
        this.isGrounded = false;
      }
    }
    for (const obs of seg.obstacles) {
      if (obs.sStart > this.sOnSeg && obs.sStart - this.sOnSeg < 3.6) {
        if (obs.requires === 'jump' && this.isGrounded) {
          this.velY = 13.5;
          this.isGrounded = false;
        } else if (obs.requires === 'slide' && this.slideTimer <= 0) {
          this.slideTimer = 0.72;
        } else if (obs.requires === 'avoid' && obs.lane === this.lane) {
          this.lane = obs.lane === 0 ? 1 : 0;
        }
      }
    }
    // Auto-turn at junctions
    if (seg.turnType && !seg.turnUsed && this.sOnSeg >= seg.length * 0.42) {
      this.executeTurnToNextSegment(seg);
    }

    this.advancePhysics(dt, demoSpeed);
    this.syncRunnerTransform(dt);
    this.updateMonkeys(dt);
    this.updateParticles(dt);
  }

  private stepGameplay(dt: number): void {
    // Banner timer
    if (this.statusBannerTimer > 0) {
      this.statusBannerTimer -= dt;
      if (this.statusBannerTimer <= 0) this.statusBanner = null;
    }

    // Power-up timers
    if (this.magnetTimer > 0) this.magnetTimer = Math.max(0, this.magnetTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.sprintTimer > 0) this.sprintTimer = Math.max(0, this.sprintTimer - dt);
    if (this.stumbleCooldown > 0) this.stumbleCooldown = Math.max(0, this.stumbleCooldown - dt);
    if (this.queuedTurnTimer > 0) {
      this.queuedTurnTimer -= dt;
      if (this.queuedTurnTimer <= 0) this.queuedTurn = null;
    }
    if (this.jumpBufferTimer > 0) {
      this.jumpBufferTimer -= dt;
    }

    // Jog-in-place builds sprint charge (or controls pace if selected!)
    if (this.jogEnergy > 0.25) {
      this.sprintCharge = Math.min(1, this.sprintCharge + dt * this.jogEnergy * 0.28);
    } else {
      this.sprintCharge = Math.max(0, this.sprintCharge - dt * 0.04);
    }

    // Gentle speed ramp with distance + sprint boost
    const difficulty = Math.min(1, this.distance / 2200);
    let targetSpeed = this.baseStartSpeed + difficulty * (this.maxSpeed - this.baseStartSpeed);
    if (this.jogMode === 'pace_control') {
      targetSpeed *= 0.72 + this.jogEnergy * 0.45;
    } else if (this.jogEnergy > 0.35) {
      targetSpeed *= 1 + this.jogEnergy * 0.14;
    }
    if (this.sprintTimer > 0) {
      targetSpeed = Math.max(targetSpeed * 1.42, 22);
    }
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * 4);

    // Slowly recover monkey distance when running cleanly
    if (this.stumbleCooldown <= 0) {
      this.monkeyDanger = Math.max(0.18, this.monkeyDanger - dt * 0.045);
    }

    // Jump buffer execution
    if (this.jumpBufferTimer > 0 && this.isGrounded) {
      this.velY = 14.4;
      this.isGrounded = false;
      this.slideTimer = 0;
      this.jumpBufferTimer = 0;
      this.telemetry.jumps += 1;
      this.audio.playJump();
      this.spawnBurst(this.runner.root.position, '#e7cf9e', 7);
    }

    // Current segment checks
    const seg = this.segments[this.curSegIdx];
    if (!seg) return;

    // Auto-turn while Sprint Boosting!
    if (seg.turnType && !seg.turnUsed) {
      if (this.sprintTimer > 0 && this.sOnSeg >= seg.length * 0.42) {
        this.executeTurnToNextSegment(seg);
      } else if (this.queuedTurn && this.sOnSeg >= 0.8) {
        this.tryExecuteTurn(seg, this.queuedTurn);
      }
    }

    // Advance forward motion & gravity
    this.advancePhysics(dt, this.speed);

    // Score & distance
    const distDelta = this.speed * dt;
    this.distance += distDelta;
    this.scoreFloat += distDelta * this.getScoreMultiplier() * 1.4;

    // Check hazards, gaps, narrow cliff edges, coins, and power-ups
    this.checkCollisions();
    this.syncRunnerTransform(dt);
    this.updateMonkeys(dt);
    this.updateParticles(dt);

    // Footstep sound synced to ground run cycle
    if (this.isGrounded && this.slideTimer <= 0) {
      this.footstepAccum += distDelta;
      if (this.footstepAccum >= 3.2) {
        this.footstepAccum = 0;
        this.audio.playFootstep(false);
        this.spawnDust(this.runner.root.position);
      }
    }
  }

  private advancePhysics(dt: number, moveSpeed: number): void {
    this.sOnSeg += moveSpeed * dt;

    // Smooth lane lateral interpolation
    const targetLaneX = this.lane * LANE_WIDTH;
    this.laneX += (targetLaneX - this.laneX) * Math.min(1, dt * 14);

    // Gravity (smooth jump arc matched to relaxed running pace)
    const gravity = 32;
    if (!this.isGrounded) {
      this.velY -= gravity * dt;
      this.posY += this.velY * dt;
      if (this.posY <= 0) {
        this.posY = 0;
        this.velY = 0;
        this.isGrounded = true;
        if (this.phase === 'playing') {
          this.audio.playFootstep(true);
          this.spawnBurst(this.runner.root.position, '#d8be8f', 6);
        }
      }
    }

    if (this.slideTimer > 0) {
      this.slideTimer = Math.max(0, this.slideTimer - dt);
    }

    // Check segment transition
    const seg = this.segments[this.curSegIdx];
    if (seg && this.sOnSeg >= seg.length) {
      if (seg.turnType && !seg.turnUsed) {
        // Missed a mandatory 90° turn!
        if (this.phase === 'playing') {
          if (this.shieldTimer > 0) {
            this.consumeShield();
            this.executeTurnToNextSegment(seg);
          } else {
            this.triggerDeath('missed_turn');
            return;
          }
        } else {
          this.executeTurnToNextSegment(seg);
        }
      } else {
        this.sOnSeg -= seg.length;
        this.curSegIdx += 1;
        this.ensureTrackAhead();
      }
    }

    // Shortest-angle yaw lerp for silky 90° turns!
    let yawDiff = this.targetYaw - this.playerYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.playerYaw += yawDiff * Math.min(1, dt * 11);
  }

  private tryExecuteTurn(seg: TrackSegment, dir: 'left' | 'right'): void {
    const nextSeg = this.segments[this.curSegIdx + 1];
    if (!nextSeg) return;

    // Check if the player's requested direction matches the generated branch!
    const validLeft = seg.turnType === 'left' || seg.turnType === 'both';
    const validRight = seg.turnType === 'right' || seg.turnType === 'both';

    if ((dir === 'left' && !validLeft) || (dir === 'right' && !validRight)) {
      // Wrong way — stumble slightly instead of unfair instant death
      if (this.stumbleCooldown <= 0) {
        this.registerStumble('Wrong turn!');
      }
      this.queuedTurn = null;
      return;
    }

    // Wait until player enters the plaza (so it feels snappy and cinematic!)
    if (this.sOnSeg < seg.length * 0.14) return;

    // If T-junction and next generated branch goes the other way, rebuild next branch to match player choice!
    if (seg.turnType === 'both') {
      const wantDirVec =
        dir === 'left' ? seg.right.clone().negate() : seg.right.clone();
      if (nextSeg.forward.dot(wantDirVec) < 0.8) {
        // Rebuild upcoming segments starting from this choice!
        for (let i = this.curSegIdx + 1; i < this.segments.length; i++) {
          this.scene.remove(this.segments[i].group);
        }
        this.segments.splice(this.curSegIdx + 1);
        const diff = Math.min(1, this.distance / 1200);
        const newNext = this.trackBuilder.createNextSegment(seg, dir, diff, 1);
        this.segments.push(newNext);
        this.scene.add(newNext.group);
        this.ensureTrackAhead();
      }
    }

    this.executeTurnToNextSegment(seg);
    this.queuedTurn = null;
    this.queuedTurnTimer = 0;
    this.telemetry.turns += 1;
    this.audio.playTurn();
    this.showBanner(dir === 'left' ? 'TURN LEFT!' : 'TURN RIGHT!');
  }

  private executeTurnToNextSegment(seg: TrackSegment): void {
    const oldWorld = this.runner.root.position.clone();
    seg.turnUsed = true;
    this.curSegIdx += 1;
    this.sOnSeg = 0.6;
    const next = this.segments[this.curSegIdx];
    if (next) {
      this.targetYaw = next.yaw;
      this.ensureTrackAhead();
      const newWorld = next.origin
        .clone()
        .addScaledVector(next.forward, this.sOnSeg)
        .addScaledVector(next.right, this.laneX);
      newWorld.y = this.posY;
      this.visualTurnOffset.copy(oldWorld).sub(newWorld);
    }
  }

  private checkCollisions(): void {
    const seg = this.segments[this.curSegIdx];
    if (!seg) return;

    const invincible = this.sprintTimer > 0;

    // 1. Gap pitfall check
    if (!invincible && this.isGrounded) {
      for (const gap of seg.gaps) {
        if (this.sOnSeg > gap.sStart + 0.35 && this.sOnSeg < gap.sEnd - 0.35) {
          if (this.shieldTimer > 0) {
            this.consumeShield();
            this.velY = 14.5;
            this.isGrounded = false;
          } else {
            this.triggerDeath('pit');
            return;
          }
        }
      }
    }

    // 2. Narrow cliff-edge check
    if (!invincible && seg.kind === 'narrow' && seg.narrowLanes) {
      if (!seg.narrowLanes.includes(this.lane) && Math.abs(this.laneX - this.lane * LANE_WIDTH) < 0.7) {
        if (this.isGrounded && this.sOnSeg > 1.2 && this.sOnSeg < seg.length - 1.2) {
          // Grace nudge back toward ledge if shield is active
          if (this.shieldTimer > 0) {
            this.consumeShield();
            this.lane = seg.narrowLanes[0];
          } else {
            this.registerStumble('Edge slip!');
            this.lane = seg.narrowLanes.includes(0) ? 0 : seg.narrowLanes[0];
          }
        }
      }
    }

    // 3. Obstacle collisions
    for (const obs of seg.obstacles) {
      if (obs.hit) continue;
      if (this.sOnSeg < obs.sStart || this.sOnSeg > obs.sEnd) continue;

      if (obs.requires === 'jump') {
        if (this.posY < 0.78) {
          obs.hit = true;
          if (invincible) {
            obs.mesh.visible = false;
            this.spawnBurst(this.runner.root.position, '#fb923c', 14);
          } else if (this.shieldTimer > 0) {
            this.consumeShield();
            obs.mesh.visible = false;
          } else {
            this.triggerDeath('obstacle');
            return;
          }
        }
      } else if (obs.requires === 'slide') {
        if (this.slideTimer <= 0 && this.posY < 0.5) {
          obs.hit = true;
          if (invincible) {
            obs.mesh.visible = false;
            this.spawnBurst(this.runner.root.position, '#fb923c', 14);
          } else if (this.shieldTimer > 0) {
            this.consumeShield();
          } else {
            this.triggerDeath('obstacle');
            return;
          }
        }
      } else if (obs.requires === 'avoid' && obs.lane !== 'all') {
        const obsX = obs.lane * LANE_WIDTH;
        if (Math.abs(this.laneX - obsX) < obs.halfWidth + 0.25) {
          obs.hit = true;
          if (invincible) {
            obs.mesh.visible = false;
            this.spawnBurst(this.runner.root.position, '#fb923c', 16);
          } else if (this.shieldTimer > 0) {
            this.consumeShield();
            obs.mesh.visible = false;
          } else {
            this.registerStumble('Pillar graze!');
          }
        }
      }
    }

    // 4. Coins & Gems (check current + next segment for smooth magnet pull!)
    const runnerWorld = this.runner.root.position;
    const magnetRange = this.magnetTimer > 0 ? 11.5 : 1.55;
    for (let i = this.curSegIdx; i <= Math.min(this.segments.length - 1, this.curSegIdx + 1); i++) {
      const s = this.segments[i];
      for (const coin of s.coins) {
        if (coin.collected) continue;
        const dist = coin.worldPos.distanceTo(runnerWorld);
        if (this.magnetTimer > 0 && dist < magnetRange && !coin.isGem) {
          coin.worldPos.lerp(runnerWorld.clone().add(new THREE.Vector3(0, 1.0, 0)), 0.32);
          coin.mesh.position.copy(s.group.worldToLocal(coin.worldPos.clone()));
          coin.mesh.scale.multiplyScalar(0.9);
        }
        if (dist < (coin.isGem ? 1.85 : 1.75) || (this.magnetTimer > 0 && dist < magnetRange && !coin.isGem && dist < 3.4)) {
          coin.collected = true;
          coin.mesh.visible = false;
          if (coin.isGem) {
            this.gemsEarned += 1;
            this.availableGems += 1;
            this.scoreFloat += 150 * this.getScoreMultiplier();
            this.audio.playCoin(true);
            this.spawnBurst(coin.worldPos, '#34d399', 14);
          } else {
            this.coins += coin.value;
            this.scoreFloat += 25 * coin.value * this.getScoreMultiplier();
            this.audio.playCoin(false);
            this.spawnBurst(coin.worldPos, '#fde047', 6);
          }
        }
      }

      // 5. Power-ups
      for (const pu of s.powerUps) {
        if (pu.collected) continue;
        if (pu.worldPos.distanceTo(runnerWorld) < 2.1) {
          pu.collected = true;
          pu.mesh.visible = false;
          this.activatePowerUp(pu.type);
          this.telemetry.powerUps += 1;
          this.spawnBurst(pu.worldPos, '#ffffff', 16);
        }
      }
    }
  }

  private activatePowerUp(type: PowerUpType): void {
    this.audio.playPowerUp();
    if (type === 'magnet') {
      this.magnetDuration = 8 + this.upgrades.magnet * 2.5;
      this.magnetTimer = this.magnetDuration;
      this.showBanner('COIN MAGNET!');
    } else if (type === 'shield') {
      this.shieldDuration = 10 + this.upgrades.shield * 3;
      this.shieldTimer = this.shieldDuration;
      this.showBanner('IDOL SHIELD!');
    } else if (type === 'sprint') {
      this.sprintDuration = 4.5 + this.upgrades.sprint * 1.2;
      this.sprintTimer = this.sprintDuration;
      this.showBanner('SOLAR SPRINT!');
    } else if (type === 'bonus') {
      this.coins += 25;
      this.scoreFloat += 350 * this.getScoreMultiplier();
      this.showBanner('+25 BONUS COINS!');
    }
  }

  private consumeShield(): void {
    this.shieldTimer = 0;
    this.shake(0.32, 0.35);
    this.audio.playShieldBreak();
    this.spawnBurst(this.runner.root.position.clone().add(new THREE.Vector3(0, 1, 0)), '#38bdf8', 22);
    this.showBanner('SHIELD SAVED YOU!');
  }

  private registerStumble(reason: string): void {
    this.stumbleCooldown = 1.6;
    this.telemetry.stumbles += 1;
    this.monkeyDanger = Math.min(1, this.monkeyDanger + 0.48);
    this.shake(0.38, 0.45);
    this.audio.playStumble();
    this.showBanner(reason);

    if (this.monkeyDanger >= 0.98) {
      this.triggerDeath('monkey');
    }
  }

  private triggerDeath(reason: DeathReason): void {
    this.deathReason = reason;
    this.shake(0.55, 0.6);
    this.audio.playMonkeyScreech(1);
    this.spawnBurst(this.runner.root.position, '#ef4444', 18);

    const saveCost = this.getSaveMeCost();
    if (this.availableGems >= saveCost) {
      this.phase = 'save_me';
      this.saveMeTimer = 5.0;
    } else {
      this.finalizeGameOver();
    }
    this.emitHud();
  }

  private finalizeGameOver(): void {
    this.phase = 'gameover';
    const finalScore = Math.floor(this.scoreFloat);
    this.isNewBest = finalScore > this.bestScore;
    if (this.isNewBest) this.bestScore = finalScore;
    this.audio.playGameOver();
    this.callbacks.onRunFinished({
      score: finalScore,
      distance: Math.floor(this.distance),
      coins: this.coins,
      gemsEarned: this.gemsEarned,
      isNewBest: this.isNewBest,
    });
    this.emitHud();
  }

  private getScoreMultiplier(): number {
    return 1 + this.upgrades.multiplier + Math.floor(this.distance / 250);
  }

  private syncRunnerTransform(dt: number): void {
    const seg = this.segments[this.curSegIdx];
    if (!seg) return;

    // Smoothly decay visual offset after 90° cornering so transitions are zero-pop!
    this.visualTurnOffset.multiplyScalar(Math.max(0, 1 - dt * 13));

    // World position on track
    this.tmpPos
      .copy(seg.origin)
      .addScaledVector(seg.forward, this.sOnSeg)
      .addScaledVector(seg.right, this.laneX)
      .add(this.visualTurnOffset);
    this.tmpPos.y = this.posY;

    this.runner.root.position.copy(this.tmpPos);
    this.runner.root.rotation.y = this.playerYaw;

    // Animate explorer limbs
    const runPhase = this.elapsed * (this.speed * 0.72);
    if (!this.isGrounded) {
      this.runner.body.position.y = 1.05;
      this.runner.body.rotation.x = 0.22;
      this.runner.leftLeg.rotation.x = 0.65;
      this.runner.rightLeg.rotation.x = -0.55;
      this.runner.leftArm.rotation.x = -1.2;
      this.runner.rightArm.rotation.x = -1.0;
    } else if (this.slideTimer > 0) {
      this.runner.body.position.y = 0.45;
      this.runner.body.rotation.x = -0.95;
      this.runner.leftLeg.rotation.x = 1.25;
      this.runner.rightLeg.rotation.x = 0.95;
      this.runner.leftArm.rotation.x = 0.5;
      this.runner.rightArm.rotation.x = -0.5;
    } else {
      const bob = Math.abs(Math.sin(runPhase)) * 0.14;
      this.runner.body.position.y = 0.98 + bob;
      this.runner.body.rotation.x = 0.18 + (this.sprintTimer > 0 ? 0.18 : 0);
      this.runner.leftLeg.rotation.x = Math.sin(runPhase) * 0.85;
      this.runner.rightLeg.rotation.x = -Math.sin(runPhase) * 0.85;
      this.runner.leftArm.rotation.x = -Math.sin(runPhase) * 0.82;
      this.runner.rightArm.rotation.x = Math.sin(runPhase) * 0.82;
    }

    // Subtle banking tilt when shifting lanes
    const bank = THREE.MathUtils.clamp((this.lane * LANE_WIDTH - this.laneX) * 0.16, -0.25, 0.25);
    this.runner.body.rotation.z += (bank - this.runner.body.rotation.z) * Math.min(1, dt * 12);

    // Power-up visuals
    this.runner.shieldBubble.visible = this.shieldTimer > 0;
    if (this.shieldTimer > 0) {
      this.runner.shieldBubble.rotation.y += dt * 1.5;
      const pulse = 0.24 + Math.sin(this.elapsed * 8) * 0.08;
      (this.runner.shieldBubble.material as THREE.MeshBasicMaterial).opacity = pulse;
    }

    this.runner.magnetRing.visible = this.magnetTimer > 0;
    if (this.magnetTimer > 0) {
      this.runner.magnetRing.rotation.z += dt * 4.5;
    }

    this.runner.sprintAura.visible = this.sprintTimer > 0;
    if (this.sprintTimer > 0) {
      this.runner.sprintAura.rotation.z += dt * 9;
    }
  }

  private updateMonkeys(dt: number): void {
    const seg = this.segments[this.curSegIdx];
    if (!seg) return;

    this.tmpForward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    this.tmpRight.crossVectors(this.tmpForward, this.tmpUp).normalize();

    const baseBack = 5.4 - this.monkeyDanger * 3.0;
    this.monkeys.forEach((m, idx) => {
      const distBack = baseBack + idx * 1.1;
      const sideOffset = idx === 0 ? -0.95 : 1.05;
      m.root.position
        .copy(this.runner.root.position)
        .addScaledVector(this.tmpForward, -distBack)
        .addScaledVector(this.tmpRight, sideOffset * 0.72 + Math.sin(this.elapsed * 2 + idx) * 0.25);
      m.root.position.y = Math.abs(Math.sin(this.elapsed * 11 + idx * 1.7)) * 0.45;
      m.root.rotation.y = this.playerYaw;

      const phase = this.elapsed * 12 + idx * 2;
      m.leftArm.rotation.x = Math.sin(phase) * 0.9 - 0.5;
      m.rightArm.rotation.x = -Math.sin(phase) * 0.9 - 0.5;
      m.leftLeg.rotation.x = -Math.sin(phase) * 0.7;
      m.rightLeg.rotation.x = Math.sin(phase) * 0.7;
      m.body.rotation.x = 0.35 + Math.sin(phase * 2) * 0.08 * dt * 60 * 0.08;
    });
  }

  private updateCamera(dt: number): void {
    this.tmpForward.set(-Math.sin(this.playerYaw), 0, -Math.cos(this.playerYaw));
    this.tmpRight.crossVectors(this.tmpForward, this.tmpUp).normalize();

    if (this.phase === 'title') {
      // Dramatic sweeping showcase angle on the title screen!
      const sway = Math.sin(this.elapsed * 0.55) * 2.2;
      this.tmpCamTarget
        .copy(this.runner.root.position)
        .addScaledVector(this.tmpForward, -8.8)
        .addScaledVector(this.tmpRight, sway)
        .add(new THREE.Vector3(0, 4.4, 0));
      this.tmpLookAt
        .copy(this.runner.root.position)
        .addScaledVector(this.tmpForward, 8)
        .add(new THREE.Vector3(0, 1.5, 0));
    } else {
      const sprintPull = this.sprintTimer > 0 ? 1.4 : 0;
      this.tmpCamTarget
        .copy(this.runner.root.position)
        .addScaledVector(this.tmpForward, -(8.4 + sprintPull))
        .add(new THREE.Vector3(0, 4.9, 0));
      this.tmpLookAt
        .copy(this.runner.root.position)
        .addScaledVector(this.tmpForward, 10.5)
        .add(new THREE.Vector3(0, 1.35, 0));
    }

    this.camera.position.lerp(this.tmpCamTarget, Math.min(1, dt * 8.5));

    // Dynamic FOV punch during Sprint Boost!
    const targetFov = this.sprintTimer > 0 ? 74 : 62 + Math.min(6, (this.speed - this.baseStartSpeed) * 0.35);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 6);
    this.camera.updateProjectionMatrix();

    // Camera shake
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      this.camera.position.x += (Math.random() - 0.5) * this.shakeStrength;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeStrength;
    }

    this.camera.lookAt(this.tmpLookAt);

    // Keep sky dome and shadow sun centered on runner
    this.skyMesh.position.copy(this.runner.root.position);
    this.sunLight.position.set(
      this.runner.root.position.x + 22,
      this.runner.root.position.y + 34,
      this.runner.root.position.z + 18,
    );
    this.sunLight.target.position.copy(this.runner.root.position);
    const mist = this.scene.getObjectByName('jungleMist');
    if (mist) {
      mist.position.x = this.runner.root.position.x;
      mist.position.z = this.runner.root.position.z;
    }
    const horizon = this.scene.getObjectByName('horizonRing');
    if (horizon) {
      horizon.position.x = this.runner.root.position.x;
      horizon.position.z = this.runner.root.position.z;
    }
  }

  private animateBraziersAndPickups(dt: number): void {
    for (let i = this.curSegIdx; i < Math.min(this.segments.length, this.curSegIdx + 5); i++) {
      const seg = this.segments[i];
      for (const coin of seg.coins) {
        if (coin.collected) continue;
        coin.mesh.rotation.y += dt * (coin.isGem ? 2.8 : 3.2);
      }
      for (const pu of seg.powerUps) {
        if (pu.collected) continue;
        pu.mesh.rotation.y += dt * 2.4;
        pu.mesh.position.y = pu.localY + Math.sin(this.elapsed * 3.8 + pu.localS) * 0.22;
      }
      for (const b of seg.braziers) {
        const f = b.getObjectByName('flame');
        if (f) {
          const s = 0.88 + Math.sin(this.elapsed * 16 + b.id) * 0.16;
          f.scale.set(1, s, 1);
        }
      }
    }
  }

  private spawnDust(pos: THREE.Vector3): void {
    this.spawnParticle(
      pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.1, 0.3)),
      new THREE.Vector3((Math.random() - 0.5) * 1.4, 1.4 + Math.random() * 1.0, (Math.random() - 0.5) * 1.4),
      '#d9c39b',
      0.38,
      2.2,
    );
  }

  private spawnBurst(pos: THREE.Vector3, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      this.spawnParticle(
        pos.clone().add(new THREE.Vector3(0, 0.6, 0)),
        new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          2.2 + Math.random() * 4.5,
          (Math.random() - 0.5) * 6.5,
        ),
        color,
        0.5 + Math.random() * 0.25,
        12,
      );
    }
  }

  private spawnParticle(
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    color: string,
    maxLife: number,
    gravity: number,
  ): void {
    if (this.particles.length > 90) return;
    const mesh = new THREE.Mesh(
      this.particleGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 }),
    );
    mesh.position.copy(origin);
    this.scene.add(mesh);
    this.particles.push({ mesh, vel, life: maxLife, maxLife, gravity });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += dt * 4;
      p.mesh.rotation.y += dt * 4;
      const t = p.life / p.maxLife;
      p.mesh.scale.setScalar(t);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = t;
    }
  }

  private shake(duration: number, strength: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeStrength = Math.max(this.shakeStrength, strength);
  }

  private getUpcomingTurn(): { dir: TurnDirection; urgency: number } {
    let dist = 0;
    for (let i = this.curSegIdx; i < Math.min(this.segments.length, this.curSegIdx + 3); i++) {
      const seg = this.segments[i];
      if (seg.turnType && !seg.turnUsed) {
        const remaining = i === this.curSegIdx ? seg.length * 0.55 - this.sOnSeg : dist + seg.length * 0.25;
        if (remaining < 26) {
          return {
            dir: seg.turnType,
            urgency: Math.max(0, Math.min(1, 1 - remaining / 24)),
          };
        }
      }
      dist += i === this.curSegIdx ? seg.length - this.sOnSeg : seg.length;
    }
    return { dir: null, urgency: 0 };
  }

  private emitHud(): void {
    const activePowerUps: ActivePowerUp[] = [];
    if (this.magnetTimer > 0) {
      activePowerUps.push({ type: 'magnet', remaining: this.magnetTimer, duration: this.magnetDuration });
    }
    if (this.shieldTimer > 0) {
      activePowerUps.push({ type: 'shield', remaining: this.shieldTimer, duration: this.shieldDuration });
    }
    if (this.sprintTimer > 0) {
      activePowerUps.push({ type: 'sprint', remaining: this.sprintTimer, duration: this.sprintDuration });
    }

    const turn = this.getUpcomingTurn();
    const saveMeCost = this.getSaveMeCost();

    this.callbacks.onHudUpdate({
      phase: this.phase,
      score: Math.floor(this.scoreFloat),
      distance: Math.floor(this.distance),
      coins: this.coins,
      gemsEarned: this.gemsEarned,
      multiplier: this.getScoreMultiplier(),
      speedPct: Math.min(100, Math.round((this.speed / this.maxSpeed) * 100)),
      sprintCharge: this.sprintCharge,
      monkeyDanger: this.monkeyDanger,
      activePowerUps,
      upcomingTurn: turn.dir,
      upcomingTurnUrgency: turn.urgency,
      countdownValue: Math.max(1, Math.ceil(this.countdownTimer)),
      saveMeTimer: Math.max(0, this.saveMeTimer),
      saveMeCost,
      canSaveMe: this.availableGems >= saveMeCost,
      deathReason: this.deathReason,
      isNewBest: this.isNewBest,
      telemetry: { ...this.telemetry },
      lane: this.lane,
      statusBanner: this.statusBanner,
    });
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
