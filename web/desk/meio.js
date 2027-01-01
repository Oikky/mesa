// Tela do meio: a tela inicial do tablet (Tile.java é a referência).
import { meq } from "./meq.js";
import { cada, fluidez, quadros, segue, vive } from "./relogio.js";
import { teq } from "./teq.js";
import { vistos } from "./vistos.js";
import { $, clock, coverKeeper, coverUrls, h, icon, ring, swap } from "./ui.js";

const DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const pad2 = (n) => String(n).padStart(2, "0");

/** Segundos da música em `agora`; `em` = quando a mensagem chegou (main.js). */
export const posicao = (st, agora) => Math.min(st.duration || 0, (st.position || 0) + (st.playing ? (agora - (st.em ?? agora)) / 1000 : 0));

/** A barra da música (`i`, dentro do trilho). Devolve quem a põe no lugar: chamar a cada meio segundo e quando a música muda.
 *  No "leve" ela muda a largura, e só aí. Nos outros desliza sem parar: enche o trilho inteiro e é empurrada pro lado (o
 *  trilho corta a sobra), então só mexe no transform e a ponta não deforma. */
export function progresso(i, musica) {
  const calmo = matchMedia("(prefers-reduced-motion: reduce)"), desliza = () => fluidez() !== "leve" && !calmo.matches;
  let x = null, onde = "";
  const lugar = (agora) => { const st = musica(), dur = st.duration || 0; return dur ? posicao(st, agora) / dur : 0; };
  const passo = (dt, agora) => {
    if (!desliza() || !i.isConnected) return false;
    const a = lugar(agora);
    x = x === null ? a : segue(x, a, dt, 120, .0002);  // pulou pra outro ponto da música: vai até lá, não some e aparece
    const novo = `translateX(${x ? (Math.round(x * 5000) / 50 - 100).toFixed(2) : -102}%)`;  // de 0,02% em 0,02%: menos que isso não se vê
    if (novo !== onde) i.style.transform = onde = novo;
    return Boolean(musica().playing) || x !== a;
  };
  return () => {
    const agora = performance.now(), a = lugar(agora);
    if (!desliza()) {
      if (onde) i.style.transform = i.style.willChange = onde = "";
      x = null;
      i.style.width = `${a * 100}%`;
    } else if (i.isConnected) {
      if (!onde) Object.assign(i.style, { width: "100%", willChange: "transform" });
      if (!onde || musica().playing || x !== a) { passo(0, agora); vive(passo); }
    }
  };
}

// o selo do vinil gira enquanto toca e perde velocidade até parar no pause. Só o selo (o disco é liso)
export const VOLTA = 26000;  // ms por volta: devagar de propósito (na velocidade de verdade, 1,8 s, cansava)
/** `liso`: disco grande, a cada quadro do monitor (até 60 por segundo); no passo das telas a beirada dele andava aos pulinhos. */
export function vitrola(selo, liso = false) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return Object.assign(() => {}, { em: () => 0 });
  let grau = 0, vel = 0, de = 0, alvo = 0, t0 = 0, fora = false;
  const passo = (dt, agora) => {
    // cartão removido ou prévia fechada: para; o próximo aviso com ele de volta na página rearma
    if (!selo.isConnected) { fora = true; return false; }
    const p = Math.min(1, Math.max(0, (agora - t0) / 1800));
    vel = de + (alvo - de) * p * (2 - p);
    grau = (grau + (vel * dt * 360) / VOLTA) % 360;
    selo.style.rotate = `${grau.toFixed(3)}deg`;
    return alvo > 0 || p < 1;
  };
  const gira = (tocando) => {
    if (Number(tocando) === alvo && !(fora && selo.isConnected)) return;
    fora = false;
    alvo = Number(tocando); de = vel; t0 = performance.now();
    (liso ? quadros : vive)(passo);
  };
  /** Em que grau está; com `g`, passa pra ele. */
  gira.em = (g = grau) => (grau = g % 360);
  return gira;
}

const cartao = {
  nome: "Hora e música",
  mount(el, ctx) {
    el.innerHTML = `
      <div class="cover"><div class="vinyl"><i></i></div><img alt="" hidden><button class="kb" data-kb hidden aria-label="Desenhar a capa no teclado" aria-pressed="false">${icon("keyboard")}</button><button class="kb kbq" data-eq hidden aria-label="Equalizador do teclado">${icon("sliders-vertical")}</button></div>
      <style>.kb { position: absolute; left: 66cqh; top: 66cqh; width: 15cqh; height: 15cqh; display: grid; place-items: center; border-radius: 4cqh; background: #000a; color: #fff; } .kbq { left: 48cqh; } .kb svg { width: 9cqh; height: 9cqh; } .kb[aria-pressed="true"] { background: #fff; color: #000; }</style>
      <div class="time"><b class="hh"></b><div class="prog"><div class="bar"><i></i></div><div class="nums dim"><span></span><span></span></div></div><b class="mm"></b></div>
      <div class="info"><div class="src dim"></div><div class="title"></div><div class="artist dim"></div>
        <div class="keys">
          <button data-a="prev" aria-label="Voltar">${icon("skip-back")}</button>
          <button data-a="toggle" aria-label="Tocar ou pausar">${icon("play")}</button>
          <button data-a="next" aria-label="Avançar">${icon("skip-forward")}</button>
        </div></div>
      <div class="still"><div class="dim src2">PC · NADA TOCANDO</div><div class="big-time"><b class="hh"></b><i>:</i><b class="mm"></b></div><div class="dim date"></div></div>
      <div class="rings"></div>`;
    // microfone da Noru: só na tela deste PC (o cérebro dela só aceita daqui); vale também sem música
    if (ctx.noru && ["127.0.0.1", "localhost"].includes(location.hostname)) {
      el.style.position = "relative";
      el.insertAdjacentHTML("beforeend", `<button class="kb" data-mic aria-label="Microfone da Noru" style="left:auto;top:auto;right:2cqh;bottom:2cqh">${icon("mic")}</button>`);
      el.mic = meq(ctx);
    }
    const kb = $(el, "[data-kb]");
    el.eq = teq(ctx);
    el.teclado = (d) => { kb.hidden = $(el, "[data-eq]").hidden = !d.on; el.eq.reconectou(); kb.setAttribute("aria-pressed", String(d.capa)); };
    el.addEventListener("click", (e) => {
      if (e.target.closest("[data-kb]")) return ctx.send({ t: "teclado", capa: kb.getAttribute("aria-pressed") !== "true" });
      if (e.target.closest("[data-eq]")) return el.eq.abre();
      if (e.target.closest("[data-mic]")) return el.mic.abre();
      const b = e.target.closest("[data-a]");
      if (b) ctx.send({ t: "media", a: b.dataset.a });
    });
    let st = {}, video = null, shown = null, src = "", gap = 0;
    const cover = coverKeeper((url) => {
      if (url === src) return;
      src = url;
      swap($(el, ".cover"), () => {
        const img = $(el, "img");
        img.hidden = !url;
        if (url) img.src = url; else img.removeAttribute("src");
        $(el, ".vinyl i").style.backgroundImage = url ? `url("${url}")` : "";
      });
    });
    el.video = (d) => { video = d; cover(coverUrls(st, video)); };
    const gira = vitrola($(el, ".vinyl i")), barra = progresso($(el, ".bar i"), () => st);
    const paint = () => {
      const on = Boolean(st.title);
      el.classList.toggle("idle", !on);
      el.classList.toggle("playing", Boolean(st.playing));
      gira(Boolean(st.playing));
      $(el, ".src").textContent = on ? `${st.source || "PC"} · ${st.playing ? "tocando" : "pausado"}`.toUpperCase() : "";
      $(el, ".title").textContent = on ? st.title : "Nada tocando";
      $(el, ".artist").textContent = on ? st.artist || "" : "";
      $(el, '[data-a="toggle"]').innerHTML = icon(st.playing ? "pause" : "play");
    };
    const show = () => {
      const title = st.title || "", before = shown;
      shown = title;
      cover(coverUrls(st, video));
      if (before === null || before === title) paint();
      else swap(!before === !title ? $(el, ".info") : el, paint);  // parar/começar troca o cartão todo
    };
    el.set = (d) => {
      st = d || {};
      clearTimeout(gap);
      // entre uma faixa e outra vem um "nada tocando" de um instante: não pisca o cartão por isso
      if (!st.title && shown) gap = setTimeout(show, 2500);
      else show();
    };
    const tick = () => {
      const now = new Date();
      el.querySelectorAll(".hh").forEach((x) => { x.textContent = pad2(now.getHours()); });
      el.querySelectorAll(".mm").forEach((x) => { x.textContent = pad2(now.getMinutes()); });
      $(el, ".date").textContent = `${DAYS[now.getDay()]}, ${now.getDate()} ${MONTHS[now.getMonth()].slice(0, 3)}`.toUpperCase();
      const dur = st.duration || 0, pos = posicao(st, performance.now());
      barra();
      $(el, ".nums").firstChild.textContent = dur ? clock(pos) : "";
      $(el, ".nums").lastChild.textContent = dur ? clock(dur) : "";
    };
    el.set(null);
    cada(500, tick);
  },
  on: {
    media: (d, el) => el.set(d),
    video: (d, el) => el.video(d),
    teclado: (d, el) => el.teclado(d),
    teq: (d, el) => el.eq.estado(d),
    tspec: (d, el) => el.eq.espectro(d),
    troda: (d, el) => el.eq.roda(d.d, d.shift),
    bat(d, el) { $(el, ".rings").replaceChildren(...batteries(d).map((b) => ring(b.pct, "", texto(b), b.icon, b.charging, b.dir, b.lado))); },
  },
};

const relogiao = {
  nome: "Hora grande",
  mount(el) {
    const hora = h("b"), dia = h("span");
    el.append(hora, dia);
    const tick = () => {
      const d = new Date();
      hora.textContent = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      dia.textContent = `${DAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
    };
    cada(1000, tick);
  },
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
    cada(30000, draw);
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
    cada(1000, () => {
      const d = new Date();
      const s = d.getSeconds() + d.getMilliseconds() / 1000, m = d.getMinutes() + s / 60;
      hh.setAttribute("transform", `rotate(${((d.getHours() % 12) + m / 60) * 30})`);
      mm.setAttribute("transform", `rotate(${m * 6})`);
      ss.setAttribute("transform", `rotate(${s * 6})`);
      $(el, "text").textContent = `${DAYS[d.getDay()].slice(0, 3).toUpperCase()} ${d.getDate()}`;
    });
  },
};

const batteries = (d) => [
  ...(d.laptop ? [{ name: "Notebook", icon: "laptop", ...d.laptop }] : []),
  ...(d.bt || []).map((b) => ({ icon: "headphones", ...b })),
  ...(d.tablet || []),
];
const texto = (b) => (b.dir >= 0 ? `${b.pct} · ${b.dir}%` : b.pct < 0 ? "—" : `${b.pct}%`);

const baterias = {
  nome: "Baterias",
  mount(el) { el.append(h("div", "empty", "Lendo baterias…")); },
  on: {
    bat(d, el) { el.replaceChildren(...batteries(d).map((b) => ring(b.pct, b.name, texto(b), b.icon, b.charging, b.dir, b.lado))); },
  },
};

// vazio: o quarto 3D é uma janela do app da Noru, posta por baixo das janelas bem em cima deste espaço
const noru = { nome: "Quarto da Noru" };

export default { cartao, relogiao, calendario, relogio, baterias, noru, vistos };
