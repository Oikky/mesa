import pytest

import certs


@pytest.mark.parametrize("nome", ["server.crt", "server.key"])
def test_certificado_cortado_no_meio_gera_outro(tmp_path, monkeypatch, nome):
    monkeypatch.setattr(certs, "DIR", tmp_path)
    certs.ensure_certs()
    ca = (tmp_path / "ca.crt").read_bytes()
    arquivo = tmp_path / nome
    inteiro = arquivo.read_bytes()
    arquivo.write_bytes(inteiro[:len(inteiro) // 2])
    certs.ensure_certs()
    assert arquivo.read_bytes().rstrip().endswith(b"-----")
    assert (tmp_path / "ca.crt").read_bytes() == ca
    antes = arquivo.read_bytes()
    certs.ensure_certs()
    assert arquivo.read_bytes() == antes  # o que serve fica
