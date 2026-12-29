"""Aparelhos Bluetooth pareados e conectar/desconectar os de som. Bloqueia: chamar de uma thread de fundo.

Só os de som obedecem ao PC (o mesmo pedido que o Windows faz no "Conectar" dele); mouse, teclado e controle ligam
sozinhos quando a pessoa liga o aparelho. Parear um novo é na tela do Windows.
"""
import ctypes
import time
from ctypes import wintypes as w

import comtypes
from comtypes import COMMETHOD, GUID, HRESULT, IUnknown
from pycaw.constants import CLSID_MMDeviceEnumerator
from pycaw.pycaw import IMMDeviceEnumerator

P, U = ctypes.POINTER, w.UINT
TIPOS = {1: "laptop", 2: "tablet", 4: "headphones", 5: "keyboard"}


class _Info(ctypes.Structure):
    _fields_ = [("tam", w.DWORD), ("addr", ctypes.c_ulonglong), ("classe", w.ULONG), ("ligado", w.BOOL), ("lembrado", w.BOOL), ("pareado", w.BOOL),
                ("visto", w.WORD * 8), ("usado", w.WORD * 8), ("nome", w.WCHAR * 248)]


class _Busca(ctypes.Structure):
    _fields_ = [("tam", w.DWORD), ("pareados", w.BOOL), ("lembrados", w.BOOL), ("novos", w.BOOL), ("ligados", w.BOOL), ("procura", w.BOOL),
                ("tempo", ctypes.c_ubyte), ("radio", w.HANDLE)]


class _Prop(ctypes.Structure):
    _fields_ = [("grupo", GUID), ("id", w.ULONG), ("marcas", w.ULONG)]


class IKsControl(IUnknown):
    _iid_ = GUID("{28F54685-06FD-11D2-B27A-00A0C9223196}")
    _methods_ = [COMMETHOD([], HRESULT, "KsProperty", (["in"], P(_Prop)), (["in"], w.ULONG), (["in"], ctypes.c_void_p), (["in"], w.ULONG), (["in"], P(w.ULONG)))]


class IConnector(IUnknown):
    _iid_ = GUID("{9c2c4058-23f5-41de-877a-df3af236a09e}")
    _methods_ = [COMMETHOD([], HRESULT, "GetType", (["in"], P(U))), COMMETHOD([], HRESULT, "GetDataFlow", (["in"], P(U))),
                 COMMETHOD([], HRESULT, "ConnectTo", (["in"], P(IUnknown))), COMMETHOD([], HRESULT, "Disconnect"),
                 COMMETHOD([], HRESULT, "IsConnected", (["in"], P(w.BOOL))), COMMETHOD([], HRESULT, "GetConnectedTo", (["in"], P(P(IUnknown)))),
                 COMMETHOD([], HRESULT, "GetConnectorIdConnectedTo", (["in"], P(w.LPWSTR))),
                 COMMETHOD([], HRESULT, "GetDeviceIdConnectedTo", (["in"], P(w.LPWSTR)))]


class IDeviceTopology(IUnknown):
    _iid_ = GUID("{2A07407E-6497-4A18-9787-32F79BD0D98F}")
    _methods_ = [COMMETHOD([], HRESULT, "GetConnectorCount", (["in"], P(U))), COMMETHOD([], HRESULT, "GetConnector", (["in"], U), (["in"], P(P(IConnector))))]


def pareados():
    """[{id, nome, icone, ligado, som}], os conectados primeiro."""
    d, saida = ctypes.WinDLL("bthprops.cpl"), []
    d.BluetoothFindFirstDevice.restype = w.HANDLE
    d.BluetoothFindNextDevice.argtypes = [w.HANDLE, P(_Info)]
    d.BluetoothFindDeviceClose.argtypes = [w.HANDLE]
    i = _Info(tam=ctypes.sizeof(_Info))
    busca = _Busca(ctypes.sizeof(_Busca), True, True, False, True, False, 0, None)
    h = d.BluetoothFindFirstDevice(ctypes.byref(busca), ctypes.byref(i))
    if not h:
        return []
    while True:
        tipo = i.classe >> 8 & 31
        saida.append({"id": f"{i.addr:012x}", "nome": i.nome or "Aparelho", "icone": TIPOS.get(tipo, "bluetooth"), "ligado": bool(i.ligado), "som": tipo == 4})
        if not d.BluetoothFindNextDevice(h, ctypes.byref(i)):
            break
    d.BluetoothFindDeviceClose(h)
    return sorted(saida, key=lambda a: (not a["ligado"], not a["som"], a["nome"].lower()))


def _controles(addr):
    """As entradas de som (música e chamada) desse aparelho no Windows, mesmo com ele desconectado."""
    enum = comtypes.CoCreateInstance(CLSID_MMDeviceEnumerator, IMMDeviceEnumerator, comtypes.CLSCTX_INPROC_SERVER)
    achados = {}
    for fluxo in (0, 1):
        lista = enum.EnumAudioEndpoints(fluxo, 0xF)
        for n in range(lista.GetCount()):
            try:
                topo = lista.Item(n).Activate(IDeviceTopology._iid_, comtypes.CLSCTX_ALL, None).QueryInterface(IDeviceTopology)
                c, ident = P(IConnector)(), w.LPWSTR()
                topo.GetConnector(0, ctypes.byref(c))
                c.GetDeviceIdConnectedTo(ctypes.byref(ident))
                if ident.value and addr in ident.value.lower() and ident.value not in achados:
                    achados[ident.value] = enum.GetDevice(ident.value).Activate(IKsControl._iid_, comtypes.CLSCTX_ALL, None).QueryInterface(IKsControl)
            except (comtypes.COMError, OSError, ValueError):  # saída sem ligação física (cabo virtual)
                continue
    return list(achados.values())


def conectar(addr, liga, espera=10):
    """Conecta ou desconecta um aparelho de som pareado. Devolve se ficou como pedido."""
    if not any(a["id"] == addr and a["som"] for a in pareados()):
        return False
    pedido = _Prop(GUID("{7FA06C40-B8F6-4C7E-8556-E8C33A12E54D}"), 0 if liga else 1, 1)  # KSPROPSETID_BtAudio: religar / soltar
    for k in _controles(addr):
        try:
            k.KsProperty(ctypes.byref(pedido), ctypes.sizeof(pedido), None, 0, ctypes.byref(w.ULONG()))
        except comtypes.COMError:  # uma das partes (música ou chamada) já estava assim
            pass
    fim = time.monotonic() + espera
    while time.monotonic() < fim:
        if any(a["id"] == addr and a["ligado"] == liga for a in pareados()):
            return True
        time.sleep(.5)
    return False
