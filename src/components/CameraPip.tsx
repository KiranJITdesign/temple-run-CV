import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Crosshair,
  Eye,
  EyeOff,
  Hash,
  Maximize2,
  Minimize2,
  Smartphone,
} from 'lucide-react';
import type { PoseDebugSnapshot } from '../types/game';

interface CameraPipProps {
  debug: PoseDebugSnapshot;
  mirror: boolean;
  showSkeleton: boolean;
  onToggleSkeleton: () => void;
  onToggleLandmarkIds?: (show: boolean) => void;
  onCalibrate: () => void;
  onToggleCamera: () => void;
  onOpenAlternatives: () => void;
  onBindElements: (video: HTMLVideoElement | null, canvas: HTMLCanvasElement | null) => void;
  cameraActive: boolean;
  phoneLinked: boolean;
  pyCamStreamUrl: string | null;
}

const ACTION_LABELS: Record<string, string> = {
  JUMP: 'JUMP!',
  SLIDE: 'SLIDE!',
  TURN_LEFT: 'TURN LEFT',
  TURN_RIGHT: 'TURN RIGHT',
  LANE_LEFT: 'LEAN LEFT',
  LANE_CENTER: 'CENTER',
  LANE_RIGHT: 'LEAN RIGHT',
  SPRINT: 'SPRINT!',
  RESURRECT: 'HANDS UP!',
};

export const CameraPip: React.FC<CameraPipProps> = ({
  debug,
  mirror,
  showSkeleton,
  onToggleSkeleton,
  onToggleLandmarkIds,
  onCalibrate,
  onToggleCamera,
  onOpenAlternatives,
  onBindElements,
  cameraActive,
  phoneLinked,
  pyCamStreamUrl,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [showIds, setShowIds] = useState(true);

  useEffect(() => {
    onBindElements(videoRef.current, canvasRef.current);
    return () => onBindElements(null, null);
  }, [onBindElements]);

  const statusColor =
    debug.status === 'ready'
      ? '#4ade80'
      : debug.status === 'calibrating' || debug.status === 'loading_model' || debug.status === 'requesting_camera'
        ? '#facc15'
        : debug.status === 'error'
          ? '#f87171'
          : '#94a3b8';

  const modeBadge =
    debug.trackingMode === 'pose_ai'
      ? 'POSE AI'
      : debug.trackingMode === 'motion'
        ? 'MOTION'
        : null;

  const statusText =
    debug.status === 'ready'
      ? `${modeBadge ?? 'LIVE'} · ${debug.fps} FPS`
      : debug.status === 'calibrating'
        ? 'CALIBRATING...'
        : debug.status === 'loading_model'
          ? 'LOADING POSE AI'
          : debug.status === 'requesting_camera'
            ? 'OPENING CAMERA'
            : debug.status === 'no_person'
              ? 'STEP INTO FRAME'
              : debug.status === 'error'
                ? 'CAMERA OFF'
                : 'CAMERA READY';

  return (
    <div
      className={`cam-pip ${expanded ? 'expanded' : ''}`}
      aria-label="Webcam body tracking monitor"
    >
      <div className="cam-pip-header">
        <div className="cam-pip-status">
          <span className="status-dot" style={{ backgroundColor: statusColor }} />
          <span>{statusText}</span>
        </div>
        <div className="cam-pip-actions">
          {cameraActive && (
            <>
              <button
                type="button"
                className="icon-chip"
                onClick={onCalibrate}
                title="Recalibrate standing baseline (C)"
              >
                <Crosshair size={13} />
              </button>
              <button
                type="button"
                className="icon-chip"
                onClick={() => {
                  const next = !showIds;
                  setShowIds(next);
                  onToggleLandmarkIds?.(next);
                }}
                title={showIds ? 'Hide landmark IDs (0-32)' : 'Show landmark IDs (0-32)'}
              >
                <Hash size={13} />
              </button>
              <button
                type="button"
                className="icon-chip"
                onClick={() => setExpanded((v) => !v)}
                title={expanded ? 'Compact camera view' : 'Expand full 33-point pose view'}
              >
                {expanded ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
              <button
                type="button"
                className="icon-chip"
                onClick={onToggleSkeleton}
                title={showSkeleton ? 'Hide skeleton overlay' : 'Show skeleton overlay'}
              >
                {showSkeleton ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
            </>
          )}
          <button
            type="button"
            className="icon-chip"
            onClick={onOpenAlternatives}
            title="Switch camera, Phone Remote QR, IP Webcam, or Video File"
          >
            <Smartphone size={13} />
          </button>
          <button
            type="button"
            className="icon-chip"
            onClick={onToggleCamera}
            title={cameraActive ? 'Disable webcam' : 'Enable webcam'}
          >
            {cameraActive ? <Camera size={13} /> : <CameraOff size={13} />}
          </button>
        </div>
      </div>

      {cameraActive && debug.activeCameraLabel && (
        <button
          type="button"
          className="cam-source-bar"
          onClick={onOpenAlternatives}
          title="Click to switch camera or open Phone Remote"
        >
          <span className="cam-source-name">{debug.activeCameraLabel}</span>
          <span className="cam-source-switch">SWITCH</span>
        </button>
      )}

      <div className="cam-stage">
        {pyCamStreamUrl ? (
          <img
            src={pyCamStreamUrl}
            alt="Live OpenCV MediaPipe 33-point webcam stream"
            className="cam-video"
          />
        ) : (
          <>
            <video
              ref={videoRef}
              className={`cam-video ${mirror ? 'mirrored' : ''}`}
              muted
              playsInline
              autoPlay
            />
            <canvas ref={canvasRef} width={480} height={360} className="cam-overlay" />
          </>
        )}

        {!pyCamStreamUrl && debug.status === 'error' ? (
          <div className="cam-fallback cam-error">
            <CameraOff size={20} />
            <span>{debug.errorMessage ?? 'Camera unavailable.'}</span>
            <div className="cam-btn-row">
              <button type="button" className="btn-cam-enable" onClick={onToggleCamera}>
                <Camera size={12} /> RETRY
              </button>
              <button type="button" className="btn-cam-alt" onClick={onOpenAlternatives}>
                <Smartphone size={12} /> ALT
              </button>
            </div>
          </div>
        ) : !cameraActive ? (
          <div className="cam-fallback">
            <Camera size={20} />
            <div className="cam-btn-row">
              <button type="button" className="btn-cam-enable" onClick={onToggleCamera}>
                WEBCAM
              </button>
              <button type="button" className="btn-cam-alt" onClick={onOpenAlternatives}>
                <Smartphone size={12} /> PHONE
              </button>
            </div>
            <span className="cam-hint">
              {phoneLinked ? 'Phone Remote Linked!' : 'PC Webcam, Phone QR, or IP Cam'}
            </span>
          </div>
        ) : null}

        {debug.lastAction && (
          <div className="cam-action-badge">{ACTION_LABELS[debug.lastAction] ?? debug.lastAction}</div>
        )}

        {cameraActive && debug.calibrated && (
          <div className="cam-lane-strip">
            <span className={debug.laneEstimate === -1 ? 'active' : ''}>L</span>
            <span className={debug.laneEstimate === 0 ? 'active' : ''}>C</span>
            <span className={debug.laneEstimate === 1 ? 'active' : ''}>R</span>
          </div>
        )}
      </div>

      {cameraActive && (
        <div className="cam-jog-bar">
          <span className="cam-jog-label">JOG</span>
          <div className="cam-jog-track">
            <div
              className="cam-jog-fill"
              style={{ width: `${Math.round(debug.jogEnergy * 100)}%` }}
            />
          </div>
          <div className="cam-pose-pills">
            <span className={debug.leftArmRaised ? 'lit' : ''}>L-ARM</span>
            <span className={debug.isJumping || debug.bothHandsUp ? 'lit' : ''}>HOP</span>
            <span className={debug.isCrouching ? 'lit' : ''}>DUCK</span>
            <span className={debug.rightArmRaised ? 'lit' : ''}>R-ARM</span>
          </div>
        </div>
      )}
    </div>
  );
};
