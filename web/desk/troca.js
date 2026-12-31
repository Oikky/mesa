// Alt+Tab. O app fundo/ mostra a janela e desenha as miniaturas ao vivo; aqui é a fila e o teclado.
import { corDaCapa } from "./fundo.js";
import { arruma } from "./fila-troca.js";
import { vitrola } from "./meio.js";
import { $, coverUrls, h, loadArt } from "./ui.js";

const fila = $(document, ".fila"), vazio = $(document, "p"), DURA = 280;
let ws = null, janelas = [], sel = 0, aberto = false, saindo = false, ver = null, quadro = 0, fim = 0, achou = null, fechei = false, indo = false, ultima = null, media = null, video = null, gira = null;
const icone = (j) => `/palco-icon/${j.h}`;
const calmo = matchMedia("(prefers-reduced-motion: reduce)");

// ---------------- o voo: cada janela sai de onde está na tela e pousa na fila; a escolhida volta pro lugar dela ----------------
const meio = (q, w, a) => ({ x: q.x + (q.w - w) / 2, y: q.y + (q.a - a) / 2, w, a });
const some = (q) => ({ ...meio(q, q.w * .94, q.a * .94), o: 0 });
const naTela = (j) => j.lugar?.min === false;
const inteira = (j) => ({ ...j.lugar, o: 1 });  // no lugar dela na tela
/** De onde ela vem: do lugar dela na tela, ou do ícone na barra se está minimizada. */
const origem = (j, q) => (naTela(j) ? inteira(j) : j.lugar ? { ...meio({ ...j.lugar, w: 0, a: 0 }, q.w * .12, q.a * .12), o: 0 } : some(q));

// tudo que está no ar agora (janela -> ela, com `em`, `vai` e a altura `z`): a fila e o toque rápido dividem isto, então
// apertar de novo no meio de um deles segue de onde cada miniatura está
let ar = new Map();

/** O lugar de cada uma na fila, em px da página. */
function lugares() {
  const topo = fila.getBoundingClientRect().top;
  return arruma(janelas, sel, fila.clientWidth, fila.clientHeight).map((q) => ({ ...q, y: topo + (fila.clientHeight - q.a) / 2, o: 1 }));
}
const C = ["x", "y", "w", "a", "o"], junta = (f) => Object.fromEntries(C.map((c) => [c, f(c)]));
/** Onde `j` está no instante `t`, e a que velocidade. A curva é a de sempre: sai rápido e pousa macio. */
function em(j, agora) {
  const { de, alvo, vel, t0, ms } = j.vai, t = Math.max(0, Math.min(1, (agora - t0) / ms)), u = 1 - t;
  const a = (c) => de[c] - alvo[c], b = (c) => vel[c] + 3 * a(c);
  return { t, em: junta((c) => alvo[c] + (a(c) + b(c) * t) * u ** 3), vel: junta((c) => b(c) * u ** 3 - 3 * (a(c) + b(c) * t) * u * u) };
}
/** Manda `j` pra `alvo`. No meio de outro caminho, ela sai de onde está e com a velocidade que tinha. */
function manda(j, alvo, ms) {
  const agora = performance.now(), m = j.vai && em(j, agora), andando = m && m.t > 0 && m.t < 1;
  if (m) j.em = m.em;
  if (!j.em || calmo.matches) j.em = { ...alvo };
  const de = j.em;
  j.vai = { de, alvo, ms, t0: agora, vel: junta((c) => (andando ? m.vel[c] * ms / j.vai.ms : 4 * (alvo[c] - de[c]))) };
}
/** Acabou de fechar: some tudo daqui a pouco, a não ser que apertem de novo antes. */
function acaba() {
  clearTimeout(fim);
  fim = setTimeout(() => { ar.clear(); saindo = false; }, 290);
}
/** A miniatura é o Windows que desenha, por cima da página: a cada quadro ela recebe o mesmo lugar da caixa, senão andariam
 *  separadas. */
function passo() {
  cancelAnimationFrame(quadro);
  const agora = performance.now(), e = devicePixelRatio, topo = fila.getBoundingClientRect().top, lista = [];
  let falta = false;
  for (const j of [...ar.values()].sort((p, q) => p.z - q.z)) {
    const m = em(j, agora), o = Math.max(0, Math.min(1, m.em.o)), { x, y, w, a } = j.em = m.em, p = j.lugar?.pil, cima = Boolean(j.topo);
    falta ||= m.t < 1;
    if (j.el) Object.assign(j.el.style, { width: `${w}px`, height: `${a}px`, transform: `translate(${x}px, ${y - topo}px)`, opacity: o });
    const poe = (h, x, y, w, a) => lista.push({ h, x: x * e, y: y * e, w: Math.max(1, w * e), a: Math.max(1, a * e), o, topo: cima });
    poe(j.h, x, y, w, a);
    if (p) poe(p.h, x + p.x * w, y + p.y * a, p.w * w, p.a * a);  // a cápsula anda junto
  }
  if (lista.length) window.troca?.miniaturas(lista);
  if (falta) quadro = requestAnimationFrame(passo);
}
const anda = (ms) => { const qs = lugares(); janelas.forEach((j, i) => manda(j, qs[i], ms)); passo(); };

/** Abre a fila. */
function entra() {
  const qs = lugares();
  clearTimeout(fim);
  saindo = false;
  janelas.forEach((j, i) => {
    const antes = ar.get(j.h);
    j.em = antes?.em ?? origem(j, qs[i]);
    j.vai = antes?.vai ?? null;
    j.z = janelas.length - i;  // como estão na tela
    manda(j, qs[i], 380);
  });
  ar = new Map(janelas.map((j) => [j.h, j]));
  passo();
  setTimeout(() => document.body.classList.add("pronta"), 160);
}
/** Fecha a fila: a janela `i` vai pro lugar dela na tela, as outras se desfazem. */
function sai(i) {
  if (saindo || !janelas[i]) return;
  saindo = true;
  document.body.classList.add("sai");
  gira?.(false);
  janelas.forEach((j, n) => {
    j.topo = n === i;
    const casa = n === i && naTela(j);
    // a minimizada escolhida sai de cena já: quem voa é a foto dela, que está por cima
    manda(j, casa ? inteira(j) : naTela(j) ? { ...inteira(j), o: 0 } : some(j.em), casa ? 240 : n === i ? 50 : 200);
  });
  passo();
  acaba();
}
/** Toque rápido: a janela nova já vem pra frente, e a de antes se desfaz por cima dela. Trocou de volta no meio, a mesma
 *  miniatura volta. */
async function rapida(de, pra) {
  if (!pra || de === pra) return;
  ultima = { h: pra.h, quando: performance.now() };
  await achou;
  if (aberto) return;
  if (!naTela(de) || !naTela(pra) || calmo.matches) return window.troca?.ir(pra.h);
  const alturas = [0, ...[...ar.values()].map((j) => j.z)], p = ar.get(pra.h);
  let d = ar.get(de.h);
  const poe = (z) => { d = { h: de.h, lugar: de.lugar, em: inteira(de), z }; ar.set(d.h, d); manda(d, inteira(d), 1); };
  if (p && !(d?.z > p.z)) {  // a nova ainda estava se desfazendo por cima: volta
    if (!d) poe(Math.min(...alturas) - 1);
    manda(p, inteira(p), 200);
  } else {
    if (!d || !p) poe(Math.max(...alturas) + 1);
    d.topo = true;
    manda(d, { ...meio(d.lugar, d.lugar.w * .96, d.lugar.a * .96), o: 0 }, 200);
  }
  passo();
  acaba();
  window.troca?.rapida(pra.h);
}

function marca(i) {
  if (!janelas.length) return;
  sel = (i + janelas.length) % janelas.length;
  janelas.forEach((j, n) => {
    j.el.classList.toggle("sel", n === sel);
    j.el.setAttribute("aria-selected", String(n === sel));
    $(j.el, ".nome span").textContent = n === sel ? j.titulo : j.nome;
  });
}
function escolhe(i) {
  if (saindo || indo) return;
  marca(i);
  if (aberto) anda(DURA);
}

function poeDisco(j) {
  const disco = h("div", "disco"), selo = h("i", "selo");
  disco.append(selo);
  j.el.prepend(disco);
  gira = vitrola(selo, true);
  gira(true);
  selo.style.backgroundImage = `url("${icone(j)}")`;
  loadArt(coverUrls(media, video), (url) => { if (url) selo.style.backgroundImage = `url("${url}")`; });
}

function desenha() {
  gira?.(false);
  gira = null;
  vazio.hidden = Boolean(janelas.length);
  fila.hidden = !janelas.length;
  fila.replaceChildren(...janelas.map((j) => {
    const el = h("div", "op"), area = h("div", "area"), nome = h("div", "nome"), grande = h("img"), img = h("img"), x = h("button", "", "×");
    el.setAttribute("role", "option");
    el.setAttribute("aria-label", `${j.nome}: ${j.titulo}`);
    grande.alt = img.alt = "";
    grande.src = img.src = icone(j);
    x.setAttribute("aria-label", "Fechar esta janela");
    x.onclick = (e) => { e.stopPropagation(); encerrar(); };
    area.append(grande);
    nome.append(img, h("span", "", j.nome), x);
    el.append(area, nome);
    // a primeira clicada vem pro meio; clicar na do meio vai pra ela
    el.onclick = () => { const i = janelas.indexOf(j); if (i === sel) ir(); else escolhe(i); };
    j.el = el;
    j.topo = false;
    if (j.toca) poeDisco(j);
    return el;
  }));
}

function ir() {
  const j = janelas[sel], e = devicePixelRatio;
  if (!j || indo) return;
  ultima = { h: j.h, quando: performance.now() };
  if (naTela(j)) {
    sai(sel);
    aberto = false;
    fechei = true;
    document.body.className = "fecha sai";
  } else indo = true;  // minimizada: a fila só fecha quando a foto dela já está por cima
  window.troca?.voa(j.h, { x: j.em.x * e, y: j.em.y * e, w: j.em.w * e, a: j.em.a * e });
}
function encerrar() {
  const j = janelas[sel];
  if (!j) return;
  window.troca?.encerrar(j.h);
  if (j.toca) gira?.(false);
  ar.delete(j.h);
  janelas.splice(sel, 1);
  j.el.remove();
  vazio.hidden = Boolean(janelas.length);
  if (janelas.length) escolhe(Math.min(sel, janelas.length - 1));
  else window.troca?.miniaturas([]);
}

/** Alt+Tab: já deixa escolhida a janela anterior, mas a fila só aparece se o Alt continuar apertado: no toque rápido troca
 *  direto. De novo com o Alt apertado, anda (com Shift, volta); com a fila ainda fechando, ela reabre de onde está. */
let demora = 0;
function tab(lista, volta) {
  if (aberto || demora) return escolhe(sel + (volta ? -1 : 1));
  // trocou agora mesmo: o Windows pode ainda não ter posto a escolhida na frente
  const n = performance.now() - ultima?.quando < 400 ? lista.findIndex((j) => j.h === ultima.h) : 0;
  if (n > 0) lista.unshift(...lista.splice(n, 1));
  janelas = lista;
  const e = devicePixelRatio, px = (r) => r && { ...r, x: r.x / e, y: r.y / e, w: r.w / e, a: r.a / e };
  for (const j of lista) j.lugar = ar.get(j.h)?.lugar;
  achou = window.troca?.lugares(lista.map((j) => j.h)).then((l) => lista.forEach((j, i) => { j.lugar = px(l[i]); }));
  desenha();
  marca(volta ? -1 : 1 % Math.max(1, janelas.length));
  demora = setTimeout(() => {
    demora = 0;
    aberto = true;
    window.troca?.abrir();
    document.body.className = "abre";
    entra();
  }, saindo ? 0 : 110);
}
function solta() {
  if (demora) {
    clearTimeout(demora);
    demora = 0;
    rapida(janelas[0], janelas[sel]);
  } else if (aberto) { if (janelas.length) ir(); else window.troca?.fechar(); }
}
function cancela() {
  clearTimeout(demora);
  demora = 0;
  gira?.(false);
  window.troca?.fechar();
}

window.troca?.ver((sim) => {
  // fomos nós que fechamos: já está voando, ou até já reabriu. O "abriu" também pode chegar atrasado, com o Alt solto logo
  // que a fila apareceu: contando ele, a página ficava "aberta" escondida e o Alt+Tab não respondia mais
  if (fechei) { fechei = sim; return; }
  if (!sim) sai(indo ? sel : 0);  // desistiu, ou outra janela veio pra frente: a de antes volta pro lugar dela
  indo = false;
  aberto = sim;
  if (!sim) document.body.className = "fecha sai";
  else if (!document.body.classList.contains("abre")) document.body.className = "abre pronta";
});

addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.troca?.fechar();
  else if (e.key === "Enter" && !e.target.closest("button")) { e.preventDefault(); ir(); }
  else if (e.key === "Delete") encerrar();
  else if (e.key === "Tab" || e.key.startsWith("Arrow")) {
    e.preventDefault();
    escolhe(sel + (e.shiftKey || e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1));
  }
});
$(document, ".tudo").onclick = (e) => { if (e.target.matches(".tudo, .fila, p")) window.troca?.fechar(); };

/** O fundo e a borda da escolhida na cor da capa, como nas telas. */
function pintaFundo() {
  if (!media?.art) return;
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas"), g = c.getContext("2d");
    c.width = c.height = 24;
    g.drawImage(img, 0, 0, 24, 24);
    document.documentElement.style.setProperty("--cor", corDaCapa(g.getImageData(0, 0, 24, 24).data, [185, 188, 192]).join(" "));
  };
  img.src = media.art;
}

function conecta() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ t: "troca" }));
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "tab") tab(m.d, m.volta);
    else if (m.t === "solta") solta();
    else if (m.t === "cancela") cancela();
    else if (m.t === "media") { media = m.d; pintaFundo(); }
    else if (m.t === "video") video = m.d;
    else if (m.t === "ver") { if (ver && ver !== m.d) location.reload(); ver = m.d; }
  };
  ws.onclose = () => setTimeout(conecta, 2000);
}
conecta();
