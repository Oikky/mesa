import desk
import noru


def test_rect_e_cores_aceitam_o_certo_e_ignoram_lixo(monkeypatch):
    monkeypatch.setattr(noru, "estado", {"rect": None, "cores": ["#000000", "#111111"]})
    noru.rect({"tela": "meio", "x": "1", "y": 2, "w": 3, "h": 4, "vw": 5, "vh": 6})
    noru.rect({"tela": "sala", "x": 1, "y": 2, "w": 3, "h": 4, "vw": 5, "vh": 6})
    assert noru.estado["rect"] is None
    noru.rect({"tela": "meio", "x": 10.04, "y": 2, "w": 3, "h": 4, "vw": 2560, "vh": 1440})
    assert noru.estado["rect"] == {"tela": "meio", "x": 10.0, "y": 2, "w": 3, "h": 4, "vw": 2560, "vh": 1440}
    noru.rect({"tela": "note", "x": 1, "y": 2, "w": 3, "h": 4, "vw": 5, "vh": 6, "sx": -1920, "sy": 0, "sw": 900, "sh": 800})
    assert noru.estado["rect"]["sx"] == -1920 and noru.estado["rect"]["sh"] == 800
    noru.cores(["#abcdef"])
    noru.cores(["#abcdef", "red"])
    assert noru.estado["cores"] == ["#000000", "#111111"]
    noru.cores(["#abcdef", "#123456"])
    assert noru.agora(1.7) == {**noru.estado, "grave": 1.0}


def test_qualquer_widget_em_qualquer_tela():
    assert desk.known_id("meio", "noru")
    assert desk.known_id("note", "noru") and desk.known_id("note", "cartao") and desk.known_id("direita", "app:p1")
    assert not desk.known_id("note", "outro") and not desk.known_id("sala", "pc")
    assert desk.valid("note", [])  # tirar tudo pode
    quarto = {"id": "noru", "x": 0, "y": 0, "w": 4, "h": 4}
    assert desk.valid("meio", [*desk.DEFAULT["meio"], quarto])


def test_faixa_tocando_vai_junto_so_quando_tem_midia():
    assert "musica" not in noru.agora(0, {"active": False})
    st = noru.agora(0, {"active": True, "title": "T", "artist": "A", "playing": True, "art": "/art/abc"})
    assert st["musica"] == {"titulo": "T", "artista": "A", "tocando": True, "capa": "/art/abc"}


def test_quarto_ouve_o_mesmo_pulso_do_teclado(monkeypatch):
    import teclado
    t, pedidos = teclado.Teclado(), {}
    monkeypatch.setattr(t._som, "want", lambda quem, on: pedidos.__setitem__(quem, on))
    t.seguir("noru", True)
    assert not pedidos["noru"] and t.pulso_agora() == 0  # nada tocando
    t.media({"playing": True}, {})
    t.batida(0.8)
    assert pedidos["noru"] and t.pulso_agora() == 0.8 and t.grave() == 0  # teclado desligado, quarto ouve
    t.seguir("noru", False)
    assert not pedidos["noru"]
