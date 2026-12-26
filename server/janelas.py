"""Programas da barra das telas (web/desk/barra.html): os fixos + as janelas abertas, e o que o clique faz.

Os fixos podem ser trocados em config/barra.json (mesma forma de FIXOS).
"""
import ctypes
import json
import os
from ctypes import wintypes
from pathlib import Path

import psutil

CONFIG = Path(__file__).parent.parent / "config" / "barra.json"
FIXOS = [
    {"id": "edge", "nome": "Edge", "alvo": r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "exes": ["msedge.exe"]},
    {"id": "pasta", "nome": "Explorador de Arquivos", "alvo": r"C:\Windows\explorer.exe", "exes": ["explorer.exe"]},
    {"id": "loja", "nome": "Microsoft Store", "alvo": r"shell:AppsFolder\Microsoft.WindowsStore_8wekyb3d8bbwe!App", "exes": [], "titulo": "Microsoft Store"},
    {"id": "claude", "nome": "Claude", "alvo": r"shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude", "exes": ["claude.exe"]},
    {"id": "steam", "nome": "Steam", "alvo": r"C:\Program Files (x86)\Steam\steam.exe", "exes": ["steam.exe", "steamwebhelper.exe"]},
]
TECLAS = {"inicio": (0x5B,), "busca": (0x5B, ord("S")), "rede": (0x5B, ord("A")), "avisos": (0x5B, ord("N"))}
exes = {}  # janela -> programa, da última listagem do Palco (o ícone consulta aqui)
itens = {}  # id -> item da última listagem (o clique e o ícone consultam aqui: o navegador nunca manda caminho)


def fixos():
    try:
        return json.loads(CONFIG.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return FIXOS


def monta(lista, abertas, ativa):
    resto = list(abertas)
    saida = []
    for f in lista:
        dele = [j for j in resto if os.path.basename(j["exe"]).lower() in f["exes"] or (f.get("titulo") and j["titulo"] == f["titulo"])]
        resto = [j for j in resto if j not in dele]
        saida.append({**f, "hwnds": [j["h"] for j in dele], "fixo": True})
    soltos = {}
    for j in resto:
        nome = os.path.basename(j["exe"]).rsplit(".", 1)[0]
        uwp = nome.lower() == "applicationframehost"  # app da Loja: a janela é de um hospedeiro, vale o título
        chave = "x-" + "".join(c if c.isalnum() else "-" for c in (j["titulo"] if uwp else nome).lower())
        item = soltos.setdefault(chave, {"id": chave, "nome": j["titulo"] if uwp else nome, "alvo": "" if uwp else j["exe"], "hwnds": [], "fixo": False})
        item["hwnds"].append(j["h"])
    saida += sorted(soltos.values(), key=lambda i: i["id"])
    for i in saida:
        i["aberto"], i["ativo"] = bool(i["hwnds"]), ativa in i["hwnds"]
    return saida


def nomeia(lista, abertas):
    """As janelas do Palco (Win+Tab), na ordem do Windows (a última usada primeiro)."""
    saida = []
    for j in abertas:
        exe = os.path.basename(j["exe"]).lower()
        nome = next((f["nome"] for f in lista if exe in f["exes"]), None)
        if not nome:
            nome = j["titulo"] if exe == "applicationframehost.exe" else os.path.basename(j["exe"]).rsplit(".", 1)[0].removesuffix(".Root")
        saida.append({"h": j["h"], "nome": nome, "titulo": j["titulo"]})
    return saida


def palco():
    abertas = _abertas()
    saida = nomeia(fixos(), abertas)
    exes.clear()
    exes.update({j["h"]: (j["exe"], n["nome"]) for j, n in zip(abertas, saida, strict=True)})
    return saida


def decide(hwnds, ativa):
    if not hwnds:
        return "abre", None
    if ativa not in hwnds:
        return "foca", hwnds[0]
    if len(hwnds) > 1:
        return "foca", hwnds[-1]
    return "minimiza", ativa


def _abertas():
    """As janelas que o Windows poria na barra dele."""
    u, dwm = ctypes.windll.user32, ctypes.windll.dwmapi
    saida = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cada(h, _):
        n = u.GetWindowTextLengthW(h)
        ex = u.GetWindowLongW(h, -20)
        if not u.IsWindowVisible(h) or not n or (not ex & 0x40000 and (ex & 0x08000080 or u.GetWindow(h, 4))):  # ferramenta, que não ativa (a própria barra) ou filha
            return True
        escondida = wintypes.DWORD()
        dwm.DwmGetWindowAttribute(h, 14, ctypes.byref(escondida), 4)
        classe = ctypes.create_unicode_buffer(64)
        u.GetClassNameW(h, classe, 64)
        if escondida.value or classe.value in ("Progman", "WorkerW"):
            return True
        pid = wintypes.DWORD()
        u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        titulo = ctypes.create_unicode_buffer(n + 1)
        u.GetWindowTextW(h, titulo, n + 1)
        try:
            exe = psutil.Process(pid.value).exe()
        except psutil.Error:
            return True
        saida.append({"h": h, "exe": exe, "titulo": titulo.value})
        return True

    u.EnumWindows(cada, 0)
    return saida


def listar():
    """O que a página precisa (sem caminhos nem títulos de janela)."""
    global itens
    todos = monta(fixos(), _abertas(), ctypes.windll.user32.GetForegroundWindow())
    itens = {i["id"]: i for i in todos}  # troca de uma vez: o Win+número lê de outra thread
    return [{k: i[k] for k in ("id", "nome", "aberto", "ativo", "fixo")} for i in todos]


def na_posicao(n):
    """O programa do Win+n: a ordem da barra, sem contar o Iniciar."""
    ids = list(itens)
    return ids[n - 1] if n <= len(ids) else None


def abrir(chave):
    """True quando mandou abrir um programa que estava fechado (a barra mostra o ícone pulando)."""
    item = itens.get(chave)
    if not item:
        return False
    u = ctypes.windll.user32
    faz, h = decide(item["hwnds"], u.GetForegroundWindow())
    if faz == "abre":
        try:
            os.startfile(item["alvo"])
        except OSError as e:
            print(f"[barra] não abriu {chave}: {e!r}")
            return False
        return True
    elif faz == "minimiza":
        u.ShowWindow(h, 6)
    else:
        if u.IsIconic(h):
            u.ShowWindow(h, 9)
        u.keybd_event(0x12, 0, 0, 0)  # o Windows só deixa trazer pra frente quem "acabou de usar o teclado"
        u.keybd_event(0x12, 0, 2, 0)
        u.SetForegroundWindow(h)
    return False


def tecla(nome):
    teclas = TECLAS.get(nome, ())
    for k in teclas:
        ctypes.windll.user32.keybd_event(k, 0, 0, 0)
    for k in reversed(teclas):
        ctypes.windll.user32.keybd_event(k, 0, 2, 0)
