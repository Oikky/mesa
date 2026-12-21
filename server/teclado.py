"""A música no teclado Redragon Fizz K617 RGB (USB 258a:0049).

Protocolo por tecla "Sinodragon" (github.com/MrSchrodingers/fizz-rgb e EvanSunde/Sinodragon): um
feature report de 382 bytes. É transmitido, não grava na memória do teclado. Protocolo não oficial:
se o teclado travar, abrir o programa da Redragon e usar "restore".
Só liga se existir config/teclado.on (o mesmo VID/PID aparece em outros teclados).

Dois modos (o botão na capa do widget do PC troca): "cor" (padrão), o teclado todo na cor forte do
fundo pulsando na batida (o que conta é o EQ, teclado_eq.py), e "capa", a capa desenhada tecla por tecla, respirando.
"""
import ctypes
import io
import math
import threading
import time
from ctypes import wintypes as w

import numpy as np
import psutil
from PIL import Image, ImageChops, ImageEnhance, ImageOps

import teclado_eq as eq
from roda import Roda
from rta import RATE, Rta
from tom import Tom, limpa_bateria

TAM = 382
CABECALHO = bytes([0x08, 0x0A, 0x7A, 0x01])
LEDS = 96                  # matriz 16 colunas x 6 linhas, por coluna
COR_PADRAO = (196, 83, 47)  # sem capa ainda: a mesma de web/desk/fundo.js
CINZA = (185, 188, 192)     # capa sem cor, como na tela
PARADO = 0.5               # pausado: parado, com metade do brilho
SATURA = 1.4               # cor mais viva: nas teclas pretas as claras pareciam todas brancas
GAMA = 2.2                 # o LED é linear: sem isso o escuro da capa acende e o desenho some
PASSOS, PASSO = 16, 0.05   # pulso: 20 quadros/s no máximo (30 engasga a digitação)
PASSO_CAPA = 0.1           # respiração do desenho: 10 quadros/s
PISO = 0.04  # brilho (do LED) entre as batidas
LEITURA = 480              # amostras por leitura do som (10 ms)
MINIMO = 0.035             # s entre envios, mesmo numa batida
SILENCIO = 0.02
BARRAS = np.geomspace(20, 20000, 73)  # espectro do painel do EQ
JANELA, FIM = 4096, 512    # janela longa separa 75 de 100 Hz; o pico perto do fim não atrasa a batida
MEDIA = 0.2  # s: memória do "só batida"; em meio segundo o contínuo já apagou
RESPIRO, FUNDO = 4.0, 0.6  # respiração: período (s) e brilho no ponto mais fraco
REENVIO = 5.0              # s: repõe a cor se o teclado foi religado
PROGRAMA = "keyboarddrv.exe"  # programa da Redragon: com ele aberto a Mesa não escreve

# O K617 ABNT2 por linha: (larguras em quartos de tecla, posição do LED de cada tecla na matriz).
# Posições conferidas no teclado pela câmera (13/12).
LINHAS = (
    ([4] * 13 + [8], (1, 7, 13, 19, 25, 31, 37, 43, 49, 55, 61, 67, 73, 79)),
    ([6] + [4] * 12 + [6], (2, 8, 14, 20, 26, 32, 38, 44, 50, 56, 62, 68, 74, 80)),
    ([7] + [4] * 12 + [5], (3, 9, 15, 21, 27, 33, 39, 45, 51, 57, 63, 69, 75, 81)),
    ([5] + [4] * 12 + [7], (4, 76, 10, 16, 22, 28, 34, 40, 46, 52, 58, 64, 70, 82)),
    ([5, 5, 5, 25, 5, 5, 5, 5], (5, 11, 17, 35, 53, 59, 77, 83)),
)
# posição do LED -> retângulo da tecla numa imagem de 60 x 20
TECLAS = {pos: (sum(larg[:i]), y * 4, sum(larg[:i + 1]), y * 4 + 4)
          for y, (larg, posicoes) in enumerate(LINHAS) for i, pos in enumerate(posicoes)}


def pacote(cores):
    """96 cores (r, g, b) -> os 382 bytes do report."""
    corpo = bytes(v for c in cores for v in c)
    return (CABECALHO + corpo).ljust(TAM, b"\0")


def sem_barras(img):
    """Tira as faixas lisas em volta (miniatura em pé ou deitada dentro do quadrado)."""
    liso = Image.new("RGB", img.size, img.getpixel((0, 0)))
    caixa = ImageChops.difference(img, liso).convert("L").point(lambda v: 255 if v > 24 else 0).getbbox()
    if not caixa:
        return img
    (w, h), (x0, y0, x1, y1) = img.size, caixa
    # barra de miniatura é igual dos dois lados; margem de um lado só faz parte da capa
    if abs(x0 - (w - x1)) > w * 0.03:
        x0, x1 = 0, w
    if abs(y0 - (h - y1)) > h * 0.03:
        y0, y1 = 0, h
    return img.crop((x0, y0, x1, y1))


def desenho(dados):
    """A capa inteira esticada no teclado: 96 cores achatadas (r, g, b, r, g, b...), ou None."""
    try:
        img = sem_barras(Image.open(io.BytesIO(dados)).convert("RGB")).resize((60, 20), Image.Resampling.BOX)
    except (OSError, ValueError):
        return None
    img = ImageOps.autocontrast(img, cutoff=1, preserve_tone=True)
    img = ImageEnhance.Color(img).enhance(SATURA)
    cores = [0] * (LEDS * 3)
    for pos, caixa in TECLAS.items():
        px = img.crop(caixa).resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
        cores[pos * 3:pos * 3 + 3] = [round(255 * (v / 255) ** GAMA) for v in px]
    return tuple(cores)


def cor_da_capa(dados, anterior):
    """Cor forte da capa, pesada pela saturação: a mesma conta de corDaCapa em web/desk/fundo.js."""
    try:
        img = Image.open(io.BytesIO(dados)).convert("RGB").resize((24, 24))
    except (OSError, ValueError):
        return anterior
    b = img.tobytes()
    soma, pesos = [0.0, 0.0, 0.0], 0.0
    for px in zip(b[0::3], b[1::3], b[2::3], strict=True):
        p = ((max(px) - min(px)) / 255) ** 2
        pesos += p
        for i in range(3):
            soma[i] += px[i] * p
    return tuple(round(s / pesos) for s in soma) if pesos > 0.05 else CINZA


def cor_led(cor):
    """Cor da tela -> LED: mesmo tom (desfaz a gama) e brilho cheio."""
    v = [(c / 255) ** GAMA for c in cor]
    m = max(v) or 1
    return tuple(255 * x / m for x in v)


def altura(db):
    """dBFS -> 0 a 1 no gráfico do painel."""
    return round(float(min(1, max(0, (db + 70) / 64))), 3)


class Graves:
    """Bloco de áudio -> força da batida de 0 a 1, pelo EQ. O ganho se ajusta sozinho ao volume."""

    def __init__(self, bandas=eq.PADRAO, disparo=0.0):
        self.som = np.zeros(JANELA)
        self.pico = SILENCIO
        self.freqs = np.fft.rfftfreq(JANELA, 1 / RATE)
        # sobe devagar e desce rápido: o som que acabou de chegar já pesa
        self.janela = np.concatenate((np.hanning(2 * (JANELA - FIM))[:JANELA - FIM], np.hanning(2 * FIM)[FIM:]))
        self.largura = JANELA * (self.janela ** 2).sum() / self.janela.sum() ** 2
        # a barra mais estreita que um passo da FFT pega o passo mais próximo
        a = np.minimum(np.searchsorted(self.freqs, BARRAS[:-1]), len(self.freqs) - 2)
        self.barras = list(zip(a, np.maximum(a + 1, np.searchsorted(self.freqs, BARRAS[1:])), strict=True))
        self.espectro = None  # painel do EQ aberto: função que recebe as barras
        self.leituras = 0
        self.linhas = eq.limpa_linhas(None)  # mínimo e máximo presos pelo painel (dBFS)
        self.extra = eq.limpa_extra({})
        self.media = 0.0  # média recente do som, pro "só batida"
        self.linha, self.lento = 0.0, 0.0  # as duas linhas "ouvindo agora": batida e base
        self.ajusta(bandas, disparo)

    def ajusta(self, bandas, disparo):
        vivas = [(i, b, eq.regiao(b, self.freqs)) for i, b in enumerate(bandas)
                 if b["on"] and b["dyn"] and b["tipo"] in eq.COM_GANHO]
        moveis = {i for i, _, _ in vivas}
        self.bandas = bandas
        g = eq.ganho([b for i, b in enumerate(bandas) if i not in moveis], self.freqs)
        g[self.freqs < 20] = 0
        # referência do ganho automático: o que passa pelo EQ (até -12 dB). Atenuado fica mais fraco, reforçado, mais forte
        passa = g * eq.ganho([b for _, b, _ in vivas], self.freqs) > 0.25
        self.curva = (g, passa, disparo, vivas, {})  # o último guarda o quanto cada ponto está agindo

    def _adapta(self, amp):
        """Ganho desta leitura: os pontos adaptativos andam conforme a força na região deles."""
        g, passa, disparo, vivas, agindo = self.curva
        agora = []
        for i, b, onde in vivas:
            nivel = 10 * np.log10((amp[onde] ** 2).sum() / self.largura + 1e-12)
            agindo[i] = max(min(1.0, max(0.0, (nivel - b["lim"]) / eq.JOELHO)), agindo.get(i, 0) * 0.85)  # solta devagar
            ganho = b["g"] + b["dyn"] * agindo[i]
            g = g * eq.ganho([{**b, "g": ganho}], self.freqs)
            agora.append([i, round(float(ganho), 1), round(float(nivel))])
        return g, passa, disparo, agora

    def __call__(self, bloco):
        mono = bloco.mean(axis=1) if bloco.ndim > 1 else bloco
        self.som = np.concatenate((self.som, mono))[-JANELA:]
        amp = np.abs(np.fft.rfft(self.som * self.janela)) * 2 / self.janela.sum()
        g, passa, disparo, vivo = self._adapta(amp)
        ver = self.espectro
        self.leituras += 1
        # a soma dos quadrados de um seno vale a largura da janela x amplitude²
        filtrado, referencia = (float(np.sqrt((x ** 2).sum() / self.largura)) for x in (amp * g, amp[passa]))
        self.pico = max(referencia, self.pico * 0.99 ** (len(mono) / 2048), SILENCIO)
        preso = {k: None if v is None else 10 ** (v / 20) for k, v in self.linhas.items()}
        maximo = preso["max"] or self.pico  # automático: acompanha o volume
        comeca = preso["min"] if preso["min"] is not None else maximo * math.sqrt(disparo)
        corte = min(0.98, (comeca / maximo) ** 2)
        # teto da base: em dB, entre a linha do mínimo e a do máximo (como aparece no gráfico)
        piso = comeca if preso["min"] is not None else maximo * math.sqrt(max(disparo, 0.05))
        teto = min(maximo, piso * (maximo / piso) ** self.extra["teto"])
        # "só batida": tira a média dos últimos instantes, sobra o que subiu de repente (grave segurado some)
        sobra = max(0.0, filtrado - self.extra["so"] * self.media)
        self.media += (filtrado - self.media) * (1 - math.exp(-len(mono) / RATE / MEDIA))
        # a linha sobe na hora e desce no ritmo da luz (a luz vai com o quadrado do som, daí a metade)
        self.linha = max(sobra, self.linha * 0.5 ** (len(mono) / RATE * 1000 / self.extra["queda"] / 2))
        # a base: sobe e desce devagar, então pega o contínuo e quase não sente a batida
        self.lento += (filtrado - self.lento) * (1 - math.exp(-len(mono) / RATE * 1000 / self.extra["lenta"]))
        if ver and self.leituras % 8 == 0:  # ~12 quadros/s: mais que isso trava o mouse na tela
            db = [20 * np.log10(amp[a:b].max() + 1e-9) for a, b in self.barras]
            # linhas do painel, na mesma escala das barras: o que o teclado ouve, onde começa a acender e onde é o máximo
            linhas = [self.linha, piso, maximo, min(self.lento, teto), teto]
            agora = {i: ganho for i, ganho, _ in vivo}  # a curva como está neste instante, com os adaptativos agindo
            curva = agora and eq.curva_db([{**b, "g": agora[i]} if i in agora else b for i, b in enumerate(self.bandas)])
            ver({"b": [altura(d) for d in db], "vivo": vivo, "curva": curva or None,
                 "linhas": [altura(20 * math.log10(v + 1e-9)) for v in linhas]})
        forca = min(1.0, (sobra / maximo) ** 2)
        # a base não passa pelo mínimo (é o piso) e não vai ao quadrado: uma batida forte não a apaga
        base = self.extra["base"] * min(self.lento, teto) / maximo
        batida = min(1.0, self.extra["forca"] * max(0.0, forca - corte) / (1 - corte))
        return base + (1 - base) * batida  # a batida sempre soma por cima


def respiro(t, quanto):
    """Brilho no instante t: oscila entre 1 e FUNDO; quanto=0 (pausado) fica em 1."""
    return 1 - quanto * (1 - FUNDO) * (1 - math.cos(t * 2 * math.pi / RESPIRO)) / 2


def quadro(cores, brilho):
    """Cores achatadas -> as 96 cores (r, g, b) com o brilho aplicado."""
    return [tuple(round(v * brilho) for v in cores[i:i + 3]) for i in range(0, LEDS * 3, 3)]


class _Guid(ctypes.Structure):
    _fields_ = [("a", w.DWORD), ("b", w.WORD), ("c", w.WORD), ("d", ctypes.c_ubyte * 8)]


class _Interface(ctypes.Structure):
    _fields_ = [("cb", w.DWORD), ("guid", _Guid), ("flags", w.DWORD), ("res", ctypes.c_void_p)]


def abrir():
    """Handle da coleção HID do K617 que aceita o report de 382 bytes, ou None."""
    hid, sa = ctypes.WinDLL("hid"), ctypes.WinDLL("setupapi")
    k = ctypes.WinDLL("kernel32")
    sa.SetupDiGetClassDevsW.restype = k.CreateFileW.restype = ctypes.c_void_p
    guid = _Guid()
    hid.HidD_GetHidGuid(ctypes.byref(guid))
    info = ctypes.c_void_p(sa.SetupDiGetClassDevsW(ctypes.byref(guid), None, None, 0x12))
    try:
        i = 0
        while True:
            it = _Interface(cb=ctypes.sizeof(_Interface))
            if not sa.SetupDiEnumDeviceInterfaces(info, None, ctypes.byref(guid), i, ctypes.byref(it)):
                return None
            i += 1
            buf = ctypes.create_string_buffer(1024)
            ctypes.cast(buf, ctypes.POINTER(w.DWORD))[0] = 8 if ctypes.sizeof(ctypes.c_void_p) == 8 else 6
            if not sa.SetupDiGetDeviceInterfaceDetailW(info, ctypes.byref(it), buf, 1024, None, None):
                continue
            caminho = ctypes.wstring_at(ctypes.addressof(buf) + 4)
            if "vid_258a&pid_0049" not in caminho.lower():
                continue
            h = k.CreateFileW(caminho, 0xC0000000, 3, None, 3, 0, None)
            if h in (None, ctypes.c_void_p(-1).value):
                continue
            prep, caps = ctypes.c_void_p(), (w.USHORT * 32)()
            if hid.HidD_GetPreparsedData(ctypes.c_void_p(h), ctypes.byref(prep)):
                hid.HidP_GetCaps(prep, caps)
                hid.HidD_FreePreparsedData(prep)
                if caps[4] == TAM:  # tamanho do feature report
                    return h
            k.CloseHandle(ctypes.c_void_p(h))
    finally:
        sa.SetupDiDestroyDeviceInfoList(info)


def escrever(handle, dados):
    return bool(ctypes.WinDLL("hid").HidD_SetFeature(ctypes.c_void_p(handle), dados, len(dados)))


def fechar(handle):
    ctypes.WinDLL("kernel32").CloseHandle(ctypes.c_void_p(handle))


class Teclado:
    def __init__(self, arquivo=None, on_espectro=None, on_roda=None):
        self.arquivo = arquivo  # config/teclado.on: existir liga; "capa" dentro = modo desenho
        self.capa = bool(arquivo and arquivo.exists() and arquivo.read_text().strip() == "capa")
        self.cor, self.desenho = COR_PADRAO, COR_PADRAO * LEDS
        self.tocando = None  # None = ainda não chegou nada: não mexer no teclado
        self.alvo = None
        self.pulso = 0.0
        self.ouvintes = set()  # quem segue o mesmo pulso de fora (o quarto da Noru)
        self.ligado = False
        self.apo_ok = True
        self._capa = None
        self._acorda = threading.Event()
        self._batida = threading.Event()
        self.on_espectro = on_espectro
        self.roda = on_roda and Roda(on_roda)
        self.arquivo_eq = arquivo and arquivo.with_name("teclado_eq.json")
        self.bandas, self.disparo, self.linhas, self.extra = (
            eq.carrega(self.arquivo_eq) if arquivo else
            ([dict(b) for b in eq.PADRAO], 0.0, eq.limpa_linhas(None), eq.limpa_extra({})))
        self.arquivo_presets = arquivo and arquivo.with_name("teclado_presets.json")
        self.presets = eq.carrega_presets(self.arquivo_presets) if arquivo else []
        self.vendo, self.ouvir = set(), None  # quem está com o painel aberto; o que está sendo ouvido
        self.tom, self.tons = Tom(), []  # tom de teste (frequências ligadas)
        self._graves = Graves(self.bandas, self.disparo)
        self._graves.linhas, self._graves.extra = self.linhas, self.extra
        self._som = Rta(self.batida, calc=self._graves, zero=0.0, bloco=LEITURA)

    def media(self, estado, capas):
        """Recebe o "tocando agora" (media.py). Sem capa, fica a cor anterior, como no fundo."""
        url = estado.get("art") or ""
        chave = url.rsplit("/", 1)[-1]
        if chave != self._capa and chave in capas:
            self._capa = chave
            self.cor = cor_da_capa(capas[chave][0], self.cor)
            self.desenho = desenho(capas[chave][0]) or self.desenho
        self.tocando = bool(estado.get("playing"))
        self._mira()

    def modo(self, capa):
        """Botão do widget: True desenha a capa, False volta pra cor que pulsa."""
        self.capa = bool(capa)
        if self.arquivo and self.ligado:
            self.arquivo.write_text("capa" if self.capa else "cor")
        self._mira()

    def estado(self):
        return {"on": self.ligado, "capa": self.capa}

    def grave(self):
        """Força do pulso agora (0 a 1); 0 com o pulso parado (desligado, sem música ou desenhando a capa)."""
        return self.pulso if self.ligado and self.tocando and not self.capa else 0.0

    def seguir(self, quem, on):
        """O quarto da Noru pisca com o mesmo pulso, mesmo com o teclado desligado ou desenhando a capa."""
        (self.ouvintes.add if on else self.ouvintes.discard)(quem)
        self._mira()

    def pulso_agora(self):
        return self.pulso if self.tocando else 0.0

    def painel(self, msg, quem):
        """Mensagem do painel do EQ -> estado novo (curva inclusa)."""
        if "abrir" in msg:
            (self.vendo.add if msg["abrir"] else self.vendo.discard)(quem)
        if msg.get("padrao"):
            msg = {**msg, "bandas": [dict(b) for b in eq.PADRAO], "disparo": 0, "linhas": None, **eq.limpa_extra({}), "ouvir": None}
        usar, apagar = msg.get("usar"), msg.get("apagar")
        if type(usar) is int and 0 <= usar < len(self.presets):
            p = self.presets[usar]
            msg = {**msg, "bandas": p["bandas"], "disparo": p["disparo"], "linhas": p["linhas"], **{k: p[k] for k in eq.EXTRA}, "ouvir": None}
        if "bandas" in msg:
            self.bandas = eq.limpa(msg["bandas"])
        if isinstance(msg.get("disparo"), (int, float)):
            self.disparo = min(0.8, max(0.0, float(msg["disparo"])))
        if "linhas" in msg:
            self.linhas = self._graves.linhas = eq.limpa_linhas(msg["linhas"])
        if any(k in msg for k in eq.EXTRA):
            self.extra = self._graves.extra = eq.limpa_extra(msg, self.extra)
        if any(k in msg for k in ("bandas", "disparo", "linhas", *eq.EXTRA)):
            self._graves.ajusta(self.bandas, self.disparo)
            if self.arquivo_eq:
                eq.salva(self.arquivo_eq, self.bandas, self.disparo, self.linhas, self.extra)
        atual = {"bandas": self.bandas, "disparo": self.disparo, "linhas": self.linhas, **self.extra}
        if msg.get("salvar") and len(self.presets) < eq.MAX_PRESETS and self._preset(atual) is None:
            n = 1
            while any(p["nome"] == f"Preset {n}" for p in self.presets):
                n += 1
            self.presets.append({"nome": f"Preset {n}", **atual, "bandas": [dict(b) for b in self.bandas]})
        if type(apagar) is int and 0 <= apagar < len(self.presets):
            del self.presets[apagar]
        if self.arquivo_presets and (msg.get("salvar") or type(apagar) is int):
            eq.salva_presets(self.arquivo_presets, self.presets)
        if isinstance(msg.get("vol"), (int, float)):
            self.tom.volume = min(1.0, max(0.0, float(msg["vol"])))
        if "bateria" in msg:
            self.tom.bateria = limpa_bateria(msg["bateria"], self.tom.bateria)
        if isinstance(msg.get("tons"), list):
            self._toca([min(20000, max(20, round(f))) for f in msg["tons"][:12] if isinstance(f, (int, float))])
        if "ouvir" in msg:
            self.ouvir = msg["ouvir"] if msg["ouvir"] == "tudo" or type(msg["ouvir"]) is int else None
            self._apo()
        elif "bandas" in msg and self.ouvir is not None:
            self._apo()
        self._vendo()
        return {"bandas": self.bandas, "disparo": self.disparo, "ouvir": self.ouvir, "apo": self.apo_ok,
                "tons": self.tons, "vol": self.tom.volume, "presas": self.linhas, "bateria": self.tom.bateria,
                "presets": [p["nome"] for p in self.presets],
                "preset": self._preset({"bandas": self.bandas, "disparo": self.disparo, "linhas": self.linhas, **self.extra}),
                **self.extra,
                "curva": eq.curva_db(self.bandas),
                "curva_max": eq.curva_db([{**b, "g": b["g"] + b["dyn"]} if b["tipo"] in eq.COM_GANHO else b
                                          for b in self.bandas])}

    def _preset(self, atual):
        """Índice do preset igual ao ajuste atual, ou None."""
        return next((i for i, p in enumerate(self.presets) if all(p[k] == v for k, v in atual.items())), None)

    def sair(self, quem):
        """Painel fechou ou a tela desconectou: ninguém ouvindo, o som volta ao normal."""
        if quem in self.vendo:
            self.vendo.discard(quem)
            self._vendo()

    def _toca(self, freqs):
        self.tons = sorted(set(freqs))
        if self.ligado:  # desligado (testes) não sai som
            self.tom.tocar(self.tons)

    def _vendo(self):
        if not self.vendo and self.tons:
            self._toca([])
        if not self.vendo and self.ouvir is not None:
            self.ouvir = None
            self._apo()
        self._graves.espectro = self.on_espectro if self.vendo else None
        if self.roda and self.ligado:
            self.roda.ligar(bool(self.vendo))
        self._mira()

    def _apo(self):
        if self.ligado:  # sem isso um teste mexeria no som de verdade
            self.apo_ok = eq.escreve_apo(eq.filtros_apo(self.bandas, self.ouvir))

    def batida(self, forca):
        if forca > self.pulso + 0.15:  # batida chegando: manda já, sem esperar o próximo quadro
            self._batida.set()
        self.pulso = max(forca, self.pulso * 0.5 ** (LEITURA / RATE * 1000 / self.extra["queda"]))

    def _mira(self):
        self._som.want("noru", bool(self.ouvintes) and bool(self.tocando))
        if self.ligado:  # só captura o som enquanto a cor precisa pulsar
            self._som.want("teclado", bool(self.vendo) or bool(self.tocando) and not self.capa)
        if self.tocando is None and not self.tons:
            return
        anima = bool(self.tocando) or bool(self.tons)  # no tom de teste o teclado reage mesmo sem música
        base = self.desenho if self.capa else cor_led(self.cor) * LEDS
        nivel = 1 if anima else PARADO
        self.alvo = (*(v * nivel for v in base), int(anima))  # 96 cores + anima
        self._acorda.set()

    def start(self):
        self.ligado = True
        self._apo()  # limpa um "ouvir" que tenha ficado de uma queda
        self._mira()
        threading.Thread(target=self._run, daemon=True, name="teclado").start()

    def _run(self):
        handle = None
        de = para = atual = (0,) * (LEDS * 3 + 1)
        passo, olhou, redragon, avisou = PASSOS, 0.0, False, False
        enviado, quando = None, 0.0
        while True:
            if passo < PASSOS or atual[-1]:  # trocando ou respirando: um quadro a cada PASSO
                if self.capa:
                    time.sleep(PASSO_CAPA)
                else:
                    time.sleep(MINIMO)
                    self._batida.wait(PASSO - MINIMO)
                    self._batida.clear()
            else:
                self._acorda.wait(REENVIO)
            self._acorda.clear()
            alvo = self.alvo
            if alvo is None:
                continue
            if alvo != para:
                de, para, passo = atual, alvo, 0
            passo = min(passo + 1, PASSOS)
            atual = tuple(a + (b - a) * passo / PASSOS for a, b in zip(de, para, strict=True))
            try:
                if time.monotonic() - olhou > REENVIO:
                    olhou = time.monotonic()
                    redragon = any((p.info["name"] or "").lower() == PROGRAMA
                                   for p in psutil.process_iter(["name"]))
                if redragon:
                    time.sleep(REENVIO)
                    continue
                handle = handle or abrir()
                if not handle:
                    time.sleep(REENVIO)  # sem teclado: não fica procurando 20x por segundo
                    continue
                agora = time.monotonic()
                if self.capa:
                    brilho = respiro(agora, atual[-1])
                else:
                    brilho = 1 - atual[-1] * (1 - PISO) * (1 - self.pulso)
                dados = pacote(quadro(atual, brilho))
                if dados == enviado and agora - quando < REENVIO:
                    continue  # nada mudou: não ocupa o teclado
                if escrever(handle, dados):
                    enviado, quando = dados, agora
                else:
                    fechar(handle)  # desconectou: reabre na próxima
                    handle = None
            except Exception as e:
                if not avisou:
                    print("[teclado]", repr(e))
                    avisou = True
                time.sleep(REENVIO)
