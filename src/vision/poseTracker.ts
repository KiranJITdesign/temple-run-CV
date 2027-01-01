import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { Lane, PoseActionType, PoseDebugSnapshot, VisionStatus } from '../types/game';

// MediaPipe Pose landmark indices
const LM = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

const SKELETON_CONNECTIONS: Array<[number, number]> = [
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  [LM.LEFT_HIP, LM.LEFT_KNEE],
  [LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.RIGHT_HIP, LM.RIGHT_KNEE],
  [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
];

interface CalibrationBaseline {
  centerX: number;
  shoulderY: number;
  hipY: number;
  torsoHeight: number;
  shoulderWidth: number;
}

export interface PoseTrackerOptions {
  sensitivity: number;
  handsUpJump: boolean;
  mirror: boolean;
  showSkeleton: boolean;
  onAction: (action: PoseActionType) => void;
  onLaneChange: (lane: Lane) => void;
  onJogEnergy: (energy: number) => void;
  onDebug: (snapshot: PoseDebugSnapshot) => void;
  onCalibrated?: () => void;
}

const LOCAL_WASM_PATH = '/mediapipe/wasm';
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private useMotionFallback = false;
  private motionCanvas: HTMLCanvasElement | null = null;
  private prevGrayFrame: Uint8Array | null = null;
  private motionSmoothX = 0.5;
  private motionSmoothY = 0.5;
  private motionBaseX = 0.5;
  private video: HTMLVideoElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private running = false;
  private lastVideoTime = -1;
  private lastFrameTs = 0;
  private fpsSmooth = 0;
  private lastDebugEmit = 0;

  private status: VisionStatus = 'idle';
  private errorMessage: string | null = null;

  private baseline: CalibrationBaseline | null = null;
  private calibrating = false;
  private calibrationSamples: Array<{
    centerX: number;
    shoulderY: number;
    hipY: number;
    torsoHeight: number;
    shoulderWidth: number;
  }> = [];
  private calibrationStartMs = 0;
  private readonly calibrationDurationMs = 1500;

  // Smoothed state
  private smoothCenterX = 0.5;
  private smoothShoulderY = 0.4;
  private smoothHipY = 0.65;
  private prevBodyY = 0.5;
  private prevFrameMs = 0;
  private smoothedVelY = 0;
  private lastLandmarks: NormalizedLandmark[] | null = null;

  // Action cooldowns / hysteresis
  private lastJumpAt = 0;
  private lastSlideAt = 0;
  private lastTurnLeftAt = 0;
  private lastTurnRightAt = 0;
  private lastSprintAt = 0;
  private lastResurrectAt = 0;
  private isCrouching = false;
  private isJumping = false;
  private currentLane: Lane = 0;
  private leftArmRaised = false;
  private rightArmRaised = false;
  private bothHandsUp = false;
  private lastAction: PoseActionType | null = null;
  private lastActionAt = 0;
  private confidence = 0;

  // Jog bobbing detector
  private bobHistory: Array<{ t: number; y: number }> = [];
  private jogEnergy = 0;

  private opts: PoseTrackerOptions;

  constructor(opts: PoseTrackerOptions) {
    this.opts = opts;
  }

  public updateOptions(partial: Partial<PoseTrackerOptions>): void {
    this.opts = { ...this.opts, ...partial };
  }

  public attachElements(video: HTMLVideoElement | null, canvas: HTMLCanvasElement | null): void {
    this.video = video;
    this.overlayCanvas = canvas;
    if (this.video && this.stream && this.video.srcObject !== this.stream) {
      this.video.srcObject = this.stream;
      void this.video.play().catch(() => {});
    }
  }

  public isRunning(): boolean {
    return this.running;
  }

  public isCalibrated(): boolean {
    return this.baseline !== null;
  }

  public async start(): Promise<boolean> {
    if (this.running) return true;
    this.errorMessage = null;

    try {
      this.setStatus('requesting_camera');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API is unavailable in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      this.stream = stream;

      if (this.video) {
        this.video.srcObject = stream;
        await this.video.play();
      }

      if (!this.landmarker && !this.useMotionFallback) {
        this.setStatus('loading_model');
        try {
          let vision;
          try {
            vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
          } catch {
            vision = await FilesetResolver.forVisionTasks(CDN_WASM_PATH);
          }

          try {
            this.landmarker = await PoseLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: MODEL_URL,
                delegate: 'GPU',
              },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.48,
              minPosePresenceConfidence: 0.48,
              minTrackingConfidence: 0.42,
            });
          } catch {
            this.landmarker = await PoseLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: MODEL_URL,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numPoses: 1,
              minPoseDetectionConfidence: 0.48,
              minPosePresenceConfidence: 0.48,
              minTrackingConfidence: 0.42,
            });
          }
        } catch (mpErr) {
          // Gracefully fall back to built-in webcam optical motion tracking so camera play STILL works offline!
          console.warn('MediaPipe PoseLandmarker unavailable, switching to motion tracking:', mpErr);
          this.useMotionFallback = true;
          this.motionCanvas = document.createElement('canvas');
          this.motionCanvas.width = 64;
          this.motionCanvas.height = 48;
          this.prevGrayFrame = null;
        }
      }

      this.running = true;
      this.lastVideoTime = -1;
      this.lastFrameTs = performance.now();
      this.setStatus(this.baseline ? 'ready' : 'calibrating');
      if (!this.baseline && !this.useMotionFallback) {
        this.startCalibration();
      } else if (this.useMotionFallback) {
        this.baseline = { centerX: 0.5, shoulderY: 0.45, hipY: 0.7, torsoHeight: 0.25, shoulderWidth: 0.2 };
        this.setStatus('ready');
      }
      this.loop();
      return true;
    } catch (err) {
      let msg = 'Camera access failed. Check browser permissions.';
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError') msg = 'Camera permission denied. Allow webcam in browser settings.';
        else if (err.name === 'NotFoundError') msg = 'No webcam found on this device.';
        else if (err.name === 'NotReadableError') msg = 'Webcam is already in use by another app.';
        else msg = err.message || err.name;
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      } else if (typeof err === 'string' && err.trim().length > 0) {
        msg = err;
      }
      this.errorMessage = msg;
      this.stopStream();
      this.setStatus('error');
      this.emitDebug(performance.now());
      return false;
    }
  }

  public startCalibration(): void {
    this.calibrating = true;
    this.calibrationSamples = [];
    this.calibrationStartMs = performance.now();
    this.setStatus('calibrating');
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopStream();
    this.setStatus('idle');
    this.emitDebug(performance.now());
  }

  public dispose(): void {
    this.stop();
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
  }

  private stopStream(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
  }

  private setStatus(status: VisionStatus): void {
    this.status = status;
  }

  private fireAction(action: PoseActionType, now: number): void {
    this.lastAction = action;
    this.lastActionAt = now;
    this.opts.onAction(action);
  }

  private loop = (): void => {
    if (!this.running) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    if (!this.video || this.video.readyState < 2) {
      return;
    }

    if (this.video.currentTime === this.lastVideoTime) return;
    this.lastVideoTime = this.video.currentTime;

    const dtMs = Math.max(1, now - this.lastFrameTs);
    this.lastFrameTs = now;
    const instantFps = 1000 / dtMs;
    this.fpsSmooth = this.fpsSmooth === 0 ? instantFps : this.fpsSmooth * 0.85 + instantFps * 0.15;

    if (this.useMotionFallback) {
      this.processMotionFallback(now);
      if (now - this.lastDebugEmit > 60) this.emitDebug(now);
      return;
    }

    if (!this.landmarker) return;

    let landmarks: NormalizedLandmark[] | null = null;
    try {
      const result = this.landmarker.detectForVideo(this.video, now);
      if (result.landmarks && result.landmarks.length > 0) {
        landmarks = result.landmarks[0];
      }
    } catch {
      return;
    }

    this.lastLandmarks = landmarks;
    if (!landmarks) {
      this.confidence = 0;
      this.jogEnergy = Math.max(0, this.jogEnergy - 0.04);
      this.opts.onJogEnergy(this.jogEnergy);
      if (!this.calibrating) this.setStatus('no_person');
      this.drawOverlay(null, now);
      if (now - this.lastDebugEmit > 80) this.emitDebug(now);
      return;
    }

    this.processPose(landmarks, now);
    this.drawOverlay(landmarks, now);

    if (now - this.lastDebugEmit > 60) {
      this.emitDebug(now);
    }
  };

  private processMotionFallback(now: number): void {
    if (!this.video || !this.motionCanvas) return;
    const mw = this.motionCanvas.width;
    const mh = this.motionCanvas.height;
    const mctx = this.motionCanvas.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;

    mctx.drawImage(this.video, 0, 0, mw, mh);
    const frame = mctx.getImageData(0, 0, mw, mh).data;
    const gray = new Uint8Array(mw * mh);
    for (let i = 0; i < mw * mh; i++) {
      gray[i] = (frame[i * 4] * 77 + frame[i * 4 + 1] * 150 + frame[i * 4 + 2] * 29) >> 8;
    }

    if (!this.prevGrayFrame) {
      this.prevGrayFrame = gray;
      return;
    }

    let sumW = 0;
    let sumX = 0;
    let sumY = 0;
    let topMotion = 0;
    let bottomMotion = 0;
    let leftMotion = 0;
    let rightMotion = 0;

    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const idx = y * mw + x;
        const diff = Math.abs(gray[idx] - this.prevGrayFrame[idx]);
        if (diff > 20) {
          const sx = this.opts.mirror ? mw - 1 - x : x;
          sumW += diff;
          sumX += sx * diff;
          sumY += y * diff;
          if (y < mh * 0.32) topMotion += diff;
          if (y > mh * 0.65) bottomMotion += diff;
          if (sx < mw * 0.25) leftMotion += diff;
          if (sx > mw * 0.75) rightMotion += diff;
        }
      }
    }
    this.prevGrayFrame = gray;

    const sens = Math.max(0.55, Math.min(1.8, this.opts.sensitivity));
    const motionLevel = sumW / (mw * mh * 14);
    this.jogEnergy = this.jogEnergy * 0.84 + Math.min(1, motionLevel * 0.8 * sens) * 0.16;
    this.opts.onJogEnergy(this.jogEnergy);

    if (sumW > 1800) {
      const cx = sumX / sumW / mw;
      const cy = sumY / sumW / mh;
      this.motionSmoothX += (cx - this.motionSmoothX) * 0.35;
      this.motionSmoothY += (cy - this.motionSmoothY) * 0.35;
      this.confidence = Math.min(1, motionLevel * 0.9);

      const dx = this.motionSmoothX - this.motionBaseX;
      const laneThresh = 0.12 / sens;
      const nextLane: Lane = dx < -laneThresh ? -1 : dx > laneThresh ? 1 : 0;
      if (nextLane !== this.currentLane) {
        this.currentLane = nextLane;
        this.opts.onLaneChange(nextLane);
      }

      if (topMotion > bottomMotion * 1.45 && topMotion > 18000 / sens && now - this.lastJumpAt > 620) {
        this.lastJumpAt = now;
        this.isJumping = true;
        this.fireAction('JUMP', now);
      } else if (bottomMotion > topMotion * 1.65 && bottomMotion > 20000 / sens && now - this.lastSlideAt > 620) {
        this.lastSlideAt = now;
        this.isCrouching = true;
        this.fireAction('SLIDE', now);
      } else {
        this.isJumping = false;
        this.isCrouching = false;
      }

      if (leftMotion > rightMotion * 1.9 && leftMotion > 16000 / sens && now - this.lastTurnLeftAt > 650) {
        this.lastTurnLeftAt = now;
        this.fireAction('TURN_LEFT', now);
      } else if (rightMotion > leftMotion * 1.9 && rightMotion > 16000 / sens && now - this.lastTurnRightAt > 650) {
        this.lastTurnRightAt = now;
        this.fireAction('TURN_RIGHT', now);
      }
    }

    this.drawOverlay(null, now);
    this.setStatus('ready');
  }

  private processPose(lm: NormalizedLandmark[], now: number): void {
    const ls = lm[LM.LEFT_SHOULDER];
    const rs = lm[LM.RIGHT_SHOULDER];
    const lh = lm[LM.LEFT_HIP];
    const rh = lm[LM.RIGHT_HIP];
    const lw = lm[LM.LEFT_WRIST];
    const rw = lm[LM.RIGHT_WRIST];
    const nose = lm[LM.NOSE];

    const visValues = [ls.visibility ?? 0.5, rs.visibility ?? 0.5, lh.visibility ?? 0.5, rh.visibility ?? 0.5];
    this.confidence = visValues.reduce((a, b) => a + b, 0) / visValues.length;

    const hipVisible = (lh.visibility ?? 0.5) > 0.35 && (rh.visibility ?? 0.5) > 0.35;
    const rawShoulderX = (ls.x + rs.x) * 0.5;
    const rawShoulderY = (ls.y + rs.y) * 0.5;
    const rawHipX = hipVisible ? (lh.x + rh.x) * 0.5 : rawShoulderX;
    const rawHipY = hipVisible ? (lh.y + rh.y) * 0.5 : rawShoulderY + 0.25;
    const shoulderWidth = Math.max(0.08, Math.abs(ls.x - rs.x));
    const torsoHeight = Math.max(0.12, Math.abs(rawHipY - rawShoulderY));

    // Mirror X coordinate so leaning player's right moves right on screen
    const centerXRaw = this.opts.mirror ? 1 - (rawShoulderX * 0.65 + rawHipX * 0.35) : rawShoulderX * 0.65 + rawHipX * 0.35;

    // Collect calibration samples
    if (this.calibrating) {
      if (this.confidence > 0.38) {
        this.calibrationSamples.push({
          centerX: centerXRaw,
          shoulderY: rawShoulderY,
          hipY: rawHipY,
          torsoHeight,
          shoulderWidth,
        });
      }
      if (
        now - this.calibrationStartMs >= this.calibrationDurationMs &&
        this.calibrationSamples.length >= 6
      ) {
        const n = this.calibrationSamples.length;
        const sum = this.calibrationSamples.reduce(
          (acc, s) => ({
            centerX: acc.centerX + s.centerX,
            shoulderY: acc.shoulderY + s.shoulderY,
            hipY: acc.hipY + s.hipY,
            torsoHeight: acc.torsoHeight + s.torsoHeight,
            shoulderWidth: acc.shoulderWidth + s.shoulderWidth,
          }),
          { centerX: 0, shoulderY: 0, hipY: 0, torsoHeight: 0, shoulderWidth: 0 },
        );
        this.baseline = {
          centerX: sum.centerX / n,
          shoulderY: sum.shoulderY / n,
          hipY: sum.hipY / n,
          torsoHeight: Math.max(0.14, sum.torsoHeight / n),
          shoulderWidth: Math.max(0.1, sum.shoulderWidth / n),
        };
        this.smoothCenterX = this.baseline.centerX;
        this.smoothShoulderY = this.baseline.shoulderY;
        this.smoothHipY = this.baseline.hipY;
        this.calibrating = false;
        this.setStatus('ready');
        this.opts.onCalibrated?.();
      }
      return;
    }

    if (!this.baseline) {
      this.startCalibration();
      return;
    }

    this.setStatus('ready');

    // EMA smoothing
    const alpha = 0.42;
    this.smoothCenterX += (centerXRaw - this.smoothCenterX) * alpha;
    this.smoothShoulderY += (rawShoulderY - this.smoothShoulderY) * alpha;
    this.smoothHipY += (rawHipY - this.smoothHipY) * alpha;

    const sens = Math.max(0.55, Math.min(1.8, this.opts.sensitivity));
    const scaleY = this.baseline.torsoHeight;

    // Positive bodyDeltaY = moved UP (smaller image Y)
    const bodyDeltaY = (this.baseline.shoulderY - this.smoothShoulderY) / scaleY;
    const bodyVelDt = this.prevFrameMs > 0 ? Math.max(0.016, (now - this.prevFrameMs) / 1000) : 0.033;
    const rawVelY = (this.prevBodyY - this.smoothShoulderY) / (scaleY * bodyVelDt);
    this.smoothedVelY = this.smoothedVelY * 0.55 + rawVelY * 0.45;
    this.prevBodyY = this.smoothShoulderY;
    this.prevFrameMs = now;

    // Horizontal offset relative to calibrated center (+ = screen right, - = screen left)
    const offsetX = this.smoothCenterX - this.baseline.centerX;
    const laneThreshold = Math.max(0.055, (this.baseline.shoulderWidth * 0.42) / sens);

    let newLane: Lane = 0;
    if (offsetX < -laneThreshold) newLane = -1;
    else if (offsetX > laneThreshold) newLane = 1;
    else if (this.currentLane === -1 && offsetX < -laneThreshold * 0.62) newLane = -1;
    else if (this.currentLane === 1 && offsetX > laneThreshold * 0.62) newLane = 1;

    if (newLane !== this.currentLane) {
      this.currentLane = newLane;
      this.opts.onLaneChange(newLane);
      if (newLane === -1) this.fireAction('LANE_LEFT', now);
      else if (newLane === 1) this.fireAction('LANE_RIGHT', now);
      else this.fireAction('LANE_CENTER', now);
    }

    // Arm raise detection (in screen-mirrored space!)
    // MediaPipe's LEFT_WRIST is the user's anatomical left hand.
    // When mirrored (selfie view), raising anatomical RIGHT arm appears on the RIGHT side of screen.
    // Wait: let's check both anatomical wrist relative to its own shoulder/nose AND side extension!
    const wristLScreenX = this.opts.mirror ? 1 - lw.x : lw.x;
    const wristRScreenX = this.opts.mirror ? 1 - rw.x : rw.x;
    const shLScreenX = this.opts.mirror ? 1 - ls.x : ls.x;
    const shRScreenX = this.opts.mirror ? 1 - rs.x : rs.x;

    // User's hand on the LEFT half of mirrored screen vs RIGHT half of mirrored screen
    const leftSideRaised =
      (wristLScreenX < shLScreenX - 0.11 / sens && Math.abs(lw.y - ls.y) < scaleY * 0.72) ||
      (wristRScreenX < shRScreenX - 0.14 / sens && Math.abs(rw.y - rs.y) < scaleY * 0.68);
    const rightSideRaised =
      (wristRScreenX > shRScreenX + 0.11 / sens && Math.abs(rw.y - rs.y) < scaleY * 0.72) ||
      (wristLScreenX > shLScreenX + 0.14 / sens && Math.abs(lw.y - ls.y) < scaleY * 0.68);

    const bothHandsOverhead =
      lw.y < Math.min(ls.y, nose.y) - 0.04 &&
      rw.y < Math.min(rs.y, nose.y) - 0.04;

    // Remember: screen left vs screen right!
    // In selfie mirrored view: raising user's LEFT arm puts it on the LEFT side of screen (smaller mirrored x)
    this.leftArmRaised = this.opts.mirror ? leftSideRaised : rightSideRaised;
    this.rightArmRaised = this.opts.mirror ? rightSideRaised : leftSideRaised;
    this.bothHandsUp = bothHandsOverhead;

    // Detect Resurrect / Jump (both hands up OR upward body hop)
    const jumpDispThresh = 0.16 / sens;
    const jumpVelThresh = 1.45 / sens;
    const jumpTriggered =
      (bodyDeltaY > jumpDispThresh && this.smoothedVelY > jumpVelThresh * 0.55) ||
      this.smoothedVelY > jumpVelThresh ||
      (this.opts.handsUpJump && bothHandsOverhead);

    if (bothHandsOverhead && now - this.lastResurrectAt > 900) {
      this.lastResurrectAt = now;
      this.opts.onAction('RESURRECT');
    }

    if (jumpTriggered && now - this.lastJumpAt > 560) {
      this.isJumping = true;
      this.lastJumpAt = now;
      this.fireAction('JUMP', now);
    } else if (bodyDeltaY < jumpDispThresh * 0.55 && !bothHandsOverhead) {
      this.isJumping = false;
    }

    // Detect Slide / Crouch (body drops down below calibrated baseline)
    const crouchThresh = -0.22 / sens;
    if (bodyDeltaY < crouchThresh && !bothHandsOverhead) {
      if (!this.isCrouching && now - this.lastSlideAt > 540) {
        this.isCrouching = true;
        this.lastSlideAt = now;
        this.fireAction('SLIDE', now);
      }
    } else if (bodyDeltaY > crouchThresh * 0.55) {
      this.isCrouching = false;
    }

    // Detect 90° Turn gestures (extended arm OR strong sharp lean)
    const turnLeanThresh = laneThreshold * 1.95;
    const wantTurnLeft = !bothHandsOverhead && (this.leftArmRaised || offsetX < -turnLeanThresh);
    const wantTurnRight = !bothHandsOverhead && (this.rightArmRaised || offsetX > turnLeanThresh);

    if (wantTurnLeft && !wantTurnRight && now - this.lastTurnLeftAt > 520) {
      this.lastTurnLeftAt = now;
      this.fireAction('TURN_LEFT', now);
    } else if (wantTurnRight && !wantTurnLeft && now - this.lastTurnRightAt > 520) {
      this.lastTurnRightAt = now;
      this.fireAction('TURN_RIGHT', now);
    }

    // Jog-in-place energy detector (vertical oscillation in last 1.2s)
    this.bobHistory.push({ t: now, y: rawShoulderY });
    while (this.bobHistory.length > 0 && now - this.bobHistory[0].t > 1200) {
      this.bobHistory.shift();
    }
    if (this.bobHistory.length >= 6) {
      let totalTravel = 0;
      for (let i = 1; i < this.bobHistory.length; i++) {
        totalTravel += Math.abs(this.bobHistory[i].y - this.bobHistory[i - 1].y);
      }
      const normalizedTravel = totalTravel / (scaleY * 1.15);
      const rawEnergy = Math.max(0, Math.min(1, (normalizedTravel - 0.18) * 1.55 * sens));
      this.jogEnergy = this.jogEnergy * 0.8 + rawEnergy * 0.2;
      this.opts.onJogEnergy(this.jogEnergy);

      if (this.jogEnergy > 0.72 && now - this.lastSprintAt > 2400) {
        this.lastSprintAt = now;
        this.fireAction('SPRINT', now);
      }
    }
  }

  private drawOverlay(lm: NormalizedLandmark[] | null, now: number): void {
    const canvas = this.overlayCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Draw lane zone guides if calibrated
    if (this.baseline) {
      const sens = Math.max(0.55, Math.min(1.8, this.opts.sensitivity));
      const laneThresh = Math.max(0.055, (this.baseline.shoulderWidth * 0.42) / sens);
      const cx = this.baseline.centerX * w;
      const lx = (this.baseline.centerX - laneThresh) * w;
      const rx = (this.baseline.centerX + laneThresh) * w;
      const baseY = this.baseline.shoulderY * h;
      const jumpY = (this.baseline.shoulderY - (0.16 / sens) * this.baseline.torsoHeight) * h;
      const crouchY = (this.baseline.shoulderY + (0.22 / sens) * this.baseline.torsoHeight) * h;

      // Active lane highlight
      ctx.fillStyle = 'rgba(255, 209, 92, 0.12)';
      if (this.currentLane === -1) ctx.fillRect(0, 0, lx, h);
      else if (this.currentLane === 1) ctx.fillRect(rx, 0, w - rx, h);
      else ctx.fillRect(lx, 0, rx - lx, h);

      // Vertical lane dividers
      ctx.strokeStyle = 'rgba(255, 214, 120, 0.42)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, h);
      ctx.stroke();

      // Jump / Crouch horizontal thresholds
      ctx.strokeStyle = 'rgba(94, 234, 212, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, jumpY);
      ctx.lineTo(w, jumpY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
      ctx.beginPath();
      ctx.moveTo(0, crouchY);
      ctx.lineTo(w, crouchY);
      ctx.stroke();

      // Neutral shoulder baseline
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 28, baseY);
      ctx.lineTo(cx + 28, baseY);
      ctx.stroke();
    }

    // Draw skeleton
    if (lm && this.opts.showSkeleton) {
      const toX = (x: number) => (this.opts.mirror ? 1 - x : x) * w;
      const toY = (y: number) => y * h;

      ctx.lineCap = 'round';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = this.isJumping
        ? '#5eead4'
        : this.isCrouching
          ? '#fb923c'
          : '#fde047';

      for (const [a, b] of SKELETON_CONNECTIONS) {
        const p1 = lm[a];
        const p2 = lm[b];
        if ((p1.visibility ?? 0.5) < 0.25 || (p2.visibility ?? 0.5) < 0.25) continue;
        ctx.beginPath();
        ctx.moveTo(toX(p1.x), toY(p1.y));
        ctx.lineTo(toX(p2.x), toY(p2.y));
        ctx.stroke();
      }

      // Joints
      const joints = [
        LM.NOSE,
        LM.LEFT_SHOULDER,
        LM.RIGHT_SHOULDER,
        LM.LEFT_ELBOW,
        LM.RIGHT_ELBOW,
        LM.LEFT_WRIST,
        LM.RIGHT_WRIST,
        LM.LEFT_HIP,
        LM.RIGHT_HIP,
        LM.LEFT_KNEE,
        LM.RIGHT_KNEE,
      ];
      for (const idx of joints) {
        const p = lm[idx];
        if ((p.visibility ?? 0.5) < 0.25) continue;
        const isWrist = idx === LM.LEFT_WRIST || idx === LM.RIGHT_WRIST;
        ctx.fillStyle = isWrist && (this.leftArmRaised || this.rightArmRaised || this.bothHandsUp)
          ? '#38bdf8'
          : '#fef08a';
        ctx.beginPath();
        ctx.arc(toX(p.x), toY(p.y), isWrist ? 4.5 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Calibration progress ring
    if (this.calibrating) {
      const progress = Math.min(1, (now - this.calibrationStartMs) / this.calibrationDurationMs);
      ctx.fillStyle = 'rgba(15, 12, 8, 0.42)';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = 'bold 11px Outfit, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('HOLD STILL', w / 2, h / 2 + 4);
    }

    // Action flash border
    if (this.lastAction && now - this.lastActionAt < 260) {
      const alpha = 1 - (now - this.lastActionAt) / 260;
      ctx.strokeStyle = `rgba(253, 224, 71, ${alpha * 0.9})`;
      ctx.lineWidth = 6;
      ctx.strokeRect(3, 3, w - 6, h - 6);
    }
  }

  private emitDebug(now: number): void {
    this.lastDebugEmit = now;
    const calibrationProgress = this.calibrating
      ? Math.min(1, (now - this.calibrationStartMs) / this.calibrationDurationMs)
      : this.baseline
        ? 1
        : 0;
    const hipOffsetX = this.baseline ? this.smoothCenterX - this.baseline.centerX : 0;
    const bodyDeltaY = this.baseline
      ? (this.baseline.shoulderY - this.smoothShoulderY) / this.baseline.torsoHeight
      : 0;

    this.opts.onDebug({
      status: this.status,
      errorMessage: this.errorMessage,
      confidence: this.confidence,
      fps: Math.round(this.fpsSmooth),
      calibrated: this.baseline !== null,
      calibrationProgress,
      lastAction: now - this.lastActionAt < 850 ? this.lastAction : null,
      lastActionAt: this.lastActionAt,
      laneEstimate: this.currentLane,
      isCrouching: this.isCrouching,
      isJumping: this.isJumping,
      leftArmRaised: this.leftArmRaised,
      rightArmRaised: this.rightArmRaised,
      bothHandsUp: this.bothHandsUp,
      jogEnergy: this.jogEnergy,
      hipOffsetX,
      bodyDeltaY,
    });
  }

  public getLastLandmarks(): NormalizedLandmark[] | null {
    return this.lastLandmarks;
  }
}
