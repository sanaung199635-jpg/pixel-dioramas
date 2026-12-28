@echo off
chcp 65001 >nul
title SAN GAME ROOM
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20.19 or newer is required. Opening https://nodejs.org ...
  start "" https://nodejs.org/
  pause
  exit /b 1
)
node scripts\start.mjs
if errorlevel 1 pause
