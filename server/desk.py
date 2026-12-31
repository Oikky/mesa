"""Mesa nas telas do PC: quem pode abrir a página local e onde cada widget fica."""

import json
import re
import urllib.parse
from pathlib import Path

LOOPBACK = ("127.0.0.1", "::1")
PATH = Path(__file__).resolve().parent.parent / "config" / "desk.json"
GRID = {"meio": (34, 18), "note": (17, 8), "direita": (29, 15)}  # células de 2 cm, 2 cm livres embaixo


def _items(rows):
    return [dict(zip(("id", "x", "y", "w", "h"), r, strict=True)) for r in rows]


DEFAULT = {
    "meio": _items([("relogiao", 4, 6, 9, 5), ("calendario", 21, 3, 6, 6), ("relogio", 21, 9, 6, 6),
                    ("cartao", 27, 3, 6, 9), ("baterias", 27, 12, 6, 3)]),
    "note": _items([("pc", 1, 1, 9, 4), ("rede", 1, 5, 9, 2), ("clima", 10, 1, 6, 2), ("tarefas", 10, 3, 6, 4)]),
    "direita": _items([("mixer", 1, 1, 16, 12), ("cartao", 18, 1, 10, 4), ("saidas", 18, 5, 10, 3),
                       ("eq", 18, 8, 10, 4), ("call", 18, 12, 10, 3)]),
}


# os padrões das laterais até 28/12/2026: quem mexeu em qualquer tela ficou com eles salvos sem ter escolhido
VELHOS = {"direita": _items([("mixer", 2, 0, 15, 8), ("vinil", 17, 0, 10, 8), ("saidas", 2, 8, 15, 3), ("eq", 17, 8, 10, 3),
                        ("pads", 2, 11, 6, 4), ("fila", 8, 11, 9, 4), ("call", 17, 11, 10, 4)]),
          "note": _items([("clima", 1, 0, 7, 3), ("pc", 8, 0, 8, 3), ("tarefas", 1, 3, 7, 5), ("rede", 8, 3, 8, 3),
                          ("energia", 8, 6, 8, 2)])}

WIDGETS = {i["id"] for itens in DEFAULT.values() for i in itens} | {"noru", "vinil", "pads", "fila", "energia", "vistos", "contagem", "notas"}  # os de fora do padrão entram pela galeria


def known_id(tela, ident):
    """Qualquer widget (ou app solto) pode ir pra qualquer tela; cada um aparece uma vez por tela."""
    if tela not in GRID or not isinstance(ident, str):
        return False
    return ident in WIDGETS or (ident.startswith("app:") and len(ident) <= 60)


def valid(tela, items):
    """Widgets conhecidos, dentro da grade e sem se sobrepor (pode faltar qualquer um: tirar é permitido)."""
    if tela not in GRID or not isinstance(items, list):
        return False
    cols, rows = GRID[tela]
    seen, cells = set(), set()
    for it in items:
        if not isinstance(it, dict) or not known_id(tela, it.get("id")) or it["id"] in seen:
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
    return True


LUZES = ("tons", "cores")  # luzes do fundo: claros e escuros da cor da capa, ou os vários tons vivos dela


def luzes(modo):
    """Guarda o modo das luzes; devolve se valeu."""
    if modo not in LUZES:
        return False
    _grava({**load(), "luzes": modo})
    return True


FLUIDEZ = ("leve", "suave", "maxima")  # ritmo do que se mexe: passo de 40 ms, até 72 por segundo, ou todo quadro do monitor


def fluidez(modo):
    """Guarda o ritmo das telas; devolve se valeu."""
    if modo not in FLUIDEZ:
        return False
    _grava({**load(), "fluidez": modo})
    return True


LAYOUTS = ("mesa", "vinil")  # tela do meio: os widgets, ou uma cena inteira no lugar deles


def layout(nome):
    """Guarda o layout da tela do meio, sem tocar na posição dos widgets; devolve se valeu."""
    if nome not in LAYOUTS:
        return False
    _grava({**load(), "layout": nome})
    return True


CAPSULA = PATH.parent / "capsula.on"  # existe = o app das telas põe a pílula em cima das janelas (fundo/capsula.cjs)
ILHA = PATH.parent / "ilha.on"  # existe = o app das telas abre a Ilha Flutuante (fundo/ilha.cjs)


def liga(arquivo, sim):
    if sim:
        arquivo.touch()
    else:
        arquivo.unlink(missing_ok=True)


def endereco(texto):
    """O que foi digitado na busca: um site abre direto, o resto vai pro Google."""
    texto = str(texto or "").strip()[:300]
    if not texto:
        return None
    if re.fullmatch(r"(https?://)?[\w-]+(\.[\w-]+)*\.[a-zA-Z]{2,}(:\d+)?([/?#]\S*)?", texto):
        return texto if texto.startswith("http") else "https://" + texto
    return "https://www.google.com/search?q=" + urllib.parse.quote_plus(texto)


def _grava(data):
    PATH.parent.mkdir(exist_ok=True)
    tmp = PATH.with_suffix(".tmp")  # troca de uma vez: queda no meio não corta o arquivo
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(PATH)


def load():
    try:
        data = json.loads(PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    data = data if isinstance(data, dict) else {}
    telas = data.get("telas") if isinstance(data.get("telas"), dict) else {}
    out = {}
    for t, default in DEFAULT.items():
        items = telas.get(t)
        if isinstance(items, list):  # widget que saiu do programa não estraga o resto
            items = [i for i in items if isinstance(i, dict) and known_id(t, i.get("id"))]
        if items == VELHOS.get(t):
            items = default
        # tela esvaziada de propósito fica vazia; lixo que sobrou vazio volta ao padrão
        out[t] = items if valid(t, items) and (items or telas.get(t) == []) else default
    city = data.get("cidade")
    escolha = {"contagem": data["contagem"]} if isinstance(data.get("contagem"), dict) else {}  # quem confere é o contagem.py
    return {**escolha, "telas": out, "cidade": city if isinstance(city, str) else "",
            "luzes": data["luzes"] if data.get("luzes") in LUZES else LUZES[0],
            "fluidez": data["fluidez"] if data.get("fluidez") in FLUIDEZ else FLUIDEZ[0],
            "layout": data["layout"] if data.get("layout") in LAYOUTS else LAYOUTS[0]}


def save(tela, items):
    if not valid(tela, items):
        return False
    data = load()
    data["telas"][tela] = [{k: i[k] for k in ("id", "x", "y", "w", "h")} for i in items]
    _grava(data)
    return True


def is_local(client_host, host):
    """Pedido do próprio PC; o Host conferido barra site de fora apontando pro 127.0.0.1."""
    name = (host or "").rsplit(":", 1)[0]
    return client_host in LOOPBACK and name in ("127.0.0.1", "localhost", "[::1]")
