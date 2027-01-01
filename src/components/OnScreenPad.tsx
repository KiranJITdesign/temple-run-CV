import React from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
} from 'lucide-react';

interface OnScreenPadProps {
  visible: boolean;
  onJump: () => void;
  onSlide: () => void;
  onLeft: () => void;
  onRight: () => void;
  onTurnLeft: () => void;
  onTurnRight: () => void;
}

export const OnScreenPad: React.FC<OnScreenPadProps> = ({
  visible,
  onJump,
  onSlide,
  onLeft,
  onRight,
  onTurnLeft,
  onTurnRight,
}) => {
  if (!visible) return null;

  return (
    <div className="onscreen-pad" aria-label="On-screen game controls">
      <div className="osp-group">
        <button type="button" className="osp-btn" onClick={onTurnLeft} title="Turn Left (Q)">
          <CornerUpLeft size={18} />
        </button>
        <button type="button" className="osp-btn" onClick={onLeft} title="Shift Left (A)">
          <ArrowLeft size={20} />
        </button>
        <button type="button" className="osp-btn" onClick={onRight} title="Shift Right (D)">
          <ArrowRight size={20} />
        </button>
        <button type="button" className="osp-btn" onClick={onTurnRight} title="Turn Right (E)">
          <CornerUpRight size={18} />
        </button>
      </div>
      <div className="osp-group">
        <button type="button" className="osp-btn accent" onClick={onJump} title="Jump (W / Space)">
          <ArrowUp size={22} />
        </button>
        <button type="button" className="osp-btn accent" onClick={onSlide} title="Slide (S)">
          <ArrowDown size={22} />
        </button>
      </div>
    </div>
  );
};
