// Tela de apps (no lugar do Iniciar). O app fundo/ mostra e esconde a janela; aqui é a lista e a busca.
import { $, h, icon, botaoJogo, dicas, fechaOpcoes, itensJogo, opcoes as menuDe, teima } from "./ui.js";

import { manete } from "./manete.js";

const main = $(document, "main"), campo = $(main, "input"), ul = $(main, "ul"), soltos = $(main, ".soltos");
const jogosEl = $(document, ".jogos"), energia = $(document, ".energia"), opcoes = $(document, ".opcoes");
let ws = null, dados = { apps: [], fixos: [], jogos: [], barra: [] }, achados = [], sel = 0, tudo = false, ver = null, desenhado = "";
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
const fechar = () => window.menu?.fechar();
const icone = (a) => {
  const img = h("img");
  img.alt = "";
  img.loading = "lazy";
  teima(img, `/menu-icon?v=2&id=${encodeURIComponent(a.id)}`);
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
  const naBarra = dados.barra.includes(a.id), jogo = a.jogo || a.id.match(/^steam:\/\/rungameid\/(\d+)$/)?.[1];
  const manda = (acao, sai) => () => { send({ t: "apps", a: acao, id: a.id }); if (sai) fechar(); };
  const abre = () => { if (a.jogo) { send({ t: "jogo", id: a.jogo }); fechar(); } else abrir(a); };
  const fixa = { nome: dados.fixos.includes(a.id) ? "Tirar desta tela" : "Fixar nesta tela", icone: "star", faz: manda("fixar") };
  el.classList.toggle("nabarra", naBarra);
  el.title = a.nome;
  el.onclick = () => (escolhendo ? manda("barra")() : abre());
  el.oncontextmenu = (e) => {
    e.preventDefault();
    const programa = !a.id.includes("://") && !a.id.includes("!");  // da Loja não tem .exe pra mostrar
    menuDe(e.clientX, e.clientY, jogo ? [...itensJogo(jogo, naBarra, send, fechar), ...(a.jogo ? [] : [null, fixa])] : [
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

function acha() {
  const q = campo.value.trim().toLocaleLowerCase("pt-BR");
  main.classList.toggle("achando", tudo || Boolean(q));
  if (!tudo && !q) { achados = []; return ul.replaceChildren(); }
  const comeca = (a) => a.nome.toLocaleLowerCase("pt-BR").startsWith(q);
  achados = dados.apps.filter((a) => a.nome.toLocaleLowerCase("pt-BR").includes(q)).sort((a, b) => comeca(b) - comeca(a));
  sel = Math.max(0, Math.min(sel, achados.length - 1));
  ul.replaceChildren(...achados.map((a, i) => {
    const li = h("li", i === sel ? "sel" : "");
    li.append(icone(a), h("span", "", a.nome), h("kbd", "", i === sel ? "Enter" : ""));
    liga(li, a);
    return li;
  }));
  ul.children[sel]?.scrollIntoView({ block: "nearest" });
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
  campo.value = "";
  tudo = false;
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
  if (!aberto) controle({ b: "zera" });
  send({ t: "manete", a: "aberto", v: aberto });
});
if (!window.menu) { document.body.className = "abre"; hora(); }  // aberta no navegador, pra olhar

const controle = manete({
  inicio: ".soltos .app",
  alvos: ".busca, .escolha button, .soltos .app, .todos, ul li, .jogos button, .energia",
  camadas: [[".opcoes", () => energia.click()], [".ctx", () => fechaOpcoes()]],
  volta: () => (campo.value || tudo ? zera() : fechar()),
  sai: (lado) => send({ t: "manete", a: "sai", lado }),
  botoes: { y() { if (tudo) zera(); else $(main, ".todos").click(); } },
  dica: "A  abrir     B  voltar     X  opções     Y  todos os apps     LB / RB  janelas abertas",
});

// com a manete, a busca abre o teclado na tela (clique de verdade é o mouse: já tem teclado)
$(main, ".busca").addEventListener("click", (e) => { if (!e.isTrusted) send({ t: "manete", a: "teclado", v: true }); });

campo.oninput = () => { sel = 0; acha(); };
$(main, ".todos").onclick = () => { tudo = true; sel = 0; acha(); campo.focus(); };
addEventListener("keydown", (e) => {
  if (e.key === "Escape") return campo.value || tudo || !opcoes.hidden ? zera() : fechar();
  if (e.key === "Enter" && e.target === campo && achados[sel]) return ul.children[sel].click();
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
  } else if (e.target.matches(".tudo, header, main, .soltos, .jogos")) fechar();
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
    else if (m.t === "manete") { if (m.d.b === "fecha") fechar(); else controle(m.d); }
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
