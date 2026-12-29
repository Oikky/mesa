// O Palco (web/desk/palco.html), no lugar da Visão de Tarefas no Win+Tab. A janela é a mesma da tela de apps
// (menu.cjs); aqui fica o que é só dele: a miniatura ao vivo (o próprio Windows desenha, por cima da página),
// ir pra janela escolhida e fechar uma janela.
const { ipcMain } = require("electron");
const koffi = require("koffi");
const { tela } = require("./menu.cjs");

const u = koffi.load("user32.dll"), dwm = koffi.load("dwmapi.dll");
const IsIconic = u.func("bool IsIconic(intptr_t)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)");
const RECT = koffi.struct("PalcoRect", { l: "int", t: "int", r: "int", b: "int" });
const TAMANHO = koffi.struct("PalcoSize", { cx: "int", cy: "int" });
// os structs do DWM são empacotados de 1 em 1 byte
const PROPS = koffi.pack("DWM_THUMBNAIL_PROPERTIES", { dwFlags: "uint32", rcDestination: RECT, rcSource: RECT, opacity: "uint8", fVisible: "int", fSourceClientAreaOnly: "int" });
const Registrar = dwm.func("int DwmRegisterThumbnail(intptr_t, intptr_t, _Out_ intptr_t *)");
const Soltar = dwm.func("int DwmUnregisterThumbnail(intptr_t)");
const Tamanho = dwm.func("int DwmQueryThumbnailSourceSize(intptr_t, _Out_ PalcoSize *)");
const Atualizar = dwm.func("int DwmUpdateThumbnailProperties(intptr_t, DWM_THUMBNAIL_PROPERTIES *)");
const zero = { l: 0, t: 0, r: 0, b: 0 };

let mini = 0, clarear = 0;
function soltar() {
  clearInterval(clarear);
  if (mini) Soltar(mini);
  mini = 0;
}

/** A janela `h` dentro de `area` (px de verdade, relativos à nossa janela), sem distorcer, surgindo de leve. */
function miniatura(h, area) {
  soltar();
  const dona = t.janela();
  if (!dona || !t.aberto() || !h) return;
  const alca = [0];
  if (Registrar(dona, h, alca) !== 0) return;  // janela que sumiu: fica o ícone da página
  mini = alca[0];
  const s = {};
  Tamanho(mini, s);
  if (!s.cx || !s.cy) return soltar();
  const escala = Math.min(area.w / s.cx, area.h / s.cy, 1.25);
  const w = Math.round(s.cx * escala), a = Math.round(s.cy * escala);
  const l = Math.round(area.x + (area.w - w) / 2), topo = Math.round(area.y + (area.h - a) / 2);
  let opacidade = 0;
  const pinta = () => {
    opacidade = Math.min(255, opacidade + 51);
    Atualizar(mini, { dwFlags: 0x0d, rcDestination: { l, t: topo, r: l + w, b: topo + a }, rcSource: zero, opacity: opacidade, fVisible: 1, fSourceClientAreaOnly: 0 });
    if (opacidade === 255) clearInterval(clarear);
  };
  clarear = setInterval(pinta, 16);
  pinta();
}

const t = tela("palco", soltar);

module.exports = function palco() {
  t.ligar();
  ipcMain.on("palco-miniatura", (_e, h, area) => miniatura(h, area));
  ipcMain.on("palco-ir", (_e, h) => {
    if (IsIconic(h)) { t.fechar(); return require("./capsula.cjs").volta(h); }  // minimizada: volta animada (sem a foto dela, é o jeito comum)
    SetForegroundWindow(h);  // o Palco perde o foco e fecha sozinho
  });
  ipcMain.on("palco-encerrar", (_e, h) => PostMessageW(h, 0x0010, 0, 0));  // WM_CLOSE: o programa ainda pode pedir pra salvar
};
module.exports.aberto = t.aberto;
module.exports.janela = t.janela;
