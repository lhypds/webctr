@echo off
rem Start or restart under PM2 with the current environment; no pull or build.
call "%~dp0start.bat"
exit /b %errorlevel%
