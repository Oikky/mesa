@echo off
rem Baixa e instala a Ilha Flutuante num PC novo. Mandar SO este arquivo pro amigo.
rem Instala Git e Node.js (winget) se faltar, baixa o projeto em %USERPROFILE%\Ilha Flutuante
rem e roda o Instalar.bat. Rodar de novo so atualiza. Repassa a opcao --sem-abrir.
title Ilha Flutuante - instalar do zero
setlocal
set "PASTA=%USERPROFILE%\Ilha Flutuante"
set "REPO=https://github.com/luizgubatera10/ilha-flutuante"

where git >nul 2>nul || (
  echo Instalando o Git...
  winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements || goto erro
)
where node >nul 2>nul || (
  echo Instalando o Node.js...
  winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements || goto erro
)
rem quem acabou de ser instalado ainda nao aparece no PATH desta janela
set "PATH=%PATH%;%ProgramFiles%\Git\cmd;%ProgramFiles%\nodejs"

if exist "%PASTA%\.git" (
  echo Atualizando a ilha em %PASTA%...
  git -C "%PASTA%" pull --ff-only || goto erro
) else (
  echo Baixando a ilha em %PASTA%...
  git clone "%REPO%" "%PASTA%" || goto erro
)
call "%PASTA%\Instalar.bat" %*
exit /b

:erro
echo.
echo Deu erro ^(veja a mensagem acima^). Se acabou de instalar o Git ou o Node.js,
echo feche esta janela e rode de novo.
if /i not "%~1"=="--sem-abrir" pause
exit /b 1
