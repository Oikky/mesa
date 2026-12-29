from audio import CALADO, ouvindo


def test_so_ganha_fader_quem_se_ouve():
    assert ouvindo("spotify.exe", False, .5, 2)
    assert not ouvindo("spotify.exe", False, .5, None)  # abriu e nunca tocou
    assert not ouvindo("spotify.exe", False, .5, CALADO + 1)
    assert ouvindo("spotify.exe", True, .5, None)  # mutado fica, senão não dava pra religar
    assert ouvindo("spotify.exe", False, 0, None)
    assert not ouvindo("python.exe", True, 0, 0)  # som que ninguém ouve: nunca
