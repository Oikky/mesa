"""Contagem regressiva das telas do PC: o nome e a data escolhidos. Sem escolha é o próximo Ano Novo, e quem conta é a página."""
import re
from datetime import datetime

import desk


def valida(d):
    """{nome, quando} com nome de até 40 letras e uma data que existe, na hora deste PC; senão None."""
    nome, quando = (d.get("nome"), d.get("quando")) if isinstance(d, dict) else (None, None)
    if not isinstance(nome, str) or not isinstance(quando, str):
        return None
    nome = " ".join(nome.split())
    if not 0 < len(nome) <= 40 or not re.fullmatch(r"20\d\d-\d\d-\d\dT\d\d:\d\d", quando, re.ASCII):
        return None
    try:
        datetime.fromisoformat(quando)
    except ValueError:  # 30 de fevereiro, 25 horas
        return None
    return {"nome": nome, "quando": quando}


def guarda(nome, quando):
    """Os dois vazios (None) voltam pro Ano Novo. Devolve se valeu."""
    nova = valida({"nome": nome, "quando": quando})
    if not nova and not (nome is None and quando is None):
        return False
    data = desk.load()
    data.pop("contagem", None)
    desk._grava({**data, "contagem": nova} if nova else data)
    return True


def estado():
    """`tem`: alguma tela tem o widget. Os fogos saem em todas, mas só se alguém pôs a contagem."""
    data = desk.load()
    return {**(valida(data.get("contagem")) or {"nome": None, "quando": None}),
            "tem": any(i["id"] == "contagem" for itens in data["telas"].values() for i in itens)}
