import numpy as np

import rta

t = np.arange(rta.BLOCK) / rta.RATE


def tone(freq, amp=0.5):
    return np.stack([amp * np.sin(2 * np.pi * freq * t)] * 2, axis=1)


def test_periodo_da_placa_e_perguntado_uma_vez():
    class Gravador:
        vezes = 0

        @property
        def deviceperiod(self):
            Gravador.vezes += 1
            return .01, .003

    rec = rta.calmo(Gravador())
    assert [rec.deviceperiod for _ in range(50)][-1] == (.01, .02)
    assert Gravador.vezes == 1


def test_silencio_zera():
    assert rta.levels(np.zeros((rta.BLOCK, 2))) == [0, 0, 0]


def test_cada_banda_acende_so_a_sua():
    g, m, a = rta.levels(tone(80)), rta.levels(tone(1000)), rta.levels(tone(8000))
    assert g[0] > 0.8 and g[1] < 0.3 and g[2] < 0.3
    assert m[1] > 0.8 and m[0] < 0.3 and m[2] < 0.3
    assert a[2] > 0.8 and a[0] < 0.3 and a[1] < 0.3


def test_mais_baixo_mostra_menos():
    assert rta.levels(tone(1000, 0.01))[1] < rta.levels(tone(1000, 0.5))[1]


def test_bloco_curto_e_mono():
    assert len(rta.levels(np.zeros(1500))) == 3
