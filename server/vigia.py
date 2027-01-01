"""O processo que segura a Mesa sem janela: abre as telas do PC na hora e religa o servidor se ele cair.

Só biblioteca padrão: carregar o servidor inteiro aqui também dobrava a espera no login.
"""
import ctypes
import os
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def ocupada(porta):
    """Já tem uma Mesa nesta porta? (tentar conectar numa porta fechada custa 0,5 s no Windows; isto é na hora)"""
    with socket.socket() as s:
        try:
            s.bind(("0.0.0.0", porta))
        except OSError:
            return True
    return False


def sozinho(nome="Local\\MesaVigia"):
    """Só um vigia por vez: no login a chegada (fundo/chegada-login.cjs) e a tarefa agendada ligam a Mesa quase juntas, e a porta
    só fica ocupada segundos depois. O nome é deste processo até ele acabar."""
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.CreateMutexW(None, False, nome)
    return ctypes.get_last_error() != 183  # já existe


def abre_fundo():
    """As telas do PC (fundo/, Electron), se este PC usa. Já aberto, o segundo se fecha sozinho."""
    exe = ROOT / "fundo" / "node_modules" / "electron" / "dist" / "electron.exe"
    if (ROOT / "config" / "fundo.on").exists() and exe.exists():
        with open(ROOT / "logs" / "fundo.log", "ab") as log:
            subprocess.Popen([str(exe), str(ROOT / "fundo")], stdout=log, stderr=log, cwd=ROOT / "fundo",
                             creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)


def batiza(exe):
    """Troca a descrição "Python" do .exe por "Mesa": é o nome que o Gerenciador de Tarefas mostra."""
    chave = "FileDescription\0".encode("utf-16-le")
    ini = exe.find(chave)
    pos = exe.find("Python\0".encode("utf-16-le"), ini, ini + 60)
    if ini < 0 or pos < 0:
        raise ValueError("descrição não encontrada no pythonw.exe")
    return exe[:pos] + "Mesa\0\0".encode("utf-16-le") + exe[pos + 12:]


def prepara_exe():
    """O Mesa.exe do .venv: cópia do pythonw.exe do Python com as DLLs ao lado; refaz se o Python mudou."""
    base, pasta = Path(sys.base_prefix), ROOT / ".venv" / "Scripts"
    exe, original = pasta / "Mesa.exe", base / "pythonw.exe"
    if exe.exists() and exe.stat().st_mtime == original.stat().st_mtime:
        return exe
    exe.unlink(missing_ok=True)
    for dll in [*base.glob("python3*.dll"), *base.glob("vcruntime*.dll")]:
        shutil.copy2(dll, pasta)
    exe.write_bytes(batiza(original.read_bytes()))
    try:
        subprocess.run([str(exe), "-c", "import uvicorn"], env=_ambiente(), check=True, timeout=30)
    except (OSError, subprocess.SubprocessError):
        exe.unlink(missing_ok=True)  # não abre neste PC: segue como pythonw
        raise
    shutil.copystat(original, exe)  # só depois do teste: a data igual é o "está pronto"
    return exe


def _ambiente():
    # o pythonw do venv deixa esta variável, e com ela o Mesa.exe acharia que é o pythonw
    return {k: v for k, v in os.environ.items() if k != "__PYVENV_LAUNCHER__"}


def abre_com_nome(programa):
    """Reabre como Mesa.exe, pra aparecer com nome no Gerenciador de Tarefas. False = não deu, seguir assim mesmo."""
    if "\\WindowsApps\\" in sys.base_prefix:
        return False  # Python da Microsoft Store: copiado pra fora do pacote dele, não acha a própria biblioteca
    try:
        subprocess.Popen([str(prepara_exe()), programa], env=_ambiente(), cwd=ROOT,
                         creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)
    except (OSError, ValueError, subprocess.SubprocessError) as e:
        print(f"[mesa] sem nome próprio, segue como pythonw: {e!r}")
        return False
    return True


def supervise(programa, porta):
    """A Mesa roda num processo filho: se ele cair (crash nativo do COM/áudio não deixa rastro no log),
    volta sozinho em 2 s. Parar Mesa.bat mata os dois (mesma linha de comando)."""
    if ocupada(porta) or not sozinho():
        print("  A Mesa já está rodando, ou subindo.")
        return
    def liga():
        with open(ROOT / "logs" / "subida.log", "w") as anota:  # quanto cada import levou: no login a subida já foi de 11 s, contra 0,7 com o PC livre
            return time.monotonic(), subprocess.Popen([sys.executable, "-X", "importtime", programa], env={**os.environ, "MESA_CHILD": "1"}, stderr=anota)

    t0, servidor = liga()
    try:
        abre_fundo()  # junto com o servidor, e não antes: recém-ligado, o Windows leva segundos conferindo o .exe do Electron pra abrir
    except OSError as e:
        print(f"[mesa] telas: {e!r}")
    while code := servidor.wait():  # 0 = saída normal (ex.: já tinha outra Mesa rodando)
        # -1 (4294967295) = morto pelo Stop-Process do Parar Mesa.bat, não é crash
        print(f"[mesa] {time.strftime('%d/%m %H:%M:%S')} servidor saiu (código {code}); reiniciando", flush=True)
        if time.monotonic() - t0 < 10:  # caindo logo ao ligar: não ficar em loop rápido
            time.sleep(30)
        time.sleep(2)
        t0, servidor = liga()
