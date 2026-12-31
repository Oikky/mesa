"""Partes do app.py que não precisam do Windows: a manete entre as páginas e o /ws."""
import asyncio
import json
import sys
from types import SimpleNamespace
from unittest.mock import MagicMock

import pytest


@pytest.fixture(scope="module")
def app():
    with pytest.MonkeyPatch.context() as mp:  # o Discord de verdade ligaria uma thread no programa aberto
        mp.setitem(sys.modules, "discord_rpc", SimpleNamespace(Discord=MagicMock(return_value=SimpleNamespace(snapshot=dict))))
        import app
    return app


class Pagina:
    def __init__(self, *msgs):
        self.msgs, self.recebeu = list(msgs), []

    async def send_text(self, t):
        self.recebeu.append(json.loads(t))

    async def receive_text(self):
        if self.msgs:
            return self.msgs.pop(0)
        from fastapi import WebSocketDisconnect
        raise WebSocketDisconnect()

    def manete(self):
        return [(m["d"]["b"], m["d"]["d"]) for m in self.recebeu]


def test_pagina_que_deixa_de_receber_a_manete_e_avisada(app):
    async def roda():
        c, meio = app.Manete(), Pagina()
        c.paginas, c.area = {"meio": meio}, True
        await c.botao("a", True)
        c.area = False  # uma janela veio pra frente com o A apertado
        await c.mudou()
        await c.botao("a", False)
        await c.mudou()
        return meio.manete()
    assert asyncio.run(roda()) == [("a", True), ("some", True)]


def test_quem_recebeu_o_apertar_recebe_o_soltar(app):
    async def roda():
        c, meio, menu = app.Manete(), Pagina(), Pagina()
        c.paginas, c.area = {"meio": meio, "menu": menu}, True
        await c.botao("a", True)
        c.abertas.add("menu")  # a tela de apps abriu pelo teclado com o A apertado
        await c.botao("a", False)
        return meio.manete(), menu.manete()
    assert asyncio.run(roda()) == ([("a", True), ("a", False)], [])


def test_tela_que_saiu_devolve_a_manete_pra_do_meio(app):
    c, ws = app.Manete(), Pagina()
    c.paginas, c.tela = {"direita": ws}, "direita"
    c.saiu(ws)
    assert c.tela == "meio"


def test_comando_que_falha_nao_derruba_a_tela(app, monkeypatch):
    pedidos = []
    monkeypatch.setattr(app.mixer, "set_volume", lambda k, v: pedidos.append((k, v)))
    ws = Pagina("isto não é json", json.dumps({"t": "vol"}), json.dumps({"t": "vol", "id": "master", "v": .5}))
    asyncio.run(app.serve_client(ws))
    assert pedidos == [("master", .5)]


def test_terminal_sem_o_windows_terminal_abre_o_powershell(app, monkeypatch):
    abertos = []

    def abre(alvo, **_):
        if alvo == "wt.exe":
            raise FileNotFoundError(alvo)
        abertos.append(alvo)
    monkeypatch.setattr(app.os, "startfile", abre)
    app.abre_sistema("wt.exe")
    assert abertos == ["powershell.exe"]


def test_so_o_proprio_pc_com_host_local(app):
    def pedido(host, origin=None, ip="127.0.0.1"):
        h = {"host": host, **({"origin": origin} if origin else {})}
        return SimpleNamespace(client=SimpleNamespace(host=ip), headers=h)
    assert app.local_only(pedido("127.0.0.1:8070", "chrome-extension://abc"))
    assert app.local_only(pedido("localhost:8070"))
    assert not app.local_only(pedido("site.example:8070"))  # DNS apontado pro 127.0.0.1
    assert not app.local_only(pedido("127.0.0.1:8070", ip="192.168.0.9"))
