// A tela de bloqueio viva: o protetor de tela da Mesa (Mesa.scr abre isto e espera fechar). Quem garante a senha é o
// Windows: protetor com "exigir logon" marcado, saiu dele, cai no PIN; e se isto aqui morrer, também.
const { app, BrowserWindow, screen } = require("electron");
const path = require("node:path");
const koffi = require(path.join(__dirname, "..", "node_modules", "koffi"));

const TESTE = Number(process.env.MESA_BLOQUEIO_TESTE) || 0;  // ms no ar e sai sozinha, sem bloquear
// nos primeiros 5 s o Windows perdoa e deixa entrar sem PIN: até lá, mexer não tira a tela
const PERDAO = 6000, nasceu = Date.now();
app.setPath("userData", path.join(app.getPath("temp"), "mesa-bloqueio"));
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion");
app.commandLine.appendSwitch("process-per-site");

let saindo = false;
function sai() {
  if (saindo) return;
  saindo = true;
  setTimeout(() => {
    if (!TESTE) try { koffi.load("user32.dll").func("bool LockWorkStation()")(); } catch { /* o Windows bloqueia pelo protetor */ }
    app.exit(0);
  }, TESTE ? 0 : Math.max(0, nasceu + PERDAO - Date.now()));
}

app.whenReady().then(() => {
  const principal = screen.getPrimaryDisplay().id;
  for (const d of screen.getAllDisplays()) {
    const win = new BrowserWindow({ ...d.bounds, show: false, frame: false, thickFrame: false, resizable: false, skipTaskbar: true, backgroundColor: "#000", webPreferences: { backgroundThrottling: false } });
    win.setAlwaysOnTop(true, "screen-saver");
    const url = `http://127.0.0.1:8070/desk/bloqueio.html${d.id === principal ? "" : "?lado"}`;
    win.webContents.on("did-fail-load", (_e, code) => { if (code !== -3) setTimeout(() => !win.isDestroyed() && win.loadURL(url), 1500); });  // Mesa fora do ar: fica preta, e ainda sai com PIN
    win.webContents.on("before-input-event", (e) => { e.preventDefault(); sai(); });
    win.on("ready-to-show", () => { win.show(); if (d.id === principal) win.focus(); });
    win.loadURL(url);
    setTimeout(() => { if (!win.isDestroyed() && !win.isVisible()) win.show(); }, 2500);
  }
  // mouse ou toque: pelo próprio Windows, que vale com qualquer janela na frente. Um esbarrão de poucos px não conta
  const m0 = screen.getCursorScreenPoint(), Tecla = koffi.load("user32.dll").func("int16 GetAsyncKeyState(int)");
  for (let k = 1; k < 255; k++) Tecla(k);  // esquece o que foi apertado antes
  setInterval(() => {
    const m = screen.getCursorScreenPoint();
    let apertou = false;
    for (let k = 1; k < 255; k++) if (Tecla(k) !== 0 && k !== 0xE8) apertou = true;
    if (apertou || Math.hypot(m.x - m0.x, m.y - m0.y) > 25) sai();
  }, 60);
  if (TESTE) setTimeout(sai, TESTE);
});
app.on("window-all-closed", () => app.exit(0));
