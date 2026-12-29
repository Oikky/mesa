// Animações das janelas: tira uma foto da janela, põe por cima dela numa folha transparente do tamanho da tela
// (web/desk/anima.html) e anima a foto enquanto a de verdade minimiza, maximiza ou fecha por baixo, sem a animação do
// Windows. A de abrir é na própria janela: um recorte que desce. Qualquer coisa que falhe ou demore cai no jeito comum.
const { BrowserWindow, ipcMain, screen } = require("electron");
const path = require("node:path");
const koffi = require("koffi");

const URL = "http://127.0.0.1:8070/desk/anima.html";
const u = koffi.load("user32.dll"), gdi = koffi.load("gdi32.dll"), dwm = koffi.load("dwmapi.dll");
const AR = koffi.struct("AnimaRect", { l: "int", t: "int", r: "int", b: "int" });
const BMI = koffi.struct("AnimaBmi", { size: "uint32", w: "int", h: "int", planos: "uint16", bits: "uint16", comp: "uint32", tam: "uint32", x: "int", y: "int", usa: "uint32", imp: "uint32", resto: "uint32" });
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ AnimaRect *)");
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()"), SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const IsWindow = u.func("bool IsWindow(intptr_t)"), IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)"), IsWindowEnabled = u.func("bool IsWindowEnabled(intptr_t)"), IsIconic = u.func("bool IsIconic(intptr_t)");
const ShowWindowAsync = u.func("bool ShowWindowAsync(intptr_t, int)"), PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint)"), SetWindowRgn = u.func("int SetWindowRgn(intptr_t, intptr_t, bool)");
const RedrawWindow = u.func("bool RedrawWindow(intptr_t, intptr_t, intptr_t, uint32)");
const PrintWindow = u.func("bool PrintWindow(intptr_t, intptr_t, uint32)"), GetDC = u.func("intptr_t GetDC(intptr_t)"), ReleaseDC = u.func("int ReleaseDC(intptr_t, intptr_t)");
const keybd_event = u.func("void keybd_event(uint8, uint8, uint32, uintptr_t)");
const CreateCompatibleDC = gdi.func("intptr_t CreateCompatibleDC(intptr_t)"), CreateCompatibleBitmap = gdi.func("intptr_t CreateCompatibleBitmap(intptr_t, int, int)"), SelectObject = gdi.func("intptr_t SelectObject(intptr_t, intptr_t)");
const DeleteObject = gdi.func("bool DeleteObject(intptr_t)"), DeleteDC = gdi.func("bool DeleteDC(intptr_t)"), CreateRectRgn = gdi.func("intptr_t CreateRectRgn(int, int, int, int)");
const GetDIBits = gdi.func("int GetDIBits(intptr_t, intptr_t, uint32, uint32, _Out_ uint8_t *, _Inout_ AnimaBmi *, uint32)");
const Atributo = dwm.func("int DwmGetWindowAttribute(intptr_t, uint32, _Out_ AnimaRect *, uint32)"), Marca = dwm.func("int DwmSetWindowAttribute(intptr_t, uint32, _In_ uint32 *, uint32)");
const DwmFlush = dwm.func("int DwmFlush()");

const depois = (ms) => new Promise((ok) => setTimeout(ok, ms));
const quadro = () => new Promise((ok) => DwmFlush.async(ok));  // o próximo quadro do Windows
const repinta = (h) => RedrawWindow.async(h, 0, 0, 0x0485, () => {});  // tudo, com a borda e os filhos, sem esperar
const semTransicao = (h, sim) => Marca(h, 3, [sim ? 1 : 0], 4);  // DWMWA_TRANSITIONS_FORCEDISABLED

let win = null, folha = 0, pronta = false, ocupada = false, numero = 0, tamanho = "";
const espera = new Map();   // número do pedido -> quem espera a página
const guardadas = new Map();  // janela minimizada -> a foto dela, pra voltar da barra

function abrir() {
  if (win && !win.isDestroyed()) return;
  pronta = false;
  win = new BrowserWindow({
    show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false, backgroundColor: "#00000000", ...screen.getPrimaryDisplay().bounds,
    webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "sobre", preload: path.join(__dirname, "anima-preload.cjs") },
  });
  folha = Number(win.getNativeWindowHandle().readBigInt64LE());
  win.setMinimumSize(1, 1);
  win.setAlwaysOnTop(true);
  win.setIgnoreMouseEvents(true);
  win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL), 500); });
  win.webContents.on("did-start-loading", () => { pronta = false; });
  win.loadURL(URL);
  tamanho = "";
  // sempre "à mostra", só que fora das telas: escondida e de volta, a janela transparente aparecia branca
  guarda();
  win.showInactive();
}
function fechar() {
  if (win && !win.isDestroyed()) win.destroy();
  win = null;
  pronta = false;
  guardadas.clear();
}
const guarda = () => SetWindowPos(folha, 0, -32000, -32000, 0, 0, 0x0015);

/** Manda pra página e espera ela dizer que fez; mais que `ms`, desiste. */
function pede(d, ms = 900) {
  const n = ++numero;
  return new Promise((ok, erro) => {
    const t = setTimeout(() => { espera.delete(n); erro(new Error(`a página não respondeu (${d.faz})`)); }, ms);
    espera.set(n, () => { clearTimeout(t); espera.delete(n); ok(); });
    win.webContents.send("anima", { ...d, n });
  });
}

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
    return { px, w, a, corte: [e.l - r.l, e.t - r.t, e.r - e.l, e.b - e.t], em: { x: e.l, y: e.t, w: e.r - e.l, h: e.b - e.t }, quando: Date.now() };
  } finally {
    DeleteDC(dc);
    DeleteObject(bmp);
    ReleaseDC(0, tela);
  }
}

/** A folha em cima da tela onde está `em`, com a foto no lugar certo (ou guardada, sem aparecer). */
async function monta(f, mostra = true) {
  const d = screen.getDisplayMatching(screen.screenToDipRect(null, { x: f.em.x, y: f.em.y, width: f.em.w, height: f.em.h })), t = screen.dipToScreenRect(null, d.bounds);
  const k = d.scaleFactor, novo = `${t.width}x${t.height}`;
  if (novo !== tamanho) { tamanho = novo; SetWindowPos(folha, 0, 0, 0, t.width, t.height, 0x0016); }
  const de = { ...f.em, x: f.em.x - t.x, y: f.em.y - t.y };
  await pede({ faz: "foto", px: f.px, w: f.w, a: f.a, corte: f.corte, de, tela: [t.width, t.height], k, mostra });
  SetWindowPos(folha, -1, t.x, t.y, 0, 0, 0x0011);
  await quadro();
  const util = screen.dipToScreenRect(null, d.workArea);
  return { de, k, principal: d.id === screen.getPrimaryDisplay().id, cheia: { x: util.x - t.x, y: util.y - t.y, w: util.width, h: util.height }, alvo: [t.width / 2, t.height - 34 * k] };
}
async function desmonta() {
  try { await pede({ faz: "limpa" }, 300); } catch { /* a página caiu: some do mesmo jeito */ }
  guarda();
}

/** Uma por vez; se der errado, `comum` faz sem animação. */
async function roda(h, comum, f) {
  if (ocupada || !pronta || !win || win.isDestroyed()) return comum();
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
function praFrente(h) {
  // o Windows só deixa trazer pra frente quem "acabou de usar o teclado"; tecla que não faz nada, porque o Alt sozinho
  // abre o menu do programa e trava ele ali
  keybd_event(0xE8, 0, 0, 0);
  keybd_event(0xE8, 0, 2, 0);
  SetForegroundWindow(h);
}

const minimiza = (h) => roda(h, () => ShowWindowAsync(h, 6), async (fez) => {
  const f = await fotoDe(h), m = await monta(f);
  guardadas.set(h, f);
  if (guardadas.size > 6) guardadas.delete(guardadas.keys().next().value);
  semTransicao(h, true);
  fez();
  ShowWindowAsync(h, 6);
  if (m.principal) ipcMain.emit("barra-chamar");  // a barra sobe pra receber
  await pede({ faz: "gota", alvo: m.alvo, ms: 460 });
});

const volta = (h) => {
  const comum = () => { ShowWindowAsync(h, 9); praFrente(h); }, f = guardadas.get(h);
  guardadas.delete(h);
  if (!f || !IsIconic(h)) return comum();
  return roda(h, comum, async (fez) => {
    const m = await monta(f, false);
    await pede({ faz: "gota", alvo: m.alvo, ms: 420, volta: true });
    semTransicao(h, true);
    fez();
    comum();
    await depois(130);  // o programa se desenha por baixo da foto
    await pede({ faz: "some", ms: 110 });
  });
};

const maximiza = (h) => roda(h, () => ShowWindowAsync(h, 3), async (fez) => {
  const m = await monta(await fotoDe(h));
  await pede({ faz: "estica", pra: m.cheia, ms: 440 });
  semTransicao(h, true);
  fez();
  ShowWindowAsync(h, 3);
  await depois(40);
  repinta(h);
  await depois(110);
  await pede({ faz: "some", ms: 130 });
});

const fecha = (h) => roda(h, () => PostMessageW(h, 0x0010, 0, 0), async (fez) => {
  await monta(await fotoDe(h));
  semTransicao(h, true);
  fez();
  PostMessageW(h, 0x0010, 0, 0);  // WM_CLOSE: o programa ainda pode pedir pra salvar
  for (let i = 0; i < 80; i++) {
    if (!IsWindow(h) || !IsWindowVisible(h)) return pede({ faz: "borra", ms: 420 });
    if (!IsWindowEnabled(h)) return;  // abriu uma pergunta: a janela continua aí
    await depois(8);
  }
});

/** Janela nova: aparece de cima pra baixo, saindo da pílula. O recorte sai no fim, dê o que der. */
async function desenrola(h) {
  if (ocupada) return;
  ocupada = true;
  const r = {}, corta = (reg) => new Promise((ok) => SetWindowRgn.async(h, reg, true, ok));
  GetWindowRect(h, r);
  const w = r.r - r.l, a = r.b - r.t, t0 = Date.now();
  try {
    for (;;) {
      const t = Math.min(1, (Date.now() - t0) / 340);
      if (t === 1 || !IsWindow(h)) break;
      // ocupada demais abrindo: não espera por ela
      if (await Promise.race([corta(CreateRectRgn(0, 0, w, Math.round(a * (1 - (1 - t) ** 3)))), depois(120).then(() => "tarde")]) === "tarde") break;
      await quadro();
    }
  } finally {
    // sem o recorte, e mandando se pintar inteira: programa mais velho deixava em branco o que o recorte escondeu
    SetWindowRgn.async(h, 0, true, () => repinta(h));
    ocupada = false;
  }
}

ipcMain.on("anima-pronta", () => { pronta = true; });
ipcMain.on("anima-feito", (_e, n) => espera.get(n)?.());
module.exports = { abrir, fechar, adianta, minimiza, volta, maximiza, fecha, desenrola, repinta, ocupada: () => ocupada, folha: () => folha, frente: GetForegroundWindow };
