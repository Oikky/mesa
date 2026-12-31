import json

import pytest

import desk


def test_so_o_proprio_pc():
    assert desk.is_local("127.0.0.1", "127.0.0.1:8070")
    assert desk.is_local("::1", "localhost:8070")
    assert not desk.is_local("192.168.0.9", "127.0.0.1:8070")
    assert not desk.is_local("127.0.0.1", "site-de-fora.com:8070")  # DNS rebinding
    assert not desk.is_local(None, None)



def test_padrao_cabe_e_nao_sobrepoe():
    for tela, itens in desk.DEFAULT.items():
        assert desk.valid(tela, itens), tela


def test_json_quebrado_volta_ao_padrao(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    desk.PATH.write_text("{quebrado", encoding="utf-8")
    assert desk.load() == {"telas": desk.DEFAULT, "cidade": "", "luzes": "tons", "fluidez": "leve", "layout": "mesa"}
    desk.PATH.write_text('{"telas": {"note": [{"id": "nada"}], "meio": 3}, "cidade": 5, "fluidez": ["maxima"]}', encoding="utf-8")
    assert desk.load() == {"telas": desk.DEFAULT, "cidade": "", "luzes": "tons", "fluidez": "leve", "layout": "mesa"}


def test_save_recusa(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    pc = {"id": "pc", "x": 0, "y": 0, "w": 9, "h": 4}
    assert not desk.save("sala", [pc])
    assert not desk.save("note", [{**pc, "id": "outro"}])
    assert not desk.save("note", [{**pc, "x": 10}])  # passa da borda
    assert not desk.save("note", [{**pc, "x": -1}])
    assert not desk.save("note", [pc, {**pc, "id": "tarefas", "x": 8}])  # sobrepõe
    assert not desk.save("note", [{**pc, "w": 2.5}])
    assert not desk.save("note", [pc, pc])
    assert not desk.save("note", "lixo")
    assert not desk.PATH.exists()


def test_save_e_load(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    itens = [{**i} for i in desk.DEFAULT["note"]]
    itens[0]["w"] = 6
    assert desk.save("note", itens)
    assert desk.load()["telas"]["note"] == itens
    assert desk.load()["telas"]["meio"] == desk.DEFAULT["meio"]


def test_apps_soltos_sao_opcionais_e_posicao_antiga_se_aproveita(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    app = {"id": "app:p1", "x": 0, "y": 15, "w": 2, "h": 2}
    assert desk.save("meio", [*desk.DEFAULT["meio"], app])
    assert desk.load()["telas"]["meio"][-1] == app
    meu = [{**i} for i in desk.DEFAULT["meio"]]
    meu[1]["y"] = 2
    velho = {"id": "atalhos", "x": 4, "y": 16, "w": 26, "h": 2}  # widget que não existe mais
    desk.PATH.write_text(json.dumps({"telas": {"meio": [*meu, velho]}}), encoding="utf-8")
    assert desk.load()["telas"]["meio"] == meu


def test_padrao_velho_das_laterais_vira_o_novo_e_arranjo_proprio_fica(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    desk.PATH.write_text(json.dumps({"telas": desk.VELHOS}), encoding="utf-8")
    assert desk.load()["telas"] == desk.DEFAULT
    velha = desk.VELHOS["direita"]
    meu = [{**velha[0], "w": 10}, *velha[1:]]
    desk.PATH.write_text(json.dumps({"telas": {"direita": meu}}), encoding="utf-8")
    assert desk.load()["telas"]["direita"] == meu


def test_modo_das_luzes_nao_mexe_no_resto(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    desk.PATH.write_text('{"cidade": "Aqui"}', encoding="utf-8")
    assert desk.luzes("cores") and not desk.luzes("pisca")
    assert desk.save("note", desk.DEFAULT["note"][:1])  # mexer num widget depois não perde o modo
    d = desk.load()
    assert (d["luzes"], d["cidade"], len(d["telas"]["note"])) == ("cores", "Aqui", 1)


def test_fluidez_das_telas_fica_guardada_e_so_aceita_as_tres(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    assert desk.load()["fluidez"] == "leve"
    assert desk.fluidez("maxima")
    for ruim in ("rapida", "", None, 144, ["suave"]):
        assert not desk.fluidez(ruim), ruim
    assert desk.luzes("cores") and desk.save("note", desk.DEFAULT["note"][:1])  # mexer no resto depois não perde
    d = desk.load()
    assert (d["fluidez"], d["luzes"], len(d["telas"]["note"])) == ("maxima", "cores", 1)
    assert desk.fluidez("suave") and desk.load()["luzes"] == "cores"


def test_layout_guarda_sem_mexer_nos_widgets(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    meu = [{"id": "vistos", "x": 0, "y": 0, "w": 6, "h": 6}]
    assert desk.save("meio", meu)
    assert desk.layout("vinil") and not desk.layout("outro")
    assert desk.load()["layout"] == "vinil"
    assert desk.load()["telas"]["meio"] == meu
    assert desk.save("note", desk.DEFAULT["note"]) and desk.load()["layout"] == "vinil"


def test_busca_abre_site_ou_pesquisa():
    assert desk.endereco("youtube.com/feed") == "https://youtube.com/feed"
    assert desk.endereco("https://coda.io") == "https://coda.io"
    assert desk.endereco("frieren & himmel") == "https://www.google.com/search?q=frieren+%26+himmel"
    for ruim in ("file:///C:/x.exe", "C:\\x.exe", "calc.exe /c", "javascript:alert(1)"):
        assert desk.endereco(ruim).startswith("https://"), ruim
    assert desk.endereco("  ") is None


def test_gravar_troca_de_uma_vez(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    desk.luzes("cores")

    def corta(self, *a, **k):
        self.write_bytes(b"{")
        raise OSError("queda")
    monkeypatch.setattr(type(desk.PATH), "write_text", corta)
    with pytest.raises(OSError):
        desk.luzes("tons")
    assert desk.load()["luzes"] == "cores"
