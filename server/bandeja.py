"""Bandeja: os programas em segundo plano (os ícones perto do relógio do Windows), pra barra da Mesa.

Com a barra do Windows escondida, o Windows 11 não mostra nem entrega esses ícones. Os programas avisam a bandeja
procurando a janela "Shell_TrayWnd"; a gente põe uma com esse nome na frente da do Explorer, anota o que passa e
repassa tudo pra dele (que segue funcionando igual). A Mesa fechou: a janela some e volta tudo pro Explorer.
"""
import ctypes
import hashlib
import io
import struct
import threading
from ctypes import wintypes

import janelas
import psutil
from PIL import Image

ADICIONA, MUDA, TIRA, VERSAO = 0, 1, 2, 4
MSG, ICONE, DICA, ESTADO, GUID = 1, 2, 4, 8, 0x20
ASSINATURA = 0x34753423
LADO = 16  # metade do ícone na barra, em px
CLIQUES = {"esq": (0x201, 0x202, 0x400), "duplo": (0x203, 0x202), "dir": (0x204, 0x205, 0x7B)}


class Bandeja:
    """O que cada programa contou do ícone dele."""

    def __init__(self, imagem=lambda hicon: None):
        self.clique = (0, 0)  # onde foi o último clique num ícone (px de verdade)
        self.itens, self.imagem = {}, imagem  # chave -> {hwnd, uid, cb, versao, dica, png, oculto}

    def recebe(self, dados):
        """Um aviso (NOTIFYICONDATA de 32 bits, com 8 bytes de cabeçalho). True se entendeu."""
        if len(dados) < 8 + 288 or struct.unpack_from("<I", dados)[0] != ASSINATURA:
            return False
        acao = struct.unpack_from("<I", dados, 4)[0]
        d = dados[8:]
        hwnd, uid, tem, cb, hicon = struct.unpack_from("<5I", d, 4)
        chave = d[936:952].hex() if tem & GUID and len(d) >= 952 else f"{hwnd:x}-{uid:x}"
        if acao == TIRA:
            self.itens.pop(chave, None)
        elif acao in (ADICIONA, MUDA):
            i = self.itens.setdefault(chave, {"hwnd": hwnd, "uid": uid, "cb": 0, "versao": 0, "dica": "", "png": None, "oculto": False})
            if hwnd:  # quem usa GUID pode mandar as mudanças sem dizer a janela
                i["hwnd"], i["uid"] = hwnd, uid
            if tem & MSG:
                i["cb"] = cb
            if tem & DICA:
                i["dica"] = d[24:280].decode("utf-16-le", "replace").split("\0")[0]
            if tem & ESTADO:
                estado, mascara = struct.unpack_from("<2I", d, 280)
                if mascara & 1:
                    i["oculto"] = bool(estado & 1)
            if tem & ICONE:
                i["png"] = self.imagem(hicon) or i["png"]
        elif acao == VERSAO and chave in self.itens and len(d) >= 804:
            self.itens[chave]["versao"] = struct.unpack_from("<I", d, 800)[0]
        return True


def onde(dados, clique):
    """Resposta de "onde está o meu ícone?" (Shell_NotifyIconGetRect): 1 = o canto de cima, 2 = o tamanho. None = não é essa pergunta."""
    if len(dados) < 8 or struct.unpack_from("<I", dados)[0] != ASSINATURA:
        return None
    pergunta = struct.unpack_from("<I", dados, 4)[0]
    if pergunta not in (1, 2):
        return None
    x, y = (clique[0] - LADO, clique[1] - LADO) if pergunta == 1 else (2 * LADO, 2 * LADO)
    return (y & 0xFFFF) << 16 | x & 0xFFFF


def mensagens(item, botao, x, y):
    """[(wParam, lParam)] que o programa espera de um clique no ícone dele."""
    uid, saida = item["uid"], []
    for m in CLIQUES[botao]:
        if m in (0x400, 0x7B) and item["versao"] < 3:  # programa antigo: só os cliques do mouse
            continue
        if item["versao"] >= 4:
            saida.append(((y & 0xFFFF) << 16 | x & 0xFFFF, (uid & 0xFFFF) << 16 | m))
        else:
            saida.append((uid, m))
    return saida


class ICONINFO(ctypes.Structure):
    _fields_ = [("icon", wintypes.BOOL), ("x", wintypes.DWORD), ("y", wintypes.DWORD), ("mask", wintypes.HBITMAP), ("cor", wintypes.HBITMAP)]


class BITMAP(ctypes.Structure):
    _fields_ = [("tipo", wintypes.LONG), ("w", wintypes.LONG), ("h", wintypes.LONG), ("linha", wintypes.LONG),
                ("planos", wintypes.WORD), ("bits", wintypes.WORD), ("dados", ctypes.c_void_p)]


class COPYDATA(ctypes.Structure):
    _fields_ = [("tipo", ctypes.c_size_t), ("n", wintypes.DWORD), ("p", ctypes.c_void_p)]


def _png(hicon):
    """O desenho do ícone, na hora: o programa pode apagar ele logo depois."""
    u, g = ctypes.WinDLL("user32"), ctypes.WinDLL("gdi32")
    g.CreateCompatibleDC.restype = g.CreateDIBSection.restype = g.SelectObject.restype = ctypes.c_void_p
    info, bm = ICONINFO(), BITMAP()
    if not hicon or not u.GetIconInfo(ctypes.c_void_p(hicon), ctypes.byref(info)):
        return None
    g.GetObjectW(ctypes.c_void_p(info.cor or info.mask), ctypes.sizeof(bm), ctypes.byref(bm))
    for b in (info.cor, info.mask):
        if b:
            g.DeleteObject(ctypes.c_void_p(b))
    lado = max(16, min(256, bm.w))
    cab, bits = struct.pack("<IiiHHIIiiII", 40, lado, -lado, 1, 32, 0, 0, 0, 0, 0, 0), ctypes.c_void_p()
    dc = ctypes.c_void_p(g.CreateCompatibleDC(None))
    bmp = ctypes.c_void_p(g.CreateDIBSection(dc, cab, 0, ctypes.byref(bits), None, 0))
    antes = ctypes.c_void_p(g.SelectObject(dc, bmp))

    def desenha(modo):
        ctypes.memset(bits, 0, lado * lado * 4)
        u.DrawIconEx(dc, 0, 0, ctypes.c_void_p(hicon), lado, lado, 0, None, modo)
        g.GdiFlush()
        return ctypes.string_at(bits, lado * lado * 4)

    img = Image.frombuffer("RGBA", (lado, lado), desenha(3), "raw", "BGRA", 0, 1).copy()
    if not img.getchannel("A").getbbox():  # ícone velho, sem transparência própria: vale a máscara
        mascara = Image.frombuffer("RGBA", (lado, lado), desenha(1), "raw", "BGRA", 0, 1).getchannel("R")
        img.putalpha(mascara.point(lambda v: 0 if v else 255))
    g.SelectObject(dc, antes)
    g.DeleteObject(bmp)
    g.DeleteDC(dc)
    saida = io.BytesIO()
    img.save(saida, "PNG")
    return saida.getvalue()


bandeja = Bandeja(_png)


# rodam o programa de outro: o ícone do .exe não diz quem é
GENERICOS = {"explorer.exe", "electron.exe", "python.exe", "pythonw.exe", "rundll32.exe", "powershell.exe", "javaw.exe", "autohotkey64.exe"}


def programa(chave):
    """De onde tirar o ícone grande (o da bandeja tem 16 pontos e fica borrado); None = só tem o da bandeja."""
    i, pid = bandeja.itens.get(chave), wintypes.DWORD()
    if not i:
        return None
    ctypes.windll.user32.GetWindowThreadProcessId(i["hwnd"], ctypes.byref(pid))
    try:
        exe = psutil.Process(pid.value).exe()
    except psutil.Error:
        return None
    if exe.rsplit("\\", 1)[-1].lower() in GENERICOS:
        return None
    app = janelas._app_do_processo(pid.value, exe) if "\\WindowsApps\\" in exe else ""
    return "shell:AppsFolder\\" + app if app else exe


def _nome(hwnd):
    pid = wintypes.DWORD()
    ctypes.windll.user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    try:
        return psutil.Process(pid.value).name().rsplit(".", 1)[0]
    except psutil.Error:
        return ""


# volume, rede e bateria do próprio Windows: a barra já mostra
DO_WINDOWS = {f"{n}ae2078e323294282c1e41cb67d5b9c" for n in ("73", "74", "75", "76")}


def listar():
    """[{id, nome, v}] pra página; o programa que morreu sem avisar sai daqui."""
    saida = []
    for chave, i in list(bandeja.itens.items()):
        if not ctypes.windll.user32.IsWindow(i["hwnd"]):
            bandeja.itens.pop(chave, None)
        elif not i["oculto"] and i["png"] and chave not in DO_WINDOWS:
            saida.append({"id": chave, "nome": i["dica"] or _nome(i["hwnd"]), "v": hashlib.md5(i["png"]).hexdigest()[:8]})
    return sorted(saida, key=lambda i: i["id"])


def clicar(chave, botao):
    i = bandeja.itens.get(chave)
    if not i or not i["cb"] or botao not in CLIQUES:
        return
    u, p, pid = ctypes.WinDLL("user32"), wintypes.POINT(), wintypes.DWORD()
    u.SetThreadDpiAwarenessContext.argtypes, u.SetThreadDpiAwarenessContext.restype = [ctypes.c_void_p], ctypes.c_void_p
    antes = u.SetThreadDpiAwarenessContext(-4)  # senão o Windows dá a posição dividida pela escala da tela (125%)
    u.GetCursorPos(ctypes.byref(p))
    u.SetThreadDpiAwarenessContext(antes)
    bandeja.clique = (p.x, p.y)
    u.GetWindowThreadProcessId(i["hwnd"], ctypes.byref(pid))
    u.keybd_event(0x12, 0, 0, 0)  # como em janelas.abrir: sem isso o programa não pode vir pra frente
    u.keybd_event(0x12, 0, 2, 0)
    u.AllowSetForegroundWindow(pid.value)
    if botao == "dir":  # sem ser a janela da frente, o menu não fecha ao clicar fora (e o de outro programa fica junto)
        u.SetForegroundWindow(ctypes.c_void_p(i["hwnd"]))
    for wp, lp in mensagens(i, botao, p.x, p.y):
        u.PostMessageW(ctypes.c_void_p(i["hwnd"]), i["cb"], ctypes.c_size_t(wp), ctypes.c_ssize_t(lp))


def _rodar(ligada):
    u, k = ctypes.WinDLL("user32"), ctypes.WinDLL("kernel32")
    proc = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_void_p, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t)

    class WNDCLASS(ctypes.Structure):
        _fields_ = [("style", wintypes.UINT), ("proc", proc), ("a", ctypes.c_int), ("b", ctypes.c_int), ("inst", ctypes.c_void_p),
                    ("icon", ctypes.c_void_p), ("cur", ctypes.c_void_p), ("bg", ctypes.c_void_p), ("menu", wintypes.LPCWSTR), ("nome", wintypes.LPCWSTR)]

    P = ctypes.c_void_p
    u.DefWindowProcW.argtypes = [P, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t]
    u.DefWindowProcW.restype = ctypes.c_ssize_t
    u.SendMessageTimeoutW.argtypes = [P, wintypes.UINT, ctypes.c_size_t, ctypes.c_ssize_t, wintypes.UINT, wintypes.UINT, P]
    u.FindWindowExW.argtypes, u.FindWindowExW.restype = [P, P, wintypes.LPCWSTR, wintypes.LPCWSTR], P
    u.CreateWindowExW.argtypes = [wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD, *[ctypes.c_int] * 4, P, P, P, P]
    u.CreateWindowExW.restype = k.GetModuleHandleW.restype = P
    u.SetWindowPos.argtypes = [P, P, *[ctypes.c_int] * 4, wintypes.UINT]
    u.SetTimer.argtypes = [P, ctypes.c_size_t, wintypes.UINT, P]
    u.DestroyWindow.argtypes = [P]
    u.ChangeWindowMessageFilterEx.argtypes = [P, wintypes.UINT, wintypes.DWORD, P]
    eu = None

    def do_explorer():
        h = None
        while h := u.FindWindowExW(None, h, "Shell_TrayWnd", None):
            if h != eu:
                return h

    @proc
    def janela(h, msg, w, lp):
        if msg == 0x4A:  # WM_COPYDATA
            c = ctypes.cast(lp, ctypes.POINTER(COPYDATA)).contents
            aviso = c.tipo == 1
            dados = ctypes.string_at(c.p, c.n) if c.tipo in (1, 3) and c.p else b""
            if c.tipo == 3 and (lugar := onde(dados, bandeja.clique)) is not None:
                return lugar
            resposta, dele = ctypes.c_size_t(), do_explorer()
            if dele:
                u.SendMessageTimeoutW(dele, msg, w, lp, 2, 2000, ctypes.byref(resposta))
            try:
                if aviso and bandeja.recebe(dados) and struct.unpack_from("<I", dados, 4)[0] == ADICIONA:
                    return 1  # o Explorer já tinha esse ícone e diria que não: pro programa, deu certo
            except Exception as e:  # um aviso torto não pode travar o programa que mandou
                print(f"[bandeja] {e!r}")
            return resposta.value
        if msg == 0x113:  # WM_TIMER
            if not ligada():
                u.DestroyWindow(h)
            elif u.FindWindowExW(None, None, "Shell_TrayWnd", None) != h:
                u.SetWindowPos(h, -1, 0, 0, 0, 0, 0x13)  # sempre a primeira que os programas acham
            return 0
        if msg == 2:  # WM_DESTROY
            u.PostQuitMessage(0)
            return 0
        if msg >= 0x400 and (dele := do_explorer()):  # recado de alguém pra barra do Windows
            resposta = ctypes.c_size_t()
            u.SendMessageTimeoutW(dele, msg, w, lp, 2, 2000, ctypes.byref(resposta))
            return resposta.value
        return u.DefWindowProcW(h, msg, w, lp)

    inst = k.GetModuleHandleW(None)
    u.RegisterClassW(ctypes.byref(WNDCLASS(proc=janela, inst=inst, nome="Shell_TrayWnd")))
    espera = threading.Event()
    while True:
        while not ligada() or not do_explorer():  # no login, a barra do Explorer nasce primeiro
            espera.wait(2)
        eu = u.CreateWindowExW(0x08000088, "Shell_TrayWnd", None, 0x80000000, 0, 0, 0, 0, None, None, inst, None)
        if not eu:
            print("[bandeja] não consegui criar a janela")
            return
        u.ChangeWindowMessageFilterEx(eu, 0x4A, 1, None)
        u.SetWindowPos(eu, -1, 0, 0, 0, 0, 0x13)
        u.SetTimer(eu, 1, 300, None)
        # pede pra todo mundo contar de novo os ícones, como quando o Explorer reinicia
        u.SendNotifyMessageW(0xFFFF, u.RegisterWindowMessageW("TaskbarCreated"), 0, 0)
        m = wintypes.MSG()
        while u.GetMessageW(ctypes.byref(m), None, 0, 0) > 0:
            u.DispatchMessageW(ctypes.byref(m))
        eu = None
        bandeja.itens.clear()


def ligar(ligada):
    threading.Thread(target=_rodar, args=(ligada,), daemon=True, name="bandeja").start()
