@echo off
setlocal
rem Start or restart this app under PM2, applying the current environment.
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

where node >nul 2>nul
if errorlevel 1 goto :missing
where pm2 >nul 2>nul
if errorlevel 1 goto :missing

node -e "if (Number(process.versions.node.split('.')[0]) < 22) { console.error('Node.js 22+ is required.'); process.exit(1); }"
if errorlevel 1 exit /b 1

if not defined PM2_NAME set "PM2_NAME=webctr"
call pm2 startOrRestart "%ROOT%\ecosystem.config.cjs" --only "%PM2_NAME%" --update-env
exit /b %errorlevel%

:missing
echo Node.js 22+ and PM2 are required. Run setup.bat first.>&2
exit /b 1
