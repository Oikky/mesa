import asyncio

import media
from media import Status


class App:
    def __init__(self, ident, estado=Status.PAUSED):
        self.source_app_user_model_id, self.playback_status = ident, estado

    def get_playback_info(self):
        return self


class Windows:
    """O que o controle de mídia do Windows responde."""

    def __init__(self, apps, atual=None):
        self.get_sessions, self.get_current_session = lambda: apps, lambda: atual


def test_lugar_vazio_na_lista_nao_derruba_os_outros_apps():
    m, edge = media.Media(lambda estado: None), App("MSEdge")
    m.manager = Windows([None, edge, None], edge)
    assert m._session() is edge
    m.pick(1)
    assert m.pinned == "MSEdge"
    m.manager = Windows([None])
    assert m._session() is None


def test_quem_troca_o_app_mostrado(monkeypatch):
    agora = [100.0]
    monkeypatch.setattr(media.time, "monotonic", lambda: agora[0])
    m, spotify, youtube = media.Media(lambda estado: None), App("Spotify"), App("MSEdge")
    m.manager = Windows([spotify, youtube], spotify)
    assert m._session() is spotify

    # Spotify pausado no cartão e o YouTube começa a tocar: vai na hora
    youtube.playback_status = Status.PLAYING
    m.manager = Windows([spotify, youtube], youtube)
    assert m._session() is youtube

    # o YouTube carregando a próxima: o Windows pula pro Spotify pausado, e o cartão não vai atrás
    youtube.playback_status = Status.CHANGING
    m.manager = Windows([spotify, youtube], spotify)
    assert m._session() is youtube
    agora[0] += media.SETTLE - .1
    assert m._session() is youtube
    agora[0] += .2  # passou da espera: o Windows ficou mesmo no Spotify
    assert m._session() is spotify

    # os dois tocando: não fica pulando de um pro outro, espera
    spotify.playback_status = youtube.playback_status = Status.PLAYING
    m.manager = Windows([spotify, youtube], youtube)
    assert m._session() is spotify
    agora[0] += media.SETTLE
    assert m._session() is youtube


def test_app_que_some_por_um_instante_nao_mexe_no_cartao(monkeypatch):
    agora, mudou = [100.0], []
    monkeypatch.setattr(media.time, "monotonic", lambda: agora[0])
    m, spotify, youtube = media.Media(mudou.append), App("Spotify"), App("opera.exe", Status.PLAYING)
    com, sem = Windows([spotify, youtube], youtube), Windows([spotify], spotify)

    def olha(janela, passou):
        m.manager = janela
        agora[0] += passou
        asyncio.run(m._poll())

    m.manager = com
    assert m._session() is youtube
    m.state = {"active": True}

    # o YouTube troca de vídeo: o navegador some da lista por menos de 1 s, e o Windows aponta pro Spotify pausado
    for _ in range(2):
        olha(sem, .5)
        assert (m.shown, mudou) == ("opera.exe", [])
    m.manager = com
    assert m._session() is youtube

    # o escolhido arrastando no tablet também não se perde
    m.pinned = "opera.exe"
    olha(sem, 1)
    assert (m.pinned, mudou) == ("opera.exe", [])

    # fechou de verdade: passa pro que sobrou, e sem mais nada o cartão esvazia
    agora[0] += media.GONE
    assert m._session() is spotify
    assert m.pinned is None
    olha(Windows([]), 1)
    assert mudou == []
    olha(Windows([]), media.GONE)
    assert mudou == [{"active": False}]
