// Os botões que a janela desenha (minimizar, maximizar, fechar) repetiam os da cápsula. Cada janela solta ganha uma tampa
// em cima deles, da cor da barra dela: uma janelinha lisa do próprio Windows, sem página nem processo. Apertar a tampa
// arrasta a janela, como o resto da barra.
const koffi = require("koffi");

const u = koffi.load("user32.dll"), gdi = koffi.load("gdi32.dll"), k32 = koffi.load("kernel32.dll"), dwm = koffi.load("dwmapi.dll");
const TR = koffi.struct("TampaRect", { l: "int", t: "int", r: "int", b: "int" });
const CLASSE = koffi.struct("TampaClasse", { style: "uint32", proc: "void *", a: "int", b: "int", inst: "intptr_t", icone: "intptr_t", cursor: "intptr_t", fundo: "intptr_t", menu: "void *", nome: "str16" });
const RegisterClassW = u.func("uint16 RegisterClassW(TampaClasse *)");
const CreateWindowExW = u.func("intptr_t CreateWindowExW(uint32, str16, str16, uint32, int, int, int, int, intptr_t, intptr_t, intptr_t, intptr_t)");
const GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ TampaRect *)");
const DestroyWindow = u.func("bool DestroyWindow(intptr_t)");
const SetWindowPos = u.func("bool SetWindowPos(intptr_t, intptr_t, int, int, int, int, uint)");
const ShowWindow = u.func("bool ShowWindow(intptr_t, int)");
const GetWindow = u.func("intptr_t GetWindow(intptr_t, uint32)");
const SetWindowRgn = u.func("int SetWindowRgn(intptr_t, intptr_t, bool)");
const Pergunta = u.func("intptr_t SendMessageTimeoutW(intptr_t, uint32, uintptr_t, intptr_t, uint32, uint32, _Out_ uintptr_t *)");
const GetDC = u.func("intptr_t GetDC(intptr_t)"), ReleaseDC = u.func("int ReleaseDC(intptr_t, intptr_t)"), FillRect = u.func("int FillRect(intptr_t, TampaRect *, intptr_t)");
const GetPixel = gdi.func("uint32 GetPixel(intptr_t, int, int)"), CreateSolidBrush = gdi.func("intptr_t CreateSolidBrush(uint32)"), DeleteObject = gdi.func("bool DeleteObject(intptr_t)");
const CreateRoundRectRgn = gdi.func("intptr_t CreateRoundRectRgn(int, int, int, int, int, int)");
const Atributo = dwm.func("int DwmGetWindowAttribute(intptr_t, uint32, _Out_ TampaRect *, uint32)");
const inst = Number(k32.func("intptr_t GetModuleHandleW(str16)")(null));

let classe = false;
const tampas = new Map();  // janela -> { w: a tampa, larg, alt, margem, lugar, cor, achou, vez }

function nova() {
  if (!classe) {
    // DefWindowProc direto como procedimento: nenhuma chamada volta pro JavaScript
    const proc = k32.func("void *GetProcAddress(intptr_t, str)")(k32.func("intptr_t GetModuleHandleW(str16)")("user32.dll"), "DefWindowProcW");
    classe = Boolean(RegisterClassW({ style: 0, proc, a: 0, b: 0, inst, icone: 0, cursor: Number(u.func("intptr_t LoadCursorW(intptr_t, intptr_t)")(0, 32512)), fundo: 0, menu: null, nome: "MesaTampa" }));
  }
  return Number(CreateWindowExW(0x08000080, "MesaTampa", "", 0x80000000, -32000, -32000, 10, 10, 0, 0, inst, 0));  // NOACTIVATE|TOOLWINDOW, POPUP
}

/** O que a janela diz que tem neste ponto da tela (8 minimizar, 9 maximizar, 20 fechar). */
function tem(h, x, y) {
  const r = [0];
  return Pergunta(h, 0x0084, 0, ((y & 0xffff) << 16) | (x & 0xffff), 2, 40, r) ? Number(r[0]) : -1;
}
/** Tamanho do canto com os botões, em px, ou null se ela não tem (ou não conta). */
function mede(h, k) {
  const e = {}, b = {};
  Atributo(h, 9, e, 16);  // a parte visível da janela
  const y = e.t + Math.round(14 * k), botao = (v) => v === 8 || v === 9 || v === 20;
  let larg = 0, falhas = 0;
  for (let dx = 6; dx < 260 * k && falhas < 4; dx += 4) {
    const v = tem(h, e.r - dx, y);
    if (v === -1) return null;  // não respondeu: ocupada
    if (botao(v)) { larg = dx + 2; falhas = 0; } else falhas++;
  }
  if (larg) {
    let alt = Math.round(14 * k);
    while (alt < 64 * k && botao(tem(h, e.r - Math.round(20 * k), e.t + alt + 2))) alt += 2;
    return { larg, alt };
  }
  // o Explorador e outros não contam pelo ponto, mas dizem ao Windows quanto espaço os botões tomam
  const r = {};
  Atributo(h, 5, b, 16);
  GetWindowRect(h, r);
  larg = e.r - (r.l + b.l);
  return b.r > b.l && larg > 60 * k && larg < 240 * k ? { larg, alt: Math.max(b.b, Math.round(32 * k)) } : null;
}

function pinta(t, cor) {
  t.cor = cor;
  const dc = GetDC(t.w), pincel = CreateSolidBrush(cor);
  FillRect(dc, { l: 0, t: 0, r: t.larg, b: t.alt }, pincel);
  DeleteObject(pincel);
  ReleaseDC(t.w, dc);
}

/** Põe (ou acompanha) a tampa da janela `h`. Chamada a cada passo da cápsula. */
function cobre(h, k) {
  let t = tampas.get(h);
  if (!t) tampas.set(h, t = { w: 0, larg: 0, alt: 0, lugar: "", cor: -1, vez: 0 });
  // mede de novo de vez em quando: o programa pode mudar a barra dele (e no começo ainda está abrindo)
  if (t.vez++ % 40 === 0) {
    const m = mede(h, k);
    if (m && (m.larg !== t.larg || m.alt !== t.alt)) Object.assign(t, m, { lugar: "" });
  }
  if (!t.larg) return;
  if (!t.w) t.w = nova();
  const e = {};
  Atributo(h, 9, e, 16);
  const x = e.r - t.larg, y = e.t + 1, larg = t.larg - 1, alt = t.alt;
  const acima = Number(GetWindow(h, 3)), novo = [x, y, larg, alt].join();
  const mudou = novo !== t.lugar;
  if (mudou || acima !== t.w) {
    if (!t.lugar) SetWindowRgn(t.w, CreateRoundRectRgn(-40, 0, larg + 1, alt + 40, Math.round(14 * k), Math.round(14 * k)), false);  // o canto da janela é redondo
    t.lugar = novo;
    SetWindowPos(t.w, acima === t.w ? 0 : acima, x, y, larg, alt, 0x0010 | 0x0040 | (acima === t.w ? 0x0004 : 0));  // logo acima dela, sem ativar
    if (t.cor >= 0) pinta(t, t.cor);
  }
  if (t.vez % 10 === 1 || mudou || t.cor < 0) {
    const dc = GetDC(0), cor = GetPixel(dc, x - Math.round(5 * k), y + Math.round(alt * .5));  // a cor da barra, logo ao lado
    ReleaseDC(0, dc);
    if (cor !== 0xFFFFFFFF && (cor !== t.cor || mudou)) pinta(t, cor);
  }
}
function descobre(h) {
  const t = tampas.get(h);
  if (!t || !t.lugar) return;
  t.lugar = "";
  ShowWindow(t.w, 0);
}
function solta(h) {
  const t = tampas.get(h);
  if (t?.w) DestroyWindow(t.w);
  tampas.delete(h);
}

module.exports = {
  cobre, descobre, solta,
  todas: () => [...tampas.keys()],
  /** A janela que está embaixo da tampa `w`, ou 0. */
  de: (w) => { for (const [h, t] of tampas) if (t.w === w && t.lugar) return h; return 0; },
};
