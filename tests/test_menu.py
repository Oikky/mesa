import pytest

import menu
import tecla


def test_so_a_tecla_windows_sozinha_abre():
    w = tecla.Win()
    assert not w.tecla(0x5B, True)
    assert not w.tecla(0x5B, True, repetida=True)  # segurando
    assert w.tecla(0x5B, False) == "abre"
    w.tecla(0x5B, True)
    w.tecla(ord("E"), True)  # Win+E é do Windows
    w.tecla(ord("E"), False)
    assert not w.tecla(0x5B, False)
    assert not w.tecla(0x5C, False)  # soltar sem ter apertado


def test_win_com_o_mouse_ou_depois_do_win_l_nao_abre_o_iniciar():
    w = tecla.Win()
    w.tecla(0x5B, True)
    w.tecla(0x5B, True, repetida=True, mouse=True)  # Win segurado e a janela puxada com o mouse
    assert w.tecla(0x5B, False) == "nada"
    w.tecla(0x5B, True)
    w.tecla(ord("L"), True)  # a tela de bloqueio come os dois soltares
    w.tecla(0x5B, True)
    assert w.tecla(0x5B, False) == "abre"


def test_atalhos_de_janela():
    a = tecla.atalho
    assert [a(ord(c), True, False, False, False) for c in "DME"] == ["area", "min", None]
    assert a(ord("M"), True, False, False, True) == "desfaz"
    assert a(ord("D"), True, False, True, False) is None  # Win+Ctrl+D é área de trabalho nova
    assert a(0x28, True, False, False, False) == "desce"
    assert a(0x73, False, True, False, False) == "fecha"
    assert a(0x73, False, True, True, False) is None
    assert a(ord("D"), False, False, False, False) is None


def test_numero_da_barra():
    assert [tecla.numero(v) for v in (ord("1"), ord("9"), 0x61, 0x69, ord("0"), 0x60, ord("A"), 0x09)] == [1, 9, 1, 9, 0, 0, 0, 0]


def test_lista_sem_desinstaladores_e_fixar_alterna(tmp_path, monkeypatch):
    brutos = [{"Name": "Zed", "AppID": "z"}, {"Name": "Uninstall Zed", "AppID": "u"},
              {"Name": "Site", "AppID": "https://x"}, {"Name": "Abc", "AppID": "a"}]
    assert menu.filtra(brutos) == [{"id": "a", "nome": "Abc"}, {"id": "z", "nome": "Zed"}]
    monkeypatch.setattr(menu, "CONFIG", tmp_path / "apps.json")
    assert menu.fixos() == []
    menu.fixar("a")
    menu.fixar("z")
    menu.fixar("a")
    assert menu.fixos() == ["z"]


def test_alt_tab_segura_escolhe_e_nao_gruda():
    a, sim, TAB, ESC, LALT = tecla.AltTab(), lambda: True, 0x09, 0x1B, 0xA4
    assert a.tecla(TAB, True, False, sim) == (None, False)  # Tab comum passa
    assert a.tecla(TAB, True, True, lambda: False) == (None, False)  # num jogo, é do Windows
    assert a.tecla(TAB, True, True, sim) == ("tab", True)
    assert a.tecla(TAB, False, True, sim) == (None, True)
    assert a.tecla(TAB, True, True, lambda: False) == ("tab", True)  # já aberta, anda
    assert a.tecla(LALT, False, False, sim) == ("solta", False)
    assert a.tecla(LALT, False, False, sim) == (None, False)
    a.tecla(TAB, True, True, sim)
    assert a.tecla(ESC, True, True, sim) == ("cancela", True)
    assert a.tecla(ESC, False, True, sim) == (None, True)
    assert a.tecla(LALT, False, False, sim) == (None, False)  # cancelou: soltar não troca
    a.tecla(TAB, True, True, sim)  # o soltar do Alt se perdeu (Ctrl+Alt+Del): o Tab volta a ser do programa
    a.tecla(TAB, False, True, sim)
    assert a.tecla(TAB, True, False, sim) == (None, False)


def test_fixar_troca_de_uma_vez(tmp_path, monkeypatch):
    monkeypatch.setattr(menu, "CONFIG", tmp_path / "apps.json")
    menu.fixar("a")

    def corta(self, *a, **k):
        self.write_bytes(b"{")
        raise OSError("queda")
    monkeypatch.setattr(type(menu.CONFIG), "write_text", corta)
    with pytest.raises(OSError):
        menu.fixar("z")
    assert menu.fixos() == ["a"]
