// A barra da Mesa (web/desk/barra.html) na tela principal, no lugar da barra do Windows: janela por cima de
// todas, escondida. Sobe com o Iniciar (tecla Windows) ou com o mouse no meio da borda de baixo.
// Liga com o arquivo config/barra.on; apagar ele devolve a barra do Windows.
const { BrowserWindow, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const koffi = require("koffi");
const apps = require("./menu.cjs");
const palco = require("./palco.cjs");
const troca = require("./troca.cjs");

const URL = "http://127.0.0.1:8070/desk/barra.html";
const CONFIG = path.join(__dirname, "..", "config");
const LIGADA = path.join(CONFIG, "barra.on");
const ANTES = path.join(CONFIG, "barra-antes.json");  // como a barra do Windows estava (sobrevive a um fechamento à força)
const ALTURA = 420, LARGURA = 1400;
const ZONA = 620, FAIXA = 90, ESPERA = 500;  // largura do chamado, altura que segura a barra, ms até sumir

const u = koffi.load("user32.dll");
const R = koffi.struct("BarRect", { l: "int", t: "int", r: "int", b: "int" });
const APPBAR = koffi.struct("APPBARDATA", { cbSize: "uint32", hWnd: "intptr_t", uCallbackMessage: "uint32", uEdge: "uint32", rc: R, lParam: "intptr_t" });
const SHAppBarMessage = koffi.load("shell32.dll").func("uintptr_t SHAppBarMessage(uint32, _Inout_ APPBARDATA *)");
const FindWindowExW = u.func("intptr_t FindWindowExW(intptr_t, intptr_t, str16, str16)");
const ShowWindow = u.func("bool ShowWindow(intptr_t, int)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const keybd_event = u.func("void keybd_event(uint8, uint8, uint32, uintptr_t)");
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()");
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ BarRect *)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint)");
const GetAsyncKeyState = u.func("int16 GetAsyncKeyState(int)");
const IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)");
const IsZoomed = u.func("bool IsZoomed(intptr_t)");
const GetWindowThreadProcessId = u.func("uint32 GetWindowThreadProcessId(intptr_t, _Out_ uint32 *)");
const k32 = koffi.load("kernel32.dll");
const OpenProcess = k32.func("intptr_t OpenProcess(uint32, bool, uint32)");
const CloseHandle = k32.func("bool CloseHandle(intptr_t)");
const QueryName = k32.func("bool QueryFullProcessImageNameW(intptr_t, uint32, _Out_ uint8_t *, _Inout_ uint32 *)");
const GetClassNameW = u.func("int GetClassNameW(intptr_t, _Out_ uint8_t *, int)");

const appbar = (msg, extra = {}) => {
  const d = { cbSize: koffi.sizeof(APPBAR), hWnd: 0, uCallbackMessage: 0, uEdge: 3, rc: { l: 0, t: 0, r: 0, b: 0 }, lParam: 0, ...extra };
  return SHAppBarMessage(msg, d);
};
/** A barra do Windows de verdade: a Mesa tem uma janela com o mesmo nome (server/bandeja.py), sem nada dentro. */
function tray() {
  let h = 0;
  while ((h = Number(FindWindowExW(0, h, "Shell_TrayWnd", null)))) if (Number(FindWindowExW(h, 0, "TrayNotifyWnd", null))) return h;
  return 0;
}
let win = null, hwnd = 0;
const minis = require("./miniaturas.cjs")(() => (win && !win.isDestroyed() ? hwnd : 0));  // as prévias das janelas
let dentro = false, aberta = false, ate = 0;  // mouse em cima; barra à mostra; até quando fica

let escondeu = false;
function esconderDoWindows() {
  const dele = tray();
  if (!dele) return;  // no login ela ainda não nasceu
  // só quando ela reaparece: este pedido segura o mouse uns 70 ms, e de segundo em segundo travava o arrastar
  if (escondeu && !IsWindowVisible(dele)) return;
  escondeu = true;
  if (!fs.existsSync(ANTES)) fs.writeFileSync(ANTES, JSON.stringify({ estado: Number(appbar(4)) }));
  appbar(10, { lParam: 1 });  // ocultar automaticamente: devolve o espaço dela
  ShowWindow(dele, 0);        // e some de vez, pra não subir por baixo da nossa
}

function devolver() {
  escondeu = false;
  if (!fs.existsSync(ANTES)) return;
  appbar(10, { lParam: JSON.parse(fs.readFileSync(ANTES, "utf8")).estado });
  ShowWindow(tray(), 5);
  fs.rmSync(ANTES);
}

/** No pé da tela principal (o setBounds do Electron respeita a área de trabalho: vai pelo Windows). */
function encostar(b) {
  const largura = Math.min(LARGURA, b.width);
  const p = screen.dipToScreenRect(null, { x: b.x + Math.round((b.width - largura) / 2), y: b.y + b.height - ALTURA, width: largura, height: ALTURA });
  const r = {};
  GetWindowRect(hwnd, r);
  if (r.l !== p.x || r.t !== p.y || r.r - r.l !== p.width || r.b - r.t !== p.height) SetWindowPos(hwnd, -1, p.x, p.y, p.width, p.height, 0x0010);  // no topo, sem ativar
}

function abrir() {
  win = new BrowserWindow({
    show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false,
    width: LARGURA, height: ALTURA,
    // sem isso a subida da barra pode parar no meio quando o Chromium acha que ela está em segundo plano
    webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "sobre", preload: path.join(__dirname, "barra-preload.cjs") },
  });
  hwnd = Number(win.getNativeWindowHandle().readBigInt64LE());
  win.setAlwaysOnTop(true, "screen-saver");
  win.setIgnoreMouseEvents(true);
  // janela que não ativa: o Electron come o apertar do mouse (só o soltar chega na página) e nenhum clique
  // funciona. Devolve o apertar pra página
  win.hookWindowMessage(0x0021, (_w, l) => {  // WM_MOUSEACTIVATE
    const button = { 0x0201: "left", 0x0204: "right" }[l.readUInt16LE(2)];
    if (!button) return;
    const m = screen.getCursorScreenPoint(), r = win.getBounds();
    win.webContents.sendInputEvent({ type: "mouseDown", x: m.x - r.x, y: m.y - r.y, button, clickCount: 1 });
  });
  win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL), 500); });
  win.loadURL(URL);
  dentro = aberta = false;
  // página recarregada esqueceu o destaque da manete e o mouse: sem zerar, a barra nunca mais desce
  win.webContents.on("did-finish-load", () => {
    dentro = naManete = false;
    win.setIgnoreMouseEvents(true, { forward: aberta });
    win.webContents.send("barra-ver", aberta);
  });
  win.webContents.on("render-process-gone", () => setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL), 500));
  win.showInactive();
  encostar(screen.getPrimaryDisplay().bounds);
}

function fechar() {
  if (win) {
    minis.solta();
    win.destroy();
    win = null;
  }
  devolver();
}

/** Jogo ou vídeo ocupando a tela principal inteira (janela só maximizada não conta). */
function telaCheia() {
  const h = GetForegroundWindow();
  // escondida ou nossa (tela de apps, Palco) não é jogo, mesmo cobrindo tudo
  if (!h || [hwnd, apps.janela(), palco.janela(), troca.janela()].includes(h) || !IsWindowVisible(h) || IsZoomed(h)) return false;
  const nome = Buffer.alloc(128);
  const n = GetClassNameW(h, nome, 64);
  if (["Progman", "WorkerW"].includes(nome.toString("utf16le", 0, n * 2))) return false;
  const r = {};
  GetWindowRect(h, r);
  const p = screen.dipToScreenRect(null, screen.getPrimaryDisplay().bounds);
  return r.l <= p.x && r.t <= p.y && r.r >= p.x + p.width && r.b >= p.y + p.height;
}

let frente = 0, iniciar = false, antes = "";
/** O Iniciar (ou a busca dele) está aberto: é o que a tecla Windows faz. */
function noIniciar() {
  const h = GetForegroundWindow();
  if (h === frente) return iniciar;
  frente = h;
  const pid = [0], nome = Buffer.alloc(1040), n = [520];
  GetWindowThreadProcessId(h, pid);
  const p = OpenProcess(0x1000, false, pid[0]);
  const ok = p && QueryName(p, 0, nome, n);
  if (p) CloseHandle(p);
  const era = iniciar;
  iniciar = Boolean(ok) && /\\(StartMenuExperienceHost|SearchHost|SearchApp)\.exe$/i.test(nome.toString("utf16le", 0, n[0] * 2));
  if (iniciar && !era) console.log(new Date().toISOString(), "[barra] abriu o Iniciar do Windows, e não a nossa tela; antes na frente:", antes);
  if (!iniciar) antes = nome.toString("utf16le", 0, n[0] * 2).split("\\").pop();
  return iniciar;
}

function mostrar(sim) {
  if (sim === aberta) return;
  aberta = sim;
  if (!sim) { dentro = false; minis.poe([]); }
  // `forward` faz todo movimento do mouse no PC passar por aqui antes: só com a barra à mostra
  win.setIgnoreMouseEvents(true, { forward: sim });
  win.webContents.send("barra-ver", sim);
  clearTimeout(confere);
  if (sim) confere = setTimeout(acorda, 700, false);
}

/** Mandou subir e a página não confirmou que desenhou: mostra a janela de novo; se nem assim, recarrega. */
let confere = 0;
function acorda(denovo) {
  if (!win || win.isDestroyed() || !aberta) return;
  console.log(new Date().toISOString(), `[barra] não subiu${denovo ? " de novo: recarregando" : ": mostrando outra vez"}`);
  if (denovo) return win.webContents.reload();
  win.hide();
  win.showInactive();
  win.webContents.send("barra-ver", true);
  confere = setTimeout(acorda, 700, true);
}

/** O menu de um programa da bandeja está aberto: a barra espera um clique em qualquer lugar (ou o Esc). */
let segura = 0, naManete = false;  // naManete: o destaque da manete está na barra
const apertou = () => [1, 2, 0x1B].map((k) => GetAsyncKeyState(k) !== 0).some(Boolean);  // lê todas: zera o "apertou desde a última vez"
function segurando() {
  if (segura && (apertou() || Date.now() > segura)) segura = 0;
  return segura > 0;
}

/** Fechou ou minimizou a última janela: o Windows às vezes põe o teclado na barra dele, escondida, em cima do botão Iniciar, e
 *  o próximo Enter ou espaço abria o Iniciar do nada. Passa pra área de trabalho. */
function soltaTeclado() {
  const h = GetForegroundWindow(), nome = Buffer.alloc(128);
  if (!h || h === solto || nome.toString("utf16le", 0, GetClassNameW(h, nome, 64) * 2) !== "Shell_TrayWnd") { solto = h; return; }
  keybd_event(0xE8, 0, 0, 0);  // o Windows só deixa trazer pra frente quem "acabou de usar o teclado"
  keybd_event(0xE8, 0, 2, 0);
  SetForegroundWindow(FindWindowExW(0, 0, "Progman", null));
  solto = h;  // uma tentativa por vez
}
let solto = 0;

/** O mouse e o Iniciar chamam a barra; sem os dois ela desce. */
function olhar() {
  if (!win || win.isDestroyed()) return;
  soltaTeclado();
  const b = screen.getPrimaryDisplay().bounds, m = screen.getCursorScreenPoint();
  const x = Math.abs(m.x - (b.x + b.width / 2)), y = b.y + b.height - m.y;
  const menu = apps.aberto() || palco.aberto() || noIniciar(), cheia = !menu && telaCheia();
  const noMeio = x <= ZONA / 2 && y > 0 && y <= FAIXA;
  const chama = menu || (!cheia && noMeio && (y <= 2 || aberta)) || (aberta && dentro) || segurando() || naManete;
  if (chama) ate = Date.now() + ESPERA;
  if (menu) ShowWindow(tray(), 0);
  mostrar(!cheia && Date.now() < ate);
  // a barra fica por cima da tela de apps (o moveTop do Electron não vale pra janela que não ativa)
  if (apps.aberto() || palco.aberto()) SetWindowPos(hwnd, -1, 0, 0, 0, 0, 0x0013);  // no topo, sem mover nem ativar
}

let lugares = new Map();  // janela -> [x, y] do ícone dela, em px da nossa janela
/** Sobe agora e fica um pouco, mesmo sem o mouse nela. */
function chama() {
  ate = Date.now() + 1500;
  olhar();
}
/** Onde fica o ícone do programa dono da janela `h`, em px de verdade na tela; sem ícone, o meio da barra. Null sem barra. */
function onde(h) {
  if (!win || win.isDestroyed()) return null;
  const r = {};
  GetWindowRect(hwnd, r);
  const [x, y] = lugares.get(h) ?? lugares.get(0) ?? [(r.r - r.l) / 2, r.b - r.t - 40];
  return { x: r.l + x, y: r.t + y };
}

function tick() {
  if (!fs.existsSync(LIGADA)) return fechar();
  if (!win || win.isDestroyed()) { win = null; abrir(); }
  esconderDoWindows();  // o Explorer às vezes mostra de novo
  encostar(screen.getPrimaryDisplay().bounds);
  // tela cheia: a janela sai de vez, pra não pesar no jogo
  const some = !aberta && telaCheia();
  if (some && win.isVisible()) win.hide();
  else if (!some && !win.isVisible()) win.showInactive();
}

module.exports = function barra() {
  ipcMain.on("barra-mouse", (_e, sim) => {
    if (!aberta) return;  // aviso atrasado, depois que ela sumiu: ligaria a escuta do mouse (ou seguraria os cliques) com ela escondida
    dentro = sim;
    win?.setIgnoreMouseEvents(!sim, { forward: true });
  });
  ipcMain.on("barra-miniaturas", (_e, lista) => minis.poe(lista));
  ipcMain.on("barra-lugares", (_e, l) => { lugares = new Map(l); });
  ipcMain.on("barra-chamar", chama);  // Win+número abrindo algo: mostra o ícone pulando
  ipcMain.on("barra-subi", () => clearTimeout(confere));
  ipcMain.on("barra-manete", (_e, sim) => { naManete = sim; });
  ipcMain.on("barra-segurar", () => { apertou(); segura = Date.now() + 60000; });
  tick();
  setInterval(tick, 1000);
  setInterval(olhar, 80);
};
Object.assign(module.exports, { chama, onde, doWindows: tray, janela: () => (win && !win.isDestroyed() ? hwnd : 0), recebe: (h) => { if (win && !win.isDestroyed()) win.webContents.send("barra-recebe", h); } });
