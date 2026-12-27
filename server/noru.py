"""Quarto da Noru: o que o app 3D dela lê em GET /noru/estado (onde ficar e de que cor)."""

import re
from pathlib import Path

AQUI = Path("C:/Noru").exists()  # sem a Noru neste PC (amigos), as telas nem mostram o que é dela
COR = re.compile(r"#[0-9a-f]{6}")
estado = {"rect": None, "cores": ["#c4532f", "#893a21"]}  # cor padrão do fundo (fundo.js) até a tela mandar


def rect(msg):
    """Retângulo do widget `noru` em px da página, vindo da tela do PC; lixo é ignorado."""
    r = {k: msg.get(k) for k in ("x", "y", "w", "h", "vw", "vh")}
    if msg.get("tela") in ("meio", "note", "direita") and all(
            type(v) in (int, float) and 0 <= v < 100_000 for v in r.values()):
        estado["rect"] = {"tela": msg["tela"], **{k: round(v, 1) for k, v in r.items()}}
        # onde fica na tela do Windows, em px de verdade (só quando a página roda no app fundo/)
        tela = {k: msg.get(k) for k in ("sx", "sy", "sw", "sh")}
        if all(type(v) is int and abs(v) < 100_000 for v in tela.values()):
            estado["rect"].update(tela)


def cores(lista):
    if isinstance(lista, list) and 2 <= len(lista) <= 4 and all(isinstance(c, str) and COR.fullmatch(c) for c in lista):
        estado["cores"] = lista


def agora(grave, media=None):
    st = {**estado, "grave": round(min(1.0, max(0.0, grave)), 3)}
    if media and media.get("active"):  # a faixa que vai na tela do PC dela
        st["musica"] = {"titulo": media.get("title") or "", "artista": media.get("artist") or "",
                        "tocando": bool(media.get("playing")), "capa": media.get("art")}
    return st
