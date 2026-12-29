# Testa a tela de bloqueio (fundo\bloqueio) de ponta a ponta sem trancar este PC: num Windows Sandbox, com a trava de verdade.
# Leva uns 2 minutos e fecha sozinho. As fotos e o diário ficam na pasta que ele diz no fim.
$ErrorActionPreference = 'Stop'
$raiz = Split-Path (Split-Path $PSScriptRoot); $m = "$env:TEMP\mesa-teste-bloqueio"; $net = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
if (-not (Get-Command WindowsSandbox.exe -ErrorAction SilentlyContinue)) { throw 'Falta o Windows Sandbox (Recursos do Windows).' }
if (Get-Process WindowsSandbox* -ErrorAction SilentlyContinue) { throw 'Já tem um Sandbox aberto: feche antes.' }
if (Test-Path $m) { Remove-Item $m -Recurse -Force }
New-Item -ItemType Directory "$m\projeto\fundo\bloqueio", "$m\projeto\config", "$m\projeto\logs" | Out-Null
Copy-Item "$PSScriptRoot\dentro.ps1" $m
Copy-Item "$raiz\Bloqueio da Mesa.ps1" "$m\projeto"
Copy-Item "$raiz\fundo\bloqueio\*" "$m\projeto\fundo\bloqueio"
# duas diferenças do PC de verdade: lá a sessão não é a do console, e o Electron só abre com vídeo por software
$utf8 = New-Object Text.UTF8Encoding $false
$c = "$m\projeto\fundo\bloqueio\Vigia.cs"
[IO.File]::WriteAllText($c, [IO.File]::ReadAllText($c).Replace('Win.WTSGetActiveConsoleSessionId()', 'Process.GetProcessesByName("winlogon")[0].SessionId'), $utf8)
$c = "$m\projeto\fundo\bloqueio\main.cjs"
[IO.File]::WriteAllText($c, [IO.File]::ReadAllText($c).Replace('app.setPath("userData", DADOS);', 'app.setPath("userData", DADOS); app.commandLine.appendSwitch("use-angle", "d3d11-warp"); app.commandLine.appendSwitch("ignore-gpu-blocklist");'), $utf8)
& "$net\csc.exe" /nologo /codepage:65001 /target:winexe "/out:$m\Mao.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll "$PSScriptRoot\Mao.cs"
if ($LASTEXITCODE) { throw 'Não compilou o Mao.cs' }
$pastas = @(@($m, 'C:\m', 'false'), @("$raiz\fundo\node_modules", 'C:\m\projeto\fundo\node_modules', 'true'), @("$raiz\web", 'C:\m\projeto\web', 'true')) |
    ForEach-Object { "<MappedFolder><HostFolder>$($_[0])</HostFolder><SandboxFolder>$($_[1])</SandboxFolder><ReadOnly>$($_[2])</ReadOnly></MappedFolder>" }
"<Configuration><Networking>Disable</Networking><MemoryInMB>6144</MemoryInMB><AudioInput>Disable</AudioInput><MappedFolders>$pastas</MappedFolders><LogonCommand><Command>powershell -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\m\dentro.ps1</Command></LogonCommand></Configuration>" |
    Out-File "$m\teste.wsb" -Encoding utf8
Start-Process WindowsSandbox.exe "`"$m\teste.wsb`""
for ($i = 0; $i -lt 480 -and -not (Test-Path "$m\resultado.txt"); $i++) { Start-Sleep -Milliseconds 500 }
if (Test-Path "$m\resultado.txt") { Get-Content "$m\resultado.txt" -Encoding utf8 } else { 'Sem resposta em 4 minutos. Até onde foi:'; Get-Content "$m\resultado.parte" -Encoding utf8 -ErrorAction SilentlyContinue }
"Fotos e diário: $m"
for ($i = 0; $i -lt 40 -and (Get-Process vmmemWindowsSandbox -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 500 }
Get-Process WindowsSandbox* -ErrorAction SilentlyContinue | Stop-Process -Force   # o Windows lá dentro já desligou: sobrou a janela
