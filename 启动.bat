@echo off
setlocal
set "ROOT=%~dp0"
set "TEMP=%ROOT%runtime\temp"
set "TMP=%ROOT%runtime\temp"
set "TMPDIR=%ROOT%runtime\temp"
set "npm_config_cache=%ROOT%runtime\npm-cache"
if not exist "%TEMP%" mkdir "%TEMP%"
if not exist "%ROOT%runtime\npm-cache" mkdir "%ROOT%runtime\npm-cache"
set "PATH=%USERPROFILE%\node22;%PATH%"
cd /d "%ROOT%codex-qq-bot"
npm run ncc -- start
pause