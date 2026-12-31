// A barra (Dock) da tela principal: programas, hora e, na capa, música e baterias. O app fundo/ põe por cima.
import { $, h, icon, ring, coverKeeper, coverUrls, desliza, dicas, fechaOpcoes as fechaMenu, loadArt, opcoes, teima } from "./ui.js";

import { manete } from "./manete.js";
import { vitrola } from "./meio.js";
import { teclado } from "./teclado.js";

const WIN = '<svg class="win" viewBox="0 0 24 24"><path d="M3 3h8.4v8.4H3zM12.6 3H21v8.4h-8.4zM3 12.6h8.4V21H3zM12.6 12.6H21V21h-8.4z"/></svg>';
const dock = $(document, ".dock"), pop = $(document, ".pop"), nav = $(document, "nav"), mini = $(document, ".mini");
let ws = null, media = {}, video = null, ver = null, fecha = 0;
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };

$(pop, '[data-k="rede"]').innerHTML = icon("volume-2");
$(pop, '[data-m="prev"]').innerHTML = icon("skip-back");
$(pop, '[data-m="next"]').innerHTML = icon("skip-forward");

document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || b.closest(".ctx")) return;
  if (b.dataset.k) send({ t: "barra", a: "tecla", k: b.dataset.k });
  else if (b.dataset.id) send({ t: "barra", a: "abrir", id: b.dataset.id });
  else if (b.dataset.m) send({ t: "media", a: b.dataset.m });
  else if (b === mini) abre(pop.hidden);
});

dicas();

// o resto da janela é vidro: o clique passa pra quem está embaixo
let dentro = false, arrasto = null, puxando = false, fechaOpcoes = () => {}, some = 0;
addEventListener("mousemove", (e) => {
  const agora = Boolean(arrasto || puxando || e.target.closest?.(".dock, .pop, .ctx, .fundos, .painel, .teclado, .previas"));
  if (agora !== dentro) window.barra?.mouse((dentro = agora));
});
document.addEventListener("mouseleave", () => window.barra?.mouse((dentro = false)));

// escondida até o app chamar (tecla Windows ou mouse na borda de baixo)
if (window.barra) document.body.classList.add("fora");
window.barra?.ver((sim) => {
  document.body.classList.toggle("fora", !sim);
  if (sim) requestAnimationFrame(() => requestAnimationFrame(() => window.barra.subi?.()));  // desenhou mesmo
  if (!sim) { dentro = false; abre(false); abreFundos(false); abrePainel(false); fechaPrevias(); fechaOpcoes(); }
});

// botão direito: o que dá pra fazer com o programa; no resto da barra, só adicionar
dock.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  abre(false);
  fechaPrevias();
  const b = e.target.closest("[data-id]"), a = b && lista.find((x) => x.id === b.dataset.id);
  const manda = (acao) => () => send({ t: "barra", a: acao, id: a.id });
  const r = (b || dock).getBoundingClientRect();
  fechaOpcoes = opcoes(b ? r.x + r.width / 2 : e.clientX, dock.getBoundingClientRect().y - 8, [
    ...(a ? [
      a.aberto && !a.fixavel ? null : { nome: a.aberto ? "Abrir outra janela" : "Abrir", icone: a.aberto ? "plus" : "external-link", faz: manda(a.aberto ? "nova" : "abrir") },
      a.fixavel || a.fixo ? { nome: a.fixo ? "Tirar da barra" : "Fixar na barra", icone: "pin", faz: manda("alternar") } : null,
      a.aberto ? { nome: a.janelas > 1 ? `Fechar as ${a.janelas} janelas` : "Fechar janela", icone: "x", faz: manda("fechar") } : null,
    ].filter(Boolean).concat(null) : []),
    { nome: "Adicionar à barra…", icone: "layout-grid", faz: () => send({ t: "barra", a: "escolher" }) },
  ], { acima: true });
  const m = $(document, ".ctx");
  m.addEventListener("mouseenter", () => clearTimeout(some));
  m.addEventListener("mouseleave", () => { some = setTimeout(fechaOpcoes, 600); });
});

// apps em segundo plano (a bandeja do Windows): o clique e o botão direito vão pro próprio programa
const fundos = $(document, ".fundos"), seta = $(dock, ".seta");
seta.innerHTML = icon("chevron-down");
let fechaFundos = 0, preso = false;  // preso: o menu do programa está aberto, a barra espera
function abreFundos(sim) {
  clearTimeout(fechaFundos);
  fundos.hidden = !sim;
  preso = false;
  seta.setAttribute("aria-expanded", String(sim));
  if (!sim) return;
  abre(false);
  const r = seta.getBoundingClientRect();
  fundos.style.left = `${Math.min(innerWidth - fundos.offsetWidth - 8, r.x + r.width / 2 - fundos.offsetWidth / 2)}px`;
}
seta.addEventListener("click", () => abreFundos(fundos.hidden));
for (const el of [seta, fundos]) {
  el.addEventListener("mouseenter", () => { clearTimeout(fechaFundos); preso = false; });
  el.addEventListener("mouseleave", () => { if (!preso) fechaFundos = setTimeout(() => abreFundos(false), 600); });
}
for (const [ev, b] of [["click", "esq"], ["dblclick", "duplo"], ["contextmenu", "dir"]]) {
  fundos.addEventListener(ev, (e) => {
    e.preventDefault();
    const id = e.target.closest("[data-b]")?.dataset.b;
    if (!id) return;
    if (b === "dir") { preso = true; window.barra?.segurar(); }
    send({ t: "barra", a: "bandeja", b, id });
  });
}

// arrastar um fixo muda o lugar dele (e o número do Win+1 a 9)
nav.addEventListener("mousedown", (e) => {
  const b = e.target.closest("[data-id]");
  if (e.button !== 0 || !b || !fixo(b)) return;
  let x0 = e.clientX, x = x0, mexeu = false, quadro = 0;
  const passo = b.offsetWidth + 4;
  const desenha = () => {
    quadro = 0;
    // passa do meio do vizinho com folga: bem na linha, a mão tremendo faria trocar e destrocar
    for (;;) {
      const lado = x - x0 > passo * .6 ? 1 : x - x0 < -passo * .6 ? -1 : 0;
      const viz = lado > 0 ? b.nextElementSibling : lado < 0 ? b.previousElementSibling : null;
      if (!viz || !fixo(viz)) break;
      x0 += lado * passo;
      desliza([viz], () => { if (lado > 0) b.before(viz); else b.after(viz); });
    }
    b.style.translate = `${x - x0}px`;
  };
  const move = (ev) => {
    if (!(ev.buttons & 1)) return solta();  // soltou fora da janela: o mouseup não chegou
    x = ev.clientX;
    if (!mexeu && Math.abs(x - x0) < 8) return;
    if (!mexeu) {
      mexeu = true;
      arrasto = b;
      b.classList.add("arrasta");
      nav.classList.add("movendo");
    }
    quadro ||= requestAnimationFrame(desenha);  // o mouse avisa mais vezes do que a tela desenha
  };
  const solta = () => {
    removeEventListener("mousemove", move);
    removeEventListener("mouseup", solta);
    arrasto = null;
    if (quadro) { cancelAnimationFrame(quadro); desenha(); }
    nav.classList.remove("movendo");
    desliza([b], () => { b.classList.remove("arrasta"); b.style.translate = ""; });
    if (!mexeu) return;
    const come = (c) => c.stopPropagation();  // o clique que vem com o soltar não vale
    addEventListener("click", come, { capture: true, once: true });
    setTimeout(() => removeEventListener("click", come, { capture: true }), 0);
    send({ t: "barra", a: "ordem", ids: [...nav.children].filter(fixo).map((x) => x.dataset.id) });
  };
  addEventListener("mousemove", move);
  addEventListener("mouseup", solta);
});

// painel rápido: Wi-Fi, Bluetooth, modo avião e brilho; o botão dele na barra é a bateria
const painel = $(document, ".painel"), estado = $(dock, ".estado"), trilho = $(painel, ".trilho");
const RADIOS = [["wifi", "wifi", "Wi-Fi", "wifi"], ["bt", "bluetooth", "Bluetooth", "bluetooth"], ["aviao", "plane", "Modo avião", ""]];
let fechaPainel = 0, ctl = {}, bate = null, mandou = -1e4;
$(painel, ".brilho > span").innerHTML = icon("sun");
$(painel, '.carga [data-k="rede"]').innerHTML = icon("volume-2");
const radios = RADIOS.map(([k, ic, nome, ajuste]) => {
  const caixa = h("div", "radio"), b = h("button", "liga");
  b.innerHTML = icon(ic);
  b.append(h("span", "", nome), h("small"));
  b.addEventListener("click", () => {
    if (b.getAttribute("aria-busy") === "true") return;
    const v = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(v));  // responde na hora; o Windows confirma em 1 s
    b.setAttribute("aria-busy", "true");
    send({ t: "barra", a: "controles", k, v });
  });
  caixa.append(b);
  if (ajuste) {
    const a = h("button", "ajuste");
    a.title = k === "wifi" ? "Escolher a rede" : "Escolher o aparelho";
    a.innerHTML = icon("chevron-down");
    a.addEventListener("click", () => vista(k));
    caixa.append(a);
  }
  return { k, caixa, b };
});
$(painel, ".radios").append(...radios.map((r) => r.caixa));

// a lista de redes ou de aparelhos, no lugar dos botões
const escolha = $(painel, ".escolha"), itens = $(escolha, ".itens");
let vendo = "", ocupado = "", falhou = "";
$(escolha, ".volta").innerHTML = icon("chevron-down");
$(escolha, ".volta").addEventListener("click", () => vista(""));
$(escolha, ".outra").addEventListener("click", () => { send({ t: "sistema", a: vendo === "wifi" ? "wifi" : "bluetooth" }); abrePainel(false); });
function vista(k) {
  vendo = k;
  ocupado = falhou = "";
  painel.dataset.vista = k;
  escolha.hidden = !k;
  if (!k) return;
  $(escolha, "header b").textContent = k === "wifi" ? "Redes Wi-Fi" : "Aparelhos Bluetooth";
  $(escolha, ".outra").textContent = k === "wifi" ? "Rede nova, com senha…" : "Parear aparelho novo…";
  itens.replaceChildren(h("p", "", ctl[k] ? "Procurando…" : k === "wifi" ? "O Wi-Fi está desligado" : "O Bluetooth está desligado"));
  itens.scrollTop = 0;
  if (ctl[k]) send({ t: "barra", a: "controles", k: k === "wifi" ? "redes" : "aparelhos" });
}
function linha(i) {
  const wifi = vendo === "wifi", id = wifi ? i.nome : i.id, ligada = wifi ? i.ligada : i.ligado, pode = wifi || i.som;
  const b = h("button", "item"), diz = h("small");
  b.innerHTML = icon(wifi ? "wifi" : i.icone);
  if (wifi) b.firstChild.style.opacity = i.sinal >= 65 ? 1 : i.sinal >= 40 ? .65 : .4;
  b.append(h("span", "", i.nome), diz);
  diz.textContent = ocupado === id ? (ligada && !wifi ? "Desconectando…" : "Conectando…") : falhou === id ? "Não conectou" : ligada ? "Conectado" : wifi ? (i.salva ? "Salva" : "") : i.som ? "" : "Liga sozinho";
  if (wifi && i.senha && !i.salva) diz.innerHTML = icon("lock");
  b.classList.toggle("ligada", ligada);
  b.setAttribute("aria-busy", String(ocupado === id));
  b.disabled = !pode;
  b.addEventListener("click", () => {
    if (ocupado || (wifi && ligada)) return;
    // rede que este PC não conhece: a senha é digitada na tela do Windows, não aqui
    if (wifi && !i.salva) { send({ t: "sistema", a: "wifi" }); return abrePainel(false); }
    ocupado = id;
    falhou = "";
    send(wifi ? { t: "barra", a: "controles", k: "rede", nome: i.nome } : { t: "barra", a: "controles", k: "aparelho", id: i.id, v: !ligada });
    b.replaceWith(linha(i));
  });
  return b;
}

function pintaPainel() {
  for (const { k, caixa, b } of radios) {
    caixa.hidden = ctl[k] == null;
    b.setAttribute("aria-pressed", String(Boolean(ctl[k])));
    b.setAttribute("aria-busy", "false");
    $(b, "small").textContent = k === "wifi" && ctl.rede ? ctl.rede : ctl[k] ? "Ligado" : "Desligado";
  }
  $(painel, ".brilho").hidden = ctl.brilho == null;
  if (ctl.brilho != null && !puxando && performance.now() - mandou > 1500) claro(ctl.brilho);
  pintaBateria();
}
function claro(v) {
  trilho.style.setProperty("--v", (v - 5) / 95);
  trilho.setAttribute("aria-valuenow", v);
  $(painel, ".brilho b").textContent = `${v}%`;
}
const tempo = (s, m = Math.round(s / 60)) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
function pintaBateria() {
  // é o único jeito de abrir o painel rápido: PC sem bateria fica com o botão, só com o ícone
  estado.hidden = !bate && ctl.wifi == null && ctl.bt == null;
  if (!bate) {
    estado.classList.remove("fraca");
    estado.innerHTML = icon(ctl.aviao ? "plane" : ctl.wifi || ctl.bt == null ? "wifi" : "bluetooth");
    estado.title = "Wi-Fi e Bluetooth";
    $(painel, ".carga span").textContent = "";
    return;
  }
  const { pct, charging, falta } = bate, w = Math.max(1.5, (pct / 100) * 14).toFixed(1);
  estado.classList.toggle("fraca", pct <= 20 && !charging);
  estado.innerHTML = `${ctl.aviao ? icon("plane") : ctl.wifi === false ? "" : icon("wifi")}<svg class="pilha" viewBox="0 0 26 14"><rect x=".75" y=".75" width="20.5" height="12.5" rx="3.6"/><path d="M23.6 4.8v4.4"/><rect class="cheia" x="4" y="4" width="${w}" height="6" rx="1.4"/></svg>${charging ? icon("zap") : ""}`;
  estado.append(h("b", "", `${pct}%`));
  estado.title = charging ? "Carregando na tomada" : "Bateria do notebook";
  $(painel, ".carga span").textContent = `Bateria ${pct}% · ${charging ? (pct >= 100 ? "cheia, na tomada" : "carregando") : falta ? `uns ${tempo(falta)}` : "fora da tomada"}`;
}
function abrePainel(sim) {
  clearTimeout(fechaPainel);
  vista("");
  painel.hidden = !sim;
  estado.setAttribute("aria-expanded", String(sim));
  if (!sim) return;
  abre(false);
  abreFundos(false);
  send({ t: "barra", a: "controles" });
  const r = estado.getBoundingClientRect();
  painel.style.left = `${Math.max(8, Math.min(innerWidth - painel.offsetWidth - 8, r.x + r.width / 2 - painel.offsetWidth / 2))}px`;
}
estado.addEventListener("click", () => abrePainel(painel.hidden));
for (const el of [estado, painel]) {
  el.addEventListener("mouseenter", () => clearTimeout(fechaPainel));
  el.addEventListener("mouseleave", () => { if (!puxando) fechaPainel = setTimeout(() => abrePainel(false), 700); });
}
const poeBrilho = (v) => {
  ctl.brilho = Math.max(5, Math.min(100, Math.round(v)));
  mandou = performance.now();
  claro(ctl.brilho);
  send({ t: "barra", a: "controles", k: "brilho", v: ctl.brilho });
};
trilho.addEventListener("mousedown", (e) => {
  if (e.button !== 0) return;
  puxando = true;
  const anda = (ev) => { const r = trilho.getBoundingClientRect(); poeBrilho(5 + 95 * Math.max(0, Math.min(1, (ev.clientX - r.x - 11) / (r.width - 22)))); };
  const solta = () => { puxando = false; removeEventListener("mousemove", anda); removeEventListener("mouseup", solta); };
  anda(e);
  addEventListener("mousemove", anda);
  addEventListener("mouseup", solta);
});
$(painel, ".brilho").addEventListener("wheel", (e) => { if (ctl.brilho != null) poeBrilho(ctl.brilho - Math.sign(e.deltaY) * 5); }, { passive: true });
trilho.addEventListener("keydown", (e) => {
  const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
  if (d) poeBrilho(ctl.brilho + d);
});

function abre(sim) {
  clearTimeout(fecha);
  pop.hidden = !sim;
  mini.setAttribute("aria-expanded", String(sim));
  if (!sim) return;
  const r = mini.getBoundingClientRect();
  pop.style.left = `${Math.min(innerWidth - 348, r.right - 320)}px`;
}
mini.addEventListener("mouseenter", () => { abrePainel(false); abre(true); });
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

// mouse parado num programa aberto: as janelas dele ao vivo (quem desenha é o Windows, por cima das caixas). O clique vai
// pra janela, o × fecha; com as prévias já abertas, passar pra outro programa troca na hora
const previas = $(document, ".previas");
let deQuem = "", espera = 0, tira = 0, girando = null;
function fechaPrevias() {
  clearTimeout(espera);
  clearTimeout(tira);
  deQuem = "";
  girando?.(false);
  girando = null;
  if (previas.hidden) return;
  previas.hidden = true;
  nav.querySelector("[aria-expanded]")?.removeAttribute("aria-expanded");
  window.barra?.miniaturas([]);
}
const saiu = () => { clearTimeout(espera); clearTimeout(tira); tira = setTimeout(fechaPrevias, 260); };
nav.addEventListener("mouseover", (e) => {
  const b = e.target.closest("[data-id]");
  if (!b || arrasto) return;
  clearTimeout(espera);
  if (!b.classList.contains("aberto")) return saiu();
  clearTimeout(tira);
  if (b.dataset.id === deQuem) return;
  espera = setTimeout(() => { deQuem = b.dataset.id; send({ t: "barra", a: "previa", id: deQuem }); }, previas.hidden ? 380 : 60);
});
nav.addEventListener("mouseleave", saiu);
previas.addEventListener("mouseenter", () => { clearTimeout(tira); clearTimeout(espera); });
previas.addEventListener("mouseleave", saiu);
nav.addEventListener("mousedown", fechaPrevias);  // clicou ou vai arrastar
function poeMinis() {
  const e = devicePixelRatio, t0 = performance.now(), de = deQuem;
  const passo = () => {
    if (previas.hidden || de !== deQuem) return;
    window.barra?.miniaturas([...previas.children].map((c) => { const r = $(c, ".vista").getBoundingClientRect(); return { h: Number(c.dataset.h), x: r.x * e, y: r.y * e, w: r.width * e, a: r.height * e }; }));
    if (performance.now() - t0 < 260) requestAnimationFrame(passo);  // elas surgem em 160 ms
  };
  passo();
}
function mostraPrevias(d) {
  const b = [...nav.children].find((x) => x.dataset.id === d.id);
  if (d.id !== deQuem || !b || arrasto) return;
  if (!d.janelas.length) return fechaPrevias();
  abre(false); abreFundos(false); abrePainel(false);
  girando?.(false);
  girando = null;
  nav.querySelector("[aria-expanded]")?.removeAttribute("aria-expanded");
  b.setAttribute("aria-expanded", "true");  // e a caixinha com o nome não aparece por cima
  // cabem na largura da barra: muitas janelas, menores
  const alto = 132, larguras = d.janelas.map((j) => Math.max(110, Math.min(250, alto * j.w / j.a))), cabe = Math.min(1, (innerWidth - 60) / larguras.reduce((x, y) => x + y + 24, 0));
  previas.replaceChildren(...d.janelas.map((j, i) => {
    const c = h("div", "janelinha"), topo = h("div", "nomej"), vista = h("button", "vista"), x = h("button", "xis", "×"), img = h("img");
    c.dataset.h = j.h;
    c.style.width = `${larguras[i] * cabe}px`;
    img.alt = "";
    img.src = `/palco-icon/${j.h}`;
    vista.style.height = `${alto * cabe}px`;
    vista.setAttribute("aria-label", `Ir pra ${j.titulo}`);
    vista.addEventListener("click", () => { fechaPrevias(); window.barra?.ir(j.h); });
    x.setAttribute("aria-label", `Fechar ${j.titulo}`);
    x.addEventListener("click", () => { window.barra?.encerrar(j.h); c.remove(); if (previas.children.length) { ajeita(b); poeMinis(); } else fechaPrevias(); });
    topo.append(img, h("span", "", j.titulo), x);
    c.append(topo, vista);
    if (j.toca) {  // o disco de quem toca, como no Alt+Tab
      const disco = h("div", "disquinho"), selo = h("i");
      disco.append(selo);
      c.append(disco);
      c.classList.add("toca");
      loadArt(coverUrls(media, video), (url) => { if (url) selo.style.backgroundImage = `url("${url}")`; });
      girando = vitrola(selo);
      girando(true);
    }
    return c;
  }));
  previas.hidden = false;
  ajeita(b);
  poeMinis();
}
function ajeita(b) {
  const r = b.getBoundingClientRect();
  previas.style.left = `${Math.max(8, Math.min(innerWidth - previas.offsetWidth - 8, r.x + r.width / 2 - previas.offsetWidth / 2))}px`;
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
  img.draggable = false;
  b.append(img);
  teima(img, `/barra-icon/${encodeURIComponent(a.id)}`, () => h("b", "", a.nome.slice(0, 2)));
  return b;
}

// a janela que minimiza entra por trás do ícone do programa dela: o app precisa saber onde ele fica (com a barra em pé, que é
// como ela vai estar quando a janela chegar) e o ícone dá um pulinho ao receber ou soltar a janela
function lugares() {
  const e = devicePixelRatio, x0 = (innerWidth - dock.offsetWidth) / 2 + dock.clientLeft, y = innerHeight - 8 - dock.offsetHeight / 2;
  const meio = (b) => [(x0 + b.offsetLeft + b.offsetWidth / 2) * e, y * e];
  window.barra?.lugares([[0, [innerWidth / 2 * e, y * e]], ...lista.flatMap((a) => { const b = [...nav.children].find((n) => n.dataset.id === a.id); return b ? a.hwnds.map((j) => [j, meio(b)]) : []; })]);
}
if (window.barra) new ResizeObserver(lugares).observe(dock);
window.barra?.recebe((j) => {
  const a = lista.find((i) => i.hwnds.includes(j)), img = a && [...nav.children].find((b) => b.dataset.id === a.id)?.querySelector("img");
  if (img && !matchMedia("(prefers-reduced-motion: reduce)").matches) img.animate([{ scale: 1 }, { scale: 1.22, offset: .4 }, { scale: 1 }], { duration: 300, easing: "cubic-bezier(.23, 1, .32, 1)" });
});

/** Mandou abrir: o ícone pula até a janela aparecer (ou desiste em 12 s). */
const abrindo = new Map();
let lista = [];
const fixo = (b) => lista.some((a) => a.id === b.dataset.id && a.fixo);
function pula(id, sim) {
  clearTimeout(abrindo.get(id));
  if (sim) abrindo.set(id, setTimeout(() => pula(id, false), 12000)); else abrindo.delete(id);
  const b = [...nav.children].find((x) => x.dataset.id === id);
  b?.classList.toggle("abrindo", sim);
  b?.setAttribute("aria-busy", String(sim));
}

// manete: chega aqui descendo da tela de apps ou da inicial; a barra fica de pé enquanto o destaque está nela
const controle = manete({
  inicio: ".app",
  alvos: ".dock button",
  camadas: [[".teclado", () => {}], [".pop", () => abre(false)], [".fundos", () => abreFundos(false)], [".painel", () => abrePainel(false)], [".ctx", () => fechaMenu()]],
  volta: () => send({ t: "manete", a: "sai", lado: "cima" }),
  sai: (lado) => { if (lado === "cima") send({ t: "manete", a: "sai", lado }); },
});

const escrita = teclado(send);

const on = {
  escrever(sim) {
    escrita.abre(sim);
    document.body.classList.toggle("escrevendo", sim);
    on.manete({ b: sim ? "entra" : "some" });
  },
  manete(d) {
    if (d.b === "entra" || d.b === "some") window.barra?.manete(d.b === "entra");
    if (d.b === "some") { abre(false); abreFundos(false); abrePainel(false); fechaMenu(); }
    if (escrita.aberto() && escrita.botao(d.b, d.d)) return;
    // o menu desses é do próprio programa e abre onde está o mouse: com a manete só o A
    if (d.b === "x" && !fundos.hidden) return;
    controle(d);
  },
  abrindo(d) { pula(d.id, true); if (d.tecla) window.barra?.chamar(); },
  barra(d) {
    if (arrasto) return;  // no meio do arrastar: ao soltar vem a lista nova
    lista = d;
    // reaproveita os botões: trocar tudo no meio de um clique perderia o clique (e cortaria o pulo)
    const tem = new Map([...nav.children].map((b) => [b.dataset.id, b]));
    const nova = d.map((a) => {
      if (a.aberto && abrindo.has(a.id)) pula(a.id, false);
      let b = tem.get(a.id);
      if (!b) {
        b = cria(a);
        if (tem.size) b.animate({ opacity: [0, 1] }, 200);  // recém-chegado; no CSS, quem só muda de lugar piscaria
      }
      b.classList.toggle("aberto", a.aberto);
      b.classList.toggle("ativo", a.ativo);
      return b;
    });
    if (nova.some((b, i) => nav.children[i + 1] !== b) || nav.children.length !== nova.length + 1) desliza([...nav.children], () => nav.replaceChildren(inicio, ...nova));
    lugares();
  },
  previa: mostraPrevias,
  bandeja(d) {
    seta.hidden = !d.length;
    if (!d.length) abreFundos(false);
    const tem = new Map([...fundos.children].map((b) => [b.dataset.b, b]));
    fundos.replaceChildren(...d.map((i) => {
      let b = tem.get(i.id);
      if (!b) { b = h("button"); b.dataset.b = i.id; b.append(h("img")); }
      const img = b.firstChild, src = `/bandeja-icon/${i.id}?v=${i.v}`;
      if (img.getAttribute("src") !== src) img.src = src;
      img.alt = b.title = i.nome;
      return b;
    }));
  },
  media(d) { media = d || {}; musica(); },
  video(d) { video = d; musica(); },
  clima(d) { $(pop, ".clima").textContent = d?.temp != null ? `${Math.round(d.temp)}°` : ""; },
  controles(d) { ctl = d || {}; pintaPainel(); },
  lista(d) {
    if (d.k !== vendo) return;
    // a que veio da procura não mexe no que está conectando
    if ("falhou" in d) { if (ocupado) falhou = d.falhou || ""; ocupado = ""; }
    itens.replaceChildren(...d.l.map(linha));
    if (!d.l.length) itens.append(h("p", "", vendo === "wifi" ? "Nenhuma rede por perto" : "Nenhum aparelho pareado"));
  },
  bat(d) {
    bate = d.laptop || null;
    pintaBateria();
    const lista = [...(d.laptop ? [{ icon: "laptop", ...d.laptop }] : []), ...(d.bt || []).map((b) => ({ icon: "headphones", ...b })), ...(d.tablet || [])];
    $(pop, ".aneis").replaceChildren(...lista.slice(0, 4).map((b) =>
      ring(b.pct, "", b.dir >= 0 ? `${b.pct}·${b.dir}` : b.pct < 0 ? "—" : `${b.pct}%`, b.icon, b.charging, b.dir, b.lado)));
  },
  ver(d) { if (ver && ver !== d) location.reload(); ver = d; },
};

function conecta() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { send({ t: "barra", a: "entrei" }); send({ t: "barra", a: "controles" }); send({ t: "manete", a: "entrei", p: "barra" }); };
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
