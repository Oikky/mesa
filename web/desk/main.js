// Mesa nas telas do PC: grade arrastável, WebSocket e entrega das mensagens aos widgets.
import { nearest, snap } from "./grid.js";
import { SCREENS, fundo } from "./fundo.js";
import { luzes } from "./luz.js";
import meio from "./meio.js";
import som from "./som.js";
import note, { gavetaEnergia } from "./note.js";
import { appWidget } from "./apps.js";
import { jogos } from "./jogos.js";
import { fila } from "./fila.js";
import contagem, { festeja } from "./contagem.js";
import notas from "./notas.js";
import { editar } from "./editar.js";
import { vinil } from "./vinil.js";
import { manete } from "./manete.js";
import { cobre, fluidez } from "./relogio.js";
import { desliza, dicas, fechaOpcoes } from "./ui.js";

// cada widget: { nome, mount(el, ctx), on: { tipoDeMensagem(dados, el, ctx) } }
const WIDGETS = { ...meio, ...som, ...note, contagem, notas };
const GRID = { meio: [34, 18], note: [17, 8], direita: [29, 15] };
const MIN = [3, 2];
const tela = new URLSearchParams(location.search).get("tela") in SCREENS
  ? new URLSearchParams(location.search).get("tela") : "meio";
const [cols, rows] = GRID[tela];
// monitor em px de verdade (o app fundo/ manda): pro quarto da Noru saber onde fica na tela
const mon = (new URLSearchParams(location.search).get("mon") || "").split(",").map(Number);
document.documentElement.dataset.tela = tela;
const grade = document.getElementById("grade");
const live = new Map();  // id -> { def, el, body, item }
const last = {};         // última mensagem de cada tipo, pra widget que monta depois
const luz = luzes(tela);
const bg = fundo(document.getElementById("fundo"), tela, (cor, paleta) => { luz.cor(cor, paleta); noruCores(cor); });
luz.cor(bg.cor());

const ghost = document.createElement("div");  // prévia tracejada de onde o item vai cair
ghost.className = "ghost";
ghost.hidden = true;
let cm = 1, cell = 2, off = [0, 0], ws = null, ver = null, saved = [], tapado = false, cena = null, capsula = false, ilha = false, montada = 0;  // quando a grade ficou de pé

export const ctx = {
  tela,
  send(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); },
  last,
  soltos: () => saved.map((i) => i.id).filter((id) => id.startsWith("app:") && openPads().some((p) => `app:${p.id}` === id)).map((id) => id.slice(4)),
  // um painel aberto na tela: o quarto da Noru (janela por cima do fundo) sai da frente e volta depois
  tapar(v) {
    tapado = v;
    for (const w of live.values()) if (w.el.classList.contains("w-noru")) place(w.el, w.item);
  },
};

function place(el, it) {
  el.style.left = `${off[0] + it.x * cell}px`;
  el.style.top = `${off[1] + it.y * cell}px`;
  el.style.width = `${it.w * cell}px`;
  el.style.height = `${it.h * cell}px`;
  // o app da Noru põe a janela do quarto 3D exatamente aqui (GET /noru/estado)
  if (el.classList.contains("w-noru")) {
    const r = { x: off[0] + it.x * cell, y: off[1] + it.y * cell, w: it.w * cell, h: it.h * cell }, k = mon[2] / innerWidth;
    const px = mon.length === 4 && k ? { sx: tapado || cena ? -32000 : Math.round(mon[0] + r.x * k), sy: Math.round(mon[1] + r.y * k), sw: Math.round(r.w * k), sh: Math.round(r.h * k) } : {};
    ctx.send({ t: "noru-rect", tela, ...r, vw: innerWidth, vh: innerHeight, ...px });
  }
}

// as duas cores do brilho do fundo (a da capa e ela a 70%), pro quarto da Noru pintar igual
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
function noruCores(cor) {
  if (tela === "meio" || live.has("noru")) ctx.send({ t: "noru-cores", cores: [hex(cor), hex(cor.map((v) => v * .7))] });
}

function resize() {
  cm = innerWidth / SCREENS[tela].w;
  cell = cm * 2;
  off = [(innerWidth - cols * cell) / 2, (innerHeight - 2 * cm - rows * cell) / 2];
  document.documentElement.style.setProperty("--cm", `${cm}px`);
  for (const w of live.values()) place(w.el, w.item);
  bg.resize();
  luz.resize();
}

function add(item, def) {
  const el = document.createElement("section");
  el.className = `w w-${item.id.split(":")[0]}`;
  el.setAttribute("aria-label", def.nome);
  el.innerHTML = `<div class="body"></div>${def.fixed ? "" : '<i class="grip" aria-hidden="true"></i>'}`;
  const w = { def, el, body: el.firstChild, item };
  live.set(item.id, w);
  grade.append(el);
  drag(w);
  place(el, item);
  def.mount?.(w.body, ctx);
  for (const [t, d] of Object.entries(last)) def.on?.[t]?.(d, w.body, ctx);
}

// layouts da tela do meio: "mesa" é a grade de widgets; os outros aparecem no lugar dela, que fica guardada
const LAYOUTS = { mesa: { nome: "Mesa", desc: "Seus widgets e apps, do jeito que você arrumou." }, vinil: { nome: "Vinil", desc: "O disco grande, a busca, seus apps e os vídeos vistos há pouco.", def: vinil } };
let qualLayout = "mesa";
const atualiza = (def, el) => { for (const [t, d] of Object.entries(last)) def.on[t]?.(d, el, ctx); };
function trocaLayout(nome) {
  const l = LAYOUTS[nome];
  if (tela !== "meio" || !l || nome === qualLayout) return;
  qualLayout = nome;
  document.documentElement.dataset.layout = qualLayout;
  if (cena) { cena.def.on.media(null, cena.el, ctx); cena.el.remove(); }  // sem música o disco para de girar
  cena = null;
  if (l.def) {
    if (!l.el) l.def.mount(l.el = Object.assign(document.createElement("div"), { id: "cena" }), ctx);
    cena = l;
    grade.after(l.el);
    atualiza(l.def, l.el);
  }
  ctx.tapar(tapado);  // o quarto da Noru sai de cena junto com os widgets
}
/** A tela inteira encolhida na galeria: a cena montada, ou uma cópia parada dos widgets. */
function previaLayout(nome, caixa) {
  const l = LAYOUTS[nome], el = l.mini || document.createElement("div");
  if (l.def) {
    if (!l.mini) l.def.mount(l.mini = el, ctx);  // guardada: montar de novo somaria os relógios dela
    atualiza(l.def, el);
    l.def.on.media({ ...last.media, playing: false }, el, ctx);  // parada: não gira atrás da galeria fechada
  } else for (const w of live.values()) el.append(w.el.cloneNode(true));
  el.classList.add("mini");
  el.inert = true;
  Object.assign(el.style, { width: `${innerWidth}px`, height: `${innerHeight}px`, transform: `scale(${caixa.clientWidth / innerWidth})` });
  caixa.append(el);
}

function layout(items) {
  saved = items;
  for (const [id, w] of live) if (!items.some((i) => i.id === id)) { w.el.remove(); live.delete(id); }
  for (const item of items) {
    const w = live.get(item.id);
    if (w) {
      w.item = item;
      place(w.el, item);
    } else if (WIDGETS[item.id]) add(item, WIDGETS[item.id]);
  }
  apps();
  if (cena && last.pads) cena.def.on.pads(last.pads, cena.el, ctx);
}

// atalhos de programa (pads "abrir programa") soltos na grade, como na tela inicial do tablet: os que
// foram postos nesta tela; pad apagado some
const openPads = () => (last.pads || []).filter((p) => p.action?.type === "open");
function apps() {
  if (!last.pads) return;
  const open = new Set(openPads().map((p) => `app:${p.id}`));
  for (const [id, w] of live) if (id.startsWith("app:") && !open.has(id)) { w.el.remove(); live.delete(id); }
  for (const s of saved) {
    if (!open.has(s.id)) continue;
    const w = live.get(s.id);
    if (w) w.def.on.pads(last.pads, w.body, ctx);
    else add(s, appWidget(s.id.slice(4)));
  }
}

// tamanho de quem entra na tela (cabe menor se precisar)
const SIZE = {
  cartao: [6, 9], relogiao: [9, 5], calendario: [6, 6], baterias: [14, 6], relogio: [6, 6], noru: [8, 8], mixer: [15, 8], vinil: [10, 8],
  saidas: [15, 3], eq: [10, 3], pads: [6, 4], fila: [9, 4], call: [10, 4], clima: [7, 3], pc: [8, 3], tarefas: [7, 5], vistos: [6, 6],
  rede: [8, 3], energia: [8, 2], contagem: [9, 4], notas: [7, 6],
};
const DESC = {
  cartao: "Hora, o que toca, controles e baterias num cartão só.", relogiao: "Só a hora, bem grande, e a data.",
  calendario: "O dia de hoje e a semana.", baterias: "Notebook, tablet, caneta e fone.", relogio: "Relógio de ponteiro.",
  noru: "Espaço onde o quarto 3D dela aparece.", mixer: "Um fader por programa e por aba do navegador.",
  vinil: "Toca-discos com a capa da música.", saidas: "Troca por onde o som sai e qual microfone vale.",
  eq: "Dez faixas pra ajustar grave, médio e agudo.", pads: "Suas teclas de atalho do tablet.",
  fila: "As próximas do YouTube ou do Spotify; toque pra pular.", call: "Quem está na call, com mudo por pessoa.",
  clima: "Temperatura agora, máxima e mínima.", pc: "Processador, vídeo e memória.", tarefas: "Lista do dia, pra ir marcando.",
  rede: "Velocidade da internet e espaço nos discos.", energia: "Bloquear, reiniciar e desligar segurando.",
  vistos: "Os últimos vídeos que tocaram no PC; toque pra ver de novo.",
  contagem: "Quanto falta pro Ano Novo ou pra uma data sua, com fogos na virada.", notas: "Um papel pra escrever, igual em todas as telas.",
};
// prévias da galeria: o widget de verdade, encolhido. Montou uma vez, fica guardado pra próxima
const previas = new Map();  // id -> { def, el, body }
let vendo = false;
function previa(id, caixa) {
  vendo = true;
  if (id === "noru") return caixa.append(Object.assign(document.createElement("span"), { textContent: "Quarto 3D da Noru" }));
  let w = previas.get(id);
  if (!w) {
    const el = document.createElement("section");
    el.className = `w w-${id}`;
    el.inert = true;
    el.innerHTML = '<div class="body"></div>';
    w = { def: WIDGETS[id], el, body: el.firstChild };
    previas.set(id, w);
    // só olha: a única mensagem que sai é a que pede a fila
    w.ctx = { ...ctx, tapar() {}, send: (m) => { if (m.t === "panel") ctx.send(m); } };
    w.def.mount?.(w.body, w.ctx);
  }
  const [cw, ch] = SIZE[id] || [6, 4], k = Math.min(caixa.clientWidth / (cw * cell), caixa.clientHeight / (ch * cell));
  Object.assign(w.el.style, { width: `${cw * cell}px`, height: `${ch * cell}px`, left: "50%", top: "50%", transform: `translate(-50%, -50%) scale(${k})` });
  caixa.append(w.el);
  for (const [t, d] of Object.entries(last)) w.def.on?.[t]?.(d, w.body, w.ctx);
}

function save() {
  saved = items();
  ctx.send({ t: "deskSave", tela, items: saved });
}
function put(id, [cx, cy]) {
  const app = id.startsWith("app:"), [w0, h0] = app ? [2, 2] : SIZE[id] || [6, 4];
  for (let s = 1; s > .25; s -= .1) {
    const w = Math.min(cols, app ? 2 : Math.max(MIN[0], Math.round(w0 * s))), h = Math.min(rows, app ? 2 : Math.max(MIN[1], Math.round(h0 * s)));
    const it = nearest(items(), { id, x: cx - (w >> 1), y: cy - (h >> 1), w, h }, cols, rows);
    if (it) {
      add(it, app ? appWidget(id.slice(4)) : WIDGETS[id]);
      save();
      return true;
    }
  }
  return false;
}

// arrastar move; o canto de baixo redimensiona; lugar ocupado ou fora da grade volta
function drag(w) {
  w.el.addEventListener("mousedown", (e) => {
    const sizing = e.target.classList.contains("grip");
    if (e.button !== 0 || (!sizing && e.target.closest("button,input,[data-no-drag]"))) return;
    e.preventDefault();
    const from = { ...w.item }, x0 = e.clientX, y0 = e.clientY;
    let next = from, moved = false;
    const others = items();
    const move = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!moved && Math.hypot(dx, dy) < 6) return;
      moved = true;
      w.el.classList.add("drag");
      next = sizing
        ? { ...from, w: Math.max(MIN[0], from.w + snap(dx, cell)), h: Math.max(MIN[1], from.h + snap(dy, cell)) }
        : { ...from, x: from.x + snap(dx, cell), y: from.y + snap(dy, cell) };
      const target = nearest(others, next, cols, rows);
      const some = ghost.hidden, onde = target && [target.x, target.y, target.w, target.h].join();
      ghost.hidden = !target;
      if (target && (some || onde !== ghost.dataset.onde)) {
        ghost.dataset.onde = onde;
        if (some) place(ghost, target); else desliza([ghost], () => place(ghost, target));
      }
      place(w.el, next);
    };
    const up = () => {
      removeEventListener("mousemove", move);
      removeEventListener("mouseup", up);
      ghost.hidden = true;
      if (!moved) return;
      // soltou depois de arrastar: o clique que vem junto não vale
      const eat = (c) => c.stopPropagation();
      addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", eat, { capture: true }), 0);
      const target = nearest(others, next, cols, rows);
      if (target) {
        w.item = target;
        save();
      }
      desliza([w.el], () => { w.el.classList.remove("drag"); place(w.el, w.item); });
    };
    addEventListener("mousemove", move);
    addEventListener("mouseup", up);
  });
}

const items = () => [...live.values()].map((w) => w.item);

function onMessage(msg) {
  if (msg.t === "ver") {
    if (ver && ver !== msg.d) location.reload();
    ver = msg.d;
    return;
  }
  if (msg.t === "manete") return controle(msg.d);
  if (msg.t === "desk") {
    luz.modo(msg.d.luzes);
    fluidez(msg.d.fluidez);
    capsula = msg.d.capsula;
    ilha = msg.d.ilha;
    ctx.noru = msg.d.noru;  // antes do layout: o cartão só monta o microfone dela se ela mora neste PC
    layout(msg.d.telas[tela]);
    montada = performance.now();
    return trocaLayout(msg.d.layout);
  }
  if (msg.t === "jogos" && tela === "meio") jogos(msg.d, ctx);
  if (msg.t === "capsula") { capsula = msg.d; return; }
  if (msg.t === "ilha") { ilha = msg.d; return; }
  if (msg.t === "layout") return trocaLayout(msg.d);
  if (msg.t === "luzes") return luz.modo(msg.d);
  if (msg.t === "fluidez") return fluidez(msg.d);
  if (msg.t === "luz") { cobre(Boolean(msg.d.para)); return luz.chegou(msg.d); }
  // o tempo da música conta da chegada: a mensagem é repetida pra quem monta depois
  if (msg.t === "media" && msg.d) msg.d.em = performance.now();
  if (!["lvl", "sinal", "panel", "padResult"].includes(msg.t)) last[msg.t] = msg.d;
  if (tela === "direita") fila(msg, ctx);
  if (msg.t === "media") bg.media(msg.d);
  if (msg.t === "pads") apps();
  if (msg.t === "contagem") festeja(msg.d);
  for (const w of live.values()) w.def.on?.[msg.t]?.(msg.d, w.body, ctx);
  cena?.def.on[msg.t]?.(msg.d, cena.el, ctx);
  if (vendo) for (const w of previas.values()) if (w.el.isConnected) w.def.on?.[msg.t]?.(msg.d, w.body, w.ctx);
}

/** Avisa quando a tela está inteira, com capas e ícones: a chegada (fundo/chegada.cjs) espera por isso pra sair da frente. */
function pronta(esta, ligou) {
  if (esta !== ws || esta.readyState !== 1) return;
  const faltam = [...document.images].filter((i) => !i.complete).map((i) => i.src);
  // mas não por muito tempo: no login o Windows leva até 20 s pra dar o ícone de um app, e ele pode aparecer com a tela já aberta
  if (montada && (!faltam.length || performance.now() - montada > 2000)) ctx.send({ t: "pronta", tela, s: Math.round(performance.now() - ligou) / 1000, faltam }); else setTimeout(pronta, 100, esta, ligou);
}
function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { document.getElementById("off").hidden = true; ctx.send({ t: "manete", a: "entrei", p: tela }); if (tela === "direita") ctx.send({ t: "sinal" }); if (mon.length === 4) { ctx.send({ t: "luz", mon }); pronta(ws, performance.now()); } noruCores(bg.cor()); };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => { cobre(false); document.getElementById("off").hidden = false; setTimeout(connect, 2000); };
}

// manete, quando a área de trabalho está na frente (nenhuma janela por cima)
const controle = manete({
  inicio: ".w-app .body",
  alvos: ".w-app .body, .w button, .w [role=slider], #cena button, .capas button",
  camadas: [[".teq", (el) => el.querySelector('[data-k="fechar"]').click()], [".galeria", (el) => el.querySelector("header button").click()], [".ctx", () => fechaOpcoes()]],
  sai: (lado) => { if (tela === "meio") ctx.send({ t: "manete", a: "sai", lado }); },
  botoes: {
    start() { document.getElementById("fundo").dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: innerWidth / 2, clientY: innerHeight / 3 })); },
  },
  dica: "A  abrir     X  opções     ☰  adicionar     Botão Xbox  apps",
});
grade.append(ghost);
if (tela === "note") gavetaEnergia(ctx);
dicas();
editar({
  catalog: () => [
    ...Object.entries(WIDGETS).filter(([id]) => !live.has(id) && (id !== "noru" || ctx.noru)).map(([id, d]) => ({ id, nome: d.nome, desc: DESC[id] })),
    ...openPads().filter((p) => !live.has(`app:${p.id}`)).map((p) => ({ id: `app:${p.id}`, nome: p.label || "App", app: true })),
  ],
  put,
  previa,
  semPrevia() { vendo = false; },
  tapar: (v) => ctx.tapar(v),
  sistema: (a) => ctx.send({ t: "sistema", a }),
  layouts: () => (tela === "meio" ? Object.entries(LAYOUTS).map(([id, l]) => ({ id, nome: l.nome, desc: l.desc, atual: id === qualLayout })) : []),
  trocaLayout: (nome) => ctx.send({ t: "layout", nome }),
  previaLayout,
  capsula: () => capsula,
  trocaCapsula: () => ctx.send({ t: "capsula", v: !capsula }),
  ilha: () => ilha,
  trocaIlha: () => ctx.send({ t: "ilha", v: !ilha }),
  luzes: () => luz.qual(),
  trocaLuzes: () => ctx.send({ t: "luzes", modo: luz.qual() === "tons" ? "cores" : "tons" }),
  fluidez: () => fluidez(),
  trocaFluidez: () => ctx.send({ t: "fluidez", modo: { leve: "suave", suave: "maxima", maxima: "leve" }[fluidez()] }),
  abre: (id) => ctx.send({ t: "pad", id: id.slice(4), force: true }),
  drop(id) { live.get(id)?.el.remove(); live.delete(id); save(); },
  cellAt: (x, y) => [Math.floor((x - off[0]) / cell), Math.floor((y - off[1]) / cell)],
  idOf: (el) => [...live].find(([, w]) => w.el === el)?.[0],
});
addEventListener("resize", resize);
resize();
connect();
