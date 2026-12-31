// Tela do som: mixer, saídas, equalizador, pads, fila e call. Mesmas mensagens do app do tablet.
import { fluidez, segue, vive } from "./relogio.js";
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
  // app aberto que não toca nada (ou que ninguém ouve) não ganha fader aqui: quem sabe é o servidor (`som`)
  return out.filter((c) => c.kind === "master" || (c.som !== false && !cfg[keyOf(c)]?.hidden))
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

/** Pico (0 a 1) no comprimento da barra: em dB, de -48 a 0, que é como se ouve. */
export const barraDb = (p) => (p > 0 ? Math.min(1, Math.max(0, 1 + (20 * Math.log10(p)) / 48)) : 0);

// o sinal chega 12x por segundo; aqui ele sobe rápido e desce devagar. Só mexe no transform e para sozinho quando assenta
/** Medidores de `el`: cada `[data-k]` segue o canal dele; `pinta(barra, 0 a 1, casas)` diz o transform. Devolve quem recebe os
 *  picos (sem eles: as barras são novas, e já vão pro lugar em vez de aparecer vazias). */
function sinal(el, pinta) {
  const alvo = {}, veio = {}, rumo = {}, v = {};
  let barras = [];
  const passo = (dt, agora) => {
    const leve = fluidez() === "leve", casas = leve ? 1 : 2;
    let mexe = false;
    // a aba do navegador para de mandar quando cala: sem notícia em 400 ms, desce
    for (const k in alvo) if (k.startsWith("tab:") && alvo[k] && agora - veio[k] > 400) alvo[k] = 0;
    for (const i of barras) {
      const k = i.dataset.k, a = alvo[k] || 0, x = v[k] || 0;
      // nos modos lisos o alvo também chega aos poucos: os 12 avisos por segundo viravam degraus na velocidade da barra
      const q = rumo[k] = leve ? a : segue(rumo[k] || 0, a, dt, 30, .0005);
      v[k] = leve ? segue(x, a, dt, a > x ? 60 : 260, .004) : segue(x, q, dt, q > x ? 40 : 250, .0005);
      if (v[k] !== x || q !== a || (a && k.startsWith("tab:"))) mexe = true;
      const onde = pinta(i, v[k], casas);
      if (i.onde !== onde) i.style.transform = i.onde = onde;
    }
    return mexe;
  };
  return (d) => {
    const agora = performance.now();
    for (const k in d) { alvo[k] = barraDb(d[k]); veio[k] = agora; }
    barras = el.querySelectorAll("[data-k]");  // procuradas aqui, e não a cada passo
    if (!d) passo(0, agora);
    if (Object.keys(alvo).some((k) => alvo[k] || v[k])) vive(passo);  // tudo calado e assentado: nem acorda o relógio
  };
}

/** Fader vertical; enquanto a mão está nele, o estado que chega não mexe. `volta`: valor dos dois cliques. */
function fader(label, onInput, volta) {
  const el = h("div", "fader");
  el.setAttribute("data-no-drag", "");
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", label);
  el.innerHTML = '<i class="lvl"><i></i></i><i class="cap"></i>';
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
  if (volta != null) el.addEventListener("dblclick", () => { v = volta; paint(); onInput(v); until = performance.now() + 800; });
  return { el, set(x) { if (!held && performance.now() > until) { v = x; paint(); } }, get value() { return v; } };
}

const mixer = {
  nome: "Volume",
  mount(el, ctx) {
    el.innerHTML = '<header>Volume</header><div class="strips"></div>';
    const box = $(el, ".strips"), strips = new Map();
    dragScroll(box);
    // 102%: calada, a barra sai inteira (com 100% sobrava um risco de 1 px do arredondamento)
    // a barra vai até a capinha do fader, nunca passa dela
    el.sinal = sinal(el, (i, v, casas) => `translateY(${((1 - v * strips.get(i.dataset.k)?.f.value) * 102 || 0).toFixed(casas)}%)`);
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
          $(s.f.el, ".lvl i").dataset.k = c.id;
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
  },
  on: {
    mix: (d, el) => el.render(),
    tabs: (d, el) => el.render(),
    cfg: (d, el) => el.render(),
    sinal: (d, el) => el.sinal(d),
  },
};

const saidas = {
  nome: "Saídas e microfones",
  mount(el, ctx) {
    el.innerHTML = '<div class="chips"></div><div class="chips"></div>';
    el.querySelectorAll(".chips").forEach(dragScroll);
    el.sinal = sinal(el, (i, v, casas) => `translateX(${((v - 1) * 102).toFixed(casas)}%)`);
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
          if (ctx.tela === "direita") b.insertAdjacentHTML("afterbegin", icon(t === "default" ? x.icon : ic));
          if (ctx.tela === "direita") {
            const s = h("i", "sinal");
            s.dataset.k = x.id;
            b.prepend(s);
          }
          b.dataset.dev = x.device;
          b.dataset.t = t;
          return b;
        }));
      };
      const [out, mic] = el.querySelectorAll(".chips");
      row(out, d.devices || [], "default", "speaker");
      row(mic, d.mics || [], "defaultmic", "mic");
      el.sinal();
    },
    sinal: (d, el) => el.sinal(d),
  },
};

/** Posição do fader (0 a 1) em dB, e o texto que vai em cima dele. */
export const emDb = (v, max) => +((v * 2 - 1) * max).toFixed(1) || 0;
export const textoDb = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${String(Math.abs(v)).replace(".", ",")}`;

const eq = {
  nome: "Equalizador",
  mount(el) { el.append(h("div", "empty", "Lendo equalizador…")); },
  on: {
    eq(d, el, ctx) {
      if (!d.available) return el.replaceChildren(h("div", "empty", "Equalizer APO não instalado"));
      if (!el.bands) {
        const on = h("button", "eqon"), topo = h("div", "eqtopo"), box = h("div", "bands");
        on.addEventListener("click", () => ctx.send({ t: "eq", on: !on.classList.contains("on") }));
        topo.append(h("b", "", "Equalizador"), on);
        const bands = d.freqs.map((f) => {
          const col = h("div", "band");
          const db = h("span", "dim"), fd = fader(`${f} Hz`, () => { el.dbs(); ctx.send({ t: "eq", bands: el.bands.map((b) => emDb(b.fd.value, d.max)) }); }, .5);
          fd.el.classList.add("zero");
          fd.el.title = "Dois cliques: volta pro zero";
          col.append(db, fd.el, h("span", "dim", f >= 1000 ? `${f / 1000}k` : f));
          return { col, fd, db };
        });
        el.on = on;
        el.bands = bands;
        el.dbs = () => { for (const b of bands) { b.db.textContent = textoDb(emDb(b.fd.value, d.max)); } };
        box.append(...bands.map((b) => b.col));
        el.replaceChildren(topo, box);
      }
      el.on.classList.toggle("on", d.on);
      el.on.textContent = d.on ? "Ligado" : "Desligado";
      el.bands.forEach((b, i) => b.fd.set((d.bands[i] / d.max + 1) / 2));
      el.dbs();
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

/** As próximas de quem está tocando (`media.source`): no Spotify, a fila dele; senão a da aba do YouTube e, sem ela, a do
 *  Spotify. `play` pula pra faixa. */
export function proximas(yt, sp, send, media) {
  return yt?.items?.length && !doSpotify(media)
    ? yt.items.map((i) => ({ ...i, img: `https://i.ytimg.com/vi/${encodeURIComponent(i.id)}/mqdefault.jpg`, play: () => send({ t: "ytplay", id: i.id }) }))
    : (sp?.queue || []).filter(Boolean).map((i, n) => ({
      ...i, img: i.img?.replace("ab67616d00004851", "ab67616d00001e02"),  // a capa de 300 px, não a de 64
      play: () => send({ t: "spskip", n: n + 1 }),
    }));
}
export const doSpotify = (media) => /spotify/i.test(media?.source || "") && Boolean(media?.title);

/** Começou outra faixa no Spotify: pede a fila nova (ele leva um instante pra atualizar). Chamar a cada `media`. */
export function pedeFila(send) {
  let faixa = "", timer = 0;
  return (media) => {
    const agora = doSpotify(media) ? media.title : "";
    if (agora === faixa) return;
    faixa = agora;
    clearTimeout(timer);
    if (agora) timer = setTimeout(() => send({ t: "panel", app: "spotify" }), 1200);
  };
}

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
      const items = proximas(ctx.last.ytq, sp, ctx.send, ctx.last.media);
      list.replaceChildren(...items.map((i) => {
        const b = h("button", i.current ? "current" : "");
        b.append(h("b", "", i.title), h("span", "dim", i.sub || ""));
        b.play = i.play;
        return b;
      }));
      if (!items.length) list.append(h("div", "empty", "Nada na fila"));
    };
    el.spotify = (d) => { sp = d; el.render(); };
    const pede = pedeFila(ctx.send);
    el.media = (d) => { pede(d); el.render(); };
    el.render();
    ctx.send({ t: "panel", app: "spotify" });
  },
  on: {
    ytq: (d, el) => el.render(),
    media: (d, el) => el.media(d),
    spnow: (d, el, ctx) => ctx.send({ t: "panel", app: "spotify" }),
    panel: (d, el) => { if (d.app === "spotify") el.spotify(d.data); },
  },
};

// cada um da call é um avatar solto que acende enquanto fala; o clique muta a pessoa só pra mim
const call = {
  nome: "Call do Discord",
  mount(el, ctx) {
    el.innerHTML = '<header><span></span><span class="me"></span></header><div class="gente"></div><div class="empty"></div>';
    el.gente = new Map();  // id -> botão: fica o mesmo entre um aviso e outro, senão a luz pisca em vez de acender
    dragScroll($(el, ".gente"));
    el.addEventListener("click", (e) => {
      const me = e.target.closest("[data-me]"), who = e.target.closest("[data-user]");
      const d = ctx.last.discord;
      if (me) ctx.send({ t: "dcself", [me.dataset.me]: !d?.me?.[me.dataset.me] });
      if (who) ctx.send({ t: "dcuser", user: who.dataset.user, mute: who.dataset.muted !== "1" });
    });
  },
  on: {
    discord(d, el) {
      const on = d?.status === "ok" && d.channel, box = $(el, ".gente"), membros = on ? d.members || [] : [];
      el.classList.toggle("fora", !on);
      $(el, ".empty").textContent = on ? "" : d?.status === "ok" ? "Fora de call" : "Discord não conectado";
      $(el, "header span").textContent = on ? d.channel.name : "Discord";
      $(el, ".me").replaceChildren(...(on ? [["mute", d.me?.mute, "mic", "mic-off"], ["deaf", d.me?.deaf, "headphones", "headphone-off"]] : []).map(([k, off, a, b]) => {
        const btn = h("button", off ? "on" : "");
        btn.dataset.me = k;
        btn.setAttribute("aria-label", k === "mute" ? "Meu microfone" : "Meu fone");
        btn.innerHTML = icon(off ? b : a);
        return btn;
      }));
      for (const [id, b] of el.gente) if (!membros.some((m) => m.id === id)) { b.remove(); el.gente.delete(id); }
      const linhas = Math.ceil(membros.length / 7);
      box.style.setProperty("--l", Math.max(1, linhas));
      membros.forEach((m, i) => {
        let b = el.gente.get(m.id);
        if (!b) {
          b = h("button");
          b.dataset.user = m.id;
          b.append(h("i", "rosto"), h("span"));
          el.gente.set(m.id, b);
        }
        const rosto = b.firstChild, calado = m.mute || m.self_mute;
        if (b.foto !== m.avatar || b.nome !== m.name) {
          b.foto = m.avatar;
          b.nome = m.name;
          rosto.textContent = m.avatar ? "" : [...m.name][0].toUpperCase();
          rosto.style.backgroundImage = m.avatar ? `url("${encodeURI(m.avatar)}")` : "";
          b.lastChild.textContent = m.name;
        }
        b.dataset.muted = m.mute ? "1" : "0";
        b.className = `${m.speaking && !m.mute ? "speaking" : ""} ${m.mute ? "muted" : ""}`.trim();
        b.setAttribute("aria-label", `${m.mute ? "Ativar" : "Mutar"} ${m.name}`);
        $(b, "svg")?.remove();
        if (calado) rosto.insertAdjacentHTML("afterend", icon(m.self_deaf ? "headphone-off" : "mic-off"));
        if (box.children[i] !== b) box.insertBefore(b, box.children[i] || null);
      });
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
