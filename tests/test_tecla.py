import tecla


def test_win_sozinho_e_com_outra_tecla():
    w = tecla.Win()
    assert not w.tecla(0x5B, True, ja=False) and w.tecla(0x5B, False)
    w.tecla(0x5B, True, ja=False)
    w.tecla(ord("E"), True)
    assert not w.tecla(0x5B, False)


def test_depois_do_win_l_o_primeiro_win_sozinho_ja_vale():
    w = tecla.Win()
    w.tecla(0x5B, True, ja=False)
    w.tecla(ord("L"), True)  # a tela de bloqueio come os dois "soltar"
    assert not w.tecla(0x5B, True, ja=False)
    assert w.tecla(0x5B, False)
