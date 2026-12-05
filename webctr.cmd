@echo off
setlocal
rem webctr command: start, stop or restart the PM2 process, or change settings in .env.
set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

set "CMD=%~1"
if "%CMD%"=="" goto :usage
if /i "%CMD%"=="-h" goto :usage
if /i "%CMD%"=="--help" goto :usage
if /i "%CMD%"=="help" goto :usage
if /i "%CMD%"=="start" goto :start
if /i "%CMD%"=="stop" goto :stop
if /i "%CMD%"=="restart" goto :restart
if /i "%CMD%"=="set" goto :setval
echo Unknown command: %CMD%>&2
goto :usage_err

:start
call "%ROOT%\start.bat"
exit /b %errorlevel%

:stop
call "%ROOT%\stop.bat"
exit /b %errorlevel%

:restart
call "%ROOT%\restart.bat"
exit /b %errorlevel%

:setval
rem Rejoin everything after the "set" word so KEY=VALUE survives cmd's = splitting.
set "REST=%*"
for /f "tokens=1,*" %%a in ("%REST%") do set "REST=%%b"
if not defined REST goto :usage_err
node --input-type=module -e "const [, root, rawKv] = process.argv; const { pathToFileURL } = await import('node:url'); const { readFileSync, writeFileSync, existsSync, copyFileSync } = await import('node:fs'); let key, value; const eq = rawKv.indexOf('='); if (eq >= 0) { key = rawKv.slice(0, eq); value = rawKv.slice(eq + 1); } else { key = rawKv; value = ''; } key = key.toUpperCase().replace(/\s+/g, ''); value = value.trim(); const mod = await import(pathToFileURL(root + '/server.mjs').href); switch (key) { case 'INPUT_URL': if (value) { try { mod.detectInputTargets(value); } catch (e) { console.error('Invalid INPUT_URL: ' + e.message); process.exit(1); } } break; case 'PORT': if (!/^[0-9]+$/.test(value) || +value < 1 || +value > 65535) { console.error('PORT must be a number from 1 to 65535.'); process.exit(1); } break; case 'HOST': if (!value || /\s/.test(value)) { console.error('HOST must not be empty.'); process.exit(1); } break; case 'HA_URL': if (value) { try { mod.homeTarget({ url: value, token: 'x' }); } catch (e) { console.error('Invalid HA_URL: ' + e.message); process.exit(1); } } break; case 'HA_TOKEN': if (/\s/.test(value)) { console.error('HA_TOKEN must not contain spaces.'); process.exit(1); } break; default: console.error('Unknown setting: ' + key + ' (use INPUT_URL, HOST, PORT, HA_URL or HA_TOKEN).'); process.exit(1); } if (/[\n\r'\x22]/.test(value)) { console.error('Value must not contain quotes or newlines.'); process.exit(1); } const envFile = root + '/.env'; const example = root + '/.env.example'; if (!existsSync(envFile)) { if (existsSync(example)) copyFileSync(example, envFile); else writeFileSync(envFile, ''); } const lines = readFileSync(envFile, 'utf8').split(/\r?\n/); const re = new RegExp('^\\s*(export\\s+)?' + key + '\\s*='); let done = false; const out = lines.map(l => { if (!done && re.test(l)) { done = true; return key + '=' + value; } return l; }); if (!done) { if (out.length && out[out.length - 1] === '') out.splice(out.length - 1, 0, key + '=' + value); else out.push(key + '=' + value); } writeFileSync(envFile, out.join('\n')); const shown = (key === 'HA_TOKEN' && value) ? value.slice(0, 4) + '...' : value; console.log('Saved ' + key + '=' + shown + ' in .env. Run webctr restart to apply.');" "%ROOT%" "%REST%"
exit /b %errorlevel%

:usage
call :print_usage
exit /b 0

:usage_err
call :print_usage 1>&2
exit /b 1

:print_usage
echo Usage: webctr ^<command^>
echo.
echo   start               Start (or restart) webctr under PM2
echo   stop                Stop the webctr PM2 process
echo   restart             Restart webctr, applying the current .env
echo   set KEY=VALUE       Save a setting in .env (KEY is case-insensitive)
echo                       Keys: INPUT_URL, HOST, PORT, HA_URL, HA_TOKEN
echo                       e.g. webctr set input_url=http://127.0.0.1:8033/pb-xxxx
echo                            webctr set INPUT_URL=        (logging only)
echo                            webctr set ha_url=http://homeassistant.local:8123
echo                            webctr set ha_token=eyJ...   (long-lived access token)
exit /b 0
