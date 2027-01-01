import asyncio
from pathlib import Path

import bloqueio


def test_lista_do_que_a_mesa_abre_ao_ligar(tmp_path, monkeypatch):
    monkeypatch.setattr(bloqueio, "LISTA", tmp_path / "aquece.txt")
    bloqueio.anota()
    lista = bloqueio.LISTA.read_text(encoding="utf-8").splitlines()
    assert {asyncio.__spec__.cached, asyncio.__spec__.origin} & set(lista) and str(bloqueio.ROOT / "web" / "desk" / "main.js") in lista
    # o serviço só lê do disco, caminho inteiro (Vigia.cs, Aquece)
    assert all(f[1:3] == ":\\" and Path(f).is_file() for f in lista)
