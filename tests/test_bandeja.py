import struct

import bandeja


def aviso(acao, hwnd=0x10, uid=3, tem=7, cb=0x8001, dica="Discord", versao=0, estado=(0, 0), guid=bytes(16)):
    d = struct.pack("<6I", 956, hwnd, uid, tem, cb, 0x99) + dica.encode("utf-16-le").ljust(256, b"\0") + struct.pack("<2I", *estado)
    d += bytes(512) + struct.pack("<I", versao) + bytes(128 + 4) + guid + bytes(4)
    return struct.pack("<2I", bandeja.ASSINATURA, acao) + d


def test_guarda_o_icone_muda_e_tira():
    b = bandeja.Bandeja(lambda hicon: b"png%x" % hicon)
    assert b.recebe(aviso(bandeja.ADICIONA))
    item, = b.itens.values()
    assert (item["hwnd"], item["uid"], item["cb"], item["dica"], item["png"]) == (0x10, 3, 0x8001, "Discord", b"png99")
    b.recebe(aviso(bandeja.VERSAO, versao=4))
    b.recebe(aviso(bandeja.MUDA, tem=bandeja.ESTADO, dica="outra", estado=(1, 1)))  # só o que veio marcado muda
    assert (item["versao"], item["dica"], item["oculto"], item["png"]) == (4, "Discord", True, b"png99")
    b.recebe(aviso(bandeja.TIRA))
    assert b.itens == {}


def test_guid_vale_mais_que_a_janela_e_lixo_nao_entra():
    b = bandeja.Bandeja()
    b.recebe(aviso(bandeja.ADICIONA, tem=0x27, guid=b"a" * 16))
    b.recebe(aviso(bandeja.MUDA, hwnd=0x20, tem=0x27, guid=b"a" * 16))
    assert [i["hwnd"] for i in b.itens.values()] == [0x20]
    b.recebe(aviso(bandeja.MUDA, hwnd=0, uid=0, tem=0x24, dica="nova", guid=b"a" * 16))
    assert [(i["hwnd"], i["uid"], i["dica"]) for i in b.itens.values()] == [(0x20, 3, "nova")]
    assert not b.recebe(b"x")
    assert not b.recebe(bytes(1000))


def test_onde_esta_o_icone():
    pergunta = lambda n: struct.pack("<2I", bandeja.ASSINATURA, n) + bytes(32)  # noqa: E731
    assert bandeja.onde(pergunta(1), (900, 600)) == (584 << 16 | 884)
    assert bandeja.onde(pergunta(2), (900, 600)) == (32 << 16 | 32)
    assert bandeja.onde(pergunta(9), (0, 0)) is None
    assert bandeja.onde(b"x", (0, 0)) is None


def test_clique_no_formato_de_cada_versao():
    velho, novo = {"uid": 3, "versao": 0}, {"uid": 3, "versao": 4}
    assert bandeja.mensagens(velho, "dir", 5, 6) == [(3, 0x204), (3, 0x205)]
    assert bandeja.mensagens(novo, "dir", 5, 6)[-1] == (6 << 16 | 5, 3 << 16 | 0x7B)
