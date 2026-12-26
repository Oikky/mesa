import menu
import tecla


def test_so_a_tecla_windows_sozinha_abre():
    w = tecla.Win()
    assert w.tecla(0x5B, True) is False
    assert w.tecla(0x5B, True) is False  # repetição segurando
    assert w.tecla(0x5B, False) is True
    w.tecla(0x5B, True)
    w.tecla(ord("E"), True)  # Win+E é do Windows
    w.tecla(ord("E"), False)
    assert w.tecla(0x5B, False) is False
    assert w.tecla(0x5C, False) is False  # soltar sem ter apertado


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
