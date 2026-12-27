import json

import jogos
import pytest


def test_so_abre_o_que_esta_na_lista(tmp_path, monkeypatch):
    abertos = []
    monkeypatch.setattr(jogos, "steam", list)  # sem olhar a Steam deste PC
    monkeypatch.setattr(jogos, "LISTA", tmp_path / "jogos.json")
    monkeypatch.setattr(jogos.os, "startfile", abertos.append, raising=False)
    assert jogos.load() == []
    jogos.LISTA.write_text(json.dumps([{"id": "291550", "nome": "Brawlhalla", "capa": "a.jpg"},
                                       {"id": "calc.exe", "nome": "x", "capa": "b.jpg"}]), encoding="utf-8")
    assert [j["id"] for j in jogos.load()] == ["291550"]
    assert not jogos.abrir("calc.exe")
    assert not jogos.abrir("999")
    assert not jogos.abrir(None)
    assert jogos.abrir("291550")
    assert abertos == ["steam://rungameid/291550"]


def test_opcoes_so_da_steam(monkeypatch):
    abertos = []
    monkeypatch.setattr(jogos.os, "startfile", abertos.append, raising=False)
    for acao, ident in [("loja", "7"), ("desinstalar", "7"), ("format", "7"), ("loja", "7/../x"), ("loja", "99999999999"), ("loja", None)]:
        jogos.opcao(acao, ident)
    assert abertos == ["steam://store/7", "steam://uninstall/7"]


def test_tres_mais_jogados_depois_os_recentes_e_o_de_fora_da_steam():
    lista = [{"id": "1", "nome": "A", "horas": 90, "capa": "1.jpg"}, {"id": "99999999999", "nome": "Zelda", "horas": 0, "capa": "z.jpg"}]
    steam = [{"id": str(i), "nome": n, "horas": h, "ultimo": u} for i, n, h, u in
             [(1, "A", 5, 1), (2, "B", 80, 2), (3, "C", 70, 3), (4, "D", 1, 50), (5, "E", 2, 40), (6, "F", 0, 30)]]
    assert [j["nome"] for j in jogos.escolhe(lista, steam, 6)] == ["A", "B", "C", "D", "E", "Zelda"]
    assert jogos.escolhe(lista, [], 6) == lista  # sem Steam: a lista anotada


def _steam_falsa(tmp_path, monkeypatch, jogados):
    """{id: (última vez, minutos)} numa pasta da Steam de mentira."""
    monkeypatch.setattr(jogos, "CAPAS", tmp_path / "jogos")
    monkeypatch.setattr(jogos, "LISTA", tmp_path / "jogos.json")
    jogos._steam.cache_clear()
    for i in jogados:
        pasta = tmp_path / "appcache" / "librarycache" / str(i)
        pasta.mkdir(parents=True)
        (pasta / "library_600x900.jpg").write_bytes(b"x")
    vdf = tmp_path / "localconfig.vdf"
    vdf.write_text("".join(f'"{i}" {{ "LastPlayed" "{u}" "Playtime" "{m}" }}\n' for i, (u, m) in jogados.items()), encoding="utf-8")
    return lambda: jogos._steam(tmp_path, vdf, 1)


def test_o_mais_jogado_entra_mesmo_parado_ha_tempo(tmp_path, monkeypatch):
    le = _steam_falsa(tmp_path, monkeypatch, {1: (1, 60_000), **{i: (100 + i, 60) for i in range(2, 30)}})
    monkeypatch.setattr(jogos, "ficha", lambda i: {"nome": f"J{i}", "jogo": True})
    lista = le()
    assert lista[0]["id"] == "1" and lista[0]["horas"] == 1000
    assert {str(i) for i in range(18, 30)} <= {j["id"] for j in lista}  # e os 12 últimos


def test_loja_fora_do_ar_nao_fica_guardada(tmp_path, monkeypatch):
    le = _steam_falsa(tmp_path, monkeypatch, {i: (i, i) for i in range(1, 9)})
    perguntas = []
    monkeypatch.setattr(jogos, "ficha", lambda i: perguntas.append(i))
    with pytest.raises(jogos.SemLoja):
        le()
    assert len(perguntas) == 3  # desiste logo
    monkeypatch.setattr(jogos, "ficha", lambda i: {"nome": i, "jogo": True})
    assert len(le()) == 8
