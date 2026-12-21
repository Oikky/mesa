// Microfone da Noru: o que ela ouve, no jeito do EQ do teclado. Fala direto com o cérebro dela
// (ws://127.0.0.1:12500), que aplica o ajuste antes de reconhecer a fala.
import { CSS } from "./teq.js";
import { $, h, icon } from "./ui.js";

const TIPOS = [["hp", "Corta graves"], ["lp", "Corta agudos"], ["pk", "Sino"], ["ls", "Prateleira grave"], ["hs", "Prateleira aguda"], ["no", "Vale"]];
const COM_GANHO = ["pk", "ls", "hs"];
const DB_MIN = -30, DB_MAX = 24;
const xDe = (f) => Math.log(f / 20) / Math.log(400);  // 0..1, de 20 Hz a 8 kHz (o mic vai até aí)
const fDe = (x) => 20 * 400 ** Math.min(1, Math.max(0, x));
const limita = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function meq(ctx) {
  let painel = null, ws = null, ajuste = null, curva = [], barras = [], nivel = -100, sel = 0, fila = 0;

  const manda = (extra) => ws?.readyState === 1 && ws.send(JSON.stringify({ type: "mic", ...extra }));
  const salva = () => { fila ||= setTimeout(() => { fila = 0; manda({ ajuste }); }, 50); pinta(); };

  function liga() {
    ws = new WebSocket("ws://127.0.0.1:12500");
    ws.onopen = () => { $(painel, ".aviso").hidden = true; manda({ abrir: true }); };
    ws.onclose = () => { if (!painel) return; $(painel, ".aviso").hidden = false; setTimeout(() => painel && liga(), 2000); };
    ws.onmessage = (e) => {
      if (!painel) return;
      const m = JSON.parse(e.data);
      if (m.type === "mic") {
        if (!fila) ajuste = { ligado: m.ligado, ganho: m.ganho, minimo: m.minimo, bandas: m.bandas };
        curva = m.curva;
        pinta();
      } else if (m.type === "mic_som") { barras = m.b; nivel = m.nivel; grafico(); }
      else if (m.type === "mic_ouvi") $(painel, ".ouviu").textContent = m.texto ? `Ela ouviu: “${m.texto}”` : "Ela ouviu um som, mas não entendeu nada.";
      else if (m.type === "mic_audio") toca(m.audio);
    };
  }

  function toca(b64) {
    const pcm = new Int16Array(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer);
    const audio = new AudioContext(), buf = audio.createBuffer(1, pcm.length, 16000), fonte = audio.createBufferSource();
    buf.getChannelData(0).set(Float32Array.from(pcm, (v) => v / 32768));
    fonte.buffer = buf;
    fonte.connect(audio.destination);
    const grava = $(painel, '[data-k="gravar"]');
    grava.textContent = "Tocando…";
    fonte.onended = () => { audio.close(); grava.textContent = "Gravar 5 s e ouvir"; grava.disabled = false; };
    fonte.start();
  }

  function abre() {
    if (painel) return;
    painel = h("div", "teq");
    painel.setAttribute("role", "dialog");
    painel.setAttribute("aria-label", "Microfone da Noru");
    painel.innerHTML = `<style>${CSS}</style><div class="teq-caixa">
      <header><h2>MICROFONE DA NORU</h2><span class="aviso" hidden>A Noru está desligada.</span>
        <button data-k="gravar">Gravar 5 s e ouvir</button>
        <button data-k="mais">${icon("plus")} Ponto</button>
        <button data-k="padrao">Padrão</button>
        <button data-k="fechar" aria-label="Fechar">${icon("x")}</button></header>
      <canvas aria-label="O que o microfone ouve: arraste os pontos e a linha do mínimo"></canvas>
      <div class="ouviu" style="min-height:1.3em;color:#ffd08a">Fale alguma coisa pra ver o que ela entende.</div>
      <div class="linha">${TIPOS.map(([k, n]) => `<button data-tipo="${k}">${n}</button>`).join("")}</div>
      <div class="linha">
        <label>Largura (Q) <input type="range" min="0.2" max="12" step="0.01" data-s="q"><output></output></label>
        <span class="inc">${[12, 24, 48].map((v) => `<button data-inc="${v}">${v} dB/oit</button>`).join(" ")}</span>
        <button data-k="ligado">Ligado</button>
        <button data-k="tira">Remover</button>
      </div>
      <div class="linha">
        <label>Volume <input type="range" min="-12" max="24" step="0.5" data-s="ganho"><output></output></label>
        <label title="abaixo disso ela não ouve nada">Mínimo pra te ouvir <input type="range" min="-70" max="-6" step="0.5" data-s="minimo"><output></output></label>
        <button data-k="mic" style="margin-left:auto"></button>
      </div></div>`;
    document.body.append(painel);
    painel.addEventListener("click", clique);
    painel.addEventListener("input", desliza);
    const tela = $(painel, "canvas");
    tela.addEventListener("mousedown", pega);
    tela.addEventListener("dblclick", (e) => { if (perto(e) < 0) novo(...ponto(e)); });
    ctx.tapar?.(true);  // o quarto 3D fica por cima do papel de parede: tira da frente
    liga();
  }

  function fecha() {
    painel?.remove();
    painel = null;
    ws?.close();
    ctx.tapar?.(false);
  }

  function novo(f, g) {
    if (!ajuste || ajuste.bandas.length >= 12) return;
    ajuste.bandas.push({ tipo: "pk", f, g, q: 2, inc: 12, on: true });
    sel = ajuste.bandas.length - 1;
    salva();
  }

  function clique(e) {
    if (e.target === painel) return fecha();  // clicou fora
    const b = e.target.closest("button");
    if (!b) return;
    const k = b.dataset.k, atual = ajuste?.bandas[sel];
    if (k === "fechar") return fecha();
    if (!ajuste) return;
    if (k === "gravar") { b.disabled = true; b.textContent = "Gravando… fale"; return manda({ gravar: true }); }
    if (k === "padrao") { sel = 0; return manda({ padrao: true }); }
    if (k === "mais") return novo(300, 0);
    if (k === "mic") { ajuste.ligado = !ajuste.ligado; return salva(); }
    if (!atual) return;
    if (k === "ligado") atual.on = !atual.on;
    if (k === "tira") { ajuste.bandas.splice(sel, 1); sel = Math.max(0, sel - 1); }
    if (b.dataset.tipo) { atual.tipo = b.dataset.tipo; atual.on = true; }
    if (b.dataset.inc) atual.inc = Number(b.dataset.inc);
    salva();
  }

  function desliza(e) {
    const s = e.target.dataset.s;
    if (!ajuste || !s) return;
    if (s === "q") { if (ajuste.bandas[sel]) ajuste.bandas[sel].q = Number(e.target.value); }
    else ajuste[s] = Number(e.target.value);
    salva();
  }

  const altura = (db, H) => ((DB_MAX - db) / (DB_MAX - DB_MIN)) * H;
  const escala = (db) => limita((db + 70) / 64, 0, 1);  // a mesma das barras
  const yLinha = (v, H) => limita(H - v * H, 16, H - 22);  // sem cair em cima dos números de Hz
  const no = (b, W, H) => [limita(xDe(b.f) * W, 14, W - 14), altura(COM_GANHO.includes(b.tipo) ? b.g : 0, H)];
  function ponto(e) {
    const r = $(painel, "canvas").getBoundingClientRect();
    return [Math.round(fDe((e.clientX - r.left) / r.width)),
      Math.round(limita(DB_MAX - ((e.clientY - r.top) / r.height) * (DB_MAX - DB_MIN), -24, 24) * 2) / 2];
  }
  function perto(e) {
    const r = $(painel, "canvas").getBoundingClientRect();
    const dist = (ajuste?.bandas || []).map((b) => { const [x, y] = no(b, r.width, r.height); return Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top)); });
    if (dist[sel] < 28) return sel;
    const i = dist.indexOf(Math.min(...dist));
    return dist[i] < 28 ? i : -1;
  }

  // arrasta um ponto; fora dos pontos, perto da linha azul, arrasta o mínimo
  function pega(e) {
    if (!ajuste) return;
    const tela = e.currentTarget, r = tela.getBoundingClientRect(), i = perto(e);
    const naLinha = Math.abs(e.clientY - r.top - yLinha(escala(ajuste.minimo), r.height)) <= 16;
    if (i < 0 && !naLinha) return;
    if (i >= 0) { sel = i; pinta(); }
    const x0 = e.clientX, y0 = e.clientY;
    let andou = false;
    const move = (m) => {
      andou ||= Math.hypot(m.clientX - x0, m.clientY - y0) > 4;
      if (!andou) return;
      if (i < 0) ajuste.minimo = Math.round(limita((1 - (m.clientY - r.top) / r.height) * 64 - 70, -70, -6) * 2) / 2;
      else {
        const b = ajuste.bandas[i], [f, g] = ponto(m);
        b.f = f;
        b.on = true;
        if (COM_GANHO.includes(b.tipo)) b.g = g;
      }
      salva();
    };
    const solta = () => { removeEventListener("mousemove", move); removeEventListener("mouseup", solta); };
    addEventListener("mousemove", move);
    addEventListener("mouseup", solta);
  }

  function grafico() {
    if (!painel || !ajuste) return;
    const tela = $(painel, "canvas"), r = tela.getBoundingClientRect(), k = devicePixelRatio, W = r.width, H = r.height;
    if (tela.width !== Math.round(W * k)) { tela.width = Math.round(W * k); tela.height = Math.round(H * k); }
    const g = tela.getContext("2d");
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#fff2";
    barras.forEach((v, i) => g.fillRect((i / barras.length) * W + 1, H - v * H, W / barras.length - 2, v * H));
    g.font = "12px 'IBM Plex Mono', monospace";
    for (const f of [50, 100, 200, 300, 500, 1000, 2000, 3000, 5000]) {
      g.fillStyle = "#fff1";
      g.fillRect(xDe(f) * W, 0, 1, H);
      g.fillStyle = "#888";
      g.fillText(f >= 1000 ? `${f / 1000}k` : f, xDe(f) * W + 3, H - 5);
    }
    g.fillStyle = "#fff3";
    g.fillRect(0, altura(0, H), W, 1);
    g.beginPath();
    curva.forEach((db, i) => g[i ? "lineTo" : "moveTo"]((i / (curva.length - 1)) * W, altura(Math.max(DB_MIN - 6, db), H)));
    g.strokeStyle = "#fff";
    g.lineWidth = 2;
    g.stroke();
    const ouvindo = nivel >= ajuste.minimo || ajuste.minimo <= -70;
    [[escala(nivel), ouvindo ? "#ffd08a" : "#777", "ouvindo agora", 8], [escala(ajuste.minimo), "#7fb4ff", ajuste.minimo <= -70 ? "mínimo: desligado (arraste pra cima)" : `mínimo pra te ouvir ${ajuste.minimo} dB`, 240]]
      .forEach(([v, cor, nome, recuo]) => {
        const y = yLinha(v, H);
        g.fillStyle = cor;
        g.fillRect(0, y, W, 2);
        g.textAlign = "right";
        g.fillText(nome, W - recuo, y - 4);
        g.textAlign = "left";
      });
    ajuste.bandas.forEach((b, i) => {
      const [x, y] = no(b, W, H);
      g.beginPath();
      g.arc(x, y, 12, 0, 2 * Math.PI);
      g.globalAlpha = b.on ? 1 : .4;
      g.fillStyle = i === sel ? "#fff" : "#222";
      g.fill();
      g.strokeStyle = "#fff";
      g.stroke();
      g.fillStyle = i === sel ? "#000" : "#fff";
      g.textAlign = "center";
      g.fillText(i + 1, x, y + 4);
      g.textAlign = "left";
      g.globalAlpha = 1;
    });
  }

  function pinta() {
    if (!painel || !ajuste) return;
    sel = limita(sel, 0, Math.max(0, ajuste.bandas.length - 1));
    const b = ajuste.bandas[sel];
    const aperta = (q, on) => painel.querySelectorAll(q).forEach((x) => x.setAttribute("aria-pressed", String(on(x))));
    aperta("[data-tipo]", (x) => x.dataset.tipo === b?.tipo);
    aperta("[data-inc]", (x) => Number(x.dataset.inc) === b?.inc);
    aperta('[data-k="ligado"]', () => Boolean(b?.on));
    $(painel, ".inc").hidden = !["hp", "lp"].includes(b?.tipo);
    const poe = (s, valor, texto) => { const x = $(painel, `[data-s="${s}"]`); x.value = valor; x.nextElementSibling.textContent = texto; };
    poe("q", b?.q ?? 1, b ? b.q.toFixed(2) : "");
    poe("ganho", ajuste.ganho, `${ajuste.ganho > 0 ? "+" : ""}${ajuste.ganho} dB`);
    poe("minimo", ajuste.minimo, ajuste.minimo <= -70 ? "desligado" : `${ajuste.minimo} dB`);
    const mic = $(painel, '[data-k="mic"]');
    mic.textContent = ajuste.ligado ? "Microfone ligado" : "Microfone MUDO";
    mic.setAttribute("aria-pressed", String(!ajuste.ligado));
    grafico();
  }

  return { abre };
}
