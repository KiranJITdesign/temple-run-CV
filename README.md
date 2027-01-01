<div align="center">

#  Temple Run CV

### Ancient Ruins. Real-Time Body Tracking.

A 3D endless runner game set across sunlit Indian jungle temple ruins, controlled live with your **webcam** using **33-point MediaPipe BlazePose** tracking — plus Wi-Fi Phone Remote, IP Webcam, Video Test, and keyboard/touch fallbacks.
<img width="1912" height="986" alt="Screenshot 2027-01-01 212131" src="https://github.com/user-attachments/assets/019d8b3f-acb4-444f-8110-9cd3c2db8b30" />


**Three.js** • **React + TypeScript** • **MediaPipe BlazePose** • **OpenCV** • **Vite** • **Web Audio API**

Jump, duck, lean left/right, raise your arms to turn 90°, and jog in place to outrun the Demon Monkeys.

[Overview](#-overview) • [Features](#-features) • [Controls](#-controls) • [How It Works](#-how-it-works) • [Repository Structure](#-repository-structure) • [Quick Start](#-quick-start) • [Troubleshooting](#-troubleshooting)

</div>

---

## 🌍 Overview

**Temple Run CV** brings the classic endless runner loop to your browser with real-time computer vision. Sprint across mossy limestone causeways framed by lotus-bud finials and colossal carved stone Temple Elephants while dodging traps, turning 90° junctions, and escaping horned Demon Monkeys.

The pipeline integrates five core systems:

1. **3D Temple World (Three.js):** Sunlit Indian jungle ruins with procedural mossy stone textures, lotus-bud finials, giant banyan canopies, shimmering lagoon water, and carved stone Temple Elephants.
2. **Real-Time Pose Estimation (MediaPipe BlazePose):** Tracks all **33 full-body landmarks (`0–32`)** with a magenta bounding box, white skeleton lines, red-orange joint dots, green ID indices, and a blue Center-of-Mass dot — running either in-browser via bundled WASM or via the local **Python OpenCV + MediaPipe** server.
3. **Gameplay & Turn Engine (`engine.ts`):** Directional world-space track generation with smooth zero-pop 90° turns, relaxed speed tuning (`9.8 → 19.5`) for body tracking, obstacle physics, chase AI, particles, and power-ups.
4. **Procedural Web Audio:** Synthesizes footsteps, ascending coin chimes, jump/slide/turn whooshes, shield shatter, power-up chords, stumbles, and Demon Monkey screeches with zero heavy audio downloads.
5. **Carved-Stone HUD & Alternatives:** Ornate stone/emerald/gold HUD plaques, expandable Camera PiP monitor, Armory shop (`localStorage`), plus zero-Link-to-Windows camera & remote alternatives.

---

## ✨ Features

- 🏛️ **Sunlit Indian Jungle Temple World:** Cream-ivory limestone flagstones with emerald moss seams, lotus-bud finials, grass tufts, lagoon pond water, carved figure-eight turn plazas, giant banyan trees, and ornate stone Temple Elephants.
- 🧍 **33-Point BlazePose Live Overlay:** Magenta dynamic bounding box, crisp white skeleton (including hands & feet triangles), red-orange joint dots, toggleable green landmark IDs (`#`), and blue Center-of-Mass tracking dot.
- 🎥 **Dual Pose Backends:** Bundled local **MediaPipe v1.5.0 WASM + `pose_landmarker_lite.task`** in the browser **plus** an included **Python OpenCV + MediaPipe MJPEG server** (`scripts/pose_camera_server.py`) that bypasses embedded-webview `getUserMedia` blocks.
- 🔄 **Zero-Link-to-Windows Alternatives:** Auto-skips disconnected virtual cameras (`V2025` / *Link to Windows*), includes a **PC Webcam** switcher, **Wi-Fi Phone Remote** QR code (`/?phone=1` with tilt & shake sensors), **Android IP Webcam** LAN CORS proxy, **Video File Pose Test**, and an optional **On-Screen Pad**.
- ⚡ **Tuned Pace for Body Tracking:** Smooth starting speed (`9.8`), gradual ramp to `19.5` over `2200m`, extended slide duration (`1.05s`), softened jump gravity (`32`), and forgiving turn pre-buffering (`1.5s`).
- 🐒 **Relentless Demon Monkeys & Stumble Tension:** Two horned, muscular chasers bound behind you and lunge closer on stumbles with a red danger vignette.
- 💎 **Power-Ups, Upgrades & Skins:** Grab **Coin Magnet**, **Idol Shield**, **Solar Sprint**, and **Bonus Coins**, spend coins in the **Temple Armory** on upgrades and 4 explorer skins (*Maya Scout*, *Jade Relic*, *Sun Seeker*, *Shadow Guide*), and use **Gems** to resurrect during *Save Me?*.
- 📱 **Expandable Pose Studio PiP:** Resize the live monitor (`266px` ↔ `480px`), toggle skeleton/IDs, recalibrate with one click (`C`), and inspect live FPS, lane zone, and `JOG` energy.

---

## 🎮 Controls

| Action | Body Movement (Webcam / Pose AI) | Keyboard | Touch / Phone Remote |
|---|---|---|---|
| **Shift Lanes (L / C / R)** | Lean or step **left / center / right** | `←` / `A` and `→` / `D` | Swipe or tap `LEFT` / `RIGHT` |
| **Jump** | **Hop up** *(or raise both hands overhead)* | `↑` / `W` / `Space` | Swipe up / tap `JUMP` *(or shake phone)* |
| **Slide / Duck** | **Squat / duck down** | `↓` / `S` | Swipe down / tap `SLIDE` |
| **Turn 90° Left / Right** | Extend **left / right arm** *(or strong lean)* | `Q` / `E` *(or `←`/`→` at junction)* | Tap `TURN L` / `TURN R` |
| **Solar Sprint Boost** | **Jog in place** *(shoulder bob + knee lifts)* | `Shift` *(when charged)* | Tap `SPRINT` |
| **Save Me / Resurrect** | **Raise both hands** during countdown | `Space` / `Enter` | Tap on-screen prompt |
| **Recalibrate Pose** | — | `C` | Crosshair button on PiP |
| **Pause / Close Modal** | — | `P` / `Esc` | Tap `PAUSE` |

---

## 🧱 How It Works

```mermaid
graph TD
    subgraph Input ["Input Sources"]
        Cam["PC Webcam (MediaPipe WASM / OpenCV 33-pt)"]
        PyCam["Python Pose Server (127.0.0.1:8765 MJPEG)"]
        Phone["Wi-Fi Phone Remote (/?phone=1 QR & Tilt)"]
        IPCam["Android IP Webcam (/api/ipcam proxy)"]
        Keys["Keyboard / Touch / Video File Test"]
    end

    subgraph Relay ["Vite Local Dev Middleware (vite.config.ts)"]
        SSE["SSE Event Stream (/api/events & /api/action)"]
        Proxy["MJPEG & LAN Proxies (/api/pycam/*, /api/ipcam)"]
    end

    subgraph Client ["Browser Game App (React + Three.js)"]
        Pose["PoseTracker (Calibration, CoM, Stride, Gestures)"]
        PiP["CameraPip Studio (BBox, Skeleton, IDs, Expand)"]
        Engine["TempleRunEngine (Track, 90° Turns, Physics, Monkeys)"]
        Audio["TempleAudio (Procedural Web Audio SFX)"]
        HUD["Carved-Stone HUD, Armory Shop & SaveData"]
    end

    Cam --> Pose
    IPCam --> Proxy
    Proxy --> Pose
    Proxy --> PiP
    PyCam --> Proxy
    PyCam -->|"Live actions & jogEnergy"| SSE
    Phone -->|"Tap / swipe / tilt"| SSE
    SSE --> Engine
    Keys --> Engine
    Pose -->|"Lane, Jump, Slide, Turn, Sprint"| Engine
    Pose --> PiP
    Engine --> Audio
    Engine --> HUD
```

---

## 📂 Repository Structure

```text
temple-run-CV/
├── public/
│   └── mediapipe/
│       ├── models/pose_landmarker_lite.task   # Bundled BlazePose lite model (5.7 MB)
│       └── wasm/                              # Matching v1.5.0 MediaPipe WASM files
├── scripts/
│   ├── pose_camera_server.py                  # OpenCV + MediaPipe 33-point MJPEG server
│   └── start_with_camera.bat                  # Windows 1-click launcher (Pose server + Vite)
├── src/
│   ├── components/
│   │   ├── CameraPip.tsx                      # Live PiP mirror, toggles & expandable pose view
│   │   ├── GameHud.tsx                        # Score, distance, coins, gems, power-ups, turns
│   │   ├── GameOverOverlay.tsx                # Run summary & body-movement telemetry
│   │   ├── OnScreenPad.tsx                    # Optional virtual action pad
│   │   ├── PhoneBridgeModal.tsx               # PC webcam picker, Phone QR, IP Cam, Video Test
│   │   ├── PhoneController.tsx                # Mobile Wi-Fi remote UI (/?phone=1)
│   │   ├── SettingsModal.tsx                  # Sensitivity, hands-up jump, jog mode, mirror
│   │   ├── ShopModal.tsx                      # Power-up upgrades & explorer skins
│   │   └── TitleOverlay.tsx                   # Floating title over live 3D temple loop
│   ├── game/
│   │   ├── audio.ts                           # Procedural Web Audio API synthesizers
│   │   ├── engine.ts                          # Three.js game loop, physics, chase AI, particles
│   │   ├── models.ts                          # Hero, Demon Monkeys, lotus finials, Stone Elephant
│   │   ├── textures.ts                        # Procedural canvas textures (moss, lotus, water)
│   │   └── track.ts                           # Directional track & 90° turn generator
│   ├── storage/
│   │   └── saveData.ts                        # localStorage persistence (scores, coins, skins)
│   ├── types/
│   │   └── game.ts                            # Shared TypeScript types & upgrade/skin data
│   ├── vision/
│   │   └── poseTracker.ts                     # MediaPipe PoseLandmarker, calibration & fallback
│   ├── App.tsx                                # Main orchestrator (Engine, PoseTracker, SSE, UI)
│   └── index.css                              # Carved-stone, emerald & gold styling
├── index.html                                 # Root entry HTML
├── package.json                               # Project scripts & dependencies
├── vite.config.ts                             # LAN hosting + relay/proxy middleware
└── README.md                                  # Project documentation
```

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** (v18.0 or higher recommended) & **npm**
- Modern **WebGL2-compatible browser** (Chrome, Edge, Firefox, or Safari)
- *(Optional, recommended on Windows for IDE webviews)* **Python 3.9+** with `opencv-python`, `mediapipe`, and `numpy`:
  ```bash
  pip install opencv-python mediapipe numpy
  ```

### 1. Clone the Repository
```bash
git clone https://github.com/KiranJITdesign/temple-run-CV.git
cd temple-run-CV
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Launch the Game

**Option A — Standard Browser Mode (Chrome / Edge):**
```bash
npm run dev
```
Open **`http://localhost:5173/`**, grant webcam permission, and click **PLAY WITH CAMERA** (or **PLAY WITH KEYBOARD / TOUCH**).

**Option B — With Local OpenCV + MediaPipe 33-Point Server (Windows):**
Double-click **`scripts/start_with_camera.bat`**, or run in two terminals:
```bash
# Terminal 1: Python OpenCV + MediaPipe 33-point MJPEG server (127.0.0.1:8765)
python -u scripts/pose_camera_server.py

# Terminal 2: Vite dev server with LAN & proxy endpoints
npm run dev -- --port 5173 --strictPort --host
```
The web app auto-connects to `/api/pycam/state`, streams the live annotated 33-point feed directly into the Camera PiP, and pushes real-time body actions over SSE.

### 4. Build for Production
```bash
npm run build
npm run preview
```

---

## 🧰 Troubleshooting

| Problem | Fix |
|---|---|
| Windows picks `V2025` / *Link to Windows* instead of your webcam | The app auto-skips known virtual cameras. Click **SWITCH** on the Camera PiP (or **PHONE / ALT CAMERA → PC Webcam**) to pick your **Integrated Webcam**. |
| `0 video frames` or black camera box | Embedded IDE webviews often block `getUserMedia` frames. Open `http://localhost:5173/` in **Chrome/Edge**, run **Option B** (`scripts/pose_camera_server.py`), check your privacy shutter / Windows Camera permissions, and close Zoom/Teams/Phone Link. |
| Phone Remote won't open on `http://<LAN_IP>:5173/?phone=1` | Connect PC and phone to the same Wi-Fi (or mobile hotspot), try the alternate IP chips in the **Phone Remote** tab, and allow port `5173` through Windows Firewall. |
| No Sound / Silent SFX | Browsers require a user click before playing audio. Click anywhere on the page or start a run to unlock the Web Audio Context. |
| Wrong camera index in Python server | Override with `CAM_INDEX`, e.g. `set CAM_INDEX=1 && python -u scripts/pose_camera_server.py`. |
| Offline / blocked CDN | Both MediaPipe WASM and `pose_landmarker_lite.task` are bundled locally inside `public/mediapipe/` — no external CDN download is required. |

---

## 📝 Notes
- Best played in **Chrome or Edge** with hardware acceleration enabled for smooth 60 FPS WebGL2 + real-time pose tracking.
- Local relay endpoints (`/api/info`, `/api/events`, `/api/action`, `/api/ipcam`, `/api/pycam/*`) run inside `vite.config.ts` during `npm run dev`.
- All high scores, coins, gems, upgrades, skins, and camera preferences persist locally in `localStorage`.
