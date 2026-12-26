import json

import jogos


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
