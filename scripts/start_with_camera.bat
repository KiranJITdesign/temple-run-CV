@echo off
title Temple Run CV — Live Pose AI + Web App
start "Pose AI Camera Server" cmd /k "python -u scripts\pose_camera_server.py"
timeout /t 2 /nobreak >nul
start "Temple Run CV Web App" cmd /k "npm run dev -- --port 5173 --strictPort --host"
timeout /t 2 /nobreak >nul
start http://localhost:5173/
