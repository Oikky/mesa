"""Bateria do notebook e dos fones Bluetooth dele (pro widget da tela inicial)."""
import ctypes
import re
import threading
import time

import psutil
from comtypes import GUID
from pycaw.api.mmdeviceapi.depend.structures import PROPERTYKEY

try:
    import fone
except ImportError:  # atualizou sem instalar as peças de Bluetooth: segue só com o número do Windows
    fone = None

EVERY = 60

_bt = []
_saidas = []  # nomes das saídas de som ligadas agora
_started = False


def _chave(guid, pid):
    k = PROPERTYKEY()
    k.fmtid, k.pid = GUID(guid), pid
    return k


NOME, CARGA = _chave("{A45C254E-DF1C-4EFD-8020-67D146A850E0}", 14), _chave("{104EA319-6EE2-4701-BD47-8DDBF425BBE5}", 2)


def aparelho(ident, nome, carga):
    """Um nó Bluetooth do Windows -> {name, pct, mac}; None se não informa bateria."""
    if not carga or not nome:
        return None
    mac = re.search(r"&0&([0-9A-F]{12})_", ident)
    return {"name": nome.decode("utf-16-le").rstrip("\0").removesuffix(" Hands-Free AG"), "pct": carga[0], **({"mac": mac[1]} if mac else {})}


def fones():
    """Bateria dos fones: o Windows guarda no nó "Hands-Free AG" do aparelho (mesmo desligado, fica a última).
    shortcut: só fones (perfil Hands-Free); mouse/teclado BLE ficam de fora."""
    c, n = ctypes.WinDLL("cfgmgr32"), ctypes.c_ulong()
    presentes = 0x101  # só os do BTHENUM, e presentes
    if c.CM_Get_Device_ID_List_SizeW(ctypes.byref(n), "BTHENUM", presentes):
        return []
    ids = ctypes.create_unicode_buffer(n.value)
    c.CM_Get_Device_ID_ListW("BTHENUM", ids, n, presentes)

    def le(no, chave):
        tipo, buf, tam = ctypes.c_ulong(), ctypes.create_string_buffer(512), ctypes.c_ulong(512)
        erro = c.CM_Get_DevNode_PropertyW(no, ctypes.byref(chave), ctypes.byref(tipo), buf, ctypes.byref(tam), 0)
        return None if erro else buf.raw[:tam.value]

    saida = []
    for ident in filter(None, ids[:].split("\0")):
        no = ctypes.c_ulong()
        if c.CM_Locate_DevNodeW(ctypes.byref(no), ident, 0) == 0:
            saida.append(aparelho(ident, le(no, NOME), le(no, CARGA)))
    return [d for d in saida if d]


def ligado(d):
    """O fone está conectado agora? (aparece entre as saídas de som ativas)"""
    return any(d["name"].lower() in o.lower() for o in _saidas)


def com_lados(d):
    """Fone QCY informa cada lado: troca o número único do Windows por eles (e o símbolo vira o dos foninhos)."""
    mac = d.pop("mac", None)
    try:
        lados = fone.ler(mac) if mac and fone and ligado(d) else {}  # desligado, o rádio procurava 25 s por minuto à toa
    except Exception as e:  # sem Bluetooth LE, fora de alcance: fica o número do Windows
        print("[fone]", repr(e))
        lados = {}
    return {**d, **lados, "icon": "earbuds"} if lados else d


def _loop():
    global _bt
    while True:
        try:
            _bt = fones()
            _bt = [com_lados(d) for d in _bt]
        except Exception as e:
            print("[battery]", repr(e))
        time.sleep(EVERY)


def bluetooth(outputs):
    """Fones com bateria conhecida que estão conectados agora (aparecem entre as saídas de som ativas)."""
    global _started, _saidas
    _saidas = outputs
    if not _started:
        _started = True
        threading.Thread(target=_loop, name="battery", daemon=True).start()
    return [d for d in _bt if ligado(d)]


def laptop():
    b = psutil.sensors_battery()
    if not b:
        return None
    falta = b.secsleft if 0 < b.secsleft < 86400 and not b.power_plugged else None  # s até acabar, no palpite do Windows
    return {"pct": round(b.percent), "charging": bool(b.power_plugged), "falta": falta}

