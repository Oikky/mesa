"""Programas da barra das telas (web/desk/barra.html): os fixos + as janelas abertas, e o que o clique faz.

Os fixos ficam em config/barra.json (mesma forma de FIXOS; `app` = o id do programa no Iniciar) assim que eu
fixo, tiro ou arrasto alguma coisa.
"""
import ctypes
import json
import os
import sys
from functools import lru_cache
from ctypes import wintypes
from pathlib import Path

import menu
import psutil
from comtypes import GUID
from pycaw.api.mmdeviceapi.depend import IPropertyStore
from pycaw.api.mmdeviceapi.depend.structures import PROPERTYKEY

from media import source_name

CONFIG = Path(__file__).parent.parent / "config" / "barra.json"
FIXOS = [
    {"id": "edge", "nome": "Edge", "alvo": r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", "exes": ["msedge.exe"], "app": "MSEdge"},
    {"id": "pasta", "nome": "Explorador de Arquivos", "alvo": r"C:\Windows\explorer.exe", "exes": ["explorer.exe"], "app": "Microsoft.Windows.Explorer"},
    {"id": "loja", "nome": "Microsoft Store", "alvo": r"shell:AppsFolder\Microsoft.WindowsStore_8wekyb3d8bbwe!App", "exes": [], "titulo": "Microsoft Store", "app": "Microsoft.WindowsStore_8wekyb3d8bbwe!App"},
    {"id": "claude", "nome": "Claude", "alvo": r"shell:AppsFolder\Claude_pzs8sxrjxfjjc!Claude", "exes": ["claude.exe"], "app": "Claude_pzs8sxrjxfjjc!Claude"},
    {"id": "steam", "nome": "Steam", "alvo": r"C:\Program Files (x86)\Steam\steam.exe", "exes": ["steam.exe", "steamwebhelper.exe"],
     "app": r"{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}\Steam\Steam.exe"},
]
# no Windows 10 não existe Win+N: as notificações ficam na Central de Ações (Win+A)
TECLAS = {"inicio": (0x5B,), "rede": (0x5B, ord("A")), "avisos": (0x5B, ord("N" if sys.getwindowsversion().build >= 22000 else "A"))}
exes = {}  # janela -> programa, da última listagem do Palco (o ícone consulta aqui)
itens = {}  # id -> item da última listagem (o clique e o ícone consultam aqui: o navegador nunca manda caminho)


def fixos():
    try:
        lista = json.loads(CONFIG.read_text(encoding="utf-8"))
        return [{"exes": [], **f} for f in lista if f["id"] and f["nome"] and f["alvo"]]
    except (OSError, ValueError, KeyError, TypeError):
        # de fábrica, só o que este PC tem (Steam em outra pasta: fixar pela tela de apps)
        return [f for f in FIXOS if f["alvo"].startswith("shell:") or os.path.exists(f["alvo"])]


def _salva(lista):
    CONFIG.parent.mkdir(exist_ok=True)
    CONFIG.write_text(json.dumps(lista, ensure_ascii=False, indent=2), encoding="utf-8")


def alterna_app(app, nome, capa=None):
    """Fixa um programa do Iniciar (ou jogo, `steam://rungameid/N`) no fim da barra; se já está, tira."""
    lista = fixos()
    resto = [f for f in lista if f.get("app") != app]
    if len(resto) == len(lista):
        jogo = app.startswith("steam://")
        exe, args = ("", "") if jogo else menu.alvo(app)
        # com argumento o .exe é de outro (site instalado no Edge): não serve pra achar a janela
        novo = {"id": "a-" + "".join(c if c.isalnum() else "-" for c in app.lower()), "nome": nome, "app": app,
                "alvo": app if jogo else "shell:AppsFolder\\" + app, "exes": [os.path.basename(exe).lower()] if exe and not args else [], "titulo": nome}
        resto.append({**novo, "capa": capa} if capa else novo)
    _salva(resto)


def alterna(chave):
    """Fixa um programa aberto que está na barra, ou tira um fixo."""
    item, lista = itens.get(chave), fixos()
    if any(f["id"] == chave for f in lista):
        _salva([f for f in lista if f["id"] != chave])
    elif item and item["alvo"]:
        _salva([*lista, {k: item[k] for k in ("id", "nome", "alvo", "exes", "app") if item.get(k)}])


def ordena(ids):
    """A ordem que saiu do arrastar; quem não veio na lista vai pro fim."""
    lista = fixos()
    _salva(sorted(lista, key=lambda f: ids.index(f["id"]) if f["id"] in ids else len(ids)))


def _liso(t):
    return "".join(c for c in t.casefold() if c.isalnum())


def monta(lista, abertas, ativa):
    de = {f["id"]: [] for f in lista}
    resto = []
    for j in abertas:
        exe = os.path.basename(j["exe"]).lower()
        # o id do Iniciar primeiro: um site instalado roda dentro do msedge.exe e não é o Edge
        dono = next((f for f in lista if j.get("app") and f.get("app") == j["app"]), None) or next(
            (f for f in lista if exe in f["exes"] or (f.get("titulo") and _liso(j["titulo"]) == _liso(f["titulo"]))), None)
        (de[dono["id"]] if dono else resto).append(j)
    saida = [{**f, "hwnds": [j["h"] for j in de[f["id"]]], "fixo": True} for f in lista]
    soltos = {}
    do_iniciar = {a["id"]: a["nome"] for a in menu.apps}
    for j in resto:
        nome = os.path.basename(j["exe"]).rsplit(".", 1)[0]
        uwp = nome.lower() == "applicationframehost"  # app da Loja: a janela é de um hospedeiro, vale o título
        chave = "x-" + "".join(c if c.isalnum() else "-" for c in (j["titulo"] if uwp else nome).lower())
        app = j.get("app") if j.get("app") in do_iniciar else ""
        item = soltos.setdefault(chave, {
            "id": chave, "nome": do_iniciar.get(app) or (j["titulo"] if uwp else nome), "app": app,
            "alvo": "shell:AppsFolder\\" + app if app else "" if uwp else j["exe"],
            "exes": [] if uwp else [os.path.basename(j["exe"]).lower()], "hwnds": [], "fixo": False})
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


MUSICA_APPS = {"spotify.exe", "deezer.exe", "tidal.exe", "applemusic.exe", "itunes.exe", "amazon music.exe", "youtube music.exe"}
MUSICA_SITES = ("youtube", "spotify", "deezer", "soundcloud", "tidal", "apple music")


def quem_toca(abertas, tocando, abas):
    """A janela de música que está tocando agora, ou None. `tocando` = o media.snapshot(); `abas` = as do navegador (tabs.py).
    Só app de música (o YouTube conta). shortcut: um por vez, o do cartão; dois tocando juntos pedem ler todas as sessões."""
    if not tocando.get("playing"):
        return None
    dona = [j for j in abertas if source_name(os.path.basename(j["exe"])) == tocando["source"]]
    if app := next((j for j in dona if os.path.basename(j["exe"]).lower() in MUSICA_APPS), None):
        return app["h"]
    site = lambda t: any(s in t.lower() for s in MUSICA_SITES)  # noqa: E731
    titulo = tocando.get("title") or ""
    if j := next((j for j in dona if site(j["titulo"]) and titulo and titulo.lower() in j["titulo"].lower()), None):
        return j["h"]
    # a aba que toca não é a da frente: só dá pra saber a janela se o navegador tem uma só
    if len(dona) == 1 and any(a["audible"] and site(a["host"].replace("youtu.be", "youtube")) for a in abas):
        return dona[0]["h"]
    return None


def _medida(h):
    """Largura e altura da janela, pra miniatura já nascer na proporção dela; minimizada não tem: vai a de uma comum."""
    if ctypes.windll.user32.IsIconic(h):
        return 16, 10
    r = wintypes.RECT()
    ctypes.windll.user32.GetWindowRect(h, ctypes.byref(r))
    return max(1, r.right - r.left), max(1, r.bottom - r.top)


def palco(tocando, abas):
    abertas = _abertas()
    saida = nomeia(fixos(), abertas)
    dona = quem_toca(abertas, tocando, abas)
    for j in saida:
        j["w"], j["a"] = _medida(j["h"])
        j["toca"] = j["h"] == dona
    exes.clear()
    exes.update({j["h"]: (j["exe"], n["nome"]) for j, n in zip(abertas, saida, strict=True)})
    return saida


def previa(chave, tocando, abas):
    """As janelas de um programa da barra, pras miniaturas de quando o mouse para nele."""
    dele = itens.get(chave, {}).get("hwnds", [])
    return {"id": chave, "janelas": [j for j in palco(tocando, abas) if j["h"] in dele]}


def decide(hwnds, ativa):
    if not hwnds:
        return "abre", None
    if ativa not in hwnds:
        return "foca", hwnds[0]
    if len(hwnds) > 1:
        return "foca", hwnds[-1]
    return "minimiza", ativa


_CHAVE = PROPERTYKEY()
_CHAVE.fmtid, _CHAVE.pid = GUID("{9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3}"), 5  # PKEY_AppUserModel_ID


@lru_cache(maxsize=256)
def _app_do_processo(pid, _exe):
    """Programa da Loja: o Windows sabe o id dele pelo processo."""
    k = ctypes.WinDLL("kernel32")
    k.OpenProcess.restype = ctypes.c_void_p
    p = ctypes.c_void_p(k.OpenProcess(0x1000, False, pid))
    if not p:
        return ""
    n, nome = wintypes.UINT(256), ctypes.create_unicode_buffer(256)
    ok = k.GetApplicationUserModelId(p, ctypes.byref(n), nome) == 0
    k.CloseHandle(p)
    return nome.value if ok else ""


def _app(h, pid, exe):
    """O id do programa no Iniciar, quando a janela diz (Edge, sites instalados, Loja); senão ""."""
    loja = ctypes.POINTER(IPropertyStore)()
    try:
        if ctypes.WinDLL("shell32").SHGetPropertyStoreForWindow(ctypes.c_void_p(h), ctypes.byref(IPropertyStore._iid_), ctypes.byref(loja)) == 0:
            v = loja.GetValue(_CHAVE)
            ident = v.GetValue() if v.vt == 31 else ""
            v.clear()  # o texto é alocado pelo COM; já veio copiado
            if ident:
                return ident
    except OSError:  # a janela fechou no meio
        pass
    return _app_do_processo(pid, exe) if "\\WindowsApps\\" in exe else ""


def _na_barra(h):
    """O Windows poria essa janela na barra dele?"""
    u = ctypes.windll.user32
    ex = u.GetWindowLongW(h, -20)
    if not u.IsWindowVisible(h) or not u.GetWindowTextLengthW(h) or (not ex & 0x40000 and (ex & 0x08000080 or u.GetWindow(h, 4))):  # ferramenta, que não ativa (a própria barra) ou filha
        return False
    escondida, classe = wintypes.DWORD(), ctypes.create_unicode_buffer(64)
    ctypes.windll.dwmapi.DwmGetWindowAttribute(h, 14, ctypes.byref(escondida), 4)
    u.GetClassNameW(h, classe, 64)
    return not escondida.value and classe.value not in ("Progman", "WorkerW")


def _abertas():
    """As janelas que o Windows poria na barra dele."""
    u = ctypes.windll.user32
    saida = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cada(h, _):
        if not _na_barra(h):
            return True
        n = u.GetWindowTextLengthW(h)
        pid = wintypes.DWORD()
        u.GetWindowThreadProcessId(h, ctypes.byref(pid))
        titulo = ctypes.create_unicode_buffer(n + 1)
        u.GetWindowTextW(h, titulo, n + 1)
        try:
            exe = psutil.Process(pid.value).exe()
        except psutil.Error:
            return True
        saida.append({"h": h, "exe": exe, "titulo": titulo.value, "app": _app(h, pid.value, exe)})
        return True

    u.EnumWindows(cada, 0)
    return saida


def a_mostra(rects):
    """Das janelas (a da frente primeiro), os índices das que aparecem: as cobertas pelas da frente ficam de fora."""
    return [i for i, (a, b, c, d) in enumerate(rects) if not coberto((a, b, c - a, d - b), rects[:i])]


def de_pe():
    """As janelas não minimizadas, a da frente primeiro, e quais delas aparecem: pro Win+D e companhia."""
    u, hs, rects = ctypes.windll.user32, [], []
    antes = u.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cada(h, _):
        if not u.IsIconic(h) and _na_barra(h):
            r = wintypes.RECT()
            u.GetWindowRect(h, ctypes.byref(r))
            hs.append(h)
            rects.append((r.left, r.top, r.right, r.bottom))
        return True

    u.EnumWindows(cada, 0)
    u.SetThreadDpiAwarenessContext(ctypes.c_void_p(antes))
    return {"hs": hs, "ve": [hs[i] for i in a_mostra(rects)], "fica": u.GetForegroundWindow()}


def atalho(nome):
    """O que a cápsula faz com esse atalho na janela da frente: (o que, janela), ou None = fica com o Windows."""
    u = ctypes.windll.user32
    h, onde = u.GetForegroundWindow(), frente()
    if onde in ("jogo", "trancado"):
        return None
    if nome not in ("desce", "fecha"):
        return nome, h
    estilo = u.GetWindowLongW(h, -16)
    # só janela de programa, com barra de título: Alt+F4 na área de trabalho é o desligar do Windows
    if onde == "area" or not h or estilo & 0xC00000 != 0xC00000 or not estilo & 0x20000 or not _na_barra(h):
        return None
    if nome == "fecha":
        return nome, h
    if u.IsZoomed(h):
        return "solta", h
    if u.IsWindowArranged(h):  # encaixada num lado: o Windows ainda desce ela pro canto; já no canto de baixo, minimiza
        r, m = wintypes.RECT(), (wintypes.DWORD * 10)(40)
        u.GetWindowRect(h, ctypes.byref(r))
        u.GetMonitorInfoW(u.MonitorFromWindow(h, 2), m)
        if r.top < ctypes.c_long(m[6]).value + 40:
            return None
    return nome, h


def listar():
    """O que a página precisa (sem caminhos nem títulos de janela)."""
    global itens
    todos = monta(fixos(), _abertas(), ctypes.windll.user32.GetForegroundWindow())
    itens = {i["id"]: i for i in todos}  # troca de uma vez: o Win+número lê de outra thread
    return [{**{k: i[k] for k in ("id", "nome", "aberto", "ativo", "fixo", "hwnds")}, "janelas": len(i["hwnds"]), "fixavel": bool(i["alvo"])} for i in todos]


def na_posicao(n):
    """O programa do Win+n: a ordem da barra, sem contar o Iniciar."""
    ids = list(itens)
    return ids[n - 1] if n <= len(ids) else None


def nova(chave):
    """Manda abrir, mesmo que já tenha janela."""
    item = itens.get(chave)
    try:
        if item:
            os.startfile(item["alvo"])
            return True
    except OSError as e:
        print(f"[barra] não abriu {chave}: {e!r}")
    return False


def fechar(chave):
    """Pede pra fechar as janelas (WM_CLOSE: o programa ainda pode perguntar se salva)."""
    for h in itens.get(chave, {}).get("hwnds", []):
        ctypes.windll.user32.PostMessageW(h, 0x10, 0, 0)


anima = None  # (o que, janela) -> bool: a cápsula minimiza ou traz de volta com animação (o app.py liga)


def abrir(chave):
    """True quando mandou abrir um programa que estava fechado (a barra mostra o ícone pulando)."""
    item = itens.get(chave)
    if not item:
        return False
    u = ctypes.windll.user32
    faz, h = decide(item["hwnds"], u.GetForegroundWindow())
    if faz == "abre":
        return nova(chave)
    elif anima and (faz == "minimiza" or u.IsIconic(h)) and anima("min" if faz == "minimiza" else "volta", h):
        pass
    elif faz == "minimiza":
        u.ShowWindow(h, 6)
    else:
        if u.IsIconic(h):
            u.ShowWindow(h, 9)
        u.keybd_event(0xE8, 0, 0, 0)  # o Windows só deixa trazer pra frente quem "acabou de usar o teclado" (o Alt abriria o menu do programa)
        u.keybd_event(0xE8, 0, 2, 0)
        u.SetForegroundWindow(h)
    return False


# cobrem a tela inteira e não são jogo
VIDEO = {"msedge.exe", "chrome.exe", "opera.exe", "brave.exe", "firefox.exe", "vlc.exe", "claude.exe", "spotify.exe"}
PASTAS_DE_JOGO = ("\\steamapps\\common\\", "\\epic games\\", "\\xboxgames\\")


def _do_jogo(exe, cobre):
    """Jogo mesmo em janela, pela pasta; fora delas, quem cobre a tela inteira sem ser navegador ou vídeo."""
    exe = exe.lower()
    return any(p in exe for p in PASTAS_DE_JOGO) and "wallpaper_engine" not in exe or cobre and exe.rsplit("\\", 1)[-1] not in VIDEO


@lru_cache(maxsize=64)
def _exe(pid):
    try:
        return psutil.Process(pid).exe()
    except psutil.Error:
        return ""


def frente():
    """O que está na frente, pra manete: "area" (área de trabalho), "jogo" (em janela ou não), "trancado" (a tela do PIN) ou ""."""
    u = ctypes.windll.user32
    mesa = u.OpenInputDesktop(0, False, 0x100)
    if not mesa:
        return "trancado"
    u.CloseDesktop(mesa)
    h, classe = u.GetForegroundWindow(), ctypes.create_unicode_buffer(64)
    u.GetClassNameW(h, classe, 64)
    if classe.value in ("Progman", "WorkerW"):
        return "area"
    r, m = wintypes.RECT(), (wintypes.DWORD * 10)(40)  # MONITORINFO: tamanho, retângulo, área livre, marcas
    u.GetWindowRect(h, ctypes.byref(r))
    if not h or not u.IsWindowVisible(h) or not u.GetMonitorInfoW(u.MonitorFromWindow(h, 2), m):
        return ""
    pid = wintypes.DWORD()
    u.GetWindowThreadProcessId(h, ctypes.byref(pid))
    x, y, x2, y2 = (ctypes.c_long(v).value for v in m[1:5])
    cobre = not u.IsZoomed(h) and r.left <= x and r.top <= y and r.right >= x2 and r.bottom >= y2
    return "jogo" if _do_jogo(_exe(pid.value), cobre) else ""


def coberto(monitor, janelas):
    """As janelas (esq, cima, dir, baixo), uma só ou várias lado a lado, escondem o monitor (x, y, larg, alt) inteiro?
    Uma folga pra borda e pra barra do Windows."""
    x, y, w, h = monitor
    livres = [(x + 8, y + 8, x + w - 8, y + h - 64)]
    for a, b, c, d in janelas:  # o que sobra de cada pedaço: em cima, embaixo e dos lados da janela
        livres = [p for e, t, r, q in livres for p in (
            [(e, t, r, min(q, b)), (e, max(t, d), r, q), (e, max(t, b), min(r, a), min(q, d)), (max(e, c), max(t, b), r, min(q, d))]
            if a < r and c > e and b < q and d > t else [(e, t, r, q)]) if p[0] < p[2] and p[1] < p[3]]
    return not livres


apagadas = [False]  # os monitores estão dormindo


class _Aviso(ctypes.Structure):
    _fields_ = [("chama", ctypes.c_void_p), ("dado", ctypes.c_void_p)]


@ctypes.WINFUNCTYPE(wintypes.ULONG, ctypes.c_void_p, wintypes.ULONG, ctypes.c_void_p)
def _monitor_mudou(_, _tipo, dado):
    apagadas[0] = ctypes.string_at(dado, 21)[20] == 0  # 16 bytes dizendo do que é o aviso, 4 do tamanho e o valor: 0 = apagado
    return 0


def vigia_monitores():
    """O Windows avisa (na hora em que registra, também) quando os monitores apagam e acendem."""
    aviso, alca = _Aviso(ctypes.cast(_monitor_mudou, ctypes.c_void_p), None), ctypes.c_void_p()
    qual = GUID("{6FE69556-704A-47A0-8F24-C28D936FDA47}")  # GUID_CONSOLE_DISPLAY_STATE
    ctypes.WinDLL("powrprof").PowerSettingRegisterNotification(ctypes.byref(qual), 2, ctypes.byref(aviso), ctypes.byref(alca))


def tapados(monitores):
    """Quais desses monitores ninguém vê: atrás de janelas, apagados ou com o PC bloqueado."""
    u, dwm, rects = ctypes.windll.user32, ctypes.windll.dwmapi, []
    mesa = u.OpenInputDesktop(0, False, 0x100)
    if not mesa or apagadas[0]:  # bloqueado: a área de trabalho da frente é a do Windows, que não deixa abrir
        return [True] * len(monitores)
    u.CloseDesktop(mesa)
    antes = u.SetThreadDpiAwarenessContext(ctypes.c_void_p(-4))  # px de verdade, como o app das telas manda

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def cada(h, _):
        # ferramenta, que não ativa ou que deixa o clique passar (aviso transparente por cima de tudo) não conta
        if not u.IsWindowVisible(h) or u.IsIconic(h) or u.GetWindowLongW(h, -20) & 0x080000A0:
            return True
        escondida, classe, r = wintypes.DWORD(), ctypes.create_unicode_buffer(64), wintypes.RECT()
        dwm.DwmGetWindowAttribute(h, 14, ctypes.byref(escondida), 4)
        u.GetClassNameW(h, classe, 64)
        if not escondida.value and classe.value not in ("Progman", "WorkerW"):
            u.GetWindowRect(h, ctypes.byref(r))
            rects.append((r.left, r.top, r.right, r.bottom))
        return True

    u.EnumWindows(cada, 0)
    u.SetThreadDpiAwarenessContext(ctypes.c_void_p(antes))
    return [coberto(m, rects) for m in monitores]


class _Tecla(ctypes.Structure):
    _fields_ = [("tipo", wintypes.DWORD), ("vao", wintypes.DWORD), ("vk", wintypes.WORD), ("scan", wintypes.WORD), ("marcas", wintypes.DWORD),
                ("hora", wintypes.DWORD), ("extra", ctypes.c_size_t), ("sobra", ctypes.c_ubyte * 8)]  # INPUT, no ramo do teclado


ESPECIAIS = {"apaga": 0x08, "enter": 0x0D, "esq": 0x25, "dir": 0x27}


def digita(texto="", especial=None):
    """Escreve no programa que está na frente (o teclado na tela da manete)."""
    if especial in ESPECIAIS:
        passos = [(ESPECIAIS[especial], 0, m) for m in (0, 2)]
    else:
        bruto = str(texto)[:8].encode("utf-16-le")
        passos = [(0, int.from_bytes(bruto[i:i + 2], "little"), 4 | m) for i in range(0, len(bruto), 2) for m in (0, 2)]
    lote = (_Tecla * len(passos))(*[_Tecla(1, 0, vk, scan, m, 0, 0) for vk, scan, m in passos])
    return ctypes.windll.user32.SendInput(len(lote), lote, ctypes.sizeof(_Tecla)) == len(lote)


def tecla(nome):
    teclas = TECLAS.get(nome, ())
    for k in teclas:
        ctypes.windll.user32.keybd_event(k, 0, 0, 0)
    for k in reversed(teclas):
        ctypes.windll.user32.keybd_event(k, 0, 2, 0)
