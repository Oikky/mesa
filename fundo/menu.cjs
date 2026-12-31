// Telas em cima de tudo na tela principal: a de apps (tecla Windows) e o Palco (Win+Tab, palco.cjs). Janela
// escondida que o teclado chama (server/tecla.py avisa a página, a página pede aqui). Fecha no Esc, ao perder o
// foco ou ao abrir algo.
const { BrowserWindow, ipcMain, screen } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const koffi = require("koffi");

const DESK = "http://127.0.0.1:8070/desk/";
const LIGADA = path.join(__dirname, "..", "config", "barra.on");

const u = koffi.load("user32.dll");
const SetForegroundWindow = u.func("bool SetForegroundWindow(intptr_t)");
const GetForegroundWindow = u.func("intptr_t GetForegroundWindow()");
const keybd_event = u.func("void keybd_event(uint8, uint8, uint32, uintptr_t)");
/** `nome` é a página (web/desk/<nome>.html), o preload e o começo dos canais de IPC; `some`: ms da animação de fechar, e
 *  `aoSumir` roda quando ela acaba. */
function tela(nome, { aoFechar = () => {}, aoSumir = () => {}, some = 180 } = {}) {
const URL = `${DESK}${nome}.html`;
let win = null, aberto = false, sumir = 0, antes = 0;
const alca = () => Number(win.getNativeWindowHandle().readBigInt64LE());

function criar() {
  win = new BrowserWindow({
    show: false, frame: false, transparent: true, skipTaskbar: true, resizable: false, hasShadow: false, type: "toolbar",
    ...screen.getPrimaryDisplay().bounds,
    // "sobre": a barra, os apps e o Palco num processo só deles, longe do das telas (main.cjs), pra um não engasgar o outro
    webPreferences: { spellcheck: false, backgroundThrottling: false, partition: "sobre", preload: path.join(__dirname, `${nome}-preload.cjs`) },
  });
  win.setAlwaysOnTop(true);
  win.on("blur", () => { if (GetForegroundWindow() !== alca()) mostrar(false); });  // aviso atrasado, já reaberta: não conta
  win.on("closed", () => { win = null; aberto = false; });
  // o processo da página caiu (é um só pras telas "sobre"): a janela continua viva e sem isso nada a recarrega
  win.webContents.on("render-process-gone", () => {
    if (!win || win.isDestroyed()) return;
    mostrar(false);
    setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL), 500);
  });
  win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => win && !win.isDestroyed() && win.loadURL(URL), 500); });
  win.loadURL(URL);
}

function mostrar(sim) {
  if (!win || sim === aberto) return;
  aberto = sim;
  clearTimeout(sumir);
  sumir = 0;
  if (sim) {
    // reaberta antes de sumir: a da frente ainda é ela mesma, e guardar isso deixaria a tela escondida com o teclado
    const frente = GetForegroundWindow();
    if (frente !== alca()) antes = frente;
    win.setBounds(screen.getPrimaryDisplay().bounds);
    win.setIgnoreMouseEvents(false);
    win.show();
    // o Windows só deixa vir pra frente quem "acabou de usar o teclado"; o Alt daqui soltaria o do Alt+Tab, que está apertado
    keybd_event(0xE8, 0, 0, 0);
    keybd_event(0xE8, 0, 2, 0);
    SetForegroundWindow(alca());
    win.focus();
  } else {
    aoFechar();
    win.setIgnoreMouseEvents(true);  // sumindo, o clique já é de quem está embaixo
    sumir = setTimeout(sumiu, some);  // tempo da animação de fechar
  }
  win.webContents.send(`${nome}-ver`, sim);
}

function sumiu() {
  sumir = 0;
  aoSumir();
  if (!win) return;
  // fechou pela própria tela (Esc, tecla): o teclado volta pra janela de antes
  if (GetForegroundWindow() === alca() && antes) SetForegroundWindow(antes);
  win.hide();
}
/** Só uma animação por cima de tudo, sem pegar o teclado nem o mouse: some sozinha. */
function passa() {
  if (!win || aberto) return;
  clearTimeout(sumir);
  win.setBounds(screen.getPrimaryDisplay().bounds);
  win.setIgnoreMouseEvents(true);
  win.showInactive();
  sumir = setTimeout(sumiu, some);
}

function ligar() {
  ipcMain.on(`${nome}-alternar`, () => mostrar(!aberto));
  ipcMain.on(`${nome}-fechar`, () => mostrar(false));
  const tick = () => {
    if (!fs.existsSync(LIGADA)) win?.destroy();  // sem a página ligada o servidor deixa o Windows como é
    else if (!win) criar();
  };
  tick();
  setInterval(tick, 1000);
}
return { ligar, fechar: () => mostrar(false), passa, aberto: () => aberto, janela: () => (win ? alca() : 0) };
}

const apps = tela("menu");
module.exports = () => apps.ligar();
module.exports.aberto = apps.aberto;
module.exports.janela = apps.janela;
module.exports.tela = tela;
