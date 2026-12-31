import pytest

import updates


@pytest.mark.parametrize("meus,esperado", [("0", 3), ("1", 0)])
def test_commit_proprio_nao_oferece_atualizar(tmp_path, monkeypatch, meus, esperado):
    (tmp_path / ".git").mkdir()
    monkeypatch.setattr(updates, "ROOT", tmp_path)
    respostas = {"fetch": "", "@{u}..HEAD": meus, "HEAD..@{u}": "3"}
    monkeypatch.setattr(updates, "_git", lambda *a, **k: respostas["fetch" if a[0] == "fetch" else a[-1]])
    assert updates.behind() == esperado
