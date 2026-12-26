// Tela de apps (no lugar do Iniciar). O app fundo/ mostra e esconde a janela; aqui é a lista e a busca.
import { $, h, icon } from "./ui.js";

const main = $(document, "main"), campo = $(main, "input"), ul = $(main, "ul"), soltos = $(main, ".soltos");
const jogosEl = $(document, ".jogos"), energia = $(document, ".energia"), opcoes = $(document, ".opcoes");
let ws = null, dados = { apps: [], fixos: [], jogos: [] }, achados = [], sel = 0, tudo = false, ver = null, desenhado = "";
const send = (msg) => { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); };
const fechar = () => window.menu?.fechar();
const icone = (a) => {
  const img = h("img");
  img.alt = "";
  img.loading = "lazy";
  img.src = `/menu-icon?v=2&id=${encodeURIComponent(a.id)}`;
  return img;
};

$(main, ".busca").insertAdjacentHTML("afterbegin", icon("search"));
energia.innerHTML = icon("power");

const abrir = (a) => { send({ t: "apps", a: "abrir", id: a.id }); fechar(); };
/** Clique abre; botão direito fixa ou desafixa. */
function liga(el, a) {
  el.title = `${a.nome}\nBotão direito: ${dados.fixos.includes(a.id) ? "desafixar" : "fixar"}`;
  el.onclick = () => abrir(a);
  el.oncontextmenu = (e) => { e.preventDefault(); send({ t: "apps", a: "fixar", id: a.id }); };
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

function desenha() {
  const chave = JSON.stringify(dados);
  if (chave === desenhado) return;  // nada mudou: não pisca os ícones
  desenhado = chave;
  const usuario = dados.usuario || "";
  $(document, ".quem i").textContent = usuario.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  $(document, ".quem > span").textContent = usuario;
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
    const b = h("button"), img = h("img"), pe = h("span");
    b.style.setProperty("--i", i);
    img.alt = "";
    img.src = `/jogos/${encodeURIComponent(j.capa)}`;
    pe.append(h("span", "", j.nome), h("small", "", j.horas ? `${j.horas} h` : ""));
    b.append(pe, img);
    b.onclick = () => { send({ t: "jogo", id: String(j.id) }); fechar(); };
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
  if (aberto) {
    zera();
    hora();
    send({ t: "apps", a: "atualizar" });
    campo.focus();
  }
  document.body.className = aberto ? "abre" : "fecha";
});
if (!window.menu) { document.body.className = "abre"; hora(); }  // aberta no navegador, pra olhar

campo.oninput = () => { sel = 0; acha(); };
$(main, ".todos").onclick = () => { tudo = true; sel = 0; acha(); campo.focus(); };
addEventListener("keydown", (e) => {
  if (e.key === "Escape") return campo.value || tudo || !opcoes.hidden ? zera() : fechar();
  if (e.key === "Enter" && e.target === campo && achados[sel]) return abrir(achados[sel]);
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
  ws.onopen = () => send({ t: "apps", a: "entrei" });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === "apps") { dados = m.d; desenha(); }
    else if (m.t === "menu") window.menu?.alternar();
    else if (m.t === "ver") { if (ver && ver !== m.d) location.reload(); ver = m.d; }
  };
  ws.onclose = () => setTimeout(conecta, 2000);
}
conecta();
