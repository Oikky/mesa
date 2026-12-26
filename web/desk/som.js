// Tela do som: mixer, saídas, equalizador, pads, fila e call. Mesmas mensagens do app do tablet.
import { $, coverKeeper, coverUrls, h, icon, swap } from "./ui.js";

export function mixerList(mix, tabs, cfg) {
  if (!mix) return [];
  const keyOf = (c) => (c.kind === "tab" ? `site:${c.host || c.title}` : c.id);
  const out = [];
  if (mix.master) out.push({ ...mix.master, kind: "master", name: "Main" });
  let placed = false;
  const addTabs = () => {
    placed = true;
    for (const t of tabs?.tabs || []) out.push({ ...t, kind: "tab", name: (t.host || "aba").replace(/\.(com|net|org|tv|gg|io|app)(\.[a-z]{2})?$/, "") });
  };
  for (const c of mix.channels || []) {
    out.push({ ...c, kind: "app" });
    if (c.id === tabs?.browser) addTabs();
  }
  if (!placed) addTabs();
  const order = cfg._order?.keys || [];
  const pos = (c) => { const i = order.indexOf(keyOf(c)); return i < 0 ? 1e3 : i; };
  return out.filter((c) => c.kind === "master" || !cfg[keyOf(c)]?.hidden)
    .map((c) => ({ ...c, label: cfg[keyOf(c)]?.name || c.name }))
    .sort((a, b) => pos(a) - pos(b));
}

/** Arrastar pra rolar (não há roda do mouse no wallpaper); fader fica de fora. */
export function dragScroll(el) {
  el.addEventListener("mousedown", (e) => {
    // sem nada escondido, arrastar ali move o widget
    if (e.target.closest(".fader") || (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)) return;
    e.stopPropagation();
    const x0 = e.clientX, y0 = e.clientY, l = el.scrollLeft, t = el.scrollTop;
    let moved = false;
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return;
      moved = true;
      el.scrollLeft = l - (ev.clientX - x0);
      el.scrollTop = t - (ev.clientY - y0);
    };
    const up = () => {
      removeEventListener("mousemove", move);
      removeEventListener("mouseup", up);
      if (!moved) return;
      const eat = (c) => c.stopPropagation();
      addEventListener("click", eat, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", eat, { capture: true }), 0);
    };
    addEventListener("mousemove", move);
    addEventListener("mouseup", up);
  });
}

/** Fader vertical; enquanto a mão está nele, o estado que chega não mexe. */
function fader(label, onInput) {
  const el = h("div", "fader");
  el.setAttribute("data-no-drag", "");
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", label);
  el.innerHTML = '<i class="lvl"></i><i class="cap"></i>';
  let held = false, until = 0, v = 0, sent = 0;
  const paint = () => { el.style.setProperty("--v", v); el.setAttribute("aria-valuenow", Math.round(v * 100)); };
  el.addEventListener("mousedown", (e) => {
    e.preventDefault();
    held = true;
    const at = (ev) => {
      const r = el.getBoundingClientRect();
      v = Math.min(1, Math.max(0, 1 - (ev.clientY - r.top) / r.height));
      paint();
      if (performance.now() - sent > 40) { sent = performance.now(); onInput(v); }
    };
    const up = (ev) => {
      at(ev);
      onInput(v);
      held = false;
      until = performance.now() + 800;
      removeEventListener("mousemove", at);
      removeEventListener("mouseup", up);
    };
    at(e);
    addEventListener("mousemove", at);
    addEventListener("mouseup", up);
  });
  return { el, set(x) { if (!held && performance.now() > until) { v = x; paint(); } }, get value() { return v; } };
}

const mixer = {
  nome: "Volume",
  mount(el, ctx) {
    el.innerHTML = '<header>Volume</header><div class="strips"></div>';
    const box = $(el, ".strips"), strips = new Map();
    dragScroll(box);
    el.render = () => {
      const list = mixerList(ctx.last.mix, ctx.last.tabs, ctx.last.cfg || {});
      for (const [id, s] of strips) if (!list.some((c) => c.id === id)) { s.el.remove(); strips.delete(id); }
      list.forEach((c, i) => {
        let s = strips.get(c.id);
        if (!s) {
          s = { el: h("div", "strip"), ic: h("div", "sic"), pct: h("b"), mute: h("button", "mute"), name: h("span") };
          s.f = fader(c.label, (v) => { s.pct.textContent = Math.round(v * 100); ctx.send({ t: s.c.kind === "tab" ? "tabvol" : "vol", id: s.c.id, v }); });
          s.mute.addEventListener("click", () => ctx.send({ t: s.c.kind === "tab" ? "tabmute" : "mute", id: s.c.id, m: !s.c.mute }));
          s.el.append(s.ic, s.pct, s.f.el, s.mute, s.name);
          strips.set(c.id, s);
        }
        s.c = c;
        const spec = c.kind === "tab" ? c.icon || "globe" : c.icon || "app-window";
        const key = `${spec}|${ctx.last.mix.iconv}`;
        if (s.key !== key) {
          s.key = key;
          const isImg = spec === "app" || /[\\/:]/.test(spec);
          if (!isImg) s.ic.innerHTML = spec === "none" ? "" : icon(spec);
          else {
            const img = new Image();
            img.alt = "";
            img.onerror = () => { s.ic.innerHTML = icon("app-window"); };
            img.src = c.kind === "tab" ? spec : `/icon/${encodeURIComponent(c.id)}?v=${ctx.last.mix.iconv}`;
            s.ic.replaceChildren(img);
          }
        }
        s.f.set(c.vol);
        s.pct.textContent = Math.round(s.f.value * 100);
        s.el.classList.toggle("muted", c.mute);
        s.mute.innerHTML = icon(c.mute ? "volume-x" : "volume-2");
        s.mute.setAttribute("aria-label", `${c.mute ? "Ativar" : "Mutar"} ${c.label}`);
        s.name.textContent = c.label;
        if (box.children[i] !== s.el) box.insertBefore(s.el, box.children[i] || null);
      });
    };
    el.levels = (d) => { for (const [id, s] of strips) if (id in d) s.f.el.style.setProperty("--l", Math.min(1, d[id])); };
  },
  on: {
    mix: (d, el) => el.render(),
    tabs: (d, el) => el.render(),
    cfg: (d, el) => el.render(),
    lvl: (d, el) => el.levels(d),
  },
};

const saidas = {
  nome: "Saídas e microfones",
  mount(el, ctx) {
    el.innerHTML = '<div class="chips"></div><div class="chips"></div>';
    el.querySelectorAll(".chips").forEach(dragScroll);
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-dev]");
      if (b) ctx.send({ t: b.dataset.t, device: b.dataset.dev });
    });
  },
  on: {
    mix(d, el, ctx) {
      const row = (box, list, t, ic) => {
        const lead = h("span", "dim lead");
        lead.innerHTML = icon(ic);
        box.replaceChildren(lead, ...list.map((x) => {
          const b = h("button", x.default ? "on" : "", ctx.last.cfg?.[x.id]?.name || x.short);
          b.dataset.dev = x.device;
          b.dataset.t = t;
          return b;
        }));
      };
      const [out, mic] = el.querySelectorAll(".chips");
      row(out, d.devices || [], "default", "speaker");
      row(mic, d.mics || [], "defaultmic", "mic");
    },
  },
};

const eq = {
  nome: "Equalizador",
  mount(el) { el.append(h("div", "empty", "Lendo equalizador…")); },
  on: {
    eq(d, el, ctx) {
      if (!d.available) return el.replaceChildren(h("div", "empty", "Equalizer APO não instalado"));
      if (!el.bands) {
        const on = h("button", "eqon", "EQ");
        on.addEventListener("click", () => ctx.send({ t: "eq", on: !on.classList.contains("on") }));
        const bands = d.freqs.map((f) => {
          const col = h("div", "band");
          const fd = fader(`${f} Hz`, () => ctx.send({ t: "eq", bands: el.bands.map((b) => +((b.fd.value * 2 - 1) * d.max).toFixed(1)) }));
          col.append(fd.el, h("span", "dim", f >= 1000 ? `${f / 1000}k` : f));
          return { col, fd };
        });
        el.on = on;
        el.bands = bands;
        el.replaceChildren(on, ...bands.map((b) => b.col));
      }
      el.on.classList.toggle("on", d.on);
      el.bands.forEach((b, i) => b.fd.set((d.bands[i] / d.max + 1) / 2));
    },
  },
};

const pads = {
  nome: "Pads",
  mount(el, ctx) {
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-id]");
      if (b) ctx.send({ t: "pad", id: b.dataset.id });
    });
    dragScroll(el);
  },
  on: {
    pads(d, el) {
      // os que abrem programas ficam na tela do meio
      const list = (d || []).filter((p) => p.action?.type !== "open");
      el.replaceChildren(...list.map((p) => {
        const b = h("button");
        b.dataset.id = p.id;
        b.innerHTML = icon(p.icon || "zap");
        b.append(h("span", "", p.label || ""));
        if (/^(\/|https?:)/.test(p.bg || "")) b.style.backgroundImage = `url("${encodeURI(p.bg)}")`;
        return b;
      }));
      if (!list.length) el.append(h("div", "empty", "Nenhum pad de atalho ainda"));
    },
    padResult(d, el) {
      const b = el.querySelector(`[data-id="${CSS.escape(d.id)}"]`);
      b?.animate([{ background: d.ok ? "#ffffff66" : "#ff6b6b99" }, { background: "#ffffff14" }], 600);
    },
  },
};

const fila = {
  nome: "Fila",
  mount(el, ctx) {
    el.innerHTML = '<header>A seguir</header><div class="list"></div>';
    const list = $(el, ".list");
    dragScroll(list);
    let sp = null;
    list.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (b) b.play?.();
    });
    el.render = () => {
      const yt = ctx.last.ytq;
      const items = yt?.items?.length
        ? yt.items.map((i) => ({ ...i, play: () => ctx.send({ t: "ytplay", id: i.id }) }))
        : (sp?.queue || []).filter(Boolean).map((i, n) => ({ ...i, play: () => ctx.send({ t: "spskip", n: n + 1 }) }));
      list.replaceChildren(...items.map((i) => {
        const b = h("button", i.current ? "current" : "");
        b.append(h("b", "", i.title), h("span", "dim", i.sub || ""));
        b.play = i.play;
        return b;
      }));
      if (!items.length) list.append(h("div", "empty", "Nada na fila"));
    };
    el.spotify = (d) => { sp = d; el.render(); };
    el.render();
    ctx.send({ t: "panel", app: "spotify" });
  },
  on: {
    ytq: (d, el) => el.render(),
    spnow: (d, el, ctx) => ctx.send({ t: "panel", app: "spotify" }),
    panel: (d, el) => { if (d.app === "spotify") el.spotify(d.data); },
  },
};

const call = {
  nome: "Call do Discord",
  mount(el, ctx) {
    el.innerHTML = '<header><span></span><span class="me"></span></header><div class="list"></div>';
    dragScroll($(el, ".list"));
    el.addEventListener("click", (e) => {
      const me = e.target.closest("[data-me]"), who = e.target.closest("[data-user]");
      const d = ctx.last.discord;
      if (me) ctx.send({ t: "dcself", [me.dataset.me]: !d?.me?.[me.dataset.me] });
      if (who) ctx.send({ t: "dcuser", user: who.dataset.user, mute: who.dataset.muted !== "1" });
    });
  },
  on: {
    discord(d, el) {
      const on = d?.status === "ok" && d.channel;
      $(el, "header span").textContent = on ? d.channel.name : "Discord";
      const me = $(el, ".me");
      me.replaceChildren(...(on ? [["mute", d.me?.mute, "mic", "mic-off"], ["deaf", d.me?.deaf, "headphones", "headphone-off"]] : []).map(([k, off, a, b]) => {
        const btn = h("button", off ? "on" : "");
        btn.dataset.me = k;
        btn.setAttribute("aria-label", k === "mute" ? "Meu microfone" : "Meu fone");
        btn.innerHTML = icon(off ? b : a);
        return btn;
      }));
      const list = $(el, ".list");
      list.replaceChildren(...(on ? d.members : []).map((m) => {
        const b = h("button", `${m.speaking && !m.mute ? "speaking" : ""} ${m.mute ? "muted" : ""}`);
        b.dataset.user = m.id;
        b.dataset.muted = m.mute ? "1" : "0";
        if (m.avatar) { const img = new Image(); img.src = m.avatar; img.alt = ""; b.append(img); }
        b.append(h("span", "", m.name));
        if (m.self_mute || m.mute) b.insertAdjacentHTML("beforeend", icon("mic-off"));
        return b;
      }));
      if (!on) list.append(h("div", "empty", d?.status === "ok" ? "Fora de call" : "Discord não conectado"));
    },
  },
};

// a vitrola da segunda página do tablet
const vinil = {
  nome: "Vitrola",
  mount(el) {
    el.innerHTML = '<div class="deck"><div class="disc"><i></i></div><div class="arm"><i></i></div></div><div class="title">Nada tocando</div><div class="artist dim"></div>';
    let st = {}, video = null, shown = null, src = "", gap = 0;
    const cover = coverKeeper((url) => {
      if (url === src) return;
      src = url;
      swap($(el, ".disc i"), () => { $(el, ".disc i").style.backgroundImage = url ? `url("${url}")` : ""; });
    });
    const paint = () => {
      el.classList.toggle("playing", Boolean(st.playing));
      $(el, ".title").textContent = st.title || "Nada tocando";
      $(el, ".artist").textContent = st.title ? st.artist || "" : "";
    };
    const show = () => {
      const title = st.title || "", before = shown;
      shown = title;
      cover(coverUrls(st, video));
      if (before === null || before === title) paint();
      else { swap($(el, ".title"), paint); swap($(el, ".artist"), paint); }
    };
    el.set = (d) => {
      st = d || {};
      clearTimeout(gap);
      if (!st.title && shown) gap = setTimeout(show, 2500);
      else show();
    };
    el.video = (d) => { video = d; cover(coverUrls(st, video)); };
  },
  on: { media: (d, el) => el.set(d), video: (d, el) => el.video(d) },
};

export default { mixer, saidas, eq, pads, fila, call, vinil };
