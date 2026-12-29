"""Luzes do fundo das telas do PC (web/desk/luz.js): por onde andam e quanto brilham.

A posição (`f`, voltas dadas) é contada aqui e as três telas só acompanham: por isso a luz que sai de uma entra na
outra no lugar certo. Elas acompanham o clima da música: cada trecho é comparado com o resto dela mesma (estrofe
mais lenta, refrão mais solto), e pulsam no grave. Sem som, só passeiam.
"""
import math

CALMA, FESTA = 1 / 320, 1 / 110  # voltas por segundo: atravessar as três telas leva 320 s no calmo e 110 s no auge


def forca(pico):
    """Pico (0 a 1) em dB, de -48 a 0, virando 0 a 1."""
    return min(1.0, max(0.0, 1 + 20 * math.log10(pico) / 48)) if pico > 0 else 0.0


class Luz:
    def __init__(self):
        self.f = self.nivel = self.energia = self.media = 0.0

    @property
    def v(self):
        return CALMA + (FESTA - CALMA) * self.nivel

    def anda(self, dt, pico, pulso=0.0):
        """O nível leva uns 4 s pra acompanhar o som: a luz acelera e freia, nunca dá tranco."""
        self.energia += (.6 * forca(pico) + .4 * min(1.0, pulso) - self.energia) * (1 - math.exp(-dt / 1.5))
        e = self.energia
        # a média dos últimos 25 s é "o resto da música"; vindo do silêncio, ela já começa perto do som
        self.media = max(.6 * e, self.media + (e - self.media) * (1 - math.exp(-dt / 25)))
        alvo = min(1.0, max(0.0, .4 + (e - self.media) * 2.4)) if e > .03 else 0.0
        self.nivel += (alvo - self.nivel) * (1 - math.exp(-dt / 4))
        self.f = (self.f + self.v * dt) % 1000
