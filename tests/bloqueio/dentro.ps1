# Roda dentro do Sandbox (testar.ps1): instala a tela de bloqueio, tranca, erra e acerta a senha, e derruba as partes dela.
$m = 'C:\m'; $senha = 'Teste123'; $ruim = 0
function Confere($nome, $ok) { "$(if ($ok) { 'certo ' } else { 'FALHOU' }) $nome" | Out-File "$m\resultado.parte" -Append -Encoding utf8; if (-not $ok) { $script:ruim++ } }
# como SYSTEM, na área da tela do PIN; devolve quem estava na frente em cada foto
function Mao($passos) {
    $saida = "$m\mao-$([guid]::NewGuid().ToString('N')).txt"
    Register-ScheduledTask mao -Action (New-ScheduledTaskAction -Execute "$m\Mao.exe" -Argument "lanca roteiro $saida $passos") -User SYSTEM -RunLevel Highest -Force | Out-Null
    Start-ScheduledTask mao
    for ($i = 0; $i -lt 300 -and -not (Test-Path $saida); $i++) { Start-Sleep -Milliseconds 100 }
    Start-Sleep -Milliseconds 200
    if (Test-Path $saida) { Get-Content $saida -Raw | ConvertFrom-StringData } else { @{} }
}
function Tranca { rundll32.exe user32.dll, LockWorkStation; Start-Sleep 1 }
function Trancado { [bool](Get-Process LogonUI -ErrorAction SilentlyContinue) }
try {
    net user $env:USERNAME $senha | Out-Null
    & "$m\projeto\Bloqueio da Mesa.ps1" | Out-Null
    $pasta = "$env:ProgramFiles\Mesa\bloqueio"
    Confere 'instala e o serviço sobe' ((Get-Service MesaBloqueio).Status -eq 'Running')

    Tranca
    $f = Mao "e5000 fabriu dxyz~ e2500 ferrou d$senha e400 fdigitou d~"
    Confere 'a tela viva cobre a do Windows' ($f.abriu -eq 'electron')
    Confere 'errar a senha não tira ela da frente' ($f.errou -eq 'electron')
    Start-Sleep 4
    Confere 'a senha certa destranca' (-not (Trancado))
    Confere 'destrancado, não sobra tela viva' (-not (Get-Process electron -ErrorAction SilentlyContinue))

    Tranca
    $f = Mao 'e4000 mata e1500 fcaiu'
    Confere 'tela viva caiu: fica a do Windows' ($f.caiu -eq 'LogonUI')
    Mao "d$senha~ e3000" | Out-Null
    Tranca
    $f = Mao 'e4000 d^ e1000 fesc'
    Confere 'Esc mostra a do Windows' ($f.esc -eq 'LogonUI')
    Mao "d$senha~ e3000" | Out-Null
    Tranca; Start-Sleep 4
    Get-Process MesaBloqueio | Where-Object SessionId -eq 0 | Stop-Process -Force
    $f = Mao 'e800 fsemservico e6000 fvoltou'
    Confere 'serviço caiu: fica a do Windows' ($f.semservico -eq 'LogonUI')
    Confere 'e ele volta sozinho' ($f.voltou -eq 'electron')
    Mao "d$senha~ e3000" | Out-Null

    Copy-Item "$pasta\dados\bloqueio.log" "$m\diario.log"
    & "$m\projeto\Bloqueio da Mesa.ps1" -Remover | Out-Null
    $sobrou = (Get-Service MesaBloqueio -ErrorAction SilentlyContinue) -or (Test-Path $pasta) -or (Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization').NoLockScreen
    Confere '-Remover tira tudo' (-not $sobrou)
} catch { Confere "erro: $_ ($($_.InvocationInfo.ScriptLineNumber))" $false }
"$(if ($ruim) { "$ruim FALHOU" } else { 'TUDO CERTO' })" | Out-File "$m\resultado.parte" -Append -Encoding utf8
Rename-Item "$m\resultado.parte" resultado.txt
shutdown /s /f /t 1
