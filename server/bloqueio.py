"""Tela de bloqueio da Mesa (config/bloqueio.on): a foto do céu no Windows e o "Bloquear".

A foto quem desenha é o fundo/ceu.cjs, de meia em meia hora; aqui ela vai pro Windows, pelo PowerShell (o pacote winrt disso
puxaria versão nova dos outros). É o que aparece ao ligar o PC, até a tela viva (fundo/bloqueio, um serviço do Windows
instalado pelo "Bloqueio da Mesa.ps1") abrir por cima.
"""
import asyncio
import ctypes
import os
import subprocess
from pathlib import Path

CONFIG = Path(__file__).resolve().parent.parent / "config"
LIGADA, FOTO = CONFIG / "bloqueio.on", CONFIG / "bloqueio" / "ceu.jpg"
PS = r"""
$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.System.UserProfile.LockScreen,Windows.System.UserProfile,ContentType=WindowsRuntime]
[void][Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
$ms=[System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1}
$op=($ms|?{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'})[0]; $ac=($ms|?{$_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'})[0]
$t=$op.MakeGenericMethod([Windows.Storage.StorageFile]).Invoke($null,@([Windows.Storage.StorageFile]::GetFileFromPathAsync($env:MESA_FOTO))); $t.Wait(8000)|Out-Null
$a=$ac.Invoke($null,@([Windows.System.UserProfile.LockScreen]::SetImageFileAsync($t.Result))); if(-not $a.Wait(15000)){throw 'demorou'}
'posta'
"""


def poe(foto):
    """Troca a foto de bloqueio do Windows; devolve se deu."""
    try:
        r = subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", PS], env={**os.environ, "MESA_FOTO": str(foto)},
                           capture_output=True, text=True, timeout=40, creationflags=subprocess.CREATE_NO_WINDOW)
    except (OSError, subprocess.TimeoutExpired) as e:
        print("[bloqueio]", repr(e))
        return False
    if "posta" not in r.stdout:
        print("[bloqueio] o Windows não aceitou a foto:", r.stderr.strip()[:300])
        return False
    return True


async def cuida():
    """Foto nova no lugar: põe no Windows."""
    posta = 0.0
    while True:
        try:
            nova = FOTO.stat().st_mtime if LIGADA.exists() else 0.0
        except OSError:  # ainda não desenhou a primeira
            nova = 0.0
        if nova > posta and await asyncio.to_thread(poe, FOTO):
            posta = nova
        await asyncio.sleep(20)


def bloqueia():
    """Tranca o PC, como o Win+L. A tela viva abre sozinha por cima (fundo/bloqueio)."""
    ctypes.windll.user32.LockWorkStation()
