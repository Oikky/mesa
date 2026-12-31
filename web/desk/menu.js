// Tela de apps (no lugar do Iniciar). O app fundo/ mostra e esconde a janela; aqui é a lista e a busca.
import { $, h, icon, botaoJogo, dicas, fechaOpcoes, itensJogo, opcoes as menuDe, teima } from "./ui.js";

import { manete } from "./manete.js";
import { conta, escreve } from "./conta.js";

const main = $(document, "main"), campo = $(main, "input"), ul = $(main, "ul"), soltos = $(main, ".soltos"), estante = $(main, ".biblioteca");
const jogosEl = $(document, ".jogos"), energia = $(document, ".energia"), opcoes = $(document, ".opcoes");
// tudo: "" (tela inicial), "apps" (a lista toda) ou "jogos" (a biblioteca)
let ws = null, dados = { apps: [], fixos: [], jogos: [], barra: [] }, achados = [], sel = 0, tudo = "", biblioteca = [], ver = null, desenhado = "";
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
const fechar = () => window.menu?.fechar();
const icone = (a) => {
  const img = h("img");
  img.alt = "";
  img.loading = "lazy";
  if (a.jogo) { img.className = "capa"; if (a.capa) teima(img, a.capa); }
  else teima(img, `/menu-icon?v=2&id=${encodeURIComponent(a.id)}`);
  return img;
};

$(main, ".busca").insertAdjacentHTML("afterbegin", icon("search"));
energia.innerHTML = icon("power");
dicas();

const abrir = (a) => { send({ t: "apps", a: "abrir", id: a.id }); fechar(); };
const doJogo = (id) => `steam://rungameid/${id}`;
let escolhendo = false;  // veio do "Adicionar à barra…": o clique põe e tira da barra em vez de abrir
function modo(sim) {
  escolhendo = sim;
  $(document, ".tudo").classList.toggle("escolhendo", sim);
}
$(main, ".escolha button").onclick = () => fechar();

/** Clique abre; botão direito mostra o que dá pra fazer. `a.jogo` = número do jogo na Steam. */
function liga(el, a) {
  const naBarra = dados.barra.includes(a.id), tem = a.tem !== false, jogo = a.jogo || a.id.match(/^steam:\/\/rungameid\/(\d+)$/)?.[1];
  const manda = (acao, sai) => () => { send({ t: "apps", a: acao, id: a.id }); if (sai) fechar(); };
  const abre = () => { if (a.jogo) { send({ t: "jogo", id: a.jogo }); fechar(); } else abrir(a); };
  const fixa = { nome: dados.fixos.includes(a.id) ? "Tirar desta tela" : "Fixar nesta tela", icone: "star", faz: manda("fixar") };
  el.classList.toggle("nabarra", naBarra);
  el.title = a.nome;
  el.onclick = () => (escolhendo ? manda("barra")() : abre());
  el.oncontextmenu = (e) => {
    e.preventDefault();
    const programa = !a.id.includes("://") && !a.id.includes("!");  // da Loja não tem .exe pra mostrar
    menuDe(e.clientX, e.clientY, jogo ? [...itensJogo(jogo, naBarra, send, fechar, tem), ...(a.jogo ? [] : [null, fixa])] : [
      { nome: "Abrir", icone: "external-link", faz: abre },
      ...(programa ? [{ nome: "Abrir como administrador", icone: "lock", faz: manda("admin", true) }] : []),
      null,
      { nome: naBarra ? "Tirar da barra" : "Fixar na barra", icone: "pin", faz: manda("barra") },
      fixa,
      null,
      ...(programa ? [{ nome: "Abrir local do arquivo", icone: "folder", faz: manda("local", true) }] : []),
      { nome: "Desinstalar…", icone: "trash-2", faz: manda("desinstalar", true) },
    ], { pe: 88 });  // a barra cobre o pé desta tela
  };
}

/** Pra procurar: sem acento, maiúscula nem pontuação ("spider man" acha "Marvel’s Spider-Man"). */
const liso = (t) => t.normalize("NFD").toLowerCase().replace(/[^\p{L}\p{N} -]|[\u0300-\u036f]/gu, "").replaceAll("-", " ");

const doBotao = (j) => ({ id: /^\d+$/.test(j.id) ? doJogo(j.id) : j.id, nome: j.nome, jogo: j.id, capa: j.capa, tem: j.tem });
let feita = "";  // o que está desenhado na estante: não refaz 150 capas à toa
/** A biblioteca: instalados em cima, o resto embaixo (o clique oferece instalar). */
function desenhaEstante(q, novo) {
  const chave = JSON.stringify([q, dados.barra, biblioteca]);
  if (chave === feita) return;
  feita = chave;
  const acha = biblioteca.filter((j) => liso(j.nome).includes(q));
  const grupo = (nome, lista) => {
    if (!lista.length) return [];
    const grade = h("div", "grade");
    grade.append(...lista.map((j) => {
      const b = h("button"), foto = j.capa ? h("img") : h("i", "", j.nome), nomeEl = h("span");
      if (j.capa) { foto.alt = ""; foto.loading = "lazy"; foto.draggable = false; teima(foto, j.capa, () => h("i", "", j.nome)); }
      nomeEl.append(h("span", "", j.nome), h("small", "", j.horas ? `${j.horas} h` : j.id.startsWith("epic:") ? "Epic" : ""));
      b.append(foto, nomeEl);
      liga(b, doBotao(j));
      return b;
    }));
    const titulo = h("h2", "", nome);
    titulo.append(h("small", "", lista.length));
    return [titulo, grade];
  };
  const partes = [...grupo("Instalados", acha.filter((j) => j.tem)), ...grupo("Pra instalar", acha.filter((j) => !j.tem))];
  estante.replaceChildren(...(partes.length ? partes : [h("p", "", "Nenhum jogo com esse nome.")]));
  if (novo) estante.scrollTop = 0;
}

// o resultado da conta vai pra área de transferência; "Copiado" fica um instante na linha e a tela fecha
let copiado = "", sai = 0;
const esquece = () => { clearTimeout(sai); copiado = ""; };
function copia(r) {
  const pelaCaixa = () => {  // sem o navigator.clipboard (foco, permissão), do jeito antigo
    const t = h("textarea");
    t.value = r;
    document.body.append(t);
    t.select();
    document.execCommand("copy");
    t.remove();
    campo.focus();
  };
  if (navigator.clipboard) navigator.clipboard.writeText(r).catch(pelaCaixa);
  else pelaCaixa();
  esquece();
  copiado = r;
  acha();
  sai = setTimeout(() => { esquece(); fechar(); }, 600);
}
function linhaConta({ r, texto }, marcada) {
  const li = h("li", marcada ? "sel conta" : "conta"), nome = h("span");
  li.insertAdjacentHTML("afterbegin", icon("calculator"));
  nome.append(h("b", "", `= ${r}`), h("small", "", texto));
  const aviso = h("kbd", "", copiado === r ? "Copiado" : marcada ? "Enter" : "");
  aviso.setAttribute("aria-live", "polite");
  li.append(nome, aviso);
  li.onclick = () => copia(r);
  li.oncontextmenu = (e) => e.preventDefault();
  return li;
}

let buscado = "", marcado = 0;  // redesenhar (fixar, mensagem "apps") não tira a rolagem do lugar
function acha() {
  const q = liso(campo.value.trim()), novo = buscado !== `${tudo}:${q}`;
  buscado = `${tudo}:${q}`;
  $(document, ".tudo").classList.toggle("naestante", tudo === "jogos");
  campo.placeholder = tudo === "jogos" ? "Digite o nome do jogo" : "Digite o nome do app ou jogo";
  main.classList.toggle("achando", tudo === "apps" || (!tudo && Boolean(q)));
  if (tudo === "jogos") { achados = []; ul.replaceChildren(); return desenhaEstante(q, novo); }
  if (!tudo && !q) { achados = []; return ul.replaceChildren(); }
  const comeca = (a) => liso(a.nome).startsWith(q), temApp = new Set(dados.apps.map((a) => a.id));
  // procurando, os jogos da biblioteca que não têm atalho no Iniciar entram também, depois dos apps
  const jogos = q ? biblioteca.map(doBotao).filter((j) => !temApp.has(j.id)) : [];
  achados = [...dados.apps, ...jogos].filter((a) => liso(a.nome).includes(q)).sort((a, b) => comeca(b) - comeca(a));
  const valor = conta(campo.value);
  if (valor !== null) achados.unshift({ r: escreve(valor), texto: campo.value.trim() });
  sel = Math.max(0, Math.min(sel, achados.length - 1));
  ul.replaceChildren(...achados.map((a, i) => {
    if (a.r !== undefined) return linhaConta(a, i === sel);
    const li = h("li", i === sel ? "sel" : "");
    li.append(icone(a), h("span", "", a.nome), h("kbd", "", [i === sel && "Enter", a.tem === false && "Instalar"].filter(Boolean).join(" · ")));
    liga(li, a);
    return li;
  }));
  if (novo || sel !== marcado) ul.children[sel]?.scrollIntoView({ block: "nearest" });
  marcado = sel;
}

/** A foto da conta do Windows, a cada vez que abre (pode ter mudado); sem ela ficam as iniciais. */
function fotografa() {
  const foto = h("img");
  foto.alt = "";
  foto.onload = () => $(document, ".quem i").replaceChildren(foto);
  foto.src = `/menu-foto?${Date.now()}`;
}

function desenha() {
  const chave = JSON.stringify(dados);
  if (chave === desenhado) return;  // nada mudou: não pisca os ícones
  desenhado = chave;
  const usuario = dados.usuario || "";
  $(document, ".quem i").textContent = usuario.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  $(document, ".quem > span").textContent = usuario;
  fotografa();
  $(main, ".todos small").textContent = dados.apps.length;
  const por = new Map(dados.apps.map((a) => [a.id, a]));
  soltos.replaceChildren(...dados.fixos.filter((id) => por.has(id)).map((id, i) => {
    const b = h("button", "app");
    b.style.setProperty("--i", i);
    b.append(icone(por.get(id)), h("span", "", por.get(id).nome));
    liga(b, por.get(id));
    return b;
  }));
  jogosEl.replaceChildren(...dados.jogos.slice(0, 8).map((j, i) => {
    const b = botaoJogo(j);
    b.style.setProperty("--i", i);
    liga(b, { id: doJogo(j.id), nome: j.nome, jogo: String(j.id) });
    return b;
  }));
  acha();
}

function zera() {
  esquece();
  campo.value = "";
  tudo = "";
  sel = 0;
  opcoes.hidden = true;
  energia.setAttribute("aria-expanded", "false");
  acha();
}

function hora() {
  const d = new Date();
  $(document, ".hora b").textContent = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  $(document, ".hora span").textContent = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
}
setInterval(hora, 5000);

window.menu?.ver((aberto) => {
  if (!aberto) modo(false);
  else {
    zera();
    hora();
    fotografa();
    send({ t: "apps", a: "atualizar" });
    campo.focus();
  }
  document.body.className = aberto ? "abre" : "fecha";
  if (!aberto) { esquece(); fechaOpcoes(); controle({ b: "zera" }); }
  send({ t: "manete", a: "aberto", v: aberto });
});
if (!window.menu) { document.body.className = "abre"; hora(); }  // aberta no navegador, pra olhar

const controle = manete({
  inicio: ".soltos .app, .biblioteca button",
  alvos: ".tudo:not(.naestante) :is(.busca, .energia), .escolha button, .soltos .app, .todos, .biblioteca button, ul li, .jogos button",
  camadas: [[".opcoes", () => energia.click()], [".ctx", () => fechaOpcoes()]],
  volta: () => (campo.value || tudo ? zera() : fechar()),
  sai(lado) {  // embaixo da prateleira vem a biblioteca; embaixo dela, a barra
    const foi = lado === "baixo" ? desce() : lado === "cima" && sobe();
    if (!foi) return send({ t: "manete", a: "sai", lado });
    controle({ b: "zera" });
    controle({ b: "entra" });
  },
  botoes: { y() { if (tudo) zera(); else $(main, ".todos").click(); } },
  dica: "A  abrir     B  voltar     X  opções     Y  todos os apps     ↓  biblioteca     LB / RB  janelas abertas",
});

// com a manete, a busca abre o teclado na tela (clique de verdade é o mouse: já tem teclado)
$(main, ".busca").addEventListener("click", (e) => { if (!e.isTrusted) send({ t: "manete", a: "teclado", v: true }); });

campo.oninput = () => { esquece(); sel = 0; acha(); };
$(main, ".todos").onclick = () => { tudo = "apps"; sel = 0; acha(); campo.focus(); };

// a biblioteca fica embaixo da tela inicial: rolar (ou descer na manete) traz ela, subir no topo volta
const surge = (el, de) => {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) el.animate([{ translate: `0 ${de}`, opacity: 0 }, { translate: "0 0", opacity: 1 }], { duration: 380, easing: "cubic-bezier(.16, 1, .3, 1)" });
};
const semMenu = () => opcoes.hidden && !document.querySelector(".ctx");
function desce() {
  if (tudo || campo.value || !biblioteca.length || !semMenu()) return false;
  tudo = "jogos";
  acha();
  estante.scrollTop = 0;
  surge(estante, "45vh");
  return true;
}
function sobe() {
  if (tudo !== "jogos" || estante.scrollTop > 0 || !semMenu()) return false;
  zera();
  for (const el of [soltos, $(main, ".todos"), jogosEl]) surge(el, "-60px");
  return true;
}
let rolou = 0, pode = true;  // um gesto troca de tela uma vez só: o embalo do touchpad não vai e volta
addEventListener("wheel", (e) => {
  if (e.ctrlKey || !e.deltaY) return;
  if (e.timeStamp - rolou > 180) pode = true;
  rolou = e.timeStamp;
  if (tudo === "jogos" && estante.scrollTop > 0) pode = false;
  const falta = e.target.closest(".soltos") && soltos.scrollTop + soltos.clientHeight < soltos.scrollHeight - 2;  // muitos fixados: primeiro rola eles
  if (falta && e.deltaY > 0) pode = false;
  if (pode && (e.deltaY > 0 ? desce() : sobe())) pode = false;
}, { passive: true });
addEventListener("keydown", (e) => {
  if (e.key === "Escape") return campo.value || tudo || !opcoes.hidden ? zera() : fechar();
  if (e.key === "Enter" && e.target === campo && achados[sel]) return ul.children[sel].click();
  if (e.key === "Enter" && e.target === campo && tudo === "jogos" && campo.value) return $(estante, "button")?.click();
  const baixa = ["ArrowDown", "PageDown"].includes(e.key);
  if (!achados.length && (baixa || ["ArrowUp", "PageUp"].includes(e.key))) {
    if (!(baixa ? desce() : sobe()) && tudo === "jogos") estante.scrollBy({ top: (baixa ? 1 : -1) * (e.key.startsWith("Page") ? estante.clientHeight * .8 : 260), behavior: "smooth" });
    return e.preventDefault();
  }
  if ((e.key === "ArrowDown" || e.key === "ArrowUp") && achados.length) {
    e.preventDefault();
    sel += e.key === "ArrowDown" ? 1 : -1;
    return acha();
  }
  if (e.key.length === 1 && e.target !== campo && !e.ctrlKey && !e.altKey) campo.focus();
});
// clicar no vazio fecha
document.addEventListener("click", (e) => {
  if (e.target.closest(".energia")) {
    opcoes.hidden = !opcoes.hidden;
    energia.setAttribute("aria-expanded", String(!opcoes.hidden));
  } else if (e.target.matches(".tudo, header, main, .soltos, .jogos, .biblioteca, .grade")) fechar();
});

// energia: bloquear no clique; reiniciar e desligar só segurando, como no tablet
let segura = 0;
const solta = () => { clearTimeout(segura); opcoes.querySelector(".segurando")?.classList.remove("segurando"); };
const forca = (a) => { send({ t: "system", a, confirm: true }); fechar(); };
opcoes.querySelector('[data-p="lock"]').onclick = () => forca("lock");
for (const b of opcoes.querySelectorAll("[data-segura]")) {
  const comeca = () => { solta(); b.classList.add("segurando"); segura = setTimeout(() => forca(b.dataset.p), 800); };
  b.onpointerdown = (e) => { if (e.button === 0) comeca(); };
  b.onkeydown = (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) comeca(); };
  b.onpointerup = b.onpointerleave = b.onkeyup = b.onblur = solta;
}

function conecta() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { send({ t: "manete", a: "entrei", p: "menu" }); send({ t: "apps", a: "entrei" }); };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "apps") { dados = m.d; desenha(); }
    else if (m.t === "biblioteca") {
      biblioteca = m.d;
      if (tudo || campo.value) acha();
    } else if (m.t === "manete") { if (m.d.b === "fecha") fechar(); else controle(m.d); }
    else if (m.t === "menu") {
      const ja = document.body.className === "abre";
      if (m.modo) modo(true);
      if (!m.modo || !ja) window.menu?.alternar();
    }
    else if (m.t === "ver") { if (ver && ver !== m.d) location.reload(); ver = m.d; }
  };
  ws.onclose = () => setTimeout(conecta, 2000);
}
conecta();
