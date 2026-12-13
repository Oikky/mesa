// Tela do meio: a tela inicial do tablet (Tile.java é a referência).
import { $, clock, h, icon } from "./ui.js";

const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const pad2 = (n) => String(n).padStart(2, "0");

const cartao = {
  nome: "Hora e música",
  mount(el, ctx) {
    el.innerHTML = `
      <div class="cover"><div class="vinyl"><i></i></div><img alt="" hidden></div>
      <div class="time"><b class="hh"></b><div class="prog"><div class="bar"><i></i></div><div class="nums dim"><span></span><span></span></div></div><b class="mm"></b></div>
      <div class="info"><div class="src dim"></div><div class="title"></div><div class="artist dim"></div>
        <div class="keys">
          <button data-a="prev" aria-label="Voltar">${icon("skip-back")}</button>
          <button data-a="toggle" aria-label="Tocar ou pausar">${icon("play")}</button>
          <button data-a="next" aria-label="Avançar">${icon("skip-forward")}</button>
        </div></div>`;
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (b) ctx.send({ t: "media", a: b.dataset.a });
    });
    let st = {}, at = 0;
    el.set = (d) => {
      st = d || {};
      at = performance.now();
      const on = Boolean(st.title);
      el.classList.toggle("idle", !on);
      el.classList.toggle("playing", Boolean(st.playing));
      $(el, ".src").textContent = on ? `${st.source || "PC"} · ${st.playing ? "tocando" : "pausado"}`.toUpperCase() : "";
      $(el, ".title").textContent = on ? st.title : "Nada tocando";
      $(el, ".artist").textContent = on ? st.artist || "" : "";
      $(el, '[data-a="toggle"]').innerHTML = icon(st.playing ? "pause" : "play");
      const img = $(el, "img"), url = st.art || "";
      if (img.getAttribute("src") !== url) {
        img.setAttribute("src", url);
        img.hidden = !url;
        $(el, ".vinyl i").style.backgroundImage = url ? `url("${url}")` : "";
      }
    };
    const tick = () => {
      const now = new Date();
      $(el, ".hh").textContent = pad2(now.getHours());
      $(el, ".mm").textContent = pad2(now.getMinutes());
      const dur = st.duration || 0;
      const pos = Math.min(dur, (st.position || 0) + (st.playing ? (performance.now() - at) / 1000 : 0));
      $(el, ".bar i").style.width = dur ? `${(pos / dur) * 100}%` : "0";
      $(el, ".nums").firstChild.textContent = dur ? clock(pos) : "";
      $(el, ".nums").lastChild.textContent = dur ? clock(dur) : "";
    };
    el.set(null);
    tick();
    setInterval(tick, 500);
  },
  on: { media: (d, el) => el.set(d) },
};

const calendario = {
  nome: "Calendário",
  mount(el) {
    let day = 0;
    const draw = () => {
      const d = new Date();
      if (d.getDate() === day) return;
      day = d.getDate();
      el.replaceChildren(h("div", "wd", DAYS[d.getDay()]), h("div", "big", day), h("div", "dim", `${MONTHS[d.getMonth()]} ${d.getFullYear()}`));
      const week = h("div", "week");
      for (let i = 0; i < 7; i++) {
        const x = new Date(d.getFullYear(), d.getMonth(), day - d.getDay() + i);
        const col = h("div", i === d.getDay() ? "today" : "");
        col.append(h("span", "dim", "DSTQQSS"[i]), h("b", "", x.getDate()));
        week.append(col);
      }
      el.append(week);
    };
    draw();
    setInterval(draw, 30000);
  },
};

const relogio = {
  nome: "Relógio",
  mount(el) {
    const ticks = Array.from({ length: 60 }, (_, i) =>
      `<line class="${i % 5 ? "min" : "hour"}" x1="0" y1="${i % 5 ? -119 : -110}" x2="0" y2="-128" transform="rotate(${i * 6})"/>`).join("");
    el.innerHTML = `<svg viewBox="-140 -140 280 280">${ticks}<text y="62"></text>
      <line class="h" y2="-66"/><line class="m" y2="-104"/><line class="s" y1="22" y2="-116"/><circle r="7"/></svg>`;
    const [hh, mm, ss] = ["h", "m", "s"].map((c) => $(el, `line.${c}`));
    setInterval(() => {
      const d = new Date();
      const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60;
      hh.setAttribute("transform", `rotate(${((d.getHours() % 12) + m / 60) * 30})`);
      mm.setAttribute("transform", `rotate(${m * 6})`);
      ss.setAttribute("transform", `rotate(${s * 6})`);
      $(el, "text").textContent = `${DAYS[d.getDay()].slice(0, 3).toUpperCase()} ${d.getDate()}`;
    }, 33);
  },
};

const baterias = {
  nome: "Baterias",
  mount(el) { el.append(h("div", "empty", "Lendo baterias…")); },
  on: {
    bat(d, el) {
      const list = [];
      if (d.laptop) list.push({ name: "Notebook", icon: "laptop", ...d.laptop });
      for (const b of d.bt || []) list.push({ ...b, icon: "headphones" });
      el.replaceChildren(...list.map((b) => {
        const c = h("div", "ring");
        c.innerHTML = `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42"/><circle class="on" cx="50" cy="50" r="42" pathLength="100" stroke-dasharray="${b.pct} 100"/></svg>${icon(b.icon)}`;
        const pct = h("b", "", `${b.pct}%`);
        if (b.charging) pct.insertAdjacentHTML("beforeend", icon("zap"));
        c.append(pct, h("span", "dim", b.name));
        return c;
      }));
    },
  },
};

const atalhos = {
  nome: "Atalhos",
  mount(el, ctx) {
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-id]");
      if (b) ctx.send({ t: "pad", id: b.dataset.id, force: true });
    });
  },
  on: {
    pads(d, el) {
      const open = (d || []).filter((p) => p.action?.type === "open");
      el.replaceChildren(...open.map((p) => {
        const b = h("button");
        b.dataset.id = p.id;
        b.innerHTML = icon(p.icon || "app-window");
        b.append(h("span", "", p.label || ""));
        return b;
      }));
      if (!open.length) el.append(h("div", "empty", "Nenhum atalho ainda"));
    },
  },
};

export default { cartao, calendario, relogio, baterias, atalhos };
