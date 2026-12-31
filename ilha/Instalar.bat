@echo off
rem Prepara a Ilha Flutuante neste PC e abre ela. Pode rodar de novo quando quiser.
rem "Instalar.bat --sem-abrir" so prepara: nao pergunta nada, nao espera tecla e nao abre.
title Ilha Flutuante - instalar
setlocal
cd /d "%~dp0"
set "QUIETO="
if /i "%~1"=="--sem-abrir" set "QUIETO=1"
where node >nul 2>nul || (
  echo Falta o Node.js. Instale em https://nodejs.org e rode de novo.
  if not defined QUIETO pause
  exit /b 1
)
call "%~dp0Parar Ilha Flutuante.bat" >nul
echo == Baixando o que a ilha precisa ^(uns 150 MB na primeira vez^)
call npm.cmd ci --no-fund --no-audit || goto erro
node node_modules\electron\install.js || goto erro
echo == Montando o ajudante ^(volume, Wi-Fi, notificacoes...^)
node app\compilar.js || goto erro
if defined QUIETO (
  echo Pronto para abrir com o "Iniciar Ilha Flutuante.bat".
  exit /b 0
)
echo.
set "R=S"
set /p "R=Abrir a ilha junto com o Windows? (S/N, Enter = S): "
set "OPCAO=--com-inicio"
if /i "%R:~0,1%"=="N" set "OPCAO=--sem-inicio"
start "" "node_modules\electron\dist\electron.exe" . %OPCAO%
echo.
echo Pronto! A ilha esta no topo da tela. Botao direito nela abre as opcoes.
pause
exit /b 0

:erro
echo.
echo Nao deu para instalar ^(veja a mensagem acima^).
if not defined QUIETO pause
exit /b 1
