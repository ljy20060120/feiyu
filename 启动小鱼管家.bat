@echo off
setlocal
set "APP=%~dp0app"
if not exist "%APP%\node_modules\electron\dist\electron.exe" (
  echo Electron 还没装好，先在 app 目录执行 npm install
  pause
  exit /b 1
)
start "" "%APP%\node_modules\electron\dist\electron.exe" "%APP%"
exit /b 0
