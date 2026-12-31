// Palco (Win+Tab). O app fundo/ mostra a janela e desenha a miniatura ao vivo; aqui é a lista e o teclado.
import { $, h } from "./ui.js";

const nav = $(document, "nav"), carta = $(document, ".carta"), area = $(carta, ".area"), vazio = $(document, "p");
let ws = null, janelas = [], sel = 0, aberto = false, ver = null, espera = 0;
const icone = (j) => `/palco-icon/${j.h}`;

/** Pede a miniatura da escolhida, depois que o cartão parou no lugar. */
function espia(ms) {
  clearTimeout(espera);
  window.palco?.miniatura(0);
  espera = setTimeout(() => {
    const j = janelas[sel], r = area.getBoundingClientRect(), e = devicePixelRatio;
    if (aberto && j) window.palco?.miniatura(j.h, { x: r.x * e, y: r.y * e, w: r.width * e, h: r.height * e });
  }, ms);
}

function escolhe(i, ms = 60) {
  if (!janelas.length) return;
  sel = (i + janelas.length) % janelas.length;
  [...nav.children].forEach((b, n) => { b.classList.toggle("sel", n === sel); b.setAttribute("aria-selected", String(n === sel)); });
  nav.children[sel].scrollIntoView({ block: "nearest" });
  const j = janelas[sel];
  $(carta, "header img").src = $(area, "img").src = icone(j);
  $(carta, "header span").textContent = j.titulo;
  espia(ms);
}

/** Quem já está na lista continua onde está (reabriu no meio do fechar: volta dali); os novos entram pelo jeito de fechado. */
function desenha() {
  carta.hidden = !janelas.length;
  vazio.hidden = Boolean(janelas.length);
  const tem = new Map([...nav.children].map((b) => [Number(b.dataset.h), b]));
  janelas.forEach((j, i) => {
    let b = tem.get(j.h);
    if (!b) {
      b = h("button");
      const texto = h("span"), img = h("img");
      b.dataset.h = j.h;
      b.setAttribute("role", "option");
      img.alt = "";
      img.src = icone(j);
      texto.append(h("b"), h("small"));
      b.append(img, texto);
      const eu = () => janelas.findIndex((x) => x.h === j.h);
      b.onmousemove = () => { if (sel !== eu()) escolhe(eu()); };
      b.onclick = () => window.palco?.ir(j.h);
      nav.append(b);
    }
    tem.delete(j.h);
    b.style.setProperty("--i", i);
    $(b, "b").textContent = j.nome;
    $(b, "small").textContent = j.titulo;
    if (nav.children[i] !== b) nav.moveBefore(b, nav.children[i]);  // muda de lugar sem recomeçar a animação
  });
  for (const b of tem.values()) b.remove();
  void nav.offsetWidth;
}

const ir = () => { if (janelas[sel]) window.palco?.ir(janelas[sel].h); };
function encerrar() {
  const j = janelas[sel];
  if (!j) return;
  window.palco?.encerrar(j.h);
  janelas.splice(sel, 1);
  desenha();
  if (janelas.length) escolhe(Math.min(sel, janelas.length - 1));
  else window.palco?.miniatura(0);
}

/** Win+Tab: fechado, abre já na janela anterior; aberto, anda (com Shift, volta). */
function tab(lista, volta) {
  if (aberto) return escolhe(sel + (volta ? -1 : 1));
  janelas = lista;
  desenha();
  aberto = true;
  window.palco?.abrir();
  document.body.className = "abre";
  escolhe(volta ? -1 : 1 % Math.max(1, janelas.length), 320);
}

window.palco?.ver((sim) => {
  aberto = sim;
  document.body.className = sim ? "abre" : "fecha";
  if (!sim) { clearTimeout(espera); legenda.remove(); }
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
  else if (e.key === "Enter" && !e.target.closest("header")) { e.preventDefault(); ir(); }
  else if (e.key === "Delete") encerrar();
  else if (e.key === "Tab" || e.key.startsWith("Arrow")) {
    e.preventDefault();
    escolhe(sel + (e.shiftKey || e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 1));
  }
});
$(carta, "header button").onclick = encerrar;
area.onclick = ir;
$(document, ".tudo").onclick = (e) => { if (e.target.matches(".tudo, nav, p")) window.palco?.fechar(); };

function conecta() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { ws.send(JSON.stringify({ t: "manete", a: "entrei", p: "palco" })); ws.send(JSON.stringify({ t: "palco" })); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "manete") manete(m.d);
    else if (m.t === "tab") tab(m.d, m.volta);
    else if (m.t === "ver") { if (ver && ver !== m.d) location.reload(); ver = m.d; }
  };
  ws.onclose = () => setTimeout(conecta, 2000);
}
conecta();
