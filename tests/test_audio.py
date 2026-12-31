import audio


class Aparelho:
    """Como o EndpointVolume: o volume do aparelho é o do canal mais alto."""

    def __init__(self, e, d):
        self.c = [e, d]

    def GetChannelCount(self):
        return 2

    def GetMasterVolumeLevelScalar(self):
        return max(self.c)

    def GetChannelVolumeLevelScalar(self, i):
        return self.c[i]

    def SetChannelVolumeLevelScalar(self, i, v, _):
        self.c[i] = v


def test_balanco_do_main_nao_mexe_no_volume():
    m = audio.Mixer(None, None, None)
    dev = Aparelho(.3, .3)
    m.devices, m.default_id = {"x": type("D", (), {"vol": dev})()}, "x"
    m.set_balance("master", -.5)
    m._drain_cmds()
    assert dev.c == [.3, .15]
    assert m._bal(dev, endpoint=True) == -.5
    m.set_balance("master", 0)
    m._drain_cmds()
    assert dev.c == [.3, .3]
    assert m._bal(Aparelho(0, 0), endpoint=True) == 0
