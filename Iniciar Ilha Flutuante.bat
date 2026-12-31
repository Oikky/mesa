@echo off
rem Abre a Ilha Flutuante. Se ja estiver aberta, nao faz nada.
cd /d "%~dp0"
if not exist "node_modules\electron\dist\electron.exe" (
  echo Primeira vez: rodando o instalador.
  call "%~dp0Instalar.bat"
  exit /b
)
start "" "node_modules\electron\dist\electron.exe" .
