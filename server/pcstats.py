"""Tela do PC e do dia: uso da máquina, clima (Open-Meteo) e tarefas."""
import ctypes
import http.client
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

import psutil

TAREFAS = Path(__file__).resolve().parent.parent / "config" / "tarefas.json"
EXEMPLOS = ["Beber um copo d'água", "Arrumar a mesa por 5 minutos", "Separar as tarefas da escola",
            "Escrever aqui as suas"]


_gpu = (0.0, None)


def gpu():
    """De 10 em 10 s: consultar toda hora mantém a placa do notebook acordada (e o mouse engasga)."""
    global _gpu
    if time.monotonic() - _gpu[0] >= 10:
        _gpu = (time.monotonic(), _read_gpu())
    return _gpu[1]


def _read_gpu():
    """O mesmo que o nvidia-smi pergunta, sem abrir um programa a cada vez. Abre e fecha como ele, pra não segurar a placa acordada."""
    try:
        nv = ctypes.WinDLL("nvml.dll")
    except OSError:  # sem placa NVIDIA
        return None
    placa, uso, temp = ctypes.c_void_p(), (ctypes.c_uint * 2)(), ctypes.c_uint()  # uso: da placa e da memória dela, em %
    try:
        if (nv.nvmlInit_v2() or nv.nvmlDeviceGetHandleByIndex_v2(0, ctypes.byref(placa)) or
                nv.nvmlDeviceGetUtilizationRates(placa, uso) or nv.nvmlDeviceGetTemperature(placa, 0, ctypes.byref(temp))):
            return None
    finally:
        nv.nvmlShutdown()
    return {"uso": uso[0], "temp": temp.value}


def disks():
    out = []
    for p in psutil.disk_partitions():
        if "fixed" not in p.opts:
            continue
        try:
            u = psutil.disk_usage(p.mountpoint)
        except OSError:
            continue
        out.append({"nome": p.mountpoint.rstrip("\\"), "pct": round(u.percent), "livre": round(u.free / 1e9)})
    return out


def machine():
    n = psutil.net_io_counters()
    return {"cpu": round(psutil.cpu_percent()), "ram": round(psutil.virtual_memory().percent),
            "gpu": gpu(), "discos": disks(), "bytes": [n.bytes_recv, n.bytes_sent]}


def _get(url, params):
    with urllib.request.urlopen(f"{url}?{urllib.parse.urlencode(params)}", timeout=10) as r:
        return json.load(r)


def weather(city):
    """{cidade, temp, code, max, min}; ou {erro} pro widget mostrar."""
    if not city:
        return {"erro": "Cidade não escolhida"}
    try:
        place = _get("https://geocoding-api.open-meteo.com/v1/search", {"name": city, "count": 1, "language": "pt"})
        if not place.get("results"):
            return {"erro": f"Não achei {city}"}
        p = place["results"][0]
        d = _get("https://api.open-meteo.com/v1/forecast", {
            "latitude": p["latitude"], "longitude": p["longitude"], "timezone": "auto", "forecast_days": 1,
            "current": "temperature_2m,weather_code", "daily": "temperature_2m_max,temperature_2m_min,sunrise,sunset"})
        return {"cidade": p["name"], "temp": round(d["current"]["temperature_2m"]), "code": d["current"]["weather_code"],
                "max": round(d["daily"]["temperature_2m_max"][0]), "min": round(d["daily"]["temperature_2m_min"][0]),
                "nasce": d["daily"]["sunrise"][0][-5:], "poe": d["daily"]["sunset"][0][-5:]}
    except (OSError, http.client.HTTPException, ValueError, KeyError, IndexError, TypeError):
        return {"erro": "Sem internet"}


# códigos WMO do Open-Meteo: até qual vai cada ícone
CEU = ((1, "sun"), (2, "cloud-sun"), (3, "cloud"), (48, "cloud-fog"), (67, "cloud-rain"), (77, "snowflake"), (82, "cloud-rain"),
       (86, "snowflake"), (99, "cloud-lightning"))


def pra_ilha(d, hora):
    """O clima já lido, do jeito que a ilha espera: {graus, icone, codigo}; None sem leitura. `hora` = "HH:MM"."""
    if not d or "temp" not in d:
        return None
    icone = next((i for ate, i in CEU if d["code"] <= ate), "cloud")
    if not d["nasce"] <= hora < d["poe"]:
        icone = {"sun": "moon", "cloud-sun": "cloud"}.get(icone, icone)
    return {"graus": d["temp"], "icone": icone, "codigo": d["code"]}


def _raw():
    try:
        data = json.loads(TAREFAS.read_text(encoding="utf-8"))
    except FileNotFoundError:
        data = [{"texto": t, "feita": False} for t in EXEMPLOS]
        _write(data)
    except (OSError, ValueError):
        return []
    return data if isinstance(data, list) else []


def _write(data):
    TAREFAS.parent.mkdir(exist_ok=True)
    tmp = TAREFAS.with_suffix(".tmp")  # troca de uma vez: queda no meio não corta o arquivo
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(TAREFAS)


def tarefas():
    return [{"texto": str(t["texto"]), "feita": bool(t.get("feita"))} for t in _raw() if isinstance(t, dict) and t.get("texto")]


def marcar(i, done):
    data = tarefas()
    if type(i) is int and 0 <= i < len(data):
        data[i]["feita"] = bool(done)
        _write(data)
