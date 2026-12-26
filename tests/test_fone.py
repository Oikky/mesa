import fone


def test_anuncio_do_fone_cita_o_endereco_embaralhado():
    dados = bytes.fromhex("4d4a4e006e091700c0e31dac846042d51801ac8460b91f17")  # lido do fone de verdade
    assert fone.e_dele("84AC6018D542", dados)
    assert not fone.e_dele("84AC6018D543", dados)


def test_lados():
    assert fone.lados(bytes([8, 23, 0])) == {"pct": 8, "dir": 23, "lado": ""}
    assert fone.lados(bytes([64, 0, 0])) == {"pct": 64, "dir": -1, "lado": "E"}
    assert fone.lados(bytes([0x80 | 90, 23, 0])) == {"pct": 23, "dir": -1, "lado": "D"}  # esquerdo no estojo
    assert fone.lados(bytes([0, 0, 50])) == {}
    assert fone.lados(b"") == {}


def test_endereco_achado_fica_salvo_e_dispensa_o_anuncio(tmp_path, monkeypatch):
    async def le(_):
        return bytes([50, 60, 0])

    async def procura(_):
        return 123

    async def nada(_):
        return None

    monkeypatch.setattr(fone, "SALVOS", tmp_path / "fone.json")
    monkeypatch.setattr(fone, "_le", le)
    monkeypatch.setattr(fone, "_procura", procura)
    assert fone.ler("84AC6018D542")["pct"] == 50
    monkeypatch.setattr(fone, "_procura", nada)  # Mesa religada, fone já fora do estojo: sem anúncio
    assert fone.ler("84AC6018D542") == {"pct": 50, "dir": 60, "lado": ""}
