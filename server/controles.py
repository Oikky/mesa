"""O painel rápido da barra: Wi-Fi, Bluetooth, modo avião e brilho da tela do notebook.

Bloqueia (até ~2 s nos rádios): chamar sempre de uma thread de fundo.
"""
import ctypes
import json
import subprocess
import threading

import comtypes
import comtypes.client
from comtypes import GUID, HRESULT, STDMETHOD, IUnknown

import wifi

RADIOS = {"wifi": "WiFi", "bt": "Bluetooth"}
# Wi-Fi e Bluetooth pelo Windows.Devices.Radios. Pelo PowerShell do Windows e não pelo pacote winrt dele: instalar mais um
# puxava versão nova de todos os outros, que a Mesa ligada está usando
PS = r"""
$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Runtime.WindowsRuntime
[void][Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
$m=([System.WindowsRuntimeSystemExtensions].GetMethods()|?{$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'})[0]
function Espera($op,$tipo){$t=$m.MakeGenericMethod($tipo).Invoke($null,@($op));[void]$t.Wait(8000);$t.Result}
[void](Espera ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]))
$rs=Espera ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
"""
MUDA = "foreach($r in $rs){{if($r.Kind -eq '{0}'){{[void](Espera ($r.SetStateAsync('{1}')) ([Windows.Devices.Radios.RadioAccessStatus]))}}}}\n"
LE = "ConvertTo-Json -Compress @($rs|%{@{k=\"$($_.Kind)\";on=($_.State -eq 'On')}})"
_um = threading.Lock()  # um pedido de cada vez: dois cliques seguidos não se atropelam


def _com():
    try:
        comtypes.CoInitializeEx(0)
    except OSError:  # a thread já tinha COM ligado de outro jeito: serve
        pass


class _Avioes(IUnknown):
    """O modo avião do Windows (interface não documentada, a mesma do botão dele)."""
    _iid_ = GUID("{db3afbfb-08e6-46c6-aa70-bf9a34c30ab7}")
    _methods_ = [STDMETHOD(HRESULT, "IsRMSupported", [ctypes.c_void_p]), STDMETHOD(HRESULT, "GetUIRadioInstances", [ctypes.c_void_p]),
                 STDMETHOD(HRESULT, "GetSystemRadioState", [ctypes.POINTER(ctypes.c_int)] * 3),
                 STDMETHOD(HRESULT, "SetSystemRadioState", [ctypes.c_int])]


def _aviao():
    return comtypes.CoCreateInstance(GUID("{581333F6-28DB-41BE-BC7A-FF201F12F3F6}"), _Avioes, comtypes.CLSCTX_LOCAL_SERVER)


SEM_SUPORTE = -2147217396  # WBEM_E_NOT_SUPPORTED: nenhum monitor deste PC muda o brilho pelo Windows


def _wmi(classe):
    try:
        return list(comtypes.client.CoGetObject("winmgmts:root/wmi", dynamic=True).ExecQuery(f"SELECT * FROM {classe}"))
    except comtypes.COMError as e:
        if e.hresult == SEM_SUPORTE:
            return []
        raise


def _roda(*args):
    r = subprocess.run(args, capture_output=True, text=True, errors="replace", timeout=20, creationflags=subprocess.CREATE_NO_WINDOW)
    return r.stdout


def le_radios(saida):
    """O que o PowerShell respondeu -> {"wifi": True, "bt": False}; rádio que o PC não tem fica de fora."""
    try:
        lista = json.loads(saida)
    except ValueError:
        return {}
    nomes = {v: k for k, v in RADIOS.items()}
    return {nomes[r["k"]]: bool(r["on"]) for r in lista if r.get("k") in nomes}


def _parte(ler):
    try:
        return ler()
    except (OSError, NameError, AttributeError, comtypes.COMError, subprocess.TimeoutExpired) as e:
        print("[controles]", repr(e))
        return None


def _le_aviao():
    v = [ctypes.c_int() for _ in range(3)]
    _aviao().GetSystemRadioState(*v)
    return v[0].value == 0


def _le_brilho():
    telas = _wmi("WmiMonitorBrightness")
    return telas[0].Properties_("CurrentBrightness").Value if telas else None


def estado(muda=""):
    """Tudo de uma vez; None no que este PC não tem. `muda`: comando do PowerShell pra rodar antes de ler os rádios."""
    with _um:
        _com()
        radios = le_radios(_parte(lambda: _roda("powershell", "-NoProfile", "-NonInteractive", "-Command", PS + muda + LE)) or "")
        return {"wifi": radios.get("wifi"), "bt": radios.get("bt"), "aviao": _parte(_le_aviao), "brilho": _parte(_le_brilho),
                "rede": _parte(wifi.atual) or "" if radios.get("wifi") else ""}


def radio(qual, liga):
    """Liga ou desliga "wifi", "bt" ou "aviao" e devolve o estado novo."""
    if qual == "aviao":
        with _um:
            _com()
            _parte(lambda: _aviao().SetSystemRadioState(0 if liga else 1))
        return estado()
    return estado(MUDA.format(RADIOS[qual], "On" if liga else "Off"))


def brilho(v):
    """Só a tela do próprio notebook: monitor externo não obedece ao Windows."""
    _com()

    def poe():
        for t in _wmi("WmiMonitorBrightnessMethods"):
            p = t.Methods_("WmiSetBrightness").InParameters.SpawnInstance_()
            p.Properties_("Timeout").Value, p.Properties_("Brightness").Value = 0, max(5, min(100, int(v)))  # 5: nunca apaga de vez
            t.ExecMethod_("WmiSetBrightness", p)
    _parte(poe)
