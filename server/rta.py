"""RTA de verdade: grave, médio e agudo do som que está saindo no PC.

Captura a saída padrão em loopback (WASAPI, pelo soundcard), faz a FFT de blocos de ~43 ms e manda
3 níveis de 0 a 1. Só roda enquanto algum tablet está na tela do Clock (pedido "rta" pelo WS).
"""
import threading
import time
import warnings

import numpy as np

RATE, BLOCK = 48000, 2048
BANDS = ((20, 250), (250, 4000), (4000, 16000))  # grave, médio, agudo
FULL_SCALE_DB = 10 * np.log10((BLOCK / 4) ** 2)  # seno no volume máximo (janela de Hann) = 0 dBFS
FLOOR_DB, TOP_DB = -50, -6  # dBFS que viram 0 e 1 na tela
FREQS = np.fft.rfftfreq(BLOCK, 1 / RATE)
WINDOW = np.hanning(BLOCK)


def levels(block):
    """Bloco de áudio (amostras x canais, ou mono) -> [grave, médio, agudo] de 0 a 1."""
    mono = block.mean(axis=1) if block.ndim > 1 else block
    mono = np.resize(mono, BLOCK)  # o soundcard às vezes devolve um bloco um pouco menor
    power = np.abs(np.fft.rfft(mono * WINDOW)) ** 2
    out = []
    for lo, hi in BANDS:
        dbfs = 10 * np.log10(power[(FREQS >= lo) & (FREQS < hi)].sum() + 1e-12) - FULL_SCALE_DB
        out.append(round(float(np.clip((dbfs - FLOOR_DB) / (TOP_DB - FLOOR_DB), 0, 1)), 2))
    return out


def calmo(rec):
    """O soundcard pergunta o período da placa ao serviço de áudio do Windows a cada espera: ~1000 vezes por segundo, que
    lá gastavam mais processador do que a Mesa inteira. Ele não muda: fica o lido agora. E a espera (um quarto do segundo
    número) vai de 0,75 a 5 ms: o som só chega de 10 em 10."""
    rec.__class__ = type("Calmo", (type(rec),), {"deviceperiod": (rec.deviceperiod[0], .02)})
    return rec


class Rta:
    def __init__(self, on_levels, calc=levels, zero=(0, 0, 0), bloco=BLOCK):
        self.bloco = bloco  # amostras por leitura: menor = menos atraso
        self.on_levels, self.calc, self.zero = on_levels, calc, zero  # o teclado usa outra conta (graves)
        self.wanted = set()  # quem está vendo (websockets dos tablets)
        self._thread = None
        self._lock = threading.Lock()

    def want(self, who, on):
        with self._lock:
            (self.wanted.add if on else self.wanted.discard)(who)
            if self.wanted and self._thread is None:
                self._thread = threading.Thread(target=self._run, daemon=True, name="rta")
                self._thread.start()

    def _run(self):
        try:
            import soundcard as sc
        except ImportError:
            print("  RTA: falta o pacote soundcard (rode o Atualizar.bat).")
            with self._lock:
                self._thread = None
            return
        warnings.filterwarnings("ignore", module="soundcard")  # "data discontinuity" quando nada toca
        while True:
            try:
                spk = sc.default_speaker()
                mic = sc.get_microphone(id=str(spk.id), include_loopback=True)
                with mic.recorder(samplerate=RATE, channels=2, blocksize=self.bloco // 2) as rec:
                    calmo(rec)
                    checked = time.monotonic()
                    while self.wanted:
                        self.on_levels(self.calc(rec.record(numframes=self.bloco)))
                        if time.monotonic() - checked > 3:  # trocou a saída padrão: captura a nova
                            checked = time.monotonic()
                            if sc.default_speaker().id != spk.id:
                                break
            except Exception as e:  # saída sumiu, driver reiniciou...: tenta de novo
                print(f"  RTA: {e}")
                time.sleep(2)
            with self._lock:
                if not self.wanted:
                    self._thread = None
                    break
        self.on_levels(list(self.zero) if isinstance(self.zero, tuple) else self.zero)
