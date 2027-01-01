# Liga a tela de bloqueio da Mesa: a tela viva por cima da do Windows no Win+L, no "Bloquear" e ao ligar o PC. Quem tranca e
# confere o PIN continua sendo o Windows. Pede administrador: instala um serviço (fundo\bloqueio\Vigia.cs) em Program Files,
# o único jeito de desenhar na área da tela do PIN. Mudou o Vigia.cs ou o main.cjs: rodar de novo. -Remover: volta como era.
param([switch]$Remover)
$ErrorActionPreference = 'Stop'
$servico = 'MesaBloqueio'; $pasta = "$env:ProgramFiles\Mesa\bloqueio"
$fundo = "$PSScriptRoot\fundo"; $config = "$PSScriptRoot\config"; $antes = "$config\bloqueio-antes.json"; $log = "$PSScriptRoot\logs\bloqueio.log"
$politica = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization'
$destaque = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager'

if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole(544)) {
    $a = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`""
    if ($Remover) { $a += ' -Remover' }
    Remove-Item $log -ErrorAction SilentlyContinue
    Start-Process powershell $a -Verb RunAs -Wait -WindowStyle Hidden
    if (Test-Path $log) { Get-Content $log -Encoding utf8 }
    return
}

function Diz($s) { Write-Host $s; $s | Out-File $log -Append -Encoding utf8 }
function Para {
    if (Get-Service $servico -ErrorAction SilentlyContinue) { Stop-Service $servico -Force }
    Get-Process electron, MesaBloqueio -ErrorAction SilentlyContinue | Where-Object { $_.Path -like "$pasta\*" } | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Milliseconds 500
}
# a primeira versão (29/12/2026) era um protetor de tela: desfaz
function TiraProtetor {
    $scr = "$env:LOCALAPPDATA\Mesa\Mesa.scr"; $desk = 'HKCU:\Control Panel\Desktop'
    if (-not (Test-Path $scr)) { return }
    $a = Get-Content $antes -Raw -Encoding utf8 | ConvertFrom-Json
    if ($a.scr) { Set-ItemProperty $desk 'SCRNSAVE.EXE' $a.scr } else { Remove-ItemProperty $desk 'SCRNSAVE.EXE' -ErrorAction SilentlyContinue }
    Add-Type -Namespace M -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SystemParametersInfoW(uint a,uint b,IntPtr c,uint d);'
    [void][M.U]::SystemParametersInfoW(0x77, [uint32]$a.senha, [IntPtr]::Zero, 1)
    [void][M.U]::SystemParametersInfoW(0x0F, [uint32]$a.tempo, [IntPtr]::Zero, 1)
    Remove-Item $scr
}
# por quanto tempo o monitor fica aceso com o PC trancado, na tomada (0 = não apaga)
function Apaga($s) { powercfg /setacvalueindex SCHEME_CURRENT SUB_VIDEO VIDEOCONLOCK $s; powercfg /setactive SCHEME_CURRENT }

try {
    if ($Remover) {
        Para
        if (Get-Service $servico -ErrorAction SilentlyContinue) { sc.exe delete $servico | Out-Null }
        if (Test-Path $pasta) { Remove-Item $pasta -Recurse -Force }
        Remove-ItemProperty $politica NoLockScreen -ErrorAction SilentlyContinue
        Apaga 60
        if (Test-Path $antes) {
            TiraProtetor
            $v = (Get-Content $antes -Raw -Encoding utf8 | ConvertFrom-Json).destaque
            if ($null -ne $v) { Set-ItemProperty $destaque RotatingLockScreenEnabled ([int]$v) }
            Remove-Item $antes
        }
        Remove-Item "$config\bloqueio.on" -ErrorAction SilentlyContinue
        Diz 'Bloqueio da Mesa desligado. A foto: Configurações > Personalização > Tela de bloqueio.'
        return
    }

    if (-not (Test-Path "$fundo\node_modules\electron\dist\electron.exe")) { throw 'Falta o Electron: rode o "Tela no PC.ps1" primeiro.' }
    if (-not (Test-Path $antes)) { @{ destaque = (Get-ItemProperty $destaque -ErrorAction SilentlyContinue).RotatingLockScreenEnabled } | ConvertTo-Json | Out-File $antes -Encoding utf8 }
    TiraProtetor
    Para
    New-Item -ItemType Directory -Force $pasta | Out-Null
    robocopy "$fundo\node_modules\electron\dist" "$pasta\electron" /MIR /NJH /NJS /NFL /NDL /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw 'Não copiou o Electron.' }
    Copy-Item "$fundo\bloqueio\main.cjs", "$fundo\bloqueio\package.json" $pasta -Force
    # de quem é a Mesa e onde ela está, uma linha pra cada: ao ligar o PC, o serviço abre a chegada com a conta da pessoa
    [IO.File]::WriteAllLines("$pasta\mesa.txt", @([Security.Principal.WindowsIdentity]::GetCurrent().User.Value, $PSScriptRoot))
    New-Item -ItemType Directory -Force "$pasta\dados\passagem" | Out-Null
    # a página guardada: antes do primeiro login a Mesa ainda não ligou (depois ele se atualiza sozinho a cada bloqueio)
    foreach ($p in 'desk', 'fonts', 'icons') { robocopy "$PSScriptRoot\web\$p" "$pasta\dados\web\$p" *.html *.js *.css *.svg *.woff2 /NJH /NJS /NFL /NDL /NP | Out-Null }
    $net = "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319"
    $erros = & "$net\csc.exe" /nologo /codepage:65001 /target:winexe "/out:$pasta\MesaBloqueio.exe" "/r:$net\WPF\UIAutomationClient.dll" "/r:$net\WPF\UIAutomationTypes.dll" "/r:$net\WPF\WindowsBase.dll" /r:System.ServiceProcess.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll "$fundo\bloqueio\Vigia.cs"
    if ($LASTEXITCODE) { throw "Não compilou o Vigia.cs: $erros" }
    if (-not (Get-Service $servico -ErrorAction SilentlyContinue)) {
        New-Service $servico "`"$pasta\MesaBloqueio.exe`"" -DisplayName 'Mesa (tela de bloqueio)' -Description 'Abre a tela de bloqueio da Mesa por cima da do Windows.' | Out-Null
        sc.exe failure $servico reset= 86400 actions= restart/2000/restart/10000/restart/60000 | Out-Null
    }
    # sem a cortina do Windows (a tela com a hora, antes do PIN): ela fica na frente de tudo
    if (-not (Test-Path $politica)) { New-Item $politica -Force | Out-Null }
    Set-ItemProperty $politica NoLockScreen 1 -Type DWord
    Apaga 0
    Start-Service $servico
    New-Item -ItemType File -Force "$config\bloqueio.on" | Out-Null
    Diz 'Bloqueio da Mesa ligado: é só dar Win+L.'
} catch { Diz "DEU ERRO: $_"; exit 1 }
