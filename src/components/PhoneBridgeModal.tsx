import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Copy,
  Film,
  Smartphone,
  Wifi,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import type { CameraDeviceOption } from '../types/game';

interface PhoneBridgeModalProps {
  cameras: CameraDeviceOption[];
  activeCameraLabel: string | null;
  onRefreshCameras: () => void;
  onSelectCamera: (deviceId: string) => void;
  onConnectIpCam: (url: string) => void;
  onPickVideoFile: (file: File) => void;
  onToggleOnScreenPad: () => void;
  onScreenPadEnabled: boolean;
  onClose: () => void;
}

type TabId = 'webcam' | 'phone_remote' | 'ipcam' | 'video';

export const PhoneBridgeModal: React.FC<PhoneBridgeModalProps> = ({
  cameras,
  activeCameraLabel,
  onRefreshCameras,
  onSelectCamera,
  onConnectIpCam,
  onPickVideoFile,
  onToggleOnScreenPad,
  onScreenPadEnabled,
  onClose,
}) => {
  const [tab, setTab] = useState<TabId>('webcam');
  const [phoneUrl, setPhoneUrl] = useState<string>(window.location.origin + '/?phone=1');
  const [lanIps, setLanIps] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);
  const [ipCamUrl, setIpCamUrl] = useState('http://192.168.1.5:8080/video');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    onRefreshCameras();
    fetch('/api/info')
      .then((r) => r.json())
      .then((data: { phoneUrl?: string; lanIps?: string[] }) => {
        if (data.phoneUrl) setPhoneUrl(data.phoneUrl);
        if (Array.isArray(data.lanIps)) setLanIps(data.lanIps);
      })
      .catch(() => {});
  }, [onRefreshCameras]);

  const copyUrl = () => {
    navigator.clipboard?.writeText(phoneUrl).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="center-overlay backdrop-blur">
      <div className="modal-card bridge-card">
        <div className="modal-header">
          <div>
            <h2 className="temple-title sm">CAMERA & ALTERNATIVES</h2>
            <p className="modal-sub">
              Skip Link to Windows / V2025 — use your laptop webcam, Wi-Fi Phone Remote, IP Webcam, or a body video.
            </p>
          </div>
          <button type="button" className="hud-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div className="bridge-tabs">
          <button type="button" className={tab === 'webcam' ? 'active' : ''} onClick={() => setTab('webcam')}>
            <Camera size={15} /> PC Webcam
          </button>
          <button type="button" className={tab === 'phone_remote' ? 'active' : ''} onClick={() => setTab('phone_remote')}>
            <Smartphone size={15} /> Phone Remote
          </button>
          <button type="button" className={tab === 'ipcam' ? 'active' : ''} onClick={() => setTab('ipcam')}>
            <Wifi size={15} /> IP Webcam
          </button>
          <button type="button" className={tab === 'video' ? 'active' : ''} onClick={() => setTab('video')}>
            <Film size={15} /> Video Test
          </button>
        </div>

        {tab === 'webcam' && (
          <div className="bridge-panel">
            <p className="bridge-note">
              Your PC has a real <strong>Integrated Webcam</strong>. If Windows picked a disconnected virtual camera like <code>V2025 / Link to Windows</code>, select your hardware webcam below:
            </p>
            <div className="cam-device-list">
              {cameras.length === 0 ? (
                <div className="bridge-empty">
                  No camera labels yet — click refresh or allow camera permission first.
                </div>
              ) : (
                cameras.map((cam) => {
                  const isActive = activeCameraLabel === cam.label;
                  return (
                    <button
                      key={cam.deviceId || cam.label}
                      type="button"
                      className={`cam-device-item ${isActive ? 'active' : ''} ${cam.isVirtual ? 'virtual' : ''}`}
                      onClick={() => {
                        onSelectCamera(cam.deviceId);
                        onClose();
                      }}
                    >
                      <Camera size={16} />
                      <div className="cam-device-meta">
                        <span>{cam.label}</span>
                        {cam.isVirtual ? (
                          <small className="tag-warn">Virtual / Phone Link</small>
                        ) : (
                          <small className="tag-ok">Hardware Webcam</small>
                        )}
                      </div>
                      {isActive && <Check size={16} />}
                    </button>
                  );
                })
              )}
            </div>
            <div className="btn-row">
              <button type="button" className="btn-stone" onClick={onRefreshCameras}>
                REFRESH CAMERAS
              </button>
              <button type="button" className="btn-ghost" onClick={onToggleOnScreenPad}>
                {onScreenPadEnabled ? 'HIDE ON-SCREEN PAD' : 'SHOW ON-SCREEN PAD'}
              </button>
            </div>
          </div>
        )}

        {tab === 'phone_remote' && (
          <div className="bridge-panel bridge-qr-wrap">
            <div className="qr-box">
              <QRCodeSVG value={phoneUrl} size={146} bgColor="#fff8e7" fgColor="#1f1404" />
            </div>
            <div className="qr-info">
              <h3>Connect your V2025 phone over Wi-Fi</h3>
              <p>
                No <strong>Link to Windows</strong> needed! Connect phone & PC to the same Wi-Fi (or phone hotspot), then scan this QR code or open:
              </p>
              <div className="url-copy-row">
                <code>{phoneUrl}</code>
                <button type="button" className="icon-chip" onClick={copyUrl} title="Copy URL">
                  {copied ? <Check size={13} /> : <Copy size={13} />}
                </button>
              </div>
              {lanIps.length > 1 && (
                <div className="ip-chips">
                  {lanIps.map((ip) => (
                    <button
                      key={ip}
                      type="button"
                      className="ip-chip"
                      onClick={() => setPhoneUrl(`http://${ip}:5173/?phone=1`)}
                    >
                      {ip}
                    </button>
                  ))}
                </div>
              )}
              <small className="bridge-sub">
                Supports big swipe buttons, tilt steering, & shake-to-jump with live instant response!
              </small>
            </div>
          </div>
        )}

        {tab === 'ipcam' && (
          <div className="bridge-panel">
            <p className="bridge-note">
              Want real <strong>phone-camera body tracking (Pose AI)</strong> without Link to Windows? Install the free <strong>IP Webcam</strong> app on your Android phone, tap <em>Start server</em>, and paste the stream URL below:
            </p>
            <div className="ipcam-input-row">
              <input
                type="url"
                value={ipCamUrl}
                onChange={(e) => setIpCamUrl(e.target.value)}
                placeholder="http://192.168.1.5:8080/video"
              />
              <button
                type="button"
                className="btn-gold sm"
                onClick={() => {
                  onConnectIpCam(ipCamUrl);
                  onClose();
                }}
              >
                CONNECT
              </button>
            </div>
            <small className="bridge-sub">
              Routed through our local LAN proxy so MediaPipe Pose AI tracks your full skeleton seamlessly with zero CORS errors.
            </small>
          </div>
        )}

        {tab === 'video' && (
          <div className="bridge-panel">
            <p className="bridge-note">
              No camera available right now? Load any local <code>.mp4</code> / <code>.webm</code> video of a person moving — our <strong>MediaPipe Pose AI</strong> will draw the skeleton and drive the runner from that video!
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onPickVideoFile(file);
                  onClose();
                }
              }}
            />
            <div className="btn-row">
              <button type="button" className="btn-gold" onClick={() => fileInputRef.current?.click()}>
                <Film size={17} />
                CHOOSE BODY VIDEO
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
