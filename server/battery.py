"""Bateria do notebook e dos fones Bluetooth dele (pro widget da tela inicial)."""
import json
import subprocess
import threading
import time

import psutil

try:
    import fone
except ImportError:  # atualizou sem instalar as peças de Bluetooth: segue só com o número do Windows
    fone = None

# bateria dos fones: o Windows guarda no nó "Hands-Free AG" do aparelho (DEVPKEY_Bluetooth_Battery).
# shortcut: só fones (perfil Hands-Free); mouse/teclado BLE ficam de fora. O PowerShell leva 5–15 s,
# então roda numa thread a cada 2 min e o /widget só lê o último resultado.
PS = (
    "Get-PnpDevice -PresentOnly -Class System | Where-Object InstanceId -like 'BTHENUM*' | ForEach-Object { "
    "$b = (Get-PnpDeviceProperty -InstanceId $_.InstanceId -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' "
    "-ErrorAction SilentlyContinue).Data; if ($b -ne $null) { [pscustomobject]@{ "
    "name = ($_.FriendlyName -replace ' Hands-Free AG$', ''); pct = [int]$b; "
    "mac = [regex]::Match($_.InstanceId, '&0&([0-9A-F]{12})_').Groups[1].Value } } } | ConvertTo-Json -Compress"
)
EVERY = 60

_bt = []
_started = False


def parse(out):
    """Saída do ConvertTo-Json: nada, um objeto ou uma lista."""
    out = (out or "").strip()
    if not out:
        return []
    data = json.loads(out)
    items = data if isinstance(data, list) else [data]
    return [{"name": str(d["name"]), "pct": int(d["pct"]), **({"mac": str(d["mac"])} if d.get("mac") else {})}
            for d in items if d.get("name")]


def com_lados(d):
    """Fone QCY informa cada lado: troca o número único do Windows por eles (e o símbolo vira o dos foninhos)."""
    mac = d.pop("mac", None)
    try:
        lados = fone.ler(mac) if mac and fone else {}
    except Exception as e:  # sem Bluetooth LE, fora de alcance: fica o número do Windows
        print("[fone]", repr(e))
        lados = {}
    return {**d, **lados, "icon": "earbuds"} if lados else d


def _loop():
    global _bt
    while True:
        try:
            r = subprocess.run(["powershell", "-NoProfile", "-Command", PS], capture_output=True, text=True,
                               timeout=60, creationflags=subprocess.CREATE_NO_WINDOW)
            _bt = parse(r.stdout)
            _bt = [com_lados(d) for d in _bt]
        except Exception as e:
            print("[battery]", repr(e))
        time.sleep(EVERY)


def bluetooth(outputs):
    """Fones com bateria conhecida que estão conectados agora (aparecem entre as saídas de som ativas)."""
    global _started
    if not _started:
        _started = True
        threading.Thread(target=_loop, name="battery", daemon=True).start()
    return [d for d in _bt if any(d["name"].lower() in o.lower() for o in outputs)]


def laptop():
    b = psutil.sensors_battery()
    if not b:
        return None
    falta = b.secsleft if 0 < b.secsleft < 86400 and not b.power_plugged else None  # s até acabar, no palpite do Windows
    return {"pct": round(b.percent), "charging": bool(b.power_plugged), "falta": falta}

