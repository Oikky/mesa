// Programa principal: cria a janela da ilha e conversa com o Windows.
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, shell, clipboard, desktopCapturer, nativeImage, session } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const compilar = require('./compilar');
const clima = require('./clima-mesa');
const readline = require('readline');

const MESA = Number(process.env.MESA_PAI); // aberta pela Mesa (fundo/ilha.cjs): e ela quem liga e desliga a ilha
const LARGURA = 760, ALTURA = 430;
// economia de memoria: rede no mesmo processo, sem recursos que a ilha nao usa
app.commandLine.appendSwitch('enable-features', 'NetworkServiceInProcess2');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,SpareRendererForSitePerProcess');
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=96 --optimize-for-size');

let win, tray, ajudante, saindo = false;
let area = null, dentro = false;

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(iniciar);

/* ---------- escolhas guardadas ---------- */
const ATALHOS = { // telas do proprio Windows
  captura: 'ms-screenclip:', transmitir: 'ms-settings-connectabledevices:devicediscovery', compartilhar: 'ms-settings:crossdevice',
  local: 'ms-settings:privacy-location', vpn: 'ms-settings:network-vpn', som: 'ms-settings:sound', hotspot: 'ms-settings:network-mobilehotspot', bateria: 'ms-settings:batterysaver', bluetooth: 'ms-settings:bluetooth', ajustes: 'ms-settings:'
};
const ESTILOS = { mesa: 'Área de trabalho', vidro: 'Vidro' };
const arquivo = () => path.join(app.getPath('userData'), 'escolhas.json');
let escolhas = { estilo: 'mesa', iniciar: null, silencio: false, maximo: false };
function guardar(novas) {
  Object.assign(escolhas, novas);
  fs.writeFileSync(arquivo(), JSON.stringify(escolhas));
  tray?.setContextMenu(menu());
  if (novas.estilo) win.webContents.send('estilo', escolhas.estilo);
  if ('silencio' in novas) win.webContents.send('silencio', escolhas.silencio);
  if ('maximo' in novas) win.webContents.send('maximo', escolhas.maximo);
}
function iniciarComWindows(sim) {
  app.setLoginItemSettings({ openAtLogin: sim, name: 'Ilha Flutuante', path: process.execPath, args: app.isPackaged ? [] : [path.join(__dirname, '..')] });
  guardar({ iniciar: sim });
}
function menu() {
  return Menu.buildFromTemplate([
    ...Object.entries(ESTILOS).map(([k, n]) => ({ label: 'Estilo: ' + n, type: 'radio', checked: escolhas.estilo === k, click: () => guardar({ estilo: k }) })),
    { type: 'separator' },
    { label: 'Silenciar notificações', type: 'checkbox', checked: escolhas.silencio, click: i => guardar({ silencio: i.checked }) },
    { label: 'Movimento máximo', type: 'checkbox', checked: escolhas.maximo, click: i => guardar({ maximo: i.checked }) },
    ...MESA ? [] : [{ label: 'Iniciar com o Windows', type: 'checkbox', checked: !!escolhas.iniciar, click: i => iniciarComWindows(i.checked) }],
    { type: 'separator' },
    { label: 'Fechar a ilha', click: () => MESA ? app.exit(10) : app.quit() }
  ]);
}

function posicionar() {
  const b = screen.getPrimaryDisplay().bounds;
  win.setBounds({ x: Math.round(b.x + (b.width - LARGURA) / 2), y: b.y, width: LARGURA, height: ALTURA });
}

function iniciar() {
  try { const e = JSON.parse(fs.readFileSync(arquivo(), 'utf8')); if (ESTILOS[e.estilo]) escolhas.estilo = e.estilo; if (typeof e.iniciar === 'boolean') escolhas.iniciar = e.iniciar; escolhas.silencio = e.silencio === true; escolhas.maximo = e.maximo === true; } catch {}
  // a pagina so pode usar a captura da tela (para o vidro); todo o resto e negado
  session.defaultSession.setPermissionRequestHandler((_w, p, ok) => ok(p === 'display-capture'));

  win = new BrowserWindow({
    width: LARGURA, height: ALTURA, show: false, frame: false, transparent: true, resizable: false, movable: false,
    minimizable: false, maximizable: false, skipTaskbar: true, focusable: false, hasShadow: false, title: 'Ilha Flutuante',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, backgroundThrottling: false, spellcheck: false }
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
  if (MESA) win.webContents.once('did-finish-load', () => clima(m => { if (!win.isDestroyed()) win.webContents.send('windows', m); }));
  for (const ev of ['display-metrics-changed', 'display-added', 'display-removed']) screen.on(ev, posicionar);

  // o mouse atravessa a janela, menos em cima da ilha. Perto dela olha toda hora, para responder no ato
  let perto = false;
  const olhar = () => {
    setTimeout(olhar, perto ? 8 : 40); // marca o proximo antes: um erro aqui nao para o laco
    if (win.isDestroyed()) return;
    const m = screen.getCursorScreenPoint(), b = win.getBounds();
    const x = m.x - b.x, y = m.y - b.y;
    perto = !!area && x > area.x - 140 && x < area.x + area.w + 140 && y < area.y + area.h + 140;
    // sem area (tela cheia) o mouse volta a atravessar, mesmo se estava em cima
    const agora = !!area && x >= area.x && x < area.x + area.w && y >= 0 && y < area.y + area.h;
    if (agora === dentro) return;
    dentro = agora;
    win.setIgnoreMouseEvents(!dentro);
    win.webContents.send('mouse', dentro);
  };
  olhar();

  ipcMain.on('area', (_e, a) => { area = a; });
  ipcMain.on('comando', (_e, c) => {
    if (/^(tocar|proxima|anterior|mudo|(ir|volume|brilho) \d+|(wifi|bluetooth) (on|off)|redes|hotspot|aparelhos|procurar|aparelho (conectar|desconectar|parear) [A-Za-z0-9+/=]+|aviso (abrir|tirar|limpar) \d+(,\d+)*|botao (foco [012]|(aviao|luz|hotspot) [01])|conectar [A-Za-z0-9+/=]+ (-|[A-Za-z0-9+/=]+))$/.test(c)) ajudante?.stdin.write(c + '\n');
  });
  ipcMain.on('estilo', (_e, k) => { if (ESTILOS[k]) guardar({ estilo: k }); });
  ipcMain.on('silencio', (_e, s) => guardar({ silencio: s === true }));
  ipcMain.handle('escolhas', () => ({ ...escolhas, agora: process.env.ILHA_AGORA })); // agora: so para testar a virada do ano (festa.js)
  ipcMain.on('foco', (_e, sim) => { // so para digitar a senha do Wi-Fi
    win.setFocusable(!!sim); win.setSkipTaskbar(true);
    if (sim) win.focus();
  });
  ipcMain.on('abrir', (_e, k) => {
    if (k === 'projetar') spawn(path.join(process.env.SystemRoot, 'System32', 'DisplaySwitch.exe'), { stdio: 'ignore' }).on('error', () => {});
    else if (Object.hasOwn(ATALHOS, k)) shell.openExternal(ATALHOS[k]);
  });
  ipcMain.on('copiar', (_e, t) => { if (typeof t === 'string' && t.length < 200) clipboard.writeText(t); });
  ipcMain.on('redes-windows', () => shell.openExternal('ms-availablenetworks:'));
  ipcMain.on('avisos-windows', () => shell.openExternal('ms-settings:privacy-notifications'));
  ipcMain.on('menu', () => { // a ilha nao pega foco; o menu precisa dele para fechar ao clicar fora
    win.setFocusable(true); win.focus();
    menu().popup({ window: win, callback: () => win.setFocusable(false) });
  });
  ipcMain.handle('tela', async () => {
    const d = screen.getPrimaryDisplay();
    const f = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } });
    const s = f.find(x => x.display_id === String(d.id)) || f[0];
    return { id: s.id, largura: d.bounds.width, altura: d.bounds.height };
  });

  tray = new Tray(icone());
  tray.setToolTip('Ilha Flutuante');
  if (MESA) setInterval(() => { try { process.kill(MESA, 0); } catch { app.quit(); } }, 2000); // a Mesa fechou: sai junto
  if (MESA || process.argv.includes('--sem-inicio')) iniciarComWindows(false); // resposta "nao" no instalador
  else if (escolhas.iniciar !== false || process.argv.includes('--com-inicio')) iniciarComWindows(true); // regrava sempre: a pasta pode ter mudado de lugar
  tray.setContextMenu(menu());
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

// capa do YouTube: o Windows entrega uma miniatura de 150x83. A Mesa sabe qual e o video, e a grande vem do proprio YouTube
let titulo = null, grande = null, vezCapa = 0;
function chegouDoWindows(m) {
  if (MESA && m.tipo === 'capa') {
    if (!m.dados) titulo = grande = null; // mudou a faixa
    else if (grande !== null && grande === titulo) return; // a boa ja esta na tela
  }
  win.webContents.send('windows', m);
  if (MESA && m.tipo === 'musica' && m.titulo && m.titulo !== titulo) { titulo = m.titulo; grande = null; buscarCapa(titulo); }
}
async function buscarCapa(t) {
  const n = ++vezCapa, pega = u => fetch(u, { signal: AbortSignal.timeout(4000) });
  for (let i = 0; i < 4 && n === vezCapa; i++) { // a extensao do navegador as vezes percebe o video novo depois do Windows
    try {
      const v = await (await pega('http://127.0.0.1:8070/ilha/video')).json();
      if (/^[\w-]{11}$/.test(v.id) && v.titulo.trim() === t.trim()) for (const tam of ['maxresdefault', 'hq720', 'mqdefault']) {
        const r = await pega(`https://i.ytimg.com/vi/${v.id}/${tam}.jpg`);
        if (!r.ok) continue;
        const img = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer()));
        if (img.isEmpty()) continue;
        if (n !== vezCapa || titulo !== t || win.isDestroyed()) return;
        grande = t;
        const boa = img.getSize().height > 480 ? img.resize({ height: 480, quality: 'best' }) : img;
        return win.webContents.send('windows', { tipo: 'capa', dados: boa.toJPEG(92).toString('base64'), app: '' });
      }
    } catch {}
    await new Promise(ok => setTimeout(ok, 1500));
  }
}

async function ligarAjudante() {
  if (ajudante || saindo) return;
  let exe;
  try { exe = await compilar(); } catch (e) { return console.error('Não consegui montar o ajudante:', e.message); }
  ajudante = spawn(exe, [], { windowsHide: true });
  ajudante.on('error', e => console.error('[ajudante]', e.message));
  ajudante.stdin.on('error', () => {});
  ajudante.stdin.write(`ilha ${win.getNativeWindowHandle().readBigInt64LE()}\n`); // ele confere se a ilha esta mesmo por cima
  ajudante.stderr.on('data', d => console.error('[ajudante]', String(d)));
  readline.createInterface({ input: ajudante.stdout }).on('line', l => {
    try { if (!win.isDestroyed()) chegouDoWindows(JSON.parse(l)); } catch {}
  });
  ajudante.on('exit', () => { ajudante = null; if (!saindo) setTimeout(ligarAjudante, 3000); });
}

app.on('before-quit', () => { saindo = true; ajudante?.stdin.end(); });
app.on('window-all-closed', () => app.quit());
