// A tela de bloqueio viva, por cima da do Windows. Quem abre, fecha e conta o que mostrar é o vigia (Vigia.cs), pela entrada
// padrão, uma linha por aviso. Ela nunca pega teclado nem foco: quem digita está falando com a tela do Windows, embaixo.
const { app, BrowserWindow, net, protocol, screen, session } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const MESA = "http://127.0.0.1:8070", DADOS = path.join(__dirname, "dados"), GUARDADA = path.join(DADOS, "web"), PASSAGEM = path.join(DADOS, "passagem");
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
// deu errado: sai na hora, e fica a tela do Windows (o app.exit esperaria a leitura da entrada, que está parada)
const desiste = () => process.kill(process.pid, "SIGKILL");
process.on("uncaughtException", desiste);  // e nunca um aviso de erro na frente do PIN
app.setPath("userData", DADOS);
// sem o cercado do processo de som: com ele, trancado ou antes do login, o Windows diz que não há saída nenhuma e as teclas saem mudas.
// Ele só recebe o som pronto da nossa página
app.commandLine.appendSwitch("disable-features", "CalculateNativeWinOcclusion,AudioServiceSandbox");
// O vigia manda desenhar sem a placa de vídeo com uma tela só, e ao ligar o PC: na área do PIN a do notebook cai 3 vezes seguidas ("GPU
// crashed 34" no diário). Desligar só o DirectComposition evitava isso, mas aí a imagem congelava uns 3 s depois de abrir, com a página viva
if (process.argv.includes("software")) app.disableHardwareAcceleration();
// com um registro.on nesta pasta (só administrador cria), o Chromium conta tudo do som e do vídeo em dados\chromium.log
if (fs.existsSync(path.join(__dirname, "registro.on")))
  for (const [q, v] of [["enable-logging", "file"], ["log-file", path.join(DADOS, "chromium.log")], ["vmodule", "*audio*=1,*wasapi*=1,media_stream_manager=1,*gpu*=1,*viz*=1"]]) app.commandLine.appendSwitch(q, v);
const direto = (req, ms) => net.fetch(req, { bypassCustomProtocolHandlers: true, signal: AbortSignal.timeout(ms) });

/** A página vem da Mesa, e cada arquivo dela fica guardado: antes do primeiro login a Mesa ainda não ligou, e vale o guardado. */
async function pega(req, ligada) {
  const nome = new URL(req.url).pathname, tipo = TIPOS[path.extname(nome)], arquivo = path.join(GUARDADA, path.normalize(nome));
  if (await ligada) try {
    const r = await direto(req, 5000);
    if (!tipo || !r.ok) return r;
    const corpo = Buffer.from(await r.arrayBuffer());
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFile(arquivo, corpo, () => {});
    return new Response(corpo, { headers: { "content-type": tipo } });
  } catch { /* a Mesa caiu agora: vale o guardado */ }
  return tipo && fs.existsSync(arquivo) ? new Response(fs.readFileSync(arquivo), { headers: { "content-type": tipo } }) : new Response(null, { status: 504 });
}

let principal = null, timer = 0, mostrou = false, digitou = false;
const avisos = new Map();  // o último de cada tipo, pra página que ainda está abrindo
function manda(linha) {
  const [que, ...v] = linha.split("\t");
  if (que !== "mexeu") avisos.set(["campo", "erro", "espera"].includes(que) ? "pin" : que, linha);
  diz(que, ...v).then(passa);
  if (que === "campo" && Number(v[1]) && !digitou) { digitou = true; diz("som").then((s) => console.log(`som na primeira tecla: ${s}`)); }
  if (que === "sai") setTimeout(() => app.exit(0), 200);  // o Windows já trocou de tela: só dá tempo de o som sair de leve
}
const diz = (...o) => principal?.webContents.executeJavaScript(`globalThis.bloqueio?.(${JSON.stringify(o).slice(1, -1)})`).catch(() => null) ?? Promise.resolve(null);
/** O que a página devolve, a chegada (fundo/chegada.cjs) lê aqui: ela roda na conta da pessoa, e desta pasta só pode ler. */
function passa(p) {
  const texto = JSON.stringify(p);
  if (p && texto.length < 2000) try { fs.writeFileSync(path.join(PASSAGEM, "agora.json"), texto); } catch { /* sem ele a chegada começa do zero */ }
}

/** Clareia por cima do que estiver atrás: o preto do vigia, ou a tela do Windows no PC recém-ligado. */
function clareia(wins, i = 1) {
  for (const w of wins) if (!w.isDestroyed()) w.setOpacity(1 - (1 - i / 30) ** 2);
  if (i < 30) setTimeout(clareia, 20, wins, i + 1);
}

function abre() {
  const velhas = BrowserWindow.getAllWindows(), dono = screen.getPrimaryDisplay();
  const novas = screen.getAllDisplays().map((d) => new Promise((ok) => {
    const win = new BrowserWindow({ ...d.bounds, opacity: 0, show: false, frame: false, thickFrame: false, resizable: false, focusable: false, skipTaskbar: true, backgroundColor: "#000", webPreferences: { backgroundThrottling: false } });
    win.setBounds(d.bounds);  // ela nasce sem o pedaço da barra do Windows
    win.setAlwaysOnTop(true, "screen-saver");
    win.webContents.on("did-fail-load", desiste);
    win.webContents.once("did-finish-load", async () => {
      win.showInactive();  // no ar, mas transparente, até a página desenhar o primeiro quadro
      setTimeout(ok, 3000, win);  // com o monitor apagado ele não vem
      if (await win.webContents.executeJavaScript("globalThis.pronta") !== true) desiste();  // a página não veio
      ok(win);
    });
    if (d.id === dono.id) {
      principal = win;
      win.webContents.on("did-finish-load", () => { for (const a of [...avisos.values()]) manda(a); });
    }
    win.loadURL(`${MESA}/desk/bloqueio.html${d.id === dono.id ? "" : `?lado=${d.bounds.x < dono.bounds.x ? "e" : "d"}`}`);
  }));
  Promise.all(novas).then((wins) => {
    clareia(wins);
    mostrou = true;
    setTimeout(() => { for (const v of velhas) v.destroy(); }, 700);
  });
}

let resto = "";
const entrada = fs.createReadStream("", { fd: 0, encoding: "utf8" });  // o process.stdin do Electron no Windows vem sempre vazio
entrada.on("data", (d) => { const linhas = (resto + d).split("\n"); resto = linhas.pop(); linhas.forEach(manda); });
for (const fim of ["end", "error"]) entrada.on(fim, () => app.exit(0));  // o vigia saiu: sai junto
app.on("window-all-closed", () => {});
app.on("child-process-gone", (_e, d) => console.log(`caiu ${d.type} ${d.reason} ${d.exitCode}`));

app.whenReady().then(() => {
  fs.mkdirSync(PASSAGEM, { recursive: true });
  const ligada = direto(`${MESA}/desk/bloqueio.html`, 900).then((r) => r.ok, () => false);
  protocol.handle("http", (req) => pega(req, ligada));
  // roda como SYSTEM: só fala com a Mesa e com as capas do YouTube, e não abre nem baixa nada
  session.defaultSession.webRequest.onBeforeRequest((d, ok) => ok({ cancel: !/^(https?|ws):\/\/127\.0\.0\.1:8070\/|^https:\/\/i\.ytimg\.com\/|^(data|blob|devtools):/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((_w, _p, ok) => ok(false));
  session.defaultSession.on("will-download", (e) => e.preventDefault());
  app.on("web-contents-created", (_e, w) => { w.setWindowOpenHandler(() => ({ action: "deny" })); w.on("will-navigate", (e) => e.preventDefault()); });
  abre();
  for (const ev of ["display-added", "display-removed", "display-metrics-changed"]) screen.on(ev, (_e, _d, mudou) => {
    if (String(mudou) === "workArea") return;  // só a barra do Windows
    clearTimeout(timer);
    timer = setTimeout(abre, 800);
  });
  // sinal de vida pro vigia: só com a página na tela e respondendo. Parou de vir, ele tira esta da frente
  setInterval(() => { if (mostrou) principal.webContents.executeJavaScript("Boolean(globalThis.bloqueio)").then((sim) => sim && console.log("viva"), () => {}); }, 500);
});
