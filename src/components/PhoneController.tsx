import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  Pause,
  Smartphone,
  Zap,
} from 'lucide-react';
import type { PoseActionType } from '../types/game';

export const PhoneController: React.FC = () => {
  const [lastSent, setLastSent] = useState<string>('Ready');
  const [tiltOn, setTiltOn] = useState(false);
  const [connected, setConnected] = useState(false);
  const lastTiltAt = useRef(0);
  const lastShakeAt = useRef(0);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  const send = useCallback(async (action: PoseActionType | 'PAUSE' | 'PLAY') => {
    setLastSent(action);
    try {
      const res = await fetch('/api/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      setConnected(res.ok);
      if (navigator.vibrate) navigator.vibrate(25);
    } catch {
      setConnected(false);
    }
  }, []);

  // Optional tilt & jump-shake sensors on phone!
  useEffect(() => {
    if (!tiltOn) return;

    const onOrient = (e: DeviceOrientationEvent) => {
      const gamma = e.gamma ?? 0; // left/right tilt in degrees
      const now = performance.now();
      if (now - lastTiltAt.current < 260) return;
      if (gamma < -16) {
        lastTiltAt.current = now;
        void send('LANE_LEFT');
      } else if (gamma > 16) {
        lastTiltAt.current = now;
        void send('LANE_RIGHT');
      } else if (Math.abs(gamma) < 7) {
        lastTiltAt.current = now;
        void send('LANE_CENTER');
      }
    };

    const onMotion = (e: DeviceMotionEvent) => {
      const ay = e.acceleration?.y ?? e.accelerationIncludingGravity?.y ?? 0;
      const now = performance.now();
      if (now - lastShakeAt.current < 600) return;
      if (ay > 16) {
        lastShakeAt.current = now;
        void send('JUMP');
      } else if (ay < -14) {
        lastShakeAt.current = now;
        void send('SLIDE');
      }
    };

    window.addEventListener('deviceorientation', onOrient);
    window.addEventListener('devicemotion', onMotion);
    return () => {
      window.removeEventListener('deviceorientation', onOrient);
      window.removeEventListener('devicemotion', onMotion);
    };
  }, [tiltOn, send]);

  const onSwipeStart = (e: React.TouchEvent) => {
    touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };

  const onSwipeEnd = (e: React.TouchEvent) => {
    if (!touchStart.current) return;
    const dx = e.changedTouches[0].clientX - touchStart.current.x;
    const dy = e.changedTouches[0].clientY - touchStart.current.y;
    touchStart.current = null;
    if (Math.hypot(dx, dy) < 28) return;
    if (Math.abs(dx) > Math.abs(dy)) void send(dx < 0 ? 'TURN_LEFT' : 'TURN_RIGHT');
    else void send(dy < 0 ? 'JUMP' : 'SLIDE');
  };

  return (
    <div
      className="phone-remote-shell"
      onTouchStart={onSwipeStart}
      onTouchEnd={onSwipeEnd}
    >
      <div className="phone-remote-head">
        <div className="phone-badge">
          <Smartphone size={18} />
          <span>TEMPLE RUN REMOTE</span>
        </div>
        <span className={`phone-dot ${connected ? 'live' : ''}`}>
          {connected ? 'LINKED' : 'TAP TO LINK'}
        </span>
      </div>

      <div className="phone-status-pill">Last Action: {lastSent}</div>

      <div className="phone-top-actions">
        <button type="button" className="btn-stone" onClick={() => setTiltOn((v) => !v)}>
          {tiltOn ? 'TILT & SHAKE: ON' : 'TILT & SHAKE: OFF'}
        </button>
        <button type="button" className="btn-stone" onClick={() => void send('PAUSE')}>
          <Pause size={16} /> PAUSE
        </button>
      </div>

      <div className="phone-dpad">
        <button type="button" className="pad-btn turn" onClick={() => void send('TURN_LEFT')}>
          <CornerUpLeft size={26} />
          <span>TURN L</span>
        </button>
        <button type="button" className="pad-btn main" onClick={() => void send('JUMP')}>
          <ArrowUp size={34} />
          <span>JUMP</span>
        </button>
        <button type="button" className="pad-btn turn" onClick={() => void send('TURN_RIGHT')}>
          <CornerUpRight size={26} />
          <span>TURN R</span>
        </button>

        <button type="button" className="pad-btn lane" onClick={() => void send('LANE_LEFT')}>
          <ArrowLeft size={30} />
          <span>LEFT</span>
        </button>
        <button type="button" className="pad-btn sprint" onClick={() => void send('SPRINT')}>
          <Zap size={28} />
          <span>SPRINT</span>
        </button>
        <button type="button" className="pad-btn lane" onClick={() => void send('LANE_RIGHT')}>
          <ArrowRight size={30} />
          <span>RIGHT</span>
        </button>

        <div />
        <button type="button" className="pad-btn main" onClick={() => void send('SLIDE')}>
          <ArrowDown size={34} />
          <span>SLIDE</span>
        </button>
        <div />
      </div>

      <p className="phone-tip">
        Swipe anywhere or tap buttons. Works over Wi-Fi/hotspot — no Link to Windows needed!
      </p>
    </div>
  );
};
