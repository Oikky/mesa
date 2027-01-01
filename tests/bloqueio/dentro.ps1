# Roda dentro do Sandbox (testar.ps1): instala a tela de bloqueio, tranca, erra e acerta a senha, e derruba as partes dela.
$m = 'C:\m'; $senha = 'Teste123'; $ruim = 0
function Confere($nome, $ok) { "$(if ($ok) { 'certo ' } else { 'FALHOU' }) $nome"; if (-not $ok) { $script:ruim++ } }
# como SYSTEM, na área da tela do PIN; devolve quem estava na frente em cada foto
function Mao($passos) {
    $saida = "$m\mao-$([guid]::NewGuid().ToString('N')).txt"
    Register-ScheduledTask mao -Action (New-ScheduledTaskAction -Execute "$m\Mao.exe" -Argument "lanca roteiro $saida $passos") -Settings (New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries) -User SYSTEM -RunLevel Highest -Force | Out-Null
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

    Mao 's' | Out-Null
    Tranca
    # a primeira vez do Electron num Windows limpo pode levar mais de 10 s
    for ($i = 0; $i -lt 150 -and -not (Select-String "$pasta\dados\bloqueio.log" -Pattern 'tela viva no ar' -Quiet); $i++) { Start-Sleep -Milliseconds 200 }
    $f = Mao "e1500 fabriu dxyz~ e2500 ferrou d$senha e400 fdigitou d~"
    Confere 'a tela viva cobre a do Windows' ($f.abriu -eq 'electron')
    Confere 'errar a senha não tira ela da frente' ($f.errou -eq 'electron')
    Start-Sleep 4
    Confere 'a senha certa destranca' (-not (Trancado))
    Confere 'destrancado, não sobra tela viva' (-not (Get-Process electron -ErrorAction SilentlyContinue))
    Confere 'o som já estava ligado na primeira tecla' (Select-String "$pasta\dados\bloqueio.log" -Pattern 'primeira tecla: running' -Quiet)
    Confere 'e o arquivo com o ângulo do disco some' (-not (Test-Path "$pasta\dados\passagem\agora.json"))

    # com a imagem parada o vigia tira ela da frente na segunda tecla (ConfereImagem)
    Tranca
    $f = Mao 'e4000 dx e700 dx e700 dx e700 dx e700 dx e700 fdevagar'
    Confere 'digitando devagar, a imagem acompanha cada tecla' ($f.devagar -eq 'electron')
    Mao "k08 k08 k08 k08 k08 d$senha~ e3000" | Out-Null

    Tranca
    $f = Mao 'e4000 mata e1500 fcaiu'
    Confere 'tela viva caiu: fica a do Windows' ($f.caiu -eq 'LogonUI')
    Mao "d$senha~ e3000" | Out-Null
    Tranca
    $f = Mao 'e4000 v e300 dx e800 dx e2500 fparou'
    Confere 'a imagem parou com a página viva: fica a do Windows' ($f.parou -eq 'LogonUI')
    Mao "k08 k08 d$senha~ e3000" | Out-Null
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

    # manete: um botão por número. De 1 a 0: b1 b4 b2 b8 (direcional), t1 t2 (gatilhos), b256 b512 (LB RB), b32768 b16384 (Y X); b8192 (B) apaga, b16 (menu) confirma
    certutil -f -addstore TrustedPublisher "$m\vigem\ViGEmBus.cat" | Out-Null
    & "$m\Mao.exe" instala "$m\vigem\ViGEmBus.inf" | Out-Null
    # logo na primeira vez que ela liga o XInput fica cego com a tela do PIN na frente: aqui só o HID vê
    $senha = '1379'
    net user $env:USERNAME $senha | Out-Null
    Tranca
    Mao 'l e4300 r1:60 r0:50 r2:60 r0:50 r256:60 r0:50 r32768:60 r0:200 b16 e2000' | Out-Null
    Confere 'a sequência voando, com o XInput cego, destranca' (-not (Trancado))
    Tranca
    Mao "l e4300 q$senha~ e2000" | Out-Null
    Confere 'com a manete ligada, o teclado normal segue igual, até voando' (-not (Trancado))
    $senha = '1234567890'
    net user $env:USERNAME $senha | Out-Null
    Tranca
    # A só abre; o 1 vai com o dedo escorregando pro lado (5 = cima e esquerda juntos), e um 0 a mais é apagado
    $f = Mao 'l e4500 b4096 e700 fmanete r1:60 r5:40 r1:40 r0:120 b4 b2 b8 t1 t2 b256 b512 b16384 b8192 b32768 b16384 fsequencia b16 e3000'
    Confere 'a sequência da manete, de 1 a 0, destranca' (-not (Trancado))
    Confere 'e a tela viva fica na frente' ($f.manete -eq 'electron' -and $f.sequencia -eq 'electron')
    $senha = '1379'
    net user $env:USERNAME $senha | Out-Null
    Tranca
    $f = Mao 'l e4500 kc3 e2500 fdowindows z900 b1 b2 b256 b32768 b16 e3000'
    Confere 'o teclado de manete do Windows abriu primeiro: ele sai' ($f.dowindows -eq 'electron')
    Confere 'a tela do Windows travou um instante: nenhum botão se perde' (-not (Trancado))
    Tranca
    $f = Mao 'l kc3 e6500 fcedo b1 b16 e2500 fmanerrou b1 b2 b256 b32768 b16 e3000'
    Confere 'apertar antes da tela viva abrir, errar e tentar de novo' ($f.cedo -eq 'electron' -and $f.manerrou -eq 'electron' -and -not (Trancado))
    Tranca
    Mao "l e4500 b1 r65536:300 z700 q$senha~ e3000" | Out-Null
    Confere 'no meio da sequência, com um gatilho preso e a tela do Windows travada, o teclado assume' (-not (Trancado))
    Tranca
    Mao 'l e4500 b4096 e600' | Out-Null
    Get-Process MesaBloqueio | Where-Object SessionId -eq 0 | Stop-Process -Force
    Mao "e1000 d$senha~ e3000" | Out-Null
    Confere 'serviço caiu com a manete em uso: o teclado segue valendo' (-not (Trancado))

    Copy-Item "$pasta\dados\bloqueio.log" "$m\diario.log"
    & "$m\projeto\Bloqueio da Mesa.ps1" -Remover | Out-Null
    $sobrou = (Get-Service MesaBloqueio -ErrorAction SilentlyContinue) -or (Test-Path $pasta) -or (Get-ItemProperty 'HKLM:\SOFTWARE\Policies\Microsoft\Windows\Personalization').NoLockScreen
    Confere '-Remover tira tudo' (-not $sobrou)
} catch { Confere "erro: $_ ($($_.InvocationInfo.ScriptLineNumber))" $false }
if ($ruim) { "$ruim FALHOU" } else { 'TUDO CERTO' }
