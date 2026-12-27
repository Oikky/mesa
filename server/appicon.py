"""Ícone grande (256 px) de um app, o mesmo que o menu Iniciar mostra: pros atalhos das telas do PC."""
import ctypes
import io
from concurrent.futures import ThreadPoolExecutor
from ctypes import wintypes
from functools import lru_cache

import comtypes
from comtypes import COMMETHOD, GUID, IUnknown
from PIL import Image

# alvos que são só um protocolo: o ícone vem do app instalado
ALIASES = {"spotify:": r"shell:AppsFolder\SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify",
           "discord:": r"shell:AppsFolder\com.squirrel.Discord.Discord"}
# atalho de jogo da Steam (.url) só entrega o ícone numa thread COM "apartment"; nas outras vem uma folha em branco
_STA = ThreadPoolExecutor(1, initializer=lambda: comtypes.CoInitializeEx(comtypes.COINIT_APARTMENTTHREADED))


class IShellItemImageFactory(IUnknown):
    _iid_ = GUID("{bcc18b79-ba16-442f-80c4-8a59c30c463b}")
    _methods_ = [COMMETHOD([], ctypes.HRESULT, "GetImage", (["in"], wintypes.SIZE, "size"),
                           (["in"], ctypes.c_int, "flags"), (["out"], ctypes.POINTER(wintypes.HBITMAP), "bitmap"))]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [("size", wintypes.DWORD), ("width", wintypes.LONG), ("height", wintypes.LONG),
                ("planes", wintypes.WORD), ("bits", wintypes.WORD), ("compression", wintypes.DWORD),
                ("image_size", wintypes.DWORD), ("x_ppm", wintypes.LONG), ("y_ppm", wintypes.LONG),
                ("used", wintypes.DWORD), ("important", wintypes.DWORD)]


def aparar(img):
    """App sem ícone grande: o Windows devolve o pequeno no meio de uma moldura. Fica só o desenho."""
    box = img.getchannel("A").crop((8, 8, 248, 248)).getbbox()
    lado = box and max(box[2] - box[0], box[3] - box[1])
    if not box or lado > 96:
        return img
    x, y = 8 + (box[0] + box[2] - lado) // 2, 8 + (box[1] + box[3] - lado) // 2
    return img.crop((x, y, x + lado, y + lado))


def png(target):
    """PNG com o ícone do caminho/atalho/`shell:AppsFolder\\...`; None se não for um app."""
    try:
        return _png(target)
    except LookupError:  # não guarda a falha: logo depois do login o Windows ainda não tem os ícones
        return None


@lru_cache(maxsize=512)
def _png(target):
    name = ALIASES.get(target, target)
    if not (name.startswith("shell:") or name[1:3] == ":\\"):
        raise LookupError(target)
    data = _STA.submit(_extrair, name).result()
    if not data:
        raise LookupError(target)
    return data


def _extrair(name):
    factory = ctypes.POINTER(IShellItemImageFactory)()
    create = ctypes.WinDLL("shell32").SHCreateItemFromParsingName
    create.restype = ctypes.c_long
    if create(ctypes.c_wchar_p(name), None, ctypes.byref(IShellItemImageFactory._iid_), ctypes.byref(factory)) < 0:
        return None
    try:
        bitmap = wintypes.HBITMAP(factory.GetImage(wintypes.SIZE(256, 256), 0x4))  # só o ícone, nunca a miniatura
    except comtypes.COMError:
        return None
    gdi, user = ctypes.WinDLL("gdi32"), ctypes.WinDLL("user32")  # cópias próprias: o icons.py fixa outros tipos
    head = BITMAPINFOHEADER(ctypes.sizeof(BITMAPINFOHEADER), 256, -256, 1, 32)
    pixels = ctypes.create_string_buffer(256 * 256 * 4)
    dc = user.GetDC(None)
    try:
        lines = gdi.GetDIBits(wintypes.HDC(dc), bitmap, 0, 256, pixels, ctypes.byref(head), 0)
    finally:
        user.ReleaseDC(None, wintypes.HDC(dc))
        gdi.DeleteObject(bitmap)
    if not lines:
        return None
    out = io.BytesIO()
    img = Image.frombuffer("RGBA", (256, 256), pixels.raw, "raw", "BGRa", 0, 1)  # alfa pré-multiplicado
    aparar(img).save(out, "PNG")
    return out.getvalue()
