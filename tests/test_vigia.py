import json
import socket
import subprocess
import sys
from pathlib import Path

import appicon
import menu
import vigia


def test_porta_ocupada():
    with socket.socket() as s:
        s.bind(("0.0.0.0", 0))
        s.listen()
        porta = s.getsockname()[1]
        assert vigia.ocupada(porta)
    assert not vigia.ocupada(porta)


def test_um_vigia_por_vez():
    nome = r"Local\MesaVigiaTeste"
    outro = [sys.executable, "-c", f"import vigia; print(vigia.sozinho({nome!r}))"]
    roda = lambda: subprocess.run(outro, cwd=vigia.ROOT / "server", capture_output=True, text=True, check=True).stdout.strip()  # noqa: E731
    assert roda() == "True"
    assert vigia.sozinho(nome)  # o de cima fechou: o nome voltou a ficar livre
    assert roda() == "False"


def test_icone_que_falhou_no_login_e_tentado_de_novo(monkeypatch):
    respostas = [None, b"png"]
    monkeypatch.setattr(appicon, "_extrair", lambda nome: respostas.pop(0))
    alvo = r"shell:AppsFolder\teste-do-login"
    assert appicon.png(alvo) is None
    assert appicon.png(alvo) == appicon.png(alvo) == b"png"  # o que deu certo fica guardado


def test_lista_de_apps_guardada(tmp_path, monkeypatch):
    monkeypatch.setattr(menu, "LISTA", tmp_path / "apps-lista.json")
    assert menu.guardada() == []
    menu.LISTA.write_text("[{", encoding="utf-8")
    assert menu.guardada() == []
    menu.LISTA.write_text(json.dumps([{"id": "a", "nome": "Ação"}]), encoding="utf-8")
    assert menu.guardada() == [{"id": "a", "nome": "Ação"}]


def test_python_da_microsoft_store_nem_tenta_o_nome(monkeypatch):
    monkeypatch.setattr(vigia.sys, "base_prefix", r"C:\Program Files\WindowsApps\PythonSoftwareFoundation.Python.3.13_3.13.1_x64__qbz5n2kfra8p0")
    monkeypatch.setattr(vigia, "prepara_exe", lambda: 1 / 0)
    assert vigia.abre_com_nome("app.py") is False


def test_exe_ganha_o_nome_mesa():
    original = (Path(sys.base_prefix) / "pythonw.exe").read_bytes()
    novo = vigia.batiza(original)
    assert len(novo) == len(original)
    assert "FileDescription\0\0Mesa\0".encode("utf-16-le") in novo


def test_servidor_volta_quando_cai_e_para_na_saida_normal(tmp_path, monkeypatch):
    (tmp_path / "logs").mkdir()
    vezes, telas, dormiu = tmp_path / "vezes.txt", [], []
    servidor = tmp_path / "servidor.py"  # cai duas vezes e depois sai normal
    servidor.write_text(f"import pathlib, sys; p = pathlib.Path({str(vezes)!r}); n = len(p.read_text()) if p.exists() else 0; p.write_text('.' * (n + 1)); sys.exit([5, 3, 0][n])")
    for nome, falso in {"ROOT": tmp_path, "ocupada": lambda _: False, "sozinho": lambda: True, "abre_fundo": lambda: telas.append(1)}.items():
        monkeypatch.setattr(vigia, nome, falso)
    monkeypatch.setattr(vigia.time, "sleep", dormiu.append)
    vigia.supervise(str(servidor), 1)
    assert vezes.read_text() == "..."
    assert telas == [1]
    assert dormiu == [30, 2, 30, 2]
