import json

import jogos


def test_so_abre_o_que_esta_na_lista(tmp_path, monkeypatch):
    abertos = []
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
