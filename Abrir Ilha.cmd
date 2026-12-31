@echo off
cd /d "%~dp0"
if not exist node_modules\electron\dist\electron.exe (
  echo Preparando a ilha pela primeira vez. Aguarde...
  call npm.cmd install
  node node_modules\electron\install.js
)
start "" "node_modules\electron\dist\electron.exe" .
