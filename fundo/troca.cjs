// O Alt+Tab da Mesa (web/desk/troca.html): as janelas numa fila, no lugar do do Windows. A janela é a mesma da tela de
// apps (menu.cjs). Ir pra janela e fechar uma servem também às prévias da barra.
const { ipcMain, screen } = require("electron");
const koffi = require("koffi");
const { tela } = require("./menu.cjs");

const u = koffi.load("user32.dll");
const IsIconic = u.func("bool IsIconic(intptr_t)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)");
const keybd_event = u.func("void keybd_event(uint8, uint8, uint32, uintptr_t)");

const dwm = koffi.load("dwmapi.dll");
const TR = koffi.struct("TrocaRect", { l: "int", t: "int", r: "int", b: "int" });
const IsZoomed = u.func("bool IsZoomed(intptr_t)"), GetWindowRect = u.func("bool GetWindowRect(intptr_t, _Out_ TrocaRect *)"), IsWindowVisible = u.func("bool IsWindowVisible(intptr_t)");
const GetWindow = u.func("intptr_t GetWindow(intptr_t, uint32)"), GetClassNameW = u.func("int GetClassNameW(intptr_t, _Out_ uint8_t *, int)");
const Atributo = dwm.func("int DwmGetWindowAttribute(intptr_t, uint32, _Out_ TrocaRect *, uint32)"), DwmFlush = dwm.func("int DwmFlush()");

// as miniaturas ficam até a tela sumir de vez: a escolhida voa pro lugar dela enquanto o fundo se desfaz
const t = tela("troca", { some: 300, aoSumir: () => minis.solta() });
const minis = require("./miniaturas.cjs")(() => t.janela());

/** A cápsula fica logo acima da janela dela: a miniatura leva junto, senão apareciam os botões do programa. */
function capsula(h, r) {
  const p = Number(GetWindow(h, 3)), nome = Buffer.alloc(64), c = {};
  if (!p || !IsWindowVisible(p) || nome.toString("utf16le", 0, GetClassNameW(p, nome, 32) * 2) !== "MesaCapsula") return null;
  GetWindowRect(p, c);
  const w = r.r - r.l, a = r.b - r.t;
  return c.r - c.l > 1 && w && a ? { h: p, x: (c.l - r.l) / w, y: (c.t - r.t) / a, w: (c.r - c.l) / w, a: (c.b - c.t) / a } : null;
}
/** Onde cada janela está de verdade, em px da nossa (`min`: minimizada, vai o ícone dela na barra). */
function lugares(hs) {
  const o = screen.dipToScreenRect(null, screen.getPrimaryDisplay().bounds), caixa = (r) => ({ x: r.l - o.x, y: r.t - o.y, w: r.r - r.l, a: r.b - r.t });
  return hs.map((h) => {
    const r = {};
    if (IsIconic(h)) {
      const i = require("./barra.cjs").onde(h) ?? { x: o.x + o.width / 2, y: o.y + o.height };
      return { x: i.x - o.x, y: i.y - o.y, w: 0, a: 0, min: true };
    }
    if (IsZoomed(h)) GetWindowRect(h, r); else Atributo(h, 9, r, 16);  // o retrato da maximizada conta a borda que passa da tela
    return { ...caixa(r), min: false, pil: capsula(h, r) };
  });
}

function praFrente(h) {
  keybd_event(0xE8, 0, 0, 0);  // o Windows só deixa trazer pra frente quem "acabou de usar o teclado"
  keybd_event(0xE8, 0, 2, 0);
  SetForegroundWindow(h);
}
/** Na frente, e a fila já fecha, sem esperar o aviso do Windows: dá pra abrir de novo na mesma hora. */
const vai = (h) => { praFrente(h); t.fechar(); };
function ir(h) {
  if (IsIconic(h)) { t.fechar(); return require("./capsula.cjs").volta(h); }  // volta animada; sem a foto dela, é o jeito comum
  vai(h);
}
/** Escolhida na fila: a miniatura dela voa pro lugar. Minimizada, quem voa é a foto dela, a partir de `de` (px da nossa janela):
 *  voltando, a miniatura mostrava a janela esticada por um instante. */
function voa(h, de) {
  if (!IsIconic(h)) return vai(h);
  const o = screen.dipToScreenRect(null, screen.getPrimaryDisplay().bounds);
  require("./capsula.cjs").volta(h, { x: o.x + de.x, y: o.y + de.y, w: de.w, h: de.a }, t.fechar);
}
/** Toque rápido: a troca é na hora, por baixo da miniatura da janela de antes, que se desfaz. */
async function rapida(h) {
  t.passa();
  await new Promise((ok) => DwmFlush.async(ok));
  praFrente(h);
}

module.exports = function troca() {
  t.ligar();
  ipcMain.on("troca-miniaturas", (_e, lista) => minis.poe(lista));
  ipcMain.handle("troca-lugares", (_e, hs) => lugares(hs));
  ipcMain.on("troca-ir", (_e, h) => ir(h));
  ipcMain.on("troca-voa", (_e, h, de) => voa(h, de));
  ipcMain.on("troca-rapida", (_e, h) => rapida(h));
  ipcMain.on("troca-encerrar", (_e, h) => PostMessageW(h, 0x0010, 0, 0));  // WM_CLOSE: o programa ainda pode pedir pra salvar
};
module.exports.janela = t.janela;
