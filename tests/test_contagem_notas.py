"""Contagem regressiva, notas e o clima da ilha: o que as telas do PC mandam, o que fica guardado e quem fica sabendo."""
import asyncio
import json
import sys
from types import SimpleNamespace
from unittest.mock import MagicMock

import contagem
import desk
import notas
import pcstats
import pytest


@pytest.fixture(autouse=True)
def pasta(tmp_path, monkeypatch):
    monkeypatch.setattr(desk, "PATH", tmp_path / "desk.json")
    monkeypatch.setattr(notas, "PATH", tmp_path / "notas.json")
    monkeypatch.setattr(notas, "_ultimo", "")
    return tmp_path


ANO_NOVO = {"nome": None, "quando": None, "tem": False}


def test_contagem_sem_escolha_e_o_ano_novo_e_volta_pra_ele():
    assert contagem.estado() == ANO_NOVO
    assert contagem.guarda("  Férias   na praia ", "2027-01-15T18:30")
    assert contagem.estado() == {"nome": "Férias na praia", "quando": "2027-01-15T18:30", "tem": False}
    assert contagem.guarda(None, None)
    assert contagem.estado() == ANO_NOVO
    assert "contagem" not in json.loads(desk.PATH.read_text(encoding="utf-8"))


@pytest.mark.parametrize(("nome", "quando"), [
    ("", "2027-01-15T18:30"), ("   ", "2027-01-15T18:30"), ("a" * 41, "2027-01-15T18:30"), (None, "2027-01-15T18:30"), (7, "2027-01-15T18:30"),
    ("Prova", None), ("Prova", ""), ("Prova", "amanhã"), ("Prova", "2027-02-30T10:00"), ("Prova", "2027-01-15T25:00"), ("Prova", "2027-01-15"),
    ("Prova", "0026-01-15T10:00"), ("Prova", "2027-01-15T10:00Z"), ("Prova", "２０27-01-15T10:00"), ("Prova", ["2027-01-15T10:00"]),
])
def test_contagem_recusa_nome_e_data_que_nao_valem(nome, quando):
    contagem.guarda("Férias", "2027-01-15T18:30")
    assert not contagem.guarda(nome, quando)
    assert contagem.estado()["nome"] == "Férias"


def test_contagem_com_nome_no_limite_e_data_que_ja_passou():
    assert contagem.guarda("ã" * 40, "2024-02-29T00:00")  # a tela mostra que já foi


def test_contagem_e_o_resto_do_desk_json_nao_se_atropelam():
    contagem.guarda("Férias", "2027-01-15T18:30")
    desk.luzes("cores")
    assert desk.save("meio", [{"id": "contagem", "x": 4, "y": 12, "w": 9, "h": 4}, {"id": "notas", "x": 20, "y": 1, "w": 7, "h": 6}])
    assert contagem.estado() == {"nome": "Férias", "quando": "2027-01-15T18:30", "tem": True}
    contagem.guarda(None, None)
    assert desk.load()["luzes"] == "cores"
    assert [i["id"] for i in desk.load()["telas"]["meio"]] == ["contagem", "notas"]
    desk.save("meio", [])
    assert contagem.estado() == ANO_NOVO


@pytest.mark.parametrize("lixo", ["x", [], {"nome": 1}, {"nome": "Férias"}, {"nome": "Férias", "quando": "nunca"}])
def test_contagem_estragada_no_arquivo_vira_ano_novo(lixo):
    desk.PATH.write_text(json.dumps({"contagem": lixo}), encoding="utf-8")
    assert contagem.estado() == ANO_NOVO


def test_ninguem_ganha_os_widgets_novos_sem_pedir():
    assert not {i["id"] for itens in desk.DEFAULT.values() for i in itens} & {"contagem", "notas"}


def test_notas_grava_inteiro_e_recusa_quem_partiu_de_um_texto_velho(pasta):
    vazio = notas.estado()
    assert vazio["texto"] == ""
    assert notas.grava("pão\nleite 🎆", vazio["v"])
    agora = notas.estado()
    assert agora["texto"] == "pão\nleite 🎆"
    assert not notas.grava("outra coisa", vazio["v"])
    assert not notas.grava(None, agora["v"])
    assert notas.estado() == agora
    assert notas.grava("", agora["v"])
    assert notas.estado() == vazio
    assert [f.name for f in pasta.iterdir()] == ["notas.json"]


def test_notas_tem_teto_e_aguenta_meio_emoji():
    assert notas.grava("a" * 30_000, notas.estado()["v"])
    assert len(notas.estado()["texto"]) == notas.LIMITE
    assert notas.grava("\ud83c", notas.estado()["v"])
    assert json.loads(json.dumps(notas.estado()))["texto"] == "\ud83c"


def test_notas_escritas_a_mao_no_arquivo(pasta):
    notas.PATH.write_text('{"texto": "a\\r\\nb"}', encoding="utf-8-sig")  # o Bloco de Notas põe a marca no começo
    assert notas.estado()["texto"] == "a\nb"
    notas.PATH.write_text('{"texto": "a', encoding="utf-8")  # estragou: vale o último lido, e o arquivo ruim fica guardado
    assert notas.estado()["texto"] == "a\nb"
    assert notas.grava("c", notas.estado()["v"])
    assert notas.estado()["texto"] == "c"
    assert (pasta / "notas.ruim").read_text(encoding="utf-8") == '{"texto": "a'


def test_clima_da_ilha():
    def ve(code, hora="12:00"):
        return pcstats.pra_ilha({"cidade": "São Paulo", "temp": 24, "code": code, "max": 29, "min": 19, "nasce": "05:20", "poe": "18:55"}, hora)
    assert ve(3) == {"graus": 24, "icone": "cloud", "codigo": 3}
    assert [ve(c)["icone"] for c in (0, 2, 45, 61, 75, 80, 86, 95)] == [
        "sun", "cloud-sun", "cloud-fog", "cloud-rain", "snowflake", "cloud-rain", "snowflake", "cloud-lightning"]
    assert [ve(c, "23:59")["icone"] for c in (0, 2, 61)] == ["moon", "cloud", "cloud-rain"]
    assert [ve(0, h)["icone"] for h in ("05:19", "05:20", "18:54", "18:55")] == ["moon", "sun", "sun", "moon"]
    assert pcstats.pra_ilha(None, "12:00") is None
    assert pcstats.pra_ilha({"erro": "Sem internet"}, "12:00") is None


@pytest.fixture(scope="module")
def app():
    with pytest.MonkeyPatch.context() as mp:  # o Discord de verdade ligaria uma thread no programa aberto
        mp.setitem(sys.modules, "discord_rpc", SimpleNamespace(Discord=MagicMock(return_value=SimpleNamespace(snapshot=dict))))
        import app
    return app


class Pagina:
    def __init__(self, *msgs):
        self.msgs, self.recebeu = [json.dumps(m) for m in msgs], []

    async def send_text(self, t):
        self.recebeu.append(json.loads(t))

    async def receive_text(self):
        if self.msgs:
            return self.msgs.pop(0)
        from fastapi import WebSocketDisconnect
        raise WebSocketDisconnect()

    def chegou(self, tipo):
        return [m["d"] for m in self.recebeu if m["t"] == tipo]


def test_mudou_numa_tela_as_outras_sabem_na_hora(app, monkeypatch):
    v = notas.estado()["v"]
    quem, outra = Pagina({"t": "contagem", "nome": "Férias", "quando": "2027-01-15T18:30"}, {"t": "contagem", "nome": "", "quando": "x"},
                         {"t": "deskSave", "tela": "meio", "items": [{"id": "contagem", "x": 4, "y": 12, "w": 9, "h": 4}]},
                         {"t": "notas", "texto": "leite", "v": v}, {"t": "notas", "texto": "pão", "v": v}), Pagina()
    monkeypatch.setattr(app, "desk_clients", {quem, outra})
    asyncio.run(app.serve_client(quem))
    ferias = {"nome": "Férias", "quando": "2027-01-15T18:30"}
    assert outra.chegou("contagem") == quem.chegou("contagem") == [{**ferias, "tem": False}, {**ferias, "tem": True}]
    assert [d["texto"] for d in outra.chegou("notas")] == ["leite"]
    assert [d["texto"] for d in quem.chegou("notas")] == ["leite", "leite"]  # a segunda partiu do texto velho: recebe o que vale


def test_pagina_de_fora_nao_mexe_na_contagem_nem_nas_notas(app, monkeypatch):
    monkeypatch.setattr(app, "desk_clients", set())
    asyncio.run(app.serve_client(Pagina({"t": "contagem", "nome": "x", "quando": "2027-01-15T18:30"}, {"t": "notas", "texto": "x", "v": notas.estado()["v"]})))
    assert contagem.estado() == ANO_NOVO
    assert notas.estado()["texto"] == ""


def test_ilha_estado_so_pro_proprio_pc(app, monkeypatch):
    def pede(host="127.0.0.1:8070", ip="127.0.0.1"):
        return asyncio.run(app.ilha_estado(SimpleNamespace(client=SimpleNamespace(host=ip), headers={"host": host})))
    monkeypatch.setattr(app, "weather_now", None)
    assert pede() == {"clima": None}
    monkeypatch.setattr(app, "weather_now", {"cidade": "São Paulo", "temp": 24, "code": 3, "max": 29, "min": 19, "nasce": "05:20", "poe": "18:55"})
    assert pede() == {"clima": {"graus": 24, "icone": "cloud", "codigo": 3}}
    assert pede(ip="192.168.0.9").status_code == 404
    assert pede(host="site.example:8070").status_code == 404
