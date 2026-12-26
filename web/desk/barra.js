// A barra (Dock) da tela principal: programas, hora e, na capa, música e baterias. O app fundo/ põe por cima.
import { $, h, icon, ring, coverKeeper, coverUrls } from "./ui.js";

const WIN = '<svg class="win" viewBox="0 0 24 24"><path d="M3 3h8.4v8.4H3zM12.6 3H21v8.4h-8.4zM3 12.6h8.4V21H3zM12.6 12.6H21V21h-8.4z"/></svg>';
const dock = $(document, ".dock"), pop = $(document, ".pop"), nav = $(document, "nav"), mini = $(document, ".mini");
let ws = null, media = {}, video = null, ver = null, fecha = 0;
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

for (const [k, i] of [["busca", "search"], ["rede", "volume-2"]]) $(pop, `[data-k="${k}"]`).innerHTML = icon(i);
$(pop, '[data-m="prev"]').innerHTML = icon("skip-back");
$(pop, '[data-m="next"]').innerHTML = icon("skip-forward");

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.k) send({ t: "barra", a: "tecla", k: b.dataset.k });
  else if (b.dataset.id) send({ t: "barra", a: "abrir", id: b.dataset.id });
  else if (b.dataset.m) send({ t: "media", a: b.dataset.m });
  else if (b === mini) abre(pop.hidden);
});

// o resto da janela é vidro: o clique passa pra quem está embaixo
let dentro = false;
addEventListener("mousemove", (e) => {
  const agora = Boolean(e.target.closest?.(".dock, .pop"));
  if (agora !== dentro) window.barra?.mouse((dentro = agora));
});
document.addEventListener("mouseleave", () => window.barra?.mouse((dentro = false)));

// escondida até o app chamar (tecla Windows ou mouse na borda de baixo)
if (window.barra) document.body.classList.add("fora");
window.barra?.ver((sim) => {
  document.body.classList.toggle("fora", !sim);
  if (!sim) { dentro = false; abre(false); }
});

function abre(sim) {
  clearTimeout(fecha);
  pop.hidden = !sim;
  mini.setAttribute("aria-expanded", String(sim));
  if (!sim) return;
  const r = mini.getBoundingClientRect();
  pop.style.left = `${Math.min(innerWidth - 348, r.right - 320)}px`;
}
mini.addEventListener("mouseenter", () => abre(true));
for (const el of [mini, pop]) {
  el.addEventListener("mouseenter", () => clearTimeout(fecha));
  el.addEventListener("mouseleave", () => { fecha = setTimeout(() => abre(false), 350); });
}

/** A cor da capa (média) pinta o que está aceso, como nas telas. */
function pinta(url) {
  const img = new Image();
  img.onload = () => {
    const c = document.createElement("canvas").getContext("2d");
    c.drawImage(img, 0, 0, 1, 1);
    const [r, g, b] = c.getImageData(0, 0, 1, 1).data, k = 210 / Math.max(r, g, b, 1);
    document.body.style.setProperty("--cor", [r, g, b].map((v) => Math.round(v * k)).join(" "));
  };
  img.src = url;
}
const cover = coverKeeper((url) => {
  for (const el of document.querySelectorAll(".capa")) {
    el.style.backgroundImage = url ? `url("${url}")` : "";
    el.innerHTML = url ? "" : icon("music");
  }
  if (url.startsWith("/")) pinta(url);  // capa de fora não deixa ler os pontos
});

function musica() {
  $(pop, ".nomes b").textContent = media.title || "Nada tocando";
  $(pop, ".nomes span").textContent = media.title ? media.artist || "" : "";
  $(pop, '[data-m="toggle"]').innerHTML = icon(media.playing ? "pause" : "play");
  cover(coverUrls(media, video));
}

const inicio = h("button", "app");
inicio.dataset.k = "inicio";
inicio.title = "Iniciar";
inicio.innerHTML = WIN;
function cria(a) {
  const b = h("button", "app"), img = h("img");
  b.dataset.id = a.id;
  b.title = a.nome;
  img.alt = a.nome;
  img.src = `/barra-icon/${encodeURIComponent(a.id)}`;
  img.onerror = () => img.replaceWith(h("b", "", a.nome.slice(0, 2)));
  b.append(img);
  return b;
}

/** Mandou abrir: o ícone pula até a janela aparecer (ou desiste em 12 s). */
const abrindo = new Map();
function pula(id, sim) {
  clearTimeout(abrindo.get(id));
  if (sim) abrindo.set(id, setTimeout(() => pula(id, false), 12000)); else abrindo.delete(id);
  const b = [...nav.children].find((x) => x.dataset.id === id);
  b?.classList.toggle("abrindo", sim);
  b?.setAttribute("aria-busy", String(sim));
}

const on = {
  abrindo(d) { pula(d.id, true); if (d.tecla) window.barra?.chamar(); },
  barra(d) {
    // reaproveita os botões: trocar tudo no meio de um clique perderia o clique (e cortaria o pulo)
    const tem = new Map([...nav.children].map((b) => [b.dataset.id, b]));
    const nova = d.map((a) => {
      if (a.aberto && abrindo.has(a.id)) pula(a.id, false);
      let b = tem.get(a.id);
      if (!b) b = cria(a);
      b.classList.toggle("aberto", a.aberto);
      b.classList.toggle("ativo", a.ativo);
      return b;
    });
    if (nova.some((b, i) => nav.children[i + 1] !== b) || nav.children.length !== nova.length + 1) nav.replaceChildren(inicio, ...nova);
  },
  media(d) { media = d || {}; musica(); },
  video(d) { video = d; musica(); },
  clima(d) { $(pop, ".clima").textContent = d?.temp != null ? `${Math.round(d.temp)}°` : ""; },
  bat(d) {
    const lista = [...(d.laptop ? [{ icon: "laptop", ...d.laptop }] : []), ...(d.bt || []).map((b) => ({ icon: "headphones", ...b })), ...(d.tablet || [])];
    $(pop, ".aneis").replaceChildren(...lista.slice(0, 4).map((b) =>
      ring(b.pct, "", b.dir >= 0 ? `${b.pct}·${b.dir}` : b.pct < 0 ? "—" : `${b.pct}%`, b.icon, b.charging, b.dir, b.lado)));
  },
  ver(d) { if (ver && ver !== d) location.reload(); ver = d; },
};

function conecta() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => send({ t: "barra", a: "entrei" });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); on[m.t]?.(m.d); };
  ws.onclose = () => setTimeout(conecta, 2000);
}
conecta();

function hora() {
  const d = new Date();
  $(dock, ".hora b").textContent = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  $(dock, ".hora span").textContent = d.toLocaleDateString("pt-BR", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
}
hora();
setInterval(hora, 5000);
