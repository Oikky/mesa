# Poe a Mesa no fundo das telas do PC pelo app proprio (fundo\, Electron), sem o Wallpaper Engine.
# Cada monitor vira uma tela sozinho (principal = meio, notebook = note, outro = direita) e o Win+D nao esconde.
# -Remover: desliga o app e volta pro fundo das fitas no Wallpaper Engine.
param([switch]$Remover)
$fundo = "$PSScriptRoot\fundo"
$exe = "$fundo\node_modules\electron\dist\electron.exe"
# o Wallpaper Engine pode estar em qualquer biblioteca da Steam (outro disco)
$steam = (Get-ItemProperty 'HKCU:\Software\Valve\Steam' -ErrorAction SilentlyContinue).SteamPath
if (-not $steam) { $steam = 'C:\Program Files (x86)\Steam' }
$libs = @($steam)
$vdf = "$steam\steamapps\libraryfolders.vdf"
if (Test-Path $vdf) {
    $libs += [regex]::Matches((Get-Content $vdf -Raw -Encoding UTF8), '"path"\s+"([^"]+)"') | ForEach-Object { $_.Groups[1].Value.Replace('\\', '\') }
}
$we = $libs | ForEach-Object { "$_\steamapps\common\wallpaper_engine" } | Where-Object { Test-Path "$_\wallpaper64.exe" } | Select-Object -First 1
if (-not $we) { $we = "$steam\steamapps\common\wallpaper_engine" }

function Stop-Fundo {
    Get-CimInstance Win32_Process -Filter "Name='electron.exe'" |
        Where-Object { $_.CommandLine -like "*$fundo*" -and $_.CommandLine -notlike '*--type=*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Remover) {
    # a barra sai antes, com o app ainda vivo: e ele quem devolve a barra do Windows
    Remove-Item "$PSScriptRoot\config\barra.on" -ErrorAction SilentlyContinue
    Start-Sleep 3
    Remove-Item "$PSScriptRoot\config\fundo.on" -ErrorAction SilentlyContinue
    Stop-Fundo
    $projeto = "$we\projects\myprojects\meu-fundo\project.json"
    if (-not (Test-Path $projeto)) { return }   # so o PC do dono tem esse fundo
    $i = 0
    foreach ($tela in 'meio', 'note', 'direita') {
        Start-Process "$we\wallpaper64.exe" -ArgumentList "-control openWallpaper -file `"$projeto`" -monitor $i" -Wait
        Start-Sleep 2
        Start-Process "$we\wallpaper64.exe" -ArgumentList ('-control applyProperties -properties RAW~({"tela":"' + $tela + '"})~END -monitor ' + $i) -Wait
        $i++
    }
    return
}

$feito = Get-Item -Force "$fundo\node_modules\.package-lock.json" -ErrorAction SilentlyContinue
if (-not (Test-Path $exe) -or -not $feito -or (Get-Item "$fundo\package-lock.json").LastWriteTime -gt $feito.LastWriteTime) {
    if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { throw 'Falta o Node: winget install -e --id OpenJS.NodeJS.LTS (e abrir outro terminal)' }
    Stop-Fundo   # aberto, ele trava os arquivos
    Push-Location $fundo
    npm install --no-fund --no-audit
    node node_modules\electron\install.js   # o npm novo nao roda o script que baixa o Electron
    Pop-Location
    if (-not (Test-Path $exe)) { throw 'O Electron nao baixou (veja o erro acima).' }
}
New-Item -ItemType File -Force "$PSScriptRoot\config\fundo.on" | Out-Null
# o Wallpaper Engine para de desenhar (fica aberto, sem wallpaper: nao gasta placa)
# so com ele aberto: fechado, o comando abre o programa e o -Wait nunca volta
if (Get-Process wallpaper64 -ErrorAction SilentlyContinue) { Start-Process "$we\wallpaper64.exe" -ArgumentList "-control closeWallpaper" -Wait }
Stop-Fundo
Start-Process $exe -ArgumentList "`"$fundo`"" -WorkingDirectory $fundo
