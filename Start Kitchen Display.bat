@echo off
title Cafe Kitchen Display - server (keep this window open)
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js is not installed on this computer.
  echo  Download the LTS version from https://nodejs.org , install it, then run this again.
  echo.
  pause
  exit /b 1
)
node server.js
echo.
echo  The server has stopped.
pause
