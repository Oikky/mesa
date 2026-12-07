@echo off
rem Atualiza a Mesa (git pull + Atualizar.bat) e troca o "ligar com o Windows" pela tarefa agendada.
rem Pode rodar de dentro da pasta da Mesa ou de qualquer lugar (procura em %USERPROFILE%\Mesa).
chcp 65001 >nul
title Mesa - atualizar tudo
set "M=%~dp0"
if not exist "%M%server\app.py" set "M=%USERPROFILE%\Mesa\"
if not exist "%M%server\app.py" (
  echo Nao achei a pasta da Mesa. Coloque este arquivo dentro dela e rode de novo.
  pause
  exit /b 1
)
cd /d "%M%"
echo == Baixando a versao nova
git pull --ff-only
if errorlevel 1 (
  echo Nao deu pra baixar ^(veja a mensagem acima^).
  pause
  exit /b 1
)
echo == Dependencias e reinicio
call "%M%Atualizar.bat" --silencioso
echo == Ligar sozinha no login
powershell -NoProfile -ExecutionPolicy Bypass -File "%M%Iniciar com o Windows.ps1"
echo.
echo Tudo certo. Se a extensao mudou, recarregue ela no navegador e de F5 nas abas.
pause
