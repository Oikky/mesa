import json
import socket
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
