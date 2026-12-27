"""Prateleira de jogos da tela do meio: lista em config/jogos.json, capas em config/jogos/."""

import json
import os
import re
import shutil
import time
import urllib.request
from functools import lru_cache
from pathlib import Path

import biblioteca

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


def escolhe(lista, steam, total=8):
    """Os 3 mais jogados, depois os últimos jogados; os de fora da Steam (Zelda) ficam sempre."""
    if not steam:
        return lista
    anotado = {str(j["id"]): j for j in lista}
    da_steam = {j["id"] for j in steam}
    fora = [j for j in lista if str(j["id"]) not in da_steam and int(j["id"]) > 2**32]
    todos = [{**j, "horas": max(j["horas"], anotado.get(j["id"], {}).get("horas") or 0)} for j in steam]
    topo = sorted(todos, key=lambda j: -j["horas"])[:3]
    resto = sorted((j for j in todos if j not in topo), key=lambda j: -j["ultimo"])
    return topo + resto[:total - 3 - len(fora)] + fora


NOMES = CAPAS / "nomes.json"
SOFTWARE = {str(g) for g in range(50, 61)}  # gêneros de programa na loja (utilitário, design...): não são jogos


def ficha(ident):
    """{nome, jogo} pela loja da Steam, perguntado uma vez só e guardado. None = sem resposta agora."""
    try:
        salvos = json.loads(NOMES.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        salvos = {}
    if ident not in salvos:
        url = f"https://store.steampowered.com/api/appdetails?appids={int(ident)}&l=brazilian"
        try:
            with urllib.request.urlopen(url, timeout=6) as r:
                d = json.load(r)[ident]  # perguntou demais: a loja responde null (TypeError)
        except (OSError, ValueError, KeyError, TypeError) as e:
            print(f"[jogos] {ident}: {e!r}")
            return None
        dados = d.get("data") or {}
        generos = {g["id"] for g in dados.get("genres", [])}
        # sem gênero nenhum é ferramenta (SteamVR)
        salvos[ident] = {"nome": dados.get("name", ""), "jogo": dados.get("type") == "game" and bool(generos) and not generos & SOFTWARE}
        CAPAS.mkdir(parents=True, exist_ok=True)
        NOMES.write_text(json.dumps(salvos, ensure_ascii=False, indent=1), encoding="utf-8")
    return salvos[ident]


def _vistos(conta):
    """{id: (última vez, horas)} do que a conta já abriu."""
    vistos = {}
    for m in re.finditer(r'"(\d+)"\s*\{([^{}]*)', conta.read_text(encoding="utf-8", errors="replace")):
        ultimo = re.search(r'"LastPlayed"\s+"(\d+)"', m[2])
        if ultimo:
            minutos = re.search(r'"Playtime"\s+"(\d+)"', m[2])
            vistos[m[1]] = (int(ultimo[1]), int(minutos[1]) // 60 if minutos else 0)
    return vistos


class SemLoja(Exception):
    """A loja não respondeu tudo; leva o que deu pra montar."""


_parcial = (0.0, [])  # (até quando não perguntar de novo, o que deu pra montar)


@lru_cache(maxsize=1)
def _steam(raiz, conta, _versao):
    """Jogos que a conta já abriu: horas e a última vez, com nome e capa (copiada pra config/jogos)."""
    vistos, sabe = _vistos(conta), biblioteca.fichas(raiz)
    saida, falhas = {}, 0

    def tenta(ident):
        """Põe o jogo na saída; quem não é jogo ou não tem capa fica de fora."""
        nonlocal falhas
        ultimo, horas = vistos[ident]
        capa = CAPAS / f"{ident}.jpg"
        if not capa.is_file():
            achou = biblioteca.capa(raiz, ident)
            if not achou:
                return
            CAPAS.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(achou, capa)
        f = sabe.get(ident) or ficha(ident)  # a loja só quando o arquivo da Steam não sabe
        falhas += f is None
        if f and f["jogo"]:
            saida[ident] = {"id": ident, "nome": f["nome"], "ultimo": ultimo, "horas": horas, "capa": capa.name}

    # os 3 mais jogados, mesmo parados há tempo, e os 12 últimos (sobra pros 3 saírem daqui também)
    for ordem, quantos in ((1, 3), (0, 12)):
        achados = 0
        for ident in sorted(vistos, key=lambda v: -vistos[v][ordem]):
            if achados == quantos or falhas == 3:  # loja fora do ar: não insiste jogo por jogo
                break
            if ident not in saida:
                tenta(ident)
            achados += ident in saida
    # os anotados em jogos.json contam pros mais jogados mesmo sem ter sido abertos há tempo
    for j in load():
        ident = str(j["id"])
        if ident in vistos and ident not in saida:
            saida[ident] = {"id": ident, "nome": j["nome"], "ultimo": vistos[ident][0], "horas": vistos[ident][1], "capa": j["capa"]}
    lista = list(saida.values())
    if falhas:
        raise SemLoja(lista)  # exceção não fica guardada no lru_cache: tenta de novo depois
    return lista


def _conta():
    """(pasta da Steam, arquivo da conta usada por último neste PC)"""
    import winreg
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Valve\Steam") as k:
        raiz = Path(winreg.QueryValueEx(k, "SteamPath")[0])
    return raiz, max(raiz.glob("userdata/*/config/localconfig.vdf"), key=lambda p: p.stat().st_mtime)


def steam():
    """O histórico da conta usada por último neste PC; sem Steam, nada."""
    global _parcial
    if time.monotonic() < _parcial[0]:
        return _parcial[1]
    try:
        raiz, conta = _conta()
        return _steam(raiz, conta, conta.stat().st_mtime)
    except SemLoja as e:
        _parcial = (time.monotonic() + 60, e.args[0])
        return _parcial[1]
    except (ImportError, OSError, ValueError, IndexError, KeyError) as e:
        print(f"[jogos] {e!r}")
        return []


def recentes():
    """A prateleira da tela de apps."""
    return escolhe(load(), steam())


_toda = {}  # id -> jogo, da última leitura da biblioteca (abrir e a capa consultam aqui)


def toda():
    """A biblioteca inteira, instalados primeiro e em ordem alfabética (demora na primeira vez: chamar numa thread)."""
    try:
        raiz, conta = _conta()
        lista = biblioteca.da_steam(raiz, conta, _vistos(conta))
    except (ImportError, OSError, ValueError) as e:  # sem Steam
        print(f"[jogos] {e!r}")
        lista = []
    lista += biblioteca.da_epic()
    # os de fora das lojas, anotados em jogos.json (Zelda)
    lista += [{"id": str(j["id"]), "nome": j["nome"], "horas": j.get("horas") or 0, "tem": True, "capa": f"/jogos/{j['capa']}"}
              for j in load() if int(j["id"]) > 2**32]
    lista.sort(key=lambda j: (not j["tem"], j["nome"].casefold()))
    global _toda
    _toda = {j["id"]: j for j in lista}
    return [{k: v for k, v in j.items() if k != "abre"} for j in lista]


def capa_da_steam(ident):
    if ident not in _toda or not ident.isdigit():
        return None
    try:
        return biblioteca.capa(_conta()[0], ident)
    except (ImportError, OSError, ValueError):
        return None


STEAM = {"loja": "steam://store/", "biblioteca": "steam://nav/games/details/", "desinstalar": "steam://uninstall/"}


def opcao(acao, ident):
    """Botão direito num jogo da Steam (ela confirma antes de desinstalar)."""
    if acao in STEAM and str(ident).isdigit() and int(ident) < 2**32:
        os.startfile(STEAM[acao] + str(ident))


def achar(ident):
    """Um jogo pra pôr na barra, com a capa guardada em config/jogos."""
    j = next((j for j in recentes() + load() if str(j["id"]) == ident), None)
    if not j and (origem := capa_da_steam(ident)):
        CAPAS.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(origem, CAPAS / f"{ident}.jpg")
        j = {**_toda[ident], "capa": f"{ident}.jpg"}
    return j


def abrir(ident):
    """Abre pela loja dele (que oferece instalar), e só o que está na lista (o id vem da página)."""
    if (_toda.get(ident) or {}).get("abre"):
        os.startfile(_toda[ident]["abre"])
        return True
    if ident not in _toda and not any(str(j["id"]) == ident for j in load() + recentes()):
        return False
    os.startfile(f"steam://rungameid/{ident}")
    return True
