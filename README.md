# temple-run-CV

A 3D endless runner inspired by **Temple Run**, built with **Three.js**, **React + TypeScript**, **procedural Web Audio**, and real-time **webcam body tracking** powered by **MediaPipe PoseLandmarker** (`@mediapipe/tasks-vision`).

## Features
- **Sunlit Sky-Ruins 3D World**: Carved sandstone temple causeways, mossy cliffside peaks, floating cloud chasm, cascading waterfalls, stepped Mayan ziggurats, wooden rope bridges, narrow ledges, fire traps, and smooth **90° left/right/T-junction turns** with golden floor chevrons.
- **Real-Time Body Tracking (Webcam)**:
  - Bundled matching **MediaPipe v1.5.0 WASM** files under `public/mediapipe/wasm/` for reliable local loading, plus an automatic built-in optical motion-tracking fallback if the pose model cannot load offline.
  - **1.5s standing calibration** with live mirrored PiP skeleton overlay and threshold guides (`C` to recalibrate anytime).
  - **Hop / Arms Up** → Jump
  - **Squat / Duck** → Slide
  - **Lean Left / Right** → Shift Lanes
  - **Extend Left / Right Arm** → Turn 90° Left / Right (with pre-turn buffering)
  - **Jog in Place** → Charges **Solar Sprint** boost (or scales pace in *Pace Control* mode)
  - **Both Hands Up** during *Save Me?* countdown → Resurrect with a Gem
- **Progression & Upgrades**: Collect coins and gems, grab **Coin Magnet**, **Idol Shield**, **Solar Sprint**, and **Bonus Coins**, and upgrade durations/multiplier or unlock explorer skins in the **Temple Armory** (saved in `localStorage`).
- **Keyboard & Touch Fallback**:
  - `↑` / `W` / `Space` Jump · `↓` / `S` Slide
  - `←` / `A` & `→` / `D` Shift or Turn · `Q` / `E` Force Turn L/R
  - `Shift` Sprint Burst · `C` Recalibrate · `P` / `Esc` Pause
  - Mobile swipe gestures supported

## Run Locally
```bash
npm install
npm run dev
```

### Live OpenCV + MediaPipe 33-Point Pose Bridge (Recommended on Windows)
If your browser or IDE webview blocks hardware webcam frames, run the included Python OpenCV + MediaPipe server alongside Vite (or double-click `scripts/start_with_camera.bat`):
```bash
python -u scripts/pose_camera_server.py
```
The web app automatically detects `/api/pycam/state`, streams the live annotated 33-point BlazePose MJPEG feed (magenta bounding box, white skeleton, red joints, green landmark IDs, blue Center-of-Mass dot), supports live recalibration (`C` or Crosshair button), and drives the 3D runner in real time.

Open `http://localhost:5173/` and choose **PLAY WITH CAMERA** (grant webcam permission) or **PLAY WITH KEYBOARD / TOUCH**.

## Build
```bash
npm run build
```
