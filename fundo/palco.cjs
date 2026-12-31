// O Palco (web/desk/palco.html), no lugar da Visão de Tarefas no Win+Tab. A janela é a mesma da tela de apps
// (menu.cjs); aqui fica o que é só dele: a miniatura ao vivo (o próprio Windows desenha, por cima da página),
// ir pra janela escolhida e fechar uma janela.
const { ipcMain } = require("electron");
const koffi = require("koffi");
const { tela } = require("./menu.cjs");

const u = koffi.load("user32.dll");
const IsIconic = u.func("bool IsIconic(intptr_t)");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const PostMessageW = u.func("bool PostMessageW(intptr_t, uint32, uintptr_t, intptr_t)");

const t = tela("palco", { aoFechar: () => minis.poe([]), aoSumir: () => minis.solta() });
const minis = require("./miniaturas.cjs")(() => t.janela());
/** A janela `h` dentro de `area`, no máximo 1,25 vez o tamanho dela; a anterior se desfaz por baixo. */
const miniatura = (h, area) => minis.poe(h && t.aberto() ? [{ h, x: area.x, y: area.y, w: area.w, a: area.h, limite: 1.25 }] : []);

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
