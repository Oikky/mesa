# Liga a tela de bloqueio da Mesa: o céu na foto de bloqueio do Windows e, no "Bloquear" da Mesa, a tela viva (um protetor
# de tela que pede o PIN na saida). Nao liga sozinha por tempo parado. -Remover: volta tudo como era.
param([switch]$Remover)
$fundo = "$PSScriptRoot\fundo"; $config = "$PSScriptRoot\config"; $pasta = "$env:LOCALAPPDATA\Mesa"
$desk = 'HKCU:\Control Panel\Desktop'; $cdm = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager'
$antes = "$config\bloqueio-antes.json"
Add-Type -Namespace M -Name U -MemberDefinition '[DllImport("user32.dll",SetLastError=true)] public static extern bool SystemParametersInfoW(uint a,uint b,IntPtr c,uint d);'

if ($Remover) {
    Remove-Item "$config\bloqueio.on" -ErrorAction SilentlyContinue
    if (Test-Path $antes) {
        $a = Get-Content $antes -Raw -Encoding utf8 | ConvertFrom-Json
        if ($a.scr) { Set-ItemProperty $desk 'SCRNSAVE.EXE' $a.scr } else { Remove-ItemProperty $desk 'SCRNSAVE.EXE' -ErrorAction SilentlyContinue }
        [void][M.U]::SystemParametersInfoW(0x77, [uint32]$a.senha, [IntPtr]::Zero, 1)
        [void][M.U]::SystemParametersInfoW(0x0F, [uint32]$a.tempo, [IntPtr]::Zero, 1)
        if ($null -ne $a.destaque) { Set-ItemProperty $cdm RotatingLockScreenEnabled ([int]$a.destaque) }
        Remove-Item $antes
    }
    Remove-Item "$pasta\Mesa.scr" -ErrorAction SilentlyContinue
    Write-Host 'Bloqueio da Mesa desligado. A foto: Configuracoes > Personalizacao > Tela de bloqueio.'
    return
}

$ErrorActionPreference = 'Stop'
$p = Get-ItemProperty $desk
if (-not (Test-Path $antes)) {
    @{ scr = $p.'SCRNSAVE.EXE'; senha = [int]$p.ScreenSaverIsSecure; tempo = [int]$p.ScreenSaveTimeOut
       destaque = (Get-ItemProperty $cdm -ErrorAction SilentlyContinue).RotatingLockScreenEnabled } | ConvertTo-Json | Out-File $antes -Encoding utf8
}
New-Item -ItemType Directory -Force $pasta | Out-Null
$fonte = "$pasta\Mesa.cs"
(Get-Content "$fundo\bloqueio\Mesa.cs" -Raw -Encoding utf8).Replace('__FUNDO__', $fundo) | Out-File $fonte -Encoding utf8
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe "/out:$pasta\Mesa.scr" $fonte
if ($LASTEXITCODE -or -not (Test-Path "$pasta\Mesa.scr")) { throw 'Nao compilou o Mesa.scr' }
Remove-Item $fonte
$scr = (New-Object -ComObject Scripting.FileSystemObject).GetFile("$pasta\Mesa.scr").ShortPath   # com espaco no caminho o Windows nao acha
Set-ItemProperty $desk 'SCRNSAVE.EXE' $scr
# pelo proprio Windows, pra valer sem sair da conta. O tempo e o maximo dele: so abre quando a Mesa manda
[void][M.U]::SystemParametersInfoW(0x77, 1, [IntPtr]::Zero, 1)        # exigir logon ao sair
[void][M.U]::SystemParametersInfoW(0x0F, 599940, [IntPtr]::Zero, 1)
[void][M.U]::SystemParametersInfoW(0x11, 1, [IntPtr]::Zero, 1)
New-Item -ItemType File -Force "$config\bloqueio.on" | Out-Null
Get-ItemProperty $desk | Format-List 'SCRNSAVE.EXE', ScreenSaverIsSecure, ScreenSaveTimeOut, ScreenSaveActive
Write-Host 'Bloqueio da Mesa ligado.'
