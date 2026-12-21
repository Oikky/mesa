"""Rodinha do mouse em cima da área de trabalho, pro painel do EQ (o Wallpaper Engine não repassa a roda).

Raw Input, não gancho de mouse: só escuta, não atrasa o mouse. Só fica ligado com o painel aberto.
"""
import ctypes
import threading
from ctypes import wintypes as w

WM_INPUT, WM_QUIT, RIDEV_INPUTSINK, RID_INPUT, RI_MOUSE_WHEEL = 0x00FF, 0x0012, 0x100, 0x10000003, 0x0400
AREA_DE_TRABALHO = ("Progman", "WorkerW")  # papel de parede e ícones ficam dentro dessas janelas


class _Dispositivo(ctypes.Structure):
    _fields_ = [("pagina", w.USHORT), ("uso", w.USHORT), ("flags", w.DWORD), ("janela", w.HWND)]


class _Mouse(ctypes.Structure):  # RAWINPUTHEADER + RAWMOUSE
    _fields_ = [("tipo", w.DWORD), ("tamanho", w.DWORD), ("aparelho", w.HANDLE), ("wparam", w.WPARAM),
                ("usFlags", w.USHORT), ("_alinha", w.USHORT), ("botoes", w.USHORT), ("dados", ctypes.c_short),
                ("cru", w.ULONG), ("x", w.LONG), ("y", w.LONG), ("extra", w.ULONG)]


def passo(evento):
    """+1 (rodinha pra frente), -1, 0 (rodou sem andar) ou None (não foi a rodinha)."""
    if evento.tipo or not evento.botoes & RI_MOUSE_WHEEL:
        return None
    return (evento.dados > 0) - (evento.dados < 0)


def na_area_de_trabalho():
    u = ctypes.WinDLL("user32")
    u.WindowFromPoint.argtypes, u.WindowFromPoint.restype = [w.POINT], w.HWND
    u.GetAncestor.argtypes, u.GetAncestor.restype = [w.HWND, w.UINT], w.HWND
    ponto, nome = w.POINT(), ctypes.create_unicode_buffer(32)
    u.GetCursorPos(ctypes.byref(ponto))
    u.GetClassNameW(u.GetAncestor(u.WindowFromPoint(ponto), 2), nome, 32)  # 2 = a janela de cima
    return nome.value in AREA_DE_TRABALHO


class Roda:
    def __init__(self, on_passo):
        self.on_passo = on_passo
        self._id = 0  # id da thread que escuta; 0 = desligado
        self._quer = False
        self._lock = threading.Lock()

    def ligar(self, quer):
        with self._lock:
            if quer == self._quer:
                return
            self._quer = quer
            if quer:
                pronto = threading.Event()
                threading.Thread(target=self._run, args=(pronto,), daemon=True, name="roda").start()
                pronto.wait(2)
            elif self._id:
                ctypes.WinDLL("user32").PostThreadMessageW(self._id, WM_QUIT, 0, 0)
                self._id = 0

    def _run(self, pronto):
        u = ctypes.WinDLL("user32")
        u.CreateWindowExW.restype = w.HWND
        u.CreateWindowExW.argtypes = [w.DWORD, w.LPCWSTR, w.LPCWSTR, w.DWORD, *[ctypes.c_int] * 4,
                                      w.HWND, w.HMENU, w.HINSTANCE, w.LPVOID]
        u.GetRawInputData.argtypes = [w.HANDLE, w.UINT, w.LPVOID, ctypes.POINTER(w.UINT), w.UINT]
        u.DestroyWindow.argtypes = [w.HWND]
        janela = u.CreateWindowExW(0, "Static", None, 0, 0, 0, 0, 0, w.HWND(-3), None, None, None)  # só de mensagens
        mouse = _Dispositivo(1, 2, RIDEV_INPUTSINK, janela)
        if not u.RegisterRawInputDevices(ctypes.byref(mouse), 1, ctypes.sizeof(mouse)):
            print("  roda do mouse: não deu pra escutar")
        self._id = ctypes.WinDLL("kernel32").GetCurrentThreadId()
        msg = w.MSG()
        u.PeekMessageW(ctypes.byref(msg), None, 0, 0, 0)  # cria a fila antes de avisar que está pronto
        pronto.set()
        while u.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            if msg.message == WM_INPUT:
                evento, tam = _Mouse(), w.UINT(ctypes.sizeof(_Mouse))
                u.GetRawInputData(msg.lParam, RID_INPUT, ctypes.byref(evento), ctypes.byref(tam), 24)
                d = passo(evento)
                if d is not None and na_area_de_trabalho():
                    self.on_passo(d, bool(u.GetAsyncKeyState(0x10) & 0x8000))  # 0x10 = shift
            u.DispatchMessageW(ctypes.byref(msg))
        u.DestroyWindow(janela)
