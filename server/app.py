"""Mesa: controla o som do notebook pela rede.

HTTPS (porta 8443): o app em si (PWA instalável no tablet).
HTTP  (porta 8070): só a página de configuração, pra baixar o certificado.
"""
import asyncio
import hashlib
import json
import mimetypes
import os
import socket
import subprocess
import sys
import time
from contextlib import asynccontextmanager
from pathlib import Path

# COM da thread principal em modo MTA: sem isso o comtypes abre em STA e as
# chamadas assíncronas do WinRT (painel de mídia) nunca terminam.
sys.coinit_flags = 0
sys.path.insert(0, str(Path(__file__).parent))

ROOT = Path(__file__).resolve().parent.parent
HTTPS_PORT = 8443
HTTP_PORT = 8070

# Rodando com pythonw (sem janela, ao iniciar o Windows) não existe console: vai tudo pro log. Aberto pelo Node (a chegada, no
# login), a saída existe mas é o nada: por isso olha também o nome do programa.
exe = Path(sys.executable).name.lower()
if exe in ("pythonw.exe", "mesa.exe") or sys.stdout is None or sys.stderr is None:
    (ROOT / "logs").mkdir(exist_ok=True)
    log = ROOT / "logs" / "mesa.log"
    # só o vigia gira o log (o filho não consegue renomear arquivo aberto pelo pai no Windows)
    if not os.environ.get("MESA_CHILD") and log.exists() and log.stat().st_size > 1_000_000:
        log.replace(log.with_suffix(".old.log"))
    sys.stdout = sys.stderr = open(log, "a", encoding="utf-8", buffering=1)
import vigia  # noqa: E402

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")  # antes do numpy: ele reservava 400 MB pra 16 threads de uma conta que a Mesa não faz
if __name__ == "__main__" and exe in ("pythonw.exe", "mesa.exe") and not os.environ.get("MESA_CHILD"):
    if exe == "mesa.exe" or not vigia.abre_com_nome(__file__):
        vigia.supervise(__file__, HTTPS_PORT)  # antes de carregar o resto: este processo só vigia
    sys.exit()

import uvicorn  # noqa: E402
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect  # noqa: E402
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse  # noqa: E402
from fastapi.staticfiles import StaticFiles  # noqa: E402
from audio import Mixer  # noqa: E402
import bandeja  # noqa: E402
import bluetooth  # noqa: E402
import controles  # noqa: E402
import wifi  # noqa: E402
import battery  # noqa: E402
import janelas  # noqa: E402
import manete  # noqa: E402
import menu  # noqa: E402
import tecla  # noqa: E402
import appicon  # noqa: E402
import bloqueio  # noqa: E402
import desk  # noqa: E402
import contagem  # noqa: E402
import notas  # noqa: E402
import jogos  # noqa: E402
import tablet  # noqa: E402
from certs import DIR as CERT_DIR, ensure_certs, lan_ips  # noqa: E402
import icons  # noqa: E402
from media import Media  # noqa: E402
import pads  # noqa: E402
import pairing  # noqa: E402
import pcstats  # noqa: E402
import psutil  # noqa: E402
from discord_rpc import Discord  # noqa: E402
from eq import Equalizer  # noqa: E402
from spotify import Spotify, SpotifyError  # noqa: E402
from tabs import Tabs  # noqa: E402
from teclado import Teclado  # noqa: E402
from luz import Luz  # noqa: E402
import noru  # noqa: E402
import suggest  # noqa: E402
from rta import Rta  # noqa: E402
import tailscale  # noqa: E402
import updates  # noqa: E402
from video import Video  # noqa: E402

WEB = ROOT / "web"

clients: set[WebSocket] = set()
barra_clients: set[WebSocket] = set()  # a barra (web/desk/barra.html), pra lista de janelas
menu_clients: set[WebSocket] = set()  # a tela de apps (web/desk/menu.html)
troca_clients: set[WebSocket] = set()  # a fila do Alt+Tab (web/desk/troca.html)
palco_clients: set[WebSocket] = set()  # o Palco do Win+Tab (web/desk/palco.html)
luz_clients: dict[WebSocket, list] = {}  # telas do PC com as luzes do fundo -> [monitor, coberta por janela?]
sinal_clients: set[WebSocket] = set()  # tela da direita: o sinal chegando em cada saída
capsula_clients: set[WebSocket] = set()  # as animações das janelas (web/desk/anima.html)
prontas: set[WebSocket] = set()  # telas do PC já desenhadas inteiras
desk_clients: set[WebSocket] = set()  # telas do PC (só elas recebem uso, clima e tarefas)
loop: asyncio.AbstractEventLoop | None = None


async def envia(ws, texto):
    """Resposta que saiu depois de um await longo: se a página já fechou, não há pra quem mandar."""
    try:
        await ws.send_text(texto)
    except (WebSocketDisconnect, RuntimeError):
        pass


async def broadcast(msg: dict):
    data = json.dumps(msg, separators=(",", ":"))
    # medidor de volume não vai pras telas do PC: redesenhar 25x por segundo travava o mouse
    # as telas do PC podem estar mostrando o que toca no tablet: a música delas vai por desk_media()
    pula = msg.get("t") in ("lvl", "rta", "media")
    for ws in list(clients - desk_clients if pula else clients):
        try:
            await ws.send_text(data)
        except Exception:
            clients.discard(ws)
    if msg.get("t") == "media":
        await desk_media()


def musica_da_tela():
    return tablet.escolhe(media.snapshot(), time.monotonic())


async def desk_media():
    if desk_clients:
        await to_desk("media", musica_da_tela())


def from_thread(kind):
    def cb(payload):
        if loop and (clients - desk_clients if kind in ("lvl", "rta") else clients):
            asyncio.run_coroutine_threadsafe(broadcast({"t": kind, "d": payload}), loop)
    return cb


lvl_tablet, sinal_antes, pico_geral = from_thread("lvl"), [0.0], [0.0]


def a_vista(ws):
    """A tela do PC está aparecendo (nenhuma janela por cima)? A que não disse qual é o monitor dela conta como sim."""
    return not luz_clients.get(ws, (0, False))[1]


async def manda_sinal(d):
    msg = json.dumps({"t": "sinal", "d": d}, separators=(",", ":"))
    for ws in filter(a_vista, list(sinal_clients)):
        try:
            await ws.send_text(msg)
        except Exception:
            sinal_clients.discard(ws)


def medidores(picos):
    """Tudo pro tablet; pra tela da direita só 12x por segundo (a página completa o movimento)."""
    lvl_tablet(picos)
    pico_geral[0] = picos.get("master", 0.0)
    agora = time.monotonic()
    if not (loop and sinal_clients) or agora - sinal_antes[0] < .08:
        return
    sinal_antes[0] = agora
    asyncio.run_coroutine_threadsafe(manda_sinal(picos), loop)


mixer = Mixer(on_state=from_thread("mix"), on_meters=medidores,
              medindo=lambda: 1 if clients - desk_clients else 2 if any(map(a_vista, [*sinal_clients, *luz_clients])) else 0)
equalizer = Equalizer()
rta = Rta(on_levels=from_thread("rta"))  # grave/médio/agudo pro Clock
viu_espectro = lambda barras: loop and asyncio.run_coroutine_threadsafe(to_teq(barras), loop)
viu_roda = lambda d, shift: loop and asyncio.run_coroutine_threadsafe(to_teq({"d": d, "shift": shift}, "troda"), loop)
teclado = Teclado(ROOT / "config" / "teclado.on", on_espectro=viu_espectro, on_roda=viu_roda)  # música no K617


async def to_teq(dados, tipo="tspec"):
    msg = json.dumps({"t": tipo, "d": dados}, separators=(",", ":"))
    for ws in list(teclado.vendo):
        try:
            await ws.send_text(msg)
        except Exception:
            teclado.sair(ws)


def on_media(s):
    teclado.media(s, media.art)
    if loop:
        asyncio.ensure_future(broadcast({"t": "media", "d": s}))


media = Media(on_change=on_media)
video = Video()
tabs = Tabs()
discord = Discord(on_change=from_thread("discord"))
spotify = Spotify()
spnow = {"playing": False, "title": ""}  # Spotify tocando (pela conta, vale pro Spotify Web também)
upd = {"behind": 0, "ext": updates.extension_changed(), "ts": None}  # versão nova no git / extensão mudou / endereço do Tailscale
ext_clients: set[WebSocket] = set()  # extensão do navegador (canal de volta pro YouTube)


async def send_ext(msg: dict):
    data = json.dumps(msg)
    for ws in list(ext_clients):
        try:
            await ws.send_text(data)
        except Exception:
            ext_clients.discard(ws)


# ---------------- pads que abrem um painel quando o app já está aberto ----------------
def pad_app(pad):
    """Qual painel esse pad abre: spotify, youtube, discord, app:<exe> ou None (só executa)."""
    a = pad.get("action") or {}
    if a.get("type") != "open":
        return None
    if pad.get("process"):
        return "app:" + str(pad["process"]).lower()
    t = str(a.get("target") or "").lower()
    if "spotify" in t:
        return "spotify"
    if "youtube.com" in t or "youtu.be" in t:
        return "youtube"
    if "discord" in t:
        return "discord"
    if t.endswith(".exe"):
        return "app:" + Path(t).name
    # pad com o mesmo nome de um canal do mixer (ex.: "Brawlhalla")
    label = str(pad.get("label") or "").strip().lower()
    for ch in (mixer.state() or {}).get("channels", []):
        if label and ch["name"].lower() == label:
            return "app:" + ch["id"]
    return None


def app_running(key):
    if key == "youtube":
        return bool(video.tabs)
    exe = {"spotify": "spotify.exe", "discord": "discord.exe"}.get(key) or key.removeprefix("app:")
    return any((p.info["name"] or "").lower() == exe for p in psutil.process_iter(["name"]))


async def panel_data(key):
    if key == "youtube":
        return video.queue()
    if key == "spotify":
        try:
            return await asyncio.to_thread(spotify.panel)
        except SpotifyError as e:
            return {"status": "error", "error": str(e)}
    if key == "discord":
        return discord.snapshot()
    return None


async def send_panel(ws, key):
    await envia(ws, json.dumps({"t": "panel", "d": {"app": key, "data": await panel_data(key)}}))


def system_action(action):
    if action == "lock":
        bloqueio.bloqueia()
    elif action == "restart":
        subprocess.Popen(["shutdown", "/r", "/t", "0"], creationflags=subprocess.CREATE_NO_WINDOW)
    elif action == "shutdown":
        subprocess.Popen(["shutdown", "/s", "/t", "0"], creationflags=subprocess.CREATE_NO_WINDOW)

def fundo_rodando():
    pasta = str(ROOT / "fundo").lower()
    for p in psutil.process_iter(["name"]):
        if (p.info["name"] or "").lower() == "electron.exe":  # a linha de comando só dos que interessam: a de todos levava 2 s
            try:
                if pasta in " ".join(p.cmdline()).lower():
                    return True
            except psutil.Error:  # fechou no meio, ou é de outro usuário
                pass
    return False


def liga_fundo():
    """Fundo das telas (fundo/, Electron), se este PC usa (config/fundo.on) e ele não está aberto."""
    if (ROOT / "config" / "fundo.on").exists() and not fundo_rodando():
        vigia.abre_fundo()


async def watch_fundo():
    while True:  # fechou (travou, alguém matou): volta em até 30 s
        await asyncio.to_thread(liga_fundo)
        await asyncio.sleep(30)


# ---------------- app (HTTPS) ----------------
@asynccontextmanager
async def lifespan(_):
    global loop
    loop = asyncio.get_running_loop()
    mixer.start()
    janelas.vigia_monitores()
    if (ROOT / "config" / "teclado.on").exists():
        teclado.start()
    tasks = [asyncio.create_task(media.run()), asyncio.create_task(watch_pads()),
             asyncio.create_task(prune_video()), asyncio.create_task(watch_web()),
             asyncio.create_task(watch_channels()), asyncio.create_task(watch_updates()),
             asyncio.create_task(watch_spotify()),
             asyncio.create_task(watch_battery()),
             asyncio.create_task(watch_pc()), asyncio.create_task(acende_luzes()), asyncio.create_task(watch_weather()),
             asyncio.create_task(watch_fundo()), asyncio.create_task(bloqueio.cuida()),
             asyncio.create_task(watch_barra())]
    loop_menu = asyncio.get_running_loop()
    janelas.anima = anima_janela
    # só troca o Iniciar pela nossa tela se ela está mesmo ligada: senão a tecla Windows fica como é
    tecla.ligar(lambda: bool(menu_clients),
                lambda: asyncio.run_coroutine_threadsafe(manda_menu({"t": "menu"}), loop_menu),
                lambda: bool(palco_clients),
                lambda volta: asyncio.run_coroutine_threadsafe(manda_palco(volta), loop_menu),
                lambda: bool(barra_clients),
                lambda n: asyncio.run_coroutine_threadsafe(abre_barra(janelas.na_posicao(n), tecla=True), loop_menu),
                lambda: bool(troca_clients) and janelas.frente() != "jogo",  # num jogo o do Windows é mais seguro
                lambda a, volta: asyncio.run_coroutine_threadsafe(manda_troca(a, volta), loop_menu),
                lambda a: janelas.atalho(a) if capsula_clients and desk.CAPSULA.exists() else None,
                atalho_janela)
    manete.ligar(controle.frente, lambda b, d: asyncio.run_coroutine_threadsafe(controle.botao(b, d), loop_menu),
                 lambda: asyncio.run_coroutine_threadsafe(controle.mudou(), loop_menu))
    bandeja.ligar((ROOT / "config" / "barra.on").exists)
    yield
    for t in tasks:
        t.cancel()


async def watch_spotify():
    """O controle de mídia do Windows não mostra tudo (Spotify Web no Opera, por exemplo): pergunta
    pra conta do Spotify de tempos em tempos se tem algo tocando."""
    global spnow
    while True:
        if spotify.waiting():
            await asyncio.sleep(spotify.waiting() + 1)
            continue
        if not clients:  # ninguém olhando: não gasta pedido
            await asyncio.sleep(10)
            continue
        try:
            n = await asyncio.to_thread(spotify.now_playing)
        except Exception:
            n = None
        n = n or {"playing": False, "title": ""}
        if n != spnow:
            spnow = n
            await broadcast({"t": "spnow", "d": spnow})
        await asyncio.sleep(20 if n["playing"] else 45)


def battery_state():
    st = mixer.state() or {}
    return {"laptop": battery.laptop(), "bt": battery.bluetooth([d["name"] for d in st.get("devices") or []]),
            "tablet": tablet.aneis(time.monotonic())}


async def watch_barra():
    """Programas abertos pra barra: só manda quando muda (ou quando uma barra chega)."""
    ultimo, quem = [], set()
    while True:
        if barra_clients:
            d = await asyncio.to_thread(janelas.listar)
            textos = [json.dumps({"t": "barra", "d": d}), json.dumps({"t": "bandeja", "d": bandeja.listar()})]
            for ws in list(barra_clients):
                for texto in textos:
                    if texto not in ultimo or ws not in quem:
                        try:
                            await ws.send_text(texto)
                        except Exception:
                            barra_clients.discard(ws)
            ultimo, quem = textos, set(barra_clients)
        await asyncio.sleep(0.5)


# ---------------- manete nas telas do PC ----------------
class Manete:
    """Qual página recebe os botões: Palco ou tela de apps, se abertos; senão a tela inicial, se é ela na frente.
    A barra pega o lugar de qualquer uma quando a pessoa desce até ela."""

    def __init__(self):
        self.paginas, self.abertas = {}, set()  # nome -> ws; "menu"/"palco" abertos agora
        self.area, self.barra, self.tela, self.usando, self.escrevendo = False, False, "meio", False, False
        self.segura = None  # a página que recebeu o A apertado e ainda não o soltar

    def base(self):
        if self.escrevendo:  # o teclado na tela mora na barra e pega todos os botões
            return "barra"
        return next((n for n in ("palco", "menu") if n in self.abertas), self.tela if self.area else None)

    async def manda(self, nome, b, d=True):
        ws = self.paginas.get(nome)
        if ws:
            try:
                await ws.send_text(json.dumps({"t": "manete", "d": {"b": b, "d": d}}))
            except Exception:
                self.paginas.pop(nome, None)

    async def solta(self):
        """A página vai deixar de receber a manete: sem isso o "segure pra desligar" dela dispara sozinho."""
        if self.segura:
            nome, self.segura = self.segura, None
            await self.manda(nome, "some")

    async def larga_barra(self):
        if self.barra:
            self.barra = False
            await self.manda("barra", "some")

    async def teclado(self, sim):
        if sim == self.escrevendo or "barra" not in self.paginas:
            return
        await self.larga_barra()
        self.escrevendo = sim
        await self.paginas["barra"].send_text(json.dumps({"t": "escrever", "d": sim}))

    def frente(self):
        """Chamado da thread que lê a manete."""
        f = janelas.frente()
        self.area = f == "area"
        return f if f == "trancado" else "mesa" if self.base() else f if f == "jogo" else ""

    async def mudou(self):
        if not self.base():
            await self.larga_barra()
            await self.solta()

    async def botao(self, b, desce):
        base = self.base()
        if b == "guia":
            self.usando = True
            await self.solta()
            await self.larga_barra()
            if self.escrevendo:
                await self.teclado(False)
                base = self.base()
            if base == "palco":
                await self.manda("palco", "b")
            else:
                await manda_menu({"t": "menu"})
        elif not base:  # num programa comum só o RB e o Y chegam aqui (o resto é mouse e teclado, em manete.py)
            if b == "rb" and desce:
                self.usando = True
                await manda_palco(False)
            elif b == "y" and desce:
                await self.teclado(True)
        elif self.escrevendo:
            await self.manda("barra", b, desce)
        elif b in ("lb", "rb"):
            if not desce:
                return
            self.usando = True
            await self.solta()
            await self.larga_barra()
            if base in ("menu", "palco"):  # fecha uma e abre a outra
                await self.manda(base, "fecha")
                await (manda_palco(False) if base == "menu" else manda_menu({"t": "menu"}))
            else:  # na área de trabalho: de uma tela pra outra
                telas = [t for t in ("note", "meio", "direita") if t in self.paginas]
                await self.manda(base, "some")
                self.tela = telas[(telas.index(base) + (1 if b == "rb" else -1)) % len(telas)] if base in telas else "meio"
                await self.manda(self.tela, "entra")
        else:
            nome = "barra" if self.barra else base
            if b == "a":  # quem recebeu o apertar recebe o soltar, mesmo que outra tela tenha aberto no meio
                nome, self.segura = (nome, nome) if desce else (self.segura or nome, None)
            await self.manda(nome, b, desce)

    async def recebe(self, ws, msg):
        a, nome = msg.get("a"), next((n for n, w in self.paginas.items() if w is ws), None)
        if a == "entrei" and msg.get("p") in ("menu", "palco", "barra", "meio", "note", "direita"):
            self.paginas[msg["p"]] = ws
        elif a == "aberto" and nome:
            (self.abertas.add if msg.get("v") else self.abertas.discard)(nome)
            if not msg.get("v"):
                await self.teclado(False)
                await self.larga_barra()
            elif self.usando:
                await self.manda(nome, "entra")
            if not self.abertas:
                self.usando = False
        elif a == "teclado":
            await self.teclado(bool(msg.get("v")))
        elif a == "sai" and nome == "barra":
            await self.larga_barra()
            await self.manda(self.base(), "entra")
        elif a == "sai" and nome and msg.get("lado") == "baixo" and "barra" in self.paginas:
            self.barra = True
            await self.manda(nome, "some")
            await self.manda("barra", "entra")

    def saiu(self, ws):
        for n in [n for n, w in self.paginas.items() if w is ws]:
            del self.paginas[n]
            self.abertas.discard(n)
            if n == "barra":
                self.escrevendo = self.barra = False
            if n == self.tela:  # o monitor dela desligou: a manete volta pra do meio
                self.tela = "meio"
            if n == self.segura:
                self.segura = None


controle = Manete()


async def abre_barra(ident, tecla=False):
    """Clique num programa da barra ou Win+número. Se estava fechado, a barra mostra que está abrindo."""
    if not await asyncio.to_thread(janelas.abrir, ident):
        return
    msg = json.dumps({"t": "abrindo", "d": {"id": ident, "tecla": tecla}})
    for ws in list(barra_clients):
        try:
            await ws.send_text(msg)
        except Exception:
            barra_clients.discard(ws)


async def manda_menu(msg):
    for ws in list(menu_clients):
        try:
            await ws.send_text(json.dumps(msg))
        except Exception:
            menu_clients.discard(ws)


def anima_janela(a, h):
    """Da barra (noutra thread): a cápsula ligada faz animado; False = faça do jeito comum."""
    if not capsula_clients or not desk.CAPSULA.exists():
        return False
    msg = json.dumps({"t": "capsula-janela", "a": a, "h": h})
    for ws in list(capsula_clients):
        asyncio.run_coroutine_threadsafe(ws.send_text(msg), loop)
    return True


def atalho_janela(a, h):
    """Do gancho do teclado (noutra thread): os atalhos de janela, com a animação da cápsula."""
    if a in ("desce", "solta", "fecha"):
        anima_janela(a, h)
    else:
        asyncio.run_coroutine_threadsafe(manda_todas(a), loop)


async def manda_todas(a):
    msg = json.dumps({"t": "capsula-todas", "a": a, "d": await asyncio.to_thread(janelas.de_pe)})
    for ws in list(capsula_clients):
        await ws.send_text(msg)


tranca_troca = asyncio.Lock()  # em ordem: o "solta" não pode passar na frente da lista, que demora mais


async def manda_troca(a, volta):
    async with tranca_troca:
        msg = {"t": a}
        if a == "tab":
            msg |= {"volta": volta, "d": await asyncio.to_thread(janelas.palco, media.snapshot(), tabs.list)}
        texto = json.dumps(msg)
        for ws in list(troca_clients):
            try:
                await ws.send_text(texto)
            except Exception:
                troca_clients.discard(ws)


async def manda_palco(volta):
    msg = json.dumps({"t": "tab", "volta": volta, "d": await asyncio.to_thread(janelas.palco, media.snapshot(), tabs.list)})
    for ws in list(palco_clients):
        try:
            await ws.send_text(msg)
        except Exception:
            palco_clients.discard(ws)


# o botão direito no fundo das telas do PC
SISTEMA = {"area": "shell:Desktop", "terminal": "wt.exe", "tela": "ms-settings:display", "som": "ms-settings:sound", "wifi": "ms-settings:network-wifi", "bluetooth": "ms-settings:bluetooth", "tarefas": "taskmgr.exe"}


def abre_sistema(alvo):
    try:
        os.startfile(alvo)
    except FileNotFoundError:
        if alvo != "wt.exe":
            raise
        os.startfile("powershell.exe", cwd=Path.home())  # Windows 10 sem o Terminal


def muda_barra(app):
    """Fixa/tira da barra um app ou jogo da tela de apps (o id vem da página: só o que está na lista)."""
    j = jogos.achar(app.rsplit("/", 1)[-1]) if app.startswith("steam://rungameid/") else None
    nome = j["nome"] if j else next((a["nome"] for a in menu.apps if a["id"] == app), None)
    if nome:
        janelas.alterna_app(app, nome, j and j["capa"])


def prateleira():
    """Os jogos, iguais na tela de apps e no canto da tela do meio."""
    na_barra = {f.get("app") for f in janelas.fixos()}
    return [{**j, "barra": f"steam://rungameid/{j['id']}" in na_barra} for j in jogos.recentes()]


tarefa_apps = []  # guardada: o Python joga fora tarefa que ninguém segura


async def rele_apps():
    await manda_apps()
    await asyncio.to_thread(menu.ler)
    await manda_apps()


async def manda_apps():
    """Mudou o que está fixo, ou a tela de apps abriu: ela e a prateleira da tela do meio."""
    msg = await asyncio.to_thread(dados_menu)
    await manda_menu(msg)
    await to_desk("jogos", msg["d"]["jogos"])
    await manda_menu({"t": "biblioteca", "d": await asyncio.to_thread(jogos.toda)})


def dados_menu():
    return {"t": "apps", "d": {"usuario": menu.usuario(), "apps": menu.apps, "fixos": menu.fixos(), "jogos": prateleira(),
                               "barra": [f.get("app") for f in janelas.fixos()]}}


async def watch_battery():
    """Baterias pras telas do PC."""
    while True:
        if clients:
            await broadcast({"t": "bat", "d": battery_state()})
        await asyncio.sleep(30)


async def to_desk(kind, data):
    msg = json.dumps({"t": kind, "d": data}, separators=(",", ":"))
    for ws in list(desk_clients):
        try:
            await ws.send_text(msg)
        except Exception:
            desk_clients.discard(ws)


tarefa_controles, brilho_pedido = [], [None, False]  # brilho: o último valor pedido, e se já tem alguém pondo


async def mexe_controles(msg):
    k, v = msg.get("k"), msg.get("v")
    if k == "brilho":
        if type(v) not in (int, float):
            return
        brilho_pedido[0] = v
        if brilho_pedido[1]:  # arrastando chegam dezenas: quem está pondo pega o mais novo
            return
        brilho_pedido[1] = True
        try:
            while brilho_pedido[0] is not None:
                v, brilho_pedido[0] = brilho_pedido[0], None
                await asyncio.to_thread(controles.brilho, v)
        finally:
            brilho_pedido[1] = False
        return
    if k in ("redes", "rede", "aparelhos", "aparelho"):
        return await lista_controles(msg)
    if k in ("wifi", "bt", "aviao"):
        d = await asyncio.to_thread(controles.radio, k, v is True)
    else:
        d = await asyncio.to_thread(controles.estado)
    await to_barra("controles", d)
    await to_barra("bat", battery_state())


async def to_barra(tipo, dados):
    for ws in list(barra_clients):
        try:
            await ws.send_text(json.dumps({"t": tipo, "d": dados}))
        except Exception:
            barra_clients.discard(ws)


async def lista_controles(msg):
    """As redes ou os aparelhos; com `nome`/`id`, conecta antes e avisa se não deu."""
    k, falhou = msg["k"], None
    qual, ler = ("wifi", wifi.listar) if k in ("redes", "rede") else ("bt", bluetooth.pareados)
    try:
        if k == "rede":
            nome = str(msg.get("nome"))
            falhou = None if await asyncio.to_thread(wifi.conectar, nome) else nome
        elif k == "aparelho":
            ident = str(msg.get("id"))
            falhou = None if await asyncio.to_thread(bluetooth.conectar, ident, msg.get("v") is True) else ident
        await to_barra("lista", {"k": qual, "l": await asyncio.to_thread(ler), "falhou": falhou})
        if k == "redes":  # a lista guardada sai na hora; a placa olha em volta e manda a nova
            await to_barra("lista", {"k": qual, "l": await asyncio.to_thread(ler, True)})
    except OSError as e:  # rádio desligado no meio
        print("[controles]", repr(e))
        await to_barra("lista", {"k": qual, "l": []})
    if k == "rede":
        await to_barra("controles", await asyncio.to_thread(controles.estado))


async def acende_luzes():
    """Conta por onde andam as luzes do fundo e avisa as telas 10x por segundo; a coberta por janela não recebe nada."""
    luz, antes, olhou, ouvindo = Luz(), time.monotonic(), 0.0, False
    while True:
        await asyncio.sleep(.1 if luz_clients else 1)
        agora = time.monotonic()
        dt, antes = min(agora - antes, 2), agora
        luz.anda(dt, pico_geral[0], teclado.pulso_agora())
        if ouvindo != any(map(a_vista, list(luz_clients))):  # o grave só é escutado com alguma tela à vista
            ouvindo = not ouvindo
            teclado.seguir("luz", ouvindo)
        if not luz_clients:
            continue
        # coberta ela para inteira: olha mais vezes, pra já estar andando quando a janela terminar de sair da frente
        if agora - olhou > (1 if all(map(a_vista, luz_clients)) else .15):
            olhou, telas = agora, list(luz_clients)
            try:
                novos = await asyncio.to_thread(janelas.tapados, [luz_clients[w][0] for w in telas])
            except OSError:
                novos = [False] * len(telas)
            for ws, tapada in zip(telas, novos, strict=True):
                if ws in luz_clients and luz_clients[ws][1] != tapada:
                    luz_clients[ws][1] = tapada
                    if tapada:
                        await manda_luz(ws, {"para": 1})
        d = {"f": round(luz.f, 5), "v": round(luz.v, 5), "p": round(min(1.0, teclado.pulso_agora()), 2)}
        for ws, (_, tapada) in list(luz_clients.items()):
            if not tapada:
                await manda_luz(ws, d)


async def manda_luz(ws, d):
    try:
        await ws.send_text(json.dumps({"t": "luz", "d": d}, separators=(",", ":")))
    except Exception:
        luz_clients.pop(ws, None)


async def watch_pc():
    while True:
        if desk_clients:
            await to_desk("pc", await asyncio.to_thread(pcstats.machine))
            await to_desk("ilha", desk.ILHA.exists())  # "Fechar a ilha" nela mesma também muda
            if tablet.estado["mostrando"]:  # o tablet parou de dar notícia: volta pro PC
                await desk_media()
        await asyncio.sleep(2)


weather_now = None


async def watch_weather():
    global weather_now
    last, city = 0.0, None
    while True:
        want = desk.load()["cidade"]
        stale = time.monotonic() - last > (1800 if weather_now and "temp" in weather_now else 60)
        if desk_clients and (want != city or stale):
            city, last = want, time.monotonic()
            weather_now = await asyncio.to_thread(pcstats.weather, city)
            await to_desk("clima", weather_now)
        await asyncio.sleep(5)


async def watch_updates():
    """Confere o repositório 30 s depois de ligar e depois a cada 3 h."""
    await asyncio.sleep(30)
    while True:
        n = await asyncio.to_thread(updates.behind)
        if n != upd["behind"]:
            upd["behind"] = n
            await broadcast({"t": "upd", "d": upd})
        await asyncio.sleep(3 * 3600)


async def watch_channels():
    """channels.json mudou (pelo tablet ou à mão): todo mundo recebe nomes/escondidos novos."""
    last = icons.version()
    while True:
        await asyncio.sleep(1)
        v = icons.version()
        if v != last:
            last = v
            await broadcast({"t": "cfg", "d": icons.config()})


async def watch_pads():
    """Se o pads.json for editado na mão (por mim ou pelo Claude), o tablet atualiza sozinho."""
    pads.load()
    last = None
    while True:
        try:
            m = pads.PATH.stat().st_mtime
            if m != last:
                if last is not None:
                    await broadcast({"t": "pads", "d": pads.load()})
                last = m
        except FileNotFoundError:
            pass
        await asyncio.sleep(1)


async def watch_web():
    """Mudei o app no notebook: todo tablet aberto recarrega sozinho."""
    last = web_version()
    while True:
        await asyncio.sleep(1.5)
        v = web_version()
        if v != last:
            last = v
            await asyncio.sleep(0.5)  # espera terminar de salvar tudo
            await broadcast({"t": "ver", "d": web_version()})


async def prune_video():
    while True:
        await asyncio.sleep(5)
        if video.prune():
            await broadcast({"t": "video", "d": video.snapshot()})


async def send_suggest(ws, pad_id):
    """Segurou o pad: o que dá pra abrir direto nele (já tocou, playlists, mundos, pastas)."""
    pad = next((p for p in pads.load() if p.get("id") == pad_id), None)
    k = suggest.kind(pad) if pad else None
    target = (pad or {}).get("action", {}).get("target", "")
    try:
        if k == "youtube":
            d = await asyncio.to_thread(suggest.youtube)
        elif k == "spotify":
            d = await asyncio.to_thread(suggest.spotify, spotify)
        elif k == "minecraft":
            d = await asyncio.to_thread(suggest.minecraft, target)
        elif k == "vscode":
            d = await asyncio.to_thread(suggest.vscode)
        else:
            d = None
    except Exception as e:
        d = {"sections": [], "note": f"Não deu pra ler: {e}"}
    await envia(ws, json.dumps({"t": "suggest", "d": {"id": pad_id, "kind": k, **(d or {})}}))


async def abre_video(vid):
    q = video.queue()
    if q:  # já tem aba do YouTube: toca nela
        await send_ext({"cmd": "ytplay", "tab": q["tab"], "id": vid})
    else:
        await asyncio.to_thread(os.startfile, f"https://www.youtube.com/watch?v={vid}")


async def run_suggest(ws, pad_id, item):
    pad = next((p for p in pads.load() if p.get("id") == pad_id), None)
    k = suggest.kind(pad) if pad else None
    target = (pad or {}).get("action", {}).get("target", "")
    ident = str(item.get("id") or "")
    try:
        if not k or not ident:
            raise LookupError("nada pra abrir")
        if k == "youtube":
            vid = ident[:20]
            await abre_video(vid)
        elif k == "spotify":
            if item.get("ctx"):
                await asyncio.to_thread(spotify.play_context, ident)
            else:
                await asyncio.to_thread(spotify.play, ident)
        elif k == "minecraft":
            await asyncio.to_thread(suggest.mc_pick, target, ident)
        elif k == "vscode":
            await asyncio.to_thread(suggest.vscode_pick, target, ident)
        res = {"id": pad_id, "ok": True}
    except Exception as e:
        res = {"id": pad_id, "ok": False, "error": str(e)}
    await envia(ws, json.dumps({"t": "padResult", "d": res}))


async def run_pad(ws, pad_id, force=False):
    pad = next((p for p in pads.load() if p.get("id") == pad_id), None)
    try:
        if not pad:
            raise LookupError("pad não existe mais")
        key = pad_app(pad)
        # app já aberto: em vez de abrir de novo, mostra o painel dele (fila, call, volume...)
        if key and not force and await asyncio.to_thread(app_running, key):
            await envia(ws, json.dumps({"t": "padResult", "d": {"id": pad_id, "ok": True, "panel": key}}))
            await send_panel(ws, key)
            return
        await asyncio.to_thread(pads.run, pad, mixer)
        res = {"id": pad_id, "ok": True, "app": key}
    except Exception as e:
        res = {"id": pad_id, "ok": False, "error": str(e)}
    await envia(ws, json.dumps({"t": "padResult", "d": res}))


app = FastAPI(lifespan=lifespan)


def paired(conn):
    return not pairing.enabled() or pairing.ok(conn.cookies.get(pairing.COOKIE))


def own_origin(conn):
    h = conn.headers
    return pairing.same_origin(h.get("origin"), h.get("host"), h.get("x-forwarded-host"))


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket):
    if not own_origin(ws):  # site de fora tentando falar com a Mesa
        await ws.close()
        return
    await ws.accept()
    if not paired(ws):
        await ws.close(4401)  # o tablet mostra a tela de parear
        return
    await serve_client(ws)


async def serve_client(ws: WebSocket):
    """Manda o estado e atende os comandos (tablet e telas do PC)."""
    clients.add(ws)
    try:
        if mixer.state():
            await ws.send_text(json.dumps({"t": "mix", "d": mixer.state()}))
        d = musica_da_tela() if ws in desk_clients else media.snapshot()
        await ws.send_text(json.dumps({"t": "media", "d": d}))
        await ws.send_text(json.dumps({"t": "teclado", "d": teclado.estado()}))
        await ws.send_text(json.dumps({"t": "pads", "d": pads.load()}))
        await ws.send_text(json.dumps({"t": "video", "d": video.snapshot()}))
        await ws.send_text(json.dumps({"t": "ver", "d": web_version()}))
        await ws.send_text(json.dumps({"t": "discord", "d": discord.snapshot()}))
        await ws.send_text(json.dumps({"t": "ytq", "d": video.queue()}))
        await ws.send_text(json.dumps({"t": "tabs", "d": tabs.snapshot()}))
        await ws.send_text(json.dumps({"t": "cfg", "d": icons.config()}))
        await ws.send_text(json.dumps({"t": "upd", "d": upd}))
        await ws.send_text(json.dumps({"t": "spnow", "d": spnow}))
        await ws.send_text(json.dumps({"t": "eq", "d": equalizer.state()}))
        if ws in desk_clients:
            await ws.send_text(json.dumps({"t": "vistos", "d": suggest.vistos()}))
        await ws.send_text(json.dumps({"t": "desk", "d": {**desk.load(), "noru": noru.AQUI, "capsula": desk.CAPSULA.exists(), "ilha": desk.ILHA.exists()}}))
        await ws.send_text(json.dumps({"t": "bat", "d": battery_state()}))
        while True:
            texto = await ws.receive_text()
            try:  # uma mensagem que falha só perde ela mesma, não a tela inteira
                msg = json.loads(texto)
                t = msg.get("t")
                if t == "vol":
                    mixer.set_volume(msg["id"], msg["v"])
                elif t == "rta":  # o tablet abriu/fechou o Clock
                    rta.want(ws, bool(msg.get("on")))
                elif t == "bal":
                    mixer.set_balance(msg["id"], msg["b"])
                elif t == "eq":
                    await broadcast({"t": "eq", "d": equalizer.set(msg.get("bands"), msg.get("on"))})
                elif t == "mute":
                    mixer.set_mute(msg["id"], msg["m"])
                elif t == "teq" and ws in desk_clients:  # EQ do teclado: só a tela do PC (mexe no som ao ouvir)
                    await ws.send_text(json.dumps({"t": "teq", "d": teclado.painel(msg, ws)}))
                elif t == "teclado":  # botão na capa do widget do PC
                    teclado.modo(msg.get("capa"))
                    await broadcast({"t": "teclado", "d": teclado.estado()})
                elif t == "media" and ws in desk_clients and tablet.estado["mostrando"]:
                    tablet.pedir(msg.get("a"))
                elif t == "media":
                    asyncio.create_task(media.command(msg["a"], msg.get("v")))
                elif t == "default":
                    mixer.set_default(msg["device"])
                elif t == "defaultmic":
                    mixer.set_default_mic(msg["device"])
                elif t == "route":
                    mixer.route(msg["id"], msg.get("device"))
                elif t == "pad":
                    asyncio.create_task(run_pad(ws, msg["id"], bool(msg.get("force"))))
                elif t == "suggest":
                    asyncio.create_task(send_suggest(ws, str(msg.get("id") or "")))
                elif t == "suggestGo":
                    asyncio.create_task(run_suggest(ws, str(msg.get("id") or ""), msg.get("item") or {}))
                elif t == "panel":
                    asyncio.create_task(send_panel(ws, str(msg.get("app") or "")))
                elif t == "ytplay":
                    q = video.queue()
                    if q and msg.get("id"):
                        await send_ext({"cmd": "ytplay", "tab": q["tab"], "id": str(msg["id"])})
                elif t == "tabsink":
                    tb = tabs.get(str(msg.get("id") or ""))
                    if tb:
                        await send_ext({"cmd": "tabsink", "tab": tb["tab"], "name": str(msg.get("device") or "")[:200]})
                elif t in ("tabvol", "tabmute", "tabbal"):
                    tb = tabs.get(str(msg.get("id") or ""))
                    if tb:
                        if t == "tabbal":
                            tb["bal"] = min(1.0, max(-1.0, float(msg.get("b") or 0)))
                            await send_ext({"cmd": "tabbal", "tab": tb["tab"], "b": tb["bal"]})
                        elif t == "tabvol":
                            tb["vol"] = min(1.0, max(0.0, float(msg.get("v") or 0)))
                            await send_ext({"cmd": "tabvol", "tab": tb["tab"], "v": tb["vol"]})
                        else:
                            await send_ext({"cmd": "tabmute", "tab": tb["tab"], "m": bool(msg.get("m"))})
                elif t == "spplay":
                    async def sp_play(uri=msg.get("uri"), ctx=msg.get("context")):
                        try:
                            await asyncio.to_thread(spotify.play, uri, ctx)
                            await asyncio.sleep(0.6)
                        except SpotifyError as e:
                            await envia(ws, json.dumps({"t": "toast", "d": str(e)}))
                        await send_panel(ws, "spotify")
                    asyncio.create_task(sp_play())
                elif t == "spskip":
                    async def sp_skip(n=msg.get("n") or 1):
                        try:
                            await asyncio.to_thread(spotify.skip, n)
                            await asyncio.sleep(0.6)
                        except SpotifyError as e:
                            await envia(ws, json.dumps({"t": "toast", "d": str(e)}))
                        await send_panel(ws, "spotify")
                    asyncio.create_task(sp_skip())
                elif t == "splogin":
                    # abre o login do Spotify no navegador do próprio notebook
                    os.startfile(f"http://127.0.0.1:{HTTP_PORT}/spotify/login")
                elif t == "dcauth":
                    discord.authorize()
                elif t == "dcuser":
                    discord.set_user(str(msg.get("user")), msg.get("volume"), msg.get("mute"))
                elif t == "dcio":
                    discord.set_io(str(msg.get("kind")), msg.get("device"), msg.get("volume"))
                elif t == "dcself":
                    discord.set_self(msg.get("mute"), msg.get("deaf"))
                elif t == "system":
                    a = msg.get("a")
                    # reiniciar e desligar só com confirmação (o tablet manda depois de segurar o botão)
                    if a == "lock" or (a in ("restart", "shutdown") and msg.get("confirm") is True):
                        await asyncio.to_thread(system_action, a)
                elif t == "deskSave":
                    desk.save(msg.get("tela"), msg.get("items"))
                    await to_desk("contagem", contagem.estado())  # entrou ou saiu o widget: as telas sabem se vai ter fogos
                elif t == "luzes" and ws in desk_clients:
                    if desk.luzes(msg.get("modo")):
                        await to_desk("luzes", msg["modo"])
                elif t == "fluidez" and ws in desk_clients:
                    if desk.fluidez(msg.get("modo")):
                        await to_desk("fluidez", msg["modo"])
                elif t == "layout" and ws in desk_clients:
                    if desk.layout(msg.get("nome")):
                        await to_desk("layout", msg["nome"])
                elif t == "capsula" and ws in desk_clients and msg.get("a") == "entrei":
                    capsula_clients.add(ws)
                elif t == "capsula" and ws in desk_clients:
                    desk.liga(desk.CAPSULA, msg.get("v") is True)
                    await to_desk("capsula", desk.CAPSULA.exists())
                elif t == "ilha" and ws in desk_clients:
                    desk.liga(desk.ILHA, msg.get("v") is True)
                    await to_desk("ilha", desk.ILHA.exists())
                elif t == "visto" and ws in desk_clients:
                    if any(v["id"] == msg.get("id") for v in suggest.vistos()):
                        await abre_video(msg["id"])
                elif t == "busca" and ws in desk_clients:
                    if url := desk.endereco(msg.get("q")):
                        await asyncio.to_thread(os.startfile, url)
                elif t == "noru-rect" and ws in desk_clients:
                    noru.rect(msg)
                elif t == "noru-cores" and ws in desk_clients:
                    noru.cores(msg.get("cores"))
                elif t == "apps" and ws in desk_clients:
                    a, ident = msg.get("a"), str(msg.get("id"))
                    if a == "abrir":
                        await asyncio.to_thread(menu.abrir, ident)
                        continue
                    if a in ("admin", "local", "desinstalar"):
                        await asyncio.to_thread(menu.opcao, a, ident)
                        continue
                    if a == "barra":
                        await asyncio.to_thread(muda_barra, ident)
                    elif a == "fixar" and menu.conhecido(ident):
                        menu.fixar(ident)
                    elif a == "entrei":
                        menu_clients.add(ws)
                        if not menu.apps:
                            await asyncio.to_thread(menu.ler)
                    elif a == "atualizar":  # abriu a tela: pode ter programa novo. Demora ~1 s: não segura os cliques
                        tarefa_apps[:] = [asyncio.create_task(rele_apps())]
                        continue
                    await manda_apps()
                elif t == "luz" and ws in desk_clients:
                    m = msg.get("mon")
                    if isinstance(m, list) and len(m) == 4 and all(type(n) in (int, float) for n in m):
                        luz_clients[ws] = [m, False]
                elif t == "pronta" and ws in desk_clients:
                    prontas.add(ws)
                    print(f"[telas] {time.strftime('%H:%M:%S')} {str(msg.get('tela'))[:9]} pronta, {msg.get('s')} s depois de ligar, sem esperar {str(msg.get('faltam'))[:400]}")
                elif t == "sinal" and ws in desk_clients:
                    sinal_clients.add(ws)
                elif t == "digita" and ws in desk_clients:
                    janelas.digita(msg.get("c") or "", msg.get("k"))
                elif t == "manete" and ws in desk_clients:
                    await controle.recebe(ws, msg)
                elif t == "troca" and ws in desk_clients:
                    troca_clients.add(ws)
                elif t == "palco" and ws in desk_clients:
                    palco_clients.add(ws)
                elif t == "barra" and ws in desk_clients:
                    a = msg.get("a")
                    if a == "entrei":
                        barra_clients.add(ws)
                    elif a == "previa":
                        await ws.send_text(json.dumps({"t": "previa", "d": await asyncio.to_thread(janelas.previa, str(msg.get("id")), media.snapshot(), tabs.list)}))
                    elif a == "abrir":
                        await abre_barra(str(msg.get("id")))
                    elif a == "nova":
                        await asyncio.to_thread(janelas.nova, str(msg.get("id")))
                    elif a == "bandeja":
                        bandeja.clicar(str(msg.get("id")), msg.get("b"))
                    elif a == "fechar":
                        janelas.fechar(str(msg.get("id")))
                    elif a in ("alternar", "ordem"):
                        if a == "ordem":
                            janelas.ordena([str(i) for i in msg.get("ids") or []])
                        else:
                            janelas.alterna(str(msg.get("id")))
                        await manda_apps()
                    elif a == "escolher":  # a tela de apps no modo "o que vai pra barra"
                        await controle.larga_barra()
                        await manda_menu({"t": "menu", "modo": "barra"})
                    elif a == "controles":  # o painel rápido; numa tarefa: os rádios levam 1 s e não seguram os cliques
                        tarefa_controles.append(asyncio.create_task(mexe_controles(msg)))
                        tarefa_controles[:] = [x for x in tarefa_controles if not x.done()]
                    elif a == "tecla" and msg.get("k") == "inicio" and menu_clients:
                        await manda_menu({"t": "menu"})
                    elif a == "tecla":
                        janelas.tecla(str(msg.get("k")))
                elif t == "sistema" and ws in desk_clients and msg.get("a") in SISTEMA:
                    await asyncio.to_thread(abre_sistema, SISTEMA[msg["a"]])
                elif t == "jogo" and ws in desk_clients and msg.get("a"):
                    jogos.opcao(msg["a"], msg.get("id"))
                elif t == "jogo" and ws in desk_clients:
                    await asyncio.to_thread(jogos.abrir, msg.get("id"))
                elif t == "tarefa" and ws in desk_clients:
                    pcstats.marcar(msg.get("i"), msg.get("feita"))
                    await to_desk("tarefas", pcstats.tarefas())
                elif t == "contagem" and ws in desk_clients:
                    if contagem.guarda(msg.get("nome"), msg.get("quando")):
                        await to_desk("contagem", contagem.estado())
                elif t == "notas" and ws in desk_clients:
                    if notas.grava(msg.get("texto"), msg.get("v")):
                        await to_desk("notas", notas.estado())
                    else:  # outra tela escreveu antes: quem mandou junta os dois e manda de novo
                        await envia(ws, json.dumps({"t": "notas", "d": notas.estado()}))
                elif t == "padSave":
                    pads.upsert(msg["d"])  # o watcher avisa todo mundo
                elif t == "update":
                    if upd["behind"]:
                        updates.run_update()  # o tablet reconecta e recarrega sozinho quando a Mesa volta
                elif t == "padMove":
                    pads.move(int(msg["from"]), int(msg["to"]))  # o watcher avisa todo mundo
                elif t == "padDelete":
                    pads.remove(msg["id"])
                elif t == "chname":
                    # nome meu pro canal; vazio volta pro nome original
                    if msg.get("id"):
                        icons.set_field(str(msg["id"])[:300], "name", str(msg.get("name") or "").strip()[:40])
                elif t == "chhide":
                    if msg.get("id"):
                        icons.set_field(str(msg["id"])[:300], "hidden", bool(msg.get("hidden")))
                elif t == "chpin":
                    # fixo: o canal fica no mixer mesmo sem som (guarda nome/ícone pra quando o app fechar)
                    if msg.get("id"):
                        key = str(msg["id"])[:300]
                        on = bool(msg.get("pin"))
                        icons.set_field(key, "pin", on)
                        icons.set_field(key, "label", str(msg.get("label") or "")[:40] if on else None)
                        icons.set_field(key, "img", str(msg.get("img") or "")[:30000] if on else None)
                elif t == "chorder":
                    # ordem dos canais que eu arrumei arrastando (lista de chaves)
                    keys = [str(k)[:300] for k in (msg.get("keys") or [])[:80] if k]
                    icons.set_field("_order", "keys", keys or None)
                elif t == "icon":
                    icon = str(msg.get("icon") or "")[:300]
                    if msg.get("id") and icon:
                        icons.set_choice(str(msg["id"]), icon)  # o mixer manda o estado novo sozinho
            except (WebSocketDisconnect, RuntimeError):  # conexão fechada: sai do laço
                raise
            except Exception as e:
                print("[ws]", repr(e))
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        clients.discard(ws)
        rta.want(ws, False)


@app.get("/mcicon/{inst}/{world}")
async def mcicon(inst: str, world: str):
    p = suggest.mc_icon(inst, world)
    return FileResponse(p, media_type="image/png") if p else Response(status_code=404)


@app.get("/art/{h}")
async def art(h: str):
    item = media.art.get(h) or tablet.arte(h)
    if not item:
        return Response(status_code=404)
    data, ctype = item
    return Response(data, media_type=ctype, headers={"Cache-Control": "public, max-age=86400"})


def widget_state():
    st = mixer.state() or {}
    m, mx = media.snapshot(), st.get("master") or {}
    v = video.snapshot() or {}
    # a capa do Windows pro YouTube é minúscula (150×83): sendo o mesmo vídeo, o widget baixa a miniatura grande
    yt = v.get("id") if v.get("title") and v["title"].strip() == (m.get("title") or "").strip() else None
    if not m.get("title") and v.get("title"):  # Windows larga a aba pausada há tempo; a extensão ainda tem
        yt = v["id"]
        m = {"title": v["title"], "source": "YouTube", "playing": v.get("playing"),
             "position": v.get("t"), "duration": v.get("dur")}
    return {
        "yt": yt,
        "title": m.get("title") or "", "artist": m.get("artist") or "", "source": m.get("source") or "",
        "playing": bool(m.get("playing")), "art": m.get("art"),
        "pos": m.get("position") or 0, "dur": m.get("duration") or 0,
        "vol": mx.get("vol", 0), "mute": bool(mx.get("mute")), "out": mx.get("short") or mx.get("name") or "",
        "laptop": battery.laptop(), "bt": battery.bluetooth([d["name"] for d in st.get("devices") or []]),
        "apk": apk_version(),
    }


APK = ROOT / "android-widget" / "mesa-widget.apk"


def apk_version():
    """Versão do app Android que está no repositório (o app compara e avisa que tem atualização)."""
    try:
        return int((ROOT / "android-widget" / "VERSION").read_text().strip())
    except (OSError, ValueError):
        return 0


@app.get("/app")
async def app_page(req: Request):
    """Página pra abrir no Chrome do tablet: baixa o app da Mesa e configura o endereço deste PC num toque."""
    host = req.headers.get("x-forwarded-host") or req.headers.get("host") or ""
    base = f"https://{host}"
    return HTMLResponse(APP_PAGE.replace("{{BASE}}", base).replace("{{V}}", str(apk_version())))


@app.get("/app/mesa.apk")
async def app_apk():
    if not APK.exists():
        return Response(status_code=404)
    return FileResponse(APK, media_type="application/vnd.android.package-archive", filename="mesa.apk",
                        headers={"Cache-Control": "no-cache"})


APP_PAGE = """<!doctype html><html lang="pt-BR"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>App da Mesa</title>
<style>body{margin:0;background:#0b0b0d;color:#e8e8ea;font:17px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}
main{max-width:560px;padding:32px}h1{font-size:28px;margin:0 0 6px}p{color:#a4a7ab}ol{padding-left:22px}li{margin:14px 0}
a.b{display:inline-block;margin-top:6px;padding:14px 22px;border-radius:14px;background:#fff;color:#0b0b0d;font-weight:600;text-decoration:none}
a.s{background:#222326;color:#fff}code{color:#fff}</style>
<main><h1>App da Mesa no tablet</h1><p>Widget, papel de parede animado e tela inicial limpa. Versão {{V}}.</p><ol>
<li>Baixe e instale (o Chrome pede pra permitir instalar apps desta fonte: permita).<br><a class="b" href="/app/mesa.apk">Baixar o app</a></li>
<li>Ligue o app neste PC: <code>{{BASE}}</code><br><a class="b s" href="mesa://config?base={{BASE}}">Configurar</a></li>
<li>Nos Ajustes que abrirem, toque em cada item da lista (o que toca no tablet, fones, papel de parede, tela inicial).</li>
</ol><p>Pra atualizar depois: quando aparecer “Atualização do app” na tela inicial, toque nela e confirme (na primeira vez o Android pede pra liberar a Mesa a instalar apps).</p></main></html>"""


@app.api_route("/widget", methods=["GET", "POST"])
async def widget(req: Request, a: str = ""):
    """Widget da tela inicial do tablet (app Android nativo): estado e comandos sem WebSocket."""
    # navegador de outro site manda Origin; o widget nativo não manda nenhum
    if (req.headers.get("origin") and not own_origin(req)) or not paired(req):
        return Response(status_code=403)
    if req.method == "POST":
        mx = (mixer.state() or {}).get("master") or {}
        if a in ("toggle", "next", "prev"):
            await media.command(a)
        elif a in ("up", "down") and mx:
            mixer.set_volume("master", mx.get("vol", 0) + (0.05 if a == "up" else -0.05))
        elif a == "mute" and mx:
            mixer.set_mute("master", not mx.get("mute"))
        await asyncio.sleep(0.35)  # o mixer aplica na thread dele
    return widget_state()


@app.post("/tablet")
async def tablet_state(req: Request):
    """O que toca no tablet (app Android). A resposta leva os botões apertados no cartão do PC."""
    if (req.headers.get("origin") and not own_origin(req)) or not paired(req):
        return Response(status_code=403)
    corpo = await req.body()
    if len(corpo) > 2 * tablet.ARTE_MAX:
        return Response(status_code=413)
    try:
        dados = json.loads(corpo)
    except ValueError:
        return Response(status_code=400)
    if time.monotonic() - tablet.estado["ts"] > 60:  # pra dar pra ver no log se o app do tablet está falando
        print("tablet: mandando o que toca", flush=True)
    if isinstance(dados, dict) and "aneis" in dados:  # só baterias: não mexe no que está tocando
        tablet.recebe_aneis(dados, time.monotonic())
        await broadcast({"t": "bat", "d": battery_state()})
        return {}
    antes = tablet.estado["mostrando"]
    resposta = tablet.recebe(dados, time.monotonic())
    musica_da_tela()  # atualiza o "mostrando"
    if antes or tablet.estado["mostrando"]:
        await desk_media()
    return resposta


pair_lock = asyncio.Lock()


@app.post("/pair")
async def pair(req: Request):
    """Tablet digitou o código do notebook: guarda num cookie (vale pro /ws e pras imagens)."""
    if not own_origin(req):
        return Response(status_code=403)
    try:
        code = (await req.json()).get("code")
    except (ValueError, AttributeError):
        code = ""
    if not pairing.enabled():
        return Response(status_code=204)
    async with pair_lock:  # um palpite por vez, 1 s de espera por erro: adivinhar leva anos
        if not pairing.ok(code):
            await asyncio.sleep(1)
            return Response(status_code=401)
    res = Response(status_code=204)
    set_pair_cookie(res)
    return res


def set_pair_cookie(res):
    res.set_cookie(pairing.COOKIE, pairing.code(), max_age=pairing.MAX_AGE,
                   httponly=True, secure=True, samesite="lax")


@app.post("/pad-image")
async def pad_image(req: Request):
    """Fundo de pad mandado pelo tablet (já vem reduzido pra 288 px)."""
    data = await req.body()
    ext = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}.get(req.headers.get("content-type", ""))
    if not ext or not data or len(data) > 3_000_000:
        return Response(status_code=400)
    pads.IMAGES.mkdir(parents=True, exist_ok=True)
    name = hashlib.sha1(data).hexdigest()[:16] + ext
    (pads.IMAGES / name).write_bytes(data)
    return {"url": f"/padimg/{name}"}


@app.get("/padimg/{name}")
async def pad_img(name: str):
    f = pads.IMAGES / Path(name).name
    if not f.is_file():
        return Response(status_code=404)
    return FileResponse(f, headers={"Cache-Control": "public, max-age=31536000, immutable"})


IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".bmp", ".svg"}


@app.get("/padbg/{pad_id}")
async def pad_bg_file(pad_id: str):
    """Fundo que aponta pra um arquivo do notebook (escrito à mão no pads.json)."""
    pad = next((p for p in pads.load() if p.get("id") == pad_id), None)
    f = Path(str((pad or {}).get("bg", "")))
    if not pad or not f.is_absolute() or f.suffix.lower() not in IMAGE_EXT or not f.is_file():  # noqa: ASYNC240
        return Response(status_code=404)
    return FileResponse(f, media_type=mimetypes.guess_type(f.name)[0] or "image/png")


@app.get("/icon/{key}")
async def channel_icon(key: str, src: str = ""):
    icon = icons.choice(key)
    if src != "app" and icons.is_file(icon):
        f = Path(icon)
        if f.suffix.lower() in IMAGE_EXT and f.is_file():  # noqa: ASYNC240 (stat local, rápido)
            return FileResponse(f, media_type=mimetypes.guess_type(f.name)[0] or "image/png",
                                headers={"Cache-Control": "public, max-age=86400"})
        return Response(status_code=404)
    exe = mixer.exes.get(key)
    png = exe and await asyncio.to_thread(icons.exe_png, exe)
    if not png:
        return Response(status_code=404)
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@app.get("/sw.js")
async def sw():
    # service worker precisa ser servido da raiz pra controlar o app todo
    return FileResponse(WEB / "sw.js", media_type="text/javascript",
                        headers={"Cache-Control": "no-cache"})


def web_version():
    """Muda sempre que algum arquivo do app (web/) muda."""
    def datas(pasta):
        for f in os.scandir(pasta):  # aqui a data já vem na listagem, sem abrir arquivo por arquivo
            yield from datas(f) if f.is_dir() else [f.stat().st_mtime]
    return format(int(max(datas(WEB)) * 1000) % 0xFFFFFFF, "x")


@app.get("/")
async def index(req: Request):
    # CSS/JS com a versão no endereço: o tablet nunca fica preso numa versão velha do cache
    v = web_version()
    html = (WEB / "index.html").read_text(encoding="utf-8")
    html = html.replace('href="/styles.css"', f'href="/styles.css?v={v}"').replace('src="/app.js"', f'src="/app.js?v={v}"')
    res = HTMLResponse(html, headers={"Cache-Control": "no-cache"})
    if pairing.enabled() and paired(req):
        set_pair_cookie(res)  # renova os 400 dias toda vez que o app abre
    return res


# rotas que mexem ou leem coisas do notebook: só tablet pareado
PRIVATE = ("/pad-image", "/padbg/", "/icon/", "/padimg/", "/art/", "/mcicon/", "/appicon/")


@app.middleware("http")
async def revalidate(req, call_next):
    if req.url.path.startswith(PRIVATE) and not paired(req):
        return Response(status_code=401)
    res = await call_next(req)
    if not req.url.path.startswith(("/art/", "/icon/", "/padimg/")):
        res.headers.setdefault("Cache-Control", "no-cache")
    return res


app.mount("/", StaticFiles(directory=WEB), name="web")

# ---------------- configuração (HTTP) ----------------
setup = FastAPI()


@setup.get("/")
async def setup_page(req: Request):
    html = (WEB / "setup.html").read_text(encoding="utf-8")
    ip = (lan_ips() or ["127.0.0.1"])[0]
    upd["ts"] = await asyncio.to_thread(tailscale.url)
    if upd["ts"]:
        ts = ("<div class='ts'><h2>Pelo Tailscale (recomendado)</h2>"
              "<p>Com o app do Tailscale no tablet, logado na mesma conta, abra no Chrome:</p>"
              f"<p><code>{upd['ts']}</code></p>"
              "<p>Menu ⋮ › “Instalar app”. Não precisa de certificado e funciona em qualquer rede.</p>"
              f"<a class='btn' href=\"{upd['ts']}\">Abrir pelo Tailscale</a></div>"
              "<p class='alt'>Sem Tailscale, no mesmo Wi-Fi (o Chrome pode criar só um atalho, com barra de endereço):</p>")
    else:
        ts = ""
    # o código (e a chave de ligar/desligar) só aparecem no próprio notebook
    if not local_only(req):
        pair = "<p class='path'>Abra esta página no próprio notebook pra ver ou mudar.</p>"
    elif pairing.enabled():
        pair = (f"<p>Ligado. Código deste notebook (não mostre pra ninguém):</p><code class='pair'>{pairing.pretty()}</code>"
                "<form method='post' action='/pairing'><button class='btn' name='on' value='0'>Desligar código</button></form>")
    else:
        pair = ("<p>Desligado: qualquer aparelho que alcance o notebook controla a Mesa.</p>"
                "<form method='post' action='/pairing'><button class='btn' name='on' value='1'>Ligar código</button></form>")
    return HTMLResponse(html.replace("{{APP_URL}}", f"https://{ip}:{HTTPS_PORT}/").replace("{{PAIR}}", pair).replace("{{TS}}", ts))


@setup.post("/pairing")
async def pairing_toggle(req: Request):
    """Liga/desliga o código (só pela página de setup aberta no próprio notebook)."""
    if not (from_this_pc(req)
            and pairing.same_origin(req.headers.get("origin"), req.headers.get("host"))):
        return Response(status_code=403)
    on = (await req.body()).decode() == "on=1"
    if on:
        pairing.code()
    else:
        pairing.disable()
    return RedirectResponse("/", status_code=303)


@setup.get("/mesa-ca.crt")
async def ca():
    return FileResponse(CERT_DIR / "ca.cer", media_type="application/x-x509-ca-cert",
                        filename="mesa-ca.crt")


@setup.post("/yt")
async def yt_state(req: Request):
    """Estado do YouTube mandado pela extensão do navegador. Só aceita do próprio notebook."""
    if not local_only(req):
        return Response(status_code=403)
    msg = await req.json()
    video.update(msg)
    if msg.get("playing") and not msg.get("ad") and msg.get("id"):
        if await asyncio.to_thread(suggest.yt_seen, str(msg["id"])[:20], str(msg.get("title") or "")):
            await to_desk("vistos", suggest.vistos())
    if msg.get("kind") == "queue":
        await broadcast({"t": "ytq", "d": video.queue()})
    else:
        await broadcast({"t": "video", "d": video.snapshot()})
    return Response(status_code=204)


@setup.get("/diag")
async def diag(req: Request):
    """O que a Mesa está recebendo, pra achar problema (só no próprio PC)."""
    if not local_only(req):
        return Response(status_code=403)
    import time as _t
    now = _t.monotonic()
    yt = [{"aba": k, "video": v["id"], "titulo": v["title"], "tocando": v["playing"],
           "segundos_desde_o_ultimo_aviso": round(now - v["at"], 1),
           "fila": len((video.queues.get(k) or {}).get("items") or [])} for k, v in video.tabs.items()]
    try:
        sp_status = await asyncio.to_thread(spotify.status)
    except Exception as e:
        sp_status = f"erro: {e}"
    out = {
        "controle_de_midia_do_windows": media.snapshot(),
        "extensao": {"conectada_agora": len(ext_clients), "navegador": tabs.browser,
                     "abas_com_som": [{"site": t["host"], "titulo": t["title"], "script_ok": t["ctrl"]} for t in tabs.list],
                     "abas_do_youtube": yt},
        "spotify": {"status": sp_status, "tocando_pela_conta": spnow},
        "discord": discord.snapshot().get("status"),
        "atualizacao": upd,
        "apps_no_mixer": [c["id"] for c in (mixer.state() or {}).get("channels", [])],
    }
    return Response(json.dumps(out, ensure_ascii=False, indent=2), media_type="application/json; charset=utf-8")


@setup.post("/tabs")
async def tabs_state(req: Request):
    """Abas com som e o volume de cada uma (da extensão). Só aceita do próprio notebook."""
    if not local_only(req):
        return Response(status_code=403)
    tabs.update(await req.json())
    await broadcast({"t": "tabs", "d": tabs.snapshot()})
    return Response(status_code=204)


@setup.websocket("/ext")
async def ext_ws(ws: WebSocket):
    """Canal de volta pra extensão do navegador (só do próprio notebook)."""
    if ws.client is None or ws.client.host not in ("127.0.0.1", "::1") or not pairing.from_extension(ws.headers.get("origin")):
        await ws.close()
        return
    await ws.accept()
    ext_clients.add(ws)
    try:
        while True:
            text = await ws.receive_text()  # "ping" ou {"lvl": {aba: pico}} (medidor das abas)
            if text.startswith("{"):
                try:
                    lvl = json.loads(text).get("lvl") or {}
                    d = {f"tab:{int(k)}": min(1.0, max(0.0, float(v))) for k, v in lvl.items()}
                except (ValueError, TypeError, AttributeError):
                    continue
                if d and clients:
                    await broadcast({"t": "lvl", "d": d})
                    await manda_sinal(d)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        ext_clients.discard(ws)


def local_only(req: Request):
    """Pedido do próprio notebook, e não de um site aberto nele (esses mandam Origin http/https,
    ou um Host de fora apontando pro 127.0.0.1)."""
    return from_this_pc(req) and pairing.from_extension(req.headers.get("origin"))


@setup.get("/spotify/login")
async def spotify_login(req: Request):
    if not local_only(req):
        return HTMLResponse("Abra este endereço no próprio notebook: http://127.0.0.1:8070/spotify/login", 403)
    try:
        return RedirectResponse(spotify.login_url())
    except SpotifyError as e:
        return HTMLResponse(f"<p style='font:16px sans-serif'>{e}</p>", 400)


@setup.get("/spotify/callback")
async def spotify_callback(req: Request, code: str = "", error: str = ""):
    if not local_only(req):
        return Response(status_code=403)
    if error or not code:
        return HTMLResponse(f"<p style='font:16px sans-serif'>Spotify não autorizou ({error}).</p>", 400)
    try:
        await asyncio.to_thread(spotify.finish_login, code)
    except SpotifyError as e:
        return HTMLResponse(f"<p style='font:16px sans-serif'>{e}</p>", 400)
    return HTMLResponse("<p style='font:18px sans-serif;padding:40px'>Spotify conectado na Mesa. Pode fechar esta aba.</p>")


# telas do PC (web/desk, wallpaper em http://127.0.0.1:8070/desk/): o mesmo /ws e imagens, só local
def from_this_pc(conn):
    return desk.is_local(conn.client.host if conn.client else None, conn.headers.get("host"))


@setup.websocket("/ws")
async def desk_ws(ws: WebSocket):
    if not (from_this_pc(ws) and own_origin(ws)):
        await ws.close()
        return
    await ws.accept()
    desk_clients.add(ws)
    try:
        await envia(ws, json.dumps({"t": "tarefas", "d": pcstats.tarefas()}))
        await envia(ws, json.dumps({"t": "contagem", "d": contagem.estado()}))
        await envia(ws, json.dumps({"t": "notas", "d": notas.estado()}))
        if weather_now:
            await envia(ws, json.dumps({"t": "clima", "d": weather_now}))
        await envia(ws, json.dumps({"t": "jogos", "d": await asyncio.to_thread(prateleira)}))
        await serve_client(ws)
    finally:
        desk_clients.discard(ws)
        sinal_clients.discard(ws)
        luz_clients.pop(ws, None)
        prontas.discard(ws)
        barra_clients.discard(ws)
        menu_clients.discard(ws)
        palco_clients.discard(ws)
        capsula_clients.discard(ws)
        troca_clients.discard(ws)
        controle.saiu(ws)
        teclado.sair(ws)


@setup.get("/noru/estado")
async def noru_estado(req: Request):  # o app da Noru consulta 2x por segundo: só lê memória
    if not from_this_pc(req):
        return Response(status_code=403)
    return JSONResponse(noru.agora(teclado.grave(), media.state), headers={"Access-Control-Allow-Origin": "*"})


@setup.get("/noru/pulso")
async def noru_pulso(req: Request):  # o mesmo pulso do teclado, empurrado na hora (SSE) pras luzes do quarto dela
    if not from_this_pc(req):
        return Response(status_code=403)

    async def fluxo():
        quem, ultimo = object(), None
        teclado.seguir(quem, True)
        try:
            while not await req.is_disconnected():
                p = round(teclado.pulso_agora(), 2)
                if p != ultimo:
                    ultimo = p
                    yield f"data: {p}\n\n"
                await asyncio.sleep(0.03)
        finally:
            teclado.seguir(quem, False)

    return StreamingResponse(fluxo(), media_type="text/event-stream",
                             headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"})


@setup.get("/ilha/video")
async def ilha_video(req: Request):
    """Qual vídeo do YouTube está tocando, pra ilha buscar a miniatura grande (a do Windows tem 150×83)."""
    if not from_this_pc(req):
        return Response(status_code=404)
    st = widget_state()
    return {"id": st["yt"], "titulo": st["title"]}


@setup.get("/ilha/estado")
async def ilha_estado(req: Request):
    """O clima que a Mesa já tem na memória, pra ilha não perguntar de novo pra internet."""
    if not from_this_pc(req):
        return Response(status_code=404)
    return {"clima": pcstats.pra_ilha(weather_now, time.strftime("%H:%M"))}


@setup.get("/telas")
async def telas_no_ar(req: Request):
    """O que da Mesa já está desenhado: a chegada (fundo/chegada.cjs) só sai da frente com tudo pronto."""
    if not from_this_pc(req):
        return Response(status_code=404)
    return {"prontas": len(prontas), "barra": bool(barra_clients)}


@setup.get("/noru/capa")
async def noru_capa(req: Request):  # a mesma de /art, com CORS: o app 3D é uma página de arquivo
    item = next(iter(media.art.values()), None)  # media guarda só a capa atual
    if not from_this_pc(req) or not item:
        return Response(status_code=404)
    data, ctype = item
    return Response(data, media_type=ctype, headers={"Access-Control-Allow-Origin": "*", "Cache-Control": "no-store"})


for path, fn in (("/art/{h}", art), ("/icon/{key}", channel_icon),
                 ("/padimg/{name}", pad_img), ("/padbg/{pad_id}", pad_bg_file)):
    setup.add_api_route(path, fn)


@setup.get("/jogos/{name}")
async def jogo_capa(req: Request, name: str):
    f = jogos.CAPAS / Path(name).name
    if not from_this_pc(req) or not f.is_file():
        return Response(status_code=404)
    return FileResponse(f)


@setup.get("/jogo-capa/{ident}")
def capa_da_biblioteca(req: Request, ident: str):
    f = from_this_pc(req) and jogos.capa_da_steam(ident)
    return FileResponse(f) if f else Response(status_code=404)


@setup.get("/menu-foto")
def menu_foto(req: Request):
    arquivo = from_this_pc(req) and menu.foto()
    return FileResponse(arquivo) if arquivo else Response(status_code=404)


@setup.get("/menu-icon")
def menu_icon(req: Request, id: str):
    data = from_this_pc(req) and menu.conhecido(id) and appicon.png("shell:AppsFolder\\" + id)
    if not data:
        return Response(status_code=404)
    return Response(data, media_type="image/png")


@setup.get("/palco-icon/{janela}")
def palco_icon(req: Request, janela: int):
    if from_this_pc(req) and janela not in janelas.exes:  # a cápsula pergunta antes de o Palco abrir
        janelas.palco({}, [])
    exe, nome = (from_this_pc(req) and janelas.exes.get(janela)) or (None, "")
    if exe and "\\WindowsApps\\" in exe:  # app da Loja: o .exe não tem o ícone, o atalho tem
        exe = next(("shell:AppsFolder\\" + a["id"] for a in menu.apps if a["nome"] == nome), exe)
    data = appicon.png(exe) if exe else None
    return Response(data, media_type="image/png") if data else Response(status_code=404)


@setup.get("/bandeja-icon/{chave}")
def bandeja_icon(req: Request, chave: str):
    if not from_this_pc(req):
        return Response(status_code=404)
    grande = bandeja.programa(chave)
    data = grande and appicon.png(grande) or bandeja.bandeja.itens.get(chave, {}).get("png")
    return Response(data, media_type="image/png") if data else Response(status_code=404)


@setup.get("/barra-icon/{chave}")
def barra_icon(req: Request, chave: str):
    item = janelas.itens.get(chave)
    if not from_this_pc(req) or not item:
        return Response(status_code=404)
    data = appicon.png("shell:AppsFolder\\" + item["app"] if item.get("app") else item["alvo"])
    capa = jogos.CAPAS / Path(item.get("capa") or "x").name
    if not data and capa.is_file():  # jogo sem atalho no Iniciar: vai a capa
        return FileResponse(capa)
    return Response(data, media_type="image/png") if data else Response(status_code=404)


@setup.get("/appicon/{pad_id}")
def app_icon(pad_id: str):  # `def`: o FastAPI roda numa thread, ler ícone pode demorar
    pad = next((p for p in pads.load() if p.get("id") == pad_id), None)
    data = appicon.png((pad or {}).get("action", {}).get("target") or "")
    return Response(data, media_type="image/png") if data else Response(status_code=404)


@setup.middleware("http")
async def desk_guard(req, call_next):
    if req.url.path.startswith(PRIVATE) and not from_this_pc(req):
        return Response(status_code=403)
    res = await call_next(req)
    res.headers.setdefault("Cache-Control", "no-cache")
    return res


setup.mount("/", StaticFiles(directory=WEB), name="web")


async def main():
    if vigia.ocupada(HTTPS_PORT):
        print(f"  A Mesa já está rodando (porta {HTTPS_PORT} ocupada).")
        return
    # tablet que some da rede (tela apagou, Wi-Fi caiu) gera esse erro no Windows: não é problema
    def quiet(lp, ctx):
        if not isinstance(ctx.get("exception"), (ConnectionResetError, ConnectionAbortedError)):
            lp.default_exception_handler(ctx)
    asyncio.get_running_loop().set_exception_handler(quiet)
    crt, key = ensure_certs()
    https = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=HTTPS_PORT,
                                          ssl_certfile=crt, ssl_keyfile=key,
                                          log_level="warning", ws_ping_interval=10))
    # sem compactar: as telas são deste PC, e são dezenas de mensagens pequenas por segundo
    http = uvicorn.Server(uvicorn.Config(setup, host="0.0.0.0", port=HTTP_PORT, log_level="warning", ws_per_message_deflate=False))
    http.install_signal_handlers = lambda: None
    levou = f"{time.time() - psutil.Process().create_time():.1f} s pra carregar, {time.process_time():.1f} de processador, PC a {psutil.cpu_percent():.0f}%"
    print(f"\n  Mesa rodando em {socket.gethostname()} ({time.strftime('%d/%m %H:%M:%S')}, {levou})")
    for ip in lan_ips():
        print(f"    app:          https://{ip}:{HTTPS_PORT}/")
        print(f"    configurar:   http://{ip}:{HTTP_PORT}/")
    print("  Ctrl+C pra parar.\n")
    procura = asyncio.create_task(acha_tailscale())
    await asyncio.gather(https.serve(), http.serve())
    procura.cancel()


async def acha_tailscale():
    """No login o Tailscale demora a conectar: a Mesa sobe sem esperar por ele e procura o endereço de novo."""
    for espera in (0, 5, 15, 30, 60, 120):
        await asyncio.sleep(espera)
        upd["ts"] = await asyncio.to_thread(tailscale.url)
        if upd["ts"]:
            print(f"    tailscale:    {upd['ts']}  (instalar como app no tablet por aqui)")
            return await broadcast({"t": "upd", "d": upd})


if __name__ == "__main__":
    import faulthandler
    faulthandler.enable(sys.stderr)  # crash nativo deixa a pilha no log
    asyncio.run(main())
