// A chegada: deu o PIN certo, o disco segue tocando por cima da área de trabalho até a Mesa abrir inteira, e aí o fundo e a hora
// viram a ilha (web/desk/bloqueio.html?chegada). O Windows some com a tela de bloqueio na hora em que aceita o PIN; por isso esta
// é outra janela, aberta deste lado enquanto o PC está trancado: quando ele destranca, ela já está lá.
// Liga com config/bloqueio.on. Clique ou Esc pula, e ela nunca fica mais que LIMITE: não pode sobrar na frente de ninguém.
const { app, BrowserWindow, net, powerMonitor, screen, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const koffi = require("koffi");

const RAIZ = path.join(__dirname, ".."), CONFIG = path.join(RAIZ, "config"), WEB = path.join(RAIZ, "web"), MESA = "http://127.0.0.1:8070";
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const MINIMO = 1300, LIMITE = 40000, LOGIN = 90;  // ms, ms e segundos
const tem = (nome) => fs.existsSync(path.join(CONFIG, nome));
const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));

const u = koffi.load("user32.dll"), wts = koffi.load("wtsapi32.dll");
const LADOS = koffi.struct("ChegadaRect", { l: "int", t: "int", r: "int", b: "int" });
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()"), GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ ChegadaRect *)");
const GetClassNameW = u.func("int GetClassNameW(intptr_t, _Out_ uint8_t *, int)"), GetAsyncKeyState = u.func("int16 GetAsyncKeyState(int)");
const FindWindowW = u.func("intptr_t FindWindowW(str16, str16)"), IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)");
const WTSQuerySessionInformationW = wts.func("bool WTSQuerySessionInformationW(intptr_t, uint32, int, _Out_ void **, _Out_ uint32 *)");
const WTSFreeMemory = wts.func("void WTSFreeMemory(void *)");

/** Quando entraram na conta (o número do Windows, em 100 ns), e há quantos segundos. */
function login() {
  const p = [null], n = [0];
  if (!WTSQuerySessionInformationW(0, 0xFFFFFFFF, 24, p, n)) return { quando: "", ha: Infinity };  // WTSSessionInfo
  const quando = koffi.decode(p[0], 200, "int64"), agora = koffi.decode(p[0], 208, "int64");  // LogonTime e CurrentTime
  WTSFreeMemory(p[0]);
  return { quando: String(quando), ha: Number(BigInt(agora) - BigInt(quando)) / 1e7 };
}

/** Um jogo (ou vídeo) em tela cheia: nada nosso por cima dele. */
function telaCheia() {
  const h = GetForegroundWindow(), nome = Buffer.alloc(128), r = {};
  if (!h || !IsWindowVisible(h)) return false;
  if (["Progman", "WorkerW"].includes(nome.toString("utf16le", 0, GetClassNameW(h, nome, 64) * 2))) return false;
  GetWindowRect(h, r);
  return screen.getAllDisplays().some((d) => { const p = screen.dipToScreenRect(null, d.bounds); return r.l <= p.x && r.t <= p.y && r.r >= p.x + p.width && r.b >= p.y + p.height; });
}

let wins = [], tocando = false;
const vivas = () => wins.filter((w) => !w.isDestroyed());
const diz = (w, js) => w.webContents.executeJavaScript(js, true).catch(() => null);
function fecha() {
  for (const w of vivas()) w.destroy();
  wins = [];
  tocando = false;
}

/** As janelas, uma por monitor. A página vem do disco: no login a Mesa ainda não está no ar. */
function abre() {
  fecha();
  const sessao = session.fromPartition("chegada");
  if (!sessao.protocol.isProtocolHandled("http")) sessao.protocol.handle("http", async (req) => {
    const nome = decodeURIComponent(new URL(req.url).pathname), tipo = TIPOS[path.extname(nome)], arquivo = path.join(WEB, path.normalize(nome));
    if (req.url.startsWith(`${MESA}/`) && tipo && arquivo.startsWith(WEB + path.sep) && fs.existsSync(arquivo)) return new Response(fs.readFileSync(arquivo), { headers: { "content-type": tipo } });
    return net.fetch(req, { bypassCustomProtocolHandlers: true }).catch(() => new Response(null, { status: 504 }));
  });
  const dono = screen.getPrimaryDisplay();
  wins = screen.getAllDisplays().sort((a, b) => (b.id === dono.id) - (a.id === dono.id)).map((d) => {  // a principal primeiro
    const w = new BrowserWindow({
      ...d.bounds, show: false, frame: false, thickFrame: false, transparent: true, backgroundColor: "#00000000", resizable: false, focusable: false, skipTaskbar: true, hasShadow: false,
      webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "chegada" },
    });
    w.setBounds(d.bounds);
    w.setAlwaysOnTop(true, "screen-saver");
    w.webContents.on("render-process-gone", fecha);
    w.webContents.on("did-fail-load", fecha);
    w.pronta = new Promise((ok) => { w.webContents.once("did-finish-load", () => diz(w, "globalThis.pronta").then(ok)); });
    w.loadURL(`${MESA}/desk/bloqueio.html?chegada${d.id === dono.id ? "" : `&lado=${d.bounds.x < dono.bounds.x ? "e" : "d"}`}`);
    w.showInactive();  // transparente até a página desenhar
    return w;
  });
}

/** Quanto da Mesa já abriu, de 0 a 1: o servidor com todas as telas, a do meio desenhada, a barra e a ilha. */
async function aberta() {
  const pagina = (nome) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(nome));
  const meio = pagina("tela=meio"), falta = [
    fetch(`${MESA}/telas`, { signal: AbortSignal.timeout(800) }).then(async (r) => !r.ok || (await r.json()).telas >= screen.getAllDisplays().length, () => false),
    !meio || meio.webContents.isLoading() ? false : diz(meio, 'document.getElementById("off").hidden && Boolean(document.querySelector("#cena, #grade .w")) && [...document.images].every((i) => i.complete)'),
  ];
  if (tem("barra.on")) falta.push(Boolean(pagina("desk/barra.html")) && !pagina("desk/barra.html").webContents.isLoading());
  if (tem("ilha.on")) { const h = FindWindowW(null, "Ilha Flutuante"); falta.push(Boolean(h) && IsWindowVisible(h)); }
  const feito = await Promise.all(falta);
  return feito.filter(Boolean).length / feito.length;
}

async function toca(ligando) {
  if (tocando || !wins.length) return;
  tocando = true;
  const minhas = wins, t0 = Date.now(), [principal] = minhas, minha = () => wins === minhas && !principal.isDestroyed();
  const fim = setTimeout(() => { if (wins === minhas) fecha(); }, LIMITE + 4000);  // aconteça o que acontecer
  // por cima da ilha e do que mais abrir no caminho; clique ou Esc pula
  let pula = false;
  GetAsyncKeyState(0x1B);
  const porCima = setInterval(() => { for (const w of vivas()) w.moveTop(); if (GetAsyncKeyState(0x1B)) pula = true; }, 100);
  for (const w of minhas) w.webContents.on("input-event", (_e, d) => { if (d.type === "mouseDown") pula = true; });
  for (const w of minhas) w.hookWindowMessage(0x0021, () => { pula = true; });  // WM_MOUSEACTIVATE: em janela sem foco o clique não chega na página
  try {
    await Promise.race([Promise.all(minhas.map((w) => w.pronta)), dorme(4000)]);
    for (const w of minhas) if (minha()) diz(w, `chegada.toca(${Boolean(ligando)})`);
    for (let p = 0; minha() && !pula && Date.now() - t0 < LIMITE && (p < 1 || Date.now() - t0 < MINIMO); await dorme(120)) {
      p = Math.max(p, await aberta());
      diz(principal, `chegada.passo(${p})`);
    }
    if (!minha()) return;
    for (const w of vivas()) w.setIgnoreMouseEvents(true);  // saindo: o clique já é da área de trabalho
    await Promise.race([Promise.all(vivas().map((w) => diz(w, "chegada.sai()"))), dorme(3500)]);
  } finally {
    clearInterval(porCima);
    clearTimeout(fim);
    if (wins === minhas) fecha();
  }
}

module.exports = function liga() {
  powerMonitor.on("lock-screen", () => { if (tem("bloqueio.on") && !telaCheia()) abre(); });
  powerMonitor.on("unlock-screen", () => toca(false));
  // no login ninguém destranca nada: a Mesa é que acabou de ser aberta. Uma vez por login: ela pode reabrir logo depois
  const visto = path.join(app.getPath("userData"), "chegada.txt"), { quando, ha } = login();
  if (!tem("bloqueio.on") || ha > LOGIN || (fs.existsSync(visto) && fs.readFileSync(visto, "utf8") === quando)) return;
  fs.writeFileSync(visto, quando);
  abre();
  toca(true);
};
module.exports.teste = { abre, toca, aberta, login };
