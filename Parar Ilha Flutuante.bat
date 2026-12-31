@echo off
rem Fecha a Ilha Flutuante desta pasta. Nao mexe em outros programas.
setlocal
set "ILHA_PASTA=%~dp0"
powershell -NoProfile -Command "$p = @(Get-Process electron, ajudante -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($env:ILHA_PASTA, 'OrdinalIgnoreCase') }); if ($p.Count) { $p | Stop-Process -Force -ErrorAction SilentlyContinue; Write-Host 'Ilha fechada.' } else { Write-Host 'A ilha nao estava aberta.' }"
ping -n 2 127.0.0.1 >nul
