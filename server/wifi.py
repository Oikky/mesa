"""Redes Wi-Fi por perto e conectar numa que o Windows já conhece (WLAN API). Bloqueia: chamar de uma thread de fundo.

Rede nova com senha não passa por aqui: quem pede a senha é o próprio Windows.
"""
import ctypes
import time
from ctypes import wintypes as w

from comtypes import GUID


class _Ssid(ctypes.Structure):
    _fields_ = [("n", w.ULONG), ("b", ctypes.c_ubyte * 32)]


class _Rede(ctypes.Structure):
    _fields_ = [("perfil", w.WCHAR * 256), ("ssid", _Ssid), ("tipo", w.DWORD), ("bssids", w.ULONG), ("serve", w.BOOL), ("motivo", w.DWORD),
                ("nphy", w.ULONG), ("phy", w.DWORD * 8), ("mais", w.BOOL), ("sinal", w.ULONG), ("senha", w.BOOL),
                ("auth", w.DWORD), ("cifra", w.DWORD), ("marcas", w.DWORD), ("reservado", w.DWORD)]


class _Placa(ctypes.Structure):
    _fields_ = [("guid", GUID), ("nome", w.WCHAR * 256), ("estado", w.DWORD)]


class _Pedido(ctypes.Structure):
    _fields_ = [("modo", w.DWORD), ("perfil", w.LPCWSTR), ("ssid", ctypes.c_void_p), ("bssids", ctypes.c_void_p), ("tipo", w.DWORD), ("marcas", w.DWORD)]


def _itens(p, tipo):
    """As listas da API: quantidade, índice e os itens em seguida."""
    n = ctypes.cast(p, ctypes.POINTER(w.DWORD))[0]
    return list((tipo * n).from_address(p.value + 8))


class _Api:
    def __enter__(self):
        self.d, self.h, v, p = ctypes.WinDLL("wlanapi"), w.HANDLE(), w.DWORD(), ctypes.c_void_p()
        self.placa = None
        if self.d.WlanOpenHandle(2, None, ctypes.byref(v), ctypes.byref(self.h)):
            raise OSError("serviço de Wi-Fi parado")
        if self.d.WlanEnumInterfaces(self.h, None, ctypes.byref(p)) == 0 and p:
            placas = _itens(p, _Placa)
            self.placa = GUID(str(placas[0].guid)) if placas else None
            self.d.WlanFreeMemory(p)
        return self

    def __exit__(self, *_):
        self.d.WlanCloseHandle(self.h, None)

    def redes(self):
        p = ctypes.c_void_p()
        if self.placa is None or self.d.WlanGetAvailableNetworkList(self.h, ctypes.byref(self.placa), 0, None, ctypes.byref(p)) or not p:
            return []
        saida = [{"nome": bytes(r.ssid.b[:r.ssid.n]).decode("utf-8", "replace"), "perfil": r.perfil, "sinal": r.sinal,
                  "senha": bool(r.senha), "ligada": bool(r.marcas & 1)} for r in _itens(p, _Rede)]
        self.d.WlanFreeMemory(p)
        return saida


def arruma(redes):
    """Uma linha por nome (a conectada, depois a salva, depois a mais forte); conectada em cima, salvas e então por sinal."""
    peso = lambda r: (r["ligada"], bool(r["perfil"]), r["sinal"])  # noqa: E731
    melhor = {}
    for r in redes:
        if r["nome"] and (r["nome"] not in melhor or peso(r) > peso(melhor[r["nome"]])):
            melhor[r["nome"]] = r
    return sorted(melhor.values(), key=peso, reverse=True)


def listar(procura=False):
    """O que a página mostra. `procura`: manda a placa olhar em volta de novo (uns 3 s)."""
    with _Api() as a:
        if procura and a.placa is not None:
            a.d.WlanScan(a.h, ctypes.byref(a.placa), None, None, None)
            time.sleep(3)
        return [{"nome": r["nome"], "sinal": r["sinal"], "senha": r["senha"], "ligada": r["ligada"], "salva": bool(r["perfil"])}
                for r in arruma(a.redes())]


def atual():
    with _Api() as a:
        return next((r["nome"] for r in a.redes() if r["ligada"]), "")


def conectar(nome, espera=12):
    """Só rede que já está salva neste PC. Devolve se conectou."""
    with _Api() as a:
        r = next((r for r in arruma(a.redes()) if r["nome"] == nome and r["perfil"]), None)
        if not r:
            return False
        if r["ligada"]:
            return True
        if a.d.WlanConnect(a.h, ctypes.byref(a.placa), ctypes.byref(_Pedido(0, r["perfil"], None, None, 1, 0)), None):
            return False
        fim = time.monotonic() + espera
        while time.monotonic() < fim:
            time.sleep(.5)
            if any(x["nome"] == nome and x["ligada"] for x in a.redes()):
                return True
        return False
