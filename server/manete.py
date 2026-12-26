"""Manete (padrão Xbox, XInput) navegando nas telas da Mesa. Aqui só lê os botões; quem recebe é o app.py.

Lê direto do Windows, sem depender da janela da frente. O botão Xbox abre a tela de apps; num jogo em tela cheia
só segurando, e nele os outros botões nem saem daqui. Com um programa comum na frente ela vira mouse e teclado (Mouse).
"""
import ctypes
import threading
import time
from ctypes import wintypes

import comtypes
import comtypes.client
from comtypes import COMMETHOD, GUID, HRESULT, IUnknown

BOTOES = {"cima": 0x1, "baixo": 0x2, "esq": 0x4, "dir": 0x8, "start": 0x10, "l3": 0x40, "r3": 0x80, "lb": 0x100, "rb": 0x200,
          "guia": 0x400, "a": 0x1000, "b": 0x2000, "x": 0x4000, "y": 0x8000}
LADOS = ("cima", "baixo", "esq", "dir")
ESPERA, REPETE, SEGURA = 0.38, 0.11, 0.7  # segurar o direcional: até repetir, entre repetições; botão Xbox no jogo
VIEW_MENU = 0x30  # os dois botõezinhos do meio juntos valem o botão Xbox (manete que não tem ele)


class Estado(ctypes.Structure):
    _fields_ = [("pacote", ctypes.c_uint32), ("botoes", ctypes.c_uint16), ("lt", ctypes.c_ubyte), ("rt", ctypes.c_ubyte),
                ("lx", ctypes.c_short), ("ly", ctypes.c_short), ("rx", ctypes.c_short), ("ry", ctypes.c_short),
                ("sobra", ctypes.c_uint32)]  # a versão com o botão Xbox escreve 4 bytes a mais


def junta(botoes, lx, ly):
    """O analógico esquerdo vale o direcional: o eixo que está mais inclinado, passando da metade."""
    if max(abs(lx), abs(ly)) > 18000:
        lado = ("dir" if lx > 0 else "esq") if abs(lx) > abs(ly) else ("cima" if ly > 0 else "baixo")
        botoes |= BOTOES[lado]
    if botoes & VIEW_MENU == VIEW_MENU:
        botoes = botoes & ~VIEW_MENU | BOTOES["guia"]
    return botoes


class Leitor:
    """Transforma o estado dos botões em avisos (nome, apertou). Direções repetem enquanto seguradas."""

    def __init__(self):
        self.antes, self.quando, self.guia = 0, {}, None

    def passo(self, botoes, agora, jogo=False):
        saida = []
        for nome, bit in BOTOES.items():
            tem, tinha = botoes & bit, self.antes & bit
            if nome == "guia":
                if tem and not tinha:
                    self.guia = agora
                if not tem:
                    self.guia = None
                if self.guia is not None and agora - self.guia >= (SEGURA if jogo else 0):
                    saida.append(("guia", True))
                    self.guia = None  # uma vez por aperto
            elif nome in LADOS:
                if tem and not tinha:
                    self.quando[nome] = agora + ESPERA
                    saida.append((nome, True))
                elif tem and agora >= self.quando.get(nome, 0):
                    self.quando[nome] = agora + REPETE
                    saida.append((nome, True))
            elif bool(tem) != bool(tinha):
                saida.append((nome, bool(tem)))
        self.antes = botoes
        return saida


def inclina(x, y):
    """Quanto o analógico pede, de -1 a 1 em cada eixo: folga no meio e curva, pra ser preciso devagar e rápido no fim."""
    x, y = x / 32768, y / 32768
    forca = min(1, (x * x + y * y) ** .5)
    if forca < .2:
        return 0, 0
    v = ((forca - .2) / .8) ** 1.5 / forca
    return x * v, y * v


class _Tip(IUnknown):
    _iid_ = GUID("{37c994e7-432b-4834-a2f7-dce1f13b834b}")
    _methods_ = [COMMETHOD([], HRESULT, "Toggle", (["in"], wintypes.HWND, "janela"))]


class _Painel(IUnknown):
    _iid_ = GUID("{5752238B-24F0-495A-82F1-2FD593056796}")
    _methods_ = [COMMETHOD([], HRESULT, n) for n in ("Advise", "AdviseWithHWND", "Unadvise")] + [
        COMMETHOD([], HRESULT, "Location", (["out"], ctypes.POINTER(wintypes.RECT), "onde"))]


class Teclado:
    """O teclado na tela do Windows (o do tablet)."""

    def abre_fecha(self):
        try:
            tip = comtypes.client.CreateObject(GUID("{4ce576fa-83dc-4F88-951c-9d0782b4e376}"), interface=_Tip)
            tip.Toggle(ctypes.windll.user32.GetDesktopWindow())
        except OSError as e:
            print(f"[manete] teclado na tela: {e!r}")

    def aberto(self):
        try:
            r = comtypes.client.CreateObject(GUID("{D5120AA3-46BA-44C5-822D-CA8092C1FC72}"), interface=_Painel).Location()
            return r.bottom > r.top
        except OSError:
            return False


class Mouse:
    """A manete num programa comum: analógico esquerdo move, direito rola, A clica (segurar arrasta), X botão direito,
    B volta (com o teclado na tela, apaga), Y teclado na tela, direcional = setas, menu = Enter, LB = Esc."""
    VELOCIDADE, RODA = 1500, 2600  # px e unidades da rodinha (120 = um dente) por segundo, com o analógico no fim
    TECLAS = {"cima": 0x26, "baixo": 0x28, "esq": 0x25, "dir": 0x27, "lb": 0x1B}

    def __init__(self, evento=None, tecla=None, teclado=None):
        u = ctypes.WinDLL("user32")
        self.evento = evento or (lambda tipo, x=0, y=0, dado=0: u.mouse_event(tipo, x, y, dado, 0))
        self.tecla = tecla or (lambda vk: (u.keybd_event(vk, 0, 0, 0), u.keybd_event(vk, 0, 2, 0)))
        self.teclado = teclado or Teclado()
        self.ligado, self.preso, self.resto = True, False, [0, 0, 0, 0]

    def _inteiro(self, i, v):  # guarda a sobra: devagar também anda
        self.resto[i] += v
        n = int(self.resto[i])
        self.resto[i] -= n
        return n

    def move(self, lx, ly, rx, ry, dt):
        if not self.ligado:
            return
        (x, y), (h, v) = inclina(lx, ly), inclina(rx, ry)
        dx, dy = self._inteiro(0, x * self.VELOCIDADE * dt), self._inteiro(1, -y * self.VELOCIDADE * dt)
        if dx or dy:
            self.evento(0x1, dx, dy)
        if roda := self._inteiro(2, v * self.RODA * dt):
            self.evento(0x800, 0, 0, roda)
        if roda := self._inteiro(3, h * self.RODA * dt):
            self.evento(0x1000, 0, 0, roda)

    def botao(self, nome, desce, guia=False):
        """`guia`: ☰ e ⧉ juntos valem o botão Xbox, então soltar o ☰ ali não é Enter."""
        if nome == "a":
            if desce and self.ligado:
                self.evento(0x2)
                self.preso = True
            elif not desce:
                self.solta()
        elif not self.ligado:
            return
        elif nome == "start" and not desce and not guia:
            self.tecla(0x0D)
        elif not desce:
            return
        elif nome == "x":
            self.evento(0x8)
            self.evento(0x10)
        elif nome == "y":
            self.teclado.abre_fecha()
        elif nome == "b":
            self.tecla(0x08 if self.teclado.aberto() else 0xA6)  # apagar ou "voltar" do navegador
        elif nome in self.TECLAS:
            self.tecla(self.TECLAS[nome])

    def alterna(self):
        self.solta()
        self.ligado = not self.ligado

    def solta(self):
        """Nunca deixa o botão do mouse preso (trocou de janela com o A apertado)."""
        if self.preso:
            self.preso = False
            self.evento(0x4)


def _rodar(frente, avisa, mudou):
    try:
        x = ctypes.WinDLL("xinput1_4")
        le = x[100]  # XInputGetStateEx, sem nome: a única que conta o botão Xbox
    except (OSError, AttributeError) as e:
        print(f"[manete] sem XInput: {e!r}")
        return
    comtypes.CoInitializeEx(comtypes.COINIT_MULTITHREADED)
    leitor, mouse, ligadas, procura, olha, onde, antes = Leitor(), Mouse(), [], 0, 0, None, time.monotonic()
    while True:
        agora = time.monotonic()
        if agora >= procura:  # perguntar por manete desligada é lento: de 3 em 3 s
            procura = agora + 3
            ligadas = [i for i in range(4) if le(i, ctypes.byref(Estado())) == 0]
        if agora >= olha:
            olha = agora + 0.2
            nova = frente()  # "mesa", "jogo" ou "" (qualquer outro programa: vira mouse)
            if nova != onde:
                onde = nova
                mouse.solta()
                mudou()
        if not ligadas:
            time.sleep(1)
            continue
        botoes, eixos = 0, (0, 0, 0, 0)
        for i in ligadas:  # todas juntas: a mesma manete às vezes aparece duas vezes (de verdade e emulada)
            e = Estado()
            if le(i, ctypes.byref(e)) == 0:
                # como mouse o analógico não é direcional
                botoes |= junta(e.botoes, *((0, 0) if onde == "" and mouse.ligado else (e.lx, e.ly)))
                eixos = max(eixos, (e.lx, e.ly, e.rx, e.ry), key=lambda v: sum(map(abs, v)))
        dt, antes = min(.1, agora - antes), agora
        for nome, desce in leitor.passo(botoes, agora, onde == "jogo"):
            if onde == "mesa" or nome == "guia" or not desce:
                avisa(nome, desce)
            if onde == "":
                if desce and nome in ("l3", "r3") and botoes & 0xC0 == 0xC0:
                    mouse.alterna()  # os dois analógicos apertados: desliga o mouse (jogo em janela) e liga de novo
                elif nome == "rb" and desce and mouse.ligado:
                    avisa("rb", True)  # a lista de janelas abertas
                else:
                    mouse.botao(nome, desce, bool(botoes & BOTOES["guia"]))
        if onde == "":
            mouse.move(*eixos, dt)
        time.sleep(0.05 if onde == "jogo" else 0.016 if onde == "mesa" else 0.01 if any(abs(v) > 6000 for v in eixos) else 0.03)


def ligar(frente, avisa, mudou):
    threading.Thread(target=_rodar, args=(frente, avisa, mudou), daemon=True, name="manete").start()
