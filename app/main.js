// Programa principal: cria a janela da ilha e conversa com o Windows.
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, desktopCapturer, nativeImage, session } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const readline = require('readline');

const LARGURA = 760, ALTURA = 340;
let win, tray, ajudante, saindo = false;
let area = null, dentro = false;

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(iniciar);

function posicionar() {
  const b = screen.getPrimaryDisplay().bounds;
  win.setBounds({ x: Math.round(b.x + (b.width - LARGURA) / 2), y: b.y, width: LARGURA, height: ALTURA });
}

function iniciar() {
  // a pagina so pode usar a captura da tela (para o vidro); todo o resto e negado
  session.defaultSession.setPermissionRequestHandler((_w, p, ok) => ok(p === 'display-capture'));

  win = new BrowserWindow({
    width: LARGURA, height: ALTURA, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, focusable: false, hasShadow: false, title: 'Ilha Flutuante',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false }
  });
  posicionar();
  win.setAlwaysOnTop(true, 'screen-saver');
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => {
    win.showInactive();
    // A ilha fica fora da captura, senao o vidro mostraria ela mesma.
    // A ordem importa: o Windows so aceita a protecao com a janela ja visivel
    // e antes do primeiro setIgnoreMouseEvents.
    win.setContentProtection(true);
    win.setIgnoreMouseEvents(true);
  });
  win.webContents.on('did-finish-load', ligarAjudante);
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, posicionar);

  // o mouse atravessa a janela, menos em cima da ilha
  setInterval(() => {
    if (!area || win.isDestroyed()) return;
    const m = screen.getCursorScreenPoint(), b = win.getBounds();
    const x = m.x - b.x, y = m.y - b.y;
    const agora = x >= area.x && x < area.x + area.w && y >= 0 && y < area.y + area.h;
    if (agora === dentro) return;
    dentro = agora;
    win.setIgnoreMouseEvents(!dentro);
    win.webContents.send('mouse', dentro);
  }, 30);

  ipcMain.on('area', (_e, a) => { area = a; });
  ipcMain.on('comando', (_e, c) => {
    if (/^(tocar|proxima|anterior|ir \d+)$/.test(c)) ajudante?.stdin.write(c + '\n');
  });
  ipcMain.handle('tela', async () => {
    const d = screen.getPrimaryDisplay();
    const f = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    const s = f.find(x => x.display_id === String(d.id)) || f[0];
    return { id: s.id, largura: d.bounds.width, altura: d.bounds.height };
  });

  tray = new Tray(icone());
  tray.setToolTip('Ilha Flutuante');
  tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Fechar a ilha', click: () => app.quit() }]));
}

function icone() {
  const n = 32, b = Buffer.alloc(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const cx = Math.min(Math.max(x, 10), 21), dentroDaPilula = Math.hypot(x - cx, y - 15.5) < 8.5;
    const luz = Math.hypot(x - 10, y - 15.5) < 3.5;
    if (dentroDaPilula) b.set(luz ? [190, 160, 255, 255] : [250, 250, 250, 255], (y * n + x) * 4);
  }
  return nativeImage.createFromBitmap(b, { width: n, height: n });
}

function ligarAjudante() {
  if (ajudante) return;
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  ajudante = spawn(ps, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'windows.ps1')], { windowsHide: true });
  ajudante.stdin.on('error', () => {});
  ajudante.stderr.on('data', d => console.error('[ajudante]', String(d)));
  readline.createInterface({ input: ajudante.stdout }).on('line', l => {
    try { if (!win.isDestroyed()) win.webContents.send('windows', JSON.parse(l)); } catch {}
  });
  ajudante.on('exit', () => { ajudante = null; if (!saindo) setTimeout(ligarAjudante, 3000); });
}

app.on('before-quit', () => { saindo = true; ajudante?.stdin.end(); });
app.on('window-all-closed', () => app.quit());
