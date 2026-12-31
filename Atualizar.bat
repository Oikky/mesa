@echo off
rem Baixa a versao nova da Mesa (git pull), atualiza as dependencias e reinicia o servidor.
rem Suas configuracoes (.env, config\pads.json, channels.json, certificados) nao sao tocadas.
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
cd /d "%MESA_DIR%"
title Mesa - atualizar
chcp 65001 >nul
if not exist ".venv\Scripts\python.exe" (
  echo Primeira vez: rodando o instalador.
  call "%MESA_DIR%Instalar.bat"
  exit /b
)
rem de onde partiu: guardado se a ultima atualizacao parou no meio, senao do "Atualizar tudo.bat", que ja fez o git pull
set "OLD="
if exist "logs\atualizando.txt" set /p OLD=<"logs\atualizando.txt"
if not defined OLD set "OLD=%MESA_OLD%"
set "MESA_OLD="
if not defined OLD for /f %%h in ('git rev-parse HEAD') do set "OLD=%%h"
git pull --ff-only
if errorlevel 1 (
  echo.
  echo Nao deu pra atualizar ^(veja a mensagem acima^).
  if not "%1"=="--silencioso" pause
  exit /b 1
)
".venv\Scripts\python.exe" -m pip install -q --disable-pip-version-check -r requirements.txt
if errorlevel 1 (
  rem o codigo novo ja veio: sem isto, rodar de novo nao veria que as telas e a extensao mudaram
  >"logs\atualizando.txt" echo %OLD%
  echo.
  echo Nao deu pra instalar as dependencias ^(veja a mensagem acima^). A Mesa nao foi reiniciada: rode de novo.
  if not "%1"=="--silencioso" pause
  exit /b 1
)
git diff --quiet %OLD% HEAD -- extension
if errorlevel 1 (
  echo.
  echo A EXTENSAO MUDOU: abra edge://extensions e clique em recarregar no card da Mesa, depois F5 nas abas.
  echo extensao > logs\extensao-mudou.txt
)
call "%MESA_DIR%Parar Mesa.bat" >nul
rem o app das telas (fundo\) nao recarrega sozinho: mudou, abre de novo
git diff --quiet %OLD% HEAD -- fundo ilha "Tela no PC.ps1"
if errorlevel 1 if exist "config\fundo.on" powershell -NoProfile -ExecutionPolicy Bypass -File "%MESA_DIR%Tela no PC.ps1"
rem a Mesa nao pode herdar a guarda da copia: o proximo update rodaria o .bat da pasta, que o git reescreve
set "MESA_COPIA="
start "" ".venv\Scripts\pythonw.exe" "%MESA_DIR%server\app.py"
if exist "logs\atualizando.txt" del "logs\atualizando.txt"
echo.
echo Mesa atualizada e reiniciada.
if not "%1"=="--silencioso" pause
rem sem isto o errorlevel 1 dos "git diff" acima parece falha pra quem chamou
exit /b 0
