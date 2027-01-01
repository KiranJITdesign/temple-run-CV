import { useCallback, useEffect, useRef, useState } from 'react';
import { CameraPip } from './components/CameraPip';
import { GameHud } from './components/GameHud';
import { GameOverOverlay } from './components/GameOverOverlay';
import { OnScreenPad } from './components/OnScreenPad';
import { PhoneBridgeModal } from './components/PhoneBridgeModal';
import { PhoneController } from './components/PhoneController';
import { SettingsModal } from './components/SettingsModal';
import { ShopModal } from './components/ShopModal';
import { TitleOverlay } from './components/TitleOverlay';
import { TempleAudio } from './game/audio';
import { TempleRunEngine } from './game/engine';
import { loadSaveData, persistSaveData } from './storage/saveData';
import {
  EXPLORER_SKINS,
  getUpgradeCost,
  type CameraDeviceOption,
  type GameSettings,
  type HudSnapshot,
  type Lane,
  type PoseActionType,
  type PoseDebugSnapshot,
  type SaveData,
  type UpgradeLevels,
} from './types/game';
import { PoseTracker } from './vision/poseTracker';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  score: 0,
  distance: 0,
  coins: 0,
  gemsEarned: 0,
  multiplier: 1,
  speedPct: 50,
  sprintCharge: 0,
  monkeyDanger: 0.25,
  activePowerUps: [],
  upcomingTurn: null,
  upcomingTurnUrgency: 0,
  countdownValue: 3,
  saveMeTimer: 0,
  saveMeCost: 1,
  canSaveMe: false,
  deathReason: null,
  isNewBest: false,
  telemetry: {
    jumps: 0,
    slides: 0,
    turns: 0,
    laneShifts: 0,
    sprints: 0,
    stumbles: 0,
    powerUps: 0,
  },
  lane: 0,
  statusBanner: null,
};

const INITIAL_DEBUG: PoseDebugSnapshot = {
  status: 'idle',
  trackingMode: 'none',
  inputSource: 'none',
  activeCameraLabel: null,
  errorMessage: null,
  confidence: 0,
  fps: 0,
  calibrated: false,
  calibrationProgress: 0,
  lastAction: null,
  lastActionAt: 0,
  laneEstimate: 0,
  isCrouching: false,
  isJumping: false,
  leftArmRaised: false,
  rightArmRaised: false,
  bothHandsUp: false,
  jogEnergy: 0,
  hipOffsetX: 0,
  bodyDeltaY: 0,
};

export function App() {
  const isPhoneRemoteMode =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('phone') === '1';

  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TempleRunEngine | null>(null);
  const audioRef = useRef<TempleAudio>(new TempleAudio());
  const trackerRef = useRef<PoseTracker | null>(null);
  const saveRef = useRef<SaveData>(loadSaveData());
  const hudPhaseRef = useRef(INITIAL_HUD.phase);
  const upcomingTurnRef = useRef(INITIAL_HUD.upcomingTurn);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const [save, setSave] = useState<SaveData>(saveRef.current);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [poseDebug, setPoseDebug] = useState<PoseDebugSnapshot>(INITIAL_DEBUG);
  const [cameraActive, setCameraActive] = useState(false);
  const [pyCamActive, setPyCamActive] = useState(false);
  const [phoneLinked, setPhoneLinked] = useState(false);
  const [cameras, setCameras] = useState<CameraDeviceOption[]>([]);
  const [showBridge, setShowBridge] = useState(false);
  const [showOnScreenPad, setShowOnScreenPad] = useState(false);
  const [showShop, setShowShop] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSave((prev) => {
      const next = updater(prev);
      saveRef.current = next;
      persistSaveData(next);
      return next;
    });
  }, []);

  const handlePoseAction = useCallback((action: PoseActionType) => {
    const engine = engineRef.current;
    if (!engine) return;
    const phase = hudPhaseRef.current;

    if (action === 'RESURRECT' && phase === 'save_me') {
      engine.resurrectPlayer();
      return;
    }

    if (phase !== 'playing') return;

    switch (action) {
      case 'JUMP':
        engine.triggerJump();
        break;
      case 'SLIDE':
        engine.triggerSlide();
        break;
      case 'TURN_LEFT':
        engine.triggerTurn('left');
        break;
      case 'TURN_RIGHT':
        engine.triggerTurn('right');
        break;
      case 'SPRINT':
        engine.triggerSprintBurst();
        break;
      default:
        break;
    }
  }, []);

  const handlePoseLane = useCallback((lane: Lane) => {
    engineRef.current?.setTargetLane(lane);
  }, []);

  const handleJogEnergy = useCallback((energy: number) => {
    engineRef.current?.setJogEnergy(energy);
  }, []);

  // Initialize Three.js engine & MediaPipe PoseTracker once
  useEffect(() => {
    if (isPhoneRemoteMode || !mountRef.current) return;
    const initialSave = saveRef.current;
    const audio = audioRef.current;
    audio.setMuted(initialSave.settings.muted);

    const engine = new TempleRunEngine(
      mountRef.current,
      audio,
      initialSave.selectedSkin,
      initialSave.upgrades,
      initialSave.highScore,
      initialSave.gems,
      {
        onHudUpdate: (snap) => {
          hudPhaseRef.current = snap.phase;
          upcomingTurnRef.current = snap.upcomingTurn;
          setHud(snap);
        },
        onRunFinished: (summary) => {
          updateSave((prev) => {
            const next: SaveData = {
              ...prev,
              highScore: Math.max(prev.highScore, summary.score),
              bestDistance: Math.max(prev.bestDistance, summary.distance),
              totalCoins: prev.totalCoins + summary.coins,
              gems: Math.max(0, prev.gems + summary.gemsEarned),
              totalRuns: prev.totalRuns + 1,
            };
            engine.setMeta(next.upgrades, next.highScore, next.gems);
            return next;
          });
        },
      },
    );
    engine.setJogMode(initialSave.settings.jogMode);
    engineRef.current = engine;

    const tracker = new PoseTracker({
      sensitivity: initialSave.settings.sensitivity,
      handsUpJump: initialSave.settings.handsUpJump,
      mirror: initialSave.settings.mirrorCamera,
      showSkeleton: initialSave.settings.showSkeleton,
      onAction: handlePoseAction,
      onLaneChange: handlePoseLane,
      onJogEnergy: handleJogEnergy,
      onDebug: setPoseDebug,
      onCalibrated: () => {
        if (hudPhaseRef.current === 'calibrating') {
          engineRef.current?.startNewRun(true);
        }
      },
    });
    trackerRef.current = tracker;

    // 1. Prefer live local Python OpenCV + MediaPipe 33-point server if running (works in ALL browsers/webviews!)
    fetch('/api/pycam/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((st: { ok?: boolean } | null) => {
        if (st?.ok && trackerRef.current === tracker) {
          setPyCamActive(true);
          setCameraActive(true);
          return;
        }
        // 2. Otherwise fall back to native browser webcam if permission is already granted!
        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
          navigator.permissions
            .query({ name: 'camera' as PermissionName })
            .then((perm) => {
              if (perm.state === 'granted' && trackerRef.current === tracker) {
                setCameraActive(true);
                void tracker.start().then((ok) => {
                  if (!ok) setCameraActive(false);
                });
              }
            })
            .catch(() => {});
        }
      })
      .catch(() => {
        if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
          navigator.permissions
            .query({ name: 'camera' as PermissionName })
            .then((perm) => {
              if (perm.state === 'granted' && trackerRef.current === tracker) {
                setCameraActive(true);
                void tracker.start().then((ok) => {
                  if (!ok) setCameraActive(false);
                });
              }
            })
            .catch(() => {});
        }
      });

    return () => {
      tracker.dispose();
      engine.dispose();
      trackerRef.current = null;
      engineRef.current = null;
    };
  }, [handleJogEnergy, handlePoseAction, handlePoseLane, isPhoneRemoteMode, updateSave]);

  // Poll live Python OpenCV + MediaPipe 33-point telemetry while active!
  useEffect(() => {
    if (!pyCamActive || isPhoneRemoteMode) return;
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch('/api/pycam/state');
        if (!r.ok || !alive) return;
        const st = await r.json() as {
          ok: boolean;
          camName: string;
          error: string | null;
          fps: number;
          personDetected: boolean;
          calibrated: boolean;
          calibrating: boolean;
          calibrationProgress: number;
          lane: Lane;
          isJumping: boolean;
          isCrouching: boolean;
          leftArmRaised: boolean;
          rightArmRaised: boolean;
          bothHandsUp: boolean;
          jogEnergy: number;
          lastAction: PoseActionType | null;
        };
        if (!alive) return;
        if (!st.ok) {
          setPyCamActive(false);
          return;
        }
        engineRef.current?.setJogEnergy(st.jogEnergy);
        setPoseDebug({
          status: st.calibrating ? 'calibrating' : st.personDetected ? 'ready' : 'no_person',
          trackingMode: 'pose_ai',
          inputSource: 'webcam',
          activeCameraLabel: `OpenCV · ${st.camName}`,
          errorMessage: st.error,
          confidence: st.personDetected ? 0.95 : 0,
          fps: st.fps,
          calibrated: st.calibrated,
          calibrationProgress: st.calibrationProgress,
          lastAction: st.lastAction,
          lastActionAt: st.lastAction ? performance.now() : 0,
          laneEstimate: st.lane,
          isCrouching: st.isCrouching,
          isJumping: st.isJumping,
          leftArmRaised: st.leftArmRaised,
          rightArmRaised: st.rightArmRaised,
          bothHandsUp: st.bothHandsUp,
          jogEnergy: st.jogEnergy,
          hipOffsetX: 0,
          bodyDeltaY: 0,
        });
        if (hudPhaseRef.current === 'calibrating' && st.calibrated && !st.calibrating) {
          engineRef.current?.startNewRun(true);
        }
      } catch {
        // Keep polling softly
      }
    };
    void poll();
    const id = window.setInterval(() => void poll(), 180);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [pyCamActive, isPhoneRemoteMode]);

  // Listen to Wi-Fi Phone Remote & Python Pose AI SSE events
  useEffect(() => {
    if (isPhoneRemoteMode) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource('/api/events');
      es.addEventListener('action', (ev) => {
        try {
          const data = JSON.parse((ev as MessageEvent).data) as {
            action?: string;
            jogEnergy?: number;
            source?: string;
          };
          if (data.source !== 'pycam') setPhoneLinked(true);
          const engine = engineRef.current;
          if (!engine) return;
          if (typeof data.jogEnergy === 'number') {
            engine.setJogEnergy(data.jogEnergy);
          }
          if (!data.action) return;
          audioRef.current.unlock();
          if (data.action === 'PAUSE') {
            engine.togglePause();
            return;
          }
          if (data.action === 'LANE_LEFT') {
            engine.shiftLane(-1);
            trackerRef.current?.injectExternalAction('LANE_LEFT');
          } else if (data.action === 'LANE_RIGHT') {
            engine.shiftLane(1);
            trackerRef.current?.injectExternalAction('LANE_RIGHT');
          } else if (data.action === 'LANE_CENTER') {
            engine.setTargetLane(0);
            trackerRef.current?.injectExternalAction('LANE_CENTER');
          } else {
            handlePoseAction(data.action as PoseActionType);
            trackerRef.current?.injectExternalAction(data.action as PoseActionType);
          }
        } catch {
          // Ignore malformed events
        }
      });
    } catch {
      // Ignore if running from static build without dev relay
    }
    return () => es?.close();
  }, [handlePoseAction, isPhoneRemoteMode]);

  // Sync tracker & engine options whenever settings change
  useEffect(() => {
    audioRef.current.setMuted(save.settings.muted);
    engineRef.current?.setJogMode(save.settings.jogMode);
    engineRef.current?.setSkin(save.selectedSkin);
    engineRef.current?.setMeta(save.upgrades, save.highScore, save.gems);
    trackerRef.current?.updateOptions({
      sensitivity: save.settings.sensitivity,
      handsUpJump: save.settings.handsUpJump,
      mirror: save.settings.mirrorCamera,
      showSkeleton: save.settings.showSkeleton,
    });
    if (pyCamActive) {
      fetch('/api/pycam/set_sensitivity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: save.settings.sensitivity }),
      }).catch(() => {});
    }
  }, [save, pyCamActive]);

  // Keyboard & touch swipe fallback controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      const engine = engineRef.current;
      if (!engine) return;
      audioRef.current.unlock();

      if (e.code === 'KeyP' || e.code === 'Escape') {
        if (showShop) {
          setShowShop(false);
          return;
        }
        if (showSettings) {
          setShowSettings(false);
          return;
        }
        engine.togglePause();
        return;
      }

      if (e.code === 'KeyC') {
        trackerRef.current?.startCalibration();
        return;
      }

      if (hudPhaseRef.current === 'save_me' && (e.code === 'Space' || e.code === 'Enter')) {
        handleSaveMe();
        return;
      }

      if (hudPhaseRef.current !== 'playing') return;

      if (e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'Space') {
        engine.triggerJump();
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        engine.triggerSlide();
      } else if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        if (upcomingTurnRef.current === 'left' || upcomingTurnRef.current === 'both') {
          engine.triggerTurn('left');
        } else {
          engine.shiftLane(-1);
        }
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        if (upcomingTurnRef.current === 'right' || upcomingTurnRef.current === 'both') {
          engine.triggerTurn('right');
        } else {
          engine.shiftLane(1);
        }
      } else if (e.code === 'KeyQ') {
        engine.triggerTurn('left');
      } else if (e.code === 'KeyE') {
        engine.triggerTurn('right');
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        engine.triggerSprintBurst();
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!touchStartRef.current || e.changedTouches.length === 0) return;
      const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
      const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
      touchStartRef.current = null;
      if (Math.hypot(dx, dy) < 28 || hudPhaseRef.current !== 'playing') return;
      const engine = engineRef.current;
      if (!engine) return;
      if (Math.abs(dx) > Math.abs(dy)) {
        const dir = dx < 0 ? 'left' : 'right';
        if (upcomingTurnRef.current === dir || upcomingTurnRef.current === 'both') {
          engine.triggerTurn(dir);
        } else {
          engine.shiftLane(dx < 0 ? -1 : 1);
        }
      } else if (dy < 0) {
        engine.triggerJump();
      } else {
        engine.triggerSlide();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
    };
  });

  const handleBindCameraElements = useCallback(
    (video: HTMLVideoElement | null, canvas: HTMLCanvasElement | null) => {
      trackerRef.current?.attachElements(video, canvas);
    },
    [],
  );

  const handlePlayCamera = useCallback(async () => {
    audioRef.current.unlock();
    const tracker = trackerRef.current;
    const engine = engineRef.current;
    if (!tracker || !engine) return;

    // Prefer live Python OpenCV Pose AI server if active!
    if (pyCamActive) {
      engine.setPhase('calibrating');
      fetch('/api/pycam/calibrate', { method: 'POST' }).catch(() => {});
      return;
    }
    try {
      const r = await fetch('/api/pycam/state');
      if (r.ok) {
        const st = await r.json() as { ok?: boolean };
        if (st.ok) {
          setPyCamActive(true);
          setCameraActive(true);
          engine.setPhase('calibrating');
          fetch('/api/pycam/calibrate', { method: 'POST' }).catch(() => {});
          return;
        }
      }
    } catch {
      // Fall back to browser getUserMedia
    }

    setCameraActive(true);
    if (!tracker.isRunning()) {
      engine.setPhase('calibrating');
      const ok = await tracker.start();
      if (!ok) {
        setCameraActive(false);
        engine.startNewRun(true);
        return;
      }
    }
    if (tracker.isCalibrated()) {
      engine.startNewRun(true);
    } else if (hudPhaseRef.current !== 'calibrating') {
      engine.setPhase('calibrating');
      tracker.startCalibration();
    }
  }, [pyCamActive]);

  const handlePlayKeyboard = useCallback(() => {
    audioRef.current.unlock();
    engineRef.current?.startNewRun(true);
  }, []);

  const handleToggleCamera = useCallback(async () => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    if (cameraActive) {
      tracker.stop();
      setCameraActive(false);
    } else {
      try {
        const r = await fetch('/api/pycam/state');
        if (r.ok) {
          const st = (await r.json()) as { ok?: boolean };
          if (st.ok) {
            setPyCamActive(true);
            setCameraActive(true);
            return;
          }
        }
      } catch {
        // Fall through to browser getUserMedia
      }
      setCameraActive(true);
      const ok = await tracker.start();
      if (!ok) setCameraActive(false);
    }
  }, [cameraActive]);

  const handleRefreshCameras = useCallback(() => {
    trackerRef.current?.listCameras().then(setCameras).catch(() => {});
  }, []);

  const handleSelectCamera = useCallback(async (deviceId: string) => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    tracker.setPreferredDevice(deviceId);
    tracker.stop();
    setCameraActive(true);
    const ok = await tracker.start();
    if (!ok) setCameraActive(false);
  }, []);

  const handleConnectIpCam = useCallback(async (url: string) => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    setCameraActive(true);
    const ok = await tracker.startFromIpStream(url);
    if (!ok) setCameraActive(false);
  }, []);

  const handlePickVideoFile = useCallback(async (file: File) => {
    const tracker = trackerRef.current;
    if (!tracker) return;
    setCameraActive(true);
    const ok = await tracker.startFromVideoFile(file);
    if (!ok) setCameraActive(false);
  }, []);

  const handleRecalibrate = useCallback(() => {
    if (pyCamActive) {
      fetch('/api/pycam/calibrate', { method: 'POST' }).catch(() => {});
      return;
    }
    const tracker = trackerRef.current;
    if (tracker && tracker.isRunning()) {
      tracker.startCalibration();
    } else {
      void handleToggleCamera();
    }
  }, [handleToggleCamera, pyCamActive]);

  const handleSaveMe = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const cost = hud.saveMeCost;
    if (engine.resurrectPlayer()) {
      updateSave((prev) => ({
        ...prev,
        gems: Math.max(0, prev.gems - cost),
      }));
    }
  }, [hud.saveMeCost, updateSave]);

  const handleToggleMute = useCallback(() => {
    audioRef.current.unlock();
    updateSave((prev) => ({
      ...prev,
      settings: { ...prev.settings, muted: !prev.settings.muted },
    }));
  }, [updateSave]);

  const handleSettingsChange = useCallback(
    (patch: Partial<GameSettings>) => {
      updateSave((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [updateSave],
  );

  const handleBuyUpgrade = useCallback(
    (key: keyof UpgradeLevels) => {
      updateSave((prev) => {
        const curLevel = prev.upgrades[key];
        if (curLevel >= 5) return prev;
        const cost = getUpgradeCost(key, curLevel);
        if (prev.totalCoins < cost) return prev;
        return {
          ...prev,
          totalCoins: prev.totalCoins - cost,
          upgrades: { ...prev.upgrades, [key]: curLevel + 1 },
        };
      });
    },
    [updateSave],
  );

  const handleSelectOrBuySkin = useCallback(
    (skinId: string) => {
      const skin = EXPLORER_SKINS.find((s) => s.id === skinId);
      if (!skin) return;
      updateSave((prev) => {
        if (prev.unlockedSkins.includes(skinId)) {
          return { ...prev, selectedSkin: skinId };
        }
        if (prev.totalCoins < skin.cost) return prev;
        return {
          ...prev,
          totalCoins: prev.totalCoins - skin.cost,
          unlockedSkins: [...prev.unlockedSkins, skinId],
          selectedSkin: skinId,
        };
      });
    },
    [updateSave],
  );

  if (isPhoneRemoteMode) {
    return <PhoneController />;
  }

  return (
    <div className="app-shell">
      {/* Live 3D Three.js Canvas */}
      <div ref={mountRef} className="canvas-root" />

      {/* Title Screen */}
      {hud.phase === 'title' && !showShop && !showSettings && !showBridge && (
        <TitleOverlay
          save={save}
          onPlayCamera={() => void handlePlayCamera()}
          onPlayKeyboard={handlePlayKeyboard}
          onOpenShop={() => setShowShop(true)}
          onOpenSettings={() => setShowSettings(true)}
          onOpenAlternatives={() => setShowBridge(true)}
        />
      )}

      {/* Calibration Guidance Banner */}
      {hud.phase === 'calibrating' && (
        <div className="center-overlay">
          <div className="modal-card compact">
            <h2 className="temple-title sm">CALIBRATING BODY POSE</h2>
            <p className="modal-sub">
              Stand back so your shoulders, arms, and hips are visible in the webcam preview, then hold still for a moment.
            </p>
            <div className="cal-progress-bar">
              <div
                className="cal-progress-fill"
                style={{ width: `${Math.round(poseDebug.calibrationProgress * 100)}%` }}
              />
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn-stone"
                onClick={() => engineRef.current?.startNewRun(true)}
              >
                SKIP & PLAY NOW
              </button>
            </div>
          </div>
        </div>
      )}

      {/* In-Game HUD */}
      <GameHud
        hud={hud}
        totalGems={save.gems}
        muted={save.settings.muted}
        onToggleMute={handleToggleMute}
        onTogglePause={() => engineRef.current?.togglePause()}
        onSprintBurst={() => engineRef.current?.triggerSprintBurst()}
        onSaveMe={handleSaveMe}
        onSkipSaveMe={() => engineRef.current?.skipSaveMe()}
      />

      {/* Game Over Summary */}
      {!showShop && (
        <GameOverOverlay
          hud={hud}
          highScore={save.highScore}
          onRetry={() => engineRef.current?.startNewRun(true)}
          onOpenShop={() => setShowShop(true)}
          onTitle={() => engineRef.current?.returnToTitle()}
        />
      )}

      {/* Live Webcam Skeleton Monitor PiP */}
      <CameraPip
        debug={poseDebug}
        mirror={save.settings.mirrorCamera}
        showSkeleton={save.settings.showSkeleton}
        cameraActive={cameraActive}
        phoneLinked={phoneLinked}
        pyCamStreamUrl={pyCamActive ? '/api/pycam/stream' : null}
        onToggleSkeleton={() => {
          const next = !save.settings.showSkeleton;
          handleSettingsChange({ showSkeleton: next });
          if (pyCamActive) {
            fetch('/api/pycam/toggle_skeleton', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ show: next }),
            }).catch(() => {});
          }
        }}
        onToggleLandmarkIds={(show) => {
          trackerRef.current?.updateOptions({ showLandmarkIds: show });
          if (pyCamActive) {
            fetch('/api/pycam/toggle_ids', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ show }),
            }).catch(() => {});
          }
        }}
        onCalibrate={handleRecalibrate}
        onToggleCamera={() => {
          if (pyCamActive) {
            setPyCamActive(false);
            setCameraActive(false);
          } else {
            void handleToggleCamera();
          }
        }}
        onOpenAlternatives={() => setShowBridge(true)}
        onBindElements={handleBindCameraElements}
      />

      {/* Optional On-Screen Virtual Pad */}
      <OnScreenPad
        visible={showOnScreenPad && hud.phase === 'playing'}
        onJump={() => engineRef.current?.triggerJump()}
        onSlide={() => engineRef.current?.triggerSlide()}
        onLeft={() => engineRef.current?.shiftLane(-1)}
        onRight={() => engineRef.current?.shiftLane(1)}
        onTurnLeft={() => engineRef.current?.triggerTurn('left')}
        onTurnRight={() => engineRef.current?.triggerTurn('right')}
      />

      {/* Camera / Phone Remote / IP Cam / Video Alternatives Modal */}
      {showBridge && (
        <PhoneBridgeModal
          cameras={cameras}
          activeCameraLabel={poseDebug.activeCameraLabel}
          onRefreshCameras={handleRefreshCameras}
          onSelectCamera={(id) => void handleSelectCamera(id)}
          onConnectIpCam={(url) => void handleConnectIpCam(url)}
          onPickVideoFile={(file) => void handlePickVideoFile(file)}
          onToggleOnScreenPad={() => setShowOnScreenPad((v) => !v)}
          onScreenPadEnabled={showOnScreenPad}
          onClose={() => setShowBridge(false)}
        />
      )}

      {/* Armory / Upgrades & Skins Modal */}
      {showShop && (
        <ShopModal
          save={save}
          onBuyUpgrade={handleBuyUpgrade}
          onSelectOrBuySkin={handleSelectOrBuySkin}
          onClose={() => setShowShop(false)}
        />
      )}

      {/* Settings & Calibration Modal */}
      {showSettings && (
        <SettingsModal
          settings={save.settings}
          onChange={handleSettingsChange}
          onRecalibrate={handleRecalibrate}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

export default App;
