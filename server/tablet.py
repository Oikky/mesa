"""O que toca no tablet, mandado pelo app Android (POST /tablet), pra aparecer no cartão das telas do PC."""

import base64
import binascii
import hashlib
import math

VALE = 10  # s sem notícia do tablet: some da tela do PC
ARTE_MAX = 1_000_000

estado = {"dados": None, "ts": 0.0, "arte": None, "chave": None, "mostrando": False}
pedidos = []  # botões apertados no PC, entregues na próxima chamada do tablet


def _seg(v):
    return float(v) if type(v) in (int, float) and math.isfinite(v) and v >= 0 else 0.0


ANEIS_VELHO = 90  # o app manda a cada 30 s
ICONES = {"tablet", "pencil", "headphones", "earbuds"}
_aneis = {"lista": [], "ts": 0.0}


def _pct(v):
    return v if type(v) is int and 0 <= v <= 100 else -1


def recebe_aneis(d, agora):
    """Baterias do tablet e do que está ligado nele (fone com os dois lados: pct = esquerdo, dir = direito)."""
    lista = d.get("aneis") if isinstance(d, dict) else None
    _aneis["lista"] = [{
        "icon": a.get("icon") if a.get("icon") in ICONES else "headphones",
        "name": str(a.get("name") or "")[:40], "pct": _pct(a.get("pct")), "charging": a.get("charging") is True,
        "dir": _pct(a.get("dir")), "lado": a.get("lado") if a.get("lado") in ("E", "D") else "",
    } for a in (lista if isinstance(lista, list) else [])[:6] if isinstance(a, dict)]
    _aneis["ts"] = agora


def aneis(agora):
    return _aneis["lista"] if agora - _aneis["ts"] < ANEIS_VELHO else []


def recebe(d, agora):
    """Guarda o estado do tablet e devolve o que ele tem que fazer: {"cmd": [...], "falta": mandar a capa}."""
    d = d if isinstance(d, dict) else {}
    estado["dados"] = {
        "title": str(d.get("title") or "")[:300], "artist": str(d.get("artist") or "")[:300],
        "source": str(d.get("source") or "Tablet")[:80], "playing": d.get("playing") is True,
        "position": _seg(d.get("pos")), "duration": _seg(d.get("dur")),
    }
    estado["ts"] = agora
    chave = str(d.get("artKey") or "")[:400]
    if d.get("art"):
        try:
            foto = base64.b64decode(str(d["art"]), validate=True)
        except (binascii.Error, ValueError):
            foto = b""
        if foto.startswith(b"\xff\xd8") and len(foto) <= ARTE_MAX:
            estado["arte"] = ("tab" + hashlib.sha1(foto).hexdigest()[:12], foto)
            estado["chave"] = chave
    if not chave:
        estado["arte"] = estado["chave"] = None
    resposta = {"cmd": list(pedidos), "falta": bool(chave) and chave != estado["chave"]}
    pedidos.clear()
    return resposta


def escolhe(pc, agora):
    """O que a tela do PC mostra, na mesma regra do widget do tablet: PC tocando ganha; senão, o tablet se
    estiver tocando ou se o PC não tiver nada."""
    t = estado["dados"] if agora - estado["ts"] < VALE else None
    mostra = bool(t and t["title"] and not pc.get("playing") and (t["playing"] or not pc.get("title")))
    estado["mostrando"] = mostra
    if not mostra:
        pedidos.clear()
        return pc
    pos = t["position"] + (agora - estado["ts"] if t["playing"] else 0)
    arte = estado["arte"]
    return {**t, "active": True, "position": round(pos, 1), "art": f"/art/{arte[0]}" if arte else None}


def pedir(a):
    if a in ("toggle", "next", "prev") and len(pedidos) < 5:
        pedidos.append(a)


def arte(nome):
    a = estado["arte"]
    return (a[1], "image/jpeg") if a and a[0] == nome else None
