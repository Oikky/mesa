"use strict";

const $ = (id) => document.getElementById(id);
const deviceEl = $("device");
const tpl = $("strip-tpl");
const SPRITE = "/icons/sprite.svg";
const icon = (name) => `<svg aria-hidden="true"><use href="${SPRITE}#i-${String(name).replace(/[^\w-]/g, "")}"/></svg>`;
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* sem armazenamento */ } },
};

// ------------------------------------------------------------ conexão
let ws = null;
let retry = 0;

function connect() {
  if (ws && ws.readyState <= 1) return;
  ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
  ws.onopen = () => { retry = 0; setLink(true); guRta(true); };
  ws.onclose = (e) => {
    setLink(false);
    freeze();
    if (e.code === 4401) return askPair();  // notebook não conhece este tablet
    setTimeout(connect, Math.min(4000, 400 * 2 ** retry++));
  };
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.t === "mix") renderMix(msg.d);
    else if (msg.t === "lvl") setLevels(msg.d);
    else if (msg.t === "media") renderMedia(msg.d);
    else if (msg.t === "pads") renderPads(msg.d);
    else if (msg.t === "padResult") padResult(msg.d);
    else if (msg.t === "suggest") renderSuggest(msg.d);
    else if (msg.t === "video") renderVideo(msg.d);
    else if (msg.t === "ver") checkVersion(msg.d);
    else if (msg.t === "panel") panelData(msg.d.app, msg.d.data);
    else if (msg.t === "ytq") panelData("youtube", msg.d);
    else if (msg.t === "discord") panelData("discord", msg.d);
    else if (msg.t === "tabs") renderTabs(msg.d);
    else if (msg.t === "cfg") renderCfg(msg.d);
    else if (msg.t === "upd") renderUpd(msg.d);
    else if (msg.t === "spnow") {
      const changed = (msg.d?.title || "") !== (spnow.title || "");
      spnow = msg.d || {};
      autoPanel();
      if (changed && slots.has("spotify")) send({ t: "panel", app: "spotify" });
    }
    else if (msg.t === "toast") toast(msg.d);
    else if (msg.t === "rta") rtaLevels(msg.d);
  };
}

// sem o notebook o tempo não anda, o vídeo não toca e os medidores caem; na volta o servidor reenvia
function freeze() {
  if (media.playing) renderMedia({ ...media, position: currentPos(), playing: false });
  renderVideo(null);
  for (const s of strips.values()) s.target = 0;
  rtaLevels([0, 0, 0]);
}

// pareamento: o código vai pro /pair, que devolve um cookie (vale pro /ws e pras imagens)
function askPair() {
  const dlg = $("pair");
  if (!dlg.open) dlg.showModal();
}
$("pair").addEventListener("cancel", (e) => e.preventDefault());  // sem código não tem o que fazer
$("pair-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.currentTarget, btn = form.querySelector("button"), hint = $("pair-hint");
  btn.disabled = true;
  try {
    const res = await fetch("/pair", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: form.code.value }) });
    if (res.ok) { $("pair").close(); location.reload(); return; }  // recarrega pra trazer as imagens também
    hint.textContent = res.status === 401 ? "Código errado. Confira em http://127.0.0.1:8070 no notebook." : "O notebook recusou. Tente de novo.";
  } catch {
    hint.textContent = "Sem conexão com o notebook.";
  }
  btn.disabled = false;
  form.code.select();
});

// versão do app que está carregada; se o notebook tiver uma mais nova, recarrega
const loadedVer = new URL(document.querySelector('script[src*="app.js"]').src).searchParams.get("v");
function checkVersion(v) {
  if (loadedVer && v && v !== loadedVer) location.reload();
}

function send(obj) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj));
}

function setLink(on) {
  deviceEl.classList.toggle("is-online", on);
  deviceEl.classList.toggle("is-offline", !on);
  $("link").title = on ? "Conectado" : "Reconectando";
}

// ------------------------------------------------------------ modos
const calm = matchMedia("(prefers-reduced-motion: reduce)");

function setMode(mode) {
  const changed = deviceEl.dataset.page !== mode;
  deviceEl.dataset.page = mode;
  if (changed && deviceEl.dataset.layout === "d") screenOn(mode);
  document.querySelectorAll(".mode").forEach((b) => {
    const on = b.dataset.mode === mode;
    b.classList.toggle("is-active", on);
    b.setAttribute("aria-current", on ? "page" : "false");
  });
  store.set("mesa.mode", mode);
  closePop();
  closeIconPop();
}
document.querySelectorAll(".mode").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

// Palco central: trocar de modo "troca o canal" da tela, como monitor de tubo ligando
function screenOn(mode) {
  const el = mode === "mixer" ? $("lcd") : document.querySelector(`.page[data-page="${mode}"]`);
  if (!el?.animate || calm.matches) return;
  el.animate([
    { clipPath: "inset(49.5% 0 49.5% 0)", filter: "brightness(2.2)", offset: 0 },
    { clipPath: "inset(49.5% 0 49.5% 0)", filter: "brightness(2.2)", offset: .18 },
    { clipPath: "inset(0 0 0 0)", filter: "brightness(1.15)", offset: .7 },
    { clipPath: "inset(0 0 0 0)", filter: "brightness(1)" },
  ], { duration: 420, easing: "cubic-bezier(.16, 1, .3, 1)" });
}

$("master-mute").addEventListener("click", (e) => {
  const on = e.currentTarget.getAttribute("aria-pressed") !== "true";
  e.currentTarget.setAttribute("aria-pressed", String(on));
  send({ t: "mute", id: "master", m: on });
});

// ------------------------------------------------------------ canais
let mix = null;
const strips = new Map(); // id -> strip

function makeStrip(data, kind) {
  const el = tpl.content.firstElementChild.cloneNode(true);
  const s = {
    id: data.id, kind, el, v: data.vol, mute: data.mute, db: null,
    dragging: false, holdUntil: 0, level: 0, target: 0, peak: 0, peakAt: 0, litShown: -1,
    track: el.querySelector(".track"),
    readout: el.querySelector(".readout"),
    muteBtn: el.querySelector(".mute"),
    meter: el.querySelector(".meter"),
    name: el.querySelector(".strip-name"),
    chip: el.querySelector(".chip"),
    iconBtn: el.querySelector(".strip-icon"),
    pan: el.querySelector(".pan"),
    bal: 0, panning: false, panHold: 0,
    iconSpec: null, iconKey: null,
  };
  bindPan(s);
  s.muteBtn.addEventListener("click", () => {
    if (s.kind === "ghost") return;
    s.mute = !s.mute;
    paintStrip(s);
    if (s.kind === "dc") send({ t: "dcuser", user: s.user, mute: s.mute });
    else send({ t: s.kind === "tab" ? "tabmute" : "mute", id: s.id, m: s.mute });
  });
  // toque no nome: o painel da direita mostra esse app (no navegador, as abas dele)
  s.name.addEventListener("click", () => {
    if (s.eatClick) return;
    if (s.kind === "app") showPanel(`app:${s.id}`);
    else if (s.kind === "tab" && tabsState.browser) showPanel(`app:${tabsState.browser}`);
    else if (s.kind === "mic") showPanel("mic");
  });
  s.chip.addEventListener("click", (e) => chipAction(s, e.currentTarget));
  s.iconBtn.addEventListener("click", () => openIconPop(s));
  if (kind === "master") addLock(s);
  bindFader(s);
  bindHold(s);
  // entrou: a animação de chegada não repete quando o canal muda de lugar (mover no DOM reinicia animação)
  el.addEventListener("animationend", (e) => { if (/^strip-(in|grow)$/.test(e.animationName)) el.classList.add("is-in"); });
  return s;
}

function paintStrip(s) {
  s.el.style.setProperty("--v", s.v);
  s.el.classList.toggle("is-muted", s.mute);
  s.muteBtn.setAttribute("aria-pressed", String(s.mute));
  const mi = s.mute ? "volume-x" : "volume-2";
  if (s.muteIcon !== mi) { s.muteIcon = mi; s.muteBtn.innerHTML = icon(mi); }
  const pct = Math.round(s.v * (s.kind === "dc" ? 200 : 100));
  s.track.setAttribute("aria-valuenow", pct);
  if (s.kind === "ghost") {
    s.readout.textContent = "—";
  } else if (s.db != null && !s.dragging) {
    s.readout.innerHTML = `${s.db <= -60 ? "−∞" : s.db.toFixed(1).replace("-", "−")}<small> dB</small>`;
  } else {
    s.readout.textContent = pct;
  }
}

function updateStrip(s, data) {
  // enquanto o dedo está no fader (e logo depois), o valor local manda
  if (!s.dragging && performance.now() > s.holdUntil) s.v = data.vol;
  s.mute = data.mute;
  s.db = s.kind === "app" ? null : data.db;
  const devShort = (id) => { const d = mix.devices.find((x) => x.device === id); return d && nm(d.id, d.short); };

  s.cfgKey = keyOf(data, s.kind);
  s.el.classList.toggle("is-sub", s.kind === "dc");
  s.el.classList.toggle("is-ghost", s.kind === "ghost");
  s.el.classList.toggle("is-pinned", !!cfg[s.cfgKey]?.pin);
  // balanço só onde o Windows deixa: canal de app e o master
  // L/R: app, master e aba; nos outros fica o espaço (os faders ficam na mesma altura)
  const hasPan = s.kind === "app" || s.kind === "master" || s.kind === "tab";
  s.pan.hidden = s.kind === "output";
  s.pan.classList.toggle("is-off", !hasPan);
  s.pan.tabIndex = hasPan ? 0 : -1;
  if (!s.panning && performance.now() > s.panHold) { s.bal = data.bal || 0; paintPan(s); }
  s.el.classList.toggle("is-dc", s.kind === "dc");
  if (s.kind === "dc") {
    s.user = data.user;
    s.speaking = data.speaking;
    wake();
    s.el.classList.toggle("is-speaking", data.speaking);
    s.name.textContent = nm(data.id, data.name);
    s.chip.textContent = "Call";
    s.chip.disabled = true;
    s.chip.title = "Volume desta pessoa só pra você";
  } else if (s.kind === "mic") {
    s.name.textContent = nm(data.id, data.short);
    s.chip.textContent = data.default ? "Padrão" : "Usar";
    s.chip.classList.toggle("is-default", data.default);
    s.chip.title = data.default ? "Mic padrão do Windows" : "Tornar o mic padrão";
  } else if (s.kind === "tab") {
    s.name.textContent = nm(siteKey(data), data.name);
    const sink = data.sink && mix.devices.find((d) => d.name === data.sink);
    s.chip.textContent = data.sinkSt && data.sinkSt !== "ok" ? "Sem acesso" : sink ? nm(sink.id, sink.short) : "Aba";
    s.chip.classList.toggle("is-set", !!sink && (!data.sinkSt || data.sinkSt === "ok"));
    s.chip.disabled = !data.ctrl;
    s.chip.title = "Saída desta aba";
    s.el.classList.toggle("is-noctl", !data.ctrl);
    s.el.title = data.ctrl ? data.title : `${data.title}\nDê F5 nessa aba pra controlar o volume`;
  } else if (s.kind === "app") {
    s.name.textContent = nm(data.id, data.name);
    const out = data.output && devShort(data.output);
    s.chip.textContent = out || "Padrão";
    s.chip.classList.toggle("is-set", !!out);
    s.chip.disabled = !mix.routing || data.id === "system";
    s.chip.title = "Saída deste app";
  } else if (s.kind === "ghost") {
    s.name.textContent = nm(data.key, data.name);
    s.chip.textContent = "Sem som";
    s.chip.disabled = true;
    s.chip.title = "Fixo: volta a funcionar quando o app tocar";
  } else if (s.kind === "master") {
    s.name.textContent = nm("master", "Main");
    s.chip.textContent = nm(data.id === "master" ? `dev:${data.device}` : data.id, data.short);
    s.chip.classList.add("is-set");
    s.chip.title = "Saída padrão do Windows";
  } else {
    s.name.textContent = nm(data.id, data.short);
    s.chip.textContent = data.default ? "Padrão" : "Usar";
    s.chip.classList.toggle("is-default", data.default);
    s.chip.title = data.default ? "Saída padrão" : "Tornar saída padrão";
  }
  s.track.setAttribute("aria-label", `Volume ${s.name.textContent}`);
  s.iconSpec = s.kind === "master" ? "sliders-vertical" : s.kind === "tab" ? data.icon || "globe"
    : s.kind === "dc" ? data.icon || "users" : s.kind === "mic" ? "mic"
    : s.kind === "ghost" ? data.icon || (data.key.startsWith("site:") ? "globe" : "app") : data.icon || "app";
  paintIcon(s);
  paintStrip(s);
}

// ícone do canal: o do .exe, um Lucide, uma imagem minha ou nada (config/channels.json)
const isFileIcon = (spec) => /[\\/:]/.test(spec || "");
const iconUrl = (s) => `/icon/${encodeURIComponent(s.id)}?v=${mix?.iconv ?? 0}`;

function paintIcon(s) {
  const spec = s.iconSpec;
  const key = `${spec}|${mix?.iconv}`;
  if (s.iconKey === key) return;
  s.iconKey = key;
  const b = s.iconBtn;
  b.disabled = s.kind === "master" || s.kind === "tab" || s.kind === "dc" || s.kind === "mic" || s.kind === "ghost";
  b.classList.toggle("is-none", spec === "none");
  b.classList.remove("is-img");
  if (spec === "none") return b.replaceChildren();
  if (spec === "app" || isFileIcon(spec)) {
    const img = new Image();
    img.alt = "";
    img.draggable = false;
    const fallback = s.kind === "tab" ? "globe" : s.kind === "dc" ? "users" : s.kind === "app" ? "app-window" : "speaker";
    img.onerror = () => { b.classList.remove("is-img"); b.innerHTML = icon(fallback); };
    img.src = s.kind === "tab" || s.kind === "dc" || (s.kind === "ghost" && spec !== "app") ? spec
      : iconUrl(s.kind === "ghost" ? { id: s.cfgKey } : s);
    colorOf(img.src, 120, 230).then((c) => s.el.style.setProperty("--sc", c ? c.join(" ") : "255 255 255"));
    b.classList.add("is-img");
    b.replaceChildren(img);
  } else {
    b.innerHTML = icon(spec);
  }
}

// balanço: arrastar pro lado; perto do meio gruda no centro; dois toques volta pro centro
function paintPan(s) {
  const b = Math.round(s.bal * 100);
  s.pan.style.setProperty("--b", s.bal);
  s.pan.setAttribute("aria-valuenow", b);
  s.pan.setAttribute("aria-valuetext", b === 0 ? "Centro" : `${Math.abs(b)}% ${b < 0 ? "esquerda" : "direita"}`);
  s.pan.classList.toggle("is-center", b === 0);
}
function bindPan(s) {
  let x0 = 0, b0 = 0, last = 0, timer = 0;
  const push = () => {
    clearTimeout(timer);
    const now = performance.now();
    const go = () => { last = performance.now(); send({ t: s.kind === "tab" ? "tabbal" : "bal", id: s.id, b: s.bal }); };
    if (now - last > 80) go(); else timer = setTimeout(go, 80);
  };
  s.pan.addEventListener("pointerdown", (e) => {
    if (s.pan.classList.contains("is-off")) return;
    s.panning = true; x0 = e.clientX; b0 = s.bal;
    s.pan.setPointerCapture(e.pointerId);
  });
  s.pan.addEventListener("pointermove", (e) => {
    if (!s.panning) return;
    let b = Math.max(-1, Math.min(1, b0 + (e.clientX - x0) / (s.pan.clientWidth * 0.8)));
    if (Math.abs(b) < 0.07) b = 0;
    if (b === s.bal) return;
    s.bal = b; paintPan(s); push();
  });
  const end = () => { if (!s.panning) return; s.panning = false; s.panHold = performance.now() + 1200; };
  s.pan.addEventListener("pointerup", end);
  s.pan.addEventListener("pointercancel", end);
  s.pan.addEventListener("dblclick", () => { s.bal = 0; paintPan(s); push(); s.panHold = performance.now() + 1200; });
  s.pan.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowLeft" ? -0.1 : e.key === "ArrowRight" ? 0.1 : 0;
    if (!d) return;
    e.preventDefault();
    s.bal = Math.round(Math.max(-1, Math.min(1, s.bal + d)) * 10) / 10; paintPan(s); push();
    s.panHold = performance.now() + 1200;
  });
}

const LEAVE_MS = 720; // canal sem som: apaga, encolhe e os vizinhos fecham o buraco
function syncStrips(container, list, kind, keep = list) {
  const seen = new Set(keep.map((d) => d.id));
  // tira primeiro quem saiu, pra não bagunçar a ordem dos que ficam
  for (const [id, s] of strips) {
    if (s.el.parentElement === container && !seen.has(id)) {
      strips.delete(id);
      s.el.classList.add("is-leaving");
      s.el.inert = true;
      setTimeout(() => s.el.remove(), calm.matches ? 200 : LEAVE_MS);
    }
  }
  const before = new Map();
  for (const el of container.children) if (!el.classList.contains("is-leaving")) before.set(el, el.getBoundingClientRect().left);
  list.forEach((data, i) => {
    let s = strips.get(data.id);
    if (!s) {
      s = makeStrip(data, data.kind || kind);
      strips.set(data.id, s);
    }
    const live = [...container.children].filter((el) => !el.classList.contains("is-leaving"));
    if (live[i] !== s.el) container.insertBefore(s.el, live[i] || null);
    updateStrip(s, data);
  });
  // quem só trocou de lugar desliza até o lugar novo
  if (calm.matches || container.classList.contains("is-sorting")) return;
  for (const [el, x0] of before) {
    if (!el.isConnected || el.classList.contains("is-leaving")) continue;
    const dx = x0 - el.getBoundingClientRect().left;
    if (Math.abs(dx) > 1) el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }
}

// ------------------------------------------------------------ abas do navegador e faders visíveis
// A extensão manda as abas com som; cada uma vira um sub-fader logo depois do canal do navegador.
let tabsState = { browser: null, tabs: [] };
const siteKey = (t) => `site:${t.host || t.title}`;
const siteName = (host) => (host || "").replace(/\.(com|net|org|tv|gg|io|app)(\.[a-z]{2})?$/, "") || "aba";
const tabStrip = (t) => ({ ...t, kind: "tab", name: siteName(t.host) });
// pessoa na call: fader 0–200% do Discord (o fader inteiro = 200)
const dcStrip = (m) => ({ id: `dc:${m.id}`, kind: "dc", user: m.id, name: m.name, vol: m.volume / 200, mute: m.mute,
  icon: m.avatar, speaking: !!m.speaking && !m.mute });
const DISCORD_EXE = "discord.exe";

// Config dos canais (nome meu, escondido) fica no notebook, em config/channels.json:
// sobrevive a limpar o tablet e vale pra qualquer aparelho. Chaves: .exe, "master", "dev:<id>", "site:<domínio>".
let cfg = {};
const hidden = new Set();
const nm = (key, fallback) => cfg[key]?.name || fallback;

function renderCfg(d) {
  cfg = d || {};
  hidden.clear();
  for (const [k, v] of Object.entries(cfg)) if (v?.hidden) hidden.add(k);
  // o que eu tinha escondido só neste tablet (versão anterior) vai pro notebook uma vez
  let old = [];
  try { old = JSON.parse(store.get("mesa.hidden") || "[]"); } catch { /* nada */ }
  if (old.length) {
    for (const k of old) if (!hidden.has(k)) { hidden.add(k); send({ t: "chhide", id: k, hidden: true }); }
    store.set("mesa.hidden", "[]");
  }
  if (mix) renderMix(mix);
  for (const k of panel.keys) if (k !== "faders") renderSlot(k);
}

function renderTabs(d) {
  tabsState = d?.tabs ? d : { browser: null, tabs: [] };
  if (mix) renderMix(mix);
}

// o que aparece no mixer: canais e abas, tirando o que escondi no painel "Faders"
// chave do canal na config (nome, escondido, fixo, ordem)
const keyOf = (d, kind = d.kind) => (kind === "tab" ? siteKey(d) : kind === "ghost" ? d.key : kind === "master" ? "master" : d.id);

// app aberto que não toca nada (ou que ninguém ouve) não ganha fader: quem sabe é o servidor (`som`); fixado fica
const semSom = (ch) => ch.som === false && !cfg[ch.id]?.pin;

function mixerList(state) {
  let out = [];
  let placed = false;
  const addTabs = () => {
    placed = true;
    for (const t of tabsState.tabs) if (!hidden.has(siteKey(t))) out.push(tabStrip(t));
  };
  const dc = panel.data.discord;
  const callers = dc?.status === "ok" && dc.channel ? dc.members.map(dcStrip).filter((m) => !hidden.has(m.id)) : [];
  let dcPlaced = false;
  for (const ch of state.channels) {
    if (!hidden.has(ch.id) && !semSom(ch)) out.push(ch);
    if (ch.id === tabsState.browser) addTabs();
    if (ch.id === DISCORD_EXE) { out.push(...callers); dcPlaced = true; }
  }
  if (!placed) addTabs();
  if (!dcPlaced) out.push(...callers);
  // fixos que estão sem som agora: ficam no lugar, apagados
  const here = new Set(out.map((d) => keyOf(d, d.kind || "app")));
  for (const [k, v] of Object.entries(cfg)) {
    if (!v?.pin || hidden.has(k) || here.has(k)) continue;
    out.push({ id: `pin:${k}`, kind: "ghost", key: k, name: v.label || k, icon: v.img || "", vol: 0, mute: false });
  }
  // ordem que eu arrumei arrastando; quem não está nela fica no fim, na ordem de antes
  const order = cfg._order?.keys || [];
  if (order.length) {
    const pos = (d) => { const i = order.indexOf(keyOf(d, d.kind || "app")); return i < 0 ? 1e3 : i; };
    out = out.map((d, i) => [d, i]).sort((a, b) => pos(a[0]) - pos(b[0]) || a[1] - b[1]).map((x) => x[0]);
  }
  return out;
}

function setHidden(key, hide) {
  if (hide) hidden.add(key); else hidden.delete(key);
  send({ t: "chhide", id: key, hidden: hide });
  if (mix) renderMix(mix);
}

function setName(key, name) {
  cfg[key] = { ...cfg[key], name: name || undefined };
  send({ t: "chname", id: key, name });
  if (mix) renderMix(mix);
}

function renderMix(state) {
  mix = state;
  if (sort) return; // arrastando um canal: a ordem nova entra quando eu soltar
  const list = mixerList(state);
  // Palco central: metade dos apps em cada asa, em volta da tela
  const split = deviceEl.dataset.layout === "d" ? Math.ceil(list.length / 2) : list.length;
  syncStrips($("apps"), list.slice(0, split), "app", list);
  syncStrips($("apps-r"), list.slice(split), "app", list);
  const mm = $("master-mute");
  mm.setAttribute("aria-pressed", String(!!state.master?.mute));
  mm.disabled = !state.master;
  syncStrips($("main"), state.master && !hidden.has("master") ? [state.master] : [], "master");
  syncStrips($("outputs"), state.devices, "output");
  syncStrips($("mics"), (state.mics || []).filter((m) => !hidden.has(m.id)), "mic");
  document.querySelector(".page-mixer").classList.toggle("is-empty", list.length === 0 && hidden.has("master"));
  $("apps-empty").textContent = state.channels.some((c) => !semSom(c)) || tabsState.tabs.length
    ? "Todos os faders estão escondidos." : "Nenhum app tocando som agora.";
  if (state.master && !knob.dragging && performance.now() > knob.holdUntil) setKnob(state.master.vol);
  if (routeFor) openRoute(routeFor.s, routeFor.anchor); // mantém o popover atualizado
  for (const k of panel.keys) if (k.startsWith("app:") || k === "mic") renderSlot(k);
  if (slots.has("faders") && !panel.renaming && fadersSig() !== panel.fadersSig) renderSlot("faders");
}

// Dois bancos na coluna dos faders, como os bancos de uma controladora: o de som (apps, abas,
// call, Main) e o dos microfones. Arrastar pra baixo fora das capas troca; os LEDs na borda mostram
// em qual banco está (e tocam pra trocar também).
const mixerPage = document.querySelector(".page-mixer");
function setBank(b) {
  mixerPage.dataset.bank = b;
  document.querySelectorAll(".bank-led").forEach((l) => l.setAttribute("aria-pressed", String(l.dataset.bank === b)));
}
{
  let start = null;
  mixerPage.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button, .chip, .pop, .pan, .strip-name")) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  mixerPage.addEventListener("pointermove", (e) => {
    if (!start || e.pointerId !== start.id) return;
    if ([...strips.values()].some((x) => x.dragging)) { start = null; return; }
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) { start = null; return; } // é rolagem pro lado
    if (Math.abs(dy) < 56) return;
    start = null;
    const mics = mixerPage.dataset.bank === "mic";
    if (dy > 0 && !mics && mix?.mics?.length) setBank("mic");
    else if (dy < 0 && mics) setBank("main");
  });
  const end = () => { start = null; };
  mixerPage.addEventListener("pointerup", end);
  mixerPage.addEventListener("pointercancel", end);
  document.querySelectorAll(".bank-led").forEach((l) => l.addEventListener("click", () => setBank(l.dataset.bank)));
  setBank("main");
}

// ------------------------------------------------------------ segurar no nome do canal
// Segurou: o canal levanta. Arrastou pro lado: muda de lugar (os outros abrem espaço) e a ordem
// fica salva no notebook. Soltou sem arrastar: abre o canal (nome, fixar).
const HOLD_MS = 450;
let sort = null;
function bindHold(s) {
  const h = s.name;
  let timer = 0, st = null;
  h.addEventListener("contextmenu", (e) => e.preventDefault());
  h.addEventListener("pointerdown", (e) => {
    if (s.kind === "output") return;
    st = { x: e.clientX, y: e.clientY, id: e.pointerId, lifted: false, moved: false };
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!st) return;
      st.lifted = true;
      try { h.setPointerCapture(st.id); } catch { /* dedo já saiu */ }
      s.el.classList.add("is-lifted");
      navigator.vibrate?.(12);
    }, HOLD_MS);
  });
  h.addEventListener("pointermove", (e) => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (!st.lifted) { if (Math.hypot(dx, dy) > 8) { clearTimeout(timer); st = null; } return; }
    const box = s.el.parentElement;
    if (!st.moved) {
      if (Math.abs(dx) < 6 || !box?.matches("#apps")) return;
      st.moved = true;
      sortStart(s, st.x);
    }
    sortMove(e.clientX);
    // mudar o canal de lugar no DOM solta a captura do dedo: pega de novo
    if (!h.hasPointerCapture(st.id)) try { h.setPointerCapture(st.id); } catch { /* dedo já saiu */ }
  });
  const end = (e) => {
    clearTimeout(timer);
    if (!st || e.pointerId !== st.id) return;
    const g = st; st = null;
    if (!g.lifted) return;
    s.eatClick = true;
    setTimeout(() => (s.eatClick = false), 0);
    if (g.moved) return sortEnd();
    s.el.classList.remove("is-lifted");
    if (e.type === "pointerup") openChan(s);
  };
  h.addEventListener("pointerup", end);
  h.addEventListener("pointercancel", end);
  // perdeu o dedo sem "soltar" chegar (o filho que tinha a captura implícita não conta)
  h.addEventListener("lostpointercapture", (e) => { if (e.target === h && !h.hasPointerCapture(e.pointerId)) end(e); });
}

const liveKids = (box) => [...box.children].filter((el) => !el.classList.contains("is-leaving"));
function sortStart(s, x) {
  const box = s.el.parentElement;
  box.classList.add("is-sorting");
  s.el.classList.add("is-grabbed");
  sort = { s, box, x0: x, left0: s.el.offsetLeft };
}
function sortMove(x) {
  const { s, box } = sort;
  // borda: rola a fileira junto
  const r = box.getBoundingClientRect();
  if (x < r.left + 40) box.scrollLeft -= 8;
  else if (x > r.right - 40) box.scrollLeft += 8;
  const want = sort.left0 + (x - sort.x0) + (box.scrollLeft - (sort.sl ??= box.scrollLeft));
  const mid = want + s.el.offsetWidth / 2;
  const sibs = liveKids(box).filter((el) => el !== s.el);
  const target = sibs.find((el) => el.offsetLeft + el.offsetWidth / 2 > mid) || null;
  let next = s.el.nextElementSibling;
  while (next?.classList.contains("is-leaving")) next = next.nextElementSibling;
  if (target !== next) {
    const at = new Map(sibs.map((el) => [el, el.offsetLeft]));
    box.insertBefore(s.el, target);
    if (!calm.matches) {
      for (const el of sibs) {
        const dx = at.get(el) - el.offsetLeft;
        if (dx) el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)" });
      }
    }
  }
  s.el.style.transform = `translateX(${want - s.el.offsetLeft}px)`;
}
function sortEnd() {
  const { s, box } = sort;
  sort = null;
  const from = s.el.style.transform;
  s.el.style.transform = "";
  s.el.classList.remove("is-grabbed", "is-lifted");
  if (!calm.matches && from) s.el.animate([{ transform: from }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.2, .8, .2, 1)" });
  // a ordem da tela vale; o que não está na tela agora fica guardado no fim
  const keys = liveKids(box).map((el) => [...strips.values()].find((x) => x.el === el)?.cfgKey).filter(Boolean);
  const all = [...keys, ...(cfg._order?.keys || []).filter((k) => !keys.includes(k))];
  cfg._order = { keys: all };
  send({ t: "chorder", keys: all });
  box.classList.remove("is-sorting");
  if (mix) renderMix(mix);
}

// popover do canal: nome e fixar
const chanPop = $("chan-pop"), chanName = $("chan-name"), chanPin = $("chan-pin");
let chanFor = null;
function openChan(s) {
  closePop();
  closeIconPop();
  chanFor = s;
  const k = s.cfgKey;
  chanName.value = s.name.textContent;
  const canPin = s.kind === "app" || s.kind === "tab" || s.kind === "ghost";
  chanPin.hidden = !canPin;
  chanPin.setAttribute("aria-pressed", String(!!cfg[k]?.pin || s.kind === "ghost"));
  $("chan-reset").hidden = !cfg[k]?.name;
  placePop(chanPop, s.name);
  s.el.classList.add("is-open");
}
function closeChan() {
  if (!chanFor) return;
  const s = chanFor;
  chanFor = null;
  chanPop.hidden = true;
  s.el.classList.remove("is-open");
  const v = chanName.value.trim();
  if (v && v !== s.name.textContent) setName(s.cfgKey, v);
}
chanName.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); chanName.blur(); closeChan(); } });
$("chan-reset").addEventListener("click", () => {
  const s = chanFor;
  if (!s) return;
  chanFor = null;
  chanPop.hidden = true;
  s.el.classList.remove("is-open");
  setName(s.cfgKey, "");
});
chanPin.addEventListener("click", () => {
  const s = chanFor;
  if (!s) return;
  const on = chanPin.getAttribute("aria-pressed") !== "true";
  chanPin.setAttribute("aria-pressed", String(on));
  const img = s.kind === "tab" ? (tabsState.tabs.find((t) => t.id === s.id)?.icon || "") : "";
  cfg[s.cfgKey] = { ...cfg[s.cfgKey], pin: on || undefined, label: on ? s.name.textContent : undefined };
  send({ t: "chpin", id: s.cfgKey, pin: on, label: s.name.textContent, img });
  if (mix) renderMix(mix);
});
document.addEventListener("pointerdown", (e) => {
  if (chanFor && !chanPop.contains(e.target) && !chanFor.name.contains(e.target)) closeChan();
});

// Arrasto relativo e só pegando na capa: encostar no trilho não mexe em nada, então dá pra
// rolar os faders pro lado passando o dedo por cima deles.
const CAP_GRAB = 26; // px do centro da capa (ela tem 30 de altura) que ainda contam como "pegou"

function bindFader(s) {
  let startY = 0, startV = 0, lastSent = 0, pending = null, timer = 0;
  const travel = s.track.querySelector(".travel");
  const onCap = (y) => {
    const r = travel.getBoundingClientRect();
    return Math.abs(y - (r.top + (1 - s.v) * r.height)) <= CAP_GRAB;
  };
  // dedo na capa: o navegador não rola a fileira (fora dela, rola normal)
  s.track.addEventListener("touchstart", (e) => {
    if (e.touches.length === 1 && onCap(e.touches[0].clientY)) e.preventDefault();
  }, { passive: false });

  const flush = () => {
    timer = 0;
    if (pending == null) return;
    if (s.kind === "dc") send({ t: "dcuser", user: s.user, volume: Math.round(pending * 200) });
    else send({ t: s.kind === "tab" ? "tabvol" : "vol", id: s.id, v: pending });
    pending = null;
    lastSent = performance.now();
  };
  const queue = (v) => {
    pending = v;
    const wait = 40 - (performance.now() - lastSent);
    if (wait <= 0) flush();
    else if (!timer) timer = setTimeout(flush, wait);
  };
  s.queue = queue; // os faders do Clock mandam pelo mesmo caminho

  s.track.addEventListener("pointerdown", (e) => {
    if (s.kind === "ghost" || isLocked(s) || !onCap(e.clientY)) return;
    s.track.setPointerCapture(e.pointerId);
    s.dragging = true;
    s.el.classList.add("is-dragging");
    startY = e.clientY;
    startV = s.v;
    paintStrip(s);
  });
  s.track.addEventListener("pointermove", (e) => {
    if (!s.dragging) return;
    const h = s.track.querySelector(".travel").clientHeight || 1;
    const v = Math.min(1, Math.max(0, startV + (startY - e.clientY) / h));
    if (v === s.v) return;
    s.v = v;
    paintStrip(s);
    if (s.id === "master") setKnob(v);
    queue(v);
  });
  const end = () => {
    if (!s.dragging) return;
    s.dragging = false;
    s.holdUntil = performance.now() + 600;
    s.el.classList.remove("is-dragging");
    if (timer) { clearTimeout(timer); flush(); }
    paintStrip(s);
  };
  s.track.addEventListener("pointerup", end);
  s.track.addEventListener("pointercancel", end);

  s.track.addEventListener("keydown", (e) => {
    const step = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02, PageUp: .1, PageDown: -.1 }[e.key];
    if (step == null) return;
    e.preventDefault();
    s.v = Math.min(1, Math.max(0, s.v + step));
    s.holdUntil = performance.now() + 600;
    paintStrip(s);
    queue(s.v);
  });
}

// fileira que rola: esmaece a borda onde tem mais fader escondido
function edgeFade(el) {
  const paint = () => {
    el.classList.toggle("more-l", el.scrollLeft > 4);
    el.classList.toggle("more-r", el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  };
  el.addEventListener("scroll", paint, { passive: true });
  new ResizeObserver(paint).observe(el);
  new MutationObserver(paint).observe(el, { childList: true });
}
edgeFade($("apps"));
edgeFade($("mics"));

// ------------------------------------------------------------ knob do volume geral
const knob = { el: $("knob"), v: 0, dragging: false, holdUntil: 0 };
const DOTS = 21;
for (let i = 0; i < DOTS; i++) {
  const d = document.createElement("i");
  d.style.setProperty("--a", `${-135 + (270 * i) / (DOTS - 1)}deg`);
  d.style.setProperty("--r", "calc(var(--knob-r, 56px))");
  $("knob-ring").append(d);
}
new ResizeObserver(() => knob.el.style.setProperty("--knob-r", `${knob.el.clientWidth / 2 - 3}px`)).observe(knob.el);

function setKnob(v) {
  knob.v = v;
  knob.el.style.setProperty("--rot", `${-135 + 270 * v}deg`);
  const lit = Math.round(v * (DOTS - 1));
  [...$("knob-ring").children].forEach((d, i) => d.classList.toggle("is-on", v > 0.004 && i <= lit));
  $("knob-val").textContent = Math.round(v * 100);
  knob.el.setAttribute("aria-valuenow", Math.round(v * 100));
}
{
  let startY = 0, startV = 0, last = 0;
  const push = (v) => {
    setKnob(v);
    const m = strips.get("master");
    if (m) { m.v = v; m.holdUntil = performance.now() + 600; paintStrip(m); }
    if (performance.now() - last > 40) { send({ t: "vol", id: "master", v }); last = performance.now(); }
  };
  knob.el.addEventListener("pointerdown", (e) => {
    knob.el.setPointerCapture(e.pointerId);
    knob.dragging = true;
    knob.el.classList.add("is-dragging");
    startY = e.clientY;
    startV = knob.v;
  });
  knob.el.addEventListener("pointermove", (e) => {
    if (knob.dragging) push(Math.min(1, Math.max(0, startV + (startY - e.clientY) / 220)));
  });
  const end = () => {
    if (!knob.dragging) return;
    knob.dragging = false;
    knob.holdUntil = performance.now() + 600;
    knob.el.classList.remove("is-dragging");
    send({ t: "vol", id: "master", v: knob.v });
  };
  knob.el.addEventListener("pointerup", end);
  knob.el.addEventListener("pointercancel", end);
  knob.el.addEventListener("keydown", (e) => {
    const step = { ArrowUp: .02, ArrowRight: .02, ArrowDown: -.02, ArrowLeft: -.02 }[e.key];
    if (step == null) return;
    e.preventDefault();
    knob.holdUntil = performance.now() + 600;
    push(Math.min(1, Math.max(0, knob.v + step)));
  });
}

// ------------------------------------------------------------ escolher saída
const pop = $("route-pop");
let routeFor = null;

function chipAction(s, anchor) {
  if (!mix) return;
  if (s.kind === "tab") {
    if (routeFor?.s === s) return closePop();
    return openRoute(s, anchor);
  }
  if (s.kind === "mic") {
    const m = mix.mics?.find((x) => x.id === s.id);
    if (m && !m.default) { send({ t: "defaultmic", device: m.device }); toast(`Mic padrão\n${nm(m.id, m.short)}`); }
    return;
  }
  if (s.kind === "output") {
    const dev = mix.devices.find((d) => d.id === s.id);
    if (dev && !dev.default) {
      send({ t: "default", device: dev.device });
      toast(`Saída padrão\n${dev.short}`);
    }
    return;
  }
  if (routeFor?.s === s) return closePop();
  openRoute(s, anchor);
}

function openRoute(s, anchor) {
  routeFor = { s, anchor };
  const list = $("route-list");
  list.replaceChildren();
  const opts = [];
  if (s.kind === "tab") {
    const t = tabsState.tabs.find((x) => x.id === s.id);
    if (!t) return closePop();
    $("route-title").textContent = `Saída · ${nm(siteKey(t), siteName(t.host))}`;
    opts.push({ label: "Padrão do navegador", on: !t.sink, act: () => send({ t: "tabsink", id: t.id, device: null }) });
    for (const d of mix.devices) {
      opts.push({ label: nm(d.id, d.short), on: t.sink === d.name, act: () => { send({ t: "tabsink", id: t.id, device: d.name }); sinkHint(t); } });
    }
  } else if (s.kind === "app") {
    const ch = mix.channels.find((c) => c.id === s.id);
    if (!ch) return closePop();
    $("route-title").textContent = `Saída · ${nm(ch.id, ch.name)}`;
    opts.push({ label: "Padrão do Windows", on: !ch.output, act: () => send({ t: "route", id: s.id, device: null }) });
    for (const d of mix.devices) {
      opts.push({ label: nm(d.id, d.short), on: ch.output === d.device, act: () => send({ t: "route", id: s.id, device: d.device }) });
    }
  } else {
    $("route-title").textContent = "Saída padrão do Windows";
    for (const d of mix.devices) {
      opts.push({ label: nm(d.id, d.short), on: d.default, act: () => send({ t: "default", device: d.device }) });
    }
  }
  for (const o of opts) {
    const b = document.createElement("button");
    b.className = "opt";
    b.setAttribute("aria-pressed", String(o.on));
    b.innerHTML = `<i class="led"></i><span></span>`;
    b.querySelector("span").textContent = o.label;
    b.addEventListener("click", () => { o.act(); closePop(); });
    list.append(b);
  }
  placePop(pop, anchor);
}

// primeira vez num site: o Edge do notebook pede a permissão de microfone pra mostrar as saídas
function sinkHint(t) {
  if (t.sinkSt !== "ok") toast("Se o Edge pedir,\npermita o microfone");
}

function placePop(el, anchor) {
  el.hidden = false;
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`;
  el.style.top = `${Math.max(12, Math.min(innerHeight - h - 12, r.bottom + 8))}px`;
}

function closePop() {
  routeFor = null;
  pop.hidden = true;
}
document.addEventListener("pointerdown", (e) => {
  if (!pop.hidden && !pop.contains(e.target) && !e.target.closest(".chip")) closePop();
  if (!iconPop.hidden && !iconPop.contains(e.target) && !e.target.closest(".strip-icon")) closeIconPop();
});

// ------------------------------------------------------------ escolher ícone
const iconPop = $("icon-pop");
let iconFor = null;

function openIconPop(s) {
  if (iconFor === s) return closeIconPop();
  closePop();
  iconFor = s;
  $("icon-title").textContent = `Ícone · ${s.name.textContent}`;
  const grid = $("icon-pick");
  grid.replaceChildren();
  const opts = [];
  if (isFileIcon(s.iconSpec)) opts.push({ v: s.iconSpec, label: "Imagem própria", img: true });
  if (s.kind === "app" && s.id !== "system") opts.push({ v: "app", label: "Ícone do app", img: true });
  opts.push({ v: "none", label: "Sem ícone" });
  for (const n of ICONS) opts.push({ v: n, label: n });
  for (const o of opts) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("aria-label", o.label);
    b.setAttribute("aria-pressed", String(o.v === s.iconSpec));
    if (o.img) {
      const img = new Image();
      img.alt = "";
      img.src = o.v === s.iconSpec ? iconUrl(s) : `/icon/${encodeURIComponent(s.id)}?src=app`;
      img.onerror = () => { b.classList.remove("is-img"); b.innerHTML = icon("app-window"); };
      b.classList.add("is-img");
      b.append(img);
    } else if (o.v === "none") {
      b.innerHTML = `<i class="none-mark"></i>`;
    } else {
      b.innerHTML = icon(o.v);
    }
    b.addEventListener("click", () => {
      s.iconSpec = o.v;
      paintIcon(s);
      send({ t: "icon", id: s.id, icon: o.v });
      closeIconPop();
    });
    grid.append(b);
  }
  placePop(iconPop, s.iconBtn);
}

function closeIconPop() {
  iconFor = null;
  iconPop.hidden = true;
}

// ------------------------------------------------------------ medidores
// Pico (amplitude 0..1) -> posição no medidor em escala de dB (-60..0).
const toMeter = (p) => (p <= 0.001 ? 0 : Math.max(0, 1 + (20 * Math.log10(p)) / 60));
const SEGS = 32;

function setLevels(levels) {
  const mm = slots.get("mic")?.body.querySelector(".mic-meter");
  if (mm && levels[mm.dataset.id] != null) mm.style.setProperty("--l", toMeter(levels[mm.dataset.id]));
  for (const [id, p] of Object.entries(levels)) {
    const s = strips.get(id);
    if (s) { s.target = toMeter(p); s.lvlAt = performance.now(); }
  }
  wake();
}

let lastFrame = 0, frameId = 0;
// em silêncio e sem música andando o laço para (antes desenhava a cada quadro da tela, à toa); chegou som, volta
function wake() {
  if (frameId) return;
  lastFrame = performance.now();
  frameId = requestAnimationFrame(frame);
}
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, now - lastFrame) / 1000);
  let moving = !!media.playing;
  lastFrame = now;
  for (const s of strips.values()) {
    // aba: a extensão só manda enquanto tem som; sem notícia, o medidor cai
    if (s.kind === "tab" && now - (s.lvlAt || 0) > 400) s.target = 0;
    if (s.kind === "dc") s.target = s.speaking ? 0.62 + 0.22 * Math.sin(now / 83 + s.user.length) * Math.sin(now / 211) : 0;
    // sobe na hora, desce suave (balística de medidor)
    s.level = s.target > s.level ? s.target : Math.max(s.target, s.level - dt * 1.4);
    if (s.level >= s.peak) { s.peak = s.level; s.peakAt = now; }
    else if (now - s.peakAt > 1200) s.peak = Math.max(s.level, s.peak - dt * 0.6);
    // "ao vivo" enquanto tem som (segura um pouco pra não piscar entre as batidas)
    if (s.level > 0.05) s.liveAt = now;
    const live = now - (s.liveAt || -1e9) < 1200;
    if (live !== s.live) { s.live = live; s.el.classList.toggle("is-live", live); }
    if (live || s.target || s.level || s.peak) moving = true;
    const lit = Math.ceil(s.level * SEGS) / SEGS;
    if (lit !== s.litShown) { s.meter.style.setProperty("--l", lit); s.litShown = lit; }
    const hold = s.peak > 0.02 ? Math.ceil(s.peak * SEGS) / SEGS : 0;
    if (hold !== s.holdShown) {
      s.meter.style.setProperty("--h", hold);
      s.meter.style.setProperty("--ho", hold ? 1 : 0);
      s.holdShown = hold;
    }
  }
  tickTimeline();
  frameId = moving ? requestAnimationFrame(frame) : 0;
}

// ------------------------------------------------------------ tela (mídia)
const lcd = $("lcd");
let media = { active: false };
let mediaAt = performance.now();
let seeking = false;

const fmt = (t) => {
  t = Math.max(0, Math.floor(t));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};

function renderMedia(d) {
  const prevArt = media.art;
  const prevTitle = media.title;
  media = d;
  mediaAt = performance.now();
  wake();
  lcd.dataset.state = d.active ? (d.playing ? "playing" : "paused") : "idle";

  $("title").textContent = d.active ? (d.title || "Sem título") : "Nada tocando";
  $("artist").textContent = d.active ? d.artist : "Dê play no notebook";
  $("source").textContent = d.active ? `${d.source} · ${d.playing ? "Tocando" : "Pausado"}` : "Sem mídia";
  const playIcon = $("play-icon");
  playIcon.setAttribute("href", `${SPRITE}#i-${d.playing ? "pause" : "play"}`);
  playIcon.parentElement.classList.toggle("is-play", !d.playing);
  $("play").setAttribute("aria-label", d.playing ? "Pausar" : "Tocar");
  $("prev").disabled = !d.active || !d.can?.prev;
  $("next").disabled = !d.active || !d.can?.next;
  $("play").disabled = !d.active;
  $("timeline").classList.toggle("is-hidden", !d.duration);
  $("dur").textContent = fmt(d.duration || 0);
  const srcs = d.active ? d.sources || [] : [];
  const dots = $("np-dots");
  const dsig = `${srcs.join("|")}#${d.src}#${d.pinned}`;
  if (dots.dataset.sig !== dsig) {
    dots.dataset.sig = dsig;
    dots.hidden = srcs.length < 2;
    dots.classList.toggle("is-pinned", !!d.pinned);
    dots.replaceChildren(...srcs.map((n, i) => {
      const dot = document.createElement("i");
      dot.title = n;
      if (i === d.src) dot.className = "is-on";
      return dot;
    }));
  }

  if (d.art !== prevArt) paintArt();
  updateVideo();
  guMedia();
  autoPanel();
  if (slots.has("spotify") && d.title !== prevTitle) send({ t: "panel", app: "spotify" });
}

// capa da música; no modo vídeo, a miniatura 16:9 do próprio YouTube enquanto o vídeo carrega
let artShown = null;
function paintArt() {
  const url = lcd.classList.contains("has-video") ? `https://i.ytimg.com/vi/${video.id}/mqdefault.jpg` : media.art;
  if (url === artShown) return;
  artShown = url;
  const art = $("art");
  ambient(url);
  guArt();
  if (!url) { art.style.backgroundImage = ""; return; }
  const img = new Image();
  img.onload = () => { if (artShown === url) art.style.backgroundImage = `url("${url}")`; };
  img.src = url;
}

function currentPos() {
  if (!media.active) return 0;
  const run = media.playing ? (performance.now() - mediaAt) / 1000 : 0;
  return Math.min(media.duration || Infinity, media.position + run);
}

function tickTimeline() {
  if (!media.active || !media.duration || seeking) return;
  const pos = currentPos();
  // em passos de meio ponto da tela: a cada quadro ela andava 0,01 e a tela era refeita por isso
  $("bar").style.setProperty("--p", Math.round((pos / media.duration) * 2000) / 2000);
  const t = fmt(pos);
  // só quando muda: trocar o texto a cada quadro refazia o layout da página toda
  if ($("pos").textContent !== t) $("pos").textContent = t;
}

// Colorido (padrão) ou preto e branco: no A pela tecla dos controles, no B tocando na barra.
function toggleColor() {
  lcd.classList.toggle("is-color");
  store.set("mesa.mono", lcd.classList.contains("is-color") ? "" : "1");
}
if (store.get("mesa.mono") !== "1") lcd.classList.add("is-color");

// A: tocar na capa mostra os controles por cima (como o mini player do Spotify); somem sozinhos
let npT = 0;
function npShow(on = true) {
  clearTimeout(npT);
  deviceEl.classList.toggle("np-open", on);
  if (on) npT = setTimeout(() => deviceEl.classList.remove("np-open"), 4500);
}
// arrastar pro lado na tela: passa pro próximo app que está no controle de mídia do Windows
// (e fica nele até ele fechar); sem arrastar, o Windows decide, com 5 s de paciência
{
  let sw = null;
  lcd.addEventListener("pointerdown", (e) => {
    if (e.target.closest("#bar, .transport button, .np-mono")) return;
    sw = { x: e.clientX, y: e.clientY, id: e.pointerId, on: false };
  });
  lcd.addEventListener("pointermove", (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (!sw.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; }
      if (Math.abs(dx) < 12 || (media.sources || []).length < 2) return;
      sw.on = true;
      lcd.setPointerCapture(e.pointerId);
    }
    $("art").style.transform = `translate3d(${Math.sign(dx) * Math.min(Math.abs(dx) * 0.6, 90 + Math.abs(dx) * 0.15)}px, 0, 0)`;
    $("art").style.transition = "none";
  });
  const end = (e) => {
    if (!sw || e.pointerId !== sw.id) return;
    const g = sw; sw = null;
    if (!g.on) return;
    lcd.eatClick = true;
    setTimeout(() => (lcd.eatClick = false), 0);
    const art = $("art");
    art.style.removeProperty("transition");
    art.style.removeProperty("transform");
    const dx = e.clientX - g.x;
    if (Math.abs(dx) < 60 || e.type === "pointercancel") return;
    send({ t: "media", a: "pick", v: dx < 0 ? 1 : -1 });
    if (!calm.matches) {
      art.animate([{ transform: `translateX(${dx < 0 ? -28 : 28}px)`, opacity: 0.2 }, { transform: "none", opacity: 1 }],
        { duration: 380, easing: "cubic-bezier(.2, .8, .2, 1)" });
    }
  };
  lcd.addEventListener("pointerup", end);
  lcd.addEventListener("pointercancel", end);
}

lcd.addEventListener("click", (e) => {
  if (lcd.eatClick) return;
  if (e.target.closest("#bar")) return;
  if (e.target.closest(".transport button")) return npShow();
  if (deviceEl.dataset.layout === "e" && !deviceEl.dataset.deck) return npShow(!deviceEl.classList.contains("np-open"));
  toggleColor();
});
$("np-mono").addEventListener("click", toggleColor);

// Cor da capa (ou da miniatura do vídeo) pro fundo e pro brilho em volta, como o YouTube faz.
const ambCache = new Map();
function setAmb(c) { deviceEl.style.setProperty("--amb", c ? c.join(" ") : "38 38 40"); }
function ambient(url) {
  if (!url) return setAmb(null);
  colorOf(url).then((c) => { if (artShown === url) setAmb(c); });
}
// cor que mais aparece numa imagem (cor viva pesa mais que cinza), levada pra faixa [lo, hi] de brilho
function colorOf(url, lo = 70, hi = 185) {
  const key = `${url}|${lo}|${hi}`;
  if (ambCache.has(key)) return ambCache.get(key);
  const job = new Promise((done) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => {
    let c;
    try {
      const cv = document.createElement("canvas");
      cv.width = cv.height = 24;
      const x = cv.getContext("2d", { willReadFrequently: true });
      x.drawImage(img, 0, 0, 24, 24);
      const px = x.getImageData(0, 0, 24, 24).data;
      let r = 0, g = 0, b = 0, w = 0;
      for (let i = 0; i < px.length; i += 4) {
        const mx = Math.max(px[i], px[i + 1], px[i + 2]), mn = Math.min(px[i], px[i + 1], px[i + 2]);
        const k = 0.08 + ((mx - mn) / 255) ** 2 * (mx / 255) * 4; // cor viva pesa mais que cinza
        r += px[i] * k; g += px[i + 1] * k; b += px[i + 2] * k; w += k;
      }
      c = [r / w, g / w, b / w];
      const top = Math.max(...c), want = Math.min(hi, Math.max(lo, top)); // nem apagado nem estourado
      c = c.map((v) => Math.round((v * want) / (top || 1)));
    } catch { c = null; }
    done(c);
  };
  img.onerror = () => done(null);
  img.src = url;
  });
  ambCache.set(key, job);
  return job;
}

let toastTimer = 0;
function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.style.whiteSpace = "pre-line";
  t.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("is-on"), 1600);
}

$("play").addEventListener("click", () => {
  send({ t: "media", a: "toggle" });
  if (media.active) renderMedia({ ...media, position: currentPos(), playing: !media.playing });
});
$("next").addEventListener("click", () => send({ t: "media", a: "next" }));
$("prev").addEventListener("click", () => send({ t: "media", a: "prev" }));

const bar = $("bar");
const barRatio = (e) => {
  const r = bar.getBoundingClientRect();
  return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
};
bar.addEventListener("pointerdown", (e) => {
  if (!media.can?.seek || !media.duration) return;
  seeking = true;
  bar.setPointerCapture(e.pointerId);
  bar.style.setProperty("--p", barRatio(e));
});
bar.addEventListener("pointermove", (e) => {
  if (!seeking) return;
  const r = barRatio(e);
  bar.style.setProperty("--p", r);
  $("pos").textContent = fmt(r * media.duration);
});
bar.addEventListener("pointerup", (e) => {
  if (!seeking) return;
  seeking = false;
  const t = barRatio(e) * media.duration;
  send({ t: "media", a: "seek", v: t });
  renderMedia({ ...media, position: t });
});
bar.addEventListener("pointercancel", () => { seeking = false; });

// ------------------------------------------------------------ vídeo do YouTube
// A extensão do navegador conta qual vídeo está tocando e em que tempo; o tablet abre o
// mesmo vídeo, mudo, e vai corrigindo pra ficar junto do notebook.
let video = null;
let videoAt = 0;
const yt = { player: null, ready: false, id: null, live: null, blocked: null, lastSeek: 0, loading: false };
const videoEl = $("video");

function renderVideo(d) {
  video = d;
  videoAt = performance.now();
  updateVideo();
}

const norm = (t) => (t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
// só mostra se for o vídeo que está no painel de mídia (senão é outra aba/app tocando)
function videoMatches() {
  if (!video || video.id === yt.blocked) return false;
  if (!media.active) return video.playing;
  const a = norm(media.title), b = norm(video.title);
  return !!a && !!b && (a.includes(b) || b.includes(a));
}

const videoExpected = () =>
  video.t + (video.playing && !video.ad ? ((performance.now() - videoAt) / 1000) * video.rate : 0);

function updateVideo() {
  const on = videoMatches();
  lcd.classList.toggle("has-video", on);
  videoEl.classList.toggle("is-live", on && !video.ad && yt.live === video.id);
  $("video-badge").textContent = on && video.ad ? "Anúncio" : "";
  if (on && !video.ad) loadYT();
  paintArt();
  syncVideo();
}

function loadYT() {
  if (yt.loading) return;
  yt.loading = true;
  window.onYouTubeIframeAPIReady = () => {
    yt.player = new YT.Player("yt", {
      // sem o login do Google: senão o tablet conta como 2º aparelho e o YouTube pausa o notebook
      host: "https://www.youtube-nocookie.com",
      width: 480, height: 270,
      playerVars: {
        autoplay: 0, mute: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, iv_load_policy: 3,
        playsinline: 1, cc_load_policy: 0, cc_lang_pref: "zz", origin: location.origin,
      },
      events: {
        onReady: () => { yt.ready = true; yt.player.mute(); syncVideo(); },
        onStateChange: (e) => {
          // só mostra 4 s depois de começar: é quando o título e os botões do YouTube somem
          if (e.data === YT.PlayerState.PLAYING && yt.live !== yt.id && !yt.liveTimer) {
            const id = yt.id;
            yt.liveTimer = setTimeout(() => {
              yt.liveTimer = 0;
              if (yt.id === id) { yt.live = id; updateVideo(); }
            }, 4000);
          }
          // legenda automática não faz sentido na telinha
          if (e.data === YT.PlayerState.PLAYING) hideCaptions();
          syncVideo();
        },
        // 101/150: o dono do vídeo não deixa tocar fora do YouTube; fica a miniatura
        onError: () => { yt.blocked = yt.id; yt.live = null; updateVideo(); },
      },
    });
  };
  const sc = document.createElement("script");
  sc.src = "https://www.youtube.com/iframe_api";
  sc.onerror = () => { sc.remove(); yt.loading = false; }; // tablet sem internet: tenta de novo depois
  document.head.append(sc);
}

function hideCaptions() {
  const p = yt.player;
  try { p.setOption("captions", "track", {}); } catch { /* sem legenda */ }
  try { p.unloadModule("captions"); p.unloadModule("cc"); } catch { /* sem legenda */ }
}

function syncVideo() {
  const p = yt.player;
  if (!yt.ready || !p?.getPlayerState) return;
  const S = YT.PlayerState;
  const st = p.getPlayerState();
  const want = videoMatches() && !video.ad && clockEl.hidden && document.visibilityState === "visible"; // o Clock cobre o vídeo
  if (!want) {
    if (st === S.PLAYING || st === S.BUFFERING) p.pauseVideo();
    return;
  }
  const now = performance.now();
  const exp = videoExpected();
  if (yt.id !== video.id) {
    yt.id = video.id;
    yt.live = null;
    clearTimeout(yt.liveTimer); // a espera do vídeo anterior engolia o PLAYING deste
    yt.liveTimer = 0;
    yt.lastSeek = now;
    p.loadVideoById({ videoId: video.id, startSeconds: exp + (video.playing ? 0.4 : 0) });
    return;
  }
  if (Math.abs(p.getPlaybackRate() - video.rate) > 0.01) p.setPlaybackRate(video.rate);
  // pausado no notebook: toca até aparecer imagem e então para no ponto certo
  if (video.playing || yt.live !== yt.id) {
    if (st !== S.PLAYING && st !== S.BUFFERING) p.playVideo();
  } else if (st === S.PLAYING || st === S.BUFFERING) {
    p.pauseVideo();
  }
  if (st === S.BUFFERING || now - yt.lastSeek < 2500) return;
  const drift = p.getCurrentTime() - exp;
  if (Math.abs(drift) > (video.playing ? 0.5 : 0.2)) {
    p.seekTo(exp + (video.playing ? 0.3 : 0), true);
    yt.lastSeek = now;
  }
}
setInterval(syncVideo, 1000);

// o player tem 480×270 de verdade (o YouTube não gosta de player minúsculo) e é reduzido na tela
// escala do vídeo: no A/B ele cobre a janela inteira (corta o que sobra, centralizado, +18% pra esconder as bordas do YouTube)
new ResizeObserver(() => {
  const v = $("video"), art = $("art"), W = v.clientWidth, H = v.clientHeight;
  art.style.setProperty("--vs", W / 480);
  const s = Math.max(W / 480, H / 270) * 1.18;
  art.style.setProperty("--vsc", s);
  art.style.setProperty("--tx", `${(W - 480 * s) / 2}px`);
  art.style.setProperty("--ty", `${(H - 270 * s) / 2}px`);
}).observe($("video"));

// ------------------------------------------------------------ pads
const SLOTS = 18; // duas páginas de 3 × 3 (arrastar pra cima/baixo na área dos pads troca)
const ICONS = ["music", "video", "globe", "app-window", "folder", "monitor", "speaker", "headphones", "mic", "mic-off",
  "volume-2", "volume-x", "keyboard", "gamepad-2", "message-circle", "camera", "radio", "tv", "terminal",
  "lightbulb", "zap", "star", "house", "coffee", "moon", "sun", "bell", "lock", "play", "pause"];
const padsEl = $("pads");
const padsPage = document.querySelector(".page-pads");
let pads = [];
let editing = false;

const QUICK = 5; // quantos pads cabem na fileira do início

// fundo do pad: imagem enviada pelo tablet (/padimg/...), link da internet ou caminho no notebook
// ou um fundo pronto ("preset:grafite"), desenhado no CSS (styles.css, [data-bg])
const padPreset = (p) => (String(p.bg || "").startsWith("preset:") ? p.bg.slice(7) : null);
const padBg = (p) => (!p.bg || padPreset(p) ? null : /^(\/|https?:)/.test(p.bg) ? p.bg : `/padbg/${encodeURIComponent(p.id)}`);
const PRESETS = [
  ["grafite", "Grafite"], ["pontos", "Pontos"], ["grade", "Grade"], ["listras", "Listras"],
  ["ondas", "Ondas"], ["brilho", "Brilho"], ["marfim", "Marfim"], ["carbono", "Carbono"],
  ["vermelho", "Vermelho"], ["laranja", "Laranja"], ["ambar", "Âmbar"], ["verde", "Verde"],
  ["azul", "Azul"], ["roxo", "Roxo"], ["rosa", "Rosa"], ["ciano", "Ciano"],
];
// imagens prontas (web/pad-presets/, créditos no CREDITOS.txt de lá): o ícone some, como imagem minha
const BG_IMAGES = [
  ["youtube.png", "YouTube"], ["spotify.png", "Spotify"], ["discord.png", "Discord"], ["vscode.png", "VS Code"],
  ["obs.png", "OBS"], ["create.jpg", "Create (Minecraft)"], ["headset.jpg", "Fone"], ["notebook.jpg", "Notebook"],
].map(([f, label]) => [`/pad-presets/${f}`, label]);

function makePad(p, slot) {
  const b = document.createElement("button");
  b.className = "pad";
  b.dataset.slot = slot;
  if (p) {
    b.dataset.id = p.id;
    b.innerHTML = `<i class="led"></i>${icon(p.icon || "zap")}<span class="pad-label"></span>`;
    b.querySelector(".pad-label").textContent = p.label || "";
    b.setAttribute("aria-label", p.label || "Pad");
    const bg = padBg(p);
    const preset = padPreset(p);
    if (preset) {
      b.classList.add("has-preset");
      b.dataset.bg = preset;
    } else if (bg) {
      b.classList.add("has-bg");
      b.style.setProperty("--bg", `url("${bg}")`);
    }
  } else {
    b.classList.add("is-empty");
    b.innerHTML = icon("plus");
    b.setAttribute("aria-label", "Novo pad");
  }
  bindPad(b);
  return b;
}

function renderPads(list) {
  pads = list;
  padsEl.replaceChildren();
  for (let slot = 0; slot < SLOTS; slot++) padsEl.append(makePad(list.find((x) => x.slot === slot), slot));
  fitPads();
  const home = list.filter((p) => p.home).sort((a, b) => a.slot - b.slot).slice(0, QUICK);
  $("quick").replaceChildren(...home.map((p) => makePad(p, p.slot)));
  $("quick").dataset.count = home.length;
}

// A/B: pads quadrados; se sobra altura, aparecem mais fileiras (as vazias com "+" pra adicionar).
// O que não cabe vai pra outra página, como os bancos dos faders: arrastar pra cima traz a próxima.
let padPage = 0, padPer = 9;
function fitPads() {
  const on = deviceEl.dataset.layout === "e";
  const W = padsEl.clientWidth, H = padsEl.parentElement.clientHeight;
  const cell = (W - 16) / 3;
  // Luizin deitado: sempre 3×3 ocupando a altura toda (como no rascunho), o resto em outras páginas
  const fill = !!deviceEl.dataset.gu && landscape.matches;
  const rows = fill ? 3 : on && cell > 0 ? Math.max(3, Math.min(SLOTS / 3, Math.floor((H + 8) / (cell + 8)))) : SLOTS / 3;
  padsEl.style.setProperty("--rows", rows);
  padsEl.style.setProperty("--cell", on && !fill ? `${Math.floor(cell)}px` : "1fr");
  padPer = on ? rows * 3 : SLOTS;
  const pages = Math.ceil(SLOTS / padPer);
  padPage = Math.min(padPage, pages - 1);
  [...padsEl.children].forEach((b, i) => (b.hidden = on && (i < padPage * padPer || i >= (padPage + 1) * padPer)));
  paintPadPages(pages);
}
function paintPadPages(pages) {
  const box = $("pad-pages");
  box.hidden = pages < 2;
  if (box.children.length !== pages) {
    box.replaceChildren(...Array.from({ length: pages }, (_, i) => {
      const b = document.createElement("button");
      b.className = "pad-page";
      b.setAttribute("aria-label", `Pads, página ${i + 1}`);
      b.addEventListener("click", () => setPadPage(i));
      return b;
    }));
  }
  [...box.children].forEach((b, i) => b.setAttribute("aria-pressed", String(i === padPage)));
}
function setPadPage(n) {
  const pages = Math.ceil(SLOTS / padPer);
  n = Math.max(0, Math.min(pages - 1, n));
  if (n === padPage) {
    // já está na ponta: um tranco curto pra mostrar que não tem mais
    if (!calm.matches) padsEl.animate([{ transform: "none" }, { transform: `translateY(${n ? -10 : 10}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(.2, .8, .2, 1)" });
    return;
  }
  const dir = n > padPage ? 1 : -1;
  const go = () => { padPage = n; fitPads(); };
  if (calm.matches) return go();
  padsEl.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${-dir * 28}px)`, opacity: 0 }],
    { duration: 150, easing: "cubic-bezier(.4, 0, 1, 1)" }).finished.then(() => {
    go();
    padsEl.animate([{ transform: `translateY(${dir * 36}px)`, opacity: 0 }, { transform: "none", opacity: 1 }],
      { duration: 320, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }, go);
}
// arrastar pra cima/baixo na área dos pads (um dedo, sem ter levantado um pad)
let padSwiped = false;
{
  let sw = null;
  padsEl.addEventListener("pointerdown", (e) => { sw = { x: e.clientX, y: e.clientY, id: e.pointerId }; padSwiped = false; });
  padsEl.addEventListener("pointermove", (e) => {
    if (!sw || e.pointerId !== sw.id || padsEl.classList.contains("is-arranging")) return;
    const dx = e.clientX - sw.x, dy = e.clientY - sw.y;
    if (Math.abs(dy) < 48 || Math.abs(dy) < Math.abs(dx) * 1.4) return;
    sw = null;
    padSwiped = true;
    setPadPage(padPage + (dy < 0 ? 1 : -1));
  });
  const end = () => { sw = null; setTimeout(() => (padSwiped = false), 0); };
  padsEl.addEventListener("pointerup", end);
  padsEl.addEventListener("pointercancel", end);
}
new ResizeObserver(() => fitPads()).observe(padsEl.parentElement);

// Toque dispara. Segurar levanta o pad: arrastar e soltar em outro lugar troca os dois de posição;
// soltar sem arrastar abre o editor. (Na fileira do início, segurar só abre o editor.)
function bindPad(b) {
  let timer = 0, longed = false, start = null, lifted = false, target = null;
  const grid = () => b.closest("#pads");
  const clearTarget = () => { target?.classList.remove("is-target"); target = null; };
  const drop = () => {
    lifted = false;
    b.classList.remove("is-lifted");
    b.style.removeProperty("--dx");
    b.style.removeProperty("--dy");
    grid()?.classList.remove("is-arranging");
    clearTarget();
  };
  b.addEventListener("pointerdown", (e) => {
    longed = false;
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      longed = true;
      if (!grid() || !b.dataset.id) return holdPad(b);
      lifted = true;
      try { b.setPointerCapture(e.pointerId); } catch { /* dedo já saiu */ }
      b.classList.add("is-lifted");
      grid().classList.add("is-arranging");
      navigator.vibrate?.(12);
    }, 450);
  });
  b.addEventListener("pointermove", (e) => {
    if (!start) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!lifted) {
      if (Math.hypot(dx, dy) > 10) clearTimeout(timer); // mexeu antes de levantar: não é segurar
      return;
    }
    b.style.setProperty("--dx", `${dx}px`);
    b.style.setProperty("--dy", `${dy}px`);
    const over = document.elementsFromPoint(e.clientX, e.clientY)
      .find((el) => el !== b && el.classList?.contains("pad") && el.parentElement === grid());
    if (over !== target) { clearTarget(); target = over || null; target?.classList.add("is-target"); }
  });
  b.addEventListener("pointerup", (e) => {
    clearTimeout(timer);
    if (lifted) {
      const moved = start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 12;
      const to = target ? +target.dataset.slot : null;
      drop();
      if (moved && to != null) {
        send({ t: "padMove", from: +b.dataset.slot, to });
        toast("Pad movido");
      } else if (!moved) {
        holdPad(b);
      }
    }
    start = null;
  });
  b.addEventListener("pointerleave", () => { if (!lifted) clearTimeout(timer); });
  b.addEventListener("pointercancel", () => { clearTimeout(timer); if (lifted) drop(); start = null; });
  b.addEventListener("contextmenu", (e) => e.preventDefault());
  b.addEventListener("click", () => {
    if (longed || padSwiped) return;
    if (editing || !b.dataset.id) return openEditor(+b.dataset.slot);
    send({ t: "pad", id: b.dataset.id });
  });
}

// ------------------------------------------------------------ sugestões do pad (segurar)
// Mesmo critério do servidor (suggest.kind): o que o pad abre diz que sugestão ele tem.
function sgKind(p) {
  const t = String(p?.action?.target || "").toLowerCase(), proc = String(p?.process || "").toLowerCase();
  if (p?.action?.type !== "open") return null;
  if (t.includes("youtube.com") || t.includes("youtu.be")) return "youtube";
  if (t.startsWith("spotify:") || t.includes("open.spotify.com")) return "spotify";
  if (t.startsWith("curseforge://launch-game")) return "minecraft";
  if (proc === "code.exe" || t.endsWith("\\code.exe")) return "vscode";
  return null;
}
function holdPad(b) {
  const p = pads.find((x) => x.id === b.dataset.id);
  if (!p || editing || !sgKind(p)) return openEditor(+b.dataset.slot);
  openSuggest(p, b);
}

const sgEl = $("sg"), sgBody = $("sg-body");
let sgPad = null;
function openSuggest(p, from) {
  sgPad = p;
  sgEl.dataset.kind = sgKind(p);
  $("sg-title").textContent = p.label;
  $("sg-icon").innerHTML = icon(p.icon || "zap");
  sgBody.innerHTML = `<div class="sg-skel">${"<i></i>".repeat(6)}</div>`;
  sgEl.hidden = false;
  // cresce saindo do pad que eu segurei
  const r = sgEl.getBoundingClientRect(), f = from.getBoundingClientRect();
  sgEl.style.transformOrigin = `${f.left + f.width / 2 - r.left}px ${f.top + f.height / 2 - r.top}px`;
  if (!calm.matches) {
    sgEl.animate([{ opacity: 0, transform: "scale(.86)" }, { opacity: 1, transform: "none" }],
      { duration: 280, easing: "cubic-bezier(.2, .8, .2, 1)" });
  }
  send({ t: "suggest", id: p.id });
}
function closeSuggest() {
  if (sgEl.hidden) return;
  sgPad = null;
  if (calm.matches) { sgEl.hidden = true; return; }
  sgEl.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.94)" }],
    { duration: 170, easing: "cubic-bezier(.4, 0, 1, 1)" }).finished.then(() => { if (!sgPad) sgEl.hidden = true; }, () => {});
}
function renderSuggest(d) {
  if (!sgPad || d.id !== sgPad.id) return;
  const wide = d.kind === "youtube", list = d.kind === "vscode";
  const parts = [];
  for (const sec of d.sections || []) {
    if (!sec.items?.length) continue;
    const h = document.createElement("h3");
    h.className = "sg-sec silk";
    h.textContent = sec.title;
    const grid = document.createElement("div");
    grid.className = `sg-grid${wide ? " is-wide" : ""}${list ? " is-list" : ""}`;
    for (const it of sec.items) {
      const b = document.createElement("button");
      b.className = "sg-item";
      const art = it.img ? `<span class="sg-art" style="background-image:url('${esc(it.img)}')"></span>`
        : `<span class="sg-art is-icon">${icon(list ? "folder" : d.kind === "minecraft" ? "gamepad-2" : "music")}</span>`;
      b.innerHTML = `${art}<span class="sg-text"><span class="sg-name">${esc(it.title)}</span><span class="sg-sub">${esc(it.sub || "")}</span></span>`;
      b.addEventListener("click", () => {
        send({ t: "suggestGo", id: sgPad.id, item: { id: it.id, ctx: !!it.ctx } });
        b.classList.add("is-picked");
        toast(it.title);
        setTimeout(closeSuggest, 220);
      });
      grid.append(b);
    }
    parts.push(h, grid);
  }
  if (d.note) {
    const n = document.createElement("p");
    n.className = "sg-note";
    n.textContent = d.note;
    parts.push(n);
    if (d.relogin) {
      const b = document.createElement("button");
      b.className = "key key-lit";
      b.textContent = "Autorizar no notebook";
      b.addEventListener("click", () => { send({ t: "splogin" }); toast("Abrindo o Spotify\nno notebook"); });
      parts.push(b);
    }
  }
  sgBody.replaceChildren(...parts);
  sgBody.scrollTop = 0;
  if (!calm.matches) {
    sgBody.querySelectorAll(".sg-item").forEach((x, i) => x.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
      { duration: 260, delay: Math.min(i, 10) * 22, easing: "cubic-bezier(.2, .8, .2, 1)", fill: "backwards" }));
  }
}
$("sg-close").addEventListener("click", closeSuggest);
$("sg-open").addEventListener("click", () => { if (sgPad) send({ t: "pad", id: sgPad.id }); closeSuggest(); });
$("sg-edit").addEventListener("click", () => { const p = sgPad; closeSuggest(); if (p) openEditor(p.slot); });
document.addEventListener("pointerdown", (e) => { if (sgPad && !sgEl.contains(e.target) && !e.target.closest(".pad")) closeSuggest(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSuggest(); });

function padResult(r) {
  // o pad pode estar na grade e na fileira do início: acende os dois
  const all = document.querySelectorAll(`.pad[data-id="${CSS.escape(r.id)}"]`);
  if (!all.length) return;
  if (all.length > 1) all.forEach((x) => x !== all[0] && flashPad(x, r.ok));
  const b = all[0];
  const p = pads.find((x) => x.id === r.id);
  if (r.panel) showPanel(r.panel, r.id);
  if (r.ok) {
    b.classList.add("is-fired");
    setTimeout(() => b.classList.remove("is-fired"), 450);
    toast(p ? p.label : "OK");
  } else {
    b.classList.remove("is-error");
    void b.offsetWidth;
    b.classList.add("is-error");
    toast(`Não deu\n${r.error}`);
  }
}

function flashPad(b, ok) {
  if (ok) {
    b.classList.add("is-fired");
    setTimeout(() => b.classList.remove("is-fired"), 450);
  } else {
    b.classList.remove("is-error");
    void b.offsetWidth;
    b.classList.add("is-error");
  }
}

$("edit-toggle").addEventListener("click", (e) => {
  editing = !editing;
  e.currentTarget.setAttribute("aria-pressed", String(editing));
  padsPage.classList.toggle("is-editing", editing);
});

// ------------------------------------------------------------ editor de pad
const editor = $("editor");
const form = $("editor-form");
let draft = null;

function openEditor(slot) {
  const p = pads.find((x) => x.slot === slot);
  draft = p ? structuredClone(p) : { id: `p${Date.now().toString(36)}`, slot, label: "", icon: "zap", action: { type: "open" } };
  $("editor-title").textContent = p ? "Editar pad" : "Novo pad";
  $("editor-delete").hidden = !p;
  form.label.value = draft.label;
  form.target.value = draft.action.type === "open" ? draft.action.target || "" : "";
  form.keys.value = draft.action.type === "keys" ? draft.action.keys || "" : "";
  paintBgPreview();
  $("home-toggle").setAttribute("aria-pressed", String(!!draft.home));

  const grid = $("icon-grid");
  grid.replaceChildren();
  for (const name of ICONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML = icon(name);
    b.setAttribute("aria-label", name);
    b.setAttribute("aria-pressed", String(draft.icon === name));
    b.addEventListener("click", () => {
      draft.icon = name;
      grid.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    grid.append(b);
  }
  setActionType(draft.action.type);
  renderEditorDevices();
  editor.showModal();
}

function setActionType(type) {
  draft.action.type = type;
  editor.dataset.type = type;
  document.querySelectorAll("#action-seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.type === type)));
}
document.querySelectorAll("#action-seg button").forEach((b) => b.addEventListener("click", () => setActionType(b.dataset.type)));

function renderEditorDevices() {
  const list = $("editor-devices");
  list.replaceChildren();
  const want = (draft.action.device || "").toLowerCase();
  for (const d of mix?.devices || []) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "opt";
    const on = want && (d.device.toLowerCase() === want || d.name.toLowerCase().includes(want));
    b.setAttribute("aria-pressed", String(!!on));
    b.innerHTML = `<i class="led"></i><span></span>`;
    b.querySelector("span").textContent = d.short;
    b.addEventListener("click", () => {
      draft.action.device = d.device;
      list.querySelectorAll(".opt").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    list.append(b);
  }
}

editor.addEventListener("close", () => {
  if (editor.returnValue !== "save" || !draft) return;
  const type = draft.action.type;
  const action = { type };
  if (type === "open") action.target = form.target.value.trim();
  if (type === "keys") action.keys = form.keys.value.trim().toLowerCase();
  if (type === "output") action.device = draft.action.device;
  const missing = (type === "open" && !action.target) || (type === "keys" && !action.keys) || (type === "output" && !action.device);
  if (missing) { toast("Pad sem ação\nnão foi salvo"); return; }
  send({ t: "padSave", d: { ...draft, label: form.label.value.trim(), action } });
});

// ------------------------------------------------------------ fundo e "início" do pad
function paintBgPreview() {
  const bg = padBg(draft);
  const preset = padPreset(draft);
  $("bg-presets").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed",
    String(b.dataset.img ? b.dataset.img === draft.bg : b.dataset.bg ? b.dataset.bg === preset : !draft.bg)));
  $("bg-preview").dataset.bg = preset || "";
  $("bg-preview").style.backgroundImage = bg ? `url("${bg}")` : "";
  $("bg-preview").classList.toggle("is-set", !!bg);
  $("bg-clear").hidden = !bg && !preset;
}

$("home-toggle").addEventListener("click", (e) => {
  draft.home = !draft.home;
  e.currentTarget.setAttribute("aria-pressed", String(draft.home));
  const others = pads.filter((p) => p.home && p.id !== draft.id).length;
  if (draft.home && others >= QUICK) toast(`Só cabem ${QUICK}\nno início`);
});
$("bg-pick").addEventListener("click", () => $("bg-file").click());
// fundos prontos: um toque escolhe (o "Nenhum" volta pra tecla de borracha normal)
{
  const box = $("bg-presets");
  const add = (id, label) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bg-swatch";
    if (id) b.dataset.bg = id;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.addEventListener("click", () => {
      if (id) draft.bg = `preset:${id}`; else delete draft.bg;
      paintBgPreview();
    });
    box.append(b);
  };
  add(null, "Nenhum");
  for (const [id, label] of PRESETS) add(id, label);
  for (const [url, label] of BG_IMAGES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "bg-swatch is-img";
    b.dataset.img = url;
    b.style.backgroundImage = `url("${url}")`;
    b.setAttribute("aria-label", label);
    b.title = label;
    b.addEventListener("click", () => { draft.bg = url; paintBgPreview(); });
    box.append(b);
  }
}
$("bg-clear").addEventListener("click", () => { delete draft.bg; paintBgPreview(); });
$("bg-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    // reduz no próprio tablet (quadrado, 288 px, igual tecla de Stream Deck) antes de mandar
    const img = await createImageBitmap(file);
    const side = Math.min(img.width, img.height);
    const c = document.createElement("canvas");
    c.width = c.height = 288;
    c.getContext("2d").drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 288, 288);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.88));
    const res = await fetch("/pad-image", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: blob });
    if (!res.ok) throw new Error(res.status);
    draft.bg = (await res.json()).url;
    paintBgPreview();
  } catch {
    toast("Não deu pra\nusar essa imagem");
  }
});
$("editor-delete").addEventListener("click", () => {
  send({ t: "padDelete", id: draft.id });
  editor.close("delete");
});

// ------------------------------------------------------------ painel (layout E)
// O painel se divide em até 3 partes empilhadas: em cima o que está tocando (fila do YouTube ou do
// Spotify), no meio a call do Discord, embaixo o que eu abri (pad de app, nome de canal, Canais, Mic).
const panel = { pinned: null, padId: null, data: {}, timer: 0, keys: [] };
const panelEl = $("panel");
const slots = new Map(); // chave -> partes do painel (cabeçalho, corpo, rodapé)
let cur = null, pBody = null, pFoot = null; // a parte que está sendo desenhada agora
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const FETCHED = new Set(["youtube", "spotify", "discord"]); // dados que vêm do notebook a pedido

// O que está tocando: a extensão diz se tem vídeo do YouTube tocando, e a conta do Spotify diz se
// tem música (vale pro Spotify Web e pro Opera, que nem sempre aparece no controle de mídia do Windows).
let spnow = {};
function panelKeys() {
  const dc = panel.data.discord;
  const ytOn = videoMatches() || (!!video?.playing && !(media.active && media.playing && media.source === "Spotify"));
  const spOn = (media.active && media.source === "Spotify") || !!spnow.playing;
  const playing = ytOn ? "youtube" : spOn ? "spotify" : null;
  const call = dc?.status === "ok" && dc.channel ? "discord" : null;
  return [...new Set([playing, call, panel.pinned, panel.tab].filter(Boolean))].slice(0, 4);
}

function makeSlot(key) {
  const el = document.createElement("section");
  el.className = "pslot";
  el.dataset.key = key.split(":")[0];
  el.innerHTML = `<header class="panel-head"><button class="panel-fold" aria-expanded="true">
      <span class="panel-icon"></span><span class="panel-title"></span><span class="panel-mini" aria-hidden="true"></span>
      <svg class="fold-chev" aria-hidden="true"><use href="${SPRITE}#i-chevron-down"/></svg></button>
    <button class="key key-small" data-act="open" hidden aria-label="Abrir o app no notebook">${icon("external-link")}</button>
    <button class="key key-small" data-act="close" hidden aria-label="Fechar">${icon("x")}</button></header>
    <div class="panel-clip"><div class="panel-body"></div><footer class="panel-foot"></footer></div>`;
  const q = (sel) => el.querySelector(sel);
  const sl = { key, el, icon: q(".panel-icon"), title: q(".panel-title"), mini: q(".panel-mini"), fold: q(".panel-fold"),
    open: q('[data-act="open"]'), close: q('[data-act="close"]'), body: q(".panel-body"), foot: q(".panel-foot") };
  sl.close.addEventListener("click", unpin);
  sl.open.addEventListener("click", () => panel.padId && send({ t: "pad", id: panel.padId, force: true }));
  // toque no cabeçalho minimiza/abre a parte (fica lembrado neste tablet)
  sl.fold.addEventListener("click", () => setFolded(key, !folded.has(foldKey(key))));
  paintFold(sl);
  return sl;
}

// minimizar: só o cabeçalho fica; vale pelo tipo (youtube, discord, app:...) e fica salvo no tablet
const foldKey = (k) => (k.startsWith("app:") ? "app" : k);
const folded = new Set((() => { try { return JSON.parse(store.get("mesa.folded") || "[]"); } catch { return []; } })());
function paintFold(sl) {
  const on = folded.has(foldKey(sl.key));
  sl.el.classList.toggle("is-folded", on);
  sl.fold.setAttribute("aria-expanded", String(!on));
  sl.fold.setAttribute("aria-label", `${on ? "Abrir" : "Minimizar"} ${sl.title.textContent || ""}`);
}
function setFolded(k, on) {
  if (on) folded.add(foldKey(k)); else folded.delete(foldKey(k));
  store.set("mesa.folded", JSON.stringify([...folded]));
  for (const sl of slots.values()) paintFold(sl);
  panelEl.dataset.open = [...slots.values()].filter((x) => !x.el.classList.contains("is-folded")).length;
}

// Arruma as partes (entra/sai/ordem). Desenha só as que acabaram de aparecer, a não ser com `all`.
// Sem nada aberto o painel some e a coluna dele vai pros faders e pros pads.
function renderPanel(all = false) {
  const keys = panelKeys();
  const added = keys.filter((k) => !slots.has(k));
  panel.keys = keys;
  for (const [k, sl] of slots) {
    if (keys.includes(k)) continue;
    slots.delete(k);
    leave(sl.el);
  }
  const live = () => [...panelEl.children].filter((el) => !el.classList.contains("is-leaving"));
  keys.forEach((k, i) => {
    if (!slots.has(k)) slots.set(k, makeSlot(k));
    const el = slots.get(k).el;
    if (live()[i] !== el) panelEl.insertBefore(el, live()[i] || null);
  });
  panelEl.dataset.n = keys.length;
  panelEl.dataset.open = keys.filter((k) => !folded.has(foldKey(k))).length;
  deviceEl.classList.toggle("no-panel", keys.length === 0);
  for (const [k, sl] of slots) sl.el.classList.toggle("is-tab", k === panel.tab && k !== panel.pinned);
  if (deviceEl.dataset.drawer === "open" && !hasContent()) closeDrawer(true);
  for (const k of added) if (FETCHED.has(k)) send({ t: "panel", app: k });
  // fila do Spotify: a API não avisa quando muda, então pergunta de tempos em tempos
  // (devagar: o Spotify limita pedidos; a troca de música já pede na hora pelo spnow)
  if (keys.includes("spotify") && !panel.timer) panel.timer = setInterval(() => {
    if (document.visibilityState === "visible" && !folded.has("spotify")) send({ t: "panel", app: "spotify" });
  }, 30000);
  if (!keys.includes("spotify") && panel.timer) { clearInterval(panel.timer); panel.timer = 0; }
  for (const k of keys) if (all || added.includes(k)) renderSlot(k);
  paintRail();
}

function renderSlot(k) {
  const sl = slots.get(k);
  if (!sl) return;
  cur = sl; pBody = sl.body; pFoot = sl.foot;
  sl.mini.replaceChildren();
  if (k === "youtube") return renderYouTube(panel.data.youtube);
  if (k === "spotify") return renderSpotify(panel.data.spotify);
  if (k === "discord") return renderDiscord(panel.data.discord);
  if (k === "faders") return renderFaders();
  if (k === "mic") return renderMic();
  if (k.startsWith("app:")) return renderApp(k.slice(4));
}

// ---------- gaveta (deitado, A e B): uma barra lateral à direita com os ícones das partes (o que
// toca, call, o que eu abri) e, no A, as teclas do rodapé. Tocar ou arrastar pra esquerda abre a
// gaveta por cima do centro; pra direita (ou tocar no fundo) fecha. Saídas, microfone e faders são
// abas: abrem sozinhos na gaveta, sem virar mais uma parte. Em pé continua tudo como era.
const landscape = matchMedia("(orientation: landscape)");
const railEl = $("rail"), railParts = $("rail-parts");
const outEl = document.querySelector(".page-outputs");
const scrim = document.createElement("div");
scrim.className = "drawer-scrim";
deviceEl.append(scrim);
deviceEl.dataset.drawer = "closed";
panel.view = "parts";
const drawerOn = () => landscape.matches && deviceEl.dataset.layout === "e";
const isTabView = (v) => v === "outputs" || v === "mic" || v === "faders";
const hasContent = () => panel.view !== "parts" || panel.keys.some((k) => k !== panel.tab);
let drawerT = 0;

function dockState() {
  const open = deviceEl.dataset.drawer === "open";
  const v = drawerOn() && open ? panel.view : null;
  deviceEl.dataset.panel = panel.outputs ? "outputs" : "info";
  deviceEl.dataset.view = panel.view;
  $("dock-outputs").setAttribute("aria-pressed", String(drawerOn() ? v === "outputs" : !!panel.outputs));
  $("dock-faders").setAttribute("aria-pressed", String(drawerOn() ? v === "faders" : !panel.outputs && panel.pinned === "faders"));
  $("dock-mic").setAttribute("aria-pressed", String(drawerOn() ? v === "mic" : !panel.outputs && panel.pinned === "mic"));
  paintRail();
}

function setView(v) {
  panel.view = v;
  panel.outputs = v === "outputs";
  const tab = v === "mic" || v === "faders" ? v : null;
  if (tab !== panel.tab) { panel.tab = tab; renderPanel(); }
  if (tab && slots.has(tab)) renderSlot(tab);
  dockState();
}

function openDrawer(force = false) {
  if (!drawerOn() || (!force && !hasContent())) return;
  clearTimeout(drawerT);
  deviceEl.dataset.drawer = "open";
  dockState();
}
function closeDrawer(now = false) {
  clearTimeout(drawerT);
  const was = deviceEl.dataset.drawer === "open";
  deviceEl.dataset.drawer = "closed";
  dockState();
  if (!drawerOn()) return;
  // a aba (saídas/mic/faders) só sai depois que a gaveta terminou de fechar
  if (isTabView(panel.view)) {
    drawerT = setTimeout(() => { if (deviceEl.dataset.drawer !== "open") setView("parts"); }, now || !was || calm.matches ? 0 : 450);
  }
}
// tecla de aba: abre a gaveta nela; tocar de novo na aba aberta fecha
function tabKey(v) {
  if (deviceEl.dataset.drawer === "open" && panel.view === v) return closeDrawer();
  setView(v);
  openDrawer(true);
}

// abrir algo no painel (pad, nome de canal, teclas do rodapé); "outputs" troca o painel pelas saídas
function showPanel(key, padId = null) {
  if (drawerOn() && isTabView(key)) { setView(key); openDrawer(true); return; }
  if (key === "outputs") { panel.outputs = true; dockState(); return; }
  panel.outputs = false;
  const again = panel.pinned === key;
  panel.pinned = key;
  panel.padId = padId;
  dockState();
  if (again && slots.has(key)) slots.get(key).el.remove(), slots.delete(key); // redesenha do zero
  renderPanel();
  if (slots.has(key)) renderSlot(key); // já estava aberto como automático: atualiza o cabeçalho
  if (!drawerOn()) return;
  // pedido direto (nome do canal) abre; pad só acende o ícone na barra pra não cobrir os pads
  if (padId) pingRail(key);
  else { setView("parts"); openDrawer(); }
}

function unpin() {
  panel.pinned = null;
  panel.padId = null;
  dockState();
  renderPanel();
}

// o que está tocando mudou: pode aparecer/sumir a parte da fila
function autoPanel() { renderPanel(); }

function panelData(key, data) {
  panel.data[key] = data;
  renderPanel();
  if (slots.has(key)) renderSlot(key);
  if (key === "discord" && slots.has("mic")) renderSlot("mic");
  if (key === "discord" && mix) renderMix(mix);
  if (key === "discord") paintRail();
}

$("dock-faders").addEventListener("click", () => {
  if (drawerOn()) return tabKey("faders");
  panel.pinned === "faders" && !panel.outputs ? unpin() : showPanel("faders");
});
$("dock-mic").addEventListener("click", () => {
  if (drawerOn()) return tabKey("mic");
  panel.pinned === "mic" && !panel.outputs ? unpin() : showPanel("mic");
});
$("dock-outputs").addEventListener("click", () => {
  if (drawerOn()) return tabKey("outputs");
  if (panel.outputs) { panel.outputs = false; dockState(); } else showPanel("outputs");
});

// ícones das partes na barra (o mesmo ícone do cabeçalho de cada parte)
function paintRail() {
  if (!railParts) return;
  const on = deviceEl.dataset.drawer === "open" && panel.view === "parts";
  const keys = (panel.keys || []).filter((k) => k !== panel.tab);
  const old = new Map([...railParts.querySelectorAll("[data-key]")].map((b) => [b.dataset.key, b]));
  const next = keys.map((k) => {
    let b = old.get(k);
    if (!b) {
      b = document.createElement("button");
      b.className = "rail-part";
      b.dataset.key = k;
      b.addEventListener("click", () => {
        if (deviceEl.dataset.drawer === "open" && panel.view === "parts") return closeDrawer();
        setFolded(k, false);
        setView("parts");
        openDrawer();
        slots.get(k)?.el.scrollIntoView({ block: "nearest" });
      });
    }
    const sl = slots.get(k);
    const html = sl?.icon.innerHTML || icon("app-window");
    if (b.dataset.html !== html) { b.innerHTML = html; b.dataset.html = html; }
    b.setAttribute("aria-label", sl?.title.textContent || "Parte do painel");
    b.setAttribute("aria-pressed", String(on));
    const q = railCovers(k, old.get(`q:${k}`));
    if (!q) return b;
    let g = old.get(`g:${k}`);
    if (!g) {
      g = document.createElement("div");
      g.className = "rail-group";
      g.dataset.key = `g:${k}`;
    }
    g.dataset.svc = k;
    if (g.children[0] !== b || g.children[1] !== q || g.children.length !== 2) g.replaceChildren(b, q);
    return g;
  });
  const now = [...railParts.children];
  if (now.length !== next.length || now.some((el, i) => el !== next[i])) railParts.replaceChildren(...next);
  requestAnimationFrame(fitRail);
}

// Cada grupo mostra só as capas que cabem: o espaço da barra é dividido entre os grupos
// (quem tem pouca coisa cede o que sobra pros outros). A que toca é sempre a primeira.
const RAIL_ITEM = 54, RAIL_GROUP = 58; // capa 46 + 8 de espaço; moldura + ícone do grupo
function fitRail() {
  const groups = [...railParts.querySelectorAll(":scope > .rail-group")];
  if (!groups.length) return;
  const kids = [...railParts.children];
  let free = railParts.clientHeight - 12 - 8 * (kids.length - 1);
  for (const el of kids) free -= el.classList.contains("rail-group") ? RAIL_GROUP : el.offsetHeight;
  const need = groups.map((g) => g.querySelectorAll(".rail-cover:not(.is-out)").length);
  const got = need.map((n) => Math.min(n, 1));
  let left = Math.floor(free / RAIL_ITEM) - got.reduce((a, b) => a + b, 0);
  while (left > 0) {
    const open = got.map((n, i) => (n < need[i] ? i : -1)).filter((i) => i >= 0);
    if (!open.length) break;
    const share = Math.max(1, Math.floor(left / open.length));
    for (const i of open) {
      const add = Math.min(share, need[i] - got[i], left);
      got[i] += add;
      left -= add;
      if (!left) break;
    }
  }
  groups.forEach((g, i) => g.querySelectorAll(".rail-cover:not(.is-out)").forEach((c, j) => { c.hidden = j >= got[i]; }));
}
new ResizeObserver(() => fitRail()).observe(railParts);

// fila na barra: capinhas da que toca e das próximas; tocar numa capa toca ela
panel.rail = {};
function railQueue(key, items) {
  panel.rail[key] = items.slice(0, 40);
  paintRail();
}
function railCovers(k, el) {
  const dc = panel.data.discord;
  const items = k === "discord"
    ? (dc?.status === "ok" && dc.channel ? dc.members : []).map((m) => ({
      key: m.id, title: m.name, img: m.avatar, current: !!m.speaking && !m.mute, av: true,
      pick: () => { setView("parts"); openDrawer(); slots.get("discord")?.el.scrollIntoView({ block: "nearest" }); },
    }))
    : panel.rail[k];
  if (!items?.length || (k !== "spotify" && k !== "youtube" && k !== "discord")) return null;
  const sig = items.map((i) => `${i.key}${i.current ? "*" : ""}`).join("|");
  if (el && el.dataset.sig === sig) return el;
  if (el?.isConnected && !calm.matches && k !== "discord") {
    el.dataset.sig = sig;
    slideRail(el, items);
    return el;
  }
  el = document.createElement("div");
  el.className = "rail-q";
  el.dataset.key = `q:${k}`;
  el.dataset.sig = sig;
  fillRail(el, items, new Map());
  return el;
}

// uma capa da fila (o botão guarda o item, então dá pra reaproveitar quando a fila muda)
function railCover(it, b) {
  if (!b) {
    b = document.createElement("button");
    b.addEventListener("click", () => {
      const x = b._it;
      if (x.av) return x.pick();
      if (x.current || !x.pick) return;
      x.pick();
      b.classList.add("is-picked");
    });
  }
  b._it = it;
  b.dataset.k = it.key;
  b.className = `rail-cover${it.av ? " is-av" : ""}`;
  b.setAttribute("aria-current", String(!!it.current));
  b.setAttribute("aria-label", it.av ? it.title : it.current ? `Tocando: ${it.title}` : `Tocar ${it.title}`);
  if (it.av && !it.img) b.textContent = (it.title[0] || "?").toUpperCase();
  const bg = it.img ? `url("${it.img.replace(/"/g, "%22")}")` : "";
  if (b.style.backgroundImage !== bg) b.style.backgroundImage = bg;
  return b;
}
function fillRail(el, items, byKey) {
  el.replaceChildren(...items.map((it) => railCover(it, byKey.get(it.key))));
}

// Música trocou: 1) o anel desliza da que tocava até a nova; 2) a lista inteira sobe até a nova
// ficar em primeiro (as de cima saem por cima, as novas entram por baixo).
function slideRail(el, items) {
  const token = (el._t = (el._t || 0) + 1);
  el.querySelectorAll(".rail-ring, .rail-cover.is-out").forEach((x) => x.remove());
  const btns = [...el.querySelectorAll(".rail-cover")];
  const byKey = new Map(btns.map((b) => [b.dataset.k, b]));
  const curKey = (items.find((i) => i.current) || items[0])?.key;
  const from = btns.find((b) => b.getAttribute("aria-current") === "true");
  const to = byKey.get(curKey);
  const ease = "cubic-bezier(.2, .8, .2, 1)";

  const slideList = () => {
    if (el._t !== token) return;
    const tops = new Map(btns.filter((b) => !b.hidden).map((b) => [b, b.offsetTop]));
    const keep = new Set(items.map((i) => i.key));
    const out = btns.filter((b) => !keep.has(b.dataset.k) && tops.has(b));
    fillRail(el, items, byKey);
    fitRail();
    let shift = 0;
    for (const b of el.querySelectorAll(".rail-cover")) {
      if (b.hidden) continue;
      if (tops.has(b)) {
        const dy = tops.get(b) - b.offsetTop;
        if (!shift) shift = dy;
        if (dy) b.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 520, easing: ease });
      } else {
        b.animate([{ transform: "translateY(28px)", opacity: 0 }, { transform: "none", opacity: 1 }],
          { duration: 520, delay: 140, easing: ease, fill: "backwards" });
      }
    }
    // as que saíram sobem junto e somem por cima
    for (const b of out) {
      b.classList.add("is-out");
      b.style.top = `${tops.get(b)}px`;
      el.append(b);
      b.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${shift || -54}px)`, opacity: 0 }],
        { duration: 520, easing: ease, fill: "forwards" }).finished.then(() => b.remove(), () => b.remove());
    }
  };

  if (from && to && from !== to && !to.hidden) {
    const ring = document.createElement("i");
    ring.className = "rail-ring";
    el.append(ring);
    from.setAttribute("aria-current", "false");
    ring.animate([{ transform: `translateY(${from.offsetTop}px)` }, { transform: `translateY(${to.offsetTop}px)` }],
      { duration: 340, easing: ease, fill: "forwards" }).finished.then(() => {
      if (el._t !== token) return;
      to.setAttribute("aria-current", "true");
      ring.remove();
      slideList();
    }, () => {});
  } else slideList();
}
function pingRail(key) {
  const b = railParts?.querySelector(`[data-key="${CSS.escape(key)}"]`);
  if (!b) return;
  b.classList.remove("is-new");
  void b.offsetWidth;
  b.classList.add("is-new");
  setTimeout(() => b.classList.remove("is-new"), 3400);
}

// No A deitado, as teclas do rodapé (e a marca) mudam pra barra lateral; em pé e no B voltam.
const dockEl = document.querySelector(".dock");
const dockOrder = [...dockEl.children];
const brandEl = document.querySelector(".brand");
const brandHome = [brandEl.parentElement, brandEl.nextElementSibling];
function placeDock() {
  if (drawerOn() && !deviceEl.dataset.deck) {
    if ($("dock-outputs").parentElement === $("rail-tabs")) return;
    $("rail-tabs").append($("dock-outputs"), $("dock-mic"), $("dock-faders"), $("dock-layout"), $("dock-trava"), $("dock-som"));
    $("rail-sys").append(...dockOrder.filter((b) => b.id === "dock-update" || b.dataset.system));
    railEl.append(brandEl);
  } else if ($("dock-outputs").parentElement !== dockEl) {
    dockEl.append(...dockOrder);
    brandHome[0].insertBefore(brandEl, brandHome[1]);
  }
}

scrim.addEventListener("click", () => closeDrawer());

// menu de 3 barras na barra lateral (A deitado): saídas, mic, faders e bloquear/reiniciar/desligar
const railMenu = $("rail-menu"), railPop = $("rail-pop");
function menuOpen(on) {
  railPop.hidden = !on;
  railMenu.setAttribute("aria-expanded", String(on));
}
railMenu.addEventListener("click", () => menuOpen(railPop.hidden));
// abas fecham o menu (a gaveta abre); as teclas do PC ficam (segurar pra confirmar)
railPop.addEventListener("click", (e) => { if (e.target.closest("#dock-outputs, #dock-mic, #dock-faders, #dock-layout, #dock-trava, #dock-som")) menuOpen(false); });
document.addEventListener("pointerdown", (e) => {
  if (!railPop.hidden && !railPop.contains(e.target) && !railMenu.contains(e.target)) menuOpen(false);
});
landscape.addEventListener("change", () => {
  clearTimeout(drawerT);
  deviceEl.dataset.drawer = "closed";
  menuOpen(false);
  setView(panel.outputs && !landscape.matches ? "outputs" : "parts");
  placeDock();
});

// arrastar: da barra pra esquerda abre; na gaveta aberta, pra direita fecha. A gaveta segue o dedo.
{
  const SPAN = 220; // px de arrasto pra abrir de vez
  let d = null, eatClick = false;
  const target = () => (panel.view === "outputs" ? outEl : panelEl);
  const paint = (p) => {
    const t = target();
    t.style.transform = `translateX(${(1 - p) * 48}px)`;
    t.style.opacity = String(p);
    scrim.style.opacity = String(p);
  };
  const down = (e) => {
    if (!drawerOn() || e.target.closest("input, .hslider")) return;
    const open = deviceEl.dataset.drawer === "open";
    if (!open && !hasContent()) return;
    d = { x: e.clientX, y: e.clientY, id: e.pointerId, el: e.currentTarget, on: false, open, v: 0, px: e.clientX, pt: e.timeStamp, p: open ? 1 : 0 };
  };
  const move = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { d = null; return; } // é rolagem da lista
      if (Math.abs(dx) < 10 || (d.open ? dx < 0 : dx > 0)) return;
      d.on = true;
      d.el.setPointerCapture(e.pointerId);
      clearTimeout(drawerT);
      deviceEl.classList.add("is-dragging");
      deviceEl.dataset.drawer = "open";
    }
    let p = d.open ? 1 - dx / SPAN : -dx / SPAN;
    if (p > 1) p = 1 + (1 - 1 / (1 + (p - 1) * 0.6)) * 0.08; // passou do aberto: resiste
    d.p = Math.max(0, p);
    paint(d.p);
    const dt = e.timeStamp - d.pt;
    if (dt > 0) d.v = 0.7 * ((e.clientX - d.px) / dt) + 0.3 * d.v;
    d.px = e.clientX; d.pt = e.timeStamp;
  };
  const end = (e) => {
    if (!d || e.pointerId !== d.id) return;
    const g = d; d = null;
    if (!g.on) return;
    eatClick = true;
    setTimeout(() => (eatClick = false), 0);
    deviceEl.classList.remove("is-dragging");
    for (const t of [panelEl, outEl, scrim]) t.style.removeProperty("transform"), t.style.removeProperty("opacity");
    // decide pelo lugar onde a gaveta ia parar com o embalo do dedo
    const projected = g.p - (g.v * 180) / SPAN;
    if (projected > 0.5) openDrawer(true); else closeDrawer();
  };
  for (const el of [railEl, panelEl, outEl]) {
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("click", (e) => { if (eatClick) { eatClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
  }
}

renderPanel();

// parte do painel saindo: encolhe e some, depois sai do DOM
function leave(el) {
  el.classList.add("is-leaving");
  const done = () => el.remove();
  if (calm.matches || !el.animate) return done();
  el.animate([{ opacity: 1, flexGrow: getComputedStyle(el).flexGrow }, { opacity: 0, flexGrow: 0, flexBasis: "0px", minHeight: "0px" }],
    { duration: 220, easing: "cubic-bezier(.4, 0, 1, 1)" }).finished.then(done, done);
}

function head(kicker, title, iconHtml) {
  cur.title.textContent = title;
  cur.icon.innerHTML = iconHtml || "";
  cur.close.hidden = cur.key !== panel.pinned;
  cur.open.hidden = !panel.padId || cur.key !== panel.pinned;
  paintFold(cur);
  paintRail();
}

function note(html) {
  pBody.innerHTML = `<div class="panel-note">${html}</div>`;
  pFoot.replaceChildren();
}

// a faixa atual vai pro meio da lista só quando muda (senão a lista pula enquanto eu rolo)
function centerCurrent(body, sig) {
  if (body.dataset.cur === sig) return;
  body.dataset.cur = sig;
  const it = body.querySelector('[aria-current="true"]');
  if (it) body.scrollTo({ top: it.offsetTop - body.clientHeight / 2 + it.offsetHeight / 2, behavior: calm.matches ? "auto" : "smooth" });
}

// lista de faixas/vídeos: capa, título, subtítulo; a atual com o LED aceso
function trackList(items, onPick, wide = false) {
  const ul = document.createElement("ol");
  ul.className = `tracks${wide ? " is-wide" : ""}`;
  for (const it of items) {
    const li = document.createElement("li");
    const b = document.createElement("button");
    b.className = "track";
    b.setAttribute("aria-current", it.current ? "true" : "false");
    b.innerHTML = `<span class="track-art"${it.img ? ` style="background-image:url('${esc(it.img)}')"` : ""}></span>
      <span class="track-text"><span class="track-title">${esc(it.title)}</span><span class="track-sub">${esc(it.sub)}</span></span>
      <i class="led"></i>`;
    b.addEventListener("click", () => { onPick(it); b.classList.add("is-picked"); });
    li.append(b);
    ul.append(li);
  }
  return ul;
}

function section(title, count) {
  const h = document.createElement("h3");
  h.className = "panel-sec silk";
  h.innerHTML = `<span>${esc(title)}</span>${count != null ? `<b>${count}</b>` : ""}`;
  return h;
}

function renderYouTube(q) {
  head("YouTube", q?.kind === "playlist" ? q.title : q?.kind === "queue" ? "Fila" : "A seguir", icon("youtube"));
  pFoot.replaceChildren();
  const cur = q?.items?.findIndex((i) => i.current) ?? -1;
  railQueue("youtube", (q?.items || []).slice(Math.max(0, cur)).map((i) => ({
    key: i.id, title: i.title, current: i.current, img: `https://i.ytimg.com/vi/${i.id}/mqdefault.jpg`,
    pick: () => send({ t: "ytplay", id: i.id }),
  })));
  if (!q || !q.items?.length) return note("Nada na fila. Abra um vídeo ou uma playlist no YouTube do notebook (com a extensão da Mesa instalada).");
  const list = trackList(q.items.map((i) => ({ ...i, img: `https://i.ytimg.com/vi/${i.id}/mqdefault.jpg` })),
    (it) => send({ t: "ytplay", id: it.id }), true);
  pBody.replaceChildren(list);
  centerCurrent(pBody, `yt|${q.items.find((i) => i.current)?.id}`);
}

// tocar uma da fila sem derrubar a playlist: se ela é da playlist que toca, toca dentro dela;
// senão pula até ela (como apertar "próxima" n vezes). Faixa solta (uris) faz o Spotify parar.
function spQueuePick(d, it, idx) {
  if (d.context?.uri && d.context.items?.some((x) => x.uri === it.uri)) send({ t: "spplay", uri: it.uri, context: d.context.uri });
  else send({ t: "spskip", n: idx + 1 });
}

function renderSpotify(d) {
  head("Spotify", d?.context?.name || (d?.now ? "Fila" : "Spotify"), icon("spotify"));
  pFoot.replaceChildren();
  // na barra: a que toca agora e as próximas (a fila do Spotify já inclui o resto da playlist)
  railQueue("spotify", d?.status === "ok" ? [
    ...(d.now ? [{ ...d.now, current: true }] : []),
    ...(d.queue || []).map((i, n) => ({ ...i, pick: () => spQueuePick(d, i, n) })),
  ].map((i) => ({ key: i.uri, title: i.title, img: i.img, current: i.current, pick: i.pick })) : []);
  if (!d) return note("Carregando…");
  if (d.status === "setup") return note(`Falta ligar o Spotify na Mesa.<br>No notebook, siga o passo a passo <b>Spotify</b> do arquivo <code>PROMPT.md</code> (5 min).`);
  if (d.status === "login") {
    note(`Falta autorizar a Mesa na sua conta do Spotify.`);
    const b = document.createElement("button");
    b.className = "key key-lit panel-cta";
    b.textContent = "Autorizar no notebook";
    b.addEventListener("click", () => { send({ t: "splogin" }); toast("Abrindo o Spotify\nno notebook"); });
    pBody.append(b);
    return;
  }
  if (d.status === "error") return note(esc(d.error));
  const nowUri = d.now?.uri;
  const parts = [];
  if (d.context?.items?.length) {
    parts.push(trackList(d.context.items.map((i) => ({ ...i, current: i.uri === nowUri })),
      (it) => send({ t: "spplay", uri: it.uri, context: d.context.uri })));
  }
  if (d.queue?.length) {
    parts.push(section("A seguir"));
    parts.push(trackList(d.queue, (it) => spQueuePick(d, it, d.queue.indexOf(it))));
  }
  if (!parts.length) return note(d.now ? "Sem fila agora." : "Nada tocando no Spotify.");
  pBody.replaceChildren(...parts);
  centerCurrent(pBody, `sp|${nowUri}`);
}

// slider horizontal de volume (0–max), mandando no máximo a cada 80 ms
function hslider(value, max, onChange, label) {
  const wrap = document.createElement("label");
  wrap.className = "hslider";
  wrap.innerHTML = `<input type="range" min="0" max="${max}" step="1" value="${value}" aria-label="${esc(label)}"><output>${value}%</output>`;
  const input = wrap.querySelector("input"), out = wrap.querySelector("output");
  const paint = () => wrap.style.setProperty("--p", input.value / max);
  let holdT = 0;
  input.addEventListener("pointerdown", () => { clearTimeout(holdT); wrap.dataset.drag = "1"; });
  const release = () => { clearTimeout(holdT); holdT = setTimeout(() => delete wrap.dataset.drag, 700); };
  input.addEventListener("pointerup", release);
  input.addEventListener("pointercancel", release);
  let last = 0, t = 0;
  input.addEventListener("input", () => {
    paint();
    out.textContent = `${input.value}%`;
    clearTimeout(t);
    const go = () => { last = performance.now(); onChange(+input.value); };
    if (performance.now() - last > 80) go(); else t = setTimeout(go, 80);
  });
  paint();
  return wrap;
}

function renderDiscord(d) {
  const st = d?.status;
  if (st !== "ok") pFoot.replaceChildren();
  if (st !== "ok") {
    head("Discord", "Discord", icon("message-circle"));
    if (st === "setup") return note(`Falta ligar o Discord na Mesa.<br>No notebook, siga o passo a passo <b>Discord</b> do arquivo <code>PROMPT.md</code> (5 min).`);
    if (st === "off" || !st) return note("Abra o Discord no notebook.");
    if (d.waiting) return note("Aprove a Mesa na janela que abriu no Discord do notebook.");
    note(`Falta autorizar a Mesa no seu Discord.${d.error ? `<br><small>${esc(d.error)}</small>` : ""}`);
    const b = document.createElement("button");
    b.className = "key key-lit panel-cta";
    b.textContent = "Conectar";
    b.addEventListener("click", () => send({ t: "dcauth" }));
    pBody.append(b);
    return;
  }
  if (d.channel) {
    head("Discord", d.channel.name, icon("users"));
    renderCall(d);
  } else {
    head("Discord", "Mensagens", icon("message-circle"));
    if (!d.notes?.length) note("Nenhuma mensagem nova desde que a Mesa ligou. Menções e DMs aparecem aqui.");
    else {
      const ul = document.createElement("ul");
      ul.className = "notes";
      for (const n of d.notes) {
        const li = document.createElement("li");
        li.className = "note-item";
        li.innerHTML = `<span class="avatar"${n.icon ? ` style="background-image:url('${esc(n.icon)}')"` : ""}></span>
          <span class="track-text"><span class="track-title">${esc(n.title)}</span><span class="note-body">${esc(n.body)}</span></span>
          <time>${ago(n.at)}</time>`;
        ul.append(li);
      }
      pBody.replaceChildren(ul);
    }
  }
  discordFoot(d);
}

// meu microfone e meu fone, sempre embaixo (só refaz quando muda: a call manda atualização toda hora)
function discordFoot(d) {
  const sig = `dc|${!!d.me?.mute}|${!!d.me?.deaf}`;
  if (pFoot.dataset.sig === sig && pFoot.isConnected && pFoot.children.length) return;
  pFoot.dataset.sig = sig;
  const mic = document.createElement("button");
  mic.className = "key panel-self";
  mic.setAttribute("aria-pressed", String(!!d.me?.mute));
  mic.innerHTML = `${icon(d.me?.mute ? "mic-off" : "mic")}<span>${d.me?.mute ? "Mic mudo" : "Mic"}</span>`;
  mic.addEventListener("click", () => send({ t: "dcself", mute: !d.me?.mute }));
  const deaf = document.createElement("button");
  deaf.className = "key panel-self";
  deaf.setAttribute("aria-pressed", String(!!d.me?.deaf));
  deaf.innerHTML = `${icon(d.me?.deaf ? "headphone-off" : "headphones")}<span>${d.me?.deaf ? "Ensurdecido" : "Áudio"}</span>`;
  deaf.addEventListener("click", () => send({ t: "dcself", deaf: !d.me?.deaf }));
  pFoot.replaceChildren(mic, deaf);
}

// Call: as fotos de quem está na call, com anel pulsando em quem fala. O DOM fica montado e só
// as classes mudam (falar/parar chega várias vezes por segundo; refazer tudo reiniciaria a animação).
const call = { el: null, sig: "", people: new Map(), sel: null };

function renderCall(d) {
  const sig = `${d.channel.id}|${d.members.map((m) => m.id).join(",")}`;
  if (!call.el || call.sig !== sig || !pBody.contains(call.el)) {
    call.sig = sig;
    call.people.clear();
    call.el = document.createElement("div");
    call.el.className = "call";
    const stage = document.createElement("div");
    stage.className = "call-stage";
    stage.dataset.n = Math.min(d.members.length, 9);
    for (const m of d.members) {
      const b = document.createElement("button");
      b.className = "caller";
      b.innerHTML = `<span class="caller-av"><i class="caller-ring"></i><span class="avatar"></span><span class="caller-badge"></span></span><span class="caller-name"></span>`;
      b.addEventListener("click", () => {
        call.sel = call.sel === m.id ? null : m.id;
        renderSlot("discord");
      });
      stage.append(b);
      call.people.set(m.id, b);
    }
    const detail = document.createElement("div");
    detail.className = "call-detail";
    call.el.append(stage, detail);
    pBody.replaceChildren(call.el);
  }
  for (const m of d.members) {
    const b = call.people.get(m.id);
    b.classList.toggle("is-speaking", !!m.speaking && !m.mute);
    b.classList.toggle("is-muted", !!m.mute);
    b.classList.toggle("is-off", !!(m.self_mute || m.self_deaf));
    b.setAttribute("aria-pressed", String(call.sel === m.id));
    b.setAttribute("aria-label", `${m.name}${m.speaking ? ", falando" : ""}`);
    const av = b.querySelector(".avatar");
    const bg = m.avatar ? `url("${m.avatar}")` : "";
    if (av.style.backgroundImage !== bg) av.style.backgroundImage = bg;
    av.textContent = m.avatar ? "" : (m.name[0] || "?").toUpperCase();
    b.querySelector(".caller-name").textContent = m.name;
    const badge = m.self_deaf ? "headphone-off" : m.self_mute ? "mic-off" : m.mute ? "volume-x" : "";
    const bEl = b.querySelector(".caller-badge");
    if (bEl.dataset.icon !== badge) { bEl.dataset.icon = badge; bEl.innerHTML = badge ? icon(badge) : ""; }
  }
  cur.mini.replaceChildren(...d.members.slice(0, 6).map((m) => {
    const i = document.createElement("i");
    i.className = `mini-av${m.speaking && !m.mute ? " is-speaking" : ""}`;
    if (m.avatar) i.style.backgroundImage = `url("${m.avatar}")`;
    return i;
  }));
  // quem eu toquei: volume e mute só pra mim
  const detail = call.el.querySelector(".call-detail");
  const m = d.members.find((x) => x.id === call.sel);
  if (!m) { detail.replaceChildren(); return; }
  const dsig = `${m.id}|${m.volume}|${m.mute}`;
  if (detail.dataset.sig === dsig || detail.querySelector(".hslider[data-drag]")) return;
  detail.dataset.sig = dsig;
  const name = document.createElement("span");
  name.className = "call-detail-name";
  name.textContent = m.name;
  const mute = document.createElement("button");
  mute.className = "key key-small person-mute";
  mute.setAttribute("aria-pressed", String(m.mute));
  mute.setAttribute("aria-label", `Mutar ${m.name} só pra você`);
  mute.innerHTML = icon(m.mute ? "volume-x" : "volume-2");
  mute.addEventListener("click", () => send({ t: "dcuser", user: m.id, mute: !m.mute }));
  detail.replaceChildren(name, hslider(m.volume, 200, (v) => send({ t: "dcuser", user: m.id, volume: v }), `Volume de ${m.name}`), mute);
}

// Microfone: qual é o padrão do Windows (com volume, mute e medidor) e o que o Discord usa.
function renderMic() {
  head("Áudio", "Microfone", icon("mic"));
  pFoot.replaceChildren();
  if (pBody.querySelector(".hslider[data-drag]")) return; // não atrapalha quem está arrastando
  const parts = [];
  const opts = (rows) => {
    const box = document.createElement("div");
    box.className = "pop-list";
    for (const r of rows) {
      const b = document.createElement("button");
      b.className = "opt";
      b.setAttribute("aria-pressed", String(r.on));
      b.innerHTML = `<i class="led"></i><span>${esc(r.label)}</span>`;
      b.addEventListener("click", r.act);
      box.append(b);
    }
    return box;
  };
  const mics = mix?.mics || [];
  const def = mics.find((m) => m.default);
  parts.push(section("Windows · mic padrão", mics.length || null));
  if (def) {
    const row = document.createElement("div");
    row.className = "app-vol";
    const mute = document.createElement("button");
    mute.className = "key mute app-mute";
    mute.setAttribute("aria-pressed", String(def.mute));
    mute.innerHTML = `<i class="led"></i>Mute`;
    mute.addEventListener("click", () => send({ t: "mute", id: def.id, m: !def.mute }));
    row.append(hslider(Math.round(def.vol * 100), 100, (v) => send({ t: "vol", id: def.id, v: v / 100 }), `Volume de ${def.short}`), mute);
    const lvl = document.createElement("div");
    lvl.className = "mic-meter";
    lvl.dataset.id = def.id;
    lvl.innerHTML = "<i></i>";
    parts.push(row, lvl);
  }
  parts.push(opts(mics.map((m) => ({ label: nm(m.id, m.short), on: m.default, act: () => send({ t: "defaultmic", device: m.device }) }))));
  const dc = panel.data.discord;
  if (dc?.status === "ok" && dc.me?.input) {
    const inp = dc.me.input, out = dc.me.output || {};
    parts.push(section("Discord · mic"));
    if (inp.volume != null) parts.push(hslider(Math.round(inp.volume), 100, (v) => send({ t: "dcio", kind: "input", volume: v }), "Volume do mic no Discord"));
    if (inp.devices?.length) parts.push(opts(inp.devices.map((d) => ({ label: d.name, on: d.id === inp.device, act: () => send({ t: "dcio", kind: "input", device: d.id }) }))));
    parts.push(section("Discord · saída"));
    if (out.volume != null) parts.push(hslider(Math.round(out.volume), 200, (v) => send({ t: "dcio", kind: "output", volume: v }), "Volume do Discord"));
    if (out.devices?.length) parts.push(opts(out.devices.map((d) => ({ label: d.name, on: d.id === out.device, act: () => send({ t: "dcio", kind: "output", device: d.id }) }))));
  } else {
    const n = document.createElement("div");
    n.className = "panel-note";
    n.textContent = "Com o Discord aberto e conectado na Mesa, o mic e a saída dele aparecem aqui.";
    parts.push(n);
  }
  pBody.replaceChildren(...parts);
}

const ago = (t) => {
  const s = Math.max(0, Date.now() / 1000 - t);
  return s < 60 ? "agora" : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h`;
};

// app qualquer (jogo etc.): o volume, o mute e a saída dele
function renderApp(id) {
  const ch = mix?.channels.find((c) => c.id === id);
  pFoot.replaceChildren();
  if (!ch) {
    head("App", id.replace(/\.exe$/, ""), icon("app-window"));
    return note("Esse app não está tocando som agora. Quando tocar, o volume e a saída dele aparecem aqui.");
  }
  const s = strips.get(id);
  head("App aberto", nm(id, ch.name), s?.iconBtn.innerHTML || icon("app-window"));
  if (pBody.querySelector(".hslider[data-drag]")) return; // não atrapalha quem está arrastando
  const vol = hslider(Math.round(ch.vol * 100), 100, (v) => send({ t: "vol", id, v: v / 100 }), `Volume de ${ch.name}`);
  const mute = document.createElement("button");
  mute.className = "key mute app-mute";
  mute.setAttribute("aria-pressed", String(ch.mute));
  mute.innerHTML = `<i class="led"></i>Mute`;
  mute.addEventListener("click", () => send({ t: "mute", id, m: !ch.mute }));
  const row = document.createElement("div");
  row.className = "app-vol";
  row.append(vol, mute);
  const outs = document.createElement("div");
  outs.className = "pop-list";
  const opt = (label, on, act) => {
    const b = document.createElement("button");
    b.className = "opt";
    b.setAttribute("aria-pressed", String(on));
    b.innerHTML = `<i class="led"></i><span>${esc(label)}</span>`;
    b.disabled = !mix.routing;
    b.addEventListener("click", act);
    outs.append(b);
  };
  opt("Padrão do Windows", !ch.output, () => send({ t: "route", id, device: null }));
  for (const d of mix.devices) opt(nm(d.id, d.short), ch.output === d.device, () => send({ t: "route", id, device: d.device }));
  pBody.replaceChildren(row, outs);
  if (id === tabsState.browser && tabsState.tabs.length) pBody.append(tabRows());
}

// uma linha por aba: favicon, título, volume e mute (o mute é o da própria aba no navegador)
function tabRows() {
  const ul = document.createElement("ul");
  ul.className = "people tab-rows";
  for (const t of tabsState.tabs) {
    const li = document.createElement("li");
    li.className = "person tab-row";
    li.classList.toggle("is-muted", t.mute);
    li.innerHTML = `<span class="avatar tab-fav"${t.icon ? ` style="background-image:url('${esc(t.icon)}')"` : ""}>${t.icon ? "" : icon("globe")}</span>
      <span class="person-name"><span class="tab-title">${esc(t.title || t.host)}</span></span>`;
    const mute = document.createElement("button");
    mute.className = "key key-small person-mute";
    mute.setAttribute("aria-pressed", String(t.mute));
    mute.setAttribute("aria-label", `Mutar a aba ${t.title}`);
    mute.innerHTML = icon(t.mute ? "volume-x" : "volume-2");
    mute.addEventListener("click", () => send({ t: "tabmute", id: t.id, m: !t.mute }));
    let vol;
    if (t.ctrl) {
      vol = hslider(Math.round(t.vol * 100), 100, (v) => send({ t: "tabvol", id: t.id, v: v / 100 }), `Volume da aba ${t.title}`);
    } else {
      vol = document.createElement("span");
      vol.className = "tab-hint";
      vol.textContent = "Dê F5 nessa aba pra controlar o volume";
    }
    li.append(vol, mute);
    ul.append(li);
  }
  return ul;
}

// ------------------------------------------------------------ painel: quais faders aparecem
const appName = (id) => nm(id, mix?.channels.find((c) => c.id === id)?.name || id.replace(/\.exe$/, ""));

function fadersSig() {
  return JSON.stringify([mix?.channels.map((c) => [c.id, semSom(c)]), mix?.devices.map((d) => d.id), tabsState.tabs.map(siteKey), cfg]);
}

// Painel "Canais": olho pra mostrar/esconder o fader e lápis pra dar outro nome.
function renderFaders() {
  head("Mixer", "Canais", icon("eye"));
  pFoot.replaceChildren();
  panel.fadersSig = fadersSig();
  panel.renaming = false;
  const list = (rows, canHide = true) => {
    const box = document.createElement("div");
    box.className = "pop-list";
    for (const r of rows) {
      const row = document.createElement("div");
      row.className = "ch-row";
      const label = `<span>${esc(nm(r.key, r.label))}${r.sub || cfg[r.key]?.name ? `<small>${esc(r.sub || r.label)}</small>` : ""}</span>`;
      const b = document.createElement("button");
      b.className = "opt opt-eye";
      if (canHide) {
        const on = !hidden.has(r.key);
        b.setAttribute("aria-pressed", String(on));
        b.setAttribute("aria-label", `${on ? "Esconder" : "Mostrar"} ${nm(r.key, r.label)}`);
        b.innerHTML = `<i class="led"></i>${label}${icon(on ? "eye" : "eye-off")}`;
        b.addEventListener("click", () => { setHidden(r.key, on); renderSlot("faders"); });
      } else {
        b.setAttribute("aria-pressed", "true");
        b.disabled = true;
        b.innerHTML = label;
      }
      const pen = document.createElement("button");
      pen.className = "key key-small ch-rename";
      pen.setAttribute("aria-label", `Renomear ${nm(r.key, r.label)}`);
      pen.innerHTML = icon("pencil");
      pen.addEventListener("click", () => renameRow(row, r));
      row.append(b, pen);
      box.append(row);
    }
    return box;
  };
  const apps = (mix?.channels || []).map((c) => ({ key: c.id, label: c.name, sub: semSom(c) ? "sem som agora" : "" }));
  // escondidos que não estão tocando agora: ficam aqui pra dar pra mostrar de novo
  const away = [...hidden].filter((k) => !k.startsWith("site:") && k !== "master" && !apps.some((a) => a.key === k))
    .map((k) => ({ key: k, label: k.replace(/\.exe$/, ""), sub: "sem som agora" }));
  const sites = new Map();
  for (const t of tabsState.tabs) if (!sites.has(siteKey(t))) sites.set(siteKey(t), { key: siteKey(t), label: siteName(t.host), sub: t.host });
  for (const k of hidden) if (k.startsWith("site:") && !sites.has(k)) sites.set(k, { key: k, label: siteName(k.slice(5)), sub: "sem som agora" });
  const parts = [section("Geral"), list([{ key: "master", label: "Main" }])];
  parts.push(section("Apps", apps.length), list([...apps, ...away]));
  parts.push(section(`Abas · ${tabsState.browser ? appName(tabsState.browser) : "navegador"}`, sites.size || null));
  if (sites.size) parts.push(list([...sites.values()]));
  else {
    const n = document.createElement("div");
    n.className = "panel-note";
    n.textContent = "Nenhuma aba com som agora. As abas aparecem aqui e no mixer quando tocam (precisa da extensão da Mesa).";
    parts.push(n);
  }
  const dcm = panel.data.discord?.channel ? panel.data.discord.members || [] : [];
  if (dcm.length) parts.push(section("Call do Discord", dcm.length), list(dcm.map((m) => ({ key: `dc:${m.id}`, label: m.name }))));
  if (mix?.mics?.length) parts.push(section("Microfones", mix.mics.length), list(mix.mics.map((m) => ({ key: m.id, label: m.short }))));
  if (mix?.devices.length) parts.push(section("Saídas", mix.devices.length), list(mix.devices.map((d) => ({ key: d.id, label: d.short })), false));
  const tip = document.createElement("div");
  tip.className = "panel-note";
  tip.textContent = "Fica salvo no notebook (config/channels.json). Nome vazio volta pro original.";
  parts.push(tip);
  pBody.replaceChildren(...parts);
}

// troca a linha por um campo de texto; Enter ou sair do campo salva, Esc desiste
function renameRow(row, r) {
  panel.renaming = true;
  const input = document.createElement("input");
  input.className = "ch-input";
  input.value = cfg[r.key]?.name || "";
  input.placeholder = r.label;
  input.maxLength = 40;
  input.setAttribute("aria-label", `Novo nome pra ${r.label}`);
  input.enterKeyHint = "done";
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    const v = input.value.trim();
    if (save && v !== (cfg[r.key]?.name || "")) setName(r.key, v === r.label ? "" : v);
    renderSlot("faders");
  };
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); finish(true); }
    else if (e.key === "Escape") finish(false);
  });
  input.addEventListener("blur", () => finish(true));
  row.replaceChildren(input);
  input.focus();
  input.select();
}

// ------------------------------------------------------------ atualização
// Versão nova no repositório: aparece a tecla de atualizar no rodapé (LED aceso). Tocar roda o
// Atualizar.bat no PC; a Mesa reinicia e o tablet recarrega sozinho.
let updSeen = false;
function renderUpd(d) {
  const b = $("dock-update");
  b.hidden = !d?.behind;
  b.title = d?.behind ? `${d.behind} novidade${d.behind > 1 ? "s" : ""} pra baixar` : "";
  if (d?.behind && !updSeen) { updSeen = true; toast("Tem versão nova\nda Mesa"); }
  if (d?.ext) toast("A extensão mudou:\nrecarregue no navegador");
  tsUrl = d?.ts || null;
  offerInstall();
}

// ------------------------------------------------------------ instalar como app
// Aberta como site (aba do navegador) sem o app instalado: popup toda vez que abre. Se o Chrome
// oferece instalar (beforeinstallprompt), o botão instala. Pelo IP (certificado da Mesa) o Chrome só
// cria atalho, então, com o Tailscale configurado, o botão leva pro endereço dele.
let installEvt = null, tsUrl = null, installShown = false;  // uma vez por abertura (não a cada reconexão)
const noApp = navigator.userAgent.includes("MesaApp/");  // aberta por dentro do nosso app Android (Tela.java)
const asSite = !noApp && matchMedia("(display-mode: browser)").matches;
const onNotebook = ["localhost", "127.0.0.1"].includes(location.hostname);
function offerInstall() {
  const dlg = $("install");
  if (!asSite || onNotebook || installShown || $("pair").open) return;
  const viaIp = tsUrl && new URL(tsUrl).host !== location.host;
  if (!viaIp && !installEvt) return;  // sem evento = já instalado (ou o navegador não instala)
  $("install-text").textContent = viaIp
    ? "Aberta por este endereço, o Chrome só cria um atalho. Pelo Tailscale ela instala como app, em tela cheia e sem barra de endereço."
    : "A Mesa está aberta como site. Instalada, ela abre pelo ícone em tela cheia, sem barra de endereço.";
  $("install-go").textContent = viaIp ? "Abrir pelo Tailscale" : "Instalar";
  dlg.dataset.via = viaIp ? "ts" : "prompt";
  installShown = true;
  dlg.showModal();
}
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installEvt = e; offerInstall(); });
addEventListener("appinstalled", () => { installEvt = null; $("install").close(); });
$("install-go").addEventListener("click", async () => {
  const dlg = $("install");
  if (dlg.dataset.via === "ts") { location.href = tsUrl; return; }
  dlg.close();
  installEvt?.prompt();
  installEvt = null;  // o Chrome só deixa usar uma vez
});
$("dock-update").addEventListener("click", () => {
  send({ t: "update" });
  $("dock-update").classList.add("is-busy");
  toast("Atualizando…\njá volta");
});

// ------------------------------------------------------------ rodapé: computador
document.querySelectorAll("[data-system]").forEach((b) => {
  const a = b.dataset.system;
  if (a === "lock") {
    b.addEventListener("click", () => { send({ t: "system", a }); toast("PC bloqueado"); });
    return;
  }
  // reiniciar/desligar: segurar 1,2 s (o anel enche); toque rápido só explica
  let timer = 0, done = false;
  const cancel = () => { clearTimeout(timer); b.classList.remove("is-holding"); };
  b.addEventListener("pointerdown", () => {
    done = false;
    b.classList.add("is-holding");
    timer = setTimeout(() => {
      done = true;
      b.classList.remove("is-holding");
      send({ t: "system", a, confirm: true });
      toast(a === "restart" ? "Reiniciando\no PC" : "Desligando\no PC");
    }, 1200);
  });
  b.addEventListener("pointerup", () => { if (!done) toast(a === "restart" ? "Segure pra\nreiniciar" : "Segure pra\ndesligar"); cancel(); });
  b.addEventListener("pointerleave", cancel);
  b.addEventListener("pointercancel", cancel);
  b.addEventListener("contextmenu", (e) => e.preventDefault());
});

// ------------------------------------------------------------ tablet
// trava: o app fixa a tela (a barra do Android não desce, voltar e início não saem da Mesa). Só existe no app;
// ele confirma o estado em mesaTrava(), inclusive quando a pessoa solta pelo gesto do Android
const travaBtn = $("dock-trava");
travaBtn.hidden = !noApp;
let travada = false;
window.mesaTrava = (on) => {
  if (on !== travada) toast(on ? "Gestos do tablet\ntravados" : "Gestos do tablet\nliberados");
  travada = on;
  travaBtn.setAttribute("aria-pressed", String(on));
  travaBtn.setAttribute("aria-label", on ? "Liberar gestos do tablet" : "Travar gestos do tablet");
};
travaBtn.addEventListener("click", () => { location.href = `mesa-app://trava?on=${travada ? 0 : 1}`; });
// saída, volumes e microfone do próprio tablet: painel do app (Som.java), que existe desde a v18
const somBtn = $("dock-som");
somBtn.hidden = !(Number(navigator.userAgent.match(/MesaApp\/(\d+)/)?.[1]) >= 18);
somBtn.addEventListener("click", () => { location.href = "mesa-app://som"; });

async function keepAwake() {
  try { await navigator.wakeLock?.request("screen"); } catch { /* sem suporte */ }
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    keepAwake();
    connect();
    for (const k of panel.keys) if (FETCHED.has(k)) send({ t: "panel", app: k });
  }
  syncVideo();
});
keepAwake();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

// ------------------------------------------------------------ layout do Luizin: abas Mixer / Clock
// Mixer = layout A com trava no fader do Main. Clock = relógio grande com a música: capa e vinil
// (sai da capa e gira enquanto toca), faders do Main e dos apps tocando e o RTA do som do PC.
const clockEl = $("clock");
const guTabs = $("gu-tabs");
let guTab = store.get("mesa.gu") === "clock" ? "clock" : "mixer";
let ckRaf = 0;

function setGuTab(tab) {
  guTab = tab;
  store.set("mesa.gu", tab);
  const gu = !!deviceEl.dataset.gu;
  guTabs.hidden = !gu;
  clockEl.hidden = !(gu && tab === "clock");
  guTabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.gu === tab)));
  guRta();
  syncVideo();
  if (!clockEl.hidden) {
    guClock();
    guMedia();
    ckSig = null;
    if (!ckRaf) ckRaf = requestAnimationFrame(ckLoop);
  }
}
guTabs.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => setGuTab(b.dataset.gu)));

// trava do Main (só vale no layout do Luizin, onde a tecla aparece)
const isLocked = (s) => !!s.locked && !!deviceEl.dataset.gu;
function addLock(s) {
  const foot = document.createElement("div");
  foot.className = "strip-foot";
  s.muteBtn.replaceWith(foot);
  s.lockBtn = document.createElement("button");
  s.lockBtn.className = "key lock-key";
  s.lockBtn.innerHTML = icon("lock");
  s.lockBtn.setAttribute("aria-label", "Travar o fader do Main");
  foot.append(s.muteBtn, s.lockBtn);
  const set = (on) => {
    s.locked = on;
    s.lockBtn.setAttribute("aria-pressed", String(on));
    s.el.classList.toggle("is-locked", on);
  };
  s.lockBtn.addEventListener("click", () => { set(!s.locked); store.set("mesa.lockMain", s.locked ? "1" : ""); });
  set(store.get("mesa.lockMain") === "1");
}

// RTA: o notebook só captura o som enquanto algum tablet está olhando o Clock
let rtaSent = null;
function guRta(force) {
  const on = !clockEl.hidden && !document.hidden;
  if (on !== rtaSent || force) { rtaSent = on; send({ t: "rta", on }); }
}
document.addEventListener("visibilitychange", () => guRta());

function guClock() {
  const d = new Date();
  $("ck-h").textContent = String(d.getHours()).padStart(2, "0");
  $("ck-m").textContent = String(d.getMinutes()).padStart(2, "0");
}
setInterval(() => { if (!clockEl.hidden) guClock(); }, 5000);

function guMedia() {
  if (clockEl.hidden) return;
  $("ck-title").textContent = $("title").textContent;
  $("ck-artist").textContent = media.active ? media.artist || "" : "";
  $("ck-nm").textContent = media.active ? media.title || "" : "";
  clockEl.classList.toggle("is-playing", !!(media.active && media.playing));
  $("ck-play").setAttribute("href", `${SPRITE}#i-${media.playing ? "pause" : "play"}`);
  for (const b of clockEl.querySelectorAll(".ck-ctl button")) b.disabled = $(b.dataset.k).disabled;
  $("ck-dur").textContent = fmt(media.duration || 0);
  guArt();
}
clockEl.querySelectorAll(".ck-ctl button").forEach((b) => b.addEventListener("click", () => $(b.dataset.k).click()));

// capa na luva do disco; a cor dela pinta relógio, selo e brilho
let ckArt;
function guArt() {
  if (artShown === ckArt) return;
  const url = ckArt = artShown;
  $("ck-art").style.backgroundImage = url ? `url("${url}")` : "";
  clockEl.querySelector(".ck-lab").style.backgroundImage = url ? `url("${url}")` : ""; // selo do disco = capa
  clockEl.classList.toggle("has-art", !!url);
  if (!url) return clockEl.style.removeProperty("--a2");
  colorOf(url).then((c) => {
    if (ckArt !== url) return;
    if (c) clockEl.style.setProperty("--a2", `rgb(${c.join(" ")})`);
    else clockEl.style.removeProperty("--a2");
  });
}

// faders do Clock: o Main e os apps/abas que estão tocando agora (mesmo estado dos faders do Mixer)
let ckSig = null, ckCh = [];
function ckFader(s) {
  const el = document.createElement("div");
  el.className = "ck-ch";
  el.innerHTML = '<b></b><div class="ck-tr" role="slider" aria-valuemin="0" aria-valuemax="100"><i></i></div><span></span>';
  const name = s.name.textContent;
  el.querySelector("span").textContent = name;
  const tr = el.querySelector(".ck-tr");
  tr.setAttribute("aria-label", `Volume ${name}`);
  const c = { s, el, tr, val: el.querySelector("b"), v: -1, m: null, dragging: false };
  let y0 = 0, v0 = 0;
  tr.addEventListener("pointerdown", (e) => {
    if (isLocked(s) || !s.queue) return;
    tr.setPointerCapture(e.pointerId);
    c.dragging = s.dragging = true;
    y0 = e.clientY;
    v0 = s.v;
  });
  tr.addEventListener("pointermove", (e) => {
    if (!c.dragging) return;
    s.v = Math.min(1, Math.max(0, v0 + (y0 - e.clientY) / (tr.clientHeight || 1)));
    paintStrip(s);
    s.queue(s.v);
  });
  const end = () => {
    if (!c.dragging) return;
    c.dragging = s.dragging = false;
    s.holdUntil = performance.now() + 600;
    paintStrip(s);
  };
  tr.addEventListener("pointerup", end);
  tr.addEventListener("pointercancel", end);
  return c;
}
function guMix() {
  const list = [...strips.values()].filter((s) => s.kind === "master" || ((s.kind === "app" || s.kind === "tab") && s.live));
  list.sort((a, b) => (a.kind === "master") - (b.kind === "master")); // Main por último, como no Mixer
  const sig = list.map((s) => `${s.id}:${s.name.textContent}`).join("|");
  if (sig !== ckSig && !ckCh.some((c) => c.dragging)) {
    ckSig = sig;
    ckCh = list.map(ckFader);
    $("ck-mix").replaceChildren(...ckCh.map((c) => c.el));
  }
  for (const c of ckCh) {
    const s = c.s;
    if (c.v !== s.v) {
      c.v = s.v;
      c.el.style.setProperty("--v", s.v);
      c.val.textContent = Math.round(s.v * 100);
      c.tr.setAttribute("aria-valuenow", Math.round(s.v * 100));
    }
    if (c.m !== s.mute) { c.m = s.mute; c.el.classList.toggle("is-muted", s.mute); }
    c.el.classList.toggle("is-locked", isLocked(s));
  }
}

// RTA: 3 colunas (grave, médio, agudo); sobe na hora, desce suave e o pico segura um pouco
const RTA_SEGS = 26;
const rtaCols = [0, 1, 2].map(() => {
  const col = document.createElement("div");
  col.className = "ck-col";
  const segs = Array.from({ length: RTA_SEGS }, () => col.appendChild(document.createElement("i")));
  $("ck-rta").append(col);
  return { t: 0, l: 0, p: 0, pAt: 0, segs, on: -1, pk: -1 };
});
function rtaLevels(d) { d.forEach((v, i) => { if (rtaCols[i]) rtaCols[i].t = v; }); }

let ckLast = 0;
function ckLoop(now) {
  if (clockEl.hidden) { ckRaf = 0; return; }
  const dt = Math.min(0.1, (now - (ckLast || now)) / 1000);
  ckLast = now;
  const pos = currentPos();
  $("ck-bar").style.setProperty("--p", media.duration ? Math.min(1, pos / media.duration).toFixed(4) : 0);
  const t = fmt(pos);
  if ($("ck-pos").textContent !== t) $("ck-pos").textContent = t;
  guMix();
  for (const c of rtaCols) {
    c.l = c.t > c.l ? c.t : Math.max(c.t, c.l - dt * 1.6);
    if (c.l >= c.p) { c.p = c.l; c.pAt = now; } else if (now - c.pAt > 700) c.p = Math.max(c.l, c.p - dt * 0.6);
    const on = Math.round(c.l * RTA_SEGS), pk = Math.min(RTA_SEGS - 1, Math.round(c.p * RTA_SEGS));
    if (on === c.on && pk === c.pk) continue;
    c.on = on;
    c.pk = pk;
    c.segs.forEach((seg, i) => { seg.classList.toggle("on", i < on); seg.classList.toggle("pk", pk > 0 && i === pk && i >= on); });
  }
  ckRaf = requestAnimationFrame(ckLoop);
}

// ------------------------------------------------------------ layouts
// E e B são o mesmo aparelho (B = E com trilho à esquerda, data-deck="b"; Luizin = E com abas Mixer/Clock,
// data-gu); dois dedos (arrastar pra cima ou dois toques) passam de um pro outro. O, A, C, D são tentativas antigas (só pelo ?layout= no endereço).
const LAYOUTS = [
  ["o", "Original"],
  ["a", "A · Barra no topo"],
  ["b", "B · Barra lateral"],
  ["c", "C · Master à direita"],
  ["d", "D · Palco central"],
  ["e", "A · Painel"],
  ["g", "Luizin · Mixer e Clock"],
];
const portrait = matchMedia("(orientation: portrait)");
let layoutId = "e";

function setLayout(id) {
  if (!LAYOUTS.some(([k]) => k === id)) id = "e";
  layoutId = id;
  deviceEl.dataset.layout = id === "b" || id === "g" ? "e" : id;
  if (id === "b") deviceEl.dataset.deck = "b"; else delete deviceEl.dataset.deck;
  if (id === "g") deviceEl.dataset.gu = "1"; else delete deviceEl.dataset.gu;
  setGuTab(guTab);
  fitPads();
  // tela "larga" (numa barra) ou "estreita" (numa coluna): muda como o vídeo se arruma
  const wide = id === "a" || (portrait.matches && (id === "o" || id === "c"));
  deviceEl.classList.toggle("lcd-wide", wide);
  store.set("mesa.layout3", id);
  $("dock-layout").setAttribute("aria-pressed", String(id === "g"));
  // no A/B os controles moram dentro do "tocando agora"
  const tr = document.querySelector(".transport");
  if (deviceEl.dataset.layout === "e") lcd.insertBefore(tr, $("timeline"));
  else $("quick").before(tr);
  clearTimeout(drawerT);
  deviceEl.dataset.drawer = "closed";
  setView("parts");
  placeDock();
  if (mix) renderMix(mix);
}
portrait.addEventListener("change", () => setLayout(layoutId));

// Dois dedos: arrastar pra cima ou dois toques rápidos alternam A <-> B. O aparelho sobe junto com
// os dedos e a troca anima. Não conta se um dedo começou num controle (dá pra mexer dois faders juntos).
{
  const CONTROLS = ".track, .pan, .knob, .lcd-bar, .hslider, input, .strip-name, .sg, .rail-q, .ck-tr";
  let g = null, dy = 0, raf = 0, lastTap = 0;
  const avg = (t, k) => [...t].reduce((s, x) => s + x[k], 0) / t.length;
  const shade = document.createElement("div");
  shade.className = "lay-shade";
  document.body.append(shade);
  const paint = () => {
    raf = 0;
    deviceEl.style.transform = `translate3d(0, ${dy * 0.35}px, 0) scale(${1 + dy / 3000})`;
    shade.style.opacity = String(Math.min(0.5, -dy / 300));
  };
  const reset = () => {
    cancelAnimationFrame(raf); raf = 0; dy = 0;
    deviceEl.style.transform = "";
    shade.style.opacity = "0";
  };
  const settle = () => {
    deviceEl.style.transition = "transform .45s var(--ease-out)";
    shade.style.transition = "opacity .45s var(--ease-out)";
    reset();
    setTimeout(() => { deviceEl.style.transition = ""; shade.style.transition = ""; deviceEl.style.willChange = ""; }, 460);
  };
  const swapLayout = (id = { e: "b", b: "g" }[layoutId] || "e") => { // A -> B -> Luizin -> A
    const swap = () => {
      deviceEl.style.transition = "none";
      reset();
      deviceEl.style.willChange = "";
      setLayout(id);
      toast({ b: "Layout\nB", g: "Layout\nLuizin" }[id] || "Layout\nA");
    };
    if (document.startViewTransition && !calm.matches) {
      cancelAnimationFrame(raf); raf = 0;
      document.documentElement.classList.add("vt-layout");
      document.startViewTransition(swap).finished.finally(() => document.documentElement.classList.remove("vt-layout"));
    } else swap();
  };
  // tecla "Trocar layout" (menu ≡ deitado, rodapé em pé): A <-> Luizin; fica salvo até trocar de novo
  $("dock-layout").addEventListener("click", () => swapLayout(layoutId === "g" ? "e" : "g"));
  document.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2) {
      const free = [...e.touches].every((x) => !x.target.closest?.(CONTROLS));
      g = free ? { x: avg(e.touches, "clientX"), y: avg(e.touches, "clientY"), at: e.timeStamp, drag: false, done: false, moved: 0 } : null;
    } else if (e.touches.length > 2) g = null;
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!g || g.done || e.touches.length !== 2) return;
    const dx = avg(e.touches, "clientX") - g.x, ddy = avg(e.touches, "clientY") - g.y;
    g.moved = Math.max(g.moved, Math.hypot(dx, ddy));
    if (!g.drag) {
      if (Math.abs(dx) > 16 && Math.abs(dx) > Math.abs(ddy)) { g = null; return; } // rolagem pro lado
      if (ddy > -14 || Math.abs(ddy) < Math.abs(dx) * 1.5) return;
      g.drag = true;
      deviceEl.style.transition = "none";
      deviceEl.style.willChange = "transform"; // camada própria antes de começar a mexer
    }
    e.preventDefault(); // o navegador não tenta rolar junto
    dy = Math.min(0, ddy);
    if (!calm.matches && !raf) raf = requestAnimationFrame(paint);
    if (dy > -90) return;
    g.done = true;
    swapLayout();
  }, { passive: false });
  document.addEventListener("touchend", (e) => {
    if (!g || e.touches.length) return; // espera os dois dedos saírem
    const t = g; g = null;
    if (t.drag) { if (!t.done) settle(); return; }
    // toque com dois dedos: curto e parado; dois seguidos trocam o layout
    if (e.timeStamp - t.at > 320 || t.moved > 14) return;
    if (e.timeStamp - lastTap < 450) { lastTap = 0; swapLayout(); } else lastTap = e.timeStamp;
  }, { passive: true });
  document.addEventListener("touchcancel", () => { if (g?.drag && !g.done) settle(); g = null; }, { passive: true });
}
setLayout(new URLSearchParams(location.search).get("layout") || store.get("mesa.layout3") || "e");
setMode(store.get("mesa.mode") || "mixer");
setLink(false);
connect();
