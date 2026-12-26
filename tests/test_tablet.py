import base64

import tablet

JPG = base64.b64encode(b"\xff\xd8foto").decode()
NADA = {"title": "", "playing": False}


def test_tablet_aparece_quando_o_pc_nao_toca():
    r = tablet.recebe({"title": "Faixa", "playing": True, "pos": 10, "dur": 100, "artKey": "a"}, 50)
    assert r == {"cmd": [], "falta": True}
    assert tablet.recebe({"title": "Faixa", "playing": True, "pos": 10, "dur": 100, "artKey": "a", "art": JPG}, 50)["falta"] is False
    d = tablet.escolhe(NADA, 52)
    assert (d["title"], d["position"]) == ("Faixa", 12)
    assert tablet.arte(d["art"].split("/")[-1]) == (b"\xff\xd8foto", "image/jpeg")
    pc = {"title": "Do PC", "playing": True}
    assert tablet.escolhe(pc, 52) is pc
    assert tablet.escolhe(NADA, 70) is NADA  # tablet sumiu


def test_botao_do_pc_chega_no_tablet():
    tablet.recebe({"title": "Faixa", "playing": False}, 100)
    assert tablet.escolhe(NADA, 100)["title"] == "Faixa"
    tablet.pedir("toggle")
    tablet.pedir("desligar")
    assert tablet.recebe({"title": "Faixa", "playing": False}, 101)["cmd"] == ["toggle"]
    pausado = {"title": "Do PC", "playing": False}
    assert tablet.escolhe(pausado, 101) is pausado


def test_lixo_nao_quebra():
    assert tablet.recebe([1], 200) == {"cmd": [], "falta": False}
    tablet.recebe({"title": "x", "pos": "a", "dur": float("nan"), "artKey": "b", "art": "!!"}, 200)
    assert tablet.escolhe(NADA, 200)["duration"] == 0
