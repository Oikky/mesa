import pytest

import manete
from manete import BOTOES as B


def test_direcao_repete_segurando_e_botao_avisa_apertar_e_soltar():
    m = manete.Leitor()
    assert m.passo(B["baixo"], 0) == [("baixo", True)]
    assert m.passo(B["baixo"], 0.2) == []
    assert m.passo(B["baixo"], 0.4) == [("baixo", True)]
    assert m.passo(B["baixo"], 0.45) == []
    assert m.passo(B["baixo"], 0.52) == [("baixo", True)]
    assert m.passo(B["a"], 1) == [("a", True)]
    assert m.passo(B["a"], 2) == []
    assert m.passo(0, 3) == [("a", False)]


def test_botao_xbox_na_hora_e_no_jogo_so_segurando():
    m = manete.Leitor()
    assert m.passo(B["guia"], 0) == [("guia", True)]
    assert m.passo(B["guia"], 5) == []
    m = manete.Leitor()
    assert m.passo(B["guia"], 0, jogo=True) == []
    assert m.passo(0, 0.3, jogo=True) == []
    assert m.passo(B["guia"], 1, jogo=True) == []
    assert m.passo(B["guia"], 1.8, jogo=True) == [("guia", True)]


def test_vira_mouse_num_programa():
    ev, teclas = [], []

    m = manete.Mouse(lambda *a: ev.append(a), teclas.append)
    m.move(3000, -3000, 0, 0, .01)  # analógico parado nunca é zero
    assert ev == []
    m.move(32767, 0, 0, 0, .01)
    assert ev == [(0x1, 14, 0)] or ev == [(0x1, 15, 0)]
    for _ in range(50):
        m.move(9500, 0, 0, 0, .01)  # devagar: a sobra vai somando
    assert len(ev) > 2
    ev.clear()
    m.botao("a", True)
    m.solta()  # trocou de janela segurando
    m.botao("a", False)
    assert ev == [(0x2,), (0x4,)]
    m.botao("b", True)
    m.botao("start", False, guia=True)
    m.botao("start", False)
    assert teclas == [0xA6, 0x0D]
    m.alterna()
    ev.clear()
    m.move(32767, 0, 0, 0, .1)
    m.botao("a", True)
    assert ev == []


def test_analogico_e_os_dois_do_meio():
    assert manete.junta(0, 30000, 9000) == B["dir"]
    assert manete.junta(0, -5000, -25000) == B["baixo"]
    assert manete.junta(0, 9000, 9000) == 0  # folga do analógico parado
    assert manete.junta(manete.VIEW_MENU, 0, 0) == B["guia"]
    assert manete.junta(B["start"], 0, 0) == B["start"]


def test_manete_que_some_segurando_o_a_solta_o_mouse(monkeypatch):
    ev, agora = [], [0]

    def le(i, ref):
        if i or agora[0] > 3:  # só a primeira, e só na primeira volta
            return 1167
        ref._obj.botoes = B["a"]
        return 0

    def relogio():
        agora[0] += 3  # cada volta já cai numa procura nova
        return agora[0]

    class Fim(Exception):
        pass

    def dorme(s):
        if s == 1:  # sem manete ligada
            raise Fim

    mouse = manete.Mouse(lambda *a: ev.append(a), lambda vk: None)
    monkeypatch.setattr(manete.ctypes, "WinDLL", lambda nome: {100: le})
    monkeypatch.setattr(manete, "Mouse", lambda: mouse)
    monkeypatch.setattr(manete.time, "monotonic", relogio)
    monkeypatch.setattr(manete.time, "sleep", dorme)
    agora[0] = -3
    with pytest.raises(Fim):
        manete._rodar(lambda: "", lambda *a: None, lambda: None)
    assert ev == [(0x2,), (0x4,)]
