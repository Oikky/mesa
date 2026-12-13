import io

from PIL import Image

import appicon
import icons  # noqa: F401  (o servidor tem os dois; um não pode estragar as chamadas do outro)


def test_icone_grande_de_um_programa():
    data = appicon.png(r"C:\Windows\System32\notepad.exe")
    img = Image.open(io.BytesIO(data))
    assert img.width >= 128
    assert img.getchannel("A").getextrema()[1] == 255


def test_sem_icone_devolve_nada():
    assert appicon.png("https://www.youtube.com") is None
    assert appicon.png(r"C:\nao\existe.exe") is None
