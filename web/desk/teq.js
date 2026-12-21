// EQ do teclado: paramétrico como o de uma mesa digital, por cima da tela do meio. Só muda o que o
// teclado escuta; "ouvir" filtra o som de verdade (Equalizer APO) enquanto estiver ligado.
// O Wallpaper Engine só repassa clicar, arrastar e segurar: nada aqui depende de roda ou teclado.
import { $, h, icon } from "./ui.js";

const TIPOS = [["hp", "Corta graves"], ["lp", "Corta agudos"], ["pk", "Sino"], ["ls", "Prateleira grave"], ["hs", "Prateleira aguda"], ["no", "Vale"], ["fino", "Só esta freq."]];
const COM_GANHO = ["pk", "ls", "hs", "fino"];
const CHIPS = [30, 40, 50, 60, 75, 90, 100, 150, 250, 1000, 5000];
const DB_MIN = -30, DB_MAX = 24;
const xDe = (f) => Math.log(f / 20) / Math.log(1000);  // 0..1, de 20 Hz a 20 kHz
const fDe = (x) => 20 * 1000 ** Math.min(1, Math.max(0, x));
const hz = (f) => (f >= 1000 ? `${(f / 1000).toFixed(f >= 10000 ? 0 : 1)} kHz` : `${Math.round(f)} Hz`);

export const CSS = `
.teq { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; background: #000a; font-size: calc(var(--cm) * .6); }
.teq-caixa { width: 68%; height: 95%; overflow: auto; display: flex; flex-direction: column; gap: .8em; padding: 1.1em 1.3em; background: #0d0d0f; border: 1px solid #fff1; border-radius: 1.2em; box-shadow: 0 1em 4em #000c; color: #eee; }
.teq header, .teq .linha { display: flex; align-items: center; gap: .5em; flex-wrap: wrap; }
.teq h2 { margin: 0 auto 0 0; font: 600 1em "IBM Plex Mono", monospace; letter-spacing: .12em; }
.teq button { font: inherit; font-size: .85em; color: inherit; background: #1b1b1f; border: 1px solid #fff1; border-radius: .6em; padding: .45em .8em; min-height: 2.4em; }
.teq button:hover { background: #26262b; }
.teq button[aria-pressed="true"] { background: #fff; color: #000; }
.teq .passos { display: grid; gap: .3em; }
.teq .passo { display: grid; grid-template-columns: 5em repeat(16, 1fr); gap: .25em; align-items: center; font: .8em "IBM Plex Mono", monospace; }
.teq .passo button { padding: 0; min-height: 2em; }
.teq .passo button:nth-of-type(4n+1) { border-color: #fff5; }
.teq .passo button.liga { margin-left: -.3em; border-left: 0; border-top-left-radius: 0; border-bottom-left-radius: 0; }
.teq .passo button:has(+ .liga) { border-right: 0; border-top-right-radius: 0; border-bottom-right-radius: 0; }
.teq canvas { flex: 1; min-height: 12em; width: 100%; background: #060607; border-radius: .7em; cursor: crosshair; }
.teq label { display: flex; align-items: center; gap: .5em; font-size: .85em; color: #bbb; }
.teq input[type=range] { width: 11em; accent-color: #fff; }
.teq output { font: .85em "IBM Plex Mono", monospace; min-width: 5.5em; }
.teq .linha { min-height: 2.6em; }
.teq .aviso { font-size: .8em; color: #ffb4a8; }`;

export function teq(ctx) {
  let painel = null, bandas = [], curva = [], curvaMax = [], vivo = new Map(), espectro = [], linhas = [], sel = 0, ouvir = null, disparo = 0, fila = 0, tons = [], vol = .2, livre = 76, presas = { min: null, max: null }, filaLinhas = 0, presets = [], preset = null, sobre = null, mx = 0, my = 0, viva = null, bat = { on: false, bpm: 120, dur: 150, padroes: {} }, filaBat = 0, arrastou = false, so = 0, queda = 83, lenta = 500, base = 0, forca = 1, teto = 1;

  const manda = (extra) => ctx.send({ t: "teq", ...extra });
  // arrastando chegam dezenas de movimentos por segundo: manda no máximo 20
  const mandaBandas = () => { fila ||= setTimeout(() => { fila = 0; manda({ bandas, disparo, so, queda, lenta, base, forca, teto }); }, 50); };

  function abre() {
    if (painel) return;
    painel = h("div", "teq");
    painel.setAttribute("role", "dialog");
    painel.setAttribute("aria-label", "Equalizador do teclado");
    painel.innerHTML = `<style>${CSS}</style><div class="teq-caixa">
      <header><h2>EQ DO TECLADO</h2><span class="aviso" hidden></span>
        <button data-k="tudo" aria-pressed="false">Ouvir o que o teclado escuta</button>
        <button data-k="mais">${icon("plus")} Ponto</button>
        <button data-k="padrao">Padrão</button>
        <button data-k="fechar" aria-label="Fechar">${icon("x")}</button></header>
      <canvas aria-label="Gráfico do equalizador: arraste os pontos"></canvas>
      <div class="linha tipos">${TIPOS.map(([k, n]) => `<button data-tipo="${k}">${n}</button>`).join("")}</div>
      <div class="linha">
        <button data-hz="-1" aria-label="1 Hz a menos">−1 Hz</button><output class="valor"></output><button data-hz="1" aria-label="1 Hz a mais">+1 Hz</button>
        <label class="q">Largura (Q) <input type="range" min="-2.3" max="3.58" step="0.01" data-s="q"><output></output></label>
        <span class="inc">${[12, 24, 48, 72, 96].map((v) => `<button data-inc="${v}">${v} dB/oit</button>`).join(" ")}</span>
        <button data-k="ligado">Ligado</button>
        <button data-k="este">Ouvir este ponto</button>
        <button data-k="tira">Remover</button>
      </div>
      <div class="linha adapta">
        <label class="dyn">Adaptativo <input type="range" min="-24" max="24" step="0.1" data-s="dyn"><output></output></label>
        <label class="lim">A partir de <input type="range" min="-70" max="0" step="0.1" data-s="lim"><output></output></label>
        <output class="nivel"></output>
        <button data-k="auto" style="margin-left:auto">Linhas automáticas</button>
        <label>Só batida <input type="range" min="0" max="1" step="0.001" data-s="so"><output></output></label>
        <label title="intensifica a batida">Força da batida <input type="range" min="1" max="4" step="0.01" data-s="forca"><output></output></label>
        <label title="velocidade da linha rápida">Queda da batida <input type="range" min="20" max="800" step="1" data-s="queda"><output></output></label>
        <label>Disparo <input type="range" min="0" max="0.8" step="0.001" data-s="disparo"><output></output></label>
        <label title="quanto a linha da base demora">Base lenta <input type="range" min="20" max="2000" step="1" data-s="lenta"><output></output></label>
        <label title="brilho da base">Força da base <input type="range" min="0" max="1" step="0.001" data-s="base"><output></output></label>
        <label title="até onde a base vai, entre as linhas de mínimo e máximo">Teto da base <input type="range" min="0" max="1" step="0.001" data-s="teto"><output></output></label>
      </div>
      <div class="linha"><b>PRESETS</b><span class="presets" style="display:contents"></span>
        <button data-k="salvar">Salvar preset</button><button data-k="apagar">Apagar este</button>
      </div>
      <div class="linha tom"><b>TOM DE TESTE</b>
        ${CHIPS.map((f) => `<button data-tom="${f}">${f >= 1000 ? `${f / 1000}k` : f}</button>`).join("")}
        <button data-k="noponto">No ponto</button>
        <button data-k="parar">Parar tom</button>
      </div>
      <div class="linha tom">
        <label>Outra <input type="range" min="0" max="1" step="0.001" data-s="livre"></label>
        <button data-l="-1" aria-label="1 Hz a menos">−1 Hz</button><output class="hzl"></output><button data-l="1" aria-label="1 Hz a mais">+1 Hz</button>
        <button data-k="livre">Tocar essa</button>
        <label style="margin-left:auto">Volume do tom <input type="range" min="0" max="1" step="0.001" data-s="vol"><output></output></label>
      </div>
      <div class="ligados" style="font-size:.8em;color:#ffd08a;min-height:1.2em"></div>
      <div class="linha"><b>BATERIA</b>
        <button data-k="bateria"></button>
        <label>BPM <input type="range" min="40" max="240" step="1" data-s="bpm"><output></output></label>
        <label>Toque <input type="range" min="30" max="600" step="1" data-s="dur"><output></output></label>
        <span class="dica" style="font-size:.8em;color:#888">ligue frequências no tom de teste e marque os passos</span>
      </div>
      <div class="passos"></div></div>`;
    document.body.append(painel);
    painel.addEventListener("click", clique);
    painel.addEventListener("mousedown", (e) => { const p = e.target.closest("[data-passo]"); if (p) arrasta(p); });
    painel.addEventListener("input", desliza);
    // o mouse em cima de quê: a rodinha do papel de parede chega pelo servidor, sem posição
    painel.addEventListener("mousemove", (e) => { sobre = e.target; mx = e.clientX; my = e.clientY; });
    painel.addEventListener("wheel", (e) => {  // aberto num navegador
      e.preventDefault();
      sobre = e.target; mx = e.clientX; my = e.clientY;
      roda(-Math.sign(e.deltaY || e.deltaX), e.shiftKey);
    }, { passive: false });
    const tela = $(painel, "canvas");
    tela.addEventListener("mousedown", pega);
    tela.addEventListener("dblclick", (e) => { if (perto(e) < 0) novo(...ponto(e)); });
    ctx.tapar?.(true);
    manda({ abrir: true });
  }

  function fecha() {
    ctx.tapar?.(false);
    manda({ abrir: false });
    painel?.remove();
    painel = null;
  }

  function novo(f, g) {
    if (bandas.length >= 12) return;
    bandas.push({ tipo: "pk", f, g, q: 2, inc: 12, on: true, dyn: 0, lim: -30 });
    sel = bandas.length - 1;
    mandaBandas();
    pinta();
  }

  const alterna = (f) => manda({ tons: tons.includes(f) ? tons.filter((x) => x !== f) : [...tons, f] });
  // a frequência "livre" muda: se estava tocando, o tom vai junto
  function mudaLivre(f) {
    f = Math.min(20000, Math.max(20, Math.round(f)));
    if (tons.includes(livre)) { tons = [...new Set(tons.map((x) => (x === livre ? f : x)))]; manda({ tons }); }
    livre = f;
    pinta();
  }

  // o padrão e os controles da bateria: a tela manda, no máximo 20x por segundo
  function mandaBateria() {
    filaBat ||= setTimeout(() => { filaBat = 0; manda({ bateria: bat }); }, 50);
    pinta();
  }
  const padraoDe = (f) => bat.padroes[f] ?? "1000".repeat(4);
  // passo "2" segura o anterior; sem nada antes, vira começo de nota
  function guarda(f, p) {
    bat.padroes = { ...bat.padroes, [f]: p.map((v, i) => (v === "2" && p[(i + 15) % 16] === "0" ? "1" : v)).join("") };
    mandaBateria();
  }
  function marca(f, k) {
    const p = [...padraoDe(f)];
    p[k] = p[k] === "0" ? "1" : "0";
    guarda(f, p);
  }
  // arrastar na linha da bateria: do primeiro ao último passo vira uma nota contínua
  function arrasta(botao) {
    const f = botao.parentElement.dataset.f, de = Number(botao.dataset.passo), antes = padraoDe(f);
    let ate = de;
    arrastou = false;
    const move = (m) => {
      const alvo = document.elementFromPoint(m.clientX, m.clientY)?.closest("[data-passo]");
      if (!alvo || alvo.parentElement.dataset.f !== f || Number(alvo.dataset.passo) === ate) return;
      ate = Number(alvo.dataset.passo);
      arrastou = true;
      const p = [...antes], a = Math.min(de, ate), b = Math.max(de, ate);
      for (let i = a; i <= b; i++) p[i] = i === a ? "1" : "2";
      guarda(f, p);
    };
    const solta = () => {
      removeEventListener("mousemove", move);
      removeEventListener("mouseup", solta);
      setTimeout(() => { arrastou = false; });  // o clique que vem junto com o soltar já passou
    };
    addEventListener("mousemove", move);
    addEventListener("mouseup", solta);
  }

  function clique(e) {
    if (e.target === painel) return fecha();  // clicou fora
    const b = e.target.closest("button");
    if (!b) return;
    const atual = bandas[sel], k = b.dataset.k;
    if (k === "fechar") return fecha();
    if (k === "tudo") return manda({ ouvir: ouvir === "tudo" ? null : "tudo" });
    if (k === "padrao") { sel = 0; return manda({ padrao: true }); }
    if (k === "mais") return novo(250, 0);
    if (k === "auto") return manda({ linhas: null });
    if (k === "salvar") return manda({ salvar: true });
    if (k === "apagar") return preset !== null && manda({ apagar: preset });
    if (b.dataset.preset) return manda({ usar: Number(b.dataset.preset) });
    if (b.dataset.tom) return alterna(Number(b.dataset.tom));
    if (b.dataset.l) return mudaLivre(livre + Number(b.dataset.l));
    if (k === "livre") return alterna(livre);
    if (k === "parar") return manda({ tons: [] });
    if (k === "bateria") { bat.on = !bat.on; return mandaBateria(); }
    if (b.dataset.passo) return arrastou || marca(b.parentElement.dataset.f, Number(b.dataset.passo));
    if (k === "noponto") return atual && alterna(Math.round(atual.f));
    if (!atual) return;
    if (b.dataset.hz) atual.f = Math.min(20000, Math.max(20, Math.round(atual.f) + Number(b.dataset.hz)));
    if (k === "este") return manda({ ouvir: ouvir === sel ? null : sel });
    if (k === "ligado") atual.on = !atual.on;
    if (k === "tira") {
      bandas.splice(sel, 1);
      sel = Math.max(0, sel - 1);
      return manda({ bandas, ouvir: null });  // o número do ponto ouvido mudou
    }
    if (b.dataset.tipo) atual.tipo = b.dataset.tipo;
    if (b.dataset.inc) atual.inc = Number(b.dataset.inc);
    mandaBandas();
    pinta();
  }

  function desliza(e) {
    const s = e.target.dataset.s;
    if (s === "livre") return mudaLivre(fDe(Number(e.target.value)));
    if (s === "vol") { vol = Number(e.target.value); manda({ vol }); return pinta(); }
    if (s === "bpm" || s === "dur") { bat[s] = Number(e.target.value); return mandaBateria(); }
    if (s === "so") so = Number(e.target.value);
    else if (s === "queda") queda = Number(e.target.value);
    else if (s === "lenta") lenta = Number(e.target.value);
    else if (s === "base") base = Number(e.target.value);
    else if (s === "forca") forca = Number(e.target.value);
    else if (s === "teto") { teto = Number(e.target.value); base ||= .4; }  // mexeu no teto: a base liga
    else if (s === "disparo") {
      disparo = Number(e.target.value);
      if (presas.min !== null) manda({ linhas: { ...presas, min: null } });  // o controle volta a mandar no mínimo
    }
    else if (!bandas[sel]) return;
    else if (s === "q") bandas[sel].q = Math.round(2 ** Number(e.target.value) * 100) / 100;
    else bandas[sel][s] = Number(e.target.value);  // dyn e lim
    mandaBandas();
    pinta();
  }

  // ---- gráfico ----
  const altura = (db, alt) => ((DB_MAX - db) / (DB_MAX - DB_MIN)) * alt;
  const no = (b, r) => [Math.min(r.width - 14, Math.max(14, xDe(b.f) * r.width)), altura(COM_GANHO.includes(b.tipo) ? b.g : 0, r.height)];
  function ponto(e) {
    const r = e.currentTarget.getBoundingClientRect?.() ?? $(painel, "canvas").getBoundingClientRect();
    const db = DB_MAX - ((e.clientY - r.top) / r.height) * (DB_MAX - DB_MIN);
    return [Math.round(fDe((e.clientX - r.left) / r.width)), Math.round(Math.max(-24, Math.min(24, db)) * 2) / 2];
  }
  function perto(e) {
    const r = $(painel, "canvas").getBoundingClientRect();
    const dist = bandas.map((b) => { const [x, y] = no(b, r); return Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top)); });
    // o selecionado ganha quando dois pontos estão um em cima do outro
    if (dist[sel] < 28) return sel;
    const i = dist.indexOf(Math.min(...dist));
    return dist[i] < 28 ? i : -1;
  }
  // linha de mínimo ou de máximo embaixo do mouse: [nome, posição em `linhas`]
  function linhaPerto(clientY) {
    const r = $(painel, "canvas").getBoundingClientRect(), y = clientY - r.top;
    const perto = [["min", 1], ["max", 2], ["teto", 4]].filter(([, i]) => linhas[i] !== undefined)
      .map(([nome, i]) => {
        const ly = (1 - linhas[i]) * r.height;
        // o teto em cima de outra linha: pega ele quem vem de dentro da faixa
        const vies = nome === "teto" ? ((y > ly) === (teto > .5) ? -.5 : .5) : 0;
        return [nome, i, Math.abs(y - ly) + vies];
      }).sort((a, b) => a[2] - b[2])[0];
    return perto && perto[2] <= 14 ? perto : null;
  }
  // prende a linha nesse valor (dB), na escala de altura() do teclado.py
  function prende(nome, i, db) {
    if (nome === "teto") {  // anda só entre o mínimo e o máximo
      const [min, max] = [linhas[1], linhas[2]];
      teto = max > min ? Math.round(Math.max(0, Math.min(1, ((db + 70) / 64 - min) / (max - min))) * 1000) / 1000 : 1;
      linhas[i] = min + (max - min) * teto;
      base ||= .4;
      mandaBandas();
      return pinta();
    }
    db = Math.round(Math.max(-70, Math.min(-6, db)) * 10) / 10;
    presas = { ...presas, [nome]: db };
    linhas[i] = (db + 70) / 64;
    filaLinhas ||= setTimeout(() => { filaLinhas = 0; manda({ linhas: presas }); }, 50);
    pinta();
  }

  // rodinha: 1 em 1 (dB, %), com shift 0,1
  function roda(d, shift) {
    if (!painel || !d || !sobre?.isConnected) return;
    if (sobre.tagName === "CANVAS") {
      const i = perto({ clientX: mx, clientY: my });
      if (i >= 0) {
        const b = bandas[(sel = i)];
        if (COM_GANHO.includes(b.tipo)) b.g = Math.round(Math.max(-24, Math.min(24, b.g + d * (shift ? .1 : 1))) * 10) / 10;
        mandaBandas();
        return pinta();
      }
      const l = linhaPerto(my);
      if (l) prende(l[0], l[1], (presas[l[0]] ?? linhas[l[1]] * 64 - 70) + d * (shift ? .1 : 1));
      return;
    }
    const range = sobre.closest("label")?.querySelector("input[type=range]");
    if (!range) return;
    const s = range.dataset.s;
    if (s === "livre") return mudaLivre(livre + d);
    const [um, fino] = { dyn: [1, .1], lim: [1, .1], bpm: [1, 1], dur: [10, 1], disparo: [.01, .001], so: [.01, .001], queda: [10, 1], lenta: [50, 5], base: [.01, .001], forca: [.1, .01], teto: [.01, .001], vol: [.01, .001], q: [.1, .03] }[s];
    range.value = Number(range.value) + d * (shift ? fino : um);
    range.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // arrastar a linha de mínimo ou de máximo prende ela onde soltar
  function pegaLinha(e) {
    const tela = e.currentTarget, l = linhaPerto(e.clientY);
    if (!l) return;
    const move = (m) => {
      const r = tela.getBoundingClientRect();
      prende(l[0], l[1], Math.max(0, Math.min(1, 1 - (m.clientY - r.top) / r.height)) * 64 - 70);
    };
    const solta = () => { removeEventListener("mousemove", move); removeEventListener("mouseup", solta); };
    addEventListener("mousemove", move);
    addEventListener("mouseup", solta);
  }

  function pega(e) {
    const i = perto(e);
    if (i < 0) return pegaLinha(e);
    sel = i;
    pinta();
    const tela = e.currentTarget, x0 = e.clientX, y0 = e.clientY;
    let andou = false;
    const move = (m) => {
      andou ||= Math.hypot(m.clientX - x0, m.clientY - y0) > 4;
      if (!andou) return;
      const r = tela.getBoundingClientRect(), b = bandas[sel];
      b.f = Math.round(fDe((m.clientX - r.left) / r.width));
      const db = DB_MAX - ((m.clientY - r.top) / r.height) * (DB_MAX - DB_MIN);
      if (COM_GANHO.includes(b.tipo)) b.g = Math.round(Math.max(-24, Math.min(24, db)) * 2) / 2;
      mandaBandas();
      pinta();
    };
    const solta = () => { removeEventListener("mousemove", move); removeEventListener("mouseup", solta); };
    addEventListener("mousemove", move);
    addEventListener("mouseup", solta);
  }

  function grafico() {
    const tela = $(painel, "canvas"), r = tela.getBoundingClientRect(), k = devicePixelRatio;
    if (tela.width !== Math.round(r.width * k)) { tela.width = Math.round(r.width * k); tela.height = Math.round(r.height * k); }
    const g = tela.getContext("2d"), W = r.width, H = r.height;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, W, H);
    g.fillStyle = "#fff2";
    espectro.forEach((v, i) => g.fillRect((i / espectro.length) * W + 1, H - v * H, W / espectro.length - 2, v * H));
    g.font = "12px 'IBM Plex Mono', monospace";
    g.fillStyle = "#ffd08a";
    for (const f of tons) g.fillRect(xDe(f) * W - 1, 0, 2, H);
    for (const f of [30, 50, 75, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      g.fillStyle = "#fff1";
      g.fillRect(xDe(f) * W, 0, 1, H);
      g.fillStyle = "#888";
      g.fillText(f >= 1000 ? `${f / 1000}k` : f, xDe(f) * W + 3, H - 5);
    }
    for (const db of [12, 0, -12, -24]) {
      g.fillStyle = db ? "#fff1" : "#fff4";
      g.fillRect(0, altura(db, H), W, 1);
      g.fillStyle = "#888";
      g.fillText(`${db > 0 ? "+" : ""}${db} dB`, 4, altura(db, H) - 3);
    }
    const px = (c, i) => (i / (c.length - 1)) * W, py = (db) => altura(Math.max(DB_MIN - 6, db), H);
    const traca = (c) => { g.beginPath(); c.forEach((db, i) => g[i ? "lineTo" : "moveTo"](px(c, i), py(db))); };
    const escolhido = bandas[sel];
    const adapta = escolhido?.on && escolhido.dyn && COM_GANHO.includes(escolhido.tipo) ? escolhido : null;
    if (adapta) regiao(g, adapta, W, H);
    if (viva) {  // a linha se mexe com os adaptativos: a parada fica apagada e a diferença, pintada
      g.beginPath();
      curva.forEach((db, i) => g[i ? "lineTo" : "moveTo"](px(curva, i), py(db)));
      for (let i = viva.length - 1; i >= 0; i--) g.lineTo(px(viva, i), py(viva[i]));
      g.fillStyle = "#ffd08a40";
      g.fill();
      traca(curva);
      g.strokeStyle = "#fff5";
      g.lineWidth = 1;
      g.stroke();
    }
    traca(viva || curva);
    g.strokeStyle = "#fff";
    g.lineWidth = 2;
    g.stroke();
    // força do som que o teclado ouve (mesma escala das barras): agora, onde a luz começa a subir e onde fica máxima
    [["ouvindo agora: batida", "#ffd08a", []], ["mínimo: começa a acender", "#7fb4ff", [8, 6]], ["máximo: luz cheia", "#ff8a80", [8, 6]],
     ["ouvindo agora: base", "#9be29b", []],
     ["teto da base", "#9be29b", [8, 6]]]
      .forEach(([nome, cor, traco], i) => {
        if (linhas[i] === undefined) return;
        const y = Math.min(H - 2, Math.max(14, H - linhas[i] * H));
        g.fillStyle = cor;
        g.textAlign = "right";
        if (traco.length) for (let x = 0; x < W; x += 14) g.fillRect(x, y, 8, 2);
        else g.fillRect(0, y, W, 2);
        const preso = i === 1 ? presas.min : i === 2 ? presas.max : null;
        if (i > 2 && !base) nome = `${nome} (desligada)`;
        g.fillText(preso === null ? nome : `${nome} (fixa ${preso} dB)`, W - 8 - [220, 0, 0, 420, 620][i], y - 4);
        g.textAlign = "left";
      });
    if (bandas.some((b) => b.on && b.dyn && COM_GANHO.includes(b.tipo))) {  // até onde os adaptativos vão
      g.beginPath();
      curvaMax.forEach((db, i) => g[i ? "lineTo" : "moveTo"]((i / (curvaMax.length - 1)) * W, altura(Math.max(DB_MIN - 6, db), H)));
      g.setLineDash([5, 5]);
      g.strokeStyle = "#fff8";
      g.lineWidth = 1.5;
      g.stroke();
      g.setLineDash([]);
      g.strokeStyle = "#fff";
      g.lineWidth = 2;
    }
    bandas.forEach((b, i) => {
      const [x, y] = no(b, r);
      const agora = vivo.get(i);
      if (agora && b.dyn) {  // bolinha que anda com a força
        g.beginPath();
        g.arc(x, altura(agora[0], H), 5, 0, 2 * Math.PI);
        g.fillStyle = "#ffd08a";
        g.fill();
      }
      g.beginPath();
      g.arc(x, y, 12, 0, 2 * Math.PI);
      g.globalAlpha = b.on ? 1 : .4;
      g.fillStyle = i === sel ? "#fff" : "#222";
      g.fill();
      g.stroke();
      g.fillStyle = i === sel ? "#000" : "#fff";
      g.textAlign = "center";
      g.fillText(i + 1, x, y + 4);
      g.textAlign = "start";
      g.globalAlpha = 1;
    });
    if (adapta) detalhes(g, adapta, r);
  }

  // faixa do gráfico onde o ponto adaptativo mede a força (a mesma de teclado_eq.regiao)
  function regiao(g, b, W, H) {
    const passo = 48000 / 4096, meia = b.tipo === "fino" ? passo : Math.max(passo, b.f / (2 * b.q));
    const de = b.tipo === "ls" ? 20 : Math.max(20, b.tipo === "hs" ? b.f : b.f - meia);
    const ate = b.tipo === "hs" ? 20000 : b.tipo === "ls" ? b.f : b.f + meia;
    g.fillStyle = "#ffd08a18";
    g.fillRect(xDe(de) * W, 0, (xDe(ate) - xDe(de)) * W, H);
    g.fillStyle = "#ffd08a";
    g.textAlign = "center";
    g.fillText("região que ele mede", ((xDe(de) + xDe(ate)) / 2) * W, 14);
    g.textAlign = "left";
  }

  const sinal = (v) => `${v > 0 ? "+" : ""}${Math.round(v * 10) / 10}`;

  // tudo do ponto adaptativo selecionado: parado, agora, limite e a força que está mandando nele
  function detalhes(g, b, r) {
    const W = r.width, H = r.height, [x] = no(b, r), [ganho, forca] = vivo.get(sel) ?? [b.g, null];
    const esq = x < W / 2;  // os rótulos e o quadro vão pro lado com mais espaço
    const marcas = [["parado", b.g, "#fff"], ["no máximo", b.g + b.dyn, "#ff8a80"], ["agora", ganho, "#ffd08a"]];
    marcas.forEach(([nome, db, cor]) => {
      const y = altura(Math.max(DB_MIN, Math.min(DB_MAX, db)), H);
      g.fillStyle = cor;
      for (let i = 0; i < 70; i += 9) g.fillRect(esq ? x + 16 + i : x - 16 - i - 5, y, 5, 1);
      g.textAlign = esq ? "left" : "right";
      g.fillText(`${nome} ${sinal(db)} dB`, esq ? x + 92 : x - 92, y + 4);
    });
    g.textAlign = "left";
    const y0 = altura(b.g, H), y1 = altura(Math.max(DB_MIN, Math.min(DB_MAX, ganho)), H);
    if (Math.abs(y1 - y0) > 16) {  // seta do parado até onde está agora
      const s = Math.sign(y1 - y0);
      g.fillStyle = "#ffd08a";
      g.fillRect(x - 1.5, y0 + s * 12, 3, Math.abs(y1 - y0) - 20 > 0 ? (y1 - y0) - s * 20 : 0);
      g.beginPath();
      g.moveTo(x, y1);
      g.lineTo(x - 7, y1 - s * 10);
      g.lineTo(x + 7, y1 - s * 10);
      g.fill();
    }

    const L = 330, A = 118, bx = esq ? W - L - 10 : 10, by = H - A - 22;
    g.fillStyle = "#111114ee";
    g.fillRect(bx, by, L, A);
    g.strokeStyle = "#ffd08a66";
    g.lineWidth = 1;
    g.strokeRect(bx, by, L, A);
    const quanto = Math.round(Math.max(0, Math.min(1, (ganho - b.g) / b.dyn)) * 100);
    [[`PONTO ${sel + 1} · ${hz(b.f)} · ${b.dyn < 0 ? "diminui" : "aumenta"} com a força`, "#fff"],
      [`parado ${sinal(b.g)} dB  →  agora ${sinal(ganho)} dB`, "#ffd08a"],
      [`mexendo ${sinal(ganho - b.g)} de ${sinal(b.dyn)} dB (${quanto}%)`, "#ddd"],
      [`força ${forca ?? "-"} dB · começa ${b.lim} · total ${sinal(b.lim + 12).replace("+", "")}`, "#aaa"]]
      .forEach(([texto, cor], i) => { g.fillStyle = cor; g.fillText(texto, bx + 10, by + 20 + i * 19); });
    // medidor da força: a partir da 1ª marca ele age, na 2ª age por inteiro
    const nx = (db) => bx + 10 + (Math.max(0, Math.min(80, db + 70)) / 80) * (L - 20), my0 = by + A - 22;
    g.fillStyle = "#fff1";
    g.fillRect(bx + 10, my0, L - 20, 10);
    g.fillStyle = "#ffd08a33";
    g.fillRect(nx(b.lim), my0, nx(b.lim + 12) - nx(b.lim), 10);
    if (forca !== null) {
      g.fillStyle = forca > b.lim ? "#ffd08a" : "#888";
      g.fillRect(bx + 10, my0 + 2, nx(forca) - bx - 10, 6);
    }
    g.fillStyle = "#fff";
    g.fillRect(nx(b.lim), my0 - 3, 2, 16);
    g.fillStyle = "#ff8a80";
    g.fillRect(nx(b.lim + 12), my0 - 3, 2, 16);
    g.strokeStyle = "#fff";
    g.lineWidth = 2;
  }

  // força da região do ponto selecionado, pra acertar o "a partir de"
  function nivel() {
    const b = bandas[sel], agora = vivo.get(sel);
    $(painel, ".nivel").textContent = b?.dyn && agora ? `agora ${agora[1]} dB · ganho ${agora[0] > 0 ? "+" : ""}${agora[0]} dB` : "";
  }

  function pinta() {
    if (!painel) return;
    const b = bandas[sel];
    const aperta = (q, on) => $(painel, q).setAttribute("aria-pressed", String(Boolean(on)));
    aperta('[data-k="tudo"]', ouvir === "tudo");
    aperta('[data-k="este"]', ouvir === sel);
    aperta('[data-k="ligado"]', b?.on);
    painel.querySelectorAll("[data-tipo]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.tipo === b?.tipo)));
    painel.querySelectorAll("[data-inc]").forEach((x) => x.setAttribute("aria-pressed", String(Number(x.dataset.inc) === b?.inc)));
    $(painel, ".inc").hidden = !["hp", "lp"].includes(b?.tipo);
    $(painel, ".q").hidden = b?.tipo === "fino";
    $(painel, ".dyn").hidden = !COM_GANHO.includes(b?.tipo);
    $(painel, ".lim").hidden = !COM_GANHO.includes(b?.tipo) || !b.dyn;
    if (b) {
      $(painel, '[data-s="dyn"]').value = b.dyn;
      $(painel, '[data-s="dyn"] + output').textContent = b.dyn ? `${b.dyn > 0 ? "+" : ""}${b.dyn} dB` : "desligado";
      $(painel, '[data-s="lim"]').value = b.lim;
      $(painel, '[data-s="lim"] + output').textContent = `${b.lim} dB`;
    }
    nivel();
    $(painel, ".valor").textContent = b ? `${sel + 1} · ${hz(b.f)}${COM_GANHO.includes(b.tipo) ? ` · ${b.g > 0 ? "+" : ""}${b.g} dB` : ""}` : "sem pontos";
    if (b) {
      $(painel, '[data-s="q"]').value = Math.log2(b.q);
      $(painel, ".q output").textContent = b.q.toFixed(2);
    }
    painel.querySelectorAll("[data-tom]").forEach((x) => x.setAttribute("aria-pressed", String(tons.includes(Number(x.dataset.tom)))));
    aperta('[data-k="livre"]', tons.includes(livre));
    aperta('[data-k="noponto"]', b && tons.includes(Math.round(b.f)));
    $(painel, '[data-s="livre"]').value = xDe(livre);
    $(painel, ".hzl").textContent = hz(livre);
    $(painel, ".ligados").textContent = tons.length ? `tocando: ${tons.map(hz).join(" + ")}` : "";
    $(painel, '[data-s="vol"]').value = vol;
    $(painel, '[data-s="vol"] + output').textContent = `${Math.round(vol * 1000) / 10}%`;
    $(painel, ".presets").innerHTML = presets.map((n, i) => `<button data-preset="${i}" aria-pressed="${i === preset}">${n}</button>`).join("");
    $(painel, '[data-k="salvar"]').hidden = preset !== null || presets.length >= 8;
    $(painel, '[data-k="apagar"]').hidden = preset === null;
    $(painel, '[data-k="auto"]').hidden = presas.min === null && presas.max === null;
    $(painel, '[data-k="bateria"]').textContent = bat.on ? "Ligada" : "Desligada";
    aperta('[data-k="bateria"]', bat.on);
    for (const s of ["bpm", "dur"]) {
      $(painel, `[data-s="${s}"]`).value = bat[s];
      $(painel, `[data-s="${s}"] + output`).textContent = s === "bpm" ? bat[s] : `${bat[s]} ms`;
    }
    $(painel, ".dica").hidden = tons.length > 0;
    $(painel, ".passos").innerHTML = !bat.on ? "" : tons.map((f) => `<div class="passo" data-f="${f}"><span>${hz(f)}</span>${
      [...padraoDe(f)].map((v, k) => `<button data-passo="${k}" class="${v === "2" && k ? "liga" : ""}" aria-pressed="${v !== "0"}" aria-label="Passo ${k + 1}"></button>`).join("")
    }</div>`).join("");
    $(painel, '[data-s="so"]').value = so;
    $(painel, '[data-s="so"] + output').textContent = `${Math.round(so * 1000) / 10}%`;
    $(painel, '[data-s="queda"]').value = queda;
    $(painel, '[data-s="queda"] + output').textContent = `${queda} ms`;
    $(painel, '[data-s="lenta"]').value = lenta;
    $(painel, '[data-s="lenta"] + output').textContent = `${lenta} ms`;
    $(painel, '[data-s="base"]').value = base;
    $(painel, '[data-s="base"] + output').textContent = base ? `${Math.round(base * 1000) / 10}%` : "desligada";
    $(painel, '[data-s="forca"]').value = forca;
    $(painel, '[data-s="forca"] + output').textContent = `${Math.round(forca * 100)}%`;
    $(painel, '[data-s="teto"]').value = teto;
    $(painel, '[data-s="teto"] + output').textContent = `${Math.round(teto * 1000) / 10}%`;
    $(painel, '[data-s="disparo"]').value = disparo;
    $(painel, '[data-s="disparo"] + output').textContent = `${Math.round(disparo * 1000) / 10}%`;
    grafico();
  }

  return {
    abre,
    roda,
    estado(d) {
      if (!painel) return;
      // enquanto há mudança na fila, a tela manda: a resposta velha não puxa o ponto de volta
      if (!fila) { bandas = d.bandas; disparo = d.disparo; so = d.so; queda = d.queda; lenta = d.lenta; base = d.base; forca = d.forca; teto = d.teto; }
      curva = d.curva;
      curvaMax = d.curva_max;
      if (!d.bandas.some((b) => b.dyn)) vivo.clear();
      ouvir = d.ouvir;
      tons = d.tons;
      if (!filaBat) bat = d.bateria;
      if (!filaLinhas) presas = d.presas;
      presets = d.presets;
      preset = d.preset;
      vol = d.vol;
      sel = Math.min(sel, Math.max(0, bandas.length - 1));
      const aviso = $(painel, ".aviso");
      aviso.hidden = d.apo;
      aviso.textContent = "Não consegui escrever no Equalizer APO: o ouvir não funciona.";
      pinta();
    },
    espectro(d) {
      espectro = d.b;
      viva = d.curva;
      linhas = d.linhas;
      vivo = new Map(d.vivo.map(([i, g, n]) => [i, [g, n]]));
      if (painel) { nivel(); grafico(); }
    },
    reconectou() { if (painel) manda({ abrir: true }); },
  };
}
