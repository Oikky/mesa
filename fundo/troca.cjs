// O Alt+Tab da Mesa (web/desk/troca.html): as janelas numa fila, no lugar do do Windows. A janela é a mesma da tela de
// apps (menu.cjs). Ir pra janela e fechar uma servem também às prévias da barra.
const { ipcMain } = require("electron");
const koffi = require("koffi");
const { tela } = require("./menu.cjs");

const u = koffi.load("user32.dll");
const IsIconic = u.func("bool IsIconic(intptr_t)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)");
const keybd_event = u.func("void keybd_event(uint8, uint8, uint32, uintptr_t)");

const t = tela("troca", () => minis.solta());
const minis = require("./miniaturas.cjs")(() => (t.aberto() ? t.janela() : 0));

function ir(h) {
  if (IsIconic(h)) { t.fechar(); return require("./capsula.cjs").volta(h); }  // volta animada; sem a foto dela, é o jeito comum
  keybd_event(0xE8, 0, 0, 0);  // o Windows só deixa trazer pra frente quem "acabou de usar o teclado"
  keybd_event(0xE8, 0, 2, 0);
  SetForegroundWindow(h);  // a fila perde o foco e fecha sozinha
}

module.exports = function troca() {
  t.ligar();
  ipcMain.on("troca-miniaturas", (_e, lista) => minis.poe(lista));
  ipcMain.on("troca-ir", (_e, h) => ir(h));
  ipcMain.on("troca-encerrar", (_e, h) => PostMessageW(h, 0x0010, 0, 0));  // WM_CLOSE: o programa ainda pode pedir pra salvar
};
module.exports.janela = t.janela;
