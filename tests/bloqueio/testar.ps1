# Testa a tela de bloqueio (fundo\bloqueio) de ponta a ponta sem trancar este PC: num Windows Sandbox, com a trava de verdade.
# Leva uns 4 minutos e fecha sozinho. As fotos e o diário ficam na pasta que ele diz no fim.
#   testar.ps1 -SoAbre   prepara tudo e deixa o Sandbox aberto, pra investigar à mão com o ..\sandbox.ps1 -Roda
param([switch]$SoAbre)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path (Split-Path $PSScriptRoot); $m = "$env:TEMP\mesa-sandbox"; $net = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"; $sandbox = "$PSScriptRoot\..\sandbox.ps1"
if (Get-Process WindowsSandbox* -ErrorAction SilentlyContinue) { throw 'Já tem um Sandbox aberto: feche antes.' }
if (Test-Path $m) { Remove-Item $m -Recurse -Force }
New-Item -ItemType Directory "$m\projeto\fundo\bloqueio", "$m\projeto\config", "$m\projeto\logs" | Out-Null
Copy-Item "$raiz\Bloqueio da Mesa.ps1" "$m\projeto"
Copy-Item "$raiz\fundo\bloqueio\*" "$m\projeto\fundo\bloqueio"
# a manete virtual (ViGEmBus) já instalada neste PC vai junto: a leitura e o teclado de manete do Windows são os de verdade
$vigem = Get-ChildItem "$env:WINDIR\System32\DriverStore\FileRepository" -Directory -Filter 'vigembus.inf_amd64_*' | Select-Object -First 1
if (-not $vigem) { throw 'Falta o ViGEmBus (manete virtual) neste PC.' }
Copy-Item $vigem.FullName "$m\vigem" -Recurse
# as diferenças do PC de verdade: lá a sessão não é a do console, não há PIN (é senha), e o Electron só abre com vídeo por software
$utf8 = New-Object Text.UTF8Encoding $false
$c = "$m\projeto\fundo\bloqueio\Vigia.cs"
[IO.File]::WriteAllText($c, [IO.File]::ReadAllText($c).Replace('Win.WTSGetActiveConsoleSessionId()', 'Process.GetProcessesByName("winlogon")[0].SessionId').Replace('IndexOf("senha"', 'IndexOf("nunca"'), $utf8)
$c = "$m\projeto\fundo\bloqueio\main.cjs"
[IO.File]::WriteAllText($c, [IO.File]::ReadAllText($c).Replace('app.setPath("userData", DADOS);', 'app.setPath("userData", DADOS); app.commandLine.appendSwitch("use-angle", "d3d11-warp"); app.commandLine.appendSwitch("ignore-gpu-blocklist");'), $utf8)
& "$net\csc.exe" /nologo /codepage:65001 /target:winexe "/out:$m\Mao.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll "$PSScriptRoot\Mao.cs"
if ($LASTEXITCODE) { throw 'Não compilou o Mao.cs' }
& $sandbox -Abre -Leitura @{ 'C:\m\projeto\fundo\node_modules' = "$raiz\fundo\node_modules"; 'C:\m\projeto\web' = "$raiz\web" }
if ($SoAbre) { return }
& $sandbox -Roda "$PSScriptRoot\dentro.ps1" -Espera 330
& $sandbox -Fecha
"Fotos e diário: $m"
