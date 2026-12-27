"""O processo que segura a Mesa sem janela: abre as telas do PC na hora e religa o servidor se ele cair.

Só biblioteca padrão: carregar o servidor inteiro aqui também dobrava a espera no login.
"""
import os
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


def abre_fundo():
    """As telas do PC (fundo/, Electron), se este PC usa. Já aberto, o segundo se fecha sozinho."""
    exe = ROOT / "fundo" / "node_modules" / "electron" / "dist" / "electron.exe"
    if (ROOT / "config" / "fundo.on").exists() and exe.exists():
        with open(ROOT / "logs" / "fundo.log", "ab") as log:
            subprocess.Popen([str(exe), str(ROOT / "fundo")], stdout=log, stderr=log, cwd=ROOT / "fundo",
                             creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP)


def supervise(programa, porta):
    """A Mesa roda num processo filho: se ele cair (crash nativo do COM/áudio não deixa rastro no log),
    volta sozinho em 2 s. Parar Mesa.bat mata os dois (mesma linha de comando)."""
    if ocupada(porta):
        print(f"  A Mesa já está rodando (porta {porta} ocupada).")
        return
    try:
        abre_fundo()  # sobe junto com o servidor, em vez de esperar por ele
    except OSError as e:
        print(f"[mesa] telas: {e!r}")
    while True:
        t0 = time.monotonic()
        code = subprocess.call([sys.executable, programa], env={**os.environ, "MESA_CHILD": "1"})
        if code == 0:  # saída normal (ex.: já tinha outra Mesa rodando)
            return
        # -1 (4294967295) = morto pelo Stop-Process do Parar Mesa.bat, não é crash
        print(f"[mesa] {time.strftime('%d/%m %H:%M:%S')} servidor saiu (código {code}); reiniciando", flush=True)
        if time.monotonic() - t0 < 10:  # caindo logo ao ligar: não ficar em loop rápido
            time.sleep(30)
        time.sleep(2)
