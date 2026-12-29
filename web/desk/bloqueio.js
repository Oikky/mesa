// A tela de bloqueio viva: mesmos dados das telas (música, clima, bateria) pelo /ws. Sem música, o céu pintado gira com a
// hora; com música, o disco leva a capa e o fundo as luzes na cor dela. ?lado = monitor que não é o principal, só o fundo (céu ou luzes).
// ?foto = parada, pra virar a foto de bloqueio do Windows (fundo/ceu.cjs espera o título "pronta").
import { borrao } from "./borrao.js";
import { paisagem, pinta, pintaSelo, texto, volta } from "./ceu.js";
import { fundo } from "./fundo.js";
import { luzes } from "./luz.js";
import { vitrola } from "./meio.js";
import { $, coverKeeper, coverUrls, icon } from "./ui.js";

const q = new URLSearchParams(location.search), FOTO = q.has("foto"), raiz = document.documentElement;
raiz.classList.toggle("foto", FOTO);
raiz.classList.toggle("lado", q.has("lado"));
const MAR = .78;  // o céu gira em volta de um ponto na linha do mar: na virada, um astro se põe enquanto o outro nasce
const tela = $(document, "#ceu"), selo = $(document, "canvas.selo"), capa = $(document, "i.selo"), liso = document.createElement("canvas"), mao = borrao(tela), gira = vitrola(capa, true);
let sol = {}, st = {}, video = null, at = 0, gap = 0, agora = null, alvo = 0, girando = false, feito = "";

$(document, ".entra").innerHTML = `${icon("lock")}Qualquer tecla pra entrar`;

function desenha() {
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

function bate() {
  const d = new Date(), dur = st.duration || 0, pos = Math.min(dur, (st.position || 0) + (st.playing ? (performance.now() - at) / 1000 : 0)), c = volta(d, sol.nasce, sol.poe);
  $(document, ".alta span").textContent = d.toTimeString().slice(0, 5);
  $(document, ".dia span").textContent = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", "");
  $(document, ".dia small").textContent = st.title ? "" : texto(c);
  raiz.style.setProperty("--p", st.title ? (dur ? pos / dur : 0) : c.v % .5 * 2);
  alvo = c.v;
  if (!girando) viraCeu();
}

const luz = luzes("meio"), bg = fundo($(document, "#fundo"), "meio", (cor, paleta) => luz.cor(cor, paleta));
const resize = () => { bg.resize(); luz.resize(); };
const poeCapa = coverKeeper((url) => { capa.style.backgroundImage = url ? `url("${url}")` : ""; });
function musica() {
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
  clima(d) { sol = d || {}; bate(); },
  luz(d) { if (!d.para) luz.chegou(d); },
  desk(d) { luz.modo(d.luzes); },
  bat(d) { $(document, ".carga").innerHTML = d.laptop ? `${icon("laptop")}${Number(d.laptop.pct)}%` : ""; },
};
function conecta() {
  const ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); CHEGA[m.t]?.(m.d); };
  ws.onclose = () => setTimeout(conecta, 2000);
}
addEventListener("resize", () => { resize(); bate(); });
resize();
luz.cor(bg.cor());
if (!FOTO) {
  bate();
  setInterval(bate, 500);
  // as luzes andam devagar por conta própria: as do servidor só vão pras telas da área de trabalho
  const anda = () => luz.chegou({ f: Date.now() / 220000, v: 1 / 220, p: 0 });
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
