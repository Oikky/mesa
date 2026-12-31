// Fundo das telas do PC (no lugar do Wallpaper Engine): uma janela por monitor com a página web/desk,
// presa na camada da área de trabalho (filha da janela dos ícones). Assim o Win+D não esconde, o mouse
// funciona de verdade e cada monitor sabe qual tela é sem ninguém configurar.
const { app, BrowserWindow, screen } = require("electron");
const { spawn } = require("node:child_process");
const koffi = require("koffi");
const barra = require("./barra.cjs");  // a barra por cima das janelas (config/barra.on)
const menu = require("./menu.cjs");  // a tela de apps da tecla Windows (idem)
const palco = require("./palco.cjs");  // o Palco do Win+Tab (idem)
const troca = require("./troca.cjs");  // o Alt+Tab (idem)
const ceu = require("./ceu.cjs");  // a foto de bloqueio do Windows (config/bloqueio.on)
const capsula = require("./capsula.cjs");  // a pílula em cima da janela da frente (config/capsula.on)
const ilha = require("./ilha.cjs");  // a Ilha Flutuante no topo da tela (config/ilha.on)
const chegada = require("./chegada.cjs");  // depois do PIN, o disco toca até a Mesa abrir (config/bloqueio.on)

const BASE = "http://127.0.0.1:8070/desk/index.html";
// com monitor em duas placas de vídeo são duas cópias do app, cada uma na placa dos monitores dela: esta fica com as telas do
// lado, na econômica, e a `--sobre` com tudo do monitor principal (tela do meio, barra, apps e Palco). Janela desenhada numa
// placa e mostrada na outra é copiada pelo Windows a cada quadro: 15% de um núcleo, e a tecla Windows engasgava
const SOBRE = process.argv.includes("--sobre");
if (SOBRE) app.setPath("userData", `${app.getPath("userData")}-sobre`);
if (!app.requestSingleInstanceLock()) app.exit(0);  // a Mesa chama de novo a cada vez que liga
// a janela fica dentro da área de trabalho: o Chromium acharia que está coberta e pararia de desenhar
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
// as telas dividem um processo (são a mesma página): menos troca de contexto e uns 50 MB a menos
app.commandLine.appendSwitch("process-per-site");
// com o servidor fora, o Electron avisa cada tentativa de carregar (2x por segundo por janela) e o log crescia sem parar.
// O aviso sai de dentro dele, por process.emitWarning: um .catch no loadURL não cala
const avisa = process.emitWarning.bind(process);
process.emitWarning = (aviso, ...resto) => { if (!/^Failed to load URL: .* ERR_CONNECTION_REFUSED$/.test(aviso)) avisa(aviso, ...resto); };
const u = koffi.load("user32.dll");
const texto = (n) => koffi.array("char16", n, "String");
const DISPLAY = koffi.struct("DISPLAY_DEVICEW", { cb: "uint32", nome: texto(32), placa: texto(128), marcas: "uint32", id: texto(128), chave: texto(128) });
const EnumDisplayDevicesW = u.func("bool EnumDisplayDevicesW(str16, uint32, _Inout_ DISPLAY_DEVICEW *, uint32)");
const duas = !SOBRE && placas().size > 1;
if (duas) app.commandLine.appendSwitch("force_low_power_gpu");

const RECT = koffi.struct("RECT", { l: "int", t: "int", r: "int", b: "int" });
const FindWindowW = u.func("intptr_t FindWindowW(str16, str16)");
const FindWindowExW = u.func("intptr_t FindWindowExW(intptr_t, intptr_t, str16, str16)");
const EnumProc = koffi.proto("bool __stdcall EnumProc(intptr_t, intptr_t)");
const EnumWindows = u.func("bool EnumWindows(EnumProc *, intptr_t)");
const SetParent = u.func("intptr_t SetParent(intptr_t, intptr_t)");
const GetWindowLongPtrW = u.func("intptr_t GetWindowLongPtrW(intptr_t, int)");
const SetWindowLongPtrW = u.func("intptr_t SetWindowLongPtrW(intptr_t, int, intptr_t)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint)");
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ RECT *)");

const DEZ = Number(require("node:os").release().split(".")[2]) < 22000;
/** Janela que segura os ícones (Progman, ou um WorkerW em Windows mais velhos): a camada da área de trabalho.
 *  No Windows 10 o Win+D passa os ícones do Progman pra um WorkerW que cobre ele, e na volta devolve: lá a camada é a própria
 *  janela dos ícones, e as telas vão junto (presas no Progman, ficava tudo preto por até 2 s). */
function desktopLayer() {
  const progman = FindWindowW("Progman", null), icones = Number(FindWindowExW(progman, 0, "SHELLDLL_DefView", null));
  if (icones) return DEZ ? icones : progman;
  let found = 0;
  EnumWindows((h) => {
    const i = Number(FindWindowExW(h, 0, "SHELLDLL_DefView", null));
    if (i) { found = DEZ ? i : h; return false; }
    return true;
  }, 0);
  return found;  // 0: o Explorer ainda está subindo (login)
}

/** Tela de cada monitor: o principal é o meio, o do notebook é o note, o resto é a direita. */
function roles() {
  return screen.getAllDisplays().map((d) => ({
    d, tela: d.id === screen.getPrimaryDisplay().id ? "meio" : d.internal ? "note" : "direita",
  })).filter((r) => !(duas || SOBRE) || (r.tela === "meio") === SOBRE);
}

/** As placas de vídeo com monitor ligado (num notebook com monitores são duas). */
function placas() {
  const ligadas = new Set(), d = { cb: koffi.sizeof(DISPLAY), nome: "", placa: "", marcas: 0, id: "", chave: "" };
  for (let i = 0; EnumDisplayDevicesW(null, i, d, 0); i++) if (d.marcas & 1) ligadas.add(d.placa);
  return ligadas;
}

function abreSobre() {
  spawn(process.execPath, [app.getAppPath(), "--sobre"], { stdio: "inherit" }).on("exit", () => setTimeout(abreSobre, 2000));
}

const wins = new Map();  // display.id -> { win, url }
let pinnedLayer = "";  // camada + retângulo dela na última vez que as janelas foram presas

/** A camada mudou de lugar/tamanho (o Explorer ajusta depois dos avisos de tela, às vezes bem depois):
 *  as janelas ficaram na posição relativa velha, deslocadas. Refaz. */
function layerMoved() {
  const layer = desktopLayer();
  const r = {};
  GetWindowRect(layer, r);
  return pinnedLayer && `${layer}:${r.l},${r.t},${r.r},${r.b}` !== pinnedLayer;
}

function pin(win, d) {
  const hwnd = Number(win.getNativeWindowHandle().readBigInt64LE());
  const layer = desktopLayer();
  const p = screen.dipToScreenRect(null, d.bounds);  // px de verdade
  const r = {};
  GetWindowRect(layer, r);
  pinnedLayer = `${layer}:${r.l},${r.t},${r.r},${r.b}`;
  // vira filha da área de trabalho, sem borda nem barra de título, acima dos ícones (que não uso)
  const style = (Number(GetWindowLongPtrW(hwnd, -16)) & ~0x80CF0000) | 0x40000000 | 0x04000000;  // -POPUP/CAPTION/FRAME +CHILD +CLIPSIBLINGS
  // a placa desenha pelo DirectComposition (padrão do Chromium): é o que aparece dentro da área de trabalho
  // do Windows 11, que não tem superfície própria. Desenho comum ou "layered" ficam pretos lá dentro
  SetWindowLongPtrW(hwnd, -16, style);
  SetParent(hwnd, layer);
  SetWindowPos(hwnd, 0, p.x - r.l, p.y - r.t, p.width, p.height, 0x0010 | 0x0020);  // NOACTIVATE|FRAMECHANGED, no topo
  return p;
}

function open(d, tela) {
  const win = new BrowserWindow({
    show: false, frame: false, thickFrame: false, skipTaskbar: true, resizable: false,
    backgroundColor: "#000",
    ...d.bounds,
    webPreferences: { spellcheck: false },
  });
  const w = { win, url: "" };
  wins.set(d.id, w);
  win.on("closed", () => {
    if (wins.get(d.id) === w) { wins.delete(d.id); setTimeout(sync, 2000); }  // o Explorer reiniciou: volta
  });
  win.webContents.on("render-process-gone", () => setTimeout(() => !win.isDestroyed() && win.loadURL(w.url), 500));
  // Mesa ainda subindo: tenta de novo
  win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => !win.isDestroyed() && win.loadURL(w.url), 500); });
  place(w, d, tela);
}

function place(w, d, tela) {
  const p = pin(w.win, d);
  // só depois de presa (antes piscaria como janela solta), e sempre pelo Electron: se só o Windows mostra,
  // o Electron acha que ela continua escondida e nunca desenha
  if (!w.shown) { w.shown = true; w.win.showInactive(); }
  const url = `${BASE}?tela=${tela}&mon=${p.x},${p.y},${p.width},${p.height}`;
  if (url !== w.url) { w.url = url; w.win.loadURL(url); }
}

function sync() {
  if (!desktopLayer()) return later(500);
  if (!SOBRE && !duas && placas().size > 1) { app.relaunch(); return app.exit(0); }  // plugou monitor da outra placa depois
  const now = roles();
  for (const [id, w] of wins) if (!now.some((r) => r.d.id === id)) { wins.delete(id); w.win.destroy(); }
  for (const { d, tela } of now) wins.has(d.id) ? place(wins.get(d.id), d, tela) : open(d, tela);
}

let timer = 0;
const later = (ms = 1500) => { clearTimeout(timer); timer = setTimeout(sync, ms); };  // o Windows manda vários avisos seguidos

app.whenReady().then(() => {
  if (duas) abreSobre();
  else for (const liga of [chegada, barra, menu, palco, troca, capsula, ceu, ilha]) liga();
  const pai = process.ppid;
  if (SOBRE) setInterval(() => { try { process.kill(pai, 0); } catch { app.exit(0); } }, 2000);  // a outra fechou: sai junto
  sync();
  for (const ev of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(ev, () => later());
  setInterval(() => { if (layerMoved()) sync(); }, 2000);
});
app.on("window-all-closed", () => {});  // sem telas (tampa fechada, por um instante): continua esperando
