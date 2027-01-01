// A chegada: deu o PIN certo, o disco segue tocando por cima da área de trabalho até a Mesa abrir inteira, e aí o fundo e a hora
// viram a ilha (web/desk/bloqueio.html?chegada). O Windows some com a tela de bloqueio na hora em que troca de tela; por isso esta
// é outra janela, já aberta por baixo dela e no mesmo ponto: a de bloqueio deixa em PASSAGEM onde o disco e a música estão.
// Quem abre: no Win+L, o app das telas, quando o PC tranca; ao ligar o PC, o vigia do bloqueio, assim que o PIN vale
// (chegada-login.cjs), porque o app das telas ainda leva uns 10 s.
// Liga com config/bloqueio.on. Clique ou Esc pula, e ela nunca fica mais que LIMITE: não pode sobrar na frente de ninguém.
const { app, BrowserWindow, net, powerMonitor, screen, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const koffi = require("koffi");

const RAIZ = path.join(__dirname, ".."), CONFIG = path.join(RAIZ, "config"), WEB = path.join(RAIZ, "web"), MESA = "http://127.0.0.1:8070";
const PASSAGEM = path.join(process.env.ProgramFiles || "C:\\Program Files", "Mesa", "bloqueio", "dados", "passagem");
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const MINIMO = 1300, LIMITE = 40000, DESTRANCOU = 5000, ESPERA = 120000, LOGIN = 90;  // ms, e o LOGIN em segundos
const tem = (nome) => fs.existsSync(path.join(CONFIG, nome));
const dorme = (ms) => new Promise((ok) => setTimeout(ok, ms));

const u = koffi.load("user32.dll"), wts = koffi.load("wtsapi32.dll"), k = koffi.load("kernel32.dll");
const LADOS = koffi.struct("ChegadaRect", { l: "int", t: "int", r: "int", b: "int" });
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()"), GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ ChegadaRect *)");
const GetClassNameW = u.func("int GetClassNameW(intptr_t, _Out_ uint8_t *, int)"), GetAsyncKeyState = u.func("int16 GetAsyncKeyState(int)");
const OpenInputDesktop = u.func("intptr_t OpenInputDesktop(uint32, bool, uint32)"), CloseDesktop = u.func("bool CloseDesktop(intptr_t)");
const CreateMutexW = k.func("intptr_t CreateMutexW(intptr_t, bool, str16)"), CloseHandle = k.func("bool CloseHandle(intptr_t)");
const FindWindowW = u.func("intptr_t FindWindowW(str16, str16)"), IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)");
const WTSQuerySessionInformationW = wts.func("bool WTSQuerySessionInformationW(intptr_t, uint32, int, _Out_ void **, _Out_ uint32 *)");
const WTSFreeMemory = wts.func("void WTSFreeMemory(void *)");

/** Quando entraram na conta (o número do Windows, em 100 ns), e há quantos segundos. */
function entrada() {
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

/** A área de trabalho está na tela? Com a do PIN na frente o Windows nem deixa perguntar. */
function naMesa() {
  const h = OpenInputDesktop(0, false, 1);
  if (h) CloseDesktop(h);
  return Boolean(h);
}

let wins = [], tocando = false, olho = null, ronda = 0, nasceu = 0, pronta = 0, placa = 0;
const vivas = () => wins.filter((w) => !w.isDestroyed());
const diz = (w, js) => w.webContents.executeJavaScript(js, true).catch(() => null);
function fecha() {
  olho?.close();
  clearInterval(ronda);
  if (placa) CloseHandle(placa);
  olho = null;
  placa = 0;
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
    w.carregou = new Promise((ok) => { w.webContents.once("did-finish-load", ok); });
    w.pronta = w.carregou.then(() => diz(w, "globalThis.pronta"));
    w.loadURL(`${MESA}/desk/bloqueio.html?chegada${d.id === dono.id ? "" : `&lado=${d.bounds.x < dono.bounds.x ? "e" : "d"}`}`);
    w.showInactive();  // transparente até a página desenhar
    return w;
  });
  const minhas = wins;
  nasceu = Date.now();
  pronta = 0;
  Promise.all(minhas.map((w) => w.pronta)).then(() => { if (wins === minhas) pronta = Date.now(); });
  // com o som andando, os da tela de bloqueio passam a sair daqui: o vigia vê este nome e manda ela se calar
  minhas[0].carregou.then(() => diz(minhas[0], "chegada.andando()")).then((sim) => { if (sim && wins === minhas) placa = CreateMutexW(0, false, "Local\\MesaChegada"); });
}

/** Uma linha por vez no logs/chegada.log, em segundos a partir da troca de tela: ela tem que ficar pronta antes do 0. */
function anota(ligando, t0, fim, veio = {}) {
  const s = (t) => (t ? `${((t - t0) / 1000).toFixed(1)} s` : "não ficou");
  fs.appendFile(path.join(RAIZ, "logs", "chegada.log"), `${new Date().toLocaleString("pt-BR")} ${ligando ? "ligando o PC" : "destrancando"}: aberta ${s(nasceu)}, pronta ${s(pronta)}, ${fim} ${s(Date.now())}${placa ? "" : ", sem som"}${ligando ? ` (${Object.entries(veio).map(([k, t]) => `${k} ${s(t)}`).join(", ")})` : ""}\n`, () => {});
}

/** Segue a tela de bloqueio, por baixo dela, até o Windows trocar de tela. `ligando`: o PC acabou de ligar. */
function acompanha(ligando) {
  let ate = 0, visto = "";
  const fim = new Promise((ok) => {
    const olha = () => {
      if (naMesa()) { clearInterval(ronda); ok(toca(ligando)); } else if (Date.now() > ate) { clearInterval(ronda); if (ligando) { fecha(); ok(); } }
    };
    const segue = () => {
      let texto, p;
      try { p = JSON.parse(texto = fs.readFileSync(path.join(PASSAGEM, "agora.json"), "utf8")); } catch { return; }  // no meio da escrita: vem outro aviso
      if (texto === visto || Date.now() - p.t > ESPERA) return;  // o Windows avisa cada escrita duas vezes; ou é de outro dia
      visto = texto;
      for (const w of vivas()) w.carregou.then(() => diz(w, `chegada.segue(${texto})`));
      if (p.toca) espreita(ligando ? ESPERA : 20000);  // conferindo o PIN: pode trocar a qualquer instante
    };
    const espreita = (ms) => { ate = Date.now() + ms; clearInterval(ronda); ronda = setInterval(olha, 30); };
    try { olho = fs.watch(PASSAGEM, segue); } catch { /* bloqueio instalado antes disto: ela começa do zero, na troca */ }
    if (ligando) { espreita(ESPERA); segue(); }
  });
  return fim;
}

/** O que da Mesa já abriu: o servidor, as telas todas desenhadas, a barra e a ilha. */
async function aberta() {
  const d = await fetch(`${MESA}/telas`, { signal: AbortSignal.timeout(800) }).then((r) => r.json(), () => null);
  const feito = { servidor: Boolean(d), telas: d?.prontas >= screen.getAllDisplays().length };
  if (tem("barra.on")) feito.barra = Boolean(d?.barra);
  if (tem("ilha.on")) { const h = FindWindowW(null, "Ilha Flutuante"); feito.ilha = Boolean(h) && IsWindowVisible(h); }
  return feito;
}

async function toca(ligando) {
  if (tocando || !wins.length) return;
  tocando = true;
  const minhas = wins, t0 = Date.now(), limite = ligando ? LIMITE : DESTRANCOU, [principal] = minhas, minha = () => wins === minhas && !principal.isDestroyed();
  const fim = setTimeout(() => { if (wins === minhas) fecha(); }, limite + 8000);  // aconteça o que acontecer
  // por cima da ilha e do que mais abrir no caminho; clique ou Esc pula
  let pula = false, p = 0;
  const veio = {};
  GetAsyncKeyState(0x1B);
  const porCima = setInterval(() => { for (const w of vivas()) w.moveTop(); if (GetAsyncKeyState(0x1B)) pula = true; }, 100);
  for (const w of minhas) w.webContents.on("input-event", (_e, d) => { if (d.type === "mouseDown") pula = true; });
  for (const w of minhas) w.hookWindowMessage(0x0021, () => { pula = true; });  // WM_MOUSEACTIVATE: em janela sem foco o clique não chega na página
  try {
    for (const w of minhas) w.carregou.then(() => { if (minha()) diz(w, `chegada.toca(${Boolean(ligando)})`); });
    if (!ligando && !pronta) await dorme(250);
    if (!ligando && !pronta) return anota(ligando, t0, "não deu tempo");  // trancou e destrancou num pulo: atrasada, só atrapalha
    for (; minha() && !pula && Date.now() - t0 < limite && (p < 1 || Date.now() - t0 < MINIMO); await dorme(120)) {
      const feito = await aberta(), todos = Object.keys(feito);
      for (const parte of todos) if (feito[parte]) veio[parte] ??= Date.now();
      p = Object.keys(veio).length / todos.length;
      diz(principal, `chegada.passo(${p})`);
    }
    anota(ligando, t0, p === 1 ? "Mesa inteira" : pula ? "pularam" : "a Mesa não abriu", veio);
    if (!minha()) return;
    for (const w of vivas()) w.setIgnoreMouseEvents(true);  // saindo: o clique já é da área de trabalho
    await Promise.race([Promise.all(vivas().map((w) => diz(w, "chegada.sai()"))), dorme(3500)]);
  } finally {
    clearInterval(porCima);
    clearTimeout(fim);
    if (wins === minhas) fecha();
  }
}

/** Quem acabou de ligar o PC (ou entrar na conta), uma vez por login. */
async function login() {
  const visto = path.join(app.getPath("appData"), "mesa-chegada.txt"), { quando, ha } = entrada();
  if (!tem("bloqueio.on") || !tem("fundo.on") || ha > LOGIN || (fs.existsSync(visto) && fs.readFileSync(visto, "utf8") === quando)) return;
  fs.writeFileSync(visto, quando);
  abre();
  await acompanha(true);
}

module.exports = function liga() {
  powerMonitor.on("lock-screen", () => {
    if (!tem("bloqueio.on") || (wins.length && !tocando) || telaCheia()) return;  // às vezes ele avisa duas vezes
    abre();
    acompanha(false);
  });
  powerMonitor.on("unlock-screen", () => toca(false));
  login();  // só se o vigia do bloqueio é de antes do chegada-login.cjs: senão ele já fez
};
Object.assign(module.exports, { login, teste: { abre, acompanha, toca, aberta, entrada, naMesa } });
