# Poe a Mesa no fundo das telas do PC pelo app proprio (fundo\, Electron), sem o Wallpaper Engine.
# Cada monitor vira uma tela sozinho (principal = meio, notebook = note, outro = direita) e o Win+D nao esconde.
# -Remover: desliga o app e volta pro fundo das fitas no Wallpaper Engine.
param([switch]$Remover)
$fundo = "$PSScriptRoot\fundo"
$exe = "$fundo\node_modules\electron\dist\electron.exe"
$we = "C:\Program Files (x86)\Steam\steamapps\common\wallpaper_engine"

function Stop-Fundo {
    Get-CimInstance Win32_Process -Filter "Name='electron.exe'" |
        Where-Object { $_.CommandLine -like "*$fundo*" -and $_.CommandLine -notlike '*--type=*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Remover) {
    Remove-Item "$PSScriptRoot\config\fundo.on" -ErrorAction SilentlyContinue
    Stop-Fundo
    $projeto = "$we\projects\myprojects\meu-fundo\project.json"
    $i = 0
    foreach ($tela in 'meio', 'note', 'direita') {
        Start-Process "$we\wallpaper64.exe" -ArgumentList "-control openWallpaper -file `"$projeto`" -monitor $i" -Wait
        Start-Sleep 2
        Start-Process "$we\wallpaper64.exe" -ArgumentList ('-control applyProperties -properties RAW~({"tela":"' + $tela + '"})~END -monitor ' + $i) -Wait
        $i++
    }
    return
}

if (-not (Test-Path $exe)) {
    Push-Location $fundo
    npm install --no-fund --no-audit
    node node_modules\electron\install.js   # o npm novo nao roda o script que baixa o Electron
    Pop-Location
}
New-Item -ItemType File -Force "$PSScriptRoot\config\fundo.on" | Out-Null
# o Wallpaper Engine para de desenhar (fica aberto, sem wallpaper: nao gasta placa)
if (Test-Path "$we\wallpaper64.exe") { Start-Process "$we\wallpaper64.exe" -ArgumentList "-control closeWallpaper" -Wait }
Stop-Fundo
Start-Process $exe -ArgumentList "`"$fundo`"" -WorkingDirectory $fundo
