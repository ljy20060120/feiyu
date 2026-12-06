@echo off
set "NODE_DIR=%USERPROFILE%\node22"
set "ROOT=%~dp0"
set "XIAOYU_NO_BROWSER=1"
if exist "%NODE_DIR%\node.exe" set "PATH=%NODE_DIR%;%PATH%"
start "" "http://127.0.0.1:3790"
"%NODE_DIR%\node.exe" "%ROOT%console.js"
pause
