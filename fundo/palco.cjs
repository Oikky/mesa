// O Palco (web/desk/palco.html), no lugar da Visão de Tarefas no Win+Tab. A janela é a mesma da tela de apps
// (menu.cjs); aqui fica o que é só dele: as miniaturas ao vivo (o próprio Windows desenha, por cima da página),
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

const minis = new Map();  // janela -> { id, cx, cy, desde }
function soltar() {
  for (const m of minis.values()) if (m.id) Soltar(m.id);
  minis.clear();
}

/** Uma miniatura ao vivo por janela, cada uma dentro da `area` dela (px de verdade, relativos à nossa janela), sem
 *  distorcer e surgindo de leve. A página manda de novo a cada quadro enquanto elas andam. */
function miniaturas(lista) {
  const dona = t.janela();
  if (!dona || !t.aberto()) return;
  for (const [h, m] of minis) if (!lista.some((j) => j.h === h)) { if (m.id) Soltar(m.id); minis.delete(h); }
  for (const { h, x, y, w, a } of lista) {
    let m = minis.get(h);
    if (!m) {
      const alca = [0], s = {};
      m = { id: 0, desde: Date.now() };
      minis.set(h, m);
      if (Registrar(dona, h, alca) !== 0) continue;  // janela que sumiu: fica o ícone da página
      Tamanho(alca[0], s);
      if (s.cx && s.cy) Object.assign(m, { id: alca[0], cx: s.cx, cy: s.cy }); else Soltar(alca[0]);
    }
    if (!m.id) continue;
    const escala = Math.min(w / m.cx, a / m.cy), lw = Math.round(m.cx * escala), la = Math.round(m.cy * escala);
    const l = Math.round(x + (w - lw) / 2), topo = Math.round(y + (a - la) / 2);
    const opacity = Math.min(255, Math.round((Date.now() - m.desde) * 1.6));
    Atualizar(m.id, { dwFlags: 0x0d, rcDestination: { l, t: topo, r: l + lw, b: topo + la }, rcSource: zero, opacity, fVisible: 1, fSourceClientAreaOnly: 0 });
  }
}

const t = tela("palco", soltar);

module.exports = function palco() {
  t.ligar();
  ipcMain.on("palco-miniaturas", (_e, lista) => miniaturas(lista));
  ipcMain.on("palco-ir", (_e, h) => {
    if (IsIconic(h)) { t.fechar(); return require("./capsula.cjs").volta(h); }  // minimizada: volta animada (sem a foto dela, é o jeito comum)
    SetForegroundWindow(h);  // o Palco perde o foco e fecha sozinho
  });
  ipcMain.on("palco-encerrar", (_e, h) => PostMessageW(h, 0x0010, 0, 0));  // WM_CLOSE: o programa ainda pode pedir pra salvar
};
module.exports.aberto = t.aberto;
module.exports.janela = t.janela;
