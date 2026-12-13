import pcstats


def test_parse_gpu():
    assert pcstats.parse_gpu("12, 57\n") == {"uso": 12, "temp": 57}
    assert pcstats.parse_gpu("38, 58.64\n") == {"uso": 38, "temp": 59}
    assert pcstats.parse_gpu("") is None
    assert pcstats.parse_gpu("[N/A], 57") is None
    assert pcstats.parse_gpu(None) is None


def test_tarefas_cria_exemplos_e_marca(tmp_path, monkeypatch):
    monkeypatch.setattr(pcstats, "TAREFAS", tmp_path / "tarefas.json")
    t = pcstats.tarefas()
    assert len(t) == 4 and not any(x["feita"] for x in t)
    pcstats.marcar(1, True)
    assert pcstats.tarefas()[1]["feita"]
    pcstats.marcar(99, True)
    pcstats.marcar(-1, True)
    pcstats.marcar("0", True)
    assert [x["feita"] for x in pcstats.tarefas()] == [False, True, False, False]


def test_tarefas_quebradas_nao_derrubam(tmp_path, monkeypatch):
    monkeypatch.setattr(pcstats, "TAREFAS", tmp_path / "tarefas.json")
    pcstats.TAREFAS.write_text('[{"texto": "ok"}, 3, {"x": 1}]', encoding="utf-8")
    assert pcstats.tarefas() == [{"texto": "ok", "feita": False}]
    pcstats.TAREFAS.write_text("{quebrado", encoding="utf-8")
    assert pcstats.tarefas() == []
    assert pcstats.TAREFAS.read_text(encoding="utf-8") == "{quebrado"  # não apaga o que a pessoa escreveu
