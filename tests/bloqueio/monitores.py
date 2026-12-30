r"""A tela de bloqueio nos monitores e na placa de vídeo deste PC, sem trancar nada e sem aparecer: roda o main.cjs numa área de
trabalho escondida, faz o papel do vigia, mede cada janela contra o monitor dela e junta as fotos na posição de verdade.

    .venv\Scripts\python tests\bloqueio\monitores.py foto.jpg "campo|PIN|2" "manete|a"

Depois do nome da foto vêm os avisos que o vigia mandaria (| no lugar da tabulação). A Mesa tem que estar ligada; o que estiver
tocando aparece na foto. Precisa do playwright.
"""

import base64
import ctypes
import io
import msvcrt
import os
import shutil
import sys
import tempfile
import threading
import time
from ctypes import wintypes as w
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

RAIZ = Path(__file__).resolve().parents[2]
PORTA = 9333
user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))  # medidas em px de verdade
user32.CreateDesktopW.restype = w.HANDLE
user32.CloseDesktop.argtypes = [w.HANDLE]
TODAS = ctypes.WINFUNCTYPE(w.BOOL, w.HWND, w.LPARAM)
MONITORES = ctypes.WINFUNCTYPE(w.BOOL, w.HMONITOR, w.HDC, ctypes.POINTER(w.RECT), w.LPARAM)
user32.EnumDesktopWindows.argtypes = [w.HANDLE, TODAS, w.LPARAM]


class Inicio(ctypes.Structure):  # STARTUPINFOW: o subprocess do Python não deixa escolher a área de trabalho
    _fields_ = [("cb", w.DWORD), ("r", w.LPWSTR), ("desktop", w.LPWSTR), ("titulo", w.LPWSTR), ("medidas", w.DWORD * 7), ("marcas", w.DWORD),
                ("mostra", w.WORD), ("r2", w.WORD), ("r3", w.LPVOID), ("entra", w.HANDLE), ("sai", w.HANDLE), ("erro", w.HANDLE)]


class Aberto(ctypes.Structure):  # PROCESS_INFORMATION
    _fields_ = [("processo", w.HANDLE), ("thread", w.HANDLE), ("pid", w.DWORD), ("tid", w.DWORD)]


def lados(r):
    return r.left, r.top, r.right, r.bottom


def monitores():
    achados = []
    user32.EnumDisplayMonitors(None, None, MONITORES(lambda _m, _dc, r, _l: achados.append(lados(r.contents)) or True), 0)
    return sorted(achados)


def janelas(area):
    achadas = []

    def uma(h, _):
        classe, r = ctypes.create_unicode_buffer(64), w.RECT()
        user32.GetClassNameW(h, classe, 64)
        if classe.value.startswith("Chrome_WidgetWin") and user32.IsWindowVisible(h):
            user32.GetWindowRect(h, ctypes.byref(r))
            achadas.append(lados(r))
        return True

    user32.EnumDesktopWindows(area, TODAS(uma), 0)
    return sorted(achadas)


def abre(area, app):
    """O Electron na área escondida, com a entrada e a saída na nossa mão, como o vigia faz."""
    le_ele, fala = os.pipe()
    escuta, fala_ele = os.pipe()
    for fd in (le_ele, fala_ele):
        os.set_inheritable(fd, True)
    i = Inicio(cb=ctypes.sizeof(Inicio), desktop=r"WinSta0\MesaTeste", marcas=0x100, entra=msvcrt.get_osfhandle(le_ele), sai=msvcrt.get_osfhandle(fala_ele), erro=msvcrt.get_osfhandle(fala_ele))
    p = Aberto()
    comando = f'"{RAIZ / "fundo/node_modules/electron/dist/electron.exe"}" "{app}" --remote-debugging-port={PORTA}'
    if not kernel32.CreateProcessW(None, ctypes.create_unicode_buffer(comando), None, None, True, 0, None, None, ctypes.byref(i), ctypes.byref(p)):
        raise ctypes.WinError(ctypes.get_last_error())
    os.close(le_ele)
    os.close(fala_ele)
    return p, fala, escuta


def main(foto, avisos):
    app = tempfile.mkdtemp(prefix="mesa-monitores-")  # cópia: ele guarda os dados dele do lado
    for nome in ("main.cjs", "package.json"):
        shutil.copy(RAIZ / "fundo/bloqueio" / nome, app)
    area = user32.CreateDesktopW("MesaTeste", None, None, 0, 0x10000000, None)
    p, fala, escuta = abre(area, app)
    viva = threading.Event()

    def ouve():
        with os.fdopen(escuta, encoding="utf-8", errors="replace") as linhas:
            for linha in linhas:
                viva.set() if linha.strip() == "viva" else None

    threading.Thread(target=ouve, daemon=True).start()
    try:
        if not viva.wait(20):
            raise SystemExit("a tela não ficou viva em 20 s (a Mesa está ligada?)")
        for a in avisos:
            os.write(fala, (a.replace("|", "\t") + "\n").encode())
        time.sleep(1.5)
        tem, quer = janelas(area), monitores()
        for m in quer:
            cobre = any(j[0] <= m[0] and j[1] <= m[1] and j[2] >= m[2] and j[3] >= m[3] for j in tem)
            print("cobre " if cobre else "SOBRA ", m)
        with sync_playwright() as pw:
            paginas = [pg for c in pw.chromium.connect_over_cdp(f"http://127.0.0.1:{PORTA}").contexts for pg in c.pages]
            paginas.sort(key=lambda pg: pg.evaluate("[screenX, screenY]"))  # da esquerda pra direita, como os monitores
            x0, y0 = min(m[0] for m in quer), min(m[1] for m in quer)
            tudo = Image.new("RGB", (max(m[2] for m in quer) - x0, max(m[3] for m in quer) - y0), (18, 18, 18))
            for m, pg in zip(quer, paginas, strict=True):
                png = pg.context.new_cdp_session(pg).send("Page.captureScreenshot", {"format": "png"})["data"]
                tudo.paste(Image.open(io.BytesIO(base64.b64decode(png))).convert("RGB"), (m[0] - x0, m[1] - y0))
        tudo.thumbnail((2400, 2400))
        tudo.save(foto, quality=90)
        print("foto:", foto)
    finally:
        os.close(fala)  # o vigia "saiu": ela sai junto
        if kernel32.WaitForSingleObject(p.processo, 5000):
            kernel32.TerminateProcess(p.processo, 1)
            print("não fechou sozinha")
        user32.CloseDesktop(area)
        shutil.rmtree(app, ignore_errors=True)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
