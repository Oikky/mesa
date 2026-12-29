// A tela de bloqueio viva: mesmos dados das telas (música, clima, bateria) pelo /ws. Sem música, o céu pintado gira com a
// hora; com música, o disco leva a capa e o fundo as luzes na cor dela. ?lado = monitor que não é o principal, só o fundo (céu ou luzes).
// ?foto = parada, pra virar a foto de bloqueio do Windows (fundo/ceu.cjs espera o título "pronta").
import { borrao } from "./borrao.js";
import { paisagem, pinta, pintaSelo, texto, volta } from "./ceu.js";
import { fundo } from "./fundo.js";
import { luzes } from "./luz.js";
import { vitrola } from "./meio.js";
import { cobre } from "./relogio.js";
import { $, coverKeeper, coverUrls, h, icon, swap } from "./ui.js";

const q = new URLSearchParams(location.search), FOTO = q.has("foto"), raiz = document.documentElement;
raiz.classList.toggle("foto", FOTO);
raiz.classList.toggle("lado", q.has("lado"));
const MAR = .78;  // o céu gira em volta de um ponto na linha do mar: na virada, um astro se põe enquanto o outro nasce
const tela = $(document, "#ceu"), selo = $(document, "canvas.selo"), capa = $(document, "i.selo"), liso = document.createElement("canvas"), gira = vitrola(capa, true);
// o nascer e o pôr do sol de antes: ao ligar o PC a Mesa ainda não está no ar pra dizer
let sol = JSON.parse(localStorage.getItem("sol") || "{}"), st = {}, video = null, at = 0, gap = 0, agora = null, alvo = 0, girando = false, feito = "";

// O PIN. As teclas vão pra tela do Windows, que está embaixo desta; o vigia (fundo/bloqueio/Vigia.cs) conta o que ela mostra.
const entra = $(document, ".entra"), frase = $(document, ".pin p"), bolas = $(document, ".bolas");
let campo = "PIN", sono = 0;
const oque = () => (campo.includes("PIN") ? "o PIN" : "a senha");
const dica = (acordada) => { entra.innerHTML = acordada ? "Esc mostra a tela do Windows" : `${icon("lock")}É só digitar ${oque()}`; };
dica(false);
/** Alguém chegou: mostra o campo; sem ninguém por 8 s, some de novo. */
function acorda() {
  if (!raiz.classList.contains("acordada")) swap(entra, () => dica(true));
  raiz.classList.add("acordada");
  clearTimeout(sono);
  sono = setTimeout(() => {
    if (bolas.children.length) return acorda();
    raiz.classList.remove("acordada", "errou");
    swap(entra, () => dica(false));
  }, 8000);
}
const AVISOS = {
  mexeu: acorda,
  campo(nome, n) {
    if (campo !== nome) { campo = nome; dica(raiz.classList.contains("acordada")); }
    raiz.classList.remove("espera");
    while (bolas.children.length > n) bolas.lastChild.remove();
    while (bolas.children.length < Math.min(n, 24)) bolas.append(h("i"));
    if (n > 0) { raiz.classList.remove("errou"); acorda(); }
    if (!raiz.classList.contains("errou")) frase.textContent = `Digite ${oque()}`;
  },
  espera() { raiz.classList.add("espera"); },  // conferindo
  erro(texto) {
    bolas.replaceChildren();
    frase.textContent = texto;
    raiz.classList.remove("espera");
    raiz.classList.add("errou");
    acorda();
  },
  monitor(ligado) { cobre(ligado === "0"); },  // apagado, ninguém vê: nada se mexe
};
globalThis.bloqueio = (que, ...v) => AVISOS[que]?.(...v);

let mao, comeca;  // `comeca`: já se sabe se tem música. Pintar o céu leva meio segundo, e com ela ninguém vê
const sabe = new Promise((ok) => { comeca = ok; });
function desenha() {
  if (mao === undefined) mao = borrao(tela);
  // o céu nasce liso num canvas à parte, em metade do tamanho, e a "mão" borra ele no da tela
  const w = Math.round(innerWidth * devicePixelRatio / 2), h = Math.round(innerHeight * devicePixelRatio / 2);
  if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
  liso.width = w; liso.height = h;
  const g = liso.getContext("2d");
  pinta(g, { cx: w / 2, cy: h * MAR, v: agora, raio: Math.hypot(w / 2, h * MAR) + 2, astro: [h * .67, h * .125], estrelas: 420 });
  paisagem(g, MAR);
  if (mao) mao(liso, w / 2, h * 1.04, .2); else tela.getContext("2d")?.drawImage(liso, 0, 0);
  if (selo.clientWidth) pintaSelo(selo, agora, selo.clientWidth);
}
/** Vira até a hora certa, devagar no fim; parado não desenha nada. */
function viraCeu() {
  girando = false;
  if (raiz.classList.contains("tocando")) return;  // ninguém vê
  if (agora === null) agora = FOTO || matchMedia("(prefers-reduced-motion: reduce)").matches ? alvo : alvo - .22;
  const dif = ((alvo - agora + .5) % 1 + 1) % 1 - .5, tam = `${innerWidth}x${innerHeight}`;
  if (Math.abs(dif) < .0004 && feito === tam) return;
  agora += Math.abs(dif) < .0004 ? dif : dif * .06;
  feito = tam;
  desenha();
  girando = true;
  requestAnimationFrame(viraCeu);
}

const poe = (sel, t) => { const el = $(document, sel); if (el.textContent !== t) el.textContent = t; };  // escrever igual também redesenha
function bate() {
  const d = new Date(), dur = st.duration || 0, pos = Math.min(dur, (st.position || 0) + (st.playing ? (performance.now() - at) / 1000 : 0)), c = volta(d, sol.nasce, sol.poe);
  poe(".alta span", d.toTimeString().slice(0, 5));
  poe(".dia span", d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", ""));
  poe(".dia small", st.title ? "" : texto(c));
  raiz.style.setProperty("--p", (st.title ? (dur ? pos / dur : 0) : c.v % .5 * 2).toFixed(4));
  alvo = c.v;
  if (!girando) viraCeu();
}

const luz = luzes("meio"), bg = fundo($(document, "#fundo"), "meio", (cor, paleta) => luz.cor(cor, paleta));
const resize = () => { bg.resize(); luz.resize(); };
const poeCapa = coverKeeper((url) => { capa.style.backgroundImage = url ? `url("${url}")` : ""; });
function musica() {
  comeca();
  raiz.classList.toggle("tocando", Boolean(st.title) && !FOTO);
  gira(Boolean(st.playing));
  if (st.title) {  // parou: o texto fica enquanto some
    $(document, ".musica b").textContent = st.title;
    $(document, ".musica span").textContent = st.artist || "";
    bg.media(st);
  }
  poeCapa(coverUrls(st, video));
  bate();
}
const CHEGA = {
  media(d) {
    st = d || {};
    at = performance.now();
    clearTimeout(gap);
    // entre uma faixa e outra vem um "nada tocando" de um instante
    if (st.title || !raiz.classList.contains("tocando")) musica(); else gap = setTimeout(musica, 2500);
  },
  video(d) { video = d; poeCapa(coverUrls(st, video)); },
  clima(d) { sol = d || {}; localStorage.setItem("sol", JSON.stringify(sol)); sabe.then(bate); },
  luz(d) { if (!d.para) luz.chegou(d); },
  desk(d) { luz.modo(d.luzes); },
  bat(d) { $(document, ".carga").innerHTML = d.laptop ? `${icon("laptop")}${Number(d.laptop.pct)}%` : ""; },
};
function conecta() {
  const ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); CHEGA[m.t]?.(m.d); };
  ws.onclose = () => setTimeout(conecta, 2000);
}
// o fundo/bloqueio/main.cjs só mostra a janela depois disto: letras carregadas e o céu já desenhado
globalThis.pronta = Promise.allSettled([sabe, ...[...document.fonts].map((f) => f.load())]).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
addEventListener("resize", () => { resize(); sabe.then(bate); });
resize();
luz.cor(bg.cor());
if (!FOTO) {
  setTimeout(comeca, 700);  // sem a Mesa no ar ninguém conta
  sabe.then(() => { bate(); setInterval(bate, 500); });
  // as luzes andam devagar por conta própria: as do servidor só vão pras telas da área de trabalho
  const anda = () => luz.chegou(raiz.classList.contains("tocando") ? { f: Date.now() / 220000, v: 1 / 220, p: 0 } : { para: 1 });  // sem música o céu tapa elas
  anda();
  setInterval(anda, 1000);
  conecta();
} else {
  // só o que a foto precisa: nascer e pôr do sol
  const ws = new WebSocket(`ws://${location.host}/ws`);
  const pronta = () => { ws.close(); bate(); requestAnimationFrame(() => requestAnimationFrame(() => { document.title = "pronta"; })); };
  const t = setTimeout(pronta, 2500);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === "clima") { sol = m.d || {}; clearTimeout(t); pronta(); } };
}
