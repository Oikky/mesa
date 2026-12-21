"""EQ paramétrico do que o teclado escuta. Não mexe no som, a não ser no "ouvir".

Os filtros viram uma curva de ganho aplicada no espectro (teclado.Graves). "Ouvir" escreve os mesmos
filtros no Equalizer APO (arquivo próprio, mesa-teclado.txt), então você escuta o trecho no lugar da
música; soltou, o arquivo volta a ficar vazio.
"""
import json

import numpy as np

from eq import _apo_dir

RATE = 48000
RESOLUCAO = RATE / 4096  # Hz entre um ponto e outro da análise (teclado.JANELA)
JOELHO = 12.0  # dB acima do limiar até o ponto adaptativo agir por inteiro
TIPOS = ("hp", "lp", "pk", "ls", "hs", "no", "fino")
COM_GANHO = ("pk", "ls", "hs", "fino")  # só estes podem ser adaptativos
MAX_BANDAS, MAX_DB = 12, 24.0
ARQUIVO = "mesa-teclado.txt"
CURVA = np.geomspace(20, 20000, 160)  # pontos do gráfico
BUTTER = {12: (0.707,), 24: (0.541, 1.307), 48: (0.51, 0.601, 0.9, 2.563),
          72: (0.504, 0.541, 0.63, 0.821, 1.307, 3.831), 96: (0.503, 0.522, 0.567, 0.647, 0.788, 1.061, 1.722, 5.101)}


def banda(tipo, f, g=0.0, q=0.71, inc=12, on=True, dyn=0.0, lim=-30.0):
    """dyn: quanto o ganho muda (dB) quando a região passa do limiar lim (dBFS); 0 = ponto parado."""
    return {"tipo": tipo, "f": f, "g": g, "q": q, "inc": inc, "on": on, "dyn": dyn, "lim": lim}


# o que o teclado fazia antes do EQ: até 75 Hz cheio, 75 a 100 com metade, acima disso nada
PADRAO = [banda("hp", 20), banda("pk", 90, -3, 3), banda("lp", 100, inc=48)]


def limpa(bandas):
    """O que veio da tela, dentro dos limites; banda estragada é descartada."""
    out = []
    for b in bandas[:MAX_BANDAS] if isinstance(bandas, list) else []:
        try:
            v = {k: float(b.get(k, d)) for k, d in (("f", 100), ("g", 0), ("q", 0.71), ("inc", 12), ("dyn", 0), ("lim", -30))}
            if b["tipo"] not in TIPOS or not all(np.isfinite(x) for x in v.values()):
                continue
            out.append(banda(b["tipo"], round(min(20000, max(20, v["f"])), 1), round(min(MAX_DB, max(-MAX_DB, v["g"])), 1),
                             round(min(12, max(0.2, v["q"])), 2), int(v["inc"]) if int(v["inc"]) in BUTTER else 12,
                             bool(b.get("on", True)), round(min(MAX_DB, max(-MAX_DB, v["dyn"])), 1),
                             round(min(0, max(-70, v["lim"])), 1)))
        except (AttributeError, KeyError, TypeError, ValueError, OverflowError):
            continue
    return out


def secoes(b):
    """Cada banda vira uma ou mais seções (tipo, f, ganho, q); HP/LP inclinados são várias em série."""
    if b["tipo"] == "fino":  # no APO (o "ouvir"): um sino bem estreito
        return [("pk", b["f"], b["g"], round(min(30, max(1.4, b["f"] / 12)), 2))]
    if b["tipo"] not in ("hp", "lp"):
        return [(b["tipo"], b["f"], b["g"], b["q"])]
    qs = list(BUTTER[b["inc"]])
    qs[-1] *= b["q"] / 0.71  # o Q da tela é a ressonância no corte
    return [(b["tipo"], b["f"], 0.0, round(q, 3)) for q in qs]


def _biquad(tipo, f, g, q):
    """Coeficientes (b, a) do RBJ Audio EQ Cookbook, os mesmos que o Equalizer APO usa."""
    w = 2 * np.pi * f / RATE
    c, alfa, amp = np.cos(w), np.sin(w) / (2 * q), 10 ** (g / 40)
    if tipo == "lp":
        return ((1 - c) / 2, 1 - c, (1 - c) / 2), (1 + alfa, -2 * c, 1 - alfa)
    if tipo == "hp":
        return ((1 + c) / 2, -(1 + c), (1 + c) / 2), (1 + alfa, -2 * c, 1 - alfa)
    if tipo == "pk":
        return (1 + alfa * amp, -2 * c, 1 - alfa * amp), (1 + alfa / amp, -2 * c, 1 - alfa / amp)
    if tipo == "no":
        return (1, -2 * c, 1), (1 + alfa, -2 * c, 1 - alfa)
    s = 1 if tipo == "ls" else -1  # as duas prateleiras são espelhadas
    r, m, p = 2 * np.sqrt(amp) * alfa, amp - 1, amp + 1
    b = (amp * (p - s * m * c + r), s * 2 * amp * (m - s * p * c), amp * (p - s * m * c - r))
    a = (p + s * m * c + r, -s * 2 * (m + s * p * c), p + s * m * c - r)
    return b, a


def ganho(bandas, freqs):
    """|H(f)| de todas as bandas ligadas em série."""
    z = np.exp(-2j * np.pi * np.asarray(freqs) / RATE)
    out = np.ones(z.shape)
    for banda_ in bandas:
        if banda_["on"] and banda_["tipo"] == "fino":
            # só os dois pontos da análise em volta da frequência: o resto fica exatamente como estava
            perto = np.clip(1 - np.abs(np.asarray(freqs) - banda_["f"]) / RESOLUCAO, 0, 1)
            out *= 1 + (10 ** (banda_["g"] / 20) - 1) * perto
        elif banda_["on"]:
            for sec in secoes(banda_):
                b, a = _biquad(*sec)
                out *= np.abs((b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z))
    return out


def regiao(b, freqs):
    """Onde o ponto adaptativo mede a força."""
    if b["tipo"] == "ls":
        return freqs <= b["f"]
    if b["tipo"] == "hs":
        return freqs >= b["f"]
    meia = RESOLUCAO if b["tipo"] == "fino" else max(RESOLUCAO, b["f"] / (2 * b["q"]))
    return np.abs(freqs - b["f"]) <= meia


def curva_db(bandas):
    return [round(float(x), 1) for x in 20 * np.log10(ganho(bandas, CURVA) + 1e-6)]


def filtros_apo(bandas, ouvir):
    """Linhas do APO: "tudo" = o que o teclado escuta; um número = só aquele ponto; None = nada."""
    if ouvir == "tudo":
        secs = [s for b in bandas if b["on"] for s in secoes(b)]
    elif isinstance(ouvir, int) and 0 <= ouvir < len(bandas):
        b = bandas[ouvir]
        if b["tipo"] in ("pk", "no", "fino"):
            secs = [("bp", b["f"], 0, secoes(b)[0][3] if b["tipo"] == "fino" else max(b["q"], 1.4))]
        elif b["tipo"] in ("ls", "hs"):
            secs = [("lp" if b["tipo"] == "ls" else "hp", b["f"], 0, 0.71)]
        else:
            secs = secoes(b)
    else:
        return []
    nomes = {"hp": "HPQ", "lp": "LPQ", "pk": "PK", "ls": "LSC", "hs": "HSC", "no": "NO", "bp": "BP"}
    linhas = [f"Filter: ON {nomes[t]} Fc {f:g} Hz" + (f" Gain {g:g} dB" if t in ("pk", "ls", "hs") else "") + f" Q {q:g}"
              for t, f, g, q in secs]
    if ouvir == "tudo":  # reforço não pode estourar o som
        topo = max(curva_db(bandas))
        if topo > 0:
            linhas.insert(0, f"Preamp: {-topo:.1f} dB")
    return linhas


def escreve_apo(linhas, pasta=None):
    """False se não tem APO ou não deu pra escrever."""
    pasta = pasta or _apo_dir()
    if not pasta:
        return False
    try:
        (pasta / ARQUIVO).write_text("\n".join(["# teclado da Mesa: só enquanto ouve", *linhas]) + "\n", encoding="utf-8")
        principal = pasta / "config.txt"
        texto = principal.read_text(encoding="utf-8", errors="replace") if principal.exists() else ""
        if f"Include: {ARQUIVO}" not in texto:
            principal.write_text(texto.rstrip("\n") + ("\n" if texto else "") + f"Include: {ARQUIVO}\n", encoding="utf-8")
        return True
    except OSError:
        return False


def limpa_linhas(d):
    """Linhas de luz mínima e máxima em dBFS; None = automática."""
    d = d if isinstance(d, dict) else {}
    return {k: round(min(-6.0, max(-70.0, float(d[k]))), 1) if isinstance(d.get(k), (int, float)) else None
            for k in ("min", "max")}


MAX_PRESETS = 8


def carrega_presets(arquivo):
    """[{"nome", "bandas", "disparo", "linhas"}] salvos pelo painel."""
    try:
        return [{"nome": str(p["nome"]), "bandas": limpa(p["bandas"]), "disparo": min(0.8, max(0.0, float(p["disparo"]))),
                 "linhas": limpa_linhas(p.get("linhas")), **limpa_extra(p)} for p in json.loads(arquivo.read_text(encoding="utf-8"))]
    except (AttributeError, OSError, ValueError, KeyError, TypeError):
        return []


def salva_presets(arquivo, presets):
    try:
        arquivo.write_text(json.dumps(presets), encoding="utf-8")
    except OSError:
        pass


# os controles soltos do painel: (padrão, mínimo, máximo)
EXTRA = {"so": (0.0, 0.0, 1.0),        # "só batida": 0 = tudo acende, 1 = só o que sobe de repente
         "queda": (83, 20, 800),       # ms pra luz da batida cair pela metade (o que o teclado sempre fez)
         "lenta": (500, 20, 2000),    # ms: quanto a linha da base demora pra acompanhar o som
         "base": (0.0, 0.0, 1.0),      # brilho da base contínua (0 = sem base)
         "forca": (1.0, 1.0, 4.0),     # quantas vezes a batida é intensificada
         "teto": (1.0, 0.0, 1.0)}      # até onde a base vai: 0 = linha do mínimo, 1 = linha do máximo


def limpa_extra(d, atual=None):
    """Só o que veio em `d` muda; o resto fica como em `atual` (ou o padrão)."""
    out = dict(atual) if atual else {k: v[0] for k, v in EXTRA.items()}
    for k, (_, lo, hi) in EXTRA.items():
        if isinstance(d.get(k), (int, float)):
            out[k] = round(min(hi, max(lo, d[k])), 3)
    return out


def carrega(arquivo):
    """(bandas, disparo, linhas, extra)"""
    try:
        d = json.loads(arquivo.read_text(encoding="utf-8"))
        # quem já usava o painel ganha a base ligada de leve
        return (limpa(d["bandas"]), min(0.8, max(0.0, float(d["disparo"]))), limpa_linhas(d.get("linhas")),
                limpa_extra({"base": 0.4, **d}))
    except (AttributeError, OSError, ValueError, KeyError, TypeError):
        return [dict(b) for b in PADRAO], 0.0, limpa_linhas(None), limpa_extra({})


def salva(arquivo, bandas, disparo, linhas, extra):
    try:
        arquivo.write_text(json.dumps({"bandas": bandas, "disparo": disparo, "linhas": linhas, **extra}), encoding="utf-8")
    except OSError:
        pass
