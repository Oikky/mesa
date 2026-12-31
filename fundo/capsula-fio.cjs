// A cápsula de cada janela, numa thread só dela: janelinhas do próprio Windows (sem página), uma em cima dos botões de cada
// programa. Fica à parte do app porque andar colada na janela não pode esperar por mais nada: o aviso do Windows de que ela
// andou chega meio milésimo depois, então enquanto anda isto aqui olha sem parar (só durante o arrasto) e vai atrás.
// Também cresce e encolhe a janela no botão do meio, com ela ao vivo e em tamanho real, sem esticar o conteúdo.
const { parentPort, receiveMessageOnPort, workerData } = require("node:worker_threads");
const koffi = require("koffi");
const { desenha, enxerga } = require("./pilula.cjs");

const u = koffi.load("user32.dll"), gdi = koffi.load("gdi32.dll"), k32 = koffi.load("kernel32.dll"), dwm = koffi.load("dwmapi.dll");
const R = koffi.struct("FioRect", { l: "int", t: "int", r: "int", b: "int" });
const P = koffi.struct("FioPonto", { x: "int", y: "int" });
const S = koffi.struct("FioTam", { cx: "int", cy: "int" });
const MISTURA = koffi.struct("FioMistura", { op: "uint8", marcas: "uint8", alfa: "uint8", formato: "uint8" });
const MSG = koffi.struct("FioMsg", { h: "intptr_t", m: "uint32", w: "uintptr_t", l: "intptr_t", hora: "uint32", p: P, extra: "uint32" });
const MONITOR = koffi.struct("FioMonitor", { tam: "uint32", tela: R, livre: R, marcas: "uint32" });
const SAIDA = koffi.struct("FioSaida", { tam: "uint32", marcas: "uint32", h: "intptr_t", tempo: "uint32" });
const BMI = koffi.struct("FioBmi", { tam: "uint32", w: "int", h: "int", planos: "uint16", bits: "uint16", comp: "uint32", img: "uint32", x: "int", y: "int", usa: "uint32", imp: "uint32", resto: "uint32" });
const CLASSE = koffi.struct("FioClasse", { style: "uint32", proc: "void *", a: "int", b: "int", inst: "intptr_t", icone: "intptr_t", cursor: "intptr_t", fundo: "intptr_t", menu: "void *", nome: "str16" });
koffi.pack("FioMini", { dwFlags: "uint32", rcDestination: R, rcSource: R, opacity: "uint8", fVisible: "int", fSourceClientAreaOnly: "int" });  // o DWM empacota de 1 em 1 byte
const AVISO = koffi.proto("void __stdcall FioAviso(intptr_t, uint32, intptr_t, int32, int32, uint32, uint32)");

const RegisterClassW = u.func("uint16 RegisterClassW(FioClasse *)");
const CreateWindowExW = u.func("intptr_t CreateWindowExW(uint32, str16, str16, uint32, int, int, int, int, intptr_t, intptr_t, intptr_t, intptr_t)");
const DestroyWindow = u.func("bool DestroyWindow(intptr_t)");
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ FioRect *)");
const ClientToScreen = u.func("bool ClientToScreen(intptr_t, _Inout_ FioPonto *)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint32)");
const ShowWindow = u.func("bool ShowWindow(intptr_t, int)"), ShowWindowAsync = u.func("bool ShowWindowAsync(intptr_t, int)");
const GetWindow = u.func("intptr_t GetWindow(intptr_t, uint32)"), GetTopWindow = u.func("intptr_t GetTopWindow(intptr_t)"), FindWindowExW = u.func("intptr_t FindWindowExW(intptr_t, intptr_t, str16, str16)");
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()"), SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)"), GetLastActivePopup = u.func("intptr_t GetLastActivePopup(intptr_t)");
const IsWindow = u.func("bool IsWindow(intptr_t)"), IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)"), IsIconic = u.func("bool IsIconic(intptr_t)"), IsZoomed = u.func("bool IsZoomed(intptr_t)");
let encaixada = () => false;  // no canto ou na metade da tela
try { encaixada = u.func("IsWindowArranged", "bool", ["intptr_t"]); } catch { /* Windows mais velho */ }
const IsWindowEnabled = u.func("bool IsWindowEnabled(intptr_t)"), IsHungAppWindow = u.func("bool IsHungAppWindow(intptr_t)");
const GetWindowLongPtrW = u.func("intptr_t GetWindowLongPtrW(intptr_t, int)"), GetClassNameW = u.func("int GetClassNameW(intptr_t, _Out_ uint8_t *, int)");
const GetWindowThreadProcessId = u.func("uint32 GetWindowThreadProcessId(intptr_t, _Out_ uint32 *)");
const PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)"), Pergunta = u.func("intptr_t SendMessageTimeoutW(intptr_t, uint32, uintptr_t, intptr_t, uint32, uint32, _Out_ uintptr_t *)");
const MonitorFromWindow = u.func("intptr_t MonitorFromWindow(intptr_t, uint32)"), GetMonitorInfoW = u.func("bool GetMonitorInfoW(intptr_t, _Inout_ FioMonitor *)");
const GetDpiForMonitor = koffi.load("shcore.dll").func("int GetDpiForMonitor(intptr_t, int, _Out_ uint32 *, _Out_ uint32 *)");
const GetDC = u.func("intptr_t GetDC(intptr_t)"), ReleaseDC = u.func("int ReleaseDC(intptr_t, intptr_t)");
const UpdateLayeredWindow = u.func("bool UpdateLayeredWindow(intptr_t, intptr_t, FioPonto *, FioTam *, intptr_t, FioPonto *, uint32, FioMistura *, uint32)");
const PrintWindow = u.func("bool PrintWindow(intptr_t, intptr_t, uint32)");
const AttachThreadInput = u.func("bool AttachThreadInput(uint32, uint32, bool)"), GetKeyboardState = u.func("bool GetKeyboardState(_Out_ uint8_t *)"), SetKeyboardState = u.func("bool SetKeyboardState(uint8_t *)"), SetCapture = u.func("intptr_t SetCapture(intptr_t)"), ReleaseCapture = u.func("bool ReleaseCapture()"), GetCursorPos = u.func("bool GetCursorPos(_Out_ FioPonto *)"), GetAsyncKeyState = u.func("int16 GetAsyncKeyState(int)"), TrackMouseEvent = u.func("bool TrackMouseEvent(_Inout_ FioSaida *)");
const SystemParametersInfoW = u.func("bool SystemParametersInfoW(uint32, uint32, _Out_ int *, uint32)");
const SetWinEventHook = u.func("intptr_t SetWinEventHook(uint32, uint32, intptr_t, FioAviso *, uint32, uint32, uint32)"), UnhookWinEvent = u.func("bool UnhookWinEvent(intptr_t)");
const MsgWait = u.func("uint32 MsgWaitForMultipleObjectsEx(uint32, void *, uint32, uint32, uint32)"), PeekMessageW = u.func("bool PeekMessageW(_Out_ FioMsg *, intptr_t, uint32, uint32, uint32)"), DispatchMessageW = u.func("intptr_t DispatchMessageW(FioMsg *)");
const CreateCompatibleDC = gdi.func("intptr_t CreateCompatibleDC(intptr_t)"), DeleteDC = gdi.func("bool DeleteDC(intptr_t)"), SelectObject = gdi.func("intptr_t SelectObject(intptr_t, intptr_t)"), DeleteObject = gdi.func("bool DeleteObject(intptr_t)");
const CreateBitmap = gdi.func("intptr_t CreateBitmap(int, int, uint32, uint32, uint8_t *)"), CreateCompatibleBitmap = gdi.func("intptr_t CreateCompatibleBitmap(intptr_t, int, int)");
const BitBlt = gdi.func("bool BitBlt(intptr_t, int, int, int, int, intptr_t, int, int, uint32)");
const GetDIBits = gdi.func("int GetDIBits(intptr_t, intptr_t, uint32, uint32, _Out_ uint8_t *, _Inout_ FioBmi *, uint32)");
const Atributo = dwm.func("int DwmGetWindowAttribute(intptr_t, uint32, _Out_ FioRect *, uint32)"), Numero = dwm.func("DwmGetWindowAttribute", "int", ["intptr_t", "uint32", koffi.out(koffi.pointer("uint32")), "uint32"]);
const Marca = dwm.func("int DwmSetWindowAttribute(intptr_t, uint32, _In_ uint32 *, uint32)"), DwmFlush = dwm.func("int DwmFlush()");
const Registrar = dwm.func("int DwmRegisterThumbnail(intptr_t, intptr_t, _Out_ intptr_t *)"), Soltar = dwm.func("int DwmUnregisterThumbnail(intptr_t)"), Atualizar = dwm.func("int DwmUpdateThumbnailProperties(intptr_t, FioMini *)");
k32.func("bool SetThreadPriority(intptr_t, int)")(k32.func("intptr_t GetCurrentThread()")(), 2);  // na frente das outras: atrasada, ela treme em cima da janela

const OpenProcess = k32.func("intptr_t OpenProcess(uint32, bool, uint32)"), CloseHandle = k32.func("bool CloseHandle(intptr_t)"), QueryName = k32.func("bool QueryFullProcessImageNameW(intptr_t, uint32, _Out_ uint8_t *, _Inout_ uint32 *)");
const adv = koffi.load("advapi32.dll"), OpenProcessToken = adv.func("bool OpenProcessToken(intptr_t, uint32, _Out_ intptr_t *)"), GetTokenInformation = adv.func("bool GetTokenInformation(intptr_t, int, _Out_ uint32 *, uint32, _Out_ uint32 *)");
const EU = k32.func("uint32 GetCurrentThreadId()")(), { para } = workerData, inst = Number(k32.func("intptr_t GetModuleHandleW(str16)")(null));
// DefWindowProc direto como procedimento: nenhuma chamada do Windows volta pro JavaScript no meio de um movimento
const proc = k32.func("void *GetProcAddress(intptr_t, str)")(k32.func("intptr_t GetModuleHandleW(str16)")("user32.dll"), "DefWindowProcW");
RegisterClassW({ style: 0, proc, a: 0, b: 0, inst, icone: 0, cursor: Number(u.func("intptr_t LoadCursorW(intptr_t, intptr_t)")(0, 32512)), fundo: 0, menu: null, nome: "MesaCapsula" });
const nova = (extra = 0) => Number(CreateWindowExW(0x08000080 | extra, "MesaCapsula", "", 0x80000000, 0, 0, 1, 1, 0, 0, inst, 0));  // NOACTIVATE|TOOLWINDOW, POPUP

const SO_MOVE = 0x0415, SO_ORDEM = 0x0413;  // sem ativar nem perguntar: um só muda de lugar, o outro só de altura
const MINIMIZAVEL = 0x20000, MAXIMIZAVEL = 0x10000;
const FORA = new Set(["Progman", "WorkerW", "Shell_TrayWnd", "XamlExplorerHostIslandWindow", "Ghost"]);
const estilo = (h) => Number(GetWindowLongPtrW(h, -16));
const dono = (h) => { const p = [0]; GetWindowThreadProcessId(h, p); return p[0]; };
const classe = (h) => { const b = Buffer.alloc(256); return b.toString("utf16le", 0, GetClassNameW(h, b, 128) * 2); };
const visivel = (h) => { const e = {}; Atributo(h, 9, e, 16); return e; };  // sem a borda invisível
const numero = (h, qual) => { const n = [0]; Numero(h, qual, n, 4); return n[0]; };

/** O .exe dono da janela. */
function programa(h) {
  const p = OpenProcess(0x1000, false, dono(h)), nome = Buffer.alloc(1040), n = [520];
  const ok = p && QueryName(p, 0, nome, n);
  if (p) CloseHandle(p);
  return ok ? nome.toString("utf16le", 0, n[0] * 2) : "";
}
/** O processo roda como administrador (ou nem deixa perguntar)? */
function administrador(pid) {
  const p = OpenProcess(0x1000, false, pid), t = [0], sim = [1];
  const sabe = p && OpenProcessToken(p, 8, t) && GetTokenInformation(t[0], 20, sim, 4, [0]);  // TokenElevation
  for (const x of [p, t[0]]) if (x) CloseHandle(x);
  return !sabe || sim[0] !== 0;
}
const SOU = administrador(process.pid);

const memoria = new Map();  // programa e estado -> onde ficam os botões dele: a próxima janela já nasce com a cápsula certa

const jan = new Map();  // janela -> o que sei dela e da cápsula dela
const daPilula = new Map();  // cápsula -> idem
let frente = 0;

const temBarra = (h) => (estilo(h) & 0xC00000) === 0xC00000;
/** Janela de programa de verdade, com barra de título? (Em tela cheia o programa tira a barra: a cápsula sai junto.) */
function serve(h) {
  if (!IsWindowVisible(h) || IsIconic(h)) return false;
  if (!temBarra(h) || !(estilo(h) & (0x80000 | MINIMIZAVEL | MAXIMIZAVEL)) || Number(GetWindowLongPtrW(h, -20)) & 0x08000080) return false;
  return !numero(h, 14) && ![process.pid, process.ppid].includes(dono(h)) && !FORA.has(classe(h));  // 14: escondida noutra área de trabalho
}

const ponto = (x, y) => ((y & 0xffff) << 16) | (x & 0xffff);  // como as mensagens do Windows levam um lugar
/** O que a janela diz que tem neste ponto da tela (8 minimizar, 9 maximizar, 20 fechar). */
function tem(h, x, y) {
  const r = [0];
  return Pergunta(h, 0x0084, 0, ponto(x, y), 2, 25, r) ? Number(r[0]) : -1;
}

/** Onde ficam os botões dela: { alt, meio, x: distância do centro de cada um até a direita } em px. Sem botões, `x` vazio;
 *  null se não deu pra saber agora (ocupada, de administrador, ou andou no meio da medida). */
function mede(h, k) {
  const a = {}, d = {};
  if (GetAsyncKeyState(1) & 0x8000) return null;  // alguém pode estar puxando ela: cada pergunta espera o programa, e a cápsula parava no caminho
  GetWindowRect(h, a);
  const g = procura(h, k);
  GetWindowRect(h, d);
  return a.l === d.l && a.t === d.t && a.r === d.r && a.b === d.b ? g : null;
}
/** As medidas do Windows 11, com um botão só ou com os três. */
const padrao = (h, k) => ({ alt: 30 * k, meio: 15 * k, x: estilo(h) & (MINIMIZAVEL | MAXIMIZAVEL) ? [116 * k, 70 * k, 24 * k] : [24 * k] });
function procura(h, k) {
  const e = visivel(h), r = {}, y = e.t + Math.round(14 * k), faixa = { 8: [], 9: [], 20: [] }, chega = agora() + 30;
  if (IsHungAppWindow(h) || tem(h, e.l + 60, y) === -1) return null;
  for (let dx = 2; dx < 210 * k; dx += 2) {
    const v = tem(h, e.r - dx, y);
    if (v === -1 || agora() > chega) return null;
    if (faixa[v]) faixa[v].push(dx);
  }
  const { x: normal } = padrao(h, k), so = normal.length === 1;
  const meio = (f) => (f[0] + f[f.length - 1]) / 2, larga = faixa[20].length * 2;
  let alt = 0;
  if (larga) for (let q = 0; q < 64 * k; q++) if (tem(h, e.r - Math.round(meio(faixa[20])), e.t + q) === 20) alt = q + 1; else if (alt) break;
  Atributo(h, 5, r, 16);  // o lugar que o Windows reserva pros botões que ele mesmo desenha
  const doWindows = r.r - r.l > 20 * k;
  if (larga >= 40 * k || larga && !doWindows) return { alt, meio: alt / 2, x: so || !faixa[8].length ? [meio(faixa[20])] : [meio(faixa[8]), meio(faixa[9].length ? faixa[9] : faixa[20]), meio(faixa[20])] };
  if (doWindows) { alt ||= Math.round(30 * k); return { alt, meio: alt / 2, x: normal }; }
  // desenha os botões por conta própria e não conta pra ninguém (Discord): procura eles na foto do canto
  GetWindowRect(h, r);
  const w = Math.round(200 * k), a = Math.round(48 * k), W = r.r - r.l, x0 = e.r - r.l - w, y0 = e.t - r.t, tudo = x0 >= 0 && foto(W, y0 + a, (dc) => PrintWindow(h, dc, 2));
  if (!tudo) return null;
  const canto = Buffer.concat(Array.from({ length: a }, (_, i) => tudo.subarray(((y0 + i) * W + x0) * 4, ((y0 + i) * W + x0 + w) * 4)));
  const v = enxerga(canto, w, a, k);
  return v ? { alt: Math.round(v.y * 2), meio: v.y, x: v.x.map((q) => w - q), foto: true } : { x: [] };  // sem botões: sem cápsula
}

/** Os pontos (BGRA) do que `pinta(dc)` desenhar. */
function foto(w, a, pinta) {
  const tela = GetDC(0), dc = CreateCompatibleDC(tela), bmp = CreateCompatibleBitmap(tela, w, a), antes = SelectObject(dc, bmp), ok = pinta(dc), px = Buffer.allocUnsafe(w * a * 4);
  SelectObject(dc, antes);
  GetDIBits(dc, bmp, 0, a, px, { tam: 40, w, h: -a, planos: 1, bits: 32, comp: 0, img: 0, x: 0, y: 0, usa: 0, imp: 0, resto: 0 }, 0);
  DeleteDC(dc);
  DeleteObject(bmp);
  ReleaseDC(0, tela);
  return ok ? px : null;
}

function pinta(j) {
  const { g } = j, s = estilo(j.h), ics = g.x.length === 1 ? ["fecha"] : ["min", j.z ? "volta" : "max", "fecha"];
  const pode = [s & MINIMIZAVEL, s & MAXIMIZAVEL, 1].slice(-g.x.length);
  j.botoes = ics.map((ic, i) => ({ ic, x: j.w - g.x[i], v: j.v[i], pode: Boolean(pode[i]) }));
  j.px = desenha({ w: j.w, a: j.a, k: j.k, meio: g.meio, alto: j.alto, ponta: j.ponta, botoes: j.botoes, forte: j.forte });
  const tela = GetDC(0), dc = CreateCompatibleDC(tela), bmp = CreateBitmap(j.w, j.a, 1, 32, j.px), antes = SelectObject(dc, bmp);
  // o Windows guarda a imagem: mover depois não custa desenhar
  UpdateLayeredWindow(j.pilula, 0, null, { cx: j.w, cy: j.a }, dc, { x: 0, y: 0 }, 0, { op: 0, marcas: 0, alfa: Math.round(j.alfa * 255), formato: 1 }, 2);
  SelectObject(dc, antes);
  DeleteObject(bmp);
  DeleteDC(dc);
  ReleaseDC(0, tela);
}

const escala = (h) => { const x = [96], y = [96]; GetDpiForMonitor(MonitorFromWindow(h, 2), 0, x, y); return x[0] / 96; };

/** Confere tudo: escala do monitor, onde estão os botões e o tamanho da cápsula. */
function arruma(j, medir = false) {
  const { h } = j, z = IsZoomed(h), k = escala(h);
  j.mon = Number(MonitorFromWindow(h, 2));
  j.tela = area(h);
  if (k !== j.k) { j.k = k; j.medidas = {}; medir = true; }
  const mudou = z !== j.z || !j.g;
  j.z = z;
  if (medir || !j.medidas[z]) {
    const g = mede(h, k);
    if (g) j.medidas[z] = g; else if (j.rever.length < 4) j.rever.unshift(agora() + 200);
    if (g?.x.length) memoria.set(j.prog + z + k, g);
  }
  const g = j.medidas[z], e = visivel(h), r = {};
  if (!g?.x.length || e.r <= e.l) return some(j);
  GetWindowRect(h, r);
  Object.assign(j, { dr: r.r - e.r, dt: e.t - r.t, enc: encaixada(h), era: r });
  if (!z) j.sobra = e.l - r.l;  // a borda invisível dos lados
  // voltando do maximizado sem ninguém ter apertado nada nela (Win+seta): troca na hora, sem a mistura do Windows
  if (z !== j.seca && agora() - j.apertou > 1200) Marca(h, 3, [(j.seca = z) ? 1 : 0], 4);
  const alto = Math.round(Math.max(20 * k, Math.min(28 * k, g.alt - 4 * k)) / 2) * 2, ponta = Math.min(18 * k, g.x[g.x.length - 1] - k);
  const w = Math.round(g.x[0] + ponta + 3 * k), a = Math.round(Math.max(g.alt, g.meio + alto / 2 + 1));
  const chave = [w, a, alto, g.meio, ...g.x, z, estilo(h) & (MINIMIZAVEL | MAXIMIZAVEL)].join();
  if (chave !== j.chave) { Object.assign(j, { chave, g, w, a, alto, ponta, v: g.x.map((_, i) => j.v[i] ?? 0) }); if (!mudou) j.v.fill(0); pinta(j); }
  coloca(j);
  if (!j.posta) { j.posta = true; j.alfa = 0; pinta(j); anima.add(j); empilha(j); }
}

/** Atrás da janela: só lugar, o mais curto possível. */
function coloca(j) {
  GetWindowRect(j.h, r1);
  const x = r1.r - j.dr - j.w, y = r1.t + j.dt, { era } = j;
  if (mesmo(era, r1)) { era.l = r1.l; era.t = r1.t; era.r = r1.r; era.b = r1.b; j.espera = 0; }
  else if (!temBarra(j.h)) { some(j); return true; }  // foi pra tela cheia
  else if (movendo !== j.h) {
    // mudou de tamanho sem ninguém puxando a borda: pode ser um maximizar começando, e aí quem leva ela é a animação
    if (agora() - j.solta > 300) {
      j.espera ||= agora() + 25;
      if (agora() < j.espera) return true;
    }
    j.era = { ...r1 };
    j.espera = 0;
    j.solta = agora();
  }
  if (x === j.x && y === j.y) return false;
  j.x = x;
  j.y = y;
  SetWindowPos(j.pilula, 0, x, y, 0, 0, SO_MOVE);
  return true;
}
const r1 = {}, mesmo = (a, b) => a.r - a.l === b.r - b.l && a.b - a.t === b.b - b.t;

/** Logo acima da janela dela, embaixo de tudo que está na frente. */
function empilha(j) {
  if (!j.posta) return;
  const acima = Number(GetWindow(j.h, 3));
  if (acima !== j.pilula) SetWindowPos(j.pilula, acima || (Number(GetWindowLongPtrW(j.h, -20)) & 8 ? -1 : 0), 0, 0, 0, 0, SO_ORDEM);
  if (!IsWindowVisible(j.pilula)) ShowWindow(j.pilula, 8);  // sem ativar
}

function some(j) {
  if (!j.posta) return;
  j.posta = false;
  j.sobre = j.preso = -1;
  anima.delete(j);
  ShowWindow(j.pilula, 0);
}

/** A barra comum do Windows fica da cor da cápsula, com o nome em branco: quem pinta é o próprio Windows. True se mudou (pra devolver depois). */
function escurece(h, sim) {
  if (Marca(h, 35, [sim ? 0x0B0A0B : 0xFFFFFFFF], 4) === 0) {
    Marca(h, 36, [sim ? 0xFFFFFF : 0xFFFFFFFF], 4);
    return true;
  }
  // o Windows 10 não tem a cor da barra: usa a barra escura dele, que só repinta quando a janela acha que mudou de foco
  const era = [0], ativa = h === frente ? 1 : 0;
  if (sim && Numero(h, 20, era, 4) === 0 && era[0]) return false;  // o programa já pediu a escura
  Marca(h, 20, [sim ? 1 : 0], 4);
  PostMessageW(h, 0x86, 1 - ativa, 0);
  PostMessageW(h, 0x86, ativa, 0);
  return true;
}
function comum(h, k) {
  const r = {}, p = { x: 0, y: 0 };
  GetWindowRect(h, r);
  ClientToScreen(h, p);
  return p.y - r.t >= 22 * k && classe(h) !== "ApplicationFrameWindow";
}

/** Janela que apareceu, voltou ou mudou de jeito. */
function olha(h, nasceu = false) {
  let j = jan.get(h);
  if (!serve(h)) return j && (IsWindow(h) ? some(j) : larga(j));
  if (!j) {
    if (administrador(dono(h)) && !SOU) return;  // o Windows não deixa mandar nela: fica com os botões do programa
    const pid = [0], fio = GetWindowThreadProcessId(h, pid);
    j = { h, prog: programa(h), pilula: nova(0x80000), gancho: SetWinEventHook(0x800B, 0x800B, 0, andou, pid[0], fio, 0), medidas: {}, v: [], k: 0, era: {}, espera: 0, solta: 0, seca: false, apertou: -9999, alfa: 0, forte: h === frente ? 1 : .5, sobre: -1, preso: -1, x: NaN, y: NaN, rever: [150, 600, 2000].map((ms) => agora() + ms) };
    jan.set(h, j);
    daPilula.set(j.pilula, j);
    j.comum = comum(h, escala(h)) && escurece(h, true);
  }
  const abriu = nasceu && !j.posta && estilo(h) & MAXIMIZAVEL;
  if (abriu) {  // abrindo ele demora a responder: vai com o que já sei, e mede quando sossegar
    const z = IsZoomed(h), k = escala(h);
    j.k = k;
    j.medidas[z] ??= memoria.get(j.prog + z + k) ?? padrao(h, k);
  }
  arruma(j);
  empilha(j);
  if (!abriu) return;
  if (j.posta) { j.alfa = 1; pinta(j); }  // já vem com ela
  if (!(GetAsyncKeyState(1) & 0x8000)) muda(j);  // aba arrancada do navegador já nasce na mão
}
function larga(j) {
  UnhookWinEvent(j.gancho);
  anima.delete(j);
  mexeu.delete(j);
  DestroyWindow(j.pilula);
  daPilula.delete(j.pilula);
  jan.delete(j.h);
}

// ---------------- o que o Windows avisa ----------------
const agora = () => performance.now();
const mexeu = new Set(), ver = new Map();  // quem andou; janelas pra olhar (com ela já pronta)
let ordem = false, movendo = 0;
const andou = koffi.register((_g, _e, h, obj, filho) => { if (!obj && !filho) { const j = jan.get(Number(h)); if (j) mexeu.add(j); } }, koffi.pointer(AVISO));
const mudou = koffi.register((_g, ev, h, obj, filho) => {
  h = Number(h);
  if (ev === 0x8004) { ordem = true; return; }  // alguém mudou de altura
  if (ev === 0xA) { movendo = h; return; }  // alguém pegou uma janela com o mouse, pra mover ou puxar a borda
  if (ev === 0xB) { movendo = 0; return separa(); }
  if (obj || filho || !h || daPilula.has(h)) return;
  if (ev === 3) { frente = h; ordem = true; for (const j of jan.values()) if (j.posta && j.forte !== (j.h === h ? 1 : .5)) anima.add(j); }
  // fechando, escondendo ou minimizando: sai na hora; aparecendo: olha com calma, fora do aviso
  if ([0x8001, 0x8003, 0x8017, 0x16].includes(ev)) { const j = jan.get(h); if (j) ev === 0x8001 ? larga(j) : some(j); } else if (!ver.has(h)) ver.set(h, ev === 0x8002);
}, koffi.pointer(AVISO));
for (const [de, ate] of [[3, 3], [0xA, 0xB], [0x16, 0x17], [0x8001, 0x8004], [0x8017, 0x8018]]) SetWinEventHook(de, ate, 0, mudou, 0, 0, 2);  // 2: menos os nossos

const msg = {};
function bombeia() {
  while (PeekMessageW(msg, 0, 0, 0, 1)) {
    const j = daPilula.get(Number(msg.h));
    if (j) mouse(j, msg.m, Number(msg.l), Number(msg.w));
    DispatchMessageW(msg);
  }
}

/** Alguma andou: olha sem parar até ela sossegar. */
function acompanha() {
  const quem = new Set(mexeu);
  let ate = agora() + 40, limpa = agora() + 4;
  for (let n = 1; ; n++) {
    let foi = false;
    for (const j of quem) {
      if (!j.posta) continue;
      if (coloca(j)) foi = true;
      const { era: a, z } = j;
      if (mesmo(a, r1) && movendo !== j.h && Number(MonitorFromWindow(j.h, 2)) !== j.mon) { foi = true; muda(j, j.tela); arruma(j); continue; }  // Win+Shift+seta
      if (mesmo(a, r1) || IsZoomed(j.h) === z && encaixada(j.h) === j.enc) continue;  // só andou, ou alguém está puxando a borda
      foi = true;
      // maximizou, voltou ou encaixou no canto; no meio de um arrasto não: aí ela já está na mão
      if (movendo !== j.h && !IsIconic(j.h)) { const s = z ? j.dr : j.sobra ?? 0; muda(j, { l: a.l + s, t: a.t + j.dt, r: a.r - j.dr, b: a.b - s }); }
      arruma(j);
    }
    if (foi) { ate = agora() + 40; continue; }
    if (n % 16) continue;
    const t = agora();
    if (t > limpa) { limpa = t + 4; mexeu.clear(); bombeia(); for (const j of mexeu) quem.add(j); if (ordem) { ordem = false; for (const j of jan.values()) empilha(j); } }
    if (t > ate) break;
  }
  mexeu.clear();
  for (const j of quem) if (jan.has(j.h)) { if (serve(j.h)) arruma(j); else some(j); }
}

// ---------------- mouse ----------------
const botaoEm = (j, x) => { let n = 0; j.botoes.forEach((b, i) => { if (Math.abs(b.x - x) < Math.abs(j.botoes[n].x - x)) n = i; }); return j.botoes[n].pode ? n : -1; };
let pegou = null;  // onde o mouse apertou, pra saber se virou arrasto
function mouse(j, m, l, w) {
  if (m < 0x200 || m > 0x2A3 || !j.posta) return;
  const x = (l << 16) >> 16, y = l >> 16, dentro = x >= 0 && x < j.w && y >= 0 && y < j.a, n = dentro ? botaoEm(j, x) : -1;
  if (m === 0x2A3) j.sobre = -1;  // saiu
  else if (m === 0x200) {
    if (j.sobre === -1 && dentro) { TrackMouseEvent({ tam: 24, marcas: 2, h: j.pilula, tempo: 0 }); if (!(w & 1)) parentPort.postMessage({ faz: "perto", h: j.h }); }
    j.sobre = j.preso === -1 || j.preso === n ? n : -1;
    if (j.preso !== -1 && !(w & 1)) j.preso = -1;  // perdeu o soltar
    if (j.preso !== -1 && pegou && !mudando) {
      const c = {};
      GetCursorPos(c);
      if (Math.hypot(c.x - pegou.x, c.y - pegou.y) > 7 * j.k) arrasta(j, c);
    }
  } else if (m === 0x201 && n !== -1) {
    j.preso = n;
    GetCursorPos(pegou = {});
    SetCapture(j.pilula);
    if (j.botoes[n].ic === "volta" && !mudando) fotografa(j);  // enquanto o dedo solta, ela fica pronta
  } else if (m === 0x202) {
    const foi = j.preso;
    j.preso = -1;
    ReleaseCapture();
    if (foi !== -1 && foi === n) clica(j, j.botoes[n].ic);
  } else if (m === 0x205 && dentro) { const c = {}; GetCursorPos(c); SetForegroundWindow(j.h); PostMessageW(j.h, 0x313, 0, ponto(c.x, c.y)); }  // o menu da janela, como no botão direito da barra
  anima.add(j);
}
/** Apertou na cápsula e puxou: entrega o arrasto pro próprio Windows, como se fosse na barra da janela (com ímã nas bordas).
 *  O programa não viu o botão do mouse descer, foi a cápsula: até soltar, os dois dividem o mouse e o teclado, senão ele acha
 *  que já soltou. */
let dividindo = 0;
function arrasta(j, c) {
  j.preso = j.sobre = -1;
  pegou = null;
  ReleaseCapture();
  SetForegroundWindow(j.h);
  dividindo = GetWindowThreadProcessId(j.h, [0]);
  AttachThreadInput(dividindo, EU, true);
  const teclas = Buffer.alloc(256);
  GetKeyboardState(teclas);
  teclas[1] = 0x80;  // na divisão às vezes vale o teclado dele, sem o botão do mouse: diz que está apertado
  SetKeyboardState(teclas);
  PostMessageW(j.h, 0x112, 0xF012, ponto(c.x, c.y));  // "mover, com o mouse já na barra"
}
function separa() {
  if (dividindo) AttachThreadInput(dividindo, EU, false);
  dividindo = 0;
}
function clica(j, ic) {
  // tem uma pergunta aberta em cima dela: mostra a pergunta
  if (!IsWindowEnabled(j.h)) return SetForegroundWindow(Number(GetLastActivePopup(j.h)));
  if (mudando) {  // no meio de uma animação: a mesma dá meia-volta; o resto espera ela acabar, sem perder o clique
    if (mudando.j === j && ["max", "volta", "solta"].includes(ic)) mudando.vira = true; else fila.push({ clica: ic === "volta" ? "solta" : ic, h: j.h });
    return;
  }
  if (ic === "solta") return j.z && fotografa(j).then(() => ShowWindowAsync(j.h, 9));
  if (ic === "max" || ic === "volta") return ShowWindowAsync(j.h, ic === "max" ? 3 : 9);  // e o aviso de que ela mudou anima
  // o selo é a própria cápsula, pra ela sair na foto que a página anima
  parentPort.postMessage({ faz: ic, h: j.h, selo: { px: j.px, w: j.w, a: j.a } });
}

// ---------------- cores andando ----------------
const anima = new Set();
let antes = 0;
function passo() {
  const t = agora(), q = 1 - Math.exp(-Math.min(50, t - antes) / 32);
  antes = t;
  for (const j of anima) {
    let falta = 0;
    const vai = (de, pra) => { const v = Math.abs(pra - de) < .015 ? pra : de + (pra - de) * q; if (v !== pra) falta = 1; return v; };
    j.alfa = vai(j.alfa, 1);
    j.forte = vai(j.forte, j.h === frente ? 1 : .5);
    j.v = j.v.map((v, i) => vai(v, j.sobre === i ? j.preso === i ? 1.6 : 1 : 0));
    if (j.posta) pinta(j);
    if (!falta) anima.delete(j);
  }
}

// ---------------- maximizar, voltar e encaixar no canto ----------------
// O Windows mistura a janela velha e a nova esticadas, com o texto dobrado, e a cápsula ficava solta no canto. No lugar
// disso, `palco`: uma janela vazia por cima do monitor, onde o próprio Windows desenha, ao vivo, tudo que já estava ali e a
// janela em tamanho real, dentro de uma moldura que cresce ou encolhe. Vale pro botão da cápsula, dois cliques, Win+seta...
let palco = 0;
const area = (h) => { const m = { tam: 40, tela: {}, livre: {}, marcas: 0 }; GetMonitorInfoW(MonitorFromWindow(h, 2), m); return m.tela; };
const liso = (t) => 1 - (1 - t) ** 4;
/** A moldura andando de `de` até `alvo` em `ms`, no mesmo jeito do `liso`. Mudar o alvo no meio (`vai`) guarda a velocidade:
 *  ela freia e volta, sem tranco. */
function caminho(de, alvo, ms) {
  const L = ["l", "t", "r", "b"], junta = (f) => Object.fromEntries(L.map((c) => [c, f(c)]));
  let t0 = agora(), vel = junta((c) => 4 * (alvo[c] - de[c]));
  const t = () => Math.min(1, (agora() - t0) / ms), em = (c, x) => { const a = de[c] - alvo[c]; return alvo[c] + (a + (vel[c] + 3 * a) * x) * (1 - x) ** 3; };
  return {
    t, onde: (x) => junta((c) => Math.round(em(c, x))),
    alvo: () => alvo,
    vai(novo) {
      const x = t(), aqui = junta((c) => em(c, x)), v = junta((c) => { const a = de[c] - alvo[c], b = vel[c] + 3 * a; return b * (1 - x) ** 3 - 3 * (a + b * x) * (1 - x) ** 2; });
      if (L.every((c) => Math.abs(novo[c] - alvo[c]) < 12)) { alvo = novo; return; }  // só o acerto da medida
      [de, vel, alvo, t0] = [aqui, v, novo, agora()];
    },
  };
}
/** O pedaço de um retrato que começa em (sx, sy), em tamanho real, no lugar (x, y) do palco. */
const poe = (id, x, y, w, a, sx, sy, opacity = 255) => Atualizar(id, { dwFlags: 0x0f, rcDestination: { l: x, t: y, r: x + w, b: y + a }, rcSource: { l: sx, t: sy, r: sx + w, b: sy + a }, opacity, fVisible: 1, fSourceClientAreaOnly: 0 });

/** Apertaram a janela maximizada: guarda a foto da tela em `chapa`, fora daqui (leva uns 30 ms). Se ela voltar ao tamanho
 *  normal, é a foto que encolhe: a de verdade já vai estar pequena. */
let chapa = 0, batida = null, revela = 0;  // revela: fotos a caminho
async function fotografa(j) {
  revela++;
  const M = area(j.h), w = M.r - M.l, a = M.b - M.t, tela = GetDC(0), dc = CreateCompatibleDC(tela), bmp = CreateCompatibleBitmap(tela, w, a), sai = SelectObject(dc, bmp);
  j.apertou = agora();
  if (j.seca) Marca(j.h, 3, [0], 4);
  j.seca = false;
  chapa ||= nova(0x80000);
  await new Promise((ok) => BitBlt.async(dc, 0, 0, w, a, tela, M.l, M.t, 0x00CC0020, ok));
  await new Promise((ok) => UpdateLayeredWindow.async(chapa, 0, { x: -30000, y: -30000 }, { cx: w, cy: a }, dc, { x: 0, y: 0 }, 0, null, 4, ok));
  SelectObject(dc, sai);
  DeleteObject(bmp);
  DeleteDC(dc);
  ReleaseDC(0, tela);
  ShowWindow(chapa, 8);
  batida = { h: j.h, quando: agora() };
  revela--;
}

/** Põe no palco tudo que aparece no monitor `M`, de trás pra frente, com os retratos de `quem` no lugar da janela `h`;
 *  devolve esses. */
function cenario(h, M, quem, ids) {
  const lista = [], retrato = (w) => { const id = [0]; if (Registrar(palco, w, id) === 0) ids.push(id[0]); return id[0]; };
  let dela = [];
  for (let w = Number(GetTopWindow(0)), n = 0; w && n < 900; w = Number(GetWindow(w, 2)), n++) {
    if (w === h) { lista.unshift(null); continue; }
    if ([palco, chapa, jan.get(h)?.pilula].includes(w) || !IsWindowVisible(w) || IsIconic(w) || numero(w, 14)) continue;
    const e = visivel(w);
    if (e.r > M.l && e.l < M.r && e.b > M.t && e.t < M.b && classe(w) !== "WorkerW") lista.unshift({ w, e });
  }
  for (const q of lista) {
    if (!q) { dela = quem.map(retrato); continue; }
    const r = {}, z = IsZoomed(q.w), { e } = q;
    GetWindowRect(q.w, r);
    poe(retrato(q.w), e.l - M.l, e.t - M.t, e.r - e.l, e.b - e.t, z ? e.l - r.l : 0, z ? e.t - r.t : 0);  // maximizada passa da tela uns 8 px, e o retrato conta esse pedaço
  }
  return dela.length ? dela : quem.map(retrato);  // trocou de altura bem no meio da conta: vai por cima
}

/** A janela acabou de mudar de tamanho sozinha: refaz o caminho desde `A` (onde ela aparecia), em px da tela. Sem `A`, ela
 *  acabou de abrir: desenrola da barra dela pra baixo. */
let mudando = null;  // { j, vira }: a que está no meio disto; `vira`: pediram o contrário
const fila = [];  // o que o app mandou enquanto isso
function muda(j, A) {
  const { h, w: lp } = j, M = area(h), mexe = [1], r = {}, ids = [];
  let z = IsZoomed(h);
  GetWindowRect(h, r);
  const s = j.sobra ?? Math.round(7 * j.k);
  // o tamanho novo: o Windows só conta de verdade um ou dois quadros depois de mudar
  const B = z ? M : { l: r.l + s, t: r.t, r: r.r - s, b: r.b - s };
  if (A && (A.l + A.r) / 2 < M.l || A && (A.l + A.r) / 2 >= M.r) {  // veio de outro monitor: entra pelo lado dele
    const d = Math.round((M.r - M.l) * (A.l < M.l ? -.35 : .35));
    A = { ...B, l: B.l + d, r: B.r + d };
  }
  const encolhe = A && A.r - A.l > 1.05 * (r.r - r.l), foto = encolhe && batida?.h === h && agora() - batida.quando < 1500, D = A ?? r;
  SystemParametersInfoW(0x1042, 0, mexe, 0);  // "efeitos de animação" do Windows
  if (!mexe[0] || encolhe && !foto && j.z || !serve(h) || D.r <= M.l || D.l >= M.r || D.b <= M.t || D.t >= M.b) return;
  // de onde começa o conteúdo no retrato: maximizada passa da tela uns 8 px
  let fora = z ? [M.l - r.l, M.t - r.t] : [0, 0];
  const daFoto = foto ? [A.l - M.l, A.t - M.t] : null;
  A ??= { ...B, b: B.t + Math.round(j.g?.alt ?? 32 * j.k) };
  palco ||= nova(0x200000 | 0x20);  // sem superfície própria: só o que o Windows desenhar nela
  const [viva, papel] = cenario(h, M, foto ? [h, chapa] : [h], ids), largura = A.r - A.l, anda = caminho(A, B, foto ? 260 : 300);
  let fuga = false, virou = false;  // fuga: maximizando, pediram pra voltar. A de verdade só encolhe quando a moldura chegar lá
  const desenha = (t) => {
    // sem foto, ela nunca aparece maior do que já é (num encaixe mais estreito, vai deslizando no tamanho novo)
    const C = anda.onde(t), real = fuga ? M : anda.alvo(), cabe = (v, max) => (foto ? v : Math.min(v, max)), w = Math.max(1, cabe(C.r - C.l, real.r - real.l)), a = Math.max(1, cabe(C.b - C.t, real.b - real.t));
    // encolhendo, quem anda é a foto, e no fim ela se desfaz na janela viva, que já está no lugar embaixo dela (desistiram e ela
    // maximizou de novo: a viva cobriria tudo, então só a foto cresce)
    if (foto) poe(viva, real.l - M.l, real.t - M.t, real.r - real.l, real.b - real.t, ...fora, z ? 0 : 255);
    poe(foto ? papel : viva, C.l - M.l, C.t - M.t, w, a, ...(daFoto ?? fora), foto && !z ? Math.round(255 * Math.min(1, (1 - t) * 3)) : 255);
    // crescendo, enquanto o programa não se desenha no tamanho novo, os botões velhos dele ainda estão no canto velho: ela espera
    const chega = w > largura && !virou ? liso(Math.max(0, Math.min(1, (t - .2) / .5))) : 1;
    if (j.posta) SetWindowPos(j.pilula, 0, C.l + Math.round(largura + (w - largura) * chega) - lp, C.t, 0, 0, SO_MOVE);
  };
  mudando = { j, vira: false };
  desenha(0);
  SetWindowPos(palco, -1, M.l, M.t, M.r - M.l, M.b - M.t, 0x0450);
  SetWindowPos(j.pilula, -1, 0, 0, 0, 0, SO_ORDEM);
  for (let t = 0, n = 0; t < 1; n++) {
    DwmFlush();
    bombeia();
    for (let m; (m = receiveMessageOnPort(parentPort));) if (m.message.h === h && ["max", "volta", "solta"].includes(m.message.clica)) mudando.vira = true; else fila.push(m.message);
    if (!IsWindow(h)) break;
    if (mudando.vira) {
      mudando.vira = false;
      virou = true;
      if (fuga) { fuga = false; anda.vai(M); } else if (z && !foto) { fuga = true; anda.vai(A); } else ShowWindowAsync(h, IsZoomed(h) ? 9 : 3);
    }
    if (n > 2 && !fuga) {
      const agoraZ = IsZoomed(h), e = visivel(h);
      if (agoraZ !== z) { GetWindowRect(h, r); z = agoraZ; fora = z ? [M.l - r.l, M.t - r.t] : [0, 0]; virou = true; }
      if (e.r > e.l && !IsIconic(h)) anda.vai(z ? M : e);
    }
    desenha(t = anda.t());
    if (t === 1 && fuga) {  // chegou: agora sim ela encolhe, com o palco ainda por cima até ela se desenhar
      Marca(h, 3, [1], 4);
      j.seca = true;
      ShowWindowAsync(h, 9);
      for (let i = 0; i < 12 && IsZoomed(h); i++) DwmFlush();
      for (let i = 0; i < 4; i++) DwmFlush();
    }
  }
  mudando = null;
  batida = null;
  j.x = NaN;
  arruma(j);
  DwmFlush();
  ShowWindow(palco, 0);
  if (chapa) ShowWindow(chapa, 0);
  ids.forEach((id) => Soltar(id));
  SetWindowPos(j.pilula, -2, 0, 0, 0, 0, SO_ORDEM);
  empilha(j);
}

// ---------------- a volta que não para ----------------
frente = Number(GetForegroundWindow());
for (let h = 0; (h = Number(FindWindowExW(0, h, null, null)));) olha(h);
function recebe({ clica: ic, h, selos }) {
  if (selos) return parentPort.postMessage({ selos: [...jan.values()].filter((j) => j.posta).map((j) => [j.h, { px: j.px, w: j.w, a: j.a }]) });
  const j = jan.get(h);
  if (j?.posta) clica(j, ic); else if (ic === "solta") ShowWindowAsync(h, 9); else parentPort.postMessage({ faz: ic, h });
}
parentPort.on("message", recebe);
parentPort.postMessage({ tid: EU });
/** O mouse está na barra da janela da frente, maximizada? Apertou ali: pode ser o primeiro de dois cliques (nem todo
 *  programa avisa), e a foto precisa ficar pronta antes do segundo. */
function naBarra() {
  const j = jan.get(frente), c = {};
  if (!j?.posta || !j.z) return false;
  GetCursorPos(c);
  if (c.x < j.era.l || c.x >= j.era.r || c.y < j.era.t || c.y >= j.y + 48 * j.k) return false;
  if (GetAsyncKeyState(1) & 0x8000 && agora() - j.apertou > 700 && tem(j.h, c.x, c.y) === 2) fotografa(j);
  return true;
}

let ronda = 0, rondas = 0;
(function volta() {
  MsgWait(0, null, anima.size ? 0 : revela ? 2 : naBarra() ? 12 : 100, 0x04FF, 4);
  bombeia();
  while (fila.length) recebe(fila.shift());
  if (mexeu.size) acompanha();
  if (ver.size) { const lista = [...ver]; ver.clear(); for (const [h, nasceu] of lista) olha(h, nasceu); }
  if (ordem) { ordem = false; for (const j of jan.values()) empilha(j); }
  if (anima.size) { passo(); DwmFlush(); } else antes = agora();
  if (agora() > ronda) {  // confere de vez em quando: programa ainda abrindo, barra que mudou, aviso que não veio
    ronda = agora() + 500;
    const vez = !(++rondas % 8);
    if (dividindo && !(GetAsyncKeyState(1) & 0x8000)) separa();  // nem começou, ou o programa fechou no meio
    for (const j of [...jan.values()]) {
      if (!IsWindow(j.h)) { larga(j); continue; }
      const hora = j.rever[0] < agora(), medir = hora || vez && j.h === frente && !j.g?.foto;
      if (hora) j.rever.shift();
      if (!serve(j.h)) some(j); else if (medir || !j.posta || j.h === frente) arruma(j, medir);
    }
  }
  if (!Atomics.load(para, 0)) return setImmediate(volta);
  for (const j of [...jan.values()]) {  // devolve a cor da barra e as animações do Windows
    if (j.comum) escurece(j.h, false);
    if (j.seca) Marca(j.h, 3, [0], 4);
    larga(j);
  }
  Atomics.store(para, 1, 1);
  Atomics.notify(para, 1);
  parentPort.close();
})();
