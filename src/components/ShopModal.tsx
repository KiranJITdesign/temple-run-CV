import React from 'react';
import { Check, Coins, Flame, Magnet, Shield, X, Zap } from 'lucide-react';
import {
  EXPLORER_SKINS,
  getUpgradeCost,
  type SaveData,
  UPGRADE_META,
  type UpgradeLevels,
} from '../types/game';

interface ShopModalProps {
  save: SaveData;
  onBuyUpgrade: (key: keyof UpgradeLevels) => void;
  onSelectOrBuySkin: (skinId: string) => void;
  onClose: () => void;
}

const ICONS: Record<string, React.ReactNode> = {
  magnet: <Magnet size={19} />,
  shield: <Shield size={19} />,
  zap: <Zap size={19} />,
  flame: <Flame size={19} />,
};

export const ShopModal: React.FC<ShopModalProps> = ({
  save,
  onBuyUpgrade,
  onSelectOrBuySkin,
  onClose,
}) => {
  const keys: Array<keyof UpgradeLevels> = ['magnet', 'shield', 'sprint', 'multiplier'];

  return (
    <div className="center-overlay backdrop-blur">
      <div className="modal-card shop-card">
        <div className="modal-header">
          <div>
            <h2 className="temple-title sm">TEMPLE ARMORY</h2>
            <p className="modal-sub">Spend collected coins on power-up relics & explorer outfits</p>
          </div>
          <div className="hud-cluster">
            <div className="hud-pill hud-coin">
              <Coins size={15} />
              <span>{save.totalCoins.toLocaleString()}</span>
            </div>
            <button type="button" className="hud-btn" onClick={onClose} aria-label="Close shop">
              <X size={18} />
            </button>
          </div>
        </div>

        <h3 className="section-label">POWER-UP UPGRADES</h3>
        <div className="upgrade-grid">
          {keys.map((key) => {
            const meta = UPGRADE_META[key];
            const level = save.upgrades[key];
            const maxed = level >= 5;
            const cost = getUpgradeCost(key, level);
            const canAfford = save.totalCoins >= cost;
            return (
              <div key={key} className="upgrade-card">
                <div className="upgrade-icon">{ICONS[meta.icon]}</div>
                <div className="upgrade-info">
                  <div className="upgrade-title">{meta.name}</div>
                  <div className="upgrade-desc">{meta.desc}</div>
                  <div className="level-pips">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span key={i} className={i < level ? 'filled' : ''} />
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className={maxed ? 'btn-ghost sm' : 'btn-gold sm'}
                  disabled={maxed || !canAfford}
                  onClick={() => onBuyUpgrade(key)}
                >
                  {maxed ? 'MAX' : `${cost}`}
                </button>
              </div>
            );
          })}
        </div>

        <h3 className="section-label">EXPLORER SKINS</h3>
        <div className="skin-grid">
          {EXPLORER_SKINS.map((skin) => {
            const unlocked = save.unlockedSkins.includes(skin.id);
            const selected = save.selectedSkin === skin.id;
            const canAfford = save.totalCoins >= skin.cost;
            return (
              <button
                key={skin.id}
                type="button"
                className={`skin-card ${selected ? 'selected' : ''}`}
                onClick={() => onSelectOrBuySkin(skin.id)}
                disabled={!unlocked && !canAfford}
              >
                <div className="skin-swatch">
                  <span style={{ background: skin.hat }} />
                  <span style={{ background: skin.shirt }} />
                  <span style={{ background: skin.accent }} />
                </div>
                <div className="skin-name">{skin.name}</div>
                <div className="skin-status">
                  {selected ? (
                    <>
                      <Check size={13} /> EQUIPPED
                    </>
                  ) : unlocked ? (
                    'SELECT'
                  ) : (
                    `${skin.cost} COINS`
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
