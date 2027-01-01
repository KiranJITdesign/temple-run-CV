import React from 'react';
import { Coins, Gem, Home, RotateCcw, ShoppingBag, Trophy } from 'lucide-react';
import type { HudSnapshot } from '../types/game';

interface GameOverOverlayProps {
  hud: HudSnapshot;
  highScore: number;
  onRetry: () => void;
  onOpenShop: () => void;
  onTitle: () => void;
}

const DEATH_TEXT: Record<string, string> = {
  pit: 'You tumbled into the ancient chasm!',
  obstacle: 'Blocked by a temple trap!',
  missed_turn: 'Missed the 90° temple turn!',
  monkey: 'The Demon Monkeys caught up!',
};

export const GameOverOverlay: React.FC<GameOverOverlayProps> = ({
  hud,
  highScore,
  onRetry,
  onOpenShop,
  onTitle,
}) => {
  if (hud.phase !== 'gameover') return null;

  return (
    <div className="center-overlay backdrop-blur">
      <div className="modal-card gameover-card">
        {hud.isNewBest && (
          <div className="new-best-ribbon">
            <Trophy size={15} />
            NEW HIGH SCORE!
          </div>
        )}
        <h2 className="temple-title sm">RUN COMPLETE</h2>
        <p className="modal-sub">
          {hud.deathReason ? DEATH_TEXT[hud.deathReason] : 'Valiant escape!'}
        </p>

        <div className="stats-grid">
          <div className="stat-box primary">
            <span className="stat-lbl">SCORE</span>
            <span className="stat-num">{hud.score.toLocaleString()}</span>
            <span className="stat-note">BEST {highScore.toLocaleString()}</span>
          </div>
          <div className="stat-box">
            <span className="stat-lbl">DISTANCE</span>
            <span className="stat-num">{hud.distance}m</span>
          </div>
          <div className="stat-box coin">
            <span className="stat-lbl">
              <Coins size={13} /> COINS
            </span>
            <span className="stat-num">+{hud.coins}</span>
          </div>
          <div className="stat-box gem">
            <span className="stat-lbl">
              <Gem size={13} /> GEMS
            </span>
            <span className="stat-num">+{hud.gemsEarned}</span>
          </div>
        </div>

        {/* Body tracking action telemetry */}
        <div className="telemetry-row">
          <div>
            <strong>{hud.telemetry.jumps}</strong>
            <span>Jumps</span>
          </div>
          <div>
            <strong>{hud.telemetry.slides}</strong>
            <span>Slides</span>
          </div>
          <div>
            <strong>{hud.telemetry.turns}</strong>
            <span>Turns</span>
          </div>
          <div>
            <strong>{hud.telemetry.laneShifts}</strong>
            <span>Shifts</span>
          </div>
          <div>
            <strong>{hud.telemetry.sprints}</strong>
            <span>Sprints</span>
          </div>
        </div>

        <div className="btn-row">
          <button type="button" className="btn-gold btn-lg" onClick={onRetry}>
            <RotateCcw size={18} />
            RUN AGAIN
          </button>
          <button type="button" className="btn-stone" onClick={onOpenShop}>
            <ShoppingBag size={17} />
            SHOP
          </button>
          <button type="button" className="btn-ghost" onClick={onTitle}>
            <Home size={17} />
            MENU
          </button>
        </div>
      </div>
    </div>
  );
};
