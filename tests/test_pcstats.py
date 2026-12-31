import http.client

import pytest

import pcstats


def test_sem_placa_nvidia(monkeypatch):
    def sem_dll(_):
        raise OSError
    monkeypatch.setattr(pcstats.ctypes, "WinDLL", sem_dll)
    assert pcstats._read_gpu() is None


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


@pytest.mark.parametrize("erro", [http.client.IncompleteRead(b""), TypeError()])
def test_clima_com_resposta_estranha_nao_mata_a_tarefa(monkeypatch, erro):
    def falha(*_):
        raise erro
    monkeypatch.setattr(pcstats, "_get", falha)
    assert pcstats.weather("Aqui") == {"erro": "Sem internet"}
