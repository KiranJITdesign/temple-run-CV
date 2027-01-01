export type GamePhase =
  | 'title'
  | 'calibrating'
  | 'countdown'
  | 'playing'
  | 'paused'
  | 'save_me'
  | 'gameover';

export type Lane = -1 | 0 | 1;

export type PowerUpType = 'magnet' | 'shield' | 'sprint' | 'bonus';

export type TurnDirection = 'left' | 'right' | 'both' | null;

export type PoseActionType =
  | 'JUMP'
  | 'SLIDE'
  | 'TURN_LEFT'
  | 'TURN_RIGHT'
  | 'LANE_LEFT'
  | 'LANE_CENTER'
  | 'LANE_RIGHT'
  | 'SPRINT'
  | 'RESURRECT';

export type DeathReason = 'pit' | 'obstacle' | 'missed_turn' | 'monkey' | null;

export type ControlMode = 'camera' | 'keyboard';

export interface UpgradeLevels {
  magnet: number;     // 0..5
  shield: number;     // 0..5
  sprint: number;     // 0..5
  multiplier: number; // 0..5
}

export interface ExplorerSkin {
  id: string;
  name: string;
  cost: number;
  shirt: string;
  pants: string;
  hat: string;
  accent: string;
  skinTone: string;
  badge: string;
}

export interface GameSettings {
  muted: boolean;
  cameraEnabled: boolean;
  showSkeleton: boolean;
  handsUpJump: boolean;
  jogMode: 'sprint_boost' | 'pace_control';
  sensitivity: number; // 0.6 (less sensitive) .. 1.6 (very sensitive)
  mirrorCamera: boolean;
}

export interface SaveData {
  highScore: number;
  bestDistance: number;
  totalCoins: number;
  gems: number;
  totalRuns: number;
  upgrades: UpgradeLevels;
  unlockedSkins: string[];
  selectedSkin: string;
  settings: GameSettings;
}

export interface ActivePowerUp {
  type: 'magnet' | 'shield' | 'sprint';
  remaining: number;
  duration: number;
}

export interface RunTelemetry {
  jumps: number;
  slides: number;
  turns: number;
  laneShifts: number;
  sprints: number;
  stumbles: number;
  powerUps: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  distance: number;
  coins: number;
  gemsEarned: number;
  multiplier: number;
  speedPct: number;
  sprintCharge: number; // 0..1
  monkeyDanger: number; // 0..1 (1 = right behind player)
  activePowerUps: ActivePowerUp[];
  upcomingTurn: TurnDirection;
  upcomingTurnUrgency: number; // 0..1
  countdownValue: number;
  saveMeTimer: number;
  saveMeCost: number;
  canSaveMe: boolean;
  deathReason: DeathReason;
  isNewBest: boolean;
  telemetry: RunTelemetry;
  lane: Lane;
  statusBanner: string | null;
}

export type VisionStatus =
  | 'idle'
  | 'loading_model'
  | 'requesting_camera'
  | 'ready'
  | 'calibrating'
  | 'error'
  | 'no_person';

export type TrackingMode = 'none' | 'pose_ai' | 'motion';

export type InputSource = 'webcam' | 'ipcam' | 'video' | 'phone_remote' | 'none';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
  isVirtual: boolean;
}

export interface PoseDebugSnapshot {
  status: VisionStatus;
  trackingMode: TrackingMode;
  inputSource: InputSource;
  activeCameraLabel: string | null;
  errorMessage: string | null;
  confidence: number;
  fps: number;
  calibrated: boolean;
  calibrationProgress: number; // 0..1
  lastAction: PoseActionType | null;
  lastActionAt: number;
  laneEstimate: Lane;
  isCrouching: boolean;
  isJumping: boolean;
  leftArmRaised: boolean;
  rightArmRaised: boolean;
  bothHandsUp: boolean;
  jogEnergy: number; // 0..1
  hipOffsetX: number; // normalized offset from baseline
  bodyDeltaY: number; // normalized vertical offset (+ up, - down)
}

export const EXPLORER_SKINS: ExplorerSkin[] = [
  {
    id: 'scout',
    name: 'Maya Scout',
    cost: 0,
    shirt: '#d9a45b',
    pants: '#4b3b2c',
    hat: '#6b4226',
    accent: '#e85d3f',
    skinTone: '#e2b18d',
    badge: 'Classic',
  },
  {
    id: 'relic',
    name: 'Jade Relic',
    cost: 250,
    shirt: '#2a9d8f',
    pants: '#263937',
    hat: '#1f5e57',
    accent: '#f4c95d',
    skinTone: '#c68b63',
    badge: 'Forest',
  },
  {
    id: 'sunseeker',
    name: 'Sun Seeker',
    cost: 500,
    shirt: '#f4a261',
    pants: '#5d3427',
    hat: '#c84b31',
    accent: '#fff3b0',
    skinTone: '#d49a6a',
    badge: 'Solar',
  },
  {
    id: 'obsidian',
    name: 'Shadow Guide',
    cost: 900,
    shirt: '#2b2d42',
    pants: '#1a1b26',
    hat: '#3f37c9',
    accent: '#ffd166',
    skinTone: '#9d6b53',
    badge: 'Mythic',
  },
];

export const UPGRADE_META: Record<
  keyof UpgradeLevels,
  { name: string; desc: string; baseCost: number; stepCost: number; icon: string }
> = {
  magnet: {
    name: 'Coin Magnet',
    desc: 'Longer golden pull radius duration',
    baseCost: 120,
    stepCost: 140,
    icon: 'magnet',
  },
  shield: {
    name: 'Idol Shield',
    desc: 'Extended stone barrier protection',
    baseCost: 140,
    stepCost: 160,
    icon: 'shield',
  },
  sprint: {
    name: 'Solar Sprint',
    desc: 'Longer invincible blazing dash',
    baseCost: 160,
    stepCost: 180,
    icon: 'zap',
  },
  multiplier: {
    name: 'Score Idol',
    desc: 'Permanent base score multiplier +1',
    baseCost: 180,
    stepCost: 220,
    icon: 'flame',
  },
};

export function getUpgradeCost(key: keyof UpgradeLevels, currentLevel: number): number {
  const meta = UPGRADE_META[key];
  return meta.baseCost + currentLevel * meta.stepCost;
}
