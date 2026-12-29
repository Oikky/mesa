// Palco (Win+Tab). O app fundo/ mostra a janela e desenha as miniaturas ao vivo; aqui é a fila e o teclado.
import { corDaCapa } from "./fundo.js";
import { arruma } from "./fila-palco.js";
import { vitrola } from "./meio.js";
import { $, coverUrls, h, loadArt } from "./ui.js";

const fila = $(document, ".fila"), vazio = $(document, "p"), DURA = 280;
let ws = null, janelas = [], sel = 0, aberto = false, ver = null, quadro = 0, media = null, video = null, gira = null;
const icone = (j) => `/palco-icon/${j.h}`;

/** Leva cada janela pro lugar novo. A miniatura é o Windows que desenha, por cima da página: a cada quadro ela recebe
 *  o mesmo lugar da caixa, senão andariam separadas. */
function anda(ms) {
  cancelAnimationFrame(quadro);
  const alvo = arruma(janelas, sel, fila.clientWidth, fila.clientHeight), t0 = performance.now(), e = devicePixelRatio, topo = fila.getBoundingClientRect().top;
  const de = janelas.map((j, i) => j.em || alvo[i]);
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) ms = 0;
  const passo = (agora) => {
    if (!aberto) return;
    const t = Math.min(1, ms ? Math.max(0, agora - t0) / ms : 1), k = 1 - (1 - t) ** 4;
    janelas.forEach((j, i) => {
      const mix = (c) => de[i][c] + (alvo[i][c] - de[i][c]) * k;
      j.em = { x: mix("x"), w: mix("w"), a: mix("a") };
      Object.assign(j.el.style, { width: `${j.em.w}px`, height: `${j.em.a}px`, transform: `translate(${j.em.x}px, -50%)` });
    });
    window.palco?.miniaturas(janelas.map((j) => ({ h: j.h, x: j.em.x * e, y: (topo + (fila.clientHeight - j.em.a) / 2) * e, w: j.em.w * e, a: j.em.a * e })));
    // as miniaturas surgem em 160 ms: segue até lá mesmo sem nada andando
    if (t < 1 || agora - t0 < 200) quadro = requestAnimationFrame(passo);
  };
  passo(t0);
}

function escolhe(i, ms = DURA) {
  if (!janelas.length) return;
  sel = (i + janelas.length) % janelas.length;
  janelas.forEach((j, n) => {
    j.el.classList.toggle("sel", n === sel);
    j.el.setAttribute("aria-selected", String(n === sel));
    $(j.el, ".nome span").textContent = n === sel ? j.titulo : j.nome;
  });
  anda(ms);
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
    j.em = null;
    if (j.toca) poeDisco(j);
    return el;
  }));
}

const ir = () => { if (janelas[sel]) window.palco?.ir(janelas[sel].h); };
function encerrar() {
  const j = janelas[sel];
  if (!j) return;
  window.palco?.encerrar(j.h);
  if (j.toca) gira?.(false);
  janelas.splice(sel, 1);
  j.el.remove();
  vazio.hidden = Boolean(janelas.length);
  if (janelas.length) escolhe(Math.min(sel, janelas.length - 1));
  else window.palco?.miniaturas([]);
}

/** Win+Tab: fechado, abre já na janela anterior; aberto, anda (com Shift, volta). */
function tab(lista, volta) {
  if (aberto) return escolhe(sel + (volta ? -1 : 1));
  janelas = lista;
  desenha();
  aberto = true;
  window.palco?.abrir();
  document.body.className = "abre";
  escolhe(volta ? -1 : 1 % Math.max(1, janelas.length), 0);
}

window.palco?.ver((sim) => {
  aberto = sim;
  document.body.className = sim ? "abre" : "fecha";
  if (!sim) { cancelAnimationFrame(quadro); gira?.(false); legenda.remove(); }
  ws?.send(JSON.stringify({ t: "manete", a: "aberto", v: sim }));
});

// manete: os mesmos comandos do teclado
const legenda = h("div", "legenda", "A  ir pra janela     B  voltar     Y  fechar a janela     LB / RB  apps");
const TECLA = { cima: "ArrowUp", baixo: "ArrowDown", esq: "ArrowUp", dir: "ArrowDown", a: "Enter", b: "Escape", y: "Delete" };
function manete({ b, d }) {
  if (b === "fecha") return window.palco?.fechar();
  if (b === "entra" || d) document.body.append(legenda);
  if (d && TECLA[b]) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: TECLA[b], bubbles: true, cancelable: true }));
}

addEventListener("keydown", (e) => {
  if (e.key === "Escape") window.palco?.fechar();
  else if (e.key === "Enter" && !e.target.closest("button")) { e.preventDefault(); ir(); }
  else if (e.key === "Delete") encerrar();
  else if (e.key === "Tab" || e.key.startsWith("Arrow")) {
    e.preventDefault();
    escolhe(sel + (e.shiftKey || e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1));
  }
});
$(document, ".tudo").onclick = (e) => { if (e.target.matches(".tudo, .fila, p")) window.palco?.fechar(); };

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
  ws.onopen = () => { ws.send(JSON.stringify({ t: "manete", a: "entrei", p: "palco" })); ws.send(JSON.stringify({ t: "palco" })); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "manete") manete(m.d);
    else if (m.t === "tab") tab(m.d, m.volta);
    else if (m.t === "media") { media = m.d; pintaFundo(); }
    else if (m.t === "video") video = m.d;
    else if (m.t === "ver") { if (ver && ver !== m.d) location.reload(); ver = m.d; }
  };
  ws.onclose = () => setTimeout(conecta, 2000);
}
conecta();
