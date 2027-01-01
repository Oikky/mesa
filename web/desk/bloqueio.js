// A tela de bloqueio viva: mesmos dados das telas (música, clima, bateria) pelo /ws. Sem música, o céu pintado gira com a
// hora; com música, o disco leva a capa e o fundo as luzes na cor dela. ?lado=e|d = monitor à esquerda ou à direita do principal, só o fundo (céu ou luzes).
// ?foto = parada, pra virar a foto de bloqueio do Windows (fundo/ceu.cjs espera o título "pronta").
// ?chegada = a mesma tela já na área de trabalho, do PIN certo até a Mesa abrir (fundo/chegada.cjs manda pelo `chegada`). Ela já
// está aberta, igual a esta e por baixo, quando o Windows troca de uma pra outra: ninguém pode ver a emenda.
import { borrao } from "./borrao.js";
import { paisagem, pinta, pintaSelo, texto, volta } from "./ceu.js";
import { fundo } from "./fundo.js";
import { luzes } from "./luz.js";
import { VOLTA, vitrola } from "./meio.js";
import { cobre, quadros, segue } from "./relogio.js";
import { andando, aquece, cala, comoEsta, paraMusica, sons, tocaMusica } from "./sons.js";
import { tocaDiscos } from "./toca-discos.js";
import { $, coverKeeper, coverUrls, h, icon, swap } from "./ui.js";

const q = new URLSearchParams(location.search), FOTO = q.has("foto"), LADO = q.get("lado"), CHEGADA = q.has("chegada"), raiz = document.documentElement;
raiz.classList.toggle("foto", FOTO);
raiz.classList.toggle("lado", LADO !== null);
raiz.classList.toggle("chegada", CHEGADA);
const MAR = .78;  // o céu gira em volta de um ponto na linha do mar: na virada, um astro se põe enquanto o outro nasce
const tela = $(document, "#ceu"), selo = $(document, "canvas.selo"), capa = $(document, "i.selo"), liso = document.createElement("canvas"), gira = vitrola($(document, ".gira"), true);  // tocando, o disco inteiro gira
const disco = tocaDiscos($(document, ".disco"), $(document, ".gira"), $(document, ".risco"));
// o nascer e o pôr do sol de antes: ao ligar o PC a Mesa ainda não está no ar pra dizer
let sol = JSON.parse(localStorage.getItem("sol") || "{}"), st = {}, video = null, at = 0, gap = 0, agora = null, alvo = 0, girando = false, feito = "";

// O PIN. As teclas vão pra tela do Windows, que está embaixo desta; o vigia (fundo/bloqueio/Vigia.cs) conta o que ela mostra.
const entra = $(document, ".entra"), frase = $(document, ".pin p"), bolas = $(document, ".bolas"), numeros = $(document, ".numeros");
let campo = "PIN", sono = 0, toques = 0;
let entrou = 0, abriu = 0, avisado = 0;  // quando o Windows aceitou o PIN; quanto da Mesa já abriu, de 0 a 1; e o último "alguém mexeu"
// por quanto tempo o som espera ligado: depois de alguém mexer, a cada aviso de bateria na tomada, e com o PC recém-ligado. Na tomada
// ele se renova só até o TETO: com a placa em uso o Windows nunca deixa o PC dormir sozinho
const QUENTE = 30000, ACORDADO = 150000, LIGANDO = 600000, TETO = 3600000;
const tem = (c) => raiz.classList.contains(c), LADOS = { cima: 0, direita: 90, baixo: 180, esquerda: 270 };
/** Um botão da manete, desenhado como nela. */
const tecla = (t) => (t in LADOS ? `<b class="tecla dpad" style="rotate:${LADOS[t]}deg">${icon("dpad")}</b>` : `<b class="tecla ${t}">${t === "menu" ? icon(t) : t}</b>`);
const oque = () => (campo.includes("PIN") ? "o PIN" : "a senha");
const dica = () => { entra.innerHTML = tem("manete") ? `${tecla("B")}apaga &nbsp;${tecla("menu")}entra` : tem("acordada") ? "Esc mostra a tela do Windows" : `${icon("lock")}É só digitar ${oque()}`; };
const pede = () => { if (!tem("errou")) frase.textContent = `Digite ${oque()}`; };
dica();
// de 1 a 0, com os mesmos botões do teclado de manete do Windows (a lista do Vigia.cs)
numeros.innerHTML = ["cima", "esquerda", "baixo", "direita", "LT", "RT", "LB", "RB", "Y", "X"].map((t, n) => `<span style="--n:${n}"><i>${(n + 1) % 10}</i>${tecla(t)}</span>`).join("");
/** Alguém chegou: mostra o campo; sem ninguém por 8 s, some de novo. */
function acorda() {
  if (entrou) return;
  if (!tem("acordada")) { raiz.classList.add("acordada"); swap(entra, dica); }
  clearTimeout(sono);
  sono = setTimeout(() => {
    if (bolas.children.length || tem("manete")) return acorda();
    raiz.classList.remove("acordada", "errou");
    swap(entra, dica);
  }, 8000);
}
/** O PIN valeu, em `quando`: sai de cena o que era de digitar, e o arco passa a contar a Mesa abrindo. */
function aceito(quando, ligando) {
  // no mesmo quadro do disco: uma animação à parte fazia a tela ser desenhada em todos os do monitor, com o PC ainda ligando
  if (!entrou) quadros((dt) => enche(segue(cheio, quanto(), dt, 220)));
  entrou = quando;
  if (!ligando) abriu = 1;  // só destrancou: ela já estava aberta
  clearTimeout(sono);
  bolas.replaceChildren();
  raiz.classList.remove("errou", "espera", "manete");
  raiz.classList.add("acordada", "entrou");
  frase.textContent = ligando ? "Abrindo a Mesa" : "Oi de novo";
  frase.classList.remove("longa");
}
// O que cada aviso devolve vai pra chegada: o fundo/bloqueio/main.cjs guarda num arquivo, e ela lê. Só a hora: alguém mexeu (e o
// som dela já liga), ou errou o PIN. Com a passagem, o disco dela fica igual a este, desde a primeira tecla. `som`: o que tocar.
// Com ela no ar quem toca é ela: a música não pode parar quando o Windows fecha esta
const passagem = (mais) => ({ ...disco.onde(), r: gira.em(), sol: { nasce: sol.nasce, poe: sol.poe }, em: Date.now(), ...mais });
const AVISOS = {
  mexeu() {
    aquece(QUENTE);
    acorda();
    return entrou || bolas.children.length || Date.now() - avisado < QUENTE / 2 ? null : { t: avisado = Date.now() };
  },
  /** `que`: "1" a manete assumiu, "a" ela pôs um número, "" largou. Qual número, a tela não mostra: tem gente olhando. */
  manete(que = "") {
    if (tem("manete") !== Boolean(que)) {
      raiz.classList.toggle("manete");
      swap(entra, dica);
      pede();
    }
    if (que) acorda();
    if (que === "a") raiz.style.setProperty("--toques", ++toques);  // o brilho do vinil anda um passo
  },
  campo(nome, n) {
    if (campo !== nome) { campo = nome; dica(); }
    raiz.classList.remove("espera");
    const antes = bolas.children.length;
    if (n > antes) sons.tecla();
    disco.numeros(Number(n));
    while (bolas.children.length > n) bolas.lastChild.remove();
    while (bolas.children.length < Math.min(n, 24)) bolas.append(h("i"));
    if (n > 0) { raiz.classList.remove("errou"); acorda(); }
    pede();
    return n > 0 || antes ? passagem({ som: n > antes ? "tecla" : "" }) : null;
  },
  espera() {  // conferindo
    raiz.classList.add("espera");
    if (entrou || !bolas.children.length) return null;
    disco.toca();
    return passagem();
  },
  /** O Windows aceitou. Ao ligar o PC ele ainda leva uns 10 s pra trocar de tela: a música já começa aqui. */
  certo(ligando) {
    aceito(Date.now(), Boolean(ligando));
    disco.toca();
    sons.certo();
    const m = st.playing ? 0 : entrou + 350;  // já tem música tocando: só os efeitos
    if (m) tocaMusica(m);
    return passagem({ c: entrou, m, ligando: Boolean(ligando), som: "certo" });
  },
  chegada: (ha) => { cala(Boolean(ha)); },  // ela apareceu, ou sumiu
  sai() { cala(); },  // o Windows trocou de tela
  erro(texto) {
    bolas.replaceChildren();
    frase.textContent = texto;
    frase.classList.toggle("longa", texto.length > 45);
    raiz.classList.remove("espera");
    raiz.classList.add("errou");
    disco.erro();
    sons.erro();
    acorda();
    return { t: Date.now(), em: Date.now(), som: "erro" };
  },
  som: comoEsta,
  monitor(ligado) { cobre(ligado === "0"); },  // apagado, ninguém vê: nada se mexe
};
globalThis.bloqueio = (que, ...v) => AVISOS[que]?.(...v);

const GIRO = "cubic-bezier(.77, 0, .175, 1)", calmo = matchMedia("(prefers-reduced-motion: reduce)").matches;
const anima = (el, quadros, duration, delay = 0, easing = GIRO) => el.animate(quadros, { duration, delay, easing, fill: "forwards" }).finished;
/** O disco desce, e o fundo e a hora encolhem até a ilha, no meio do topo da tela. O último quadro é o tamanho dela parada (`TAM` em ilha/app/ilha.js). */
function viraIlha() {
  paraMusica();
  if (LADO !== null || calmo) return anima(document.body, [{ opacity: 1 }, { opacity: 0 }], 500, 0, "ease");
  sons.sai();
  const hora = $(document, ".alta span"), r = hora.getBoundingClientRect(), k = 17 / (innerHeight * .38);
  const largura = st.title ? 272 : 184, borda = innerWidth / 2 - largura / 2, x = st.title ? innerWidth / 2 - r.width * k / 2 : borda + 14;
  for (const el of document.querySelectorAll(".dia, .pin, .musica")) anima(el, [{ opacity: 0 }], 250, 0, "ease");
  anima($(document, ".disco"), [{ transform: "none" }, { transform: "translateY(66vh)" }], 750);
  // tudo num recorte só: um em cada camada, o canvas do fundo ficava inteiro na tela até o fim
  anima($(document, ".atras"), [{ clipPath: "inset(0px 0px 0px 0px round 0px)" }, { clipPath: `inset(0px ${borda}px ${innerHeight - 38}px ${borda}px round 0px 0px 17px 17px)` }], 900, 130);
  anima($(document, ".preto"), [{ opacity: 0 }, { opacity: 1 }], 450, 560, "ease");
  anima(hora, [{ transform: "none" }, { transform: `translate(${x - r.left}px, ${19 - r.height * k / 2 - r.top}px) scale(${k})` }], 900, 60);
  return anima(document.body, [{ opacity: 1 }, { opacity: 0 }], 160, 1040, "ease");  // a ilha de verdade está embaixo
}
if (CHEGADA) {
  let saindo = null;
  cobre(true);  // aberta com o PC ainda trancado: espera parada
  globalThis.chegada = {
    /** Por baixo da tela de bloqueio, no mesmo ponto que ela (`p`: a `passagem` de lá). */
    segue(p) {
      if (LADO === null) {
        aquece(QUENTE);
        if (p.som && Date.now() - p.em < 500) sons[p.som]();  // atrasado, melhor nenhum
      }
      cobre(!("a" in p));
      if (!("a" in p)) return;
      sol = p.sol;
      if (!tem("acordada")) { raiz.classList.add("acordada"); dica(); }
      if (p.m && LADO === null) tocaMusica(p.m).then(bate); else bate();  // a música antes do céu: pintar ele trava a página
      if (LADO !== null) return;
      gira.em(p.r + (st.playing ? (Date.now() - p.t) / VOLTA * 360 : 0));
      disco.segue(p);
      if (p.c) aceito(p.c, p.ligando);
    },
    /** O Windows trocou de tela: daqui em diante é esta que aparece. `ligando`: o PC acabou de ligar, e a Mesa ainda vai abrir. */
    toca(ligando) {
      cobre(false);
      if (LADO !== null) return;
      disco.toca();
      if (entrou) return;
      aceito(Date.now(), ligando);
      sons.certo();
      if (!st.playing) tocaMusica(entrou + 350);
    },
    andando,
    passo(p) { abriu = Math.max(abriu, p); },
    sai: () => (saindo ||= viraIlha().then(() => new Promise((ok) => setTimeout(ok, LADO === null ? 1300 : 0)))),  // o último acorde termina
  };
}

let mao, comeca;  // `comeca`: já se sabe se tem música. Pintar o céu leva meio segundo, e com ela ninguém vê
const sabe = new Promise((ok) => { comeca = ok; });
function desenha() {
  // o céu nasce liso num canvas à parte, em metade do tamanho (sem a placa de vídeo, num quarto), e a "mão" borra ele no da tela
  const parte = mao?.lenta ? 4 : 2, w = Math.round(innerWidth * devicePixelRatio / parte), h = Math.round(innerHeight * devicePixelRatio / parte);
  if (tela.width !== w || tela.height !== h) { tela.width = w; tela.height = h; }
  liso.width = w; liso.height = h;
  const g = liso.getContext("2d");
  // nos monitores do lado o céu continua: gira em volta do disco, que está no principal, pra fora daqui. E sem os morros: sem o
  // disco na frente eles são uma faixa preta de ponta a ponta
  const cx = w * ({ e: 1.15, d: -.15 }[LADO] ?? .5);
  pinta(g, { cx, cy: h * MAR, v: agora, raio: Math.hypot(Math.max(cx, w - cx), h * MAR) + 2, astro: [h * .67, h * .125], estrelas: LADO ? 800 : 420 });
  paisagem(g, MAR, LADO === null);
  if (mao) mao(liso, cx, h * 1.04, .2); else tela.getContext("2d")?.drawImage(liso, 0, 0);
  if (selo.clientWidth) pintaSelo(selo, agora, selo.clientWidth);
}
/** Vira até a hora certa, devagar no fim; parado não desenha nada. Pelo tempo, nunca por quadro: sem a placa de vídeo (ela às vezes
 *  cai com o PC ligando) cada um leva uns 300 ms, e eram cem. */
let virou = 0;
function viraCeu(quando) {
  const passou = quando ? quando - virou : 16;
  virou = quando ?? performance.now();
  girando = false;
  if (raiz.classList.contains("tocando")) return;  // ninguém vê
  if (mao === undefined) mao = borrao(tela);
  if (agora === null) agora = FOTO || CHEGADA || mao?.lenta || matchMedia("(prefers-reduced-motion: reduce)").matches ? alvo : alvo - .22;
  const dif = ((alvo - agora + .5) % 1 + 1) % 1 - .5, tam = `${innerWidth}x${innerHeight}`;
  if (Math.abs(dif) < .0004 && feito === tam) return;
  agora = segue(agora, agora + dif, passou, 180, .0004);
  feito = tam;
  desenha();
  girando = true;
  requestAnimationFrame(viraCeu);
}

/** Até onde vai o arco, de 0 a 1: o dia ou a música; depois do PIN, a Mesa abrindo. Enquanto falta ela, anda pelo tempo que costuma levar. */
function quanto() {
  if (entrou) return Math.max(abriu, .9 * (1 - Math.exp((entrou - Date.now()) / 9000)));
  if (!st.title) return volta(new Date(), sol.nasce, sol.poe).v % .5 * 2;
  return st.duration ? Math.min(1, ((st.position || 0) + (st.playing ? (performance.now() - at) / 1000 : 0)) / st.duration) : 0;
}
let cheio = 0;
const vai = $(document, ".vai"), enche = (p) => { cheio = p; vai.style.transform = `rotate(${((p - 1) * 180).toFixed(2)}deg)`; };
const poe = (sel, t) => { const el = $(document, sel); if (el.textContent !== t) el.textContent = t; };  // escrever igual também redesenha
function bate() {
  const d = new Date(), c = volta(d, sol.nasce, sol.poe);
  poe(".alta span", d.toTimeString().slice(0, 5));
  poe(".dia span", d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", ""));
  poe(".dia small", st.title ? "" : texto(c));
  if (!entrou) enche(quanto());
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
  bat(d) {
    $(document, ".carga").innerHTML = d.laptop ? `${icon("laptop")}${Number(d.laptop.pct)}%` : "";
    // quem volta depois de uma hora já chega digitando: na tomada o som fica acordado (este aviso se repete). Com fone Bluetooth não,
    // que ele pode estar tocando do tablet
    if (CHEGADA && LADO === null && performance.now() < TETO && d.laptop?.charging !== false && !d.bt?.length) aquece(ACORDADO);
  },
};
let ws = null;
function conecta() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onmessage = (e) => { const m = JSON.parse(e.data); CHEGA[m.t]?.(m.d); };
  ws.onclose = () => setTimeout(conecta, 2000);
}
// o fundo/bloqueio/main.cjs só mostra a janela depois disto: letras carregadas e o céu já desenhado
globalThis.pronta = Promise.allSettled([sabe, ...[...document.fonts].map((f) => f.load())]).then(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(true)))));
addEventListener("resize", () => { resize(); sabe.then(bate); });
resize();
luz.cor(bg.cor());
if (!FOTO) {
  if (LADO === null) aquece(QUENTE);
  setTimeout(() => {  // sem a Mesa no ar ninguém conta se tem música: o PC acabou de ligar
    if (LADO === null && ws.readyState !== 1) {
      aquece(LIGANDO);
      // na tomada, o tempo que for: às vezes o PC fica ligado na tela do PIN uma meia hora antes de alguém digitar
      if (!CHEGADA) setInterval(async () => { if (performance.now() < TETO && (await navigator.getBattery()).charging) aquece(ACORDADO); }, ACORDADO / 2);
    }
    comeca();
  }, 700);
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
