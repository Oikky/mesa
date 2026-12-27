import base64
import json
import struct

import biblioteca
import jogos

CHAVES = ["appinfo", "common", "name", "type", "genres", "0"]


def _k(tipo, chave):
    return bytes([tipo]) + struct.pack("<I", CHAVES.index(chave))


def _appinfo(apps):
    """Um pedaço do appinfo da Steam, montado como ela guarda. apps = [(id, nome, tipo, gênero)]."""
    corpos, indice, onde = b"", b"", 0
    for ident, nome, tipo, genero in apps:
        corpo = (b"h" * 20 + _k(0, "appinfo") + _k(0, "common") + _k(1, "name") + nome.encode() + b"\0" + _k(1, "type") + tipo.encode() + b"\0"
                 + _k(0, "genres") + _k(2, "0") + struct.pack("<I", genero) + b"\x08" * 4)
        indice += struct.pack("<3I", ident, onde, len(corpo)).ljust(80, b"\0")
        corpos += corpo
        onde += len(corpo)
    textos = "\0".join(CHAVES).encode() + b"\0"
    cabeca = b"*DV\x07" + struct.pack("<8I", 1, 0, 256, len(apps), len(indice), len(CHAVES), len(textos), len(corpos)) + b"c" * 8
    return cabeca + indice + textos + corpos


def test_biblioteca_da_steam(tmp_path):
    (tmp_path / "appcache" / "appinfo").mkdir(parents=True)
    (tmp_path / "appcache" / "appinfo" / "appinfo_00.vdf").write_bytes(_appinfo(
        [(10, "Hadés", "Game", 1), (20, "Editor", "Game", 57), (30, "Pacote", "DLC", 1), (40, "Teste", "Demo", 1), (50, "De outra conta", "Game", 1), (480, "Spacewar", "Game", 1)]))
    (tmp_path / "appcache" / "appinfo" / "appinfo_01.vdf").write_bytes(b"formato novo")  # não derruba o resto
    capa = tmp_path / "appcache" / "librarycache" / "10" / "abc"
    capa.mkdir(parents=True)
    (capa / "library_capsule.jpg").write_bytes(b"x")
    (tmp_path / "steamapps").mkdir()
    (tmp_path / "steamapps" / "appmanifest_40.acf").write_text("")
    conta = tmp_path / "userdata" / "1" / "config" / "localconfig.vdf"
    (conta.parent / "librarycache").mkdir(parents=True)
    for i in (10, 20, 30, 480):
        (conta.parent / "librarycache" / f"{i}.json").write_text("[]")
    lista = sorted(biblioteca.da_steam(tmp_path, conta, {"10": (5, 7)}), key=lambda j: j["id"])
    assert lista == [{"id": "10", "nome": "Hadés", "horas": 7, "tem": False, "capa": "/jogo-capa/10"},
                     {"id": "40", "nome": "Teste", "horas": 0, "tem": True, "capa": ""}]


def test_biblioteca_da_epic(tmp_path, monkeypatch):
    monkeypatch.setattr(biblioteca, "EPIC", tmp_path)
    assert biblioteca.da_epic() == []
    jogo = {"id": "i", "namespace": "n", "title": "Zoo", "categories": [{"path": "games"}], "releaseInfo": [{"appId": "abc"}],
            "keyImages": [{"type": "DieselGameBoxTall", "url": "https://x/y.jpg"}]}
    (tmp_path / "Catalog").mkdir()
    (tmp_path / "Catalog" / "catcache.bin").write_bytes(base64.b64encode(json.dumps(
        [jogo, {**jogo, "categories": [{"path": "software"}]}, {**jogo, "mainGameItem": {"id": "outro"}}, {**jogo, "releaseInfo": [{"appId": "a b&c"}]}]).encode()))
    (tmp_path / "Manifests").mkdir()
    (tmp_path / "Manifests" / "a.item").write_text(json.dumps({"AppName": "abc"}))
    lista = biblioteca.da_epic()
    assert [(j["id"], j["tem"], j["capa"]) for j in lista] == [("epic:abc", True, "https://x/y.jpg?h=480&w=360&resize=1")]
    abertos = []
    monkeypatch.setattr(jogos.os, "startfile", abertos.append, raising=False)
    monkeypatch.setattr(jogos, "_toda", {"epic:abc": lista[0]})
    monkeypatch.setattr(jogos, "recentes", list)
    monkeypatch.setattr(jogos, "load", list)
    assert jogos.abrir("epic:abc") and not jogos.abrir("epic:outro")
    assert abertos == ["com.epicgames.launcher://apps/n%3Ai%3Aabc?action=launch&silent=true"]
