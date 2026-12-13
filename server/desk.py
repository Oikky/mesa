"""Mesa nas telas do PC: quem pode abrir a página local e onde cada widget fica."""

import json
from pathlib import Path

LOOPBACK = ("127.0.0.1", "::1")
PATH = Path(__file__).resolve().parent.parent / "config" / "desk.json"
GRID = {"meio": (34, 18), "note": (17, 8), "direita": (29, 15)}  # células de 2 cm, 2 cm livres embaixo


def _items(rows):
    return [dict(zip(("id", "x", "y", "w", "h"), r, strict=True)) for r in rows]


DEFAULT = {
    "meio": _items([("cartao", 4, 1, 26, 8), ("calendario", 4, 10, 6, 6), ("baterias", 11, 10, 12, 6),
                    ("relogio", 24, 10, 6, 6), ("atalhos", 4, 16, 26, 2)]),
    "note": _items([("pc", 0, 0, 9, 4), ("tarefas", 0, 4, 9, 4), ("clima", 9, 0, 8, 3),
                    ("rede", 9, 3, 8, 3), ("energia", 9, 6, 8, 2)]),
    "direita": _items([("mixer", 0, 0, 16, 11), ("saidas", 0, 11, 16, 2), ("eq", 0, 13, 16, 2),
                       ("pads", 17, 0, 12, 8), ("fila", 17, 8, 12, 4), ("call", 17, 12, 12, 3)]),
}


def valid(tela, items):
    """Widgets conhecidos da tela, dentro da grade e sem se sobrepor."""
    if tela not in GRID or not isinstance(items, list):
        return False
    cols, rows = GRID[tela]
    known = {i["id"] for i in DEFAULT[tela]}
    seen, cells = set(), set()
    for it in items:
        if not isinstance(it, dict) or it.get("id") not in known or it["id"] in seen:
            return False
        v = [it.get(k) for k in ("x", "y", "w", "h")]
        if any(type(n) is not int for n in v):
            return False
        x, y, w, h = v
        if x < 0 or y < 0 or w < 1 or h < 1 or x + w > cols or y + h > rows:
            return False
        area = {(i, j) for i in range(x, x + w) for j in range(y, y + h)}
        if area & cells:
            return False
        cells |= area
        seen.add(it["id"])
    return seen == known


def load():
    try:
        data = json.loads(PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    data = data if isinstance(data, dict) else {}
    telas = data.get("telas") if isinstance(data.get("telas"), dict) else {}
    city = data.get("cidade")
    return {"telas": {t: telas[t] if valid(t, telas.get(t)) else d for t, d in DEFAULT.items()},
            "cidade": city if isinstance(city, str) else ""}


def save(tela, items):
    if not valid(tela, items):
        return False
    data = load()
    data["telas"][tela] = [{k: i[k] for k in ("id", "x", "y", "w", "h")} for i in items]
    PATH.parent.mkdir(exist_ok=True)
    PATH.write_text(json.dumps(data, indent=2), encoding="utf-8")
    return True


def is_local(client_host, host):
    """Pedido do próprio PC; o Host conferido barra site de fora apontando pro 127.0.0.1."""
    name = (host or "").rsplit(":", 1)[0]
    return client_host in LOOPBACK and name in ("127.0.0.1", "localhost", "[::1]")
