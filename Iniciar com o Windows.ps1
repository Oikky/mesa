﻿# Cria (ou remove, com -Remover) a tarefa agendada que liga a Mesa sem janela no login.
# Era um atalho na pasta Inicializar, mas o Windows às vezes pula essa pasta no login; a tarefa não.
param([switch]$Remover)

$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$nome = 'Mesa (servidor)'
# atalho antigo: sai pra não ligar duas vezes
Remove-Item (Join-Path ([Environment]::GetFolderPath('Startup')) 'Mesa (servidor).lnk') -ErrorAction SilentlyContinue

if ($Remover) {
    Unregister-ScheduledTask -TaskName $nome -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host 'A Mesa não liga mais sozinha.'
    return
}

$eu = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$acao = New-ScheduledTaskAction -Execute (Join-Path $dir '.venv\Scripts\pythonw.exe') `
    -Argument ('"' + (Join-Path $dir 'server\app.py') + '"') -WorkingDirectory $dir
$gatilho = New-ScheduledTaskTrigger -AtLogOn -User $eu
$gatilho.Delay = 'PT10S'  # deixa a rede e o áudio subirem antes
$ajustes = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -MultipleInstances IgnoreNew -StartWhenAvailable
$quem = New-ScheduledTaskPrincipal -UserId $eu -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $nome -Action $acao -Trigger $gatilho -Settings $ajustes -Principal $quem `
    -Description 'Mesa: controle de som pelo tablet (sem janela)' -Force | Out-Null
Write-Host "Pronto: a Mesa liga sozinha no login (tarefa agendada '$nome')."
