import janelas

FIXOS = [{"id": "edge", "nome": "Edge", "alvo": r"C:\e\msedge.exe", "exes": ["msedge.exe"]},
         {"id": "loja", "nome": "Microsoft Store", "alvo": "shell:AppsFolder\\x", "exes": [], "titulo": "Microsoft Store"}]


def test_fixos_primeiro_e_o_resto_agrupado_por_programa():
    abertas = [{"h": 1, "exe": r"C:\n\notepad.exe", "titulo": "a - Bloco de Notas"},
               {"h": 2, "exe": r"C:\e\msedge.exe", "titulo": "Aba"},
               {"h": 3, "exe": r"C:\n\notepad.exe", "titulo": "b"},
               {"h": 4, "exe": r"C:\w\ApplicationFrameHost.exe", "titulo": "Microsoft Store"}]
    itens = janelas.monta(FIXOS, abertas, ativa=3)
    assert [(i["id"], i["aberto"], i["ativo"], i["hwnds"]) for i in itens] == [
        ("edge", True, False, [2]), ("loja", True, False, [4]), ("x-notepad", True, True, [1, 3])]
    assert [i["aberto"] for i in janelas.monta(FIXOS, [], 0)] == [False, False]


def test_o_que_o_clique_faz():
    assert janelas.decide([], 0) == ("abre", None)
    assert janelas.decide([5], 9) == ("foca", 5)
    assert janelas.decide([5], 5) == ("minimiza", 5)
    assert janelas.decide([5, 6], 5) == ("foca", 6)  # várias: passa pra próxima


def test_win_numero_segue_a_barra(monkeypatch):
    monkeypatch.setattr(janelas, "itens", {"edge": {}, "x-notepad": {}})
    assert [janelas.na_posicao(n) for n in (1, 2, 3)] == ["edge", "x-notepad", None]


def test_programa_que_sumiu_nao_derruba(monkeypatch):
    monkeypatch.setattr(janelas, "itens", {"x": {"hwnds": [], "alvo": r"C:\\nao\\existe.exe"}})
    assert janelas.abrir("x") is False
    assert janelas.abrir(None) is False


def test_palco_mantem_a_ordem_e_da_nome():
    abertas = [{"h": 2, "exe": r"C:\a\msedge.exe", "titulo": "Site"}, {"h": 1, "exe": r"C:\b\Code.exe", "titulo": "app.py"},
               {"h": 3, "exe": r"C:\w\ApplicationFrameHost.exe", "titulo": "Calculadora"}]
    saida = janelas.nomeia(janelas.FIXOS, abertas)
    assert [(j["h"], j["nome"]) for j in saida] == [(2, "Edge"), (1, "Code"), (3, "Calculadora")]
