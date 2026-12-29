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
