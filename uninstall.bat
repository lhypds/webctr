@echo off
setlocal
rem Remove this checkout from the user's PATH (undo install.bat). The PM2 process,
rem .env and this checkout are left as they are (use 'webctr stop' first if wanted).
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$root='%ROOT%'; $p=[Environment]::GetEnvironmentVariable('Path','User'); $parts= if($p){$p.Split(';')^|Where-Object {$_ -ne ''}}else{@()}; if($parts -contains $root){$new=$parts^|Where-Object {$_ -ne $root}; [Environment]::SetEnvironmentVariable('Path',($new -join ';'),'User'); Write-Host ('Removed from PATH: '+$root)}else{Write-Host 'webctr command was not installed.'}"
exit /b %errorlevel%
