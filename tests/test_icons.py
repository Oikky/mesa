import icons


def test_bom_e_lido_e_arquivo_quebrado_guarda_copia(tmp_path, monkeypatch):
    monkeypatch.setattr(icons, "PATH", tmp_path / "channels.json")
    for nome, valor in (("_cfg", {}), ("_mtime", None), ("_checked", 0.0)):
        monkeypatch.setattr(icons, nome, valor)
    icons.PATH.write_text('{"master": {"hidden": true}}', encoding="utf-8-sig")
    assert icons.config() == {"master": {"hidden": True}}

    monkeypatch.setattr(icons, "_mtime", None)
    monkeypatch.setattr(icons, "_checked", 0.0)
    icons.PATH.write_text('{"master": ', encoding="utf-8")
    icons.set_field("spotify.exe", "name", "Música")
    assert (tmp_path / "channels.ruim").read_text(encoding="utf-8") == '{"master": '
