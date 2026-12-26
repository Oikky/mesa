"""Bateria de cada lado do fone QCY ligado no notebook (o mesmo caminho do Fone.java do app do tablet).

O endereço BLE não é o do áudio: procura o anúncio 0x521C que cita o endereço do fone e lê a característica
0008 do serviço a001 = [esquerdo, direito, estojo], com o bit 7 = carregando.
"""
import asyncio
import json
import uuid
from pathlib import Path

from winrt.windows.devices.bluetooth import BluetoothCacheMode, BluetoothLEDevice
from winrt.windows.devices.bluetooth.advertisement import BluetoothLEAdvertisementWatcher, BluetoothLEScanningMode
from winrt.windows.devices.bluetooth.genericattributeprofile import GattCommunicationStatus

SERVICO = uuid.UUID("0000a001-0000-1000-8000-00805f9b34fb")
BATERIA = uuid.UUID("00000008-0000-1000-8000-00805f9b34fb")
# endereço de áudio -> endereço BLE. Fica em disco: o fone só se anuncia por pouco tempo (ao sair do estojo),
# e sem isso religar a Mesa com ele já no ouvido perdia os dois lados.
SALVOS = Path(__file__).resolve().parent.parent / "config" / "fone.json"


def _salvos():
    try:
        return json.loads(SALVOS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def e_dele(mac, dados):
    """No anúncio o endereço vem na ordem 2º 1º 3º 6º 5º 4º."""
    p = [mac[i:i + 2].lower() for i in range(0, 12, 2)]
    return "".join(p[i] for i in (1, 0, 2, 5, 4, 3)) in dados.hex()


def lados(v):
    """Campos da argola: os dois lados (pct = esquerdo, dir = direito) ou um só com "E"/"D". {} = não informa."""
    if len(v) < 2:
        return {}
    e, d = (b if 0 < b <= 100 else -1 for b in v[:2])  # carregando (bit 7) = no estojo, fora do ouvido
    if e >= 0 and d >= 0:
        return {"pct": e, "dir": d, "lado": ""}
    if e < 0 and d < 0:
        return {}
    return {"pct": max(e, d), "dir": -1, "lado": "E" if e >= 0 else "D"}


async def _procura(mac, espera=10):
    loop = asyncio.get_running_loop()
    achou = loop.create_future()

    def guarda(endereco):
        if not achou.done():
            achou.set_result(endereco)

    def chegou(_, ev):
        for m in ev.advertisement.manufacturer_data:
            if m.company_id == 0x521C and e_dele(mac, bytes(m.data)):
                loop.call_soon_threadsafe(guarda, ev.bluetooth_address)

    w = BluetoothLEAdvertisementWatcher()
    w.scanning_mode = BluetoothLEScanningMode.ACTIVE
    token = w.add_received(chegou)
    w.start()
    try:
        return await asyncio.wait_for(achou, espera)
    except TimeoutError:
        return None
    finally:
        w.stop()
        w.remove_received(token)


async def _le(endereco):
    aparelho = await BluetoothLEDevice.from_bluetooth_address_async(endereco)
    if not aparelho:
        return b""
    try:
        s = await aparelho.get_gatt_services_for_uuid_with_cache_mode_async(SERVICO, BluetoothCacheMode.UNCACHED)
        if s.status != GattCommunicationStatus.SUCCESS or not s.services.size:
            return b""
        servico = s.services.get_at(0)
        try:
            c = await servico.get_characteristics_for_uuid_async(BATERIA)
            if c.status != GattCommunicationStatus.SUCCESS or not c.characteristics.size:
                return b""
            r = await c.characteristics.get_at(0).read_value_with_cache_mode_async(BluetoothCacheMode.UNCACHED)
            return bytes(r.value) if r.status == GattCommunicationStatus.SUCCESS else b""
        finally:
            servico.close()
    finally:
        aparelho.close()


async def _tenta(endereco):
    try:
        return await asyncio.wait_for(_le(endereco), 15)
    except (TimeoutError, OSError):
        return b""


async def _bytes(mac):
    salvos = _salvos()
    if mac in salvos and (v := await _tenta(salvos[mac])):
        return v
    endereco = await _procura(mac)  # sem endereço salvo, ou ele mudou
    if not endereco:
        return b""
    v = await _tenta(endereco)
    if v:
        SALVOS.parent.mkdir(exist_ok=True)
        SALVOS.write_text(json.dumps({**salvos, mac: endereco}), encoding="utf-8")
    return v


def ler(mac):
    """Bloqueia até ~25 s: chamar só de uma thread de fundo."""
    return lados(asyncio.run(_bytes(mac)))
