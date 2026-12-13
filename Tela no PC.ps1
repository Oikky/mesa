# Poe a Mesa nas tres telas como wallpaper (Wallpaper Engine). -Remover volta pro fundo das fitas.
param([switch]$Remover)
$we = "C:\Program Files (x86)\Steam\steamapps\common\wallpaper_engine"
$projetos = "$we\projects\myprojects"
if ($Remover) { $projeto = "$projetos\meu-fundo\project.json" }
else {
    New-Item -ItemType Directory -Force "$projetos\mesa-tela" | Out-Null
    Copy-Item "$PSScriptRoot\we\mesa-tela\*" "$projetos\mesa-tela" -Force
    $projeto = "$projetos\mesa-tela\project.json"
}
$i = 0
foreach ($tela in 'meio', 'note', 'direita') {
    Start-Process "$we\wallpaper64.exe" -ArgumentList "-control openWallpaper -file `"$projeto`" -monitor $i" -Wait
    Start-Sleep 2
    Start-Process "$we\wallpaper64.exe" -ArgumentList ('-control applyProperties -properties RAW~({"tela":"' + $tela + '"})~END -monitor ' + $i) -Wait
    $i++
}
