import ctypes

import bloqueio


class Windows:
    """Anota o que foi pedido, sem bloquear nada."""
    def __init__(self, senha=1, abre=True):
        self.senha, self.abre, self.pediu = senha, abre, []

    def SystemParametersInfoW(self, qual, _a, saida, _b):
        ctypes.cast(saida, ctypes.POINTER(ctypes.c_int))[0] = self.senha if qual == 0x76 else int(self.abre and "protetor" in self.pediu)

    def GetForegroundWindow(self):
        return 1

    def PostMessageW(self, *_):
        self.pediu.append("protetor")

    def LockWorkStation(self):
        self.pediu.append("bloqueio")


def test_bloquear_nunca_deixa_o_pc_aberto(tmp_path, monkeypatch):
    monkeypatch.setattr(bloqueio, "LIGADA", tmp_path / "bloqueio.on")
    faz = lambda u: (bloqueio.bloqueia(u, lambda _: None), u.pediu)  # noqa: E731
    assert faz(Windows()) == ("comum", ["bloqueio"])  # desligada
    bloqueio.LIGADA.touch()
    assert faz(Windows()) == ("viva", ["protetor"])
    assert faz(Windows(abre=False)) == ("comum", ["protetor", "bloqueio"])  # não abriu
    assert faz(Windows(senha=0)) == ("comum", ["bloqueio"])  # sairia sem PIN
