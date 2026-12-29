// A cápsula (web/desk/capsula.html): o nome e os botões da janela da frente numa pílula solta em cima dela. Só na janela
// solta, com espaço em cima; maximizada ou encostada no topo ela fica como o Windows fez. Programa com a barra de título
// comum do Windows perde a barra; os que desenham a própria (Edge, Discord, VS Code) só ganham a pílula.
// Liga com config/capsula.on; apagar o arquivo devolve tudo.
const { app, BrowserWindow, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const koffi = require("koffi");
const anima = require("./anima.cjs");
const tampa = require("./tampa.cjs");

const URL = "http://127.0.0.1:8070/desk/capsula.html";
const CONFIG = path.join(__dirname, "..", "config");
const LIGADA = path.join(CONFIG, "capsula.on");
const ANTES = path.join(CONFIG, "capsula-antes.json");  // quem está sem barra e como era (sobrevive a um fechamento à força)
const ALTURA = 60, VAO = 4, LARGA = 560;  // da nossa janela (a pílula fica no meio), até a janela de baixo, e a maior largura

const u = koffi.load("user32.dll");
const R = koffi.struct("CapRect", { l: "int", t: "int", r: "int", b: "int" });
const P = koffi.struct("CapPonto", { x: "int", y: "int" });
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()");
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ CapRect *)");
const ClientToScreen = u.func("bool ClientToScreen(intptr_t, _Inout_ CapPonto *)");
const GetCursorPos = u.func("bool GetCursorPos(_Out_ CapPonto *)");
const GetWindowLongPtrW = u.func("intptr_t GetWindowLongPtrW(intptr_t, int)");
const SetWindowLongPtrW = u.func("intptr_t SetWindowLongPtrW(intptr_t, int, intptr_t)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint)");
const IsWindow = u.func("bool IsWindow(intptr_t)");
const IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)");
const IsIconic = u.func("bool IsIconic(intptr_t)");
const IsZoomed = u.func("bool IsZoomed(intptr_t)");
const IsHungAppWindow = u.func("bool IsHungAppWindow(intptr_t)");
const ShowWindowAsync = u.func("bool ShowWindowAsync(intptr_t, int)");
const WindowFromPoint = u.func("intptr_t WindowFromPoint(CapPonto)");
const FindWindowExW = u.func("intptr_t FindWindowExW(intptr_t, intptr_t, str16, str16)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const GetAsyncKeyState = u.func("int16 GetAsyncKeyState(int)");
const GetWindowThreadProcessId = u.func("uint32 GetWindowThreadProcessId(intptr_t, _Out_ uint32 *)");
const GetClassNameW = u.func("int GetClassNameW(intptr_t, _Out_ uint8_t *, int)");
const GetWindowTextW = u.func("int GetWindowTextW(intptr_t, _Out_ uint8_t *, int)");

const gdi = koffi.load("gdi32.dll");
const CreateRoundRectRgn = gdi.func("intptr_t CreateRoundRectRgn(int, int, int, int, int, int)");
const SetWindowRgn = u.func("int SetWindowRgn(intptr_t, intptr_t, bool)");
const DwmFlush = koffi.load("dwmapi.dll").func("int DwmFlush()");
const Pinta = koffi.load("dwmapi.dll").func("int DwmSetWindowAttribute(intptr_t, uint32, _In_ uint32 *, uint32)");

const BARRA = 0x00C00000, BORDA = 0x00040000, MAXIMIZA = 0x00010000, FERRAMENTA = 0x80;  // WS_CAPTION, THICKFRAME, MAXIMIZEBOX, EX_TOOLWINDOW
const estilo = (h) => Number(GetWindowLongPtrW(h, -16));
const dono = (h) => { const p = [0]; GetWindowThreadProcessId(h, p); return p[0]; };
const texto = (f, h, n) => { const b = Buffer.alloc(n * 2); return b.toString("utf16le", 0, f(h, b, n) * 2); };

let semBarra = {};  // janela -> { estilo, pid }
const guarda = () => fs.writeFileSync(ANTES, JSON.stringify(semBarra));

function poeEstilo(h, s) {
  SetWindowLongPtrW(h, -16, s);
  SetWindowPos(h, 0, 0, 0, 0, 0, 0x4037);  // refaz a borda, sem mover, sem ativar e sem esperar pelo programa
}
function tiraBarra(h) {
  const s = estilo(h);
  semBarra[h] = { estilo: s, pid: dono(h) };
  guarda();  // antes de mexer: se o app cair aqui, na volta ele sabe o que devolver
  Pinta(h, 35, [0x0D0B0B], 4);  // sobra um fio da borda no topo: escuro, em vez do branco do Windows
  poeEstilo(h, s & ~BARRA);
  // programa aberto como administrador: o Windows não deixa. Fica marcado pra não tentar de novo
  if (estilo(h) & BARRA) semBarra[h].nao = true;
}
function devolve(h) {
  const a = semBarra[h];
  // mesmo número com outro dono: a janela fechou e o Windows reaproveitou
  if (a && !a.nao && IsWindow(Number(h)) && dono(Number(h)) === a.pid) {
    Pinta(Number(h), 35, [0xFFFFFFFF], 4);  // a cor de volta pra do Windows
    poeEstilo(Number(h), estilo(Number(h)) | (a.estilo & BARRA));
    anima.repinta(Number(h));  // programa mais velho não se pintava no tamanho novo: ficava preto
  }
  delete semBarra[h];
}
function devolveTodas() {
  if (!Object.keys(semBarra).length) return;
  for (const h of Object.keys(semBarra)) devolve(h);
  guarda();
}

const servem = new Map();  // janela -> { serve, comum }: só depende de como ela nasceu
/** Janela de programa de verdade (nada de jogo em tela cheia, aviso, menu ou janela nossa)? E a barra dela é a do Windows? */
function conhece(h, escala) {
  let c = servem.get(h);
  if (c) return c;
  const s = semBarra[h]?.estilo ?? estilo(h), r = {}, p = { x: 0, y: 0 }, classe = texto(GetClassNameW, h, 128);
  GetWindowRect(h, r);
  ClientToScreen(h, p);
  c = {
    serve: ![process.pid, process.ppid].includes(dono(h)) && h !== anima.folha() && Boolean(s & BORDA && s & MAXIMIZA) && !(Number(GetWindowLongPtrW(h, -20)) & FERRAMENTA)
      && !["Progman", "WorkerW", "Shell_TrayWnd", "XamlExplorerHostIslandWindow"].includes(classe),
    comum: (s & BARRA) === BARRA && p.y - r.t >= 22 * escala && classe !== "ApplicationFrameWindow",
  };
  if (servem.size > 200) servem.clear();
  servem.set(h, c);
  return c;
}

let win = null, nossa = 0, largura = 300, alvo = 0, visto = "", lugar = "", corte = "", cabe = 0, sobre = false, pega = null, vez = 0, nada = 0;

function abrir() {
  win = new BrowserWindow({
    // nada de `transparent`: o fundo da página às vezes ficava branco (29/12/2026). É escura inteira, e o recorte dá a forma
    show: false, frame: false, thickFrame: false, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false, backgroundColor: "#0b0a0b", width: LARGA, height: ALTURA,
    webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "sobre", preload: path.join(__dirname, "capsula-preload.cjs") },
  });
  nossa = Number(win.getNativeWindowHandle().readBigInt64LE());
  win.setAlwaysOnTop(true);
  win.setIgnoreMouseEvents(true);
  corte = "";
  // janela que não ativa: o Electron come o apertar do mouse; devolve pra página (como na barra)
  win.hookWindowMessage(0x0021, (_w, l) => {  // WM_MOUSEACTIVATE
    if (l.readUInt16LE(2) !== 0x0201) return;
    const m = screen.getCursorScreenPoint(), r = win.getBounds();
    win.webContents.sendInputEvent({ type: "mouseDown", x: m.x - r.x, y: m.y - r.y, button: "left", clickCount: 1 });
  });
  win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL), 500); });
  win.webContents.on("did-finish-load", () => { visto = ""; });
  win.loadURL(URL);
  recorta(0, 0, 0, 0);
  win.showInactive();
}

/** Só este pedaço da janela existe na tela (em px dela); vazio, ela some sem sair do lugar. */
function recorta(x, y, x2, y2) {
  const novo = [x, y, x2, y2].join();
  if (novo === corte) return;
  corte = novo;
  SetWindowRgn(nossa, CreateRoundRectRgn(x, y, x2, y2, y2 - y, y2 - y), true);  // o Windows fica dono do recorte
}

/** Sai de cena sem sair do lugar: longe das telas ela pegava a escala de outro monitor e voltava com o tamanho errado. */
function some() {
  alvo = 0;
  if (!win || win.isDestroyed()) return;
  if (sobre) { sobre = false; win.setIgnoreMouseEvents(true); }
  recorta(0, 0, 0, 0);
}

/** Onde a janela está e se cabe a pílula em cima dela. */
function olha(h) {
  const r = {};
  GetWindowRect(h, r);
  const d = screen.getDisplayMatching(screen.screenToDipRect(null, { x: r.l, y: r.t, width: Math.max(1, r.r - r.l), height: Math.max(1, r.b - r.t) }));
  const k = d.scaleFactor, livre = screen.dipToScreenRect(null, d.workArea), c = conhece(h, k), alta = Math.round(ALTURA * k);
  return { r, k, c, alta, solta: c.serve && !IsZoomed(h) && r.t - alta - VAO * k >= livre.y - 8 * k && r.r - r.l >= 320 * k };
}

/** Os botões repetidos somem em toda janela solta, não só na da frente: indo e voltando eles piscariam. */
function tampas() {
  for (const h of tampa.todas()) {
    if (!IsWindow(h)) tampa.solta(h);
    else if (!IsWindowVisible(h) || IsIconic(h) || IsHungAppWindow(h)) tampa.descobre(h);
    else { const o = olha(h); if (o.solta && !o.c.comum) tampa.cobre(h, o.k); else tampa.descobre(h); }
  }
}

function segue() {
  const h = GetForegroundWindow();
  if (h === nossa) return;
  // entre uma janela e outra o Windows passa por um instante sem nenhuma na frente: espera, senão ela piscaria
  if (!h || !IsWindowVisible(h) || IsIconic(h) || IsHungAppWindow(h)) return ++nada > 2 ? some() : undefined;
  nada = 0;
  const { r, k, c, alta, solta } = olha(h);
  if (c.serve && !vistas.has(h)) { vistas.add(h); if (solta && vistas.size > 1) anima.desenrola(h); }
  // arrastando não troca a borda no meio do caminho: a janela pularia na mão
  if (!pega && c.comum && solta && !semBarra[h]) tiraBarra(h);
  else if (!pega && !solta && semBarra[h]) { devolve(h); guarda(); }
  if (!solta) return some();
  if (!c.comum) tampa.cobre(h, k);
  // o tamanho dela nunca muda (mudando, o Chromium mostrava um retângulo branco por um instante): quem muda é a pílula, dentro dela
  const lw = Math.round(LARGA * k), x = Math.round((r.l + r.r - lw) / 2), y = Math.round(r.t - alta - VAO * k);
  poe(x, y, lw, alta);
  const p = Math.round(Math.min(largura, LARGA, (r.r - r.l) / k * .94) * k), folga = Math.round(6 * k), l = ((lw - p) >> 1) + folga, t = Math.round((alta - 44 * k) / 2);
  if (p / k !== cabe) win.webContents.send("capsula-cabe", cabe = p / k);
  recorta(l, t, lw - l + 1, alta - t + 1);
  // só a pílula pega o mouse; o que está em volta dela é da janela de trás
  const m = {}, meia = p / 2 - 6 * k;
  GetCursorPos(m);
  const em = Boolean(pega) || Math.abs(m.x - x - lw / 2) <= meia && m.y >= y + 8 * k && m.y <= y + alta - 8 * k;
  if (em !== sobre) { sobre = em; win.setIgnoreMouseEvents(!em); }
  if (em && !pega) anima.adianta(h);  // o mouse chegou: deixa a foto pronta, e o clique já sai andando
  if (vez++ % 5 === 0 || h !== alvo) {
    const titulo = texto(GetWindowTextW, h, 256), chave = `${h}|${titulo}`;
    if (chave !== visto) { visto = chave; win.webContents.send("capsula-ver", { h, titulo }); }
  }
  alvo = h;
}

function poe(x, y, lw, la) {
  // confere com a janela, não com o último pedido: o Electron refaz o tamanho sozinho quando a escala do monitor muda
  const r = {};
  GetWindowRect(nossa, r);
  lugar = [x, y, lw, la].join();
  if ([r.l, r.t, r.r - r.l, r.b - r.t].join() === lugar) return;
  SetWindowPos(nossa, -1, x, y, lw, la, 0x0010);
}

/** Arrastar pela pílula move a janela; largar com o mouse no topo da tela maximiza, como no Windows. */
function arrasta() {
  if (!pega) return false;
  const m = {};
  GetCursorPos(m);
  if (!(GetAsyncKeyState(1) & 0x8000)) {
    const { h } = pega, d = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    if (pega.andou && screen.getCursorScreenPoint().y <= d.bounds.y + 2) ShowWindowAsync(h, 3);
    pega = null;
    return false;
  }
  if (!pega.andou && Math.hypot(m.x - pega.m.x, m.y - pega.m.y) < 4) return true;
  pega.andou = true;
  // as duas no mesmo quadro, pela conta e não lendo onde a janela parou: senão a pílula vem sempre um passo atrás
  const dx = m.x - pega.m.x, dy = m.y - pega.m.y;
  SetWindowPos(pega.h, 0, pega.r.l + dx, pega.r.t + dy, 0, 0, 0x4015);  // só move, sem esperar o programa
  if (lugar) { const [, , lw, la] = lugar.split(",").map(Number); poe(pega.nossa.l + dx, pega.nossa.t + dy, lw, la); }
  return true;
}

const FAZ = {
  min: (h) => { some(); tampa.descobre(h); anima.minimiza(h); },
  max: (h) => { some(); tampa.descobre(h); anima.maximiza(h); },
  fecha: (h) => { some(); tampa.descobre(h); anima.fecha(h); },
  pega: (h) => { const r = {}, m = {}; GetWindowRect(h, r); GetCursorPos(m); const nossaEm = {}; GetWindowRect(nossa, nossaEm); pega = { h, r, m, nossa: nossaEm, andou: false }; },
};

// janelas que já apareceram: só a que nasce agora desenrola (as de antes da Mesa ligar, não)
const vistas = new Set();
function anota() {
  for (const h of vistas) if (!IsWindow(h)) vistas.delete(h);
  for (let h = 0; (h = Number(FindWindowExW(0, h, null, null)));) if (IsWindowVisible(h)) vistas.add(h);
}

let ligada = false, apertado = false, passos = 0;
/** Apertou a tampa (onde ficavam os botões): vale como a barra da janela. */
function naTampa() {
  const agora = Boolean(GetAsyncKeyState(1) & 0x8000), desceu = agora && !apertado;
  apertado = agora;
  if (!desceu || pega) return;
  const m = {};
  GetCursorPos(m);
  const h = tampa.de(Number(WindowFromPoint(m)));
  if (h) { SetForegroundWindow(h); FAZ.pega(h); }
}
function passo() {
  if (ligada && win && !win.isDestroyed()) {
    naTampa();
    const novaFrente = GetForegroundWindow() !== alvo;
    if (!arrasta() && !anima.ocupada() && (novaFrente || passos % 3 === 0 || alvo && apertado)) segue();
    if (!anima.ocupada() && (passos % 3 === 0 || apertado)) tampas();
    passos++;
  }
  // com o botão do mouse apertado pode ser alguém movendo a janela: anda junto com cada quadro do Windows. Senão, com calma
  if (ligada && (pega || alvo && GetAsyncKeyState(1) & 0x8000)) DwmFlush.async(passo);
  else setTimeout(passo, ligada ? 16 : 1000);  // três passos curtos por conferida: o curto só vê se a janela da frente trocou
}

function tick() {
  ligada = fs.existsSync(LIGADA);
  if (ligada && (!win || win.isDestroyed())) { anota(); abrir(); anima.abrir(); }
  else if (!ligada && win) { devolveTodas(); servem.clear(); for (const h of tampa.todas()) tampa.solta(h); some(); win.destroy(); win = null; anima.fechar(); }
  if (ligada) for (const h of vistas) if (!IsWindow(h)) vistas.delete(h);
  // o Chromium liga sozinho o material do Windows 11 (Mica) na nossa, e ele pinta um retângulo em volta do recorte
  if (ligada) Pinta(nossa, 38, [1], 4);
  // as que fecharam saem da lista
  const foram = Object.keys(semBarra).filter((h) => !IsWindow(Number(h)));
  if (foram.length) { for (const h of foram) { delete semBarra[h]; servem.delete(Number(h)); } guarda(); }
}

module.exports = function capsula() {
  try { semBarra = JSON.parse(fs.readFileSync(ANTES, "utf8")); } catch { /* nunca usou */ }
  devolveTodas();  // o app caiu com janela sem barra
  app.on("quit", devolveTodas);
  // a barra da Mesa (pelo servidor) minimizando ou trazendo de volta
  ipcMain.on("capsula-janela", (_e, a, h) => { if (IsWindow(h)) (a === "min" ? FAZ.min : anima.volta)(h); });
  ipcMain.on("capsula-largura", (_e, px) => { if (px > 0) largura = px; });
  ipcMain.on("capsula-faz", (_e, a) => { if (alvo && Object.hasOwn(FAZ, a)) FAZ[a](alvo); });
  tick();
  setInterval(tick, 1000);
  passo();
};
module.exports.volta = (h) => anima.volta(h);
