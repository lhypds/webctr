@echo off
setlocal
rem Stop only this app's PM2 process; retain its entry for later restarts.
if not defined PM2_NAME set "PM2_NAME=webctr"

where pm2 >nul 2>nul
if errorlevel 1 (
  echo PM2 is required. Run setup.bat first.>&2
  exit /b 1
)

call pm2 describe "%PM2_NAME%" >nul 2>nul
if errorlevel 1 (
  echo %PM2_NAME% is not registered with PM2.
  exit /b 0
)

call pm2 stop "%PM2_NAME%"
exit /b %errorlevel%
