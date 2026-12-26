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
