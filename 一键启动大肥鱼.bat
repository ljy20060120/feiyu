@echo off
set "NODE_DIR=%USERPROFILE%\node22"
set "ROOT=%~dp0"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
set "TEMP=%ROOT%runtime\temp"
set "TMP=%ROOT%runtime\temp"
set "TMPDIR=%ROOT%runtime\temp"
if not exist "%TEMP%" mkdir "%TEMP%"
powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%ROOT%codex-qq-bot\scripts\launch-all.ps1"
start "dafeiyu-console" /min "%NODE_DIR%\node.exe" "%ROOT%console.js"
exit /b 0
