"""Tom de teste do EQ do teclado: senoides contínuas na saída padrão, uma ou várias ao mesmo tempo.

Toca pelo soundcard (o mesmo do RTA), então o teclado escuta o tom como escutaria a música.
"""
import threading
import time

import numpy as np

RATE, BLOCO = 48000, 1024
PICO = 0.5  # volume 100% = metade da escala (somando todos os tons): senoide cheia é muito forte


PASSOS = 16  # um compasso de semicolcheias
PADRAO = "1000" * 4  # quatro batidas


def bateria_nova():
    return {"on": False, "bpm": 120, "dur": 150, "padroes": {}}


def limpa_bateria(d, atual):
    """O que veio do painel por cima do ajuste atual, dentro dos limites."""
    d = d if isinstance(d, dict) else {}
    out = dict(atual)
    if "on" in d:
        out["on"] = bool(d["on"])
    for k, lo, hi in (("bpm", 40, 240), ("dur", 30, 600)):
        if isinstance(d.get(k), (int, float)):
            out[k] = round(min(hi, max(lo, d[k])))
    if isinstance(d.get("padroes"), dict):
        out["padroes"] = {str(k): v for k, v in list(d["padroes"].items())[:24]
                          if isinstance(v, str) and len(v) == PASSOS and not v.strip("012")}
    return out


def envelope(padrao, pos, n, bpm, dur):
    """Volume (0 a 1) de cada amostra a partir de `pos`.

    "1" começa um toque; "2" (passo arrastado) segura o anterior. Toque sozinho dura `dur`; segurado, soa direto."""
    passo = RATE * 60 / bpm / 4
    toque, t = RATE * dur / 1000, np.arange(pos, pos + n)
    env = np.zeros(n)
    for k, marcado in enumerate(padrao):
        if marcado == "0" or (marcado == "2" and padrao[k - 1] != "0"):
            continue  # silêncio, ou meio de uma nota segurada
        passos = 1
        while passos < PASSOS and padrao[(k + passos) % PASSOS] == "2":
            passos += 1
        if passos == PASSOS:
            return np.ones(n)  # a linha toda arrastada: nunca para
        d = (t - k * passo) % (PASSOS * passo)  # há quanto tempo este passo tocou
        ataque = np.minimum(1, d / 144)  # 3 ms
        if passos == 1:
            nota = np.where(d < toque, (1 - d / toque) ** 2 * ataque, 0)
        else:
            nota = np.where(d < passos * passo, ataque * np.minimum(1, (passos * passo - d) / 480), 0)  # solta em 10 ms
        env = np.maximum(env, nota)
    return env


def sintetiza(estado, freqs, volume, n=BLOCO, bateria=None, pos=0):
    """Próximo bloco. estado: {freq: (fase, amplitude)}; a amplitude anda em rampa pra não estalar.

    Com a bateria ligada, cada frequência segue o próprio padrão em vez de soar direto."""
    out = np.zeros(n)
    alvo = volume * PICO / max(1, len(freqs))
    for f in set(freqs) | set(estado):
        fase, amp = estado.get(f, (0.0, 0.0))
        fim = alvo if f in freqs else 0.0
        passo = 2 * np.pi * f / RATE
        onda = np.sin(fase + passo * np.arange(n))
        if fim and bateria and bateria["on"]:
            out += fim * onda * envelope(bateria["padroes"].get(str(f), PADRAO), pos, n, bateria["bpm"], bateria["dur"])
            estado[f] = ((fase + passo * n) % (2 * np.pi), 0.0)
            continue
        out += np.linspace(amp, fim, n) * onda
        if fim:
            estado[f] = ((fase + passo * n) % (2 * np.pi), fim)
        else:
            estado.pop(f, None)
    return out


def escreve(saida, mono):
    """Põe exatamente estas amostras no buffer.

    Não usar saida.play(): no Windows ele libera o buffer inteiro livre mesmo com menos dados e abre
    buracos (o tom saía picotado).
    """
    from soundcard.mediafoundation import _ffi
    dados = np.repeat(mono.astype(np.float32)[:, None], 2, axis=1).tobytes()
    destino = saida._render_buffer(len(mono))
    _ffi.memmove(destino[0], dados, len(dados))
    saida._render_release(len(mono))


class Tom:
    def __init__(self):
        self.freqs, self.volume = [], 0.2
        self.bateria = bateria_nova()
        self._thread = None
        self._lock = threading.Lock()

    def tocar(self, freqs):
        with self._lock:
            self.freqs = list(freqs)
            if self.freqs and self._thread is None:
                self._thread = threading.Thread(target=self._run, daemon=True, name="tom")
                self._thread.start()

    def _run(self):
        estado, pos = {}, 0
        try:
            import soundcard as sc
            # folga de 200 ms: a Mesa ocupada não esvazia o buffer
            with sc.default_speaker().player(samplerate=RATE, channels=2, blocksize=RATE // 5) as saida:
                while True:
                    with self._lock:
                        if not self.freqs and not estado:
                            break
                    n = saida._render_available_frames()
                    if n < BLOCO // 2:
                        time.sleep(0.005)
                        continue
                    escreve(saida, sintetiza(estado, self.freqs, self.volume, n, self.bateria, pos))
                    pos += n
        except Exception as e:  # saída sumiu, driver reiniciou: para o tom, dá pra ligar de novo
            print(f"  tom: {e}")
            time.sleep(1)
        with self._lock:
            self._thread = None
