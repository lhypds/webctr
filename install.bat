@echo off
setlocal
rem Put the webctr command on PATH by adding this checkout to the user's PATH.
rem webctr.cmd and the *.bat helpers in this folder then work from any terminal.
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$root='%ROOT%'; $p=[Environment]::GetEnvironmentVariable('Path','User'); $parts= if($p){$p.Split(';')^|Where-Object {$_ -ne ''}}else{@()}; if($parts -contains $root){Write-Host ('Already on PATH: '+$root)}else{$parts+=$root; [Environment]::SetEnvironmentVariable('Path',($parts -join ';'),'User'); Write-Host ('Installed: added to PATH: '+$root)}"
if errorlevel 1 exit /b 1

echo Open a new terminal, then run 'webctr' to see its commands.
