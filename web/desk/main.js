// Mesa nas telas do PC: grade arrastável, WebSocket e entrega das mensagens aos widgets.
import { nearest, snap } from "./grid.js";
import { SCREENS, fundo } from "./fundo.js";
import meio from "./meio.js";
import som from "./som.js";
import note from "./note.js";
import { appWidget } from "./apps.js";
import { LAYOUTS } from "./estilos.js";

// cada widget: { nome, mount(el, ctx), on: { tipoDeMensagem(dados, el, ctx) } }
const WIDGETS = { ...meio, ...som, ...note };
const GRID = { meio: [34, 18], note: [17, 8], direita: [29, 15] };
const MIN = [3, 2];
const tela = new URLSearchParams(location.search).get("tela") in SCREENS
  ? new URLSearchParams(location.search).get("tela") : "meio";
const [cols, rows] = GRID[tela];
const estilo = new URLSearchParams(location.search).get("estilo");  // prévia: só olha, não mexe em nada
if (estilo) document.documentElement.dataset.estilo = estilo;
const grade = document.getElementById("grade");
const live = new Map();  // id -> { def, el, body, item }
const last = {};         // última mensagem de cada tipo, pra widget que monta depois
const bg = fundo(document.getElementById("fundo"), tela);

const ghost = document.createElement("div");  // prévia tracejada de onde o item vai cair
ghost.className = "ghost";
ghost.hidden = true;
let cm = 1, cell = 2, off = [0, 0], ws = null, ver = null, saved = [];

export const ctx = {
  tela,
  send(msg) { if (ws?.readyState === 1 && (!estilo || msg.t === "panel")) ws.send(JSON.stringify(msg)); },
  last,
};

function place(el, it) {
  el.style.left = `${off[0] + it.x * cell}px`;
  el.style.top = `${off[1] + it.y * cell}px`;
  el.style.width = `${it.w * cell}px`;
  el.style.height = `${it.h * cell}px`;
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
  for (const item of items) {
    const w = live.get(item.id);
    if (w) {
      w.item = item;
      place(w.el, item);
    } else if (WIDGETS[item.id]) add(item, WIDGETS[item.id]);
  }
  apps();
}

// cada atalho de programa é um app solto na grade, como na tela inicial do tablet
function apps() {
  if (tela !== "meio" || !saved.length || !last.pads) return;
  const open = last.pads.filter((p) => p.action?.type === "open");
  for (const [id, w] of live) {
    if (id.startsWith("app:") && !open.some((p) => `app:${p.id}` === id)) { w.el.remove(); live.delete(id); }
  }
  open.forEach((pad, i) => {
    const id = `app:${pad.id}`;
    if (live.has(id)) return live.get(id).def.on.pads(last.pads, live.get(id).body, ctx);
    const at = saved.find((s) => s.id === id) ||
      nearest(items(), { id, x: 4 + (i % 7) * 4, y: 15 + 3 * Math.floor(i / 7), w: 2, h: 2 }, cols, rows);
    if (at) add(at, appWidget(pad.id));
  });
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
        ctx.send({ t: "deskSave", tela, items: items() });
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
  ws.onopen = () => { document.getElementById("off").hidden = true; };
  ws.onmessage = (e) => onMessage(JSON.parse(e.data));
  ws.onclose = () => { document.getElementById("off").hidden = false; setTimeout(connect, 2000); };
}

grade.append(ghost);
addEventListener("resize", resize);
resize();
connect();
