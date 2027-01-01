# Roda dentro do Sandbox (testar.ps1 -Ligando): liga o "PC" do zero e entra com a senha. A música começa na tela de bloqueio, e a
# chegada tem que estar pronta por baixo dela quando o Windows troca de tela. Duas partes: a primeira prepara e reinicia; a
# segunda, já como SYSTEM e sem ninguém na conta, entra.
param([switch]$Entra)
$m = 'C:\m'; $conta = 'WDAGUtilityAccount'; $pasta = "$env:ProgramFiles\Mesa\bloqueio"; $diario = "$pasta\dados\bloqueio.log"; $chegada = "$m\projeto\logs\chegada.log"; $ruim = 0
function Confere($nome, $ok) { "$(if ($ok) { 'certo ' } else { 'FALHOU' }) $nome"; if (-not $ok) { $script:ruim++ } }
function Diz($texto) { [bool](Select-String -Path $diario -Pattern $texto -Quiet -Encoding utf8 -ErrorAction SilentlyContinue) }
if (-not $Entra) {
    & "$m\projeto\Bloqueio da Mesa.ps1" | Out-Null
    $sempre = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
    # o ouvinte passa a subir com o Windows, antes de alguém entrar, e às vezes antes até da pasta dividida aparecer
    Register-ScheduledTask ouvinte -Force -Trigger (New-ScheduledTaskTrigger -AtStartup) -User SYSTEM -RunLevel Highest -Settings $sempre -Action (New-ScheduledTaskAction -Execute powershell -Argument "-NoProfile -ExecutionPolicy Bypass -Command while (-not (Test-Path $m\ouvinte.ps1)) { Start-Sleep -Milliseconds 200 }; & $m\ouvinte.ps1") | Out-Null
    # e uma Mesa de mentira abre um tempo depois do login: só a resposta do /telas
    [IO.File]::WriteAllText("$m\mesa.ps1", 'Start-Sleep 14; $o = New-Object Net.HttpListener; $o.Prefixes.Add("http://127.0.0.1:8070/"); $o.Start(); while ($true) { $c = $o.GetContext(); if ($c.Request.RawUrl -ne "/telas") { $c.Response.StatusCode = 404 } else { $b = [Text.Encoding]::UTF8.GetBytes("{`"prontas`":9,`"barra`":true}"); $c.Response.OutputStream.Write($b, 0, $b.Length) }; $c.Response.Close() }')
    Register-ScheduledTask mesa -Force -Trigger (New-ScheduledTaskTrigger -AtLogOn) -User SYSTEM -RunLevel Highest -Settings $sempre -Action (New-ScheduledTaskAction -Execute powershell -Argument "-NoProfile -ExecutionPolicy Bypass -File $m\mesa.ps1") | Out-Null
    $rdp = 'HKLM:\SOFTWARE\Policies\Microsoft\Windows NT\Terminal Services'
    New-Item $rdp -Force | Out-Null
    Set-ItemProperty $rdp fPromptForPassword 1 -Type DWord  # senão o Sandbox entra sozinho
    [IO.File]::WriteAllLines("$m\projeto\config\aquece.txt", @("$m\projeto\web\desk\main.js", '\\servidor\pasta\x.txt', 'C:\nao\existe.txt'))
    Remove-Item $diario, $m\out\pronto -ErrorAction SilentlyContinue
    shutdown /r /f /t 1
    return
}
net user $conta Teste123 | Out-Null  # a senha dele volta a cada partida
for ($i = 0; $i -lt 300 -and -not (Get-Process LogonUI -ErrorAction SilentlyContinue); $i++) { Start-Sleep -Milliseconds 200 }  # o ouvinte sobe antes da tela de entrada
# k09 é o Tab: lá o cursor nasce no nome do usuário, e a nossa tela só entra com o campo da senha em foco
& "$m\Mao.exe" lanca roteiro "$m\ligou.txt" s e5000 k09 e12000 fligou 'dTeste123' e300 'd~'
for ($i = 0; $i -lt 300 -and -not (Diz 'trocou de tela'); $i++) { Start-Sleep -Milliseconds 200 }
$dela = { Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | Where-Object CommandLine -like '*chegada-login*' }
Confere 'a tela viva abre antes do primeiro login' ((Get-Content "$m\ligou.txt" -Raw -ErrorAction SilentlyContinue) -like '*ligou=electron*')
Confere 'o som já está ligado na primeira tecla' (Diz 'primeira tecla: running')
Confere 'lê os arquivos da Mesa antes do login, só os do disco' (Diz 'aqueceu 1 arquivos')
Confere 'a chegada está no ar quando o Windows troca de tela' ([bool](& $dela))
for ($i = 0; $i -lt 200 -and (& $dela); $i++) { Start-Sleep -Milliseconds 200 }
Confere 'e sai quando a Mesa abre' (-not (& $dela))
$linha = Get-Content $chegada -Tail 1 -Encoding utf8 -ErrorAction SilentlyContinue
Confere "ela ficou pronta antes da troca ($linha)" ($linha -match 'pronta -\d.*Mesa inteira')
Copy-Item $diario "$m\diario-ligando.log"
if ($ruim) { "$ruim FALHOU" } else { 'TUDO CERTO' }
