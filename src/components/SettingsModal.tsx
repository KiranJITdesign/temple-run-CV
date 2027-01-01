import React from 'react';
import { Crosshair, X } from 'lucide-react';
import type { GameSettings } from '../types/game';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (patch: Partial<GameSettings>) => void;
  onRecalibrate: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onRecalibrate,
  onClose,
}) => {
  return (
    <div className="center-overlay backdrop-blur">
      <div className="modal-card settings-card">
        <div className="modal-header">
          <div>
            <h2 className="temple-title sm">CONTROLS & CALIBRATION</h2>
            <p className="modal-sub">Tune body-tracking sensitivity and fallback controls</p>
          </div>
          <button type="button" className="hud-btn" onClick={onClose} aria-label="Close settings">
            <X size={18} />
          </button>
        </div>

        <div className="settings-list">
          <div className="setting-row">
            <div>
              <div className="setting-title">Motion Sensitivity</div>
              <div className="setting-desc">
                Higher triggers jumps, ducks, and lane shifts with smaller movements.
              </div>
            </div>
            <div className="slider-wrap">
              <input
                type="range"
                min={0.6}
                max={1.6}
                step={0.05}
                value={settings.sensitivity}
                onChange={(e) => onChange({ sensitivity: parseFloat(e.target.value) })}
              />
              <span>{settings.sensitivity.toFixed(2)}×</span>
            </div>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-title">Hands-Up Jump Assist</div>
              <div className="setting-desc">
                Allow raising both hands overhead as an alternative to jumping (great for tight spaces).
              </div>
            </div>
            <button
              type="button"
              className={`toggle-btn ${settings.handsUpJump ? 'on' : ''}`}
              onClick={() => onChange({ handsUpJump: !settings.handsUpJump })}
            >
              {settings.handsUpJump ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-title">Running Mode</div>
              <div className="setting-desc">
                Sprint Boost keeps auto-run active while jogging charges Solar Sprint. Pace Control scales speed to your jogging.
              </div>
            </div>
            <button
              type="button"
              className="toggle-btn on"
              onClick={() =>
                onChange({
                  jogMode:
                    settings.jogMode === 'sprint_boost' ? 'pace_control' : 'sprint_boost',
                })
              }
            >
              {settings.jogMode === 'sprint_boost' ? 'SPRINT BOOST' : 'PACE CONTROL'}
            </button>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-title">Mirror Selfie View</div>
              <div className="setting-desc">Flip horizontally so your real left/right matches screen left/right.</div>
            </div>
            <button
              type="button"
              className={`toggle-btn ${settings.mirrorCamera ? 'on' : ''}`}
              onClick={() => onChange({ mirrorCamera: !settings.mirrorCamera })}
            >
              {settings.mirrorCamera ? 'MIRRORED' : 'RAW'}
            </button>
          </div>

          <div className="setting-row">
            <div>
              <div className="setting-title">Skeleton Guide Overlay</div>
              <div className="setting-desc">Show detected pose bones and calibrated jump/duck thresholds.</div>
            </div>
            <button
              type="button"
              className={`toggle-btn ${settings.showSkeleton ? 'on' : ''}`}
              onClick={() => onChange({ showSkeleton: !settings.showSkeleton })}
            >
              {settings.showSkeleton ? 'SHOW' : 'HIDE'}
            </button>
          </div>
        </div>

        <div className="keyboard-guide">
          <h3 className="section-label">KEYBOARD & TOUCH FALLBACK</h3>
          <div className="kb-grid">
            <span><kbd>↑</kbd> / <kbd>W</kbd> / <kbd>Space</kbd> Jump</span>
            <span><kbd>↓</kbd> / <kbd>S</kbd> Slide</span>
            <span><kbd>←</kbd> / <kbd>A</kbd> Shift / Turn Left</span>
            <span><kbd>→</kbd> / <kbd>D</kbd> Shift / Turn Right</span>
            <span><kbd>Q</kbd> / <kbd>E</kbd> Force Turn L/R</span>
            <span><kbd>C</kbd> Recalibrate · <kbd>P</kbd> Pause</span>
          </div>
        </div>

        <div className="btn-row">
          <button type="button" className="btn-gold" onClick={onRecalibrate}>
            <Crosshair size={16} />
            RECALIBRATE CAMERA
          </button>
          <button type="button" className="btn-ghost" onClick={onClose}>
            DONE
          </button>
        </div>
      </div>
    </div>
  );
};
