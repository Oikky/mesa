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


def test_site_instalado_nao_vira_o_edge_e_jogo_acha_a_janela_pelo_nome():
    fixos = [{**FIXOS[0], "app": "MSEdge"}, {"id": "a-site", "nome": "Site", "alvo": "x", "exes": [], "app": "MSEdge.site"},
             {"id": "a-jogo", "nome": "Jogo", "alvo": "steam://rungameid/1", "exes": [], "titulo": "No Man\u2019s Sky\u2122"}]
    abertas = [{"h": 1, "exe": r"C:\e\msedge.exe", "titulo": "a", "app": "MSEdge"}, {"h": 2, "exe": r"C:\e\msedge.exe", "titulo": "b", "app": "MSEdge.site"},
               {"h": 3, "exe": r"C:\j\NMS.exe", "titulo": "No Man's Sky", "app": ""}]
    assert [i["hwnds"] for i in janelas.monta(fixos, abertas, 0)] == [[1], [2], [3]]


def test_fixar_tirar_e_ordenar(tmp_path, monkeypatch):
    monkeypatch.setattr(janelas, "CONFIG", tmp_path / "barra.json")
    monkeypatch.setattr(janelas, "FIXOS", FIXOS)
    monkeypatch.setattr(janelas.os.path, "exists", lambda p: True)
    monkeypatch.setattr(janelas, "itens", {"x-notepad": {"id": "x-notepad", "nome": "notepad", "alvo": r"C:\n\notepad.exe", "exes": ["notepad.exe"], "app": "", "hwnds": [1]},
                                           "x-sem": {"id": "x-sem", "nome": "sem", "alvo": "", "exes": [], "app": "", "hwnds": [2]}})
    ids = lambda: [f["id"] for f in janelas.fixos()]  # noqa: E731
    janelas.alterna("x-notepad")
    janelas.alterna("x-sem")  # sem o que abrir depois: nao fixa
    janelas.alterna("inventado")
    assert ids() == ["edge", "loja", "x-notepad"]
    janelas.ordena(["x-notepad", "edge"])
    assert ids() == ["x-notepad", "edge", "loja"]
    janelas.alterna("edge")
    janelas.alterna_app("steam://rungameid/7", "Jogo", "7.jpg")
    assert ids() == ["x-notepad", "loja", "a-steam---rungameid-7"]
    assert janelas.fixos()[-1]["alvo"] == "steam://rungameid/7"
    janelas.alterna_app("steam://rungameid/7", "Jogo")
    assert ids() == ["x-notepad", "loja"]
    janelas.CONFIG.write_text("lixo", encoding="utf-8")
    assert ids() == ["edge", "loja"]


def test_quem_e_jogo_pra_manete():
    jogo = r"C:\SteamLibrary\steamapps\common\Celeste\Celeste.exe"
    assert janelas._do_jogo(jogo, False) and janelas._do_jogo(r"C:\j\zelda.exe", True)
    assert not janelas._do_jogo(r"C:\e\msedge.exe", True)  # vídeo em tela cheia
    assert not janelas._do_jogo(r"C:\n\notepad.exe", False)


def test_palco_mantem_a_ordem_e_da_nome():
    abertas = [{"h": 2, "exe": r"C:\a\msedge.exe", "titulo": "Site"}, {"h": 1, "exe": r"C:\b\Code.exe", "titulo": "app.py"},
               {"h": 3, "exe": r"C:\w\ApplicationFrameHost.exe", "titulo": "Calculadora"}]
    saida = janelas.nomeia(janelas.FIXOS, abertas)
    assert [(j["h"], j["nome"]) for j in saida] == [(2, "Edge"), (1, "Code"), (3, "Calculadora")]


def test_de_fabrica_so_o_que_existe_no_pc(tmp_path, monkeypatch):
    monkeypatch.setattr(janelas, "CONFIG", tmp_path / "barra.json")
    monkeypatch.setattr(janelas.os.path, "exists", lambda p: p.endswith("explorer.exe"))
    assert [f["id"] for f in janelas.fixos()] == ["pasta", "loja", "claude"]


def test_tela_coberta_por_uma_ou_varias_janelas():
    tela = (0, 0, 1920, 1080)
    assert janelas.coberto(tela, [(-8, -8, 1928, 1040)])  # maximizada, com a barra do Windows embaixo
    assert janelas.coberto(tela, [(-7, 0, 967, 1040), (953, 0, 1927, 1040)])  # duas lado a lado
    assert janelas.coberto(tela, [(-7, 0, 967, 1040), (953, 0, 1927, 520), (953, 513, 1927, 1040)])
    assert not janelas.coberto(tela, [(-7, 0, 967, 1040)])
    assert not janelas.coberto(tela, [(-7, 0, 940, 1040), (980, 0, 1927, 1040)])  # uma fresta de fundo no meio
    assert not janelas.coberto(tela, [(300, 200, 1500, 900)])
    assert not janelas.coberto(tela, [])
    assert not janelas.coberto((1920, 0, 1920, 1080), [(-8, -8, 1928, 1040)])  # essa janela é do outro monitor


def test_disco_so_na_janela_de_musica_que_toca():
    edge = lambda h, titulo: {"h": h, "exe": r"C:\e\msedge.exe", "titulo": titulo}  # noqa: E731
    spotify = {"h": 9, "exe": r"C:\s\Spotify.exe", "titulo": "VMZ - Redento"}
    yt = {"playing": True, "source": "Edge", "title": "Redento"}
    aba = lambda host: [{"audible": True, "host": host}]  # noqa: E731
    assert janelas.quem_toca([edge(1, "Coda"), edge(2, "(3) Redento - YouTube - Edge"), spotify], yt, []) == 2
    assert janelas.quem_toca([edge(1, "Coda"), spotify], {"playing": True, "source": "Spotify", "title": "x"}, []) == 9
    assert janelas.quem_toca([spotify], {"playing": False, "source": "Spotify", "title": "x"}, []) is None
    assert janelas.quem_toca([spotify], {"active": False}, []) is None
    # tocando numa aba de trás: vale se o navegador só tem uma janela, e só se o site é de música
    assert janelas.quem_toca([edge(1, "Coda")], yt, aba("www.youtube.com")) == 1
    assert janelas.quem_toca([edge(1, "Coda"), edge(2, "Mapa")], yt, aba("www.youtube.com")) is None
    assert janelas.quem_toca([edge(1, "Frieren - Crunchyroll")], {**yt, "title": "Frieren"}, aba("www.crunchyroll.com")) is None


def test_so_anima_as_janelas_que_aparecem():
    cheia, meia, solta = (-8, -8, 1928, 1088), (0, 0, 960, 1080), (100, 100, 500, 400)
    assert janelas.a_mostra([solta, cheia, meia, solta]) == [0, 1]
    assert janelas.a_mostra([meia, cheia]) == [0, 1]
    assert janelas.a_mostra([]) == []
