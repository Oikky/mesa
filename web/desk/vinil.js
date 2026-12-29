// Layout "Vinil" da tela do meio: o disco manda na tela. Não mexe nos widgets nem na posição deles; só aparece no
// lugar da grade enquanto está escolhido (botão direito no fundo > Mudar o layout).
import { appWidget } from "./apps.js";
import { pintaSelo, texto, volta } from "./ceu.js";
import { vitrola } from "./meio.js";
import { cada } from "./relogio.js";
import { $, coverKeeper, coverUrls, h, icon, swap } from "./ui.js";
import { poeVideos } from "./vistos.js";

const dois = (n) => String(n).padStart(2, "0");

export const vinil = {
  nome: "Vinil",
  mount(el, ctx) {
    el.classList.add("vinilzao");
    el.innerHTML = `
      <div class="disco"><i class="selo"></i><canvas class="ceu" hidden></canvas></div>
      <div class="coluna">
        <div class="topo"><b></b><div><span></span><small></small></div></div>
        <form class="busca">${icon("search")}<input autocomplete="off" maxlength="300" aria-label="Buscar ou abrir um site" placeholder="Buscar ou abrir um site"></form>
        <div class="soltos"></div><div class="videos"></div>
      </div>
      <div class="toca" hidden><div><b class="nome"></b><span class="dim"></span></div>
        <div class="keys"><button data-a="prev" aria-label="Voltar">${icon("skip-back")}</button><button data-a="toggle" aria-label="Tocar ou pausar"></button><button data-a="next" aria-label="Avançar">${icon("skip-forward")}</button></div>
        <div class="bar"><i></i></div></div>`;
    const busca = $(el, ".busca"), toca = $(el, ".toca"), selo = $(el, ".selo"), gira = vitrola(selo, true);
    busca.addEventListener("submit", (e) => {
      e.preventDefault();
      const campo = $(busca, "input");
      if (campo.value.trim()) ctx.send({ t: "busca", q: campo.value });
      campo.value = "";
      campo.blur();
    });
    $(el, ".keys").addEventListener("click", (e) => {
      const b = e.target.closest("[data-a]");
      if (b) ctx.send({ t: "media", a: b.dataset.a });
    });
    // sem música, o centro do disco vira o relógio de dia e noite
    let sol = {}, st = {}, video = null, at = 0, gap = 0, src = "";
    const capa = coverKeeper((url) => {
      if (url === src) return;
      src = url;
      swap(selo, () => { selo.classList.toggle("capa", Boolean(url)); selo.style.backgroundImage = url ? `url("${url}")` : ""; });
    });
    const pinta = () => {
      toca.hidden = !st.title;
      gira(Boolean(st.playing));
      $(toca, ".nome").textContent = st.title || "";
      $(toca, ".dim").textContent = st.artist || "";
      $(toca, '[data-a="toggle"]').innerHTML = icon(st.playing ? "pause" : "play");
      capa(coverUrls(st, video));
      ceu();
      anda();
    };
    const ceu = () => {
      const tela = $(el, ".ceu"), linha = $(el, ".topo small");
      tela.hidden = linha.hidden = Boolean(st.title);
      if (tela.hidden || !tela.clientWidth) return;  // montado fora da página ainda não tem tamanho
      const d = volta(new Date(), sol.nasce, sol.poe), frase = texto(d);
      if (linha.textContent === frase && tela.lado === tela.clientWidth) return;  // muda uma vez por minuto
      linha.textContent = frase;
      pintaSelo(tela, d.v, tela.lado = tela.clientWidth);
    };
    el.clima = (d) => { sol = d || {}; ceu(); };
    const anda = () => {
      const dur = st.duration || 0, pos = Math.min(dur, (st.position || 0) + (st.playing ? (performance.now() - at) / 1000 : 0));
      $(toca, ".bar i").style.width = dur ? `${(pos / dur) * 100}%` : "0";
    };
    el.media = (d) => {
      st = d || {};
      at = performance.now();
      clearTimeout(gap);
      // entre uma faixa e outra vem um "nada tocando" de um instante: não some o cartão por isso
      if (st.title || toca.hidden) pinta(); else gap = setTimeout(pinta, 2500);
    };
    el.video = (d) => { video = d; capa(coverUrls(st, video)); };
    cada(500, () => {
      const d = new Date();
      $(el, ".topo b").textContent = `${dois(d.getHours())}:${dois(d.getMinutes())}`;
      $(el, ".topo span").textContent = d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" }).replace("-feira", "");
      ceu();
      anda();
    });
  },
  on: {
    clima: (d, el) => el.clima(d),
    media: (d, el) => el.media(d),
    video: (d, el) => el.video(d),
    vistos: (d, el, ctx) => poeVideos($(el, ".videos"), d, 3, ctx),
    // os apps que já estão soltos na tela do meio, na mesma ordem
    pads(d, el, ctx) {
      $(el, ".soltos").replaceChildren(...ctx.soltos().slice(0, 8).map((id) => {
        const w = h("div", "w-app"), corpo = h("div", "body"), def = appWidget(id);
        w.append(corpo);
        def.mount(corpo, ctx);
        def.on.pads(d, corpo, ctx);
        return w;
      }));
    },
  },
};
