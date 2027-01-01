import React from 'react';
import {
  Camera,
  Coins,
  Gem,
  Keyboard,
  Settings,
  ShoppingBag,
  Smartphone,
  Trophy,
} from 'lucide-react';
import type { SaveData } from '../types/game';

interface TitleOverlayProps {
  save: SaveData;
  onPlayCamera: () => void;
  onPlayKeyboard: () => void;
  onOpenShop: () => void;
  onOpenSettings: () => void;
  onOpenAlternatives: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  save,
  onPlayCamera,
  onPlayKeyboard,
  onOpenShop,
  onOpenSettings,
  onOpenAlternatives,
}) => {
  return (
    <div className="title-overlay">
      {/* Top wallet bar */}
      <div className="title-topbar">
        <div className="hud-pill hud-best">
          <Trophy size={15} />
          <span>BEST {save.highScore.toLocaleString()}</span>
        </div>
        <div className="hud-cluster">
          <div className="hud-pill hud-coin">
            <Coins size={15} />
            <span>{save.totalCoins.toLocaleString()}</span>
          </div>
          <div className="hud-pill hud-gem">
            <Gem size={15} />
            <span>{save.gems}</span>
          </div>
        </div>
      </div>

      {/* Center hero emblem */}
      <div className="title-hero">
        <div className="title-eyebrow">CURSED IDOL · BODY-TRACKED EDITION</div>
        <h1 className="temple-title">
          TEMPLE RUN
          <span className="title-cv-badge">CV</span>
        </h1>
        <p className="title-tagline">
          Jump, duck, lean & raise your arms in front of your webcam to outrun the Demon Monkeys.
        </p>

        <div className="title-cta-stack">
          <button type="button" className="btn-gold btn-xl" onClick={onPlayCamera}>
            <Camera size={22} />
            PLAY WITH CAMERA
          </button>
          <button type="button" className="btn-stone" onClick={onPlayKeyboard}>
            <Keyboard size={18} />
            PLAY WITH KEYBOARD / TOUCH
          </button>
        </div>

        <div className="title-secondary-row">
          <button type="button" className="btn-ghost" onClick={onOpenAlternatives}>
            <Smartphone size={16} />
            PHONE / ALT CAMERA
          </button>
          <button type="button" className="btn-ghost" onClick={onOpenShop}>
            <ShoppingBag size={16} />
            UPGRADES & SKINS
          </button>
          <button type="button" className="btn-ghost" onClick={onOpenSettings}>
            <Settings size={16} />
            CONTROLS & CALIBRATION
          </button>
        </div>
      </div>

      {/* Quick body movement legend */}
      <div className="gesture-strip">
        <div className="gesture-chip">
          <span className="g-key">HOP / ARMS UP</span>
          <span className="g-act">Jump</span>
        </div>
        <div className="gesture-chip">
          <span className="g-key">SQUAT / DUCK</span>
          <span className="g-act">Slide</span>
        </div>
        <div className="gesture-chip">
          <span className="g-key">LEAN L / R</span>
          <span className="g-act">Shift Lane</span>
        </div>
        <div className="gesture-chip">
          <span className="g-key">ARM OUT L / R</span>
          <span className="g-act">Turn 90°</span>
        </div>
        <div className="gesture-chip">
          <span className="g-key">JOG IN PLACE</span>
          <span className="g-act">Charge Sprint</span>
        </div>
      </div>
    </div>
  );
};
