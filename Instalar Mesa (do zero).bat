@echo off
rem Baixa e instala a Mesa num PC novo. Mandar SO este arquivo pro amigo.
rem Instala Git e Python (winget) se faltar, baixa o repositorio em C:\Mesa e roda o Instalar.bat
rem (que pede as chaves). Rodar de novo so atualiza. Repassa opcoes: "--tailscale".
title Mesa - instalar do zero
chcp 65001 >nul
set "PASTA=C:\Mesa"
rem quem ja tinha na pasta antiga continua nela
if not exist "C:\Mesa\.git" if exist "%USERPROFILE%\Mesa\.git" set "PASTA=%USERPROFILE%\Mesa"
set "REPO=https://github.com/Oikky/mesa"

where git >nul 2>nul || (
  echo Instalando o Git...
  winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements || goto erro
  set "PATH=%PATH%;%ProgramFiles%\Git\cmd"
)
where py >nul 2>nul || where python >nul 2>nul || (
  echo Instalando o Python...
  winget install -e --id Python.Python.3.14 --accept-source-agreements --accept-package-agreements || goto erro
  set "PATH=%PATH%;%LOCALAPPDATA%\Programs\Python\Launcher"
)

if exist "%PASTA%\.git" (
  echo Atualizando a Mesa em %PASTA%...
  git -C "%PASTA%" pull --ff-only || goto erro
) else (
  echo Baixando a Mesa em %PASTA%...
  git clone "%REPO%" "%PASTA%" || goto erro
)

call "%PASTA%\Instalar.bat" %*
exit /b 0

:erro
echo.
echo Deu erro. Se acabou de instalar Git/Python, feche esta janela e rode de novo.
pause
exit /b 1
