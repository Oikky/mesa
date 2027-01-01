"""Tela de bloqueio da Mesa (config/bloqueio.on): a foto do céu no Windows e o "Bloquear".

A foto quem desenha é o fundo/ceu.cjs, de meia em meia hora; aqui ela vai pro Windows, pelo PowerShell (o pacote winrt disso
puxaria versão nova dos outros). É o que aparece ao ligar o PC, até a tela viva (fundo/bloqueio, um serviço do Windows
instalado pelo "Bloqueio da Mesa.ps1") abrir por cima.

Também anota em config/aquece.txt os arquivos que a Mesa abre ao ligar: na próxima vez o serviço lê todos enquanto o PC espera
o PIN, e ela abre como se já tivesse aberto antes.
"""
import asyncio
import ctypes
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / "config"
LIGADA, FOTO, LISTA = CONFIG / "bloqueio.on", CONFIG / "bloqueio" / "ceu.jpg", CONFIG / "aquece.txt"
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


def anota():
    """O que a Mesa abre ao ligar: o Python dela com tudo que já importou, o Electron das telas e as páginas."""
    specs = [m.__spec__ for m in list(sys.modules.values()) if getattr(m, "__spec__", None) and m.__spec__.has_location]
    # sem o .pyc (a pasta do Python pode ser só leitura), ele lê o .py
    python = [s.cached if s.cached and Path(s.cached).exists() else s.origin for s in specs]
    base, venv, dist = Path(sys.base_prefix), Path(sys.prefix), ROOT / "fundo/node_modules/electron/dist"
    outros = [f for d in (base, venv / "Scripts", *venv.glob("Lib/site-packages/*.libs")) for q in ("*.dll", "pythonw.exe", "Mesa.exe") for f in d.glob(q)]
    outros += [f for d in (dist, *(ROOT / d for d in ("fundo", "web/desk", "web/fonts", "web/icons", "ilha/app"))) for f in d.glob("*.*") if f.is_file()]
    outros += [dist / "locales/pt-BR.pak", *(ROOT / "fundo/node_modules/koffi").rglob("win32_x64/*.node")]
    # nesta ordem: o servidor é quem mais demora, e o PIN pode vir antes do fim da leitura
    LISTA.write_text("\n".join(dict.fromkeys(str(f) for f in (*python, *outros) if Path(f).exists())), encoding="utf-8")


async def cuida():
    """Foto nova no lugar: põe no Windows."""
    posta, voltas = 0.0, 0
    while True:
        try:
            nova = FOTO.stat().st_mtime if LIGADA.exists() else 0.0
        except OSError:  # ainda não desenhou a primeira
            nova = 0.0
        if nova > posta and await asyncio.to_thread(poe, FOTO):
            posta = nova
        await asyncio.sleep(20)
        voltas += 1
        if voltas == 3 and LIGADA.exists():  # com tudo já aberto, e longe da correria do login
            await asyncio.to_thread(anota)


def bloqueia():
    """Tranca o PC, como o Win+L. A tela viva abre sozinha por cima (fundo/bloqueio)."""
    ctypes.windll.user32.LockWorkStation()
