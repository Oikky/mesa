import media


class App:
    def __init__(self, ident):
        self.source_app_user_model_id = ident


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
