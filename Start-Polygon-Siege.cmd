@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>nul
if errorlevel 1 (
  echo Please install Node.js 24 LTS, then run this file again.
  pause
  exit /b 1
)
echo Keep this window open while playing. Open the address printed below in your browser.
echo Press Ctrl+C to stop the server.
node server\start.mjs
if errorlevel 1 pause
