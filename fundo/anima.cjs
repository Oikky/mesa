// Animações das janelas: tira uma foto da janela, põe por cima dela numa folha transparente do tamanho da tela
// (web/desk/anima.html) e anima a foto enquanto a de verdade minimiza ou fecha por baixo, sem a animação do Windows.
// Qualquer coisa que falhe ou demore cai no jeito comum. (Abrir e maximizar são ao vivo, no capsula-fio.cjs.)
const { BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");
const koffi = require("koffi");
const barra = require("./barra.cjs");

const URL = "http://127.0.0.1:8070/desk/anima.html";
const u = koffi.load("user32.dll"), gdi = koffi.load("gdi32.dll"), dwm = koffi.load("dwmapi.dll");
const AR = koffi.struct("AnimaRect", { l: "int", t: "int", r: "int", b: "int" });
const BMI = koffi.struct("AnimaBmi", { size: "uint32", w: "int", h: "int", planos: "uint16", bits: "uint16", comp: "uint32", tam: "uint32", x: "int", y: "int", usa: "uint32", imp: "uint32", resto: "uint32" });
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ AnimaRect *)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const IsWindow = u.func("bool IsWindow(intptr_t)"), IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)"), IsWindowEnabled = u.func("bool IsWindowEnabled(intptr_t)"), IsIconic = u.func("bool IsIconic(intptr_t)");
const ShowWindowAsync = u.func("bool ShowWindowAsync(intptr_t, int)"), PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint)");
const PrintWindow = u.func("bool PrintWindow(intptr_t, intptr_t, uint32)"), GetDC = u.func("intptr_t GetDC(intptr_t)"), ReleaseDC = u.func("int ReleaseDC(intptr_t, intptr_t)");
const keybd_event = u.func("void keybd_event(uint8, uint8, uint32, uintptr_t)");
const CreateCompatibleDC = gdi.func("intptr_t CreateCompatibleDC(intptr_t)"), CreateCompatibleBitmap = gdi.func("intptr_t CreateCompatibleBitmap(intptr_t, int, int)"), SelectObject = gdi.func("intptr_t SelectObject(intptr_t, intptr_t)");
const DeleteObject = gdi.func("bool DeleteObject(intptr_t)"), DeleteDC = gdi.func("bool DeleteDC(intptr_t)");
const GetDIBits = gdi.func("int GetDIBits(intptr_t, intptr_t, uint32, uint32, _Out_ uint8_t *, _Inout_ AnimaBmi *, uint32)");
const Atributo = dwm.func("int DwmGetWindowAttribute(intptr_t, uint32, _Out_ AnimaRect *, uint32)"), Marca = dwm.func("int DwmSetWindowAttribute(intptr_t, uint32, _In_ uint32 *, uint32)");
const DwmFlush = dwm.func("int DwmFlush()");

const depois = (ms) => new Promise((ok) => setTimeout(ok, ms));
const quadro = () => new Promise((ok) => DwmFlush.async(ok));  // o próximo quadro do Windows
const semTransicao = (h, sim) => Marca(h, 3, [sim ? 1 : 0], 4);  // DWMWA_TRANSITIONS_FORCEDISABLED

// duas folhas: a da tela principal, onde fica a barra, e a dos monitores do lado (a janela sai por uma e chega pela outra)
const folhas = {};  // nome -> { win, h, pronta, tamanho }
let ocupada = false, numero = 0, ativas = [];
const espera = new Map();   // número do pedido -> quem espera a página
const guardadas = new Map();  // janela minimizada -> a foto dela, pra voltar da barra

function abrir() {
  for (const nome of screen.getAllDisplays().length > 1 ? ["principal", "lado"] : ["principal"]) {
    if (folhas[nome] && !folhas[nome].win.isDestroyed()) continue;
    const win = new BrowserWindow({
      show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false, backgroundColor: "#00000000", ...screen.getPrimaryDisplay().bounds,
      webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "sobre", preload: path.join(__dirname, "anima-preload.cjs") },
    });
    const f = folhas[nome] = { win, h: Number(win.getNativeWindowHandle().readBigInt64LE()), pronta: false, tamanho: "" }, url = `${URL}?folha=${nome}`;
    win.setMinimumSize(1, 1);
    win.setAlwaysOnTop(true);
    win.setIgnoreMouseEvents(true);
    win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => !win.isDestroyed() && win.loadURL(url), 500); });
    // o processo da página caiu: a janela continua viva; sai da tela (esconder a deixaria branca) e carrega de novo
    win.webContents.on("render-process-gone", () => {
      if (win.isDestroyed()) return;
      f.pronta = false;
      guarda(f);
      setTimeout(() => !win.isDestroyed() && win.loadURL(url), 500);
    });
    win.webContents.on("did-start-loading", () => { f.pronta = false; });
    win.webContents.on("ipc-message", (_e, canal) => { if (canal === "anima-pronta") f.pronta = true; });
    win.loadURL(url);
    // sempre "à mostra", só que fora das telas: escondida e de volta, a janela transparente aparecia branca
    guarda(f);
    win.showInactive();
  }
}
function fechar() {
  for (const nome of Object.keys(folhas)) {
    if (!folhas[nome].win.isDestroyed()) folhas[nome].win.destroy();
    delete folhas[nome];
  }
  guardadas.clear();
}
const guarda = (f) => SetWindowPos(f.h, 0, -32000, -32000, 0, 0, 0x0015);

/** Manda pras folhas em uso e espera elas dizerem que fizeram; mais que `ms`, desiste. */
const pede = (d, ms = 900) => Promise.all(ativas.map((f) => new Promise((ok, erro) => {
  const n = ++numero, t = setTimeout(() => { espera.delete(n); erro(new Error(`a página não respondeu (${d.faz})`)); }, ms);
  espera.set(n, () => { clearTimeout(t); espera.delete(n); ok(); });
  f.win.webContents.send("anima", { ...d, ...f.vista, n });
})));

/** A janela como está agora, só a parte visível. */
async function foto(h) {
  const r = {}, e = {};
  GetWindowRect(h, r);
  Atributo(h, 9, e, 16);
  const w = r.r - r.l, a = r.b - r.t, tela = GetDC(0), dc = CreateCompatibleDC(tela), bmp = CreateCompatibleBitmap(tela, w, a), antes = SelectObject(dc, bmp);
  try {
    // noutra linha de execução: um programa travado não trava a cápsula junto
    const ok = await Promise.race([new Promise((f) => PrintWindow.async(h, dc, 2, (_e, v) => f(v))), depois(250).then(() => null)]);
    if (!ok) throw new Error("sem foto da janela");
    SelectObject(dc, antes);
    const px = Buffer.allocUnsafe(w * a * 4);
    GetDIBits(dc, bmp, 0, a, px, { size: 40, w, h: -a, planos: 1, bits: 32, comp: 0, tam: 0, x: 0, y: 0, usa: 0, imp: 0, resto: 0 }, 0);
    return { h, px, w, a, corte: [e.l - r.l, e.t - r.t, e.r - e.l, e.b - e.t], em: { x: e.l, y: e.t, w: e.r - e.l, h: e.b - e.t }, quando: Date.now() };
  } finally {
    DeleteDC(dc);
    DeleteObject(bmp);
    ReleaseDC(0, tela);
  }
}

/** A folha em cima da tela onde está a janela, com a foto no lugar certo (ou guardada, sem aparecer). Indo pra barra (`praBarra`)
 *  a partir de um monitor do lado, a da tela principal também. */
async function monta(f, { mostra = true, praBarra = false } = {}) {
  const d = screen.getDisplayMatching(screen.screenToDipRect(null, { x: f.em.x, y: f.em.y, width: f.em.w, height: f.em.h })), principal = screen.getPrimaryDisplay(), dela = d.id === principal.id;
  if (!folhas[dela ? "principal" : "lado"]?.pronta) throw new Error("a folha ainda não abriu");
  ativas = [];
  for (const [nome, tela] of dela ? [["principal", d]] : [["lado", d], ...(praBarra && folhas.principal.pronta ? [["principal", principal]] : [])]) {
    const g = folhas[nome], t = screen.dipToScreenRect(null, tela.bounds), novo = `${t.width}x${t.height}`;
    if (novo !== g.tamanho) { g.tamanho = novo; SetWindowPos(g.h, 0, 0, 0, t.width, t.height, 0x0016); }
    g.vista = { tela: [t.x, t.y, t.width, t.height], k: tela.scaleFactor };
    ativas.push(g);
  }
  await pede({ faz: "foto", px: f.px, w: f.w, a: f.a, corte: f.corte, de: f.em, mostra });
  for (const g of ativas) SetWindowPos(g.h, barra.janela() || -1, g.vista.tela[0], g.vista.tela[1], 0, 0, 0x0011);  // logo atrás da barra: a janela entra por trás do ícone
  await quadro();
  const t = screen.dipToScreenRect(null, principal.bounds), i = barra.onde(f.h);
  return i ? [i.x, i.y] : [t.x + t.width / 2, t.y + t.height - 34];  // o ícone do programa na barra
}
async function desmonta() {
  try { await pede({ faz: "limpa" }, 300); } catch { /* a página caiu: some do mesmo jeito */ }
  ativas.forEach(guarda);
  ativas = [];
}

/** Uma por vez; se der errado, `comum` faz sem animação. */
async function roda(h, comum, f) {
  if (ocupada) return comum();
  ocupada = true;
  let fez = false;
  try { await f(() => { fez = true; }); } catch (e) { console.log(new Date().toISOString(), "[anima]", e.message); if (!fez) comum(); } finally {
    await desmonta();
    if (IsWindow(h)) semTransicao(h, false);
    ocupada = false;
  }
}

let adiantada = null;  // foto tirada quando o mouse chega na pílula: o clique já sai andando
async function adianta(h) {
  if (ocupada || adiantada?.h === h && Date.now() - adiantada.f.quando < 1200) return;
  try { adiantada = { h, f: await foto(h) }; } catch { adiantada = null; }
}
const fotoDe = async (h) => {
  const a = adiantada, r = {};
  adiantada = null;
  Atributo(h, 9, r, 16);
  return a?.h === h && Date.now() - a.f.quando < 1500 && a.f.em.x === r.l && a.f.em.y === r.t && a.f.em.w === r.r - r.l && a.f.em.h === r.b - r.t ? a.f : foto(h);
};
/** Põe a cápsula na foto, no lugar em que ela está na janela. */
function carimba(f, selo) {
  if (!selo) return f;
  const x0 = f.corte[0] + f.corte[2] - selo.w, y0 = f.corte[1];
  for (let y = 0; y < selo.a && y0 + y < f.a; y++) for (let x = 0; x < selo.w; x++) {
    const i = (y * selo.w + x) * 4, o = ((y0 + y) * f.w + x0 + x) * 4, fica = 1 - selo.px[i + 3] / 255;
    for (let c = 0; c < 3; c++) f.px[o + c] = selo.px[i + c] + f.px[o + c] * fica;
  }
  return f;
}
function praFrente(h) {
  // o Windows só deixa trazer pra frente quem "acabou de usar o teclado"; tecla que não faz nada, porque o Alt sozinho
  // abre o menu do programa e trava ele ali
  keybd_event(0xE8, 0, 0, 0);
  keybd_event(0xE8, 0, 2, 0);
  SetForegroundWindow(h);
}

const minimiza = (h, selo) => roda(h, () => ShowWindowAsync(h, 6), async (fez) => {
  const f = carimba(await fotoDe(h), selo), alvo = await monta(f, { praBarra: true });
  guardadas.set(h, f);
  if (guardadas.size > 6) guardadas.delete(guardadas.keys().next().value);
  semTransicao(h, true);
  fez();
  ShowWindowAsync(h, 6);
  barra.chama();  // a barra sobe pra receber
  setTimeout(barra.recebe, 330, h);
  await pede({ faz: "gota", alvo, ms: 460 });
});

const volta = (h) => {
  const comum = () => { ShowWindowAsync(h, 9); praFrente(h); }, f = guardadas.get(h);
  guardadas.delete(h);
  if (!f || !IsIconic(h)) return comum();
  return roda(h, comum, async (fez) => {
    const alvo = await monta(f, { mostra: false, praBarra: true });
    barra.recebe(h);
    await pede({ faz: "gota", alvo, ms: 420, volta: true });
    semTransicao(h, true);
    fez();
    comum();
    await depois(130);  // o programa se desenha por baixo da foto
    await pede({ faz: "some", ms: 110 });
  });
};

const fecha = (h, selo) => roda(h, () => PostMessageW(h, 0x0010, 0, 0), async (fez) => {
  await monta(carimba(await fotoDe(h), selo));
  semTransicao(h, true);
  fez();
  PostMessageW(h, 0x0010, 0, 0);  // WM_CLOSE: o programa ainda pode pedir pra salvar
  for (let i = 0; i < 80; i++) {
    if (!IsWindow(h) || !IsWindowVisible(h)) return pede({ faz: "borra", ms: 420 });
    if (!IsWindowEnabled(h)) return;  // abriu uma pergunta: a janela continua aí
    await depois(8);
  }
});

ipcMain.on("anima-feito", (_e, n) => espera.get(n)?.());
module.exports = { abrir, fechar, adianta, minimiza, volta, fecha };
