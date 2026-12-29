import controles
import wifi


def test_radios_que_o_windows_respondeu():
    assert controles.le_radios('[{"k":"WiFi","on":true},{"k":"Bluetooth","on":false},{"k":"FM","on":true}]') == {"wifi": True, "bt": False}
    assert controles.le_radios("") == {}


def test_redes_uma_linha_por_nome_com_a_conectada_em_cima():
    r = lambda nome, sinal, perfil="", ligada=False: {"nome": nome, "sinal": sinal, "perfil": perfil, "ligada": ligada, "senha": True}  # noqa: E731
    linhas = wifi.arruma([r("Vizinho", 90), r("Casa", 40, "Casa"), r("Casa", 80), r("", 99), r("Trabalho", 60, "Trabalho", True)])
    assert [(x["nome"], x["perfil"]) for x in linhas] == [("Trabalho", "Trabalho"), ("Casa", "Casa"), ("Vizinho", "")]


def test_so_mexe_nos_radios_conhecidos():
    assert "'Bluetooth'" in controles.MUDA.format(controles.RADIOS["bt"], "Off")
    assert set(controles.RADIOS) == {"wifi", "bt"}
