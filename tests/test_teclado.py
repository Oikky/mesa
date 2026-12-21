import io

import numpy as np
from PIL import Image

import teclado


def png(cor):
    b = io.BytesIO()
    Image.new("RGB", (40, 40), cor).save(b, "PNG")
    return b.getvalue()


def test_pacote():
    p = teclado.pacote([(1, 2, 3)] * teclado.LEDS)
    assert len(p) == 382
    assert p[:4] == bytes([0x08, 0x0A, 0x7A, 0x01])
    assert p[4:7] == p[289:292] == bytes([1, 2, 3])  # primeira e última tecla
    assert p[4 + 96 * 3:] == bytes(382 - 4 - 96 * 3)


def test_teclas():
    assert len(teclado.TECLAS) == 64
    assert all(sum(larg) == 60 for larg, _ in teclado.LINHAS)
    assert all(x1 <= 60 and y1 <= 20 for _, _, x1, y1 in teclado.TECLAS.values())


def test_desenho_segue_a_capa():
    img = Image.new("RGB", (100, 100), (0, 0, 0))
    img.paste((255, 255, 255), (50, 0, 100, 100))  # metade direita branca
    b = io.BytesIO()
    img.save(b, "PNG")
    q = teclado.quadro(teclado.desenho(b.getvalue()), 1)
    assert q[1] == (0, 0, 0) and q[79] == (255, 255, 255)  # Esc apagado, Backspace aceso
    assert teclado.desenho(b"lixo") is None


def tom(freq, amp=0.5):
    n = np.arange(teclado.JANELA) / teclado.RATE
    return amp * np.sin(2 * np.pi * freq * n)


def test_so_os_graves_pulsam():
    assert teclado.Graves()(tom(50)) > 0.9
    assert 0.3 < teclado.Graves()(tom(90)) < 0.65  # 75 a 100 Hz: mais fraco
    assert teclado.Graves()(tom(400)) < 0.05
    assert teclado.Graves()(np.zeros(teclado.JANELA)) == 0


def test_batida_aparece_em_30_ms():
    g = teclado.Graves()
    g(tom(50))
    g(np.zeros(teclado.JANELA))
    assert g(tom(50)[:1440]) > 0.15


def test_cor_da_tela():
    assert teclado.cor_da_capa(png((200, 40, 40)), (9, 9, 9)) == (200, 40, 40)
    assert teclado.cor_da_capa(png((20, 20, 20)), (9, 9, 9)) == teclado.CINZA
    assert teclado.cor_da_capa(b"lixo", (9, 9, 9)) == (9, 9, 9)
    assert max(teclado.cor_led((40, 90, 100))) == 255


def test_modos_tocando_e_pausado():
    t = teclado.Teclado()
    capas = {"abc": (png((255, 0, 0)), "image/png")}
    t.media({"active": True, "playing": True, "art": "/art/abc"}, capas)
    assert t.alvo[:3] == (255, 0, 0) and t.alvo[-1] == 1
    t.media({"active": False}, {})
    assert t.alvo[:3] == (127.5, 0, 0) and t.alvo[-1] == 0
    t.modo(True)
    assert t.estado() == {"on": False, "capa": True} and len(t.alvo) == teclado.LEDS * 3 + 1


def test_modo_fica_salvo(tmp_path):
    f = tmp_path / "teclado.on"
    f.write_text("capa")
    assert teclado.Teclado(f).capa


def test_respiracao():
    assert teclado.respiro(0, 1) == 1
    assert abs(teclado.respiro(teclado.RESPIRO / 2, 1) - teclado.FUNDO) < 1e-9
    assert teclado.respiro(teclado.RESPIRO / 2, 0) == 1


def test_sem_barras():
    img = Image.new("RGB", (100, 100), (20, 60, 80))
    img.paste((255, 0, 0), (25, 0, 75, 100))
    assert teclado.sem_barras(img).size == (50, 100)


def test_eq_muda_o_que_pulsa():
    agudo = [teclado.eq.banda("hp", 2000, inc=24)]
    assert teclado.Graves(agudo)(tom(4000)) > 0.9
    assert teclado.Graves(agudo)(tom(50)) < 0.05
    assert teclado.Graves(disparo=0.6)(tom(90)) == 0  # fraco demais pro disparo


def test_eq_limpa_o_que_vem_da_tela():
    b = teclado.eq.limpa([{"tipo": "pk", "f": 5, "g": 99, "q": 0}, {"tipo": "xx"}, "lixo", {"tipo": "lp", "f": "nan"}])
    assert b == [teclado.eq.banda("pk", 20, 24, 0.2)]
    assert teclado.eq.limpa([{"tipo": "fino", "f": 76, "dyn": 99, "lim": 9}])[0]["dyn"] == 24
    assert teclado.eq.limpa(None) == []


def test_ouvir_escreve_so_no_arquivo_do_teclado(tmp_path):
    (tmp_path / "config.txt").write_text("Include: mesa.txt\n")
    linhas = teclado.eq.filtros_apo(teclado.eq.PADRAO, "tudo")
    assert "Filter: ON HPQ Fc 20 Hz Q 0.705" in linhas or linhas[0].startswith("Filter: ON HPQ Fc 20 Hz")
    assert any(x.startswith("Filter: ON PK Fc 90 Hz Gain -3 dB") for x in linhas)
    assert teclado.eq.filtros_apo(teclado.eq.PADRAO, 1) == ["Filter: ON BP Fc 90 Hz Q 3"]
    assert teclado.eq.filtros_apo(teclado.eq.PADRAO, None) == []
    assert teclado.eq.escreve_apo(linhas, tmp_path)
    assert (tmp_path / "config.txt").read_text().count("Include: mesa-teclado.txt") == 1


def test_painel_fechado_para_de_ouvir():
    t = teclado.Teclado()
    d = t.painel({"abrir": True, "ouvir": "tudo"}, "tela")
    assert d["ouvir"] == "tudo" and len(d["curva"]) == 160
    t.sair("tela")
    assert t.ouvir is None and not t.vendo


def test_so_esta_frequencia():
    freqs = np.fft.rfftfreq(teclado.JANELA, 1 / teclado.RATE)
    g = teclado.eq.ganho([teclado.eq.banda("fino", 76, 12)], freqs)
    assert g[np.abs(freqs - 76) >= teclado.eq.RESOLUCAO].tolist() == [1] * int((np.abs(freqs - 76) >= teclado.eq.RESOLUCAO).sum())
    assert g.max() > 2


def test_ponto_adaptativo_so_age_com_forca():
    base = [teclado.eq.banda("lp", 200)]
    ducha = [*base, teclado.eq.banda("pk", 50, q=1, dyn=-24, lim=-30)]
    assert teclado.Graves(ducha)(tom(50)) < teclado.Graves(base)(tom(50)) / 2  # forte: abaixa
    assert abs(teclado.Graves(ducha)(tom(50, 0.005)) - teclado.Graves(base)(tom(50, 0.005))) < 1e-9  # fraco: nem mexe


def test_tom_de_teste():
    import tom
    estado = {}
    a = tom.sintetiza(estado, [100, 200], 1.0, 4800)
    assert a[0] == 0 and np.abs(a).max() <= tom.PICO  # entra em rampa e nunca passa do teto
    tom.sintetiza(estado, [], 1.0, 4800)
    assert estado == {}  # parou: sai em rampa e esquece


def test_tom_so_com_o_painel_aberto():
    t = teclado.Teclado()
    d = t.painel({"abrir": True, "tons": [76, 5, "x"], "vol": 9}, "tela")
    assert d["tons"] == [20, 76] and d["vol"] == 1 and t.alvo[-1] == 1
    t.sair("tela")
    assert t.tons == [] and t.tom._thread is None


def test_linhas_do_painel():
    g = teclado.Graves(disparo=0.5)
    vistos = []
    g.espectro = vistos.append
    for _ in range(8):
        g(tom(50))
    agora, comeca, maximo = vistos[-1]["linhas"][:3]
    assert comeca < maximo and abs(agora - maximo) < 0.01  # tom constante: está no máximo


def test_linhas_presas_mandam_na_luz():
    g = teclado.Graves()
    alto = g(tom(50))
    g.linhas = teclado.eq.limpa_linhas({"max": 0, "min": -99})
    assert g.linhas == {"min": -70.0, "max": -6.0}
    assert g(tom(50, 0.1)) < alto / 3  # máximo preso lá em cima: som fraco não enche a luz
    g.linhas = teclado.eq.limpa_linhas({"min": -20})
    assert g(tom(50, 0.01)) == 0  # abaixo do mínimo: apagado


def test_presets(tmp_path):
    t = teclado.Teclado(tmp_path / "teclado.on")
    t.painel({"disparo": 0.3}, "tela")
    d = t.painel({"salvar": True}, "tela")
    assert d["presets"] == ["Preset 1"] and d["preset"] == 0
    assert t.painel({"disparo": 0.6}, "tela")["preset"] is None  # mexeu: não é mais o preset
    assert t.painel({"usar": 0}, "tela")["disparo"] == 0.3
    assert teclado.Teclado(tmp_path / "teclado.on").presets == t.presets  # ficou salvo
    assert t.painel({"apagar": 0}, "tela")["presets"] == []


def test_rodinha():
    import roda
    e = roda._Mouse(tipo=0, botoes=0x400, dados=120)  # valor real do RI_MOUSE_WHEEL
    assert roda.passo(e) == 1
    e.dados = -120
    assert roda.passo(e) == -1
    e.botoes = 1  # clique
    assert roda.passo(e) is None


def test_bateria():
    import tom
    env = tom.envelope("1000000010000000", 0, tom.RATE * 2, bpm=120, dur=100)  # 2 s = um compasso
    soando = env[::480] > 0.01  # a cada 10 ms
    assert soando[1] and soando[101] and not soando[50] and not soando[199]
    b = tom.limpa_bateria({"on": 1, "bpm": 999, "padroes": {"76": "1" * 16, "x": "abc"}}, tom.bateria_nova())
    assert b == {"on": True, "bpm": 240, "dur": 150, "padroes": {"76": "1" * 16}}
    b = {**b, "padroes": {"76": "0" * 16}}
    assert np.abs(tom.sintetiza({}, [76], 1.0, 4800, b)).max() == 0  # sem passo marcado: mudo


def test_corte_mais_ingreme():
    freqs = np.array([100.0, 200.0, 400.0])
    g = {inc: teclado.eq.ganho([teclado.eq.banda("lp", 200, inc=inc)], freqs) for inc in (48, 72, 96)}
    for v in g.values():
        assert abs(v[0] - 1) < 0.02 and abs(20 * np.log10(v[1]) + 3) < 0.2  # plano antes, -3 dB no corte
    assert g[96][2] < g[72][2] < g[48][2]
    assert teclado.eq.limpa([{"tipo": "lp", "f": 200, "inc": 96}])[0]["inc"] == 96


def test_curva_ao_vivo():
    g = teclado.Graves([teclado.eq.banda("pk", 50, q=1, dyn=-24, lim=-30)])
    vistos = []
    g.espectro = vistos.append
    for _ in range(8):
        g(tom(50))
    assert min(vistos[-1]["curva"]) < -15  # a linha desce junto com o ponto
    g.ajusta([teclado.eq.banda("pk", 50, 3)], 0)
    for _ in range(8):
        g(tom(50))
    assert vistos[-1]["curva"] is None


def test_tom_escreve_so_o_que_tem():
    import tom
    from soundcard.mediafoundation import _ffi

    class Saida:  # buffer com folga: só pode liberar as amostras que foram escritas
        destino = _ffi.new("char[]", 800)
        liberado = 0

        def _render_buffer(self, n):
            return [self.destino]

        def _render_release(self, n):
            self.liberado = n

    s = Saida()
    tom.escreve(s, np.full(10, 0.5))
    assert s.liberado == 10 and np.frombuffer(_ffi.buffer(s.destino, 80), np.float32).tolist() == [0.5] * 20


def test_bateria_arrastada_fica_continua():
    import tom
    env = tom.envelope("1222000010000000", 0, tom.RATE * 2, bpm=120, dur=100)
    assert (env[500:4 * 6000 - 500] == 1).all()  # quatro passos direto, sem buraco
    assert env[4 * 6000 + 100] == 0 and env[8 * 6000 + 6000 - 1] == 0  # solta no fim; o toque sozinho continua curto
    assert (tom.envelope("1" + "2" * 15, 0, 9600, 120, 100) == 1).all()  # linha inteira: nunca para
    assert tom.limpa_bateria({"padroes": {"76": "1222" * 4}}, tom.bateria_nova())["padroes"] == {"76": "1222" * 4}


def test_so_batida():
    import tom as gerador
    n = teclado.RATE * 2
    onda = 0.3 * np.sin(2 * np.pi * 64 * np.arange(n) / teclado.RATE)

    def luz(x):
        g = teclado.Graves([teclado.eq.banda("lp", 200, inc=48)])
        g.extra["so"] = 1.0
        return [g(x[i:i + teclado.LEITURA]) for i in range(0, n - teclado.LEITURA, teclado.LEITURA)]

    kick = luz(onda * gerador.envelope("1000" * 4, 0, n, 120, 150))
    assert min(max(kick[i:i + 50]) for i in (50, 100, 150)) > 0.6  # cada batida acende
    assert luz(onda)[50] < 0.05  # o mesmo grave segurado apaga em meio segundo
    assert teclado.Teclado().painel({"so": 9}, "tela")["so"] == 1


def test_queda_da_linha_e_da_luz():
    def depois(ms):
        g = teclado.Graves()
        g.extra["queda"] = ms
        vistos = []
        g.espectro = vistos.append
        g(tom(50))
        for _ in range(32):  # 0,32 s de silêncio
            g(np.zeros(teclado.LEITURA))
        t = teclado.Teclado()
        t.painel({"queda": ms}, "tela")
        t.pulso = 1.0
        t.batida(0)
        return vistos[-1]["linhas"][0], t.pulso

    rapida, lenta = depois(20), depois(800)
    assert rapida[0] < lenta[0] and rapida[1] < lenta[1]


def test_base_segura_o_continuo_e_a_batida_pula_por_cima():
    g = teclado.Graves([teclado.eq.banda("lp", 200, inc=48)])
    g.extra = teclado.eq.limpa_extra({"so": 1, "base": 0.4, "lenta": 500})
    fraco = tom(64, 0.1)[-teclado.LEITURA:]
    for _ in range(300):
        luz = g(fraco)
    assert abs(luz - 0.4) < 0.05  # grave segurado: fica na base
    assert max(g(tom(64, 0.8)[-teclado.LEITURA:]) for _ in range(12)) > 0.6  # a batida pula por cima
    assert teclado.eq.limpa_extra({"base": 9, "lenta": 1}, g.extra) == {**g.extra, "base": 1.0, "lenta": 20}


def test_forca_da_batida_e_teto_da_base():
    def luz(**extra):
        g = teclado.Graves([teclado.eq.banda("lp", 200, inc=48)])
        g.extra = teclado.eq.limpa_extra(extra)
        g.pico = 1.0  # máximo bem acima do som, pra sobrar espaço
        return g(tom(64, 0.5))

    assert luz(forca=2) > luz() * 1.8  # intensificada
    cheia, limitada = [], []
    for alvo, teto in ((cheia, 1), (limitada, 0)):
        g = teclado.Graves([teclado.eq.banda("lp", 200, inc=48)])
        g.extra = teclado.eq.limpa_extra({"base": 0.5, "so": 1, "teto": teto})
        for _ in range(300):
            alvo.append(g(tom(64, 0.5)[-teclado.LEITURA:]))
    assert abs(cheia[-1] - 0.5) < 0.05 and limitada[-1] < 0.15  # teto no mínimo segura a base
