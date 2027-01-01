# Um Windows descartável (Windows Sandbox) pra testar o que não dá pra testar neste PC: trancar, serviço, driver, registro,
# instalador. Abre limpo em 15 a 30 s, atrás das suas janelas e sem internet; fechou, some tudo. Receita: docs\tela-de-bloqueio.md
#   sandbox.ps1 -Abre [-Leitura @{ 'C:\lá' = 'C:\aqui' }]   a pasta %TEMP%\mesa-sandbox daqui vira C:\m lá; as de Leitura, só leitura
#   sandbox.ps1 -Roda 'whoami' [-Espera 60]                 roda lá dentro (administrador, na sessão aberta) e mostra o que saiu;
#   sandbox.ps1 -Roda arquivo.ps1                           também aceita um arquivo daqui. Segue funcionando com a tela trancada
#   sandbox.ps1 -Fecha
param([switch]$Abre, [hashtable]$Leitura = @{}, [string]$Roda, [int]$Espera = 60, [switch]$Fecha)
$ErrorActionPreference = 'Stop'
$m = "$env:TEMP\mesa-sandbox"; $bom = New-Object Text.UTF8Encoding $true

if ($Abre) {
    if (-not (Get-Command WindowsSandbox.exe -ErrorAction SilentlyContinue)) { throw 'Falta o Windows Sandbox (Recursos do Windows).' }
    if (Get-Process WindowsSandbox* -ErrorAction SilentlyContinue) { throw 'Já tem um Sandbox aberto: feche antes (sandbox.ps1 -Fecha).' }
    New-Item -ItemType Directory "$m\in", "$m\out" -Force | Out-Null
    Get-ChildItem "$m\in", "$m\out" | Remove-Item -Recurse -Force
    # quem escuta lá dentro: cada .ps1 que cai em C:\m\in roda, e o que ele disser vai pra C:\m\out
    [IO.File]::WriteAllText("$m\ouvinte.ps1", @'
$um = New-Object Threading.Mutex($false, 'Global\ouvinte'); if (-not $um.WaitOne(0)) { exit }
New-Item C:\m\out\pronto -Force | Out-Null
while ($true) {
    foreach ($f in Get-ChildItem C:\m\in -Filter *.ps1 | Sort-Object Name) {
        $c = "$env:TEMP\$($f.Name)"; $s = "C:\m\out\$($f.BaseName)"; Move-Item $f.FullName $c -Force
        powershell -NoProfile -ExecutionPolicy Bypass -File $c 2>&1 | Out-File "$s.parte" -Encoding utf8 -Width 300
        Move-Item "$s.parte" "$s.txt" -Force
    }
    Start-Sleep -Milliseconds 200
}
'@, $bom)
    $pastas = "<MappedFolder><HostFolder>$m</HostFolder><SandboxFolder>C:\m</SandboxFolder><ReadOnly>false</ReadOnly></MappedFolder>"
    foreach ($la in $Leitura.Keys) { $pastas += "<MappedFolder><HostFolder>$($Leitura[$la])</HostFolder><SandboxFolder>$la</SandboxFolder><ReadOnly>true</ReadOnly></MappedFolder>" }
    "<Configuration><Networking>Disable</Networking><MemoryInMB>6144</MemoryInMB><AudioInput>Disable</AudioInput><ClipboardRedirection>Disable</ClipboardRedirection><MappedFolders>$pastas</MappedFolders><LogonCommand><Command>powershell -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\m\ouvinte.ps1</Command></LogonCommand></Configuration>" |
        Out-File "$m\sandbox.wsb" -Encoding utf8
    Start-Process WindowsSandbox.exe "`"$m\sandbox.wsb`""
    Add-Type -Namespace Mesa -Name Janela -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr depois, int x, int y, int w, int a, uint f);'
    for ($i = 0; $i -lt 180 -and -not (Test-Path "$m\out\pronto"); $i++) {
        Start-Sleep -Milliseconds 500
        Get-Process WindowsSandboxRemoteSession -ErrorAction SilentlyContinue | ForEach-Object { [void][Mesa.Janela]::SetWindowPos($_.MainWindowHandle, [IntPtr]1, 0, 0, 0, 0, 0x13) }  # atrás das outras, sem pegar o foco
    }
    if (-not (Test-Path "$m\out\pronto")) { throw 'O Sandbox não respondeu em 90 s.' }
    "Sandbox pronto. A pasta dividida é $m (C:\m lá dentro)."
}

# reiniciado por dentro, às vezes a janela dele para e pergunta se é pra reconectar; enquanto isso lá não existe nem a tela de entrada
function Reconecta {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
    $p = Get-Process WindowsSandboxRemoteSession -ErrorAction SilentlyContinue | Where-Object MainWindowHandle
    if (-not $p) { return }
    $sim = New-Object Windows.Automation.PropertyCondition([Windows.Automation.AutomationElement]::NameProperty, 'Reconectar')
    $b = [Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle).FindFirst('Descendants', $sim)
    if ($b) { $b.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke() }
}

if ($Roda) {
    if (-not (Get-Process WindowsSandbox* -ErrorAction SilentlyContinue)) { throw 'Não tem Sandbox aberto: sandbox.ps1 -Abre.' }
    # vai reiniciar ele por dentro? Apague lá o C:\m\out\pronto antes: o próximo -Roda espera ele voltar
    for ($i = 0; $i -lt $Espera * 5 -and -not (Test-Path "$m\out\pronto"); $i++) { Start-Sleep -Milliseconds 200 }
    $n = "{0:HHmmssfff}" -f (Get-Date); $texto = if (Test-Path -LiteralPath $Roda -PathType Leaf) { [IO.File]::ReadAllText((Resolve-Path -LiteralPath $Roda)) } else { $Roda }
    [IO.File]::WriteAllText("$m\in\$n.tmp", $texto, $bom)
    Rename-Item "$m\in\$n.tmp" "$n.ps1"  # só aparece inteiro
    for ($i = 0; $i -lt $Espera * 5 -and -not (Test-Path "$m\out\$n.txt"); $i++) {
        if ($i -ge 30 -and $i % 10 -eq 0) { Reconecta }  # não antes: com ele ainda subindo, a conexão falha de vez
        Start-Sleep -Milliseconds 200
    }
    if (Test-Path "$m\out\$n.txt") { Get-Content "$m\out\$n.txt" -Encoding utf8 }
    else { "(sem resposta em $Espera s; até onde foi:)"; Get-Content "$m\out\$n.parte" -Encoding utf8 -ErrorAction SilentlyContinue }
}

if ($Fecha) {
    # a janela primeiro: assim o Windows desmonta a máquina virtual. Matando o servidor antes, ela fica órfã, comendo memória
    Get-Process WindowsSandboxRemoteSession -ErrorAction SilentlyContinue | Stop-Process -Force
    for ($i = 0; $i -lt 100 -and (Get-Process vmmemWindowsSandbox -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 300 }
    Get-Process WindowsSandbox* -ErrorAction SilentlyContinue | Stop-Process -Force
    'Sandbox fechado.'
}
