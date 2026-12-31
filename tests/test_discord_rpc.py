import threading
import time
import urllib.error

import pytest

import discord_rpc


@pytest.fixture
def d(monkeypatch):
    monkeypatch.setattr(discord_rpc.Discord, "_run", lambda self: None)
    d = discord_rpc.Discord(on_change=lambda _: None)
    d.pipe = object()
    return d


def espera(cond):
    fim = time.time() + 3
    while not cond() and time.time() < fim:
        time.sleep(0.01)
    assert cond()


def liga(d, cfg):
    t = threading.Thread(target=d._setup, args=(cfg, d.pipe), daemon=True)
    t.start()
    return t


def test_login_que_falha_espera_outro_clique_e_sai_na_conexao_nova(d, monkeypatch):
    pedidos = []

    def chama(cmd, *a, **k):
        pedidos.append(cmd)
        raise RuntimeError("recusado")
    monkeypatch.setattr(d, "_call", chama)
    t = liga(d, {"client_id": "c"})
    for n in (1, 2):
        espera(lambda: d.state.get("status") == "auth" and not d.state.get("waiting"))
        d.authorize()
        espera(lambda n=n: len(pedidos) == n and d.state.get("error") == "recusado")
    d.pipe = object()
    t.join(3)
    assert not t.is_alive()


def test_renovar_sem_internet_tenta_de_novo_sem_pedir_login(d, monkeypatch):
    tentativas = []

    def token(cfg, form):
        tentativas.append(form["grant_type"])
        if len(tentativas) == 1:
            raise urllib.error.URLError("sem rede")
        return "novo"
    monkeypatch.setattr(d, "_token", token)
    monkeypatch.setattr(d, "_call", lambda cmd, *a, **k: {} if cmd == "GET_VOICE_SETTINGS" else None)
    monkeypatch.setattr(discord_rpc.time, "sleep", lambda _: None)
    liga(d, {"refresh_token": "r"}).join(3)
    assert tentativas == ["refresh_token", "refresh_token"]
    assert d.state == {"status": "ok"}
