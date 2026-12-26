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


def test_icone_pequeno_dentro_da_moldura_e_recortado():
    img = Image.new("RGBA", (256, 256))
    img.putpixel((0, 128), (0, 0, 0, 40))  # moldura que o Windows desenha em volta
    img.paste((255, 0, 0, 255), (104, 110, 152, 146))
    assert appicon.aparar(img).size == (48, 48)
    cheio = Image.new("RGBA", (256, 256), (1, 2, 3, 255))
    assert appicon.aparar(cheio).size == (256, 256)
