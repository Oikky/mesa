import battery


def test_no_bluetooth_vira_fone():
    ident = r"BTHENUM\{0000111E-0000-1000-8000-00805F9B34FB}_VID&0001\7&1&0&84AC6018D542_C00000000"
    nome = "Fones Hands-Free AG\0".encode("utf-16-le")
    assert battery.aparelho(ident, nome, b"\x50") == {"name": "Fones", "pct": 80, "mac": "84AC6018D542"}
    assert battery.aparelho(ident, nome, None) is None  # não informa bateria


def test_so_procura_os_lados_do_fone_que_esta_ligado(monkeypatch):
    lidos = []
    monkeypatch.setattr(battery.fone, "ler", lambda mac: lidos.append(mac) or {"pct": 50, "dir": 60, "lado": ""})
    monkeypatch.setattr(battery, "_saidas", ["Alto-falantes (Realtek)", "Fones de ouvido (Fones)"])
    assert battery.com_lados({"name": "Outro", "pct": 10, "mac": "B"}) == {"name": "Outro", "pct": 10}
    assert battery.com_lados({"name": "Fones", "pct": 80, "mac": "A"})["dir"] == 60
    assert lidos == ["A"]
