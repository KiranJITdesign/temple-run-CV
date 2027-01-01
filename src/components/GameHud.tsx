import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Coins,
  Gem,
  Magnet,
  Pause,
  Play,
  Shield,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { HudSnapshot } from '../types/game';

interface GameHudProps {
  hud: HudSnapshot;
  totalGems: number;
  muted: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onSprintBurst: () => void;
  onSaveMe: () => void;
  onSkipSaveMe: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  totalGems,
  muted,
  onToggleMute,
  onTogglePause,
  onSprintBurst,
  onSaveMe,
  onSkipSaveMe,
}) => {
  const showHud =
    hud.phase === 'playing' ||
    hud.phase === 'countdown' ||
    hud.phase === 'paused' ||
    hud.phase === 'save_me';

  if (!showHud) return null;

  return (
    <>
      {/* Subtle red vignette when Demon Monkeys close in */}
      {hud.monkeyDanger > 0.55 && (
        <div
          className="danger-vignette"
          style={{ opacity: Math.min(0.85, (hud.monkeyDanger - 0.5) * 1.6) }}
        />
      )}

      {/* Top HUD Bar */}
      <div className="hud-top">
        <div className="hud-cluster">
          <div className="hud-pill hud-score">
            <span className="hud-label">SCORE</span>
            <span className="hud-val">{hud.score.toLocaleString()}</span>
            <span className="hud-mult">×{hud.multiplier}</span>
          </div>
          <div className="hud-pill">
            <span className="hud-label">DIST</span>
            <span className="hud-val">{hud.distance}m</span>
          </div>
        </div>

        <div className="hud-cluster">
          <div className="hud-pill hud-coin">
            <Coins size={16} />
            <span className="hud-val">{hud.coins}</span>
          </div>
          <div className="hud-pill hud-gem">
            <Gem size={16} />
            <span className="hud-val">{totalGems}</span>
          </div>
          <button
            type="button"
            className="hud-btn"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <button
            type="button"
            className="hud-btn"
            onClick={onTogglePause}
            aria-label={hud.phase === 'paused' ? 'Resume game' : 'Pause game'}
          >
            {hud.phase === 'paused' ? <Play size={18} /> : <Pause size={18} />}
          </button>
        </div>
      </div>

      {/* Active Power-Up Timers */}
      {hud.activePowerUps.length > 0 && (
        <div className="hud-powerups">
          {hud.activePowerUps.map((pu) => {
            const pct = Math.max(0, Math.min(100, (pu.remaining / pu.duration) * 100));
            return (
              <div key={pu.type} className={`pu-bar pu-${pu.type}`}>
                {pu.type === 'magnet' && <Magnet size={15} />}
                {pu.type === 'shield' && <Shield size={15} />}
                {pu.type === 'sprint' && <Zap size={15} />}
                <div className="pu-track">
                  <div className="pu-fill" style={{ width: `${pct}%` }} />
                </div>
                <span className="pu-time">{pu.remaining.toFixed(1)}s</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Jog-to-Sprint Meter (left vertical gauge) */}
      <div className="sprint-gauge-wrap">
        <button
          type="button"
          className={`sprint-gauge ${hud.sprintCharge >= 0.85 ? 'ready' : ''}`}
          onClick={onSprintBurst}
          disabled={hud.sprintCharge < 0.85}
          title="Jog in place to charge Solar Sprint!"
        >
          <Zap size={15} />
          <div className="sprint-track">
            <div className="sprint-fill" style={{ height: `${Math.round(hud.sprintCharge * 100)}%` }} />
          </div>
          <span>{hud.sprintCharge >= 0.85 ? 'BOOST' : 'JOG'}</span>
        </button>
      </div>

      {/* Upcoming 90° Turn Prompt */}
      {hud.phase === 'playing' && hud.upcomingTurn && (
        <div
          className="turn-prompt"
          style={{ transform: `translateX(-50%) scale(${0.92 + hud.upcomingTurnUrgency * 0.16})` }}
        >
          {(hud.upcomingTurn === 'left' || hud.upcomingTurn === 'both') && (
            <div className="turn-arrow">
              <ArrowLeft size={26} strokeWidth={3} />
              <span>TURN</span>
            </div>
          )}
          {(hud.upcomingTurn === 'right' || hud.upcomingTurn === 'both') && (
            <div className="turn-arrow">
              <span>TURN</span>
              <ArrowRight size={26} strokeWidth={3} />
            </div>
          )}
        </div>
      )}

      {/* Action / Status Banner */}
      {hud.statusBanner && hud.phase === 'playing' && (
        <div className="status-banner">{hud.statusBanner}</div>
      )}

      {/* Countdown Overlay */}
      {hud.phase === 'countdown' && (
        <div className="center-overlay">
          <div className="countdown-ring">
            <span className="countdown-num">{hud.countdownValue}</span>
            <span className="countdown-sub">GET READY TO RUN!</span>
          </div>
        </div>
      )}

      {/* Pause Overlay */}
      {hud.phase === 'paused' && (
        <div className="center-overlay backdrop-blur">
          <div className="modal-card compact">
            <h2 className="temple-title sm">PAUSED</h2>
            <p className="modal-sub">Catch your breath — the Demon Monkeys are waiting.</p>
            <div className="btn-row">
              <button type="button" className="btn-gold" onClick={onTogglePause}>
                <Play size={18} />
                RESUME
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Me / Resurrection Prompt */}
      {hud.phase === 'save_me' && (
        <div className="center-overlay backdrop-blur">
          <div className="modal-card compact">
            <h2 className="temple-title sm">SAVE ME?</h2>
            <p className="modal-sub">Raise both hands or click to resurrect with a golden shield!</p>
            <div className="saveme-timer">{hud.saveMeTimer.toFixed(1)}s</div>
            <div className="btn-row">
              <button
                type="button"
                className="btn-gold"
                onClick={onSaveMe}
                disabled={!hud.canSaveMe}
              >
                <Gem size={17} />
                RESURRECT ({hud.saveMeCost})
              </button>
              <button type="button" className="btn-ghost" onClick={onSkipSaveMe}>
                SKIP
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Speed Strip */}
      {hud.phase === 'playing' && (
        <div className="hud-bottom-mini">
          <span>PACE {hud.speedPct}%</span>
          <div className="pace-track">
            <div className="pace-fill" style={{ width: `${hud.speedPct}%` }} />
          </div>
        </div>
      )}
    </>
  );
};
