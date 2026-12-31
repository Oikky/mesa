"""A tecla Windows sozinha abre a tela de apps da Mesa em vez do Iniciar. Win+E, Win+D etc. continuam do Windows.

Gancho de teclado só de leitura, menos no soltar do Win sozinho: aí entra antes uma tecla que não faz nada
(0xE8), e o Windows não abre o Iniciar. Win+Tab é engolido e abre o Palco (web/desk/palco.html) no lugar da
Visão de Tarefas. Alt+Tab também é engolido e abre a fila de janelas (web/desk/troca.html); soltar o Alt escolhe. Win+1 a Win+9 também: abrem os programas na ordem da barra da Mesa.
Win+D, Win+M, Win+Shift+M, Win+Home, Win+seta pra baixo e Alt+F4 fazem o mesmo de sempre, só que com a animação da cápsula.
"""
import ctypes
import threading
from ctypes import wintypes

WIN = (0x5B, 0x5C)
ALT = (0x12, 0xA4, 0xA5)


class Win:
    def __init__(self):
        self.apertada = self.sozinha = self.mouse = False

    def tecla(self, vk, desce, repetida=False, mouse=False):
        """O que fazer quando o Win é solto: "abre" se nada mais foi usado no meio, "nada" se só o mouse foi (o Windows
        abriria o Iniciar), senão "". `repetida`: já estava apertada; `mouse`: algum botão dele foi apertado."""
        if vk not in WIN:
            if desce:
                self.sozinha = False
            return ""
        if desce:
            if not (self.apertada and repetida):  # um Win+L, ou programa de administrador na frente, come o soltar: começa de novo
                self.apertada = self.sozinha = True
                self.mouse = False
            else:
                self.mouse |= mouse
            return ""
        foi, com_mouse = self.apertada and self.sozinha, mouse or self.mouse
        self.apertada = self.sozinha = False
        return ("nada" if com_mouse else "abre") if foi else ""


class KBD(ctypes.Structure):
    _fields_ = [("vk", wintypes.DWORD), ("scan", wintypes.DWORD), ("flags", wintypes.DWORD),
                ("time", wintypes.DWORD), ("extra", ctypes.c_void_p)]


class AltTab:
    """O Alt+Tab da Mesa: diz o que fazer com cada tecla. `come` = o Windows não vê essa tecla."""
    def __init__(self):
        self.aberta, self.engolidas = False, set()

    def tecla(self, vk, desce, alt, pode):
        """`alt`: o Alt está mesmo apertado agora; `pode()`: vale abrir? Devolve (o que avisar, come)."""
        if vk in ALT:
            if desce or not self.aberta:
                return None, False
            self.aberta = False
            return "solta", False  # o soltar do Alt passa: o programa da frente viu ele descer
        if not desce:
            comeu = vk in self.engolidas
            self.engolidas.discard(vk)
            return None, comeu
        if self.aberta and not alt:  # um Ctrl+Alt+Del pode comer o soltar
            self.aberta = False
        if vk == 0x09 and alt and (self.aberta or pode()):
            self.aberta = True
            self.engolidas.add(vk)
            return "tab", True
        if vk == 0x1B and self.aberta:  # Alt+Esc do Windows trocaria de janela
            self.aberta = False
            self.engolidas.add(vk)
            return "cancela", True
        return None, False


def atalho(vk, win, alt, ctrl, shift):
    """O nome do atalho de janela que a Mesa faz com animação, ou None."""
    if ctrl:
        return None
    if win and not alt:
        return {(0x44, False): "area", (0x4D, False): "min", (0x4D, True): "desfaz", (0x24, False): "so", (0x28, False): "desce"}.get((vk, shift))
    return "fecha" if vk == 0x73 and alt and not win and not shift else None


def numero(vk):
    """1 a 9 da fileira de cima ou do teclado numérico, senão 0."""
    return next((vk - zero for zero in (0x30, 0x60) if zero < vk <= zero + 9), 0)


def _rodar(ativo, abrir, ativo_tab, tab, ativo_num, num, ativo_alt, alt, pede_janela, janela):
    u = ctypes.WinDLL("user32")
    proc = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wintypes.WPARAM, ctypes.c_void_p)
    u.CallNextHookEx.argtypes = [ctypes.c_void_p, ctypes.c_int, wintypes.WPARAM, ctypes.c_void_p]
    u.CallNextHookEx.restype = ctypes.c_ssize_t
    u.SetWindowsHookExW.argtypes = [ctypes.c_int, proc, ctypes.c_void_p, wintypes.DWORD]
    u.SetWindowsHookExW.restype = ctypes.c_void_p
    u.GetAsyncKeyState.restype = ctypes.c_short
    estado, alttab = Win(), AltTab()
    engolidas = set()  # o Tab do Win+Tab, o 1 do Win+1: o soltar delas também não passa

    def apertada(vk):
        return u.GetAsyncKeyState(vk) < 0

    @proc
    def gancho(codigo, msg, dados):
        if codigo == 0:
            k = ctypes.cast(dados, ctypes.POINTER(KBD)).contents
            desce = msg in (0x100, 0x104)
            simulada = k.flags & 0x10
            # lê os três sempre: a leitura zera o "apertou desde a última vez"
            mouse = k.vk in WIN and any([u.GetAsyncKeyState(b) != 0 for b in (1, 2, 4)])
            soltou = "" if simulada else estado.tecla(k.vk, desce, apertada(k.vk), mouse)
            n = numero(k.vk)
            if not simulada and (n or k.vk == 0x09):
                # pergunta ao Windows se o Win está mesmo apertado: um Win+L pode comer o soltar
                if desce and any(apertada(w) for w in WIN) and not apertada(0x11) and not apertada(0x12) \
                        and (ativo_num() and not apertada(0x10) if n else ativo_tab()):
                    segurando = k.vk in engolidas  # repetição do teclado
                    engolidas.add(k.vk)
                    u.keybd_event(0xE8, 0, 0, 0)  # pro Windows não achar que foi o Win sozinho
                    u.keybd_event(0xE8, 0, 2, 0)
                    if not n:
                        tab(apertada(0x10))
                    elif not segurando:
                        num(n)
                    return 1
                if not desce and k.vk in engolidas:
                    engolidas.discard(k.vk)
                    return 1
            nome = not simulada and atalho(k.vk, any(map(apertada, WIN)), apertada(0x12), apertada(0x11), apertada(0x10))
            if nome and desce:
                segurando = k.vk in engolidas
                pedido = None if segurando else pede_janela(nome)
                if segurando or pedido:
                    engolidas.add(k.vk)
                    u.keybd_event(0xE8, 0, 0, 0)  # senão o soltar do Win (ou do Alt), sozinho, abre o Iniciar (ou o menu)
                    u.keybd_event(0xE8, 0, 2, 0)
                    if pedido:
                        janela(*pedido)
                    return 1
            if not simulada and not desce and k.vk in engolidas and not n and k.vk != 0x09:
                engolidas.discard(k.vk)
                return 1
            if not simulada:
                # Ctrl+Alt+Tab e Win+Alt+Tab continuam do Windows
                avisa, come = alttab.tecla(k.vk, desce, apertada(0x12), lambda: not apertada(0x11) and not any(map(apertada, WIN)) and ativo_alt())
                if avisa:
                    alt(avisa, apertada(0x10))
                if come:
                    if avisa:
                        u.keybd_event(0xE8, 0, 0, 0)  # senão o soltar do Alt, sozinho, abre o menu do programa
                        u.keybd_event(0xE8, 0, 2, 0)
                    return 1
            if soltou and ativo():
                u.keybd_event(0xE8, 0, 0, 0)
                u.keybd_event(0xE8, 0, 2, 0)
                u.keybd_event(k.vk, 0, 3, 0)  # solta o Win depois dela
                if soltou == "abre":
                    abrir()
                return 1
        return u.CallNextHookEx(None, codigo, msg, dados)

    if not u.SetWindowsHookExW(13, gancho, None, 0):
        print("[tecla] não consegui ouvir a tecla Windows")
        return
    m = wintypes.MSG()
    while u.GetMessageW(ctypes.byref(m), None, 0, 0) > 0:
        pass


def ligar(ativo, abrir, ativo_tab, tab, ativo_num, num, ativo_alt, alt, pede_janela, janela):
    threading.Thread(target=_rodar, args=(ativo, abrir, ativo_tab, tab, ativo_num, num, ativo_alt, alt, pede_janela, janela), daemon=True, name="tecla-windows").start()
