#!/usr/bin/env python3
"""
Real-Time OpenCV + MediaPipe 33-Point Pose Tracking Bridge for Temple Run CV.
Streams live annotated MJPEG video + JSON telemetry + instant game actions
straight to the web app (works even inside browsers/webviews that block getUserMedia!).

Usage:
  python scripts/pose_camera_server.py
"""

import json
import math
import os
import threading
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_py
from mediapipe.tasks.python import vision

HOST = "127.0.0.1"
PORT = int(os.environ.get("PYCAM_PORT", "8765"))
VITE_ACTION_URL = os.environ.get("VITE_ACTION_URL", "http://127.0.0.1:5173/api/action")
MODEL_PATH = str(
    Path(__file__).resolve().parent.parent
    / "public"
    / "mediapipe"
    / "models"
    / "pose_landmarker_lite.task"
)

# Full 33-point BlazePose skeleton connections
SKELETON_CONNECTIONS: List[Tuple[int, int]] = [
    (11, 12), (11, 23), (12, 24), (23, 24),  # torso
    (11, 13), (13, 15), (15, 17), (15, 19), (15, 21), (17, 19),  # left arm/hand
    (12, 14), (14, 16), (16, 18), (16, 20), (16, 22), (18, 20),  # right arm/hand
    (23, 25), (25, 27), (27, 29), (27, 31), (29, 31),  # left leg/foot
    (24, 26), (26, 28), (28, 30), (28, 32), (30, 32),  # right leg/foot
]
LABELED_IDS = {0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32}

LM_NOSE = 0
LM_LS, LM_RS = 11, 12
LM_LW, LM_RW = 15, 16
LM_LH, LM_RH = 23, 24
LM_LK, LM_RK = 25, 26


def post_action_async(payload: dict) -> None:
    def _send():
        try:
            body = json.dumps(payload).encode("utf-8")
            req = urllib.request.Request(
                VITE_ACTION_URL,
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=0.6):
                pass
        except Exception:
            pass

    threading.Thread(target=_send, daemon=True).start()


def open_best_camera() -> Tuple[Optional[cv2.VideoCapture], int, str]:
    preferred = os.environ.get("CAM_INDEX")
    indices = [int(preferred)] if preferred is not None else [0, 1, 2]
    for idx in indices:
        for backend in (cv2.CAP_DSHOW, cv2.CAP_ANY):
            try:
                cap = cv2.VideoCapture(idx, backend)
                if not cap.isOpened():
                    cap.release()
                    continue
                cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
                cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
                cap.set(cv2.CAP_PROP_FPS, 30)
                ok = False
                for _ in range(5):
                    ret, frame = cap.read()
                    if ret and frame is not None and frame.size > 0:
                        ok = True
                        break
                    time.sleep(0.05)
                if ok:
                    name = f"Integrated Webcam (index {idx})" if idx == 0 else f"Camera {idx}"
                    return cap, idx, name
                cap.release()
            except Exception:
                pass
    return None, -1, "None"


class PoseEngine:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.latest_jpeg: Optional[bytes] = None
        self.frame_cond = threading.Condition(self.lock)
        self.running = True

        self.show_skeleton = True
        self.show_ids = True
        self.sensitivity = 1.0
        self.hands_up_jump = True

        # Calibration state
        self.calibrating = True
        self.cal_start = time.monotonic()
        self.cal_duration = 1.4
        self.cal_samples: List[Dict[str, float]] = []
        self.baseline: Optional[Dict[str, float]] = None

        # Smoothed pose state
        self.smooth_cx = 0.5
        self.smooth_sy = 0.42
        self.prev_sy = 0.42
        self.prev_ts = 0.0
        self.smooth_vy = 0.0
        self.current_lane = 0
        self.left_arm = False
        self.right_arm = False
        self.both_hands = False
        self.is_jumping = False
        self.is_crouching = False
        self.jog_energy = 0.0
        self.bob_history: List[Tuple[float, float]] = []
        self.last_jog_push = 0.0

        # Cooldowns
        self.last_jump_at = 0.0
        self.last_slide_at = 0.0
        self.last_tl_at = 0.0
        self.last_tr_at = 0.0
        self.last_sprint_at = 0.0
        self.last_resurrect_at = 0.0
        self.last_action: Optional[str] = None
        self.last_action_at = 0.0

        # Telemetry
        self.fps = 0.0
        self.cam_name = "Opening camera..."
        self.cam_ok = False
        self.person_detected = False
        self.error_msg: Optional[str] = None

    def trigger_calibration(self) -> None:
        with self.lock:
            self.calibrating = True
            self.cal_start = time.monotonic()
            self.cal_samples = []

    def toggle_ids(self, val: Optional[bool] = None) -> bool:
        with self.lock:
            self.show_ids = (not self.show_ids) if val is None else bool(val)
            return self.show_ids

    def toggle_skeleton(self, val: Optional[bool] = None) -> bool:
        with self.lock:
            self.show_skeleton = (not self.show_skeleton) if val is None else bool(val)
            return self.show_skeleton

    def set_sensitivity(self, s: float) -> None:
        with self.lock:
            self.sensitivity = max(0.55, min(1.8, float(s)))

    def get_state(self) -> dict:
        with self.lock:
            now = time.monotonic()
            cal_progress = (
                min(1.0, (now - self.cal_start) / self.cal_duration)
                if self.calibrating
                else (1.0 if self.baseline else 0.0)
            )
            return {
                "ok": self.cam_ok,
                "camName": self.cam_name,
                "error": self.error_msg,
                "fps": round(self.fps),
                "personDetected": self.person_detected,
                "calibrated": self.baseline is not None,
                "calibrating": self.calibrating,
                "calibrationProgress": round(cal_progress, 2),
                "lane": self.current_lane,
                "isJumping": self.is_jumping,
                "isCrouching": self.is_crouching,
                "leftArmRaised": self.left_arm,
                "rightArmRaised": self.right_arm,
                "bothHandsUp": self.both_hands,
                "jogEnergy": round(self.jog_energy, 3),
                "lastAction": self.last_action if (now - self.last_action_at) < 0.9 else None,
                "showIds": self.show_ids,
                "showSkeleton": self.show_skeleton,
            }

    def fire_action(self, action: str, now: float) -> None:
        self.last_action = action
        self.last_action_at = now
        post_action_async({"action": action, "source": "pycam"})

    def finalize_calibration(self) -> None:
        if len(self.cal_samples) >= 3:
            n = len(self.cal_samples)
            self.baseline = {
                "cx": sum(s["cx"] for s in self.cal_samples) / n,
                "sy": sum(s["sy"] for s in self.cal_samples) / n,
                "th": max(0.14, sum(s["th"] for s in self.cal_samples) / n),
                "sw": max(0.10, sum(s["sw"] for s in self.cal_samples) / n),
            }
        else:
            self.baseline = {"cx": 0.5, "sy": 0.44, "th": 0.28, "sw": 0.24}
        self.smooth_cx = self.baseline["cx"]
        self.smooth_sy = self.baseline["sy"]
        self.prev_sy = self.baseline["sy"]
        self.calibrating = False

    def process_landmarks(self, lms, frame: np.ndarray, now: float) -> None:
        h, w = frame.shape[:2]
        self.person_detected = True

        ls, rs = lms[LM_LS], lms[LM_RS]
        lh, rh = lms[LM_LH], lms[LM_RH]
        lw, rw = lms[LM_LW], lms[LM_RW]
        nose = lms[LM_NOSE]
        lk, rk = lms[LM_LK], lms[LM_RK]

        shoulder_vis = ((ls.visibility or 0.6) + (rs.visibility or 0.6)) * 0.5
        hip_vis = (lh.visibility or 0.0) > 0.35 and (rh.visibility or 0.0) > 0.35

        raw_sx = (ls.x + rs.x) * 0.5
        raw_sy = (ls.y + rs.y) * 0.5
        raw_hx = (lh.x + rh.x) * 0.5 if hip_vis else raw_sx
        raw_hy = (lh.y + rh.y) * 0.5 if hip_vis else raw_sy + max(0.16, abs(ls.x - rs.x) * 1.35)
        sw = max(0.08, abs(ls.x - rs.x))
        th = max(0.12, abs(raw_hy - raw_sy)) if hip_vis else max(0.14, sw * 1.35)

        # Already flipped selfie frame -> image X matches screen X directly!
        cx_raw = (raw_sx * 0.72 + raw_hx * 0.28) if hip_vis else (raw_sx * 0.75 + nose.x * 0.25)

        # Calibration
        if self.calibrating:
            if shoulder_vis > 0.32:
                self.cal_samples.append({"cx": cx_raw, "sy": raw_sy, "th": th, "sw": sw})
            elapsed = now - self.cal_start
            if (elapsed >= self.cal_duration and len(self.cal_samples) >= 5) or elapsed >= 3.2:
                self.finalize_calibration()
        elif self.baseline is None:
            self.trigger_calibration()
        else:
            alpha = 0.48
            self.smooth_cx += (cx_raw - self.smooth_cx) * alpha
            self.smooth_sy += (raw_sy - self.smooth_sy) * alpha
            sens = self.sensitivity
            scale_y = self.baseline["th"]

            body_dy = (self.baseline["sy"] - self.smooth_sy) / scale_y
            dt = max(0.016, now - self.prev_ts) if self.prev_ts > 0 else 0.033
            raw_vy = (self.prev_sy - self.smooth_sy) / (scale_y * dt)
            self.smooth_vy = self.smooth_vy * 0.52 + raw_vy * 0.48
            self.prev_sy = self.smooth_sy
            self.prev_ts = now

            # Lane shifting
            offset_x = self.smooth_cx - self.baseline["cx"]
            lane_thresh = max(0.048, (self.baseline["sw"] * 0.36) / sens)
            new_lane = 0
            if offset_x < -lane_thresh:
                new_lane = -1
            elif offset_x > lane_thresh:
                new_lane = 1
            elif self.current_lane == -1 and offset_x < -lane_thresh * 0.6:
                new_lane = -1
            elif self.current_lane == 1 and offset_x > lane_thresh * 0.6:
                new_lane = 1

            if new_lane != self.current_lane:
                self.current_lane = new_lane
                if new_lane == -1:
                    self.fire_action("LANE_LEFT", now)
                elif new_lane == 1:
                    self.fire_action("LANE_RIGHT", now)
                else:
                    self.fire_action("LANE_CENTER", now)

            # Extended arms (mirrored image space!)
            w_l_vis = (lw.visibility or 0.5) > 0.3
            w_r_vis = (rw.visibility or 0.5) > 0.3
            arm_reach = max(0.11, (self.baseline["sw"] * 0.92) / sens)

            hand_left_out = (
                (w_l_vis and lw.x < raw_sx - arm_reach and lw.y < raw_hy)
                or (w_r_vis and rw.x < raw_sx - arm_reach and rw.y < raw_hy)
            )
            hand_right_out = (
                (w_r_vis and rw.x > raw_sx + arm_reach and rw.y < raw_hy)
                or (w_l_vis and lw.x > raw_sx + arm_reach and lw.y < raw_hy)
            )
            head_y = min(ls.y, rs.y, nose.y + 0.02)
            both_up = w_l_vis and w_r_vis and lw.y < head_y - 0.03 and rw.y < head_y - 0.03

            self.left_arm = hand_left_out and not both_up
            self.right_arm = hand_right_out and not both_up
            self.both_hands = both_up

            if both_up and now - self.last_resurrect_at > 0.9:
                self.last_resurrect_at = now
                post_action_async({"action": "RESURRECT", "source": "pycam"})

            # Jump
            jump_disp = 0.14 / sens
            jump_vel = 1.28 / sens
            jump_hit = (
                (body_dy > jump_disp and self.smooth_vy > jump_vel * 0.5)
                or self.smooth_vy > jump_vel
                or (self.hands_up_jump and both_up)
            )
            if jump_hit and now - self.last_jump_at > 0.54:
                self.is_jumping = True
                self.last_jump_at = now
                self.fire_action("JUMP", now)
            elif body_dy < jump_disp * 0.5 and not both_up:
                self.is_jumping = False

            # Slide / Duck
            crouch_thresh = -0.19 / sens
            if body_dy < crouch_thresh and not both_up:
                if not self.is_crouching and now - self.last_slide_at > 0.52:
                    self.is_crouching = True
                    self.last_slide_at = now
                    self.fire_action("SLIDE", now)
            elif body_dy > crouch_thresh * 0.55:
                self.is_crouching = False

            # Turn 90° left / right
            turn_thresh = lane_thresh * 1.85
            want_tl = not both_up and (self.left_arm or offset_x < -turn_thresh)
            want_tr = not both_up and (self.right_arm or offset_x > turn_thresh)
            if want_tl and not want_tr and now - self.last_tl_at > 0.5:
                self.last_tl_at = now
                self.fire_action("TURN_LEFT", now)
            elif want_tr and not want_tl and now - self.last_tr_at > 0.5:
                self.last_tr_at = now
                self.fire_action("TURN_RIGHT", now)

            # Jog-in-place (shoulder bob + knee lifts!)
            knees_ok = (lk.visibility or 0.0) > 0.35 and (rk.visibility or 0.0) > 0.35
            sig = raw_sy * 0.55 + abs(lk.y - rk.y) * 0.85 if knees_ok else raw_sy
            self.bob_history.append((now, sig))
            while self.bob_history and now - self.bob_history[0][0] > 1.2:
                self.bob_history.pop(0)
            if len(self.bob_history) >= 6:
                travel = sum(
                    abs(self.bob_history[i][1] - self.bob_history[i - 1][1])
                    for i in range(1, len(self.bob_history))
                )
                raw_e = max(0.0, min(1.0, (travel / (scale_y * 1.1) - 0.16) * 1.65 * sens))
                self.jog_energy = self.jog_energy * 0.76 + raw_e * 0.24
                if now - self.last_jog_push > 0.14:
                    self.last_jog_push = now
                    post_action_async({"jogEnergy": round(self.jog_energy, 3), "source": "pycam"})
                if self.jog_energy > 0.72 and now - self.last_sprint_at > 2.4:
                    self.last_sprint_at = now
                    self.fire_action("SPRINT", now)

        # Draw 33-point BlazePose visualization (exact reference match!)
        if self.show_skeleton:
            xs, ys = [], []
            for p in lms:
                if (p.visibility or 0.5) < 0.25:
                    continue
                xs.append(int(p.x * w))
                ys.append(int(p.y * h))

            # Magenta bounding box
            if len(xs) >= 4:
                pad_x = max(14, int((max(xs) - min(xs)) * 0.12))
                pad_y = max(16, int((max(ys) - min(ys)) * 0.08))
                x1, y1 = max(2, min(xs) - pad_x), max(2, min(ys) - pad_y)
                x2, y2 = min(w - 2, max(xs) + pad_x), min(h - 2, max(ys) + pad_y)
                box_color = (212, 234, 94) if self.is_jumping else ((60, 146, 251) if self.is_crouching else (201, 69, 232))
                cv2.rectangle(frame, (x1, y1), (x2, y2), box_color, 3)

            # White skeleton lines
            for a, b in SKELETON_CONNECTIONS:
                p1, p2 = lms[a], lms[b]
                if (p1.visibility or 0.5) < 0.25 or (p2.visibility or 0.5) < 0.25:
                    continue
                cv2.line(frame, (int(p1.x * w), int(p1.y * h)), (int(p2.x * w), int(p2.y * h)), (255, 255, 255), 2)

            # Red-orange joint dots + green landmark IDs
            for idx, p in enumerate(lms):
                if (p.visibility or 0.5) < 0.25:
                    continue
                px, py = int(p.x * w), int(p.y * h)
                is_wrist = idx in (LM_LW, LM_RW)
                color = (248, 189, 56) if (is_wrist and (self.left_arm or self.right_arm or self.both_hands)) else (34, 69, 255)
                cv2.circle(frame, (px, py), 5 if is_wrist else 4, color, -1)
                if self.show_ids and idx in LABELED_IDS:
                    cv2.putText(frame, str(idx), (px + 5, py - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (0, 0, 0), 2, cv2.LINE_AA)
                    cv2.putText(frame, str(idx), (px + 5, py - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.42, (74, 222, 128), 1, cv2.LINE_AA)

            # Blue center-of-mass / hip midpoint dot
            com_x = int(raw_hx * w) if hip_vis else int(raw_sx * w)
            com_y = int(raw_hy * h) if hip_vis else int(raw_sy * h)
            cv2.circle(frame, (com_x, com_y), 7, (246, 130, 59), -1)
            cv2.circle(frame, (com_x, com_y), 7, (255, 255, 255), 2)

    def draw_guides(self, frame: np.ndarray, now: float) -> None:
        h, w = frame.shape[:2]
        if self.baseline:
            sens = self.sensitivity
            lane_thresh = max(0.048, (self.baseline["sw"] * 0.36) / sens)
            cx = int(self.baseline["cx"] * w)
            lx = int((self.baseline["cx"] - lane_thresh) * w)
            rx = int((self.baseline["cx"] + lane_thresh) * w)
            by = int(self.baseline["sy"] * h)
            jy = int((self.baseline["sy"] - (0.14 / sens) * self.baseline["th"]) * h)
            dy = int((self.baseline["sy"] + (0.19 / sens) * self.baseline["th"]) * h)

            overlay = frame.copy()
            if self.current_lane == -1:
                cv2.rectangle(overlay, (0, 0), (lx, h), (92, 209, 255), -1)
            elif self.current_lane == 1:
                cv2.rectangle(overlay, (rx, 0), (w, h), (92, 209, 255), -1)
            else:
                cv2.rectangle(overlay, (lx, 0), (rx, h), (92, 209, 255), -1)
            cv2.addWeighted(overlay, 0.12, frame, 0.88, 0, frame)

            cv2.line(frame, (lx, 0), (lx, h), (120, 214, 255), 1)
            cv2.line(frame, (rx, 0), (rx, h), (120, 214, 255), 1)
            cv2.line(frame, (0, jy), (w, jy), (212, 234, 94), 1)
            cv2.line(frame, (0, dy), (w, dy), (60, 146, 251), 1)
            cv2.line(frame, (cx - 34, by), (cx + 34, by), (172, 239, 134), 2)

        if self.calibrating:
            progress = min(1.0, (now - self.cal_start) / self.cal_duration)
            cv2.rectangle(frame, (0, 0), (w, 42), (16, 12, 8), -1)
            cv2.putText(
                frame,
                f"CALIBRATING... STAND STILL ({int(progress * 100)}%)",
                (14, 27),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.62,
                (92, 224, 253),
                2,
                cv2.LINE_AA,
            )
            cv2.rectangle(frame, (0, 38), (int(w * progress), 42), (92, 224, 253), -1)
        elif self.last_action and (now - self.last_action_at) < 0.7:
            cv2.rectangle(frame, (0, 0), (w, 34), (16, 12, 8), -1)
            cv2.putText(
                frame,
                f"ACTION: {self.last_action}",
                (14, 24),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.66,
                (74, 222, 128),
                2,
                cv2.LINE_AA,
            )

    def run(self) -> None:
        cap, cam_idx, cam_name = open_best_camera()
        if cap is None:
            self.cam_ok = False
            self.cam_name = "No camera"
            self.error_msg = "OpenCV could not open any webcam. Check shutter/privacy settings."
            print("[pycam] ERROR:", self.error_msg)
            return

        self.cam_ok = True
        self.cam_name = cam_name
        print(f"[pycam] Opened {cam_name} (index={cam_idx})")
        print(f"[pycam] Loading model: {MODEL_PATH}")

        options = vision.PoseLandmarkerOptions(
            base_options=mp_py.BaseOptions(model_asset_path=MODEL_PATH),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
            min_pose_detection_confidence=0.42,
            min_pose_presence_confidence=0.42,
            min_tracking_confidence=0.38,
        )

        last_ts = time.monotonic()
        last_ms = 0

        with vision.PoseLandmarker.create_from_options(options) as landmarker:
            print(f"[pycam] Pose AI LIVE at http://{HOST}:{PORT}/stream")
            while self.running:
                ret, frame = cap.read()
                if not ret or frame is None:
                    time.sleep(0.02)
                    continue

                now = time.monotonic()
                dt = max(0.001, now - last_ts)
                last_ts = now
                inst_fps = 1.0 / dt
                self.fps = inst_fps if self.fps == 0 else self.fps * 0.85 + inst_fps * 0.15

                # Mirror frame so real left/right matches screen left/right
                frame = cv2.flip(frame, 1)
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                ts_ms = max(last_ms + 1, int(now * 1000))
                last_ms = ts_ms

                mp_img = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                result = landmarker.detect_for_video(mp_img, ts_ms)

                with self.lock:
                    if result.pose_landmarks:
                        self.process_landmarks(result.pose_landmarks[0], frame, now)
                    else:
                        self.person_detected = False
                        self.jog_energy = max(0.0, self.jog_energy - 0.04)
                        if self.calibrating and (now - self.cal_start) >= 3.2:
                            self.finalize_calibration()
                    self.draw_guides(frame, now)

                ok, jpg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 76])
                if ok:
                    with self.frame_cond:
                        self.latest_jpeg = jpg.tobytes()
                        self.frame_cond.notify_all()

        cap.release()


ENGINE = PoseEngine()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        return

    def _cors(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]
        if path == "/state":
            data = json.dumps(ENGINE.get_state()).encode("utf-8")
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-cache")
            self.end_headers()
            self.wfile.write(data)
            return

        if path == "/stream":
            self.send_response(200)
            self._cors()
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
            self.end_headers()
            try:
                while ENGINE.running:
                    with ENGINE.frame_cond:
                        ENGINE.frame_cond.wait(timeout=0.5)
                        jpg = ENGINE.latest_jpeg
                    if not jpg:
                        continue
                    self.wfile.write(
                        b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                        + str(len(jpg)).encode()
                        + b"\r\n\r\n"
                        + jpg
                        + b"\r\n"
                    )
            except (BrokenPipeError, ConnectionResetError, OSError):
                pass
            return

        self.send_response(404)
        self.end_headers()

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]
        length = int(self.headers.get("Content-Length", "0") or 0)
        body = {}
        if length > 0:
            try:
                body = json.loads(self.rfile.read(length).decode("utf-8"))
            except Exception:
                body = {}

        if path == "/calibrate":
            ENGINE.trigger_calibration()
            resp = {"ok": True, "calibrating": True}
        elif path == "/toggle_ids":
            val = ENGINE.toggle_ids(body.get("show"))
            resp = {"ok": True, "showIds": val}
        elif path == "/toggle_skeleton":
            val = ENGINE.toggle_skeleton(body.get("show"))
            resp = {"ok": True, "showSkeleton": val}
        elif path == "/set_sensitivity":
            if "value" in body:
                ENGINE.set_sensitivity(body["value"])
            resp = {"ok": True}
        else:
            self.send_response(404)
            self.end_headers()
            return

        data = json.dumps(resp).encode("utf-8")
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(data)


def main() -> None:
    t = threading.Thread(target=ENGINE.run, daemon=True)
    t.start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        ENGINE.running = False
        server.server_close()


if __name__ == "__main__":
    main()
