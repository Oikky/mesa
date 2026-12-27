"""A biblioteca inteira de jogos deste PC, lida do que a Steam e a Epic já guardam em arquivo (sem senha, sem internet).

Steam: os jogos da conta usada por último (userdata), nome e tipo (appcache/appinfo) e capa (appcache/librarycache).
Epic: o catálogo da conta (catcache.bin) e o que está instalado (Manifests).
Formatos internos deles: se um dia mudarem, a lista encolhe em vez de quebrar a tela.
"""
import base64
import json
import os
import re
import struct
from functools import lru_cache
from pathlib import Path

SOFTWARE = set(range(50, 61))  # gêneros de programa na Steam (utilitário, design...): não são jogos
EPIC = Path(os.environ.get("ProgramData", r"C:\ProgramData")) / "Epic" / "EpicGamesLauncher" / "Data"
FORA = {"480"}  # Spacewar: jogo de teste da Steam, todo mundo "tem"


def _nos(b, p, nomes):
    """Um nó do VDF binário: ({chave: valor}, onde acaba)."""
    d = {}
    while (tipo := b[p]) != 8:
        chave = nomes[struct.unpack_from("<I", b, p + 1)[0]]
        p += 5
        if tipo == 0:
            d[chave], p = _nos(b, p, nomes)
        elif tipo == 1:
            fim = b.index(0, p)
            d[chave], p = b[p:fim].decode("utf-8", "replace"), fim + 1
        elif tipo in (2, 3, 4, 6):
            d[chave], p = struct.unpack_from("<I", b, p)[0], p + 4
        elif tipo in (7, 10):
            d[chave], p = struct.unpack_from("<Q", b, p)[0], p + 8
        else:
            raise ValueError(f"tipo {tipo}")
    return d, p + 1


def le_appinfo(b):
    """{id: {nome, tipo, jogo}} de um pedaço do appinfo (cabeçalho de 44 bytes, índice, nomes das chaves, fichas)."""
    quantos, indice, _, textos = struct.unpack_from("<4I", b, 16)
    nomes = [t.decode("utf-8", "replace") for t in b[44 + indice:44 + indice + textos].split(b"\0")]
    saida = {}
    for i in range(quantos):
        ident, onde = struct.unpack_from("<2I", b, 44 + i * 80)
        ficha = _nos(b, 44 + indice + textos + onde + 20, nomes)[0].get("appinfo", {}).get("common", {})
        tipo = str(ficha.get("type", "")).lower()
        generos = ficha.get("genres")
        programa = isinstance(generos, dict) and bool(SOFTWARE & set(generos.values()))
        if ficha.get("name"):
            saida[str(ident)] = {"nome": ficha["name"], "tipo": tipo, "jogo": tipo == "game" and not programa}
    return saida


@lru_cache(maxsize=600)
def _pedaco(arquivo, _versao):
    try:
        return le_appinfo(arquivo.read_bytes())
    except (OSError, ValueError, IndexError, struct.error) as e:
        print(f"[biblioteca] {arquivo.name}: {e!r}")
        return {}


def fichas(raiz):
    """O que a Steam sabe de cada jogo. Só relê o pedaço que mudou."""
    saida = {}
    for f in (raiz / "appcache" / "appinfo").glob("*.vdf"):
        saida.update(_pedaco(f, f.stat().st_mtime_ns))
    return saida


def pastas(raiz):
    """As pastas de jogos (outros discos também)."""
    try:
        texto = (raiz / "steamapps" / "libraryfolders.vdf").read_text(encoding="utf-8", errors="replace")
    except OSError:
        return [raiz]
    return [Path(p.replace("\\\\", "\\")) for p in re.findall(r'"path"\s+"([^"]+)"', texto)] or [raiz]


def instalados(raiz):
    return {f.stem.split("_")[1] for p in pastas(raiz) for f in p.glob("steamapps/appmanifest_*.acf")}


def capa(raiz, ident):
    pasta = raiz / "appcache" / "librarycache" / ident
    return next(pasta.rglob("library_600x900.jpg"), None) or next(pasta.rglob("library_capsule.jpg"), None)


def da_steam(raiz, conta, vistos):
    """[{id, nome, horas, capa, tem}] de tudo que é da conta. `vistos` = {id: (última vez, horas)}."""
    tem, sabe = instalados(raiz), fichas(raiz)
    da_conta = {f.stem for f in (conta.parent / "librarycache").glob("*.json") if f.stem.isdigit()}
    return [{"id": i, "nome": sabe[i]["nome"], "horas": vistos.get(i, (0, 0))[1], "tem": i in tem,
             "capa": f"/jogo-capa/{i}" if capa(raiz, i) else ""}
            for i in (da_conta | set(vistos) | tem) - FORA
            if i in sabe and (sabe[i]["jogo"] or sabe[i]["tipo"] == "demo")]


def da_epic():
    """Os da Epic, com o endereço que abre (ou instala) cada um em `abre`. A capa vem do site deles."""
    try:
        catalogo = json.loads(base64.b64decode((EPIC / "Catalog" / "catcache.bin").read_bytes()))
    except (OSError, ValueError):
        return []
    tem = set()
    for f in (EPIC / "Manifests").glob("*.item"):
        try:
            tem.add(json.loads(f.read_text(encoding="utf-8")).get("AppName"))
        except (OSError, ValueError):
            continue
    saida = []
    for j in catalogo:
        app = next((r.get("appId") for r in j.get("releaseInfo") or [] if r.get("appId")), None)
        caminhos = {c.get("path") for c in j.get("categories") or []}
        # `mainGameItem` com id é complemento de outro jogo
        if not app or not re.fullmatch(r"[\w-]+", app) or "games" not in caminhos or (j.get("mainGameItem") or {}).get("id"):
            continue
        fotos = {k.get("type"): k.get("url") for k in j.get("keyImages") or []}
        foto = fotos.get("DieselGameBoxTall") or ""
        saida.append({"id": f"epic:{app}", "nome": j.get("title") or app, "horas": 0, "tem": app in tem,
                      "capa": foto + "?h=480&w=360&resize=1" if foto.startswith("https://") else "",
                      "abre": f"com.epicgames.launcher://apps/{j.get('namespace')}%3A{j.get('id')}%3A{app}?action=launch&silent=true"})
    return saida
