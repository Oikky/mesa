"""A tecla Windows sozinha abre a tela de apps da Mesa em vez do Iniciar. Win+E, Win+D etc. continuam do Windows.

Gancho de teclado só de leitura, menos no soltar do Win sozinho: aí entra antes uma tecla que não faz nada
(0xE8), e o Windows não abre o Iniciar. Win+Tab é engolido e abre o Palco (web/desk/palco.html) no lugar da
Visão de Tarefas.
"""
import ctypes
import threading
from ctypes import wintypes

WIN = (0x5B, 0x5C)


class Win:
    def __init__(self):
        self.apertada = self.sozinha = False

    def tecla(self, vk, desce):
        """True quando o Win acabou de ser solto sem nenhuma outra tecla no meio."""
        if vk not in WIN:
            if desce:
                self.sozinha = False
            return False
        if desce:
            if not self.apertada:
                self.apertada = self.sozinha = True
            return False
        foi = self.apertada and self.sozinha
        self.apertada = self.sozinha = False
        return foi


class KBD(ctypes.Structure):
    _fields_ = [("vk", wintypes.DWORD), ("scan", wintypes.DWORD), ("flags", wintypes.DWORD),
                ("time", wintypes.DWORD), ("extra", ctypes.c_void_p)]


def _rodar(ativo, abrir, ativo_tab, tab):
    u = ctypes.WinDLL("user32")
    proc = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wintypes.WPARAM, ctypes.c_void_p)
    u.CallNextHookEx.argtypes = [ctypes.c_void_p, ctypes.c_int, wintypes.WPARAM, ctypes.c_void_p]
    u.CallNextHookEx.restype = ctypes.c_ssize_t
    u.SetWindowsHookExW.argtypes = [ctypes.c_int, proc, ctypes.c_void_p, wintypes.DWORD]
    u.SetWindowsHookExW.restype = ctypes.c_void_p
    u.GetAsyncKeyState.restype = ctypes.c_short
    estado = Win()
    engolido = False  # o Tab do Win+Tab: o soltar dele também não passa

    def apertada(vk):
        return u.GetAsyncKeyState(vk) < 0

    @proc
    def gancho(codigo, msg, dados):
        nonlocal engolido
        if codigo == 0:
            k = ctypes.cast(dados, ctypes.POINTER(KBD)).contents
            desce = msg in (0x100, 0x104)
            simulada = k.flags & 0x10
            soltou = not simulada and estado.tecla(k.vk, desce)
            if not simulada and k.vk == 0x09:
                # pergunta ao Windows se o Win está mesmo apertado: um Win+L pode comer o soltar
                if desce and any(apertada(w) for w in WIN) and not apertada(0x11) and not apertada(0x12) and ativo_tab():
                    engolido = True
                    u.keybd_event(0xE8, 0, 0, 0)  # pro Windows não achar que foi o Win sozinho
                    u.keybd_event(0xE8, 0, 2, 0)
                    tab(apertada(0x10))
                    return 1
                if not desce and engolido:
                    engolido = False
                    return 1
            if soltou and ativo():
                u.keybd_event(0xE8, 0, 0, 0)
                u.keybd_event(0xE8, 0, 2, 0)
                u.keybd_event(k.vk, 0, 3, 0)  # solta o Win depois dela
                abrir()
                return 1
        return u.CallNextHookEx(None, codigo, msg, dados)

    if not u.SetWindowsHookExW(13, gancho, None, 0):
        print("[tecla] não consegui ouvir a tecla Windows")
        return
    m = wintypes.MSG()
    while u.GetMessageW(ctypes.byref(m), None, 0, 0) > 0:
        pass


def ligar(ativo, abrir, ativo_tab, tab):
    threading.Thread(target=_rodar, args=(ativo, abrir, ativo_tab, tab), daemon=True, name="tecla-windows").start()
