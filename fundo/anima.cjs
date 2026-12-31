// Animações das janelas: tira uma foto da janela, põe por cima dela numa folha transparente do tamanho da tela
// (web/desk/anima.html) e anima a foto enquanto a de verdade minimiza ou fecha por baixo, sem a animação do Windows.
// Cada janela tem o seu voo: várias andam juntas, e pedir o contrário no meio faz a foto voltar de onde está.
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
const GetDpiForWindow = u.func("uint32 GetDpiForWindow(intptr_t)"), MonitorFromWindow = u.func("intptr_t MonitorFromWindow(intptr_t, uint32)"), GetDpiForMonitor = koffi.load("shcore.dll").func("int GetDpiForMonitor(intptr_t, int, _Out_ uint32 *, _Out_ uint32 *)");
const DwmFlush = dwm.func("int DwmFlush()");

const depois = (ms) => new Promise((ok) => setTimeout(ok, ms));
const quadro = () => new Promise((ok) => DwmFlush.async(ok));  // o próximo quadro do Windows
const semTransicao = (h, sim) => Marca(h, 3, [sim ? 1 : 0], 4);  // DWMWA_TRANSITIONS_FORCEDISABLED

// uma folha por monitor: a da principal, onde fica a barra, e as dos lados (a janela sai por uma e chega pela outra)
const folhas = {};  // nome -> { win, h, pronta, tamanho, usos }
let numero = 0;
const espera = new Map();   // número do pedido -> quem espera a página
const guardadas = new Map();  // janela minimizada -> a foto dela, pra voltar da barra
const voos = new Map();  // janela -> o voo em que ela está agora

/** Os monitores e o nome da folha de cada um. */
function telas() {
  const p = screen.getPrimaryDisplay();
  return [["principal", p], ...screen.getAllDisplays().filter((d) => d.id !== p.id).map((d, i) => [`lado${i}`, d])];
}
function abrir() {
  for (const [nome] of telas()) {
    if (folhas[nome] && !folhas[nome].win.isDestroyed()) continue;
    const win = new BrowserWindow({
      show: false, frame: false, transparent: true, focusable: false, skipTaskbar: true, resizable: false, hasShadow: false, backgroundColor: "#00000000", ...screen.getPrimaryDisplay().bounds,
      webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "sobre", preload: path.join(__dirname, "anima-preload.cjs") },
    });
    const f = folhas[nome] = { win, h: Number(win.getNativeWindowHandle().readBigInt64LE()), pronta: false, tamanho: "", usos: 0 }, url = `${URL}?folha=${nome}`;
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

/** Manda pras folhas e espera elas dizerem que fizeram; mais que `ms`, desiste. */
const pede = (quais, d, ms = d.faz === "foto" ? 1200 : 3000) => Promise.all([...quais].map((f) => new Promise((ok, erro) => {
  const n = ++numero, t = setTimeout(() => {
    espera.delete(n);
    if (d.faz !== "limpa" && f.pronta && !f.win.isDestroyed()) { f.pronta = false; f.win.webContents.reload(); }  // travou: a próxima já pega ela nova
    erro(new Error(`a página não respondeu (${d.faz})`));
  }, ms);
  espera.set(n, () => { clearTimeout(t); espera.delete(n); ok(); });
  if (f.win.isDestroyed()) return;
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
    // programa que não conhece a escala do monitor se fotografa no tamanho dele, e o Windows é que estica na tela
    const x = [96], y = [96];
    GetDpiForMonitor(MonitorFromWindow(h, 2), 0, x, y);
    const k = Math.min(1, GetDpiForWindow(h) / x[0]);
    return { h, px, w, a, corte: [e.l - r.l, e.t - r.t, e.r - e.l, e.b - e.t].map((v) => v * k), em: { x: e.l, y: e.t, w: e.r - e.l, h: e.b - e.t }, quando: Date.now() };
  } finally {
    DeleteDC(dc);
    DeleteObject(bmp);
    ReleaseDC(0, tela);
  }
}

/** O ícone do programa na barra (sem barra, o pé da tela principal). */
function noIcone(h) {
  const i = barra.onde(h), t = screen.dipToScreenRect(null, screen.getPrimaryDisplay().bounds);
  return i ? [i.x, i.y] : [t.x + t.width / 2, t.y + t.height - 34];
}
/** As folhas em cima das telas onde estão as janelas do voo, com as fotos no lugar certo (ou guardadas, sem aparecer). Indo
 *  pra barra (`praBarra`) a partir de um monitor do lado, a da tela principal também. */
async function monta(v, { mostra = true, praBarra = false } = {}) {
  const lista = telas(), pedidos = [], novas = [];
  v.folhas = new Set();
  v.fotos.forEach((f, i) => {
    const d = screen.getDisplayMatching(screen.screenToDipRect(null, { x: f.em.x, y: f.em.y, width: f.em.w, height: f.em.h })), alvo = noIcone(f.h);
    for (const [nome, tela] of lista) {
      if (tela.id !== d.id && !(praBarra && nome === "principal")) continue;
      const g = folhas[nome];
      if (!g?.pronta) throw new Error("a folha ainda não abriu");
      if (!v.folhas.has(g)) {
        v.folhas.add(g);
        g.usos++;
        const t = screen.dipToScreenRect(null, tela.bounds), novo = `${t.width}x${t.height}`;
        if (g.usos === 1) {
          if (novo !== g.tamanho) { g.tamanho = novo; SetWindowPos(g.h, 0, 0, 0, t.width, t.height, 0x0016); }
          g.vista = { tela: [t.x, t.y, t.width, t.height], k: tela.scaleFactor };
          novas.push(g);
        }
      }
      pedidos.push(pede([g], { faz: "foto", id: v.id, i, n_: v.fotos.length, px: f.px, w: f.w, a: f.a, corte: f.corte, de: f.em, alvo, daqui: v.daqui, mostra }));
    }
  });
  await Promise.all(pedidos);
  for (const g of novas) SetWindowPos(g.h, !v.daqui && barra.janela() || -1, g.vista.tela[0], g.vista.tela[1], 0, 0, 0x0011);  // logo atrás da barra: a janela entra por trás do ícone (vinda da fila, por cima dela)
  await quadro();
}
async function desmonta(v) {
  try { await pede(v.folhas ?? [], { faz: "limpa", id: v.id }, 300); } catch { /* a página caiu: some do mesmo jeito */ }
  for (const g of v.folhas ?? []) if (!--g.usos && !g.win.isDestroyed()) guarda(g);
}

/** Leva um voo até onde ele deve chegar: `pra` 1 é a barra, 0 é o lugar da janela. Pode mudar no meio (`vira`): a foto volta de
 *  onde está, e a janela de verdade só muda por baixo dela. `some()` e `volta()` mexem na de verdade. */
async function voa(v) {
  let aberta = v.pra === 1, pulo = 0;
  v.id = ++numero;
  v.hs.forEach((h) => voos.set(h, v));
  const comum = () => {
    if (v.pra === 1 && aberta) v.some();
    if (v.pra === 0 && !aberta) v.volta();
    aberta = v.pra === 0;
  };
  try {
    if (v.prepara) await v.prepara();
    await monta(v, { mostra: aberta, praBarra: true });
    if (!aberta && !v.daqui) v.fotos.forEach((f) => barra.recebe(f.h));
    v.montou?.();
    for (;;) {
      const { pra } = v, virou = new Promise((ok) => { v.virou = ok; });
      const desviou = (p) => Promise.race([Promise.resolve(p).then(() => false), virou.then(() => true)]);
      clearTimeout(pulo);
      if (pra === 1) {
        if (aberta) { v.hs.forEach((h) => semTransicao(h, true)); comum(); }
        barra.chama();  // a barra sobe pra receber
        pulo = setTimeout(() => v.fotos.forEach((f) => barra.recebe(f.h)), 330);
        if (await desviou(pede(v.folhas, { faz: "gota", id: v.id, pra, ms: 460 }))) continue;
        break;
      }
      if (await desviou(pede(v.folhas, { faz: "gota", id: v.id, pra, ms: 420 }))) continue;
      if (!aberta) { v.hs.forEach((h) => semTransicao(h, true)); comum(); }
      if (await desviou(v.chegou ? v.chegou() : depois(130))) continue;  // o programa se desenha por baixo da foto
      if (await desviou(pede(v.folhas, { faz: "some", id: v.id, ms: 110 }))) continue;
      break;
    }
  } catch (e) {
    console.log(new Date().toISOString(), "[anima]", e.message);
    v.montou?.();
    comum();
  }
  // pousou: daqui em diante um clique começa outro voo, sem esperar a folha limpar
  clearTimeout(pulo);
  v.hs.forEach((h) => voos.delete(h));
  v.acabou?.();
  await desmonta(v);
  v.hs.forEach((h) => { if (IsWindow(h) && !voos.has(h)) semTransicao(h, false); });
}
/** Muda o rumo do voo `v`. */
function vira(v, pra) {
  if (v.pra === pra) return;
  v.pra = pra;
  v.virou?.();
}
/** A janela já está voando? Sozinha, só muda o rumo; num grupo ou fechando, faz `f` quando acabar. */
function emVoo(h, pra, f) {
  const v = voos.get(h);
  if (!v) return false;
  if (v.hs.length === 1 && !v.fechando && !v.daqui) vira(v, pra ?? 1 - v.pra);
  else if (!v.fechando) { const antes = v.acabou; v.acabou = () => { antes?.(); f(); }; }
  return true;
}

let adiantada = null;  // foto tirada quando o mouse chega na pílula: o clique já sai andando
async function adianta(h) {
  if (voos.has(h) || adiantada?.h === h && Date.now() - adiantada.f.quando < 1200) return;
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
  const k = f.corte[2] / f.em.w, w = Math.floor(selo.w * k), x0 = Math.round(f.corte[0] + f.corte[2]) - w, y0 = Math.round(f.corte[1]);
  for (let y = 0; y < Math.floor(selo.a * k) && y0 + y < f.a; y++) for (let x = 0; x < w; x++) {
    const i = (Math.floor(y / k) * selo.w + Math.floor(x / k)) * 4, o = ((y0 + y) * f.w + x0 + x) * 4, fica = 1 - selo.px[i + 3] / 255;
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

const FOTOS = 10;  // de janelas minimizadas (uma de tela cheia tem 8 MB)
function lembra(f) {
  guardadas.delete(f.h);
  guardadas.set(f.h, f);
  if (guardadas.size > FOTOS) guardadas.delete(guardadas.keys().next().value);
}
const uma = (h, pra) => ({ hs: [h], pra, some: () => ShowWindowAsync(h, 6), volta: () => { ShowWindowAsync(h, 9); praFrente(h); } });

function minimiza(h, selo) {
  if (emVoo(h, 1, () => minimiza(h))) return;
  const v = uma(h, 1);
  v.prepara = async () => { v.fotos = [carimba(await fotoDe(h), selo)]; lembra(v.fotos[0]); };
  return voa(v);
}
/** `daqui`: em vez de sair do ícone, a foto sai deste lugar (a fila do Alt+Tab), em linha reta; `montou` roda quando ela já está
 *  na tela, ou quando não vai ter foto. */
function volta(h, daqui, montou) {
  if (emVoo(h, 0, () => volta(h))) return montou?.();
  const v = uma(h, 0), f = guardadas.get(h);
  if (!f || !IsIconic(h)) { montou?.(); return v.volta(); }
  if (daqui) {  // na proporção da foto, no meio do lugar
    const k = Math.min(daqui.w / f.em.w, daqui.h / f.em.h), w = f.em.w * k, a = f.em.h * k;
    daqui = { x: daqui.x + (daqui.w - w) / 2, y: daqui.y + (daqui.h - a) / 2, w, h: a };
  }
  Object.assign(v, { fotos: [f], daqui, montou });
  return voa(v);
}
/** Clicaram no ícone dela na barra: no meio do voo, dá meia-volta. Diz se era o caso. */
const alterna = (h) => emVoo(h, null, () => (IsIconic(h) ? volta(h) : minimiza(h)));

async function fecha(h, selo) {
  if (emVoo(h, 0, () => fecha(h))) return;
  const v = { id: ++numero, hs: [h], fechando: true }, manda = () => PostMessageW(h, 0x0010, 0, 0);  // WM_CLOSE: o programa ainda pode pedir pra salvar
  let mandou = false;
  voos.set(h, v);
  try {
    v.fotos = [carimba(await fotoDe(h), selo)];
    await monta(v);
    semTransicao(h, true);
    mandou = true;
    manda();
    for (let i = 0; i < 80; i++) {
      if (!IsWindow(h) || !IsWindowVisible(h)) { await pede(v.folhas, { faz: "borra", id: v.id, ms: 420 }); break; }
      if (!IsWindowEnabled(h)) break;  // abriu uma pergunta: a janela continua aí
      await depois(8);
    }
  } catch (e) {
    console.log(new Date().toISOString(), "[anima]", e.message);
    if (!mandou) manda();
  } finally {
    await desmonta(v);
    if (IsWindow(h)) semTransicao(h, false);
    voos.delete(h);
  }
}

// ---------------- todas de uma vez: Win+D, Win+M, Win+Shift+M e Win+Home ----------------
// Quem esconde e devolve as janelas é o próprio Windows (as ordens do menu da barra dele), por baixo das fotos: ele guarda a
// ordem delas e leva junto as que a gente não alcança. No Win+Home (todas menos a da frente) somos nós.
const ORDEM = { area: [407, 407], min: [419, 416] };
let grupo = null, ultimo = null;  // o voo de agora; o que foi escondido por último, pra trazer de volta
/** `hs`: as janelas abertas, a da frente primeiro; `ve`: as que aparecem; `selos()`: a cápsula de cada uma; `fica`: a que não sai. */
async function todas(a, { hs, ve, fica }, selos) {
  if (a === "so") [hs, ve] = [hs, ve].map((l) => l.filter((h) => h !== fica));
  if (grupo) return vira(grupo, a === "min" ? 1 : a === "desfaz" ? 0 : 1 - grupo.pra);
  const trazer = a === "desfaz" || a !== "min" && !hs.length, q = trazer ? ultimo : { a, hs, fica };
  const manda = (n) => PostMessageW(barra.doWindows(), 0x0111, n, 0);
  if (!q || a === "so" && q.a !== "so") { if (a !== "so") manda(ORDEM[a]?.[0] ?? 416); return; }
  const so = q.a === "so", v = {
    hs: q.hs.filter((h) => IsWindow(h) && !voos.has(h)), pra: trazer ? 0 : 1, acabou: () => { grupo = null; },
    some: () => (so ? v.hs.forEach((h) => ShowWindowAsync(h, 6)) : manda(ORDEM[q.a][0])),
    volta: () => { if (so) [...v.hs].reverse().forEach((h) => ShowWindowAsync(h, 9)); else manda(ORDEM[q.a][1]); },
    // o Windows devolve uma por uma: a foto só sai quando a última chegou, e a que estava na frente volta pra frente
    chegou: async () => {
      for (let i = 0; i < 40 && v.hs.some((h) => IsWindow(h) && IsIconic(h)); i++) await depois(15);
      if (v.pra === 0 && IsWindow(q.fica) && !IsIconic(q.fica)) praFrente(q.fica);
      await depois(130);
    },
  };
  // de trás pra frente: a da frente fica por cima no desenho
  if (trazer) v.fotos = [...v.hs].reverse().map((h) => guardadas.get(h)).filter((f) => f && IsIconic(f.h));
  else v.prepara = async () => {
    const [s, ...fs] = await Promise.all([selos(), ...ve.filter((h) => v.hs.includes(h)).reverse().map((h) => foto(h).catch(() => null))]);
    v.fotos = fs.filter(Boolean).map((f) => carimba(f, s.get(f.h)));
    v.fotos.forEach(lembra);
  };
  ultimo = q;
  if (!v.hs.length || trazer && !v.fotos.length) return trazer ? v.volta() : v.some();
  grupo = v;
  return voa(v);
}

ipcMain.on("anima-feito", (_e, n) => espera.get(n)?.());
module.exports = { abrir, fechar, adianta, minimiza, volta, alterna, fecha, todas };
