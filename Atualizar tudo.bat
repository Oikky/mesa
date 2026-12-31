@echo off
rem Atualiza a Mesa (git pull + Atualizar.bat) e troca o "ligar com o Windows" pela tarefa agendada.
rem Pode rodar de dentro da pasta da Mesa ou de qualquer lugar (procura em C:\Mesa e em %USERPROFILE%\Mesa).
chcp 65001 >nul
title Mesa - atualizar tudo
rem O git pull pode reescrever este .bat enquanto ele roda (o Windows le o arquivo aos pedacos):
rem roda uma copia na pasta temporaria, que nao muda.
if not defined MESA_COPIA (
  set "MESA_COPIA=1"
  set "MESA_DIR=%~dp0"
  copy /y "%~f0" "%TEMP%\mesa-%~n0.bat" >nul
  call "%TEMP%\mesa-%~n0.bat" %*
  set "MESA_COPIA="
  exit /b
)
set "M=%MESA_DIR%"
if not exist "%M%server\app.py" set "M=C:\Mesa\"
if not exist "%M%server\app.py" set "M=%USERPROFILE%\Mesa\"
if not exist "%M%server\app.py" (
  echo Nao achei a pasta da Mesa. Coloque este arquivo dentro dela e rode de novo.
  pause
  exit /b 1
)
set "MESA_DIR=%M%"
cd /d "%M%"
echo == Baixando a versao nova
rem o Atualizar.bat precisa saber de onde partiu, senao acha que nada mudou
for /f %%h in ('git rev-parse HEAD') do set "MESA_OLD=%%h"
git pull --ff-only
if errorlevel 1 (
  echo Nao deu pra baixar ^(veja a mensagem acima^).
  pause
  exit /b 1
)
echo == Dependencias e reinicio
call "%M%Atualizar.bat" --silencioso
if errorlevel 1 (
  pause
  exit /b 1
)
echo == Ligar sozinha no login
powershell -NoProfile -ExecutionPolicy Bypass -File "%M%Iniciar com o Windows.ps1"
echo.
echo Tudo certo. Se a extensao mudou, recarregue ela no navegador e de F5 nas abas.
pause
