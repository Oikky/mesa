// Mesa nas telas do PC: grade arrastável, WebSocket e entrega das mensagens aos widgets.
import { nearest, snap } from "./grid.js";
import { SCREENS, fundo } from "./fundo.js";
import meio from "./meio.js";
import som from "./som.js";
import note from "./note.js";
import { appWidget } from "./apps.js";
import { LAYOUTS, vestir } from "./estilos.js";
import { editar } from "./editar.js";

// cada widget: { nome, mount(el, ctx), on: { tipoDeMensagem(dados, el, ctx) } }
const WIDGETS = { ...meio, ...som, ...note };
const GRID = { meio: [34, 18], note: [17, 8], direita: [29, 15] };
const MIN = [3, 2];
const tela = new URLSearchParams(location.search).get("tela") in SCREENS
  ? new URLSearchParams(location.search).get("tela") : "meio";
const [cols, rows] = GRID[tela];
const estilo = new URLSearchParams(location.search).get("estilo");
// monitor em px de verdade (o app fundo/ manda): pro quarto da Noru saber onde fica na tela
const mon = (new URLSearchParams(location.search).get("mon") || "").split(",").map(Number);  // prévia: só olha, não mexe em nada
if (estilo) Object.assign(document.documentElement.dataset, { estilo, tela });
const grade = document.getElementById("grade");
const live = new Map();  // id -> { def, el, body, item }
const last = {};         // última mensagem de cada tipo, pra widget que monta depois
const bg = fundo(document.getElementById("fundo"), tela, (cor) => noruCores(cor));

const ghost = document.createElement("div");  // prévia tracejada de onde o item vai cair
ghost.className = "ghost";
ghost.hidden = true;
let cm = 1, cell = 2, off = [0, 0], ws = null, ver = null, saved = [], tapado = false;

export const ctx = {
  tela,
  send(msg) { if (ws?.readyState === 1 && (!estilo || msg.t === "panel")) ws.send(JSON.stringify(msg)); },
  last,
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
    const px = mon.length === 4 && k ? { sx: tapado ? -32000 : Math.round(mon[0] + r.x * k), sy: Math.round(mon[1] + r.y * k), sw: Math.round(r.w * k), sh: Math.round(r.h * k) } : {};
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
  cartao: [26, 8], calendario: [6, 6], baterias: [14, 6], relogio: [6, 6], noru: [8, 8], mixer: [15, 8], vinil: [10, 8],
  saidas: [15, 3], eq: [10, 3], pads: [6, 4], fila: [9, 4], call: [10, 4], clima: [7, 3], pc: [8, 3], tarefas: [7, 5],
  rede: [8, 3], energia: [8, 2],
};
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
      ghost.hidden = !target;
      if (target) place(ghost, target);
      place(w.el, next);
    };
    const up = () => {
      removeEventListener("mousemove", move);
      removeEventListener("mouseup", up);
      w.el.classList.remove("drag");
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
      place(w.el, w.item);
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
  if (msg.t === "desk") return layout(LAYOUTS[estilo]?.[tela] ?? msg.d.telas[tela]);
  if (!["lvl", "panel", "padResult"].includes(msg.t)) last[msg.t] = msg.d;
  if (msg.t === "media") bg.media(msg.d);
  if (msg.t === "pads") apps();
  for (const w of live.values()) w.def.on?.[msg.t]?.(msg.d, w.body, ctx);
}

function connect() {
  ws = new WebSocket(`ws://${location.host}/ws`);
  ws.onopen = () => { document.getElementById("off").hidden = true; noruCores(bg.cor()); };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => { document.getElementById("off").hidden = false; setTimeout(connect, 2000); };
}

grade.append(ghost);
if (!estilo) {
  editar({
    catalog: () => [
      ...Object.entries(WIDGETS).filter(([id]) => !live.has(id)).map(([id, d]) => ({ id, nome: d.nome })),
      ...openPads().filter((p) => !live.has(`app:${p.id}`)).map((p) => ({ id: `app:${p.id}`, nome: p.label || "App", app: true })),
    ],
    put,
    drop(id) { live.get(id)?.el.remove(); live.delete(id); save(); },
    cellAt: (x, y) => [Math.floor((x - off[0]) / cell), Math.floor((y - off[1]) / cell)],
    idOf: (el) => [...live].find(([, w]) => w.el === el)?.[0],
  });
}
if (estilo) vestir(estilo, tela, grade);
addEventListener("resize", resize);
resize();
connect();
