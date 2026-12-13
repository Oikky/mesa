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
    assert desk.load() == {"telas": desk.DEFAULT, "cidade": ""}
    desk.PATH.write_text('{"telas": {"note": [{"id": "nada"}], "meio": 3}, "cidade": 5}', encoding="utf-8")
    assert desk.load() == {"telas": desk.DEFAULT, "cidade": ""}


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
    itens[0]["w"] = 8
    assert desk.save("note", itens)
    assert desk.load()["telas"]["note"] == itens
    assert desk.load()["telas"]["meio"] == desk.DEFAULT["meio"]
