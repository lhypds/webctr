@echo off
setlocal
rem PM2 is the only tooling dependency. The app itself has no dependencies.
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

echo Checking Node.js...
where node >nul 2>nul
if errorlevel 1 (
  echo Install Node.js 22+ first, then run this script again.>&2
  exit /b 1
)
node -e "if (Number(process.versions.node.split('.')[0]) < 22) { console.error('Node.js 22+ is required.'); process.exit(1); }"
if errorlevel 1 exit /b 1
for /f "delims=" %%v in ('node --version') do echo Node.js %%v found.

echo Checking PM2...
where pm2 >nul 2>nul
if not errorlevel 1 goto :haspm2
where npm >nul 2>nul
if errorlevel 1 (
  echo npm is required to install PM2. Install npm with Node.js, then run this script again.>&2
  exit /b 1
)
echo Installing PM2...
call npm install --global pm2
where pm2 >nul 2>nul
if errorlevel 1 (
  echo PM2 is not on PATH. Add npm's global bin directory to PATH, then run this script again.>&2
  exit /b 1
)
:haspm2
echo PM2 found.

if exist "%ROOT%\.env" (
  echo Keeping existing .env unchanged.
) else (
  copy /y "%ROOT%\.env.example" "%ROOT%\.env" >nul
  echo Created .env from .env.example.
)
echo Set INPUT_URL in .env to your Pob or pico-hid URL; the backend is detected automatically.
echo Ready. Run start.bat to start webctr under PM2.
