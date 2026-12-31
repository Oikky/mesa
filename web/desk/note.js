// Tela do PC e do dia.
import { fluidez, larga, vive } from "./relogio.js";
import { $, h, icon, ring } from "./ui.js";

// os números andam até o valor novo, nunca pulam. `vao`: o mínimo em ms entre duas pinturas (texto não precisa de todo quadro)
const calmo = matchMedia("(prefers-reduced-motion: reduce)");
function anda(o, alvo, pinta, vao = 0) {
  const de = o.v ?? alvo, t0 = performance.now();
  let pintou = 0;
  if (o.passo) larga(o.passo);
  o.passo = (_, agora = performance.now()) => {
    const p = calmo.matches || Math.abs(alvo - de) < 1 ? 1 : Math.min(1, Math.max(0, agora - t0) / 1300);
    o.v = de + (alvo - de) * (p * p * (3 - 2 * p));
    if (p === 1 || agora - pintou >= vao) { pintou = agora; pinta(o.v); }
    return p < 1;
  };
  if (o.passo()) vive(o.passo);
}

// o arco é desenho, não transform: nos modos lisos só refaz quando a ponta anda o bastante pra ver (uns 0,3 px)
const gira = (r, v) => anda(r, v, (x) => {
  const n = String(Math.round(x)), arco = (fluidez() === "leve" ? x : Math.round(x * 25) / 25).toFixed(2);
  r.num ??= $(r, "b").firstChild;
  r.on ??= $(r, "circle.on");
  if (r.num.data !== n) r.num.data = n;
  if (r.arco !== arco) r.on.setAttribute("stroke-dasharray", `${r.arco = arco} 100`);
});

const pc = {
  nome: "Uso do PC",
  mount(el) { el.append(h("div", "empty", "Lendo o PC…")); },
  on: {
    pc(d, el) {
      const rows = [["Processador", d.cpu, "cpu"], [d.gpu ? `Vídeo · ${d.gpu.temp} °C` : "", d.gpu?.uso, "monitor"], ["Memória", d.ram, "memory"]].filter(([, v]) => v != null);
      // as argolas ficam: só refaz se a placa de vídeo apareceu ou sumiu
      const quais = rows.map(([, , ic]) => ic).join();
      if (el.quais !== quais) {
        el.argolas?.forEach((r) => larga(r.passo));
        el.quais = quais;
        el.argolas = rows.map(([name, v, ic]) => {
          const r = ring(v, name, v, ic);
          $(r, "b").append(h("small", "", "%"));
          return r;
        });
        el.replaceChildren(...el.argolas);
      }
      rows.forEach(([name, v], i) => { $(el.argolas[i], "span").textContent = name; gira(el.argolas[i], v); });
    },
  },
};

function meter(name, pct, extra) {
  const m = h("div", "meter");
  m.append(h("span", "", name), h("b", "", extra || `${pct}%`));
  const bar = h("div", "bar");
  bar.append(h("i"));
  bar.firstChild.style.width = `${pct}%`;
  m.append(bar);
  return m;
}

const troca = (el, t) => { if (el.textContent !== t) el.textContent = t; };  // mesmo texto não redesenha
const rate = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1).replace(".", ",")} MB/s` : `${Math.round(b / 1e3)} KB/s`);

const rede = {
  nome: "Rede e discos",
  mount(el) { el.append(h("div", "empty", "Lendo a rede…")); },
  on: {
    pc(d, el) {
      const now = performance.now(), prev = el.prev;
      el.prev = { at: now, bytes: d.bytes };
      const secs = prev ? (now - prev.at) / 1000 : 0;
      const [down, up] = d.bytes.map((v, i) => (secs ? Math.max(0, (v - prev.bytes[i]) / secs) : 0));
      if (!el.net) {
        el.net = h("div", "net");
        el.net.append(h("small", "dim", "Internet"), h("span"), h("span"));
      }
      const [, desce, sobe] = el.net.children;
      anda(desce, down, (v) => troca(desce, `↓ ${rate(v)}`), 33);
      anda(sobe, up, (v) => troca(sobe, `↑ ${rate(v)}`), 33);
      el.replaceChildren(el.net, ...d.discos.map((x) => meter(x.nome, x.pct, `${x.livre} GB livres`)));
    },
  },
};

// códigos WMO do Open-Meteo
const sky = (c) => (c === 0 ? ["Céu limpo", "sun"] : c <= 3 ? ["Nublado", "sun"] : c <= 48 ? ["Neblina", "moon"]
  : c <= 67 || (c >= 80 && c <= 82) ? ["Chuva", "zap"] : c >= 95 ? ["Tempestade", "zap"] : ["Tempo fechado", "moon"]);

const clima = {
  nome: "Clima",
  mount(el) { el.append(h("div", "empty", "Cidade não escolhida")); },
  on: {
    clima(d, el) {
      if (d.erro) return el.replaceChildren(h("div", "empty", d.erro));
      const [text, ic] = sky(d.code);
      const main = h("div", "now");
      main.innerHTML = icon(ic);
      main.append(h("b", "", `${d.temp}°`));
      el.replaceChildren(main, h("div", "", `${text} em ${d.cidade}`), h("div", "dim", `máx ${d.max}° · mín ${d.min}°`));
    },
  },
};

const tarefas = {
  nome: "Tarefas",
  mount(el, ctx) {
    el.innerHTML = '<header>Tarefas</header><div class="list"></div>';
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-i]");
      if (b) ctx.send({ t: "tarefa", i: Number(b.dataset.i), feita: b.getAttribute("aria-pressed") !== "true" });
    });
  },
  on: {
    tarefas(d, el) {
      const list = $(el, ".list");
      list.replaceChildren(...d.map((t, i) => {
        const b = h("button", "task");
        b.dataset.i = i;
        b.setAttribute("aria-pressed", String(t.feita));
        b.innerHTML = `<i>${t.feita ? icon("check") : ""}</i>`;
        b.append(h("span", "", t.texto));
        return b;
      }));
      if (!d.length) list.append(h("div", "empty", "Sem tarefas em config/tarefas.json"));
    },
  },
};

const energia = {
  nome: "Bloquear e desligar",
  mount(el, ctx) {
    const keys = [["lock", "lock", "Bloquear"], ["restart", "rotate-cw", "Reiniciar"], ["shutdown", "power", "Desligar"]];
    el.replaceChildren(...keys.map(([a, ic, label]) => {
      const b = h("button");
      b.innerHTML = icon(ic);
      b.append(h("span", "", label));
      if (a !== "lock") b.title = "Segure pra confirmar";
      if (a !== "lock") b.setAttribute("data-no-drag", "");  // segurar aqui não abre o menu do widget (editar.js)
      if (a !== "lock") b.append(h("small", "dim", "segure"));
      if (a === "lock") b.addEventListener("click", () => ctx.send({ t: "system", a }));
      else {
        let timer = 0;
        const stop = () => { clearTimeout(timer); b.classList.remove("holding"); };
        b.addEventListener("mousedown", () => {
          b.classList.add("holding");
          timer = setTimeout(() => { stop(); ctx.send({ t: "system", a, confirm: true }); }, 1500);
        });
        b.addEventListener("mouseup", stop);
        b.addEventListener("mouseleave", stop);
      }
      return b;
    }));
  },
};

/** Bloquear, reiniciar e desligar na gaveta de baixo da tela do notebook (some se o widget deles estiver na grade). */
export function gavetaEnergia(ctx) {
  const canto = h("div", "jogos w-energia"), corpo = h("div", "teclas");
  energia.mount(corpo, ctx);
  canto.append(corpo);
  document.body.append(canto);
}

export default { pc, tarefas, clima, rede, energia };
