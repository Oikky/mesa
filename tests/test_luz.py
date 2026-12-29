from luz import CALMA, FESTA, Luz


def toca(luz, segundos, pico, pulso=0.0):
    for _ in range(int(segundos * 10)):
        luz.anda(.1, pico, pulso)
    return luz.v


def test_sem_som_so_passeia():
    luz = Luz()
    luz.anda(10, 0)
    assert abs(luz.f - 10 * CALMA) < 1e-9


def test_sente_o_clima_da_musica_sem_tranco():
    luz = Luz()
    toca(luz, 60, .35, .2)
    estrofe = toca(luz, 20, .35, .2)
    antes = luz.v
    luz.anda(.1, .9, .8)
    assert abs(luz.v - antes) < (FESTA - CALMA) * .05  # um pico só mexe pouco
    refrao = toca(luz, 15, .9, .8)
    assert refrao > estrofe * 1.4
    assert toca(luz, 15, .35, .2) < refrao * .75  # acabou o refrão: acalma
    assert CALMA <= luz.v <= FESTA
    assert toca(luz, 40, 0) < CALMA * 1.05


