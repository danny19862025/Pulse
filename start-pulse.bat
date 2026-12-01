@echo off
setlocal
set "APP_DIR=%~dp0"

if exist "%APP_DIR%dist\win-unpacked\Pulse.exe" (
  start "" "%APP_DIR%dist\win-unpacked\Pulse.exe" %*
  exit /b 0
)

if not exist "%APP_DIR%node_modules\electron\dist\electron.exe" (
  echo Pulse dependencies are not installed yet. Running npm install...
  pushd "%APP_DIR%"
  call npm install
  if not exist "%APP_DIR%node_modules\electron\dist\electron.exe" if exist "%APP_DIR%node_modules\electron\install.js" (
    node "%APP_DIR%node_modules\electron\install.js"
  )
  popd
)

if exist "%APP_DIR%node_modules\electron\dist\electron.exe" (
  start "" "%APP_DIR%node_modules\electron\dist\electron.exe" "%APP_DIR%." %*
  exit /b 0
)

echo Could not find Pulse or Electron executable. Run "npm install" first.
pause
exit /b 1
