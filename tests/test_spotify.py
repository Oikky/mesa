import http.client
import io
import threading
import time
import urllib.error

import pytest

import spotify


@pytest.fixture
def sp():
    s = spotify.Spotify()
    s._token, s._token_until = "t", time.time() + 100
    return s


def responde(monkeypatch, fim):
    def urlopen(*_, **__):
        if isinstance(fim, Exception):
            raise fim
        return io.BytesIO(fim)
    monkeypatch.setattr(spotify.urllib.request, "urlopen", urlopen)


def test_texto_no_lugar_de_json(sp, monkeypatch):
    responde(monkeypatch, b"abc123")
    assert sp._api("POST", "/me/player/next") is None
    with pytest.raises(spotify.SpotifyError):
        sp._api("GET", "/me/player")


@pytest.mark.parametrize("erro", [urllib.error.URLError("sem rede"), TimeoutError(), http.client.IncompleteRead(b"")])
def test_rede_caida_vira_erro_do_spotify(sp, monkeypatch, erro):
    responde(monkeypatch, erro)
    with pytest.raises(spotify.SpotifyError, match="sem resposta"):
        sp._api("GET", "/me/player")
    with pytest.raises(spotify.SpotifyError, match="sem resposta"):
        sp._token_request({})


@pytest.mark.parametrize("corpo", [b"<html>", b"{}"])
def test_token_estranho_vira_erro_do_spotify(sp, monkeypatch, corpo):
    responde(monkeypatch, corpo)
    with pytest.raises(spotify.SpotifyError):
        sp._token_request({})


def test_duas_threads_renovam_uma_vez_so(monkeypatch):
    s, pedidos = spotify.Spotify(), []
    monkeypatch.setattr(spotify.secrets_store, "get", lambda _: {"refresh_token": "r", "client_id": "c"})

    def pede(form):
        pedidos.append(form)
        time.sleep(0.1)
        s._token, s._token_until = "novo", time.time() + 100
        return {}
    monkeypatch.setattr(s, "_token_request", pede)
    ts = [threading.Thread(target=s._access) for _ in range(2)]
    for t in ts:
        t.start()
    for t in ts:
        t.join()
    assert len(pedidos) == 1
