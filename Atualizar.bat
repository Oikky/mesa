@echo off
rem Baixa a versao nova da Ilha Flutuante e abre de novo. Suas escolhas (tema, silenciar) ficam.
rem O git pull pode reescrever este .bat enquanto ele roda (o Windows le o arquivo aos pedacos):
rem roda uma copia na pasta temporaria, que nao muda.
if not defined ILHA_COPIA (
  set "ILHA_COPIA=1"
  set "ILHA_DIR=%~dp0"
  copy /y "%~f0" "%TEMP%\ilha-%~n0.bat" >nul
  call "%TEMP%\ilha-%~n0.bat" %*
  set "ILHA_COPIA="
  exit /b
)
cd /d "%ILHA_DIR%"
title Ilha Flutuante - atualizar
if not exist "node_modules\electron\dist\electron.exe" (
  echo Primeira vez: rodando o instalador.
  call "%ILHA_DIR%Instalar.bat"
  exit /b
)
set "ANTES="
for /f %%h in ('git rev-parse HEAD') do set "ANTES=%%h"
echo == Baixando a versao nova
git pull --ff-only || goto erro
call "%ILHA_DIR%Parar Ilha Flutuante.bat"
git diff --quiet %ANTES% HEAD -- package-lock.json
if errorlevel 1 (
  echo == Atualizando o que a ilha precisa
  call npm.cmd ci --no-fund --no-audit || goto erro
  node node_modules\electron\install.js || goto erro
)
start "" "node_modules\electron\dist\electron.exe" .
echo.
echo Ilha atualizada e aberta.
pause
exit /b 0

:erro
echo.
echo Nao deu para atualizar ^(veja a mensagem acima^).
pause
exit /b 1
