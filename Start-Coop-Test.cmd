@echo off
setlocal
cd /d "%~dp0"
where npm >nul 2>nul || (
  echo Install Node.js 24 with npm, then open this file again.
  pause
  exit /b 1
)
if not exist node_modules\.bin\vite.cmd (
  call npm ci --no-fund --no-audit || goto :failed
)
call npm run build || goto :failed
set "POLYGON_COOP=1"
set "POLYGON_DB=:memory:"
set "HOST_IP=127.0.0.1"
set "PORT=4174"
set "POLYGON_ORIGIN=http://127.0.0.1:4174"
set "RAILWAY_PROJECT_ID="
set "RAILWAY_SERVICE_ID="
set "RAILWAY_PUBLIC_DOMAIN="
echo Open http://127.0.0.1:4174 in two browser windows.
call npm start || goto :failed
exit /b 0
:failed
echo Could not start Polygon Siege co-op preview. See the error above.
pause
exit /b 1
