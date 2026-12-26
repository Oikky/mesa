"""Prateleira de jogos da tela do meio: lista em config/jogos.json, capas em config/jogos/."""

import json
import os
from pathlib import Path

CONFIG = Path(__file__).resolve().parent.parent / "config"
LISTA, CAPAS = CONFIG / "jogos.json", CONFIG / "jogos"


def load():
    """[{id, nome, horas, capa}], do mais jogado pro menos; arquivo faltando ou torto = sem prateleira."""
    try:
        data = json.loads(LISTA.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(data, list):
        return []
    return [j for j in data if isinstance(j, dict) and str(j.get("id", "")).isdigit() and j.get("nome") and j.get("capa")]


def abrir(ident):
    """Abre pela Steam, e só o que está na lista (o id vem da página)."""
    if not any(str(j["id"]) == ident for j in load()):
        return False
    os.startfile(f"steam://rungameid/{ident}")
    return True
