import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision';
import type {
  CameraDeviceOption,
  InputSource,
  Lane,
  PoseActionType,
  PoseDebugSnapshot,
  TrackingMode,
  VisionStatus,
} from '../types/game';

const VIRTUAL_CAM_REGEX = /link to windows|phone link|v2025|virtual|obs|iriun|droidcam|manycam|snap camera|camo/i;

// Full 33-point MediaPipe BlazePose landmark indices (matching reference visualization!)
const LM = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

const SKELETON_CONNECTIONS: Array<[number, number]> = [
  // Torso
  [LM.LEFT_SHOULDER, LM.RIGHT_SHOULDER],
  [LM.LEFT_SHOULDER, LM.LEFT_HIP],
  [LM.RIGHT_SHOULDER, LM.RIGHT_HIP],
  [LM.LEFT_HIP, LM.RIGHT_HIP],
  // Left arm & hand
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.LEFT_WRIST, LM.LEFT_PINKY],
  [LM.LEFT_WRIST, LM.LEFT_INDEX],
  [LM.LEFT_WRIST, LM.LEFT_THUMB],
  [LM.LEFT_PINKY, LM.LEFT_INDEX],
  // Right arm & hand
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  [LM.RIGHT_WRIST, LM.RIGHT_PINKY],
  [LM.RIGHT_WRIST, LM.RIGHT_INDEX],
  [LM.RIGHT_WRIST, LM.RIGHT_THUMB],
  [LM.RIGHT_PINKY, LM.RIGHT_INDEX],
  // Left leg & foot triangle
  [LM.LEFT_HIP, LM.LEFT_KNEE],
  [LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.LEFT_ANKLE, LM.LEFT_HEEL],
  [LM.LEFT_ANKLE, LM.LEFT_FOOT_INDEX],
  [LM.LEFT_HEEL, LM.LEFT_FOOT_INDEX],
  // Right leg & foot triangle
  [LM.RIGHT_HIP, LM.RIGHT_KNEE],
  [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
  [LM.RIGHT_ANKLE, LM.RIGHT_HEEL],
  [LM.RIGHT_ANKLE, LM.RIGHT_FOOT_INDEX],
  [LM.RIGHT_HEEL, LM.RIGHT_FOOT_INDEX],
];

// Key joints labeled with green index numbers when IDs are visible (clean & crisp!)
const LABELED_INDICES = new Set<number>([
  0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32,
]);

interface CalibrationBaseline {
  centerX: number;
  shoulderY: number;
  torsoHeight: number;
  shoulderWidth: number;
}

export interface PoseTrackerOptions {
  sensitivity: number;
  handsUpJump: boolean;
  mirror: boolean;
  showSkeleton: boolean;
  showLandmarkIds?: boolean;
  onAction: (action: PoseActionType) => void;
  onLaneChange: (lane: Lane) => void;
  onJogEnergy: (energy: number) => void;
  onDebug: (snapshot: PoseDebugSnapshot) => void;
  onCalibrated?: () => void;
}

const BASE = import.meta.env.BASE_URL || '/';
const LOCAL_WASM_PATH = `${BASE}mediapipe/wasm`;
const CDN_WASM_PATH = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const LOCAL_MODEL_URL = `${BASE}mediapipe/models/pose_landmarker_lite.task`;
const CDN_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private trackingMode: TrackingMode = 'none';
  private inputSource: InputSource = 'none';
  private preferredDeviceId: string | null = null;
  private activeCameraLabel: string | null = null;
  private ipCamImg: HTMLImageElement | null = null;
  private videoObjectUrl: string | null = null;
  private startingPromise: Promise<boolean> | null = null;
  private detectErrorStreak = 0;
  private lastDetectTs = 0;

  // Built-in optical motion fallback state (works offline without any AI model!)
  private motionCanvas: HTMLCanvasElement | null = null;
  private prevGrayFrame: Uint8Array | null = null;
  private motionSmoothX = 0.5;
  private motionSmoothY = 0.5;
  private motionBaseX = 0.5;
  private lastMotionIntensity = 0;
  private motionBoxes: Array<{ x: number; y: number }> = [];

  private video: HTMLVideoElement | null = null;
  private overlayCanvas: HTMLCanvasElement | null = null;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private running = false;
  private lastVideoTime = -1;
  private lastFrameTs = 0;
  private streamStartedAt = 0;
  private lastRealFrameAt = 0;
  private lastPlayRetryAt = 0;
  private triedAutoFailover = false;
  private fpsSmooth = 0;
  private lastDebugEmit = 0;

  private status: VisionStatus = 'idle';
  private errorMessage: string | null = null;

  private baseline: CalibrationBaseline | null = null;
  private calibrating = false;
  private calibrationSamples: CalibrationBaseline[] = [];
  private calibrationStartMs = 0;
  private readonly calibrationDurationMs = 1100;
  private readonly calibrationMaxWaitMs = 2600;

  // Smoothed pose state
  private smoothCenterX = 0.5;
  private smoothShoulderY = 0.42;
  private prevBodyY = 0.42;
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

  public getTrackingMode(): TrackingMode {
    return this.trackingMode;
  }

  public setPreferredDevice(deviceId: string | null): void {
    this.preferredDeviceId = deviceId;
  }

  public async listCameras(): Promise<CameraDeviceOption[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => {
          const label = d.label || `Camera ${idx + 1}`;
          return {
            deviceId: d.deviceId,
            label,
            isVirtual: VIRTUAL_CAM_REGEX.test(label),
          };
        });
    } catch {
      return [];
    }
  }

  public injectExternalAction(action: PoseActionType): void {
    this.lastAction = action;
    this.lastActionAt = performance.now();
    this.emitDebug(this.lastActionAt);
  }

  public async startFromVideoFile(file: File): Promise<boolean> {
    this.stop();
    this.errorMessage = null;
    try {
      if (this.videoObjectUrl) URL.revokeObjectURL(this.videoObjectUrl);
      this.videoObjectUrl = URL.createObjectURL(file);
      this.inputSource = 'video';
      this.activeCameraLabel = file.name;

      if (this.video) {
        this.video.srcObject = null;
        this.video.src = this.videoObjectUrl;
        this.video.loop = true;
        this.video.muted = true;
        await this.video.play();
      }

      if (!this.landmarker && this.trackingMode !== 'motion') {
        this.setStatus('loading_model');
        this.emitDebug(performance.now());
        await this.initPoseLandmarker();
      } else if (this.landmarker) {
        this.trackingMode = 'pose_ai';
      }

      this.running = true;
      this.lastVideoTime = -1;
      this.lastDetectTs = 0;
      this.lastFrameTs = performance.now();
      this.baseline = null;
      if (this.trackingMode === 'pose_ai') this.startCalibration();
      else {
        this.enableMotionFallback();
        this.baseline = { centerX: 0.5, shoulderY: 0.45, torsoHeight: 0.25, shoulderWidth: 0.2 };
        this.setStatus('ready');
        this.opts.onCalibrated?.();
      }
      this.emitDebug(performance.now());
      this.loop();
      return true;
    } catch (err) {
      this.errorMessage = err instanceof Error ? err.message : 'Unable to play video file.';
      this.setStatus('error');
      this.emitDebug(performance.now());
      return false;
    }
  }

  public async startFromIpStream(rawUrl: string): Promise<boolean> {
    this.stop();
    this.errorMessage = null;
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      this.errorMessage = 'Enter your IP Webcam URL (e.g. http://192.168.1.5:8080/video).';
      this.setStatus('error');
      this.emitDebug(performance.now());
      return false;
    }

    try {
      this.setStatus('requesting_camera');
      this.emitDebug(performance.now());

      // Route local HTTP MJPEG stream through Vite's LAN proxy so canvas isn't CORS-tainted!
      const proxyUrl = `/api/ipcam?url=${encodeURIComponent(trimmed)}`;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => reject(new Error('IP Camera timed out. Check Wi-Fi & IP address.')), 6500);
        img.onload = () => {
          window.clearTimeout(timer);
          resolve();
        };
        img.onerror = () => {
          window.clearTimeout(timer);
          reject(new Error('Could not connect to IP Camera. Check URL & Wi-Fi.'));
        };
        img.src = proxyUrl;
      });
      this.ipCamImg = img;
      this.inputSource = 'ipcam';
      this.activeCameraLabel = `IP Cam (${trimmed.replace(/^https?:\/\//, '').split('/')[0]})`;

      if (!this.landmarker && this.trackingMode !== 'motion') {
        this.setStatus('loading_model');
        this.emitDebug(performance.now());
        await this.initPoseLandmarker();
      } else if (this.landmarker) {
        this.trackingMode = 'pose_ai';
      }

      this.running = true;
      this.lastDetectTs = 0;
      this.lastFrameTs = performance.now();
      this.baseline = null;
      if (this.trackingMode === 'pose_ai') this.startCalibration();
      else {
        this.enableMotionFallback();
        this.baseline = { centerX: 0.5, shoulderY: 0.45, torsoHeight: 0.25, shoulderWidth: 0.2 };
        this.setStatus('ready');
        this.opts.onCalibrated?.();
      }
      this.emitDebug(performance.now());
      this.loop();
      return true;
    } catch (err) {
      this.ipCamImg = null;
      this.errorMessage = err instanceof Error ? err.message : 'Unable to connect to IP Camera.';
      this.setStatus('error');
      this.emitDebug(performance.now());
      return false;
    }
  }

  public async start(): Promise<boolean> {
    if (this.running) return true;
    if (this.startingPromise) return this.startingPromise;

    this.startingPromise = this.doStart().finally(() => {
      this.startingPromise = null;
    });
    return this.startingPromise;
  }

  private async doStart(): Promise<boolean> {
    this.errorMessage = null;
    this.detectErrorStreak = 0;

    try {
      this.setStatus('requesting_camera');
      this.emitDebug(performance.now());

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Webcam API is unavailable in this browser. Open on localhost or HTTPS.');
      }

      // Reset any prior file src cleanly using removeAttribute (NEVER `video.src = ''` which poisons <video> in Chrome!)
      if (this.video) {
        this.video.pause();
        this.video.removeAttribute('src');
        this.video.srcObject = null;
      }

      const tryGetStream = async (devId: string | null) =>
        navigator.mediaDevices.getUserMedia({
          video: devId
            ? { deviceId: { exact: devId }, width: { ideal: 640 }, height: { ideal: 480 } }
            : { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false,
        });

      // Only pre-filter by label if permission already exposed real device labels!
      let targetDeviceId = this.preferredDeviceId;
      if (!targetDeviceId) {
        const preCams = await this.listCameras();
        if (preCams.some((c) => !c.label.startsWith('Camera '))) {
          const realCam = preCams.find((c) => !c.isVirtual && c.deviceId);
          if (realCam) targetDeviceId = realCam.deviceId;
        }
      }

      let stream: MediaStream;
      try {
        stream = await tryGetStream(targetDeviceId);
      } catch (firstErr) {
        if (targetDeviceId) {
          stream = await tryGetStream(null);
        } else {
          throw firstErr;
        }
      }

      // Now that permission is granted, labels are revealed! Swap off any virtual camera automatically.
      let activeTrack = stream.getVideoTracks()[0];
      let activeLabel = activeTrack?.label || 'Hardware Webcam';
      if (!this.preferredDeviceId && VIRTUAL_CAM_REGEX.test(activeLabel)) {
        const cams = await this.listCameras();
        const activeId = activeTrack?.getSettings().deviceId;
        const realCam = cams.find((c) => !c.isVirtual && c.deviceId && c.deviceId !== activeId);
        if (realCam) {
          try {
            const altStream = await tryGetStream(realCam.deviceId);
            stream.getTracks().forEach((t) => t.stop());
            stream = altStream;
            activeTrack = stream.getVideoTracks()[0];
            activeLabel = activeTrack?.label || realCam.label;
          } catch {
            // Keep original stream if alternate fails
          }
        }
      }

      this.stream = stream;
      this.inputSource = 'webcam';
      this.activeCameraLabel = activeLabel;
      this.triedAutoFailover = false;

      if (this.video) {
        this.video.muted = true;
        this.video.playsInline = true;
        this.video.removeAttribute('src');
        this.video.srcObject = stream;
        try {
          await this.video.play();
        } catch {
          // Will retry play() cleanly inside loop()
        }
      }

      // Load local MediaPipe PoseLandmarker (exact matching v1.5.0 WASM + bundled .task model!)
      if (!this.landmarker && this.trackingMode !== 'motion') {
        this.setStatus('loading_model');
        this.emitDebug(performance.now());
        await this.initPoseLandmarker();
      } else if (this.landmarker) {
        this.trackingMode = 'pose_ai';
      }

      const startNow = performance.now();
      this.running = true;
      this.lastVideoTime = -1;
      this.lastDetectTs = 0;
      this.lastFrameTs = startNow;
      this.streamStartedAt = startNow;
      this.lastRealFrameAt = 0;
      this.lastPlayRetryAt = startNow;

      if (this.trackingMode === 'pose_ai') {
        if (!this.baseline) {
          this.startCalibration();
        } else {
          this.setStatus('ready');
        }
      } else {
        this.enableMotionFallback();
        this.baseline = {
          centerX: 0.5,
          shoulderY: 0.45,
          torsoHeight: 0.25,
          shoulderWidth: 0.2,
        };
        this.setStatus('ready');
        this.opts.onCalibrated?.();
      }

      this.emitDebug(startNow);
      this.drawOverlay(null, startNow);
      this.loop();
      return true;
    } catch (err) {
      let msg = 'Camera access failed. Check browser permissions.';
      if (err instanceof DOMException) {
        if (err.name === 'NotAllowedError') {
          msg = 'Camera permission denied. Allow webcam access in your browser.';
        } else if (err.name === 'NotFoundError') {
          msg = 'No webcam detected on this device.';
        } else if (err.name === 'NotReadableError') {
          msg = 'Webcam is busy in another app. Close it and retry.';
        } else if (err.name === 'OverconstrainedError') {
          msg = 'Could not match webcam constraints. Retry camera.';
        } else {
          msg = err.message || err.name;
        }
      } else if (err instanceof Error && err.message) {
        msg = err.message;
      } else if (typeof err === 'string' && err.trim().length > 0) {
        msg = err;
      }
      this.errorMessage = msg;
      this.trackingMode = 'none';
      this.stopStream();
      this.setStatus('error');
      this.emitDebug(performance.now());
      return false;
    }
  }

  private async initPoseLandmarker(): Promise<void> {
    try {
      let vision;
      try {
        vision = await FilesetResolver.forVisionTasks(LOCAL_WASM_PATH);
      } catch (e) {
        console.warn('Local MediaPipe WASM failed, trying matching v1.5.0 CDN:', e);
        vision = await FilesetResolver.forVisionTasks(CDN_WASM_PATH);
      }

      const tryCreate = async (modelPath: string, delegate: 'GPU' | 'CPU') =>
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: modelPath,
            delegate,
          },
          runningMode: 'VIDEO',
          numPoses: 1,
          minPoseDetectionConfidence: 0.42,
          minPosePresenceConfidence: 0.42,
          minTrackingConfidence: 0.38,
        });

      const attempts: Array<[string, 'GPU' | 'CPU']> = [
        [LOCAL_MODEL_URL, 'GPU'],
        [LOCAL_MODEL_URL, 'CPU'],
        [CDN_MODEL_URL, 'GPU'],
        [CDN_MODEL_URL, 'CPU'],
      ];

      let lastErr: unknown = null;
      for (const [modelUrl, delegate] of attempts) {
        try {
          this.landmarker = await tryCreate(modelUrl, delegate);
          this.trackingMode = 'pose_ai';
          return;
        } catch (err) {
          lastErr = err;
        }
      }

      throw lastErr ?? new Error('Unable to initialize MediaPipe PoseLandmarker.');
    } catch (mpErr) {
      console.warn('MediaPipe PoseLandmarker unavailable, switching to optical motion tracking:', mpErr);
      this.enableMotionFallback();
    }
  }

  private enableMotionFallback(): void {
    this.trackingMode = 'motion';
    if (!this.motionCanvas) {
      this.motionCanvas = document.createElement('canvas');
      this.motionCanvas.width = 64;
      this.motionCanvas.height = 48;
    }
    this.prevGrayFrame = null;
    this.motionBoxes = [];
  }

  public startCalibration(): void {
    if (this.trackingMode === 'motion') {
      this.motionBaseX = this.motionSmoothX || 0.5;
      this.baseline = {
        centerX: 0.5,
        shoulderY: 0.45,
        torsoHeight: 0.25,
        shoulderWidth: 0.2,
      };
      this.calibrating = false;
      this.setStatus('ready');
      this.opts.onCalibrated?.();
      this.emitDebug(performance.now());
      return;
    }
    this.calibrating = true;
    this.calibrationSamples = [];
    this.calibrationStartMs = performance.now();
    this.setStatus('calibrating');
    this.emitDebug(performance.now());
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.stopStream();
    this.setStatus('idle');
    this.trackingMode = this.landmarker ? 'pose_ai' : 'none';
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
    if (this.ipCamImg) {
      this.ipCamImg.src = '';
      this.ipCamImg = null;
    }
    if (this.video) {
      this.video.srcObject = null;
      this.video.removeAttribute('src');
    }
    this.inputSource = 'none';
    this.activeCameraLabel = null;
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
    const isIpCam = this.inputSource === 'ipcam' && this.ipCamImg && this.ipCamImg.complete && this.ipCamImg.naturalWidth > 0;
    const sourceEl: HTMLVideoElement | HTMLImageElement | null = isIpCam ? this.ipCamImg : this.video;

    if (!isIpCam) {
      if (this.video && this.video.paused && this.stream && now - this.lastPlayRetryAt > 750) {
        this.lastPlayRetryAt = now;
        void this.video.play().catch(() => {});
      }

      const notReady =
        !this.video ||
        this.video.readyState < 2 ||
        this.video.videoWidth === 0 ||
        this.video.videoHeight === 0;
      const staleFrame = !notReady && this.video!.currentTime === this.lastVideoTime;

      if (notReady || staleFrame) {
        // Never leave the user staring at a silent black "CALIBRATING..." box!
        const waitingMs = now - (this.lastRealFrameAt || this.streamStartedAt);
        const activeTrack = this.stream?.getVideoTracks()[0];
        const trackEnded = activeTrack?.readyState === 'ended';

        if (trackEnded || (this.inputSource === 'webcam' && waitingMs > 3800 && this.lastRealFrameAt === 0)) {
          if (!this.triedAutoFailover && !this.preferredDeviceId) {
            this.triedAutoFailover = true;
            void this.tryFailoverCamera();
            return;
          }
          const camName = this.activeCameraLabel || 'Webcam';
          this.errorMessage = trackEnded
            ? `${camName} disconnected. Pick another camera or use Phone Remote.`
            : `${camName} sent 0 video frames. Check privacy shutter, close other camera apps, or open in Chrome/Edge.`;
          this.setStatus('error');
          this.drawOverlay(null, now);
          if (now - this.lastDebugEmit > 250) this.emitDebug(now);
          return;
        }

        // Still warming up — keep drawing calibration ring / waiting message!
        if (now - this.lastDebugEmit > 120) {
          this.drawOverlay(null, now);
          this.emitDebug(now);
        }
        return;
      }

      this.lastVideoTime = this.video!.currentTime;
      this.lastRealFrameAt = now;
    } else if (now - this.lastFrameTs < 45) {
      // Cap MJPEG frame processing to ~22fps for silky 3D rendering!
      return;
    } else {
      this.lastRealFrameAt = now;
    }

    if (!sourceEl) return;

    const dtMs = Math.max(1, now - this.lastFrameTs);
    this.lastFrameTs = now;
    const instantFps = 1000 / dtMs;
    this.fpsSmooth = this.fpsSmooth === 0 ? instantFps : this.fpsSmooth * 0.85 + instantFps * 0.15;

    if (this.trackingMode === 'motion') {
      this.processMotionFallback(now, sourceEl);
      if (now - this.lastDebugEmit > 60) this.emitDebug(now);
      return;
    }

    if (!this.landmarker) {
      this.enableMotionFallback();
      return;
    }

    // Strictly monotonic integer timestamp required by MediaPipe detectForVideo!
    const tsMs = Math.max(this.lastDetectTs + 1, Math.round(now));
    this.lastDetectTs = tsMs;

    let landmarks: NormalizedLandmark[] | null = null;
    try {
      const result = this.landmarker.detectForVideo(sourceEl, tsMs);
      this.detectErrorStreak = 0;
      if (result.landmarks && result.landmarks.length > 0) {
        landmarks = result.landmarks[0];
      }
    } catch (err) {
      this.detectErrorStreak += 1;
      if (this.detectErrorStreak >= 6) {
        console.warn('MediaPipe detectForVideo failed repeatedly; switching to motion fallback:', err);
        this.enableMotionFallback();
      }
      return;
    }

    // Even if no person is detected yet, auto-complete calibration after max wait so game never hangs!
    if (!landmarks) {
      this.lastLandmarks = null;
      this.confidence = 0;
      this.jogEnergy = Math.max(0, this.jogEnergy - 0.04);
      this.opts.onJogEnergy(this.jogEnergy);

      if (this.calibrating && now - this.calibrationStartMs >= this.calibrationMaxWaitMs) {
        this.finalizeCalibration();
      } else if (!this.calibrating) {
        this.setStatus('no_person');
      }

      this.drawOverlay(null, now);
      if (now - this.lastDebugEmit > 75) this.emitDebug(now);
      return;
    }

    this.lastLandmarks = landmarks;
    this.processPose(landmarks, now);
    this.drawOverlay(landmarks, now);

    if (now - this.lastDebugEmit > 60) {
      this.emitDebug(now);
    }
  };

  private async tryFailoverCamera(): Promise<void> {
    const cams = await this.listCameras();
    const curId = this.stream?.getVideoTracks()[0]?.getSettings().deviceId;
    const alt = cams.find((c) => !c.isVirtual && c.deviceId && c.deviceId !== curId);
    if (!alt) {
      this.errorMessage = `${this.activeCameraLabel || 'Webcam'} sent 0 video frames. Check shutter, close other apps, or use Phone Remote.`;
      this.setStatus('error');
      this.emitDebug(performance.now());
      return;
    }
    try {
      const altStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: alt.deviceId }, width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
      this.stream = altStream;
      this.activeCameraLabel = altStream.getVideoTracks()[0]?.label || alt.label;
      this.streamStartedAt = performance.now();
      this.lastRealFrameAt = 0;
      if (this.video) {
        this.video.removeAttribute('src');
        this.video.srcObject = altStream;
        await this.video.play().catch(() => {});
      }
      this.emitDebug(performance.now());
    } catch {
      this.errorMessage = `${this.activeCameraLabel || 'Webcam'} sent 0 video frames. Try Phone Remote or IP Webcam.`;
      this.setStatus('error');
      this.emitDebug(performance.now());
    }
  }

  private finalizeCalibration(): void {
    if (this.calibrationSamples.length >= 2) {
      const n = this.calibrationSamples.length;
      const sum = this.calibrationSamples.reduce(
        (acc, s) => ({
          centerX: acc.centerX + s.centerX,
          shoulderY: acc.shoulderY + s.shoulderY,
          torsoHeight: acc.torsoHeight + s.torsoHeight,
          shoulderWidth: acc.shoulderWidth + s.shoulderWidth,
        }),
        { centerX: 0, shoulderY: 0, torsoHeight: 0, shoulderWidth: 0 },
      );
      this.baseline = {
        centerX: sum.centerX / n,
        shoulderY: sum.shoulderY / n,
        torsoHeight: Math.max(0.14, sum.torsoHeight / n),
        shoulderWidth: Math.max(0.1, sum.shoulderWidth / n),
      };
    } else {
      // Safe laptop-camera neutral default so game never gets stuck!
      this.baseline = {
        centerX: 0.5,
        shoulderY: 0.44,
        torsoHeight: 0.28,
        shoulderWidth: 0.24,
      };
    }
    this.smoothCenterX = this.baseline.centerX;
    this.smoothShoulderY = this.baseline.shoulderY;
    this.prevBodyY = this.baseline.shoulderY;
    this.calibrating = false;
    this.setStatus('ready');
    this.opts.onCalibrated?.();
  }

  private processMotionFallback(now: number, source: HTMLVideoElement | HTMLImageElement): void {
    if (!this.motionCanvas) return;
    const mw = this.motionCanvas.width;
    const mh = this.motionCanvas.height;
    const mctx = this.motionCanvas.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;

    mctx.drawImage(source, 0, 0, mw, mh);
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
    const hot: Array<{ x: number; y: number }> = [];

    for (let y = 0; y < mh; y++) {
      for (let x = 0; x < mw; x++) {
        const idx = y * mw + x;
        const diff = Math.abs(gray[idx] - this.prevGrayFrame[idx]);
        if (diff > 20) {
          const sx = this.opts.mirror ? mw - 1 - x : x;
          sumW += diff;
          sumX += sx * diff;
          sumY += y * diff;
          if (y < mh * 0.34) topMotion += diff;
          if (y > mh * 0.64) bottomMotion += diff;
          if (sx < mw * 0.28) leftMotion += diff;
          if (sx > mw * 0.72) rightMotion += diff;
          if (x % 4 === 0 && y % 4 === 0 && diff > 32) {
            hot.push({ x: sx / mw, y: y / mh });
          }
        }
      }
    }
    this.prevGrayFrame = gray;
    this.motionBoxes = hot.slice(0, 48);

    const sens = Math.max(0.55, Math.min(1.8, this.opts.sensitivity));
    const motionLevel = sumW / (mw * mh * 14);
    this.lastMotionIntensity = Math.min(1, motionLevel);
    this.jogEnergy = this.jogEnergy * 0.84 + Math.min(1, motionLevel * 0.9 * sens) * 0.16;
    this.opts.onJogEnergy(this.jogEnergy);

    if (sumW > 1400) {
      const cx = sumX / sumW / mw;
      const cy = sumY / sumW / mh;
      this.motionSmoothX += (cx - this.motionSmoothX) * 0.38;
      this.motionSmoothY += (cy - this.motionSmoothY) * 0.38;
      this.confidence = Math.min(1, motionLevel * 1.1);

      const dx = this.motionSmoothX - this.motionBaseX;
      const laneThresh = 0.11 / sens;
      const nextLane: Lane = dx < -laneThresh ? -1 : dx > laneThresh ? 1 : 0;
      if (nextLane !== this.currentLane) {
        this.currentLane = nextLane;
        this.opts.onLaneChange(nextLane);
        if (nextLane === -1) this.fireAction('LANE_LEFT', now);
        else if (nextLane === 1) this.fireAction('LANE_RIGHT', now);
        else this.fireAction('LANE_CENTER', now);
      }

      if (topMotion > bottomMotion * 1.4 && topMotion > 15000 / sens && now - this.lastJumpAt > 600) {
        this.lastJumpAt = now;
        this.isJumping = true;
        this.fireAction('JUMP', now);
      } else if (bottomMotion > topMotion * 1.55 && bottomMotion > 17000 / sens && now - this.lastSlideAt > 600) {
        this.lastSlideAt = now;
        this.isCrouching = true;
        this.fireAction('SLIDE', now);
      } else {
        this.isJumping = false;
        this.isCrouching = false;
      }

      if (leftMotion > rightMotion * 1.75 && leftMotion > 14000 / sens && now - this.lastTurnLeftAt > 620) {
        this.lastTurnLeftAt = now;
        this.leftArmRaised = true;
        this.fireAction('TURN_LEFT', now);
      } else {
        this.leftArmRaised = false;
      }

      if (rightMotion > leftMotion * 1.75 && rightMotion > 14000 / sens && now - this.lastTurnRightAt > 620) {
        this.lastTurnRightAt = now;
        this.rightArmRaised = true;
        this.fireAction('TURN_RIGHT', now);
      } else {
        this.rightArmRaised = false;
      }
    } else {
      this.leftArmRaised = false;
      this.rightArmRaised = false;
      this.isJumping = false;
      this.isCrouching = false;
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

    // Weight shoulder visibility primarily so laptop upper-body framing works effortlessly!
    const shoulderVis = ((ls.visibility ?? 0.6) + (rs.visibility ?? 0.6)) * 0.5;
    const hipVisible = (lh.visibility ?? 0) > 0.35 && (rh.visibility ?? 0) > 0.35;
    this.confidence = shoulderVis;

    const rawShoulderX = (ls.x + rs.x) * 0.5;
    const rawShoulderY = (ls.y + rs.y) * 0.5;
    const rawHipX = hipVisible ? (lh.x + rh.x) * 0.5 : rawShoulderX;
    const rawHipY = hipVisible ? (lh.y + rh.y) * 0.5 : rawShoulderY + Math.max(0.16, Math.abs(ls.x - rs.x) * 1.35);

    const shoulderWidth = Math.max(0.08, Math.abs(ls.x - rs.x));
    // Upper-body friendly scale: if hips are off-frame, scale proportionally to shoulder width!
    const torsoHeight = hipVisible
      ? Math.max(0.12, Math.abs(rawHipY - rawShoulderY))
      : Math.max(0.14, shoulderWidth * 1.35);

    // Horizontal screen center X (mirrored if selfie view is enabled!)
    const bodyXRaw = hipVisible ? rawShoulderX * 0.72 + rawHipX * 0.28 : rawShoulderX * 0.75 + nose.x * 0.25;
    const centerXRaw = this.opts.mirror ? 1 - bodyXRaw : bodyXRaw;

    // Collect calibration samples (no longer blocked when hips are below laptop frame!)
    if (this.calibrating) {
      if (shoulderVis > 0.32) {
        this.calibrationSamples.push({
          centerX: centerXRaw,
          shoulderY: rawShoulderY,
          torsoHeight,
          shoulderWidth,
        });
      }
      const elapsed = now - this.calibrationStartMs;
      if (
        (elapsed >= this.calibrationDurationMs && this.calibrationSamples.length >= 4) ||
        elapsed >= this.calibrationMaxWaitMs
      ) {
        this.finalizeCalibration();
      }
      return;
    }

    if (!this.baseline) {
      this.startCalibration();
      return;
    }

    this.setStatus('ready');

    // Responsive EMA smoothing
    const alpha = 0.46;
    this.smoothCenterX += (centerXRaw - this.smoothCenterX) * alpha;
    this.smoothShoulderY += (rawShoulderY - this.smoothShoulderY) * alpha;

    const sens = Math.max(0.55, Math.min(1.8, this.opts.sensitivity));
    const scaleY = this.baseline.torsoHeight;

    // Vertical delta (+ = moved UP, - = crouched/ducked DOWN)
    const bodyDeltaY = (this.baseline.shoulderY - this.smoothShoulderY) / scaleY;
    const bodyVelDt = this.prevFrameMs > 0 ? Math.max(0.016, (now - this.prevFrameMs) / 1000) : 0.033;
    const rawVelY = (this.prevBodyY - this.smoothShoulderY) / (scaleY * bodyVelDt);
    this.smoothedVelY = this.smoothedVelY * 0.52 + rawVelY * 0.48;
    this.prevBodyY = this.smoothShoulderY;
    this.prevFrameMs = now;

    // Lane shift (LEFT / CENTER / RIGHT) relative to calibrated center
    const offsetX = this.smoothCenterX - this.baseline.centerX;
    const laneThreshold = Math.max(0.048, (this.baseline.shoulderWidth * 0.36) / sens);

    let newLane: Lane = 0;
    if (offsetX < -laneThreshold) newLane = -1;
    else if (offsetX > laneThreshold) newLane = 1;
    else if (this.currentLane === -1 && offsetX < -laneThreshold * 0.6) newLane = -1;
    else if (this.currentLane === 1 && offsetX > laneThreshold * 0.6) newLane = 1;

    if (newLane !== this.currentLane) {
      this.currentLane = newLane;
      this.opts.onLaneChange(newLane);
      if (newLane === -1) this.fireAction('LANE_LEFT', now);
      else if (newLane === 1) this.fireAction('LANE_RIGHT', now);
      else this.fireAction('LANE_CENTER', now);
    }

    // Bug-free screen-space arm extension detection (works correctly whether mirrored OR raw!)
    const screenX = (x: number) => (this.opts.mirror ? 1 - x : x);
    const bodyScreenX = screenX(rawShoulderX);
    const wLSx = screenX(lw.x);
    const wRSx = screenX(rw.x);
    const wristLVis = (lw.visibility ?? 0.5) > 0.3;
    const wristRVis = (rw.visibility ?? 0.5) > 0.3;
    const armReach = Math.max(0.11, (this.baseline.shoulderWidth * 0.92) / sens);

    // Either wrist visibly extended out to the LEFT or RIGHT of torso & above waist
    const handLeftOut =
      (wristLVis && wLSx < bodyScreenX - armReach && lw.y < rawHipY) ||
      (wristRVis && wRSx < bodyScreenX - armReach && rw.y < rawHipY);
    const handRightOut =
      (wristRVis && wRSx > bodyScreenX + armReach && rw.y < rawHipY) ||
      (wristLVis && wLSx > bodyScreenX + armReach && lw.y < rawHipY);

    const headRefY = Math.min(ls.y, rs.y, nose.y + 0.02);
    const bothHandsOverhead =
      wristLVis &&
      wristRVis &&
      lw.y < headRefY - 0.03 &&
      rw.y < headRefY - 0.03;

    this.leftArmRaised = handLeftOut && !bothHandsOverhead;
    this.rightArmRaised = handRightOut && !bothHandsOverhead;
    this.bothHandsUp = bothHandsOverhead;

    // Resurrect (both hands raised during Save Me countdown)
    if (bothHandsOverhead && now - this.lastResurrectAt > 900) {
      this.lastResurrectAt = now;
      this.opts.onAction('RESURRECT');
    }

    // Jump detection (hop / upward shoulder bounce OR both hands overhead when assist is ON)
    const jumpDispThresh = 0.14 / sens;
    const jumpVelThresh = 1.28 / sens;
    const jumpTriggered =
      (bodyDeltaY > jumpDispThresh && this.smoothedVelY > jumpVelThresh * 0.5) ||
      this.smoothedVelY > jumpVelThresh ||
      (this.opts.handsUpJump && bothHandsOverhead);

    if (jumpTriggered && now - this.lastJumpAt > 540) {
      this.isJumping = true;
      this.lastJumpAt = now;
      this.fireAction('JUMP', now);
    } else if (bodyDeltaY < jumpDispThresh * 0.5 && !bothHandsOverhead) {
      this.isJumping = false;
    }

    // Slide / Duck detection (upper body dips down below neutral baseline)
    const crouchThresh = -0.19 / sens;
    if (bodyDeltaY < crouchThresh && !bothHandsOverhead) {
      if (!this.isCrouching && now - this.lastSlideAt > 520) {
        this.isCrouching = true;
        this.lastSlideAt = now;
        this.fireAction('SLIDE', now);
      }
    } else if (bodyDeltaY > crouchThresh * 0.55) {
      this.isCrouching = false;
    }

    // Turn 90° gestures (arm extended left/right OR strong lean beyond turn threshold!)
    const turnLeanThresh = laneThreshold * 1.85;
    const wantTurnLeft = !bothHandsOverhead && (this.leftArmRaised || offsetX < -turnLeanThresh);
    const wantTurnRight = !bothHandsOverhead && (this.rightArmRaised || offsetX > turnLeanThresh);

    if (wantTurnLeft && !wantTurnRight && now - this.lastTurnLeftAt > 500) {
      this.lastTurnLeftAt = now;
      this.fireAction('TURN_LEFT', now);
    } else if (wantTurnRight && !wantTurnLeft && now - this.lastTurnRightAt > 500) {
      this.lastTurnRightAt = now;
      this.fireAction('TURN_RIGHT', now);
    }

    // Jog-in-place energy detector: shoulder bob + alternating knee/ankle lift stride (full-body & upper-body!)
    const lk = lm[LM.LEFT_KNEE];
    const rk = lm[LM.RIGHT_KNEE];
    const kneesVisible = (lk.visibility ?? 0) > 0.35 && (rk.visibility ?? 0) > 0.35;
    const strideSignal = kneesVisible
      ? rawShoulderY * 0.55 + Math.abs(lk.y - rk.y) * 0.85
      : rawShoulderY;

    this.bobHistory.push({ t: now, y: strideSignal });
    while (this.bobHistory.length > 0 && now - this.bobHistory[0].t > 1200) {
      this.bobHistory.shift();
    }
    if (this.bobHistory.length >= 6) {
      let totalTravel = 0;
      for (let i = 1; i < this.bobHistory.length; i++) {
        totalTravel += Math.abs(this.bobHistory[i].y - this.bobHistory[i - 1].y);
      }
      const normalizedTravel = totalTravel / (scaleY * 1.1);
      const rawEnergy = Math.max(0, Math.min(1, (normalizedTravel - 0.16) * 1.65 * sens));
      this.jogEnergy = this.jogEnergy * 0.76 + rawEnergy * 0.24;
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

    // If streaming an IP Webcam, paint the frame onto the overlay canvas behind guides!
    if (this.inputSource === 'ipcam' && this.ipCamImg && this.ipCamImg.complete && this.ipCamImg.naturalWidth > 0) {
      ctx.save();
      if (this.opts.mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(this.ipCamImg, 0, 0, w, h);
      ctx.restore();
    }

    // Draw lane & jump/duck threshold guides
    if (this.baseline) {
      const sens = Math.max(0.55, Math.min(1.8, this.opts.sensitivity));
      const laneThresh =
        this.trackingMode === 'motion'
          ? 0.11 / sens
          : Math.max(0.048, (this.baseline.shoulderWidth * 0.36) / sens);
      const cx = (this.trackingMode === 'motion' ? this.motionBaseX : this.baseline.centerX) * w;
      const lx = cx - laneThresh * w;
      const rx = cx + laneThresh * w;
      const baseY = this.baseline.shoulderY * h;
      const jumpY = (this.baseline.shoulderY - (0.14 / sens) * this.baseline.torsoHeight) * h;
      const crouchY = (this.baseline.shoulderY + (0.19 / sens) * this.baseline.torsoHeight) * h;

      ctx.fillStyle = 'rgba(255, 209, 92, 0.14)';
      if (this.currentLane === -1) ctx.fillRect(0, 0, lx, h);
      else if (this.currentLane === 1) ctx.fillRect(rx, 0, w - rx, h);
      else ctx.fillRect(lx, 0, rx - lx, h);

      ctx.strokeStyle = 'rgba(255, 214, 120, 0.48)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
      ctx.moveTo(rx, 0);
      ctx.lineTo(rx, h);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(94, 234, 212, 0.6)';
      ctx.beginPath();
      ctx.moveTo(0, jumpY);
      ctx.lineTo(w, jumpY);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(251, 146, 60, 0.6)';
      ctx.beginPath();
      ctx.moveTo(0, crouchY);
      ctx.lineTo(w, crouchY);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(134, 239, 172, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 30, baseY);
      ctx.lineTo(cx + 30, baseY);
      ctx.stroke();
    }

    // Draw optical motion heatmap & reticle when in motion fallback mode!
    if (this.trackingMode === 'motion') {
      ctx.fillStyle = 'rgba(74, 222, 128, 0.55)';
      for (const p of this.motionBoxes) {
        ctx.fillRect(p.x * w - 3, p.y * h - 3, 6, 6);
      }
      const rx = this.motionSmoothX * w;
      const ry = this.motionSmoothY * h;
      ctx.strokeStyle = this.lastMotionIntensity > 0.15 ? '#fde047' : '#86efac';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(rx, ry, 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(rx - 20, ry);
      ctx.lineTo(rx + 20, ry);
      ctx.moveTo(rx, ry - 20);
      ctx.lineTo(rx, ry + 20);
      ctx.stroke();
    }

    // Draw 33-point MediaPipe BlazePose visualization:
    // Magenta bounding box, crisp white skeleton lines, red/orange joint dots,
    // green landmark index numbers (0..32), and blue center-of-mass dot!
    if (lm && this.opts.showSkeleton) {
      const toX = (x: number) => (this.opts.mirror ? 1 - x : x) * w;
      const toY = (y: number) => y * h;

      // 1. Compute tight dynamic bounding box around all visible landmarks
      let minX = w;
      let minY = h;
      let maxX = 0;
      let maxY = 0;
      let visibleCount = 0;
      for (let i = 0; i < lm.length; i++) {
        const p = lm[i];
        if ((p.visibility ?? 0.5) < 0.25) continue;
        const px = toX(p.x);
        const py = toY(p.y);
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
        visibleCount += 1;
      }

      if (visibleCount >= 4) {
        const padX = Math.max(10, (maxX - minX) * 0.12);
        const padY = Math.max(12, (maxY - minY) * 0.08);
        const bx = Math.max(2, minX - padX);
        const by = Math.max(2, minY - padY);
        const bw = Math.min(w - bx - 2, maxX - minX + padX * 2);
        const bh = Math.min(h - by - 2, maxY - minY + padY * 2);

        // Magenta person bounding box (iconic match to reference!)
        ctx.strokeStyle = this.isJumping
          ? '#5eead4'
          : this.isCrouching
            ? '#fb923c'
            : '#e845c9';
        ctx.lineWidth = 2.6;
        ctx.strokeRect(bx, by, bw, bh);
      }

      // 2. Crisp white full-body skeleton connections (arms, hands, torso, legs, feet)
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = '#ffffff';
      for (const [a, b] of SKELETON_CONNECTIONS) {
        const p1 = lm[a];
        const p2 = lm[b];
        if (!p1 || !p2) continue;
        if ((p1.visibility ?? 0.5) < 0.25 || (p2.visibility ?? 0.5) < 0.25) continue;
        ctx.beginPath();
        ctx.moveTo(toX(p1.x), toY(p1.y));
        ctx.lineTo(toX(p2.x), toY(p2.y));
        ctx.stroke();
      }

      // 3. Red/orange joint dots on ALL 33 landmarks + green landmark ID indices!
      const showIds = this.opts.showLandmarkIds ?? true;
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'left';
      for (let idx = 0; idx < lm.length; idx++) {
        const p = lm[idx];
        if ((p.visibility ?? 0.5) < 0.25) continue;
        const px = toX(p.x);
        const py = toY(p.y);
        const isWrist = idx === LM.LEFT_WRIST || idx === LM.RIGHT_WRIST;
        const isActiveWrist = isWrist && (this.leftArmRaised || this.rightArmRaised || this.bothHandsUp);

        ctx.fillStyle = isActiveWrist ? '#38bdf8' : '#ff4522';
        ctx.beginPath();
        ctx.arc(px, py, isActiveWrist ? 5.2 : isWrist ? 4.2 : 3.4, 0, Math.PI * 2);
        ctx.fill();

        if (showIds && LABELED_INDICES.has(idx)) {
          ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
          ctx.fillText(String(idx), px + 5, py - 2);
          ctx.fillStyle = '#4ade80';
          ctx.fillText(String(idx), px + 4, py - 3);
        }
      }

      // 4. Blue Center-of-Mass / Hip-Midpoint tracking dot (drives live game steering!)
      const lh = lm[LM.LEFT_HIP];
      const rh = lm[LM.RIGHT_HIP];
      const ls = lm[LM.LEFT_SHOULDER];
      const rs = lm[LM.RIGHT_SHOULDER];
      const hipOk = (lh.visibility ?? 0) > 0.35 && (rh.visibility ?? 0) > 0.35;
      const comX = toX(hipOk ? (lh.x + rh.x) * 0.5 : (ls.x + rs.x) * 0.5);
      const comY = toY(hipOk ? (lh.y + rh.y) * 0.5 : (ls.y + rs.y) * 0.5);

      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.arc(comX, comY, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Calibration progress ring (clearly shows waiting for camera frames vs holding still!)
    if (this.calibrating) {
      ctx.fillStyle = 'rgba(15, 12, 8, 0.42)';
      ctx.fillRect(0, 0, w, h);
      if (this.lastRealFrameAt === 0 && this.inputSource === 'webcam') {
        ctx.fillStyle = '#fef3c7';
        ctx.font = 'bold 11px Outfit, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('WAITING FOR VIDEO...', w / 2, h / 2 - 4);
        ctx.fillStyle = 'rgba(254, 243, 199, 0.7)';
        ctx.font = '10px Outfit, sans-serif';
        ctx.fillText(this.activeCameraLabel || 'Connecting webcam', w / 2, h / 2 + 14);
      } else {
        const progress = Math.min(1, (now - this.calibrationStartMs) / this.calibrationDurationMs);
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
    }

    // Action flash border
    if (this.lastAction && now - this.lastActionAt < 280) {
      const alpha = 1 - (now - this.lastActionAt) / 280;
      ctx.strokeStyle = `rgba(253, 224, 71, ${alpha * 0.92})`;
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
      trackingMode: this.trackingMode,
      inputSource: this.inputSource,
      activeCameraLabel: this.activeCameraLabel,
      errorMessage: this.errorMessage,
      confidence: this.confidence,
      fps: Math.round(this.fpsSmooth),
      calibrated: this.baseline !== null,
      calibrationProgress,
      lastAction: now - this.lastActionAt < 900 ? this.lastAction : null,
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
