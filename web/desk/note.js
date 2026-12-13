// Tela do PC e do dia.
import { $, h, icon, ring } from "./ui.js";

const pc = {
  nome: "Uso do PC",
  mount(el) { el.append(h("div", "empty", "Lendo o PC…")); },
  on: {
    pc(d, el) {
      const rows = [["Processador", d.cpu, "cpu"], [d.gpu ? `Vídeo · ${d.gpu.temp} °C` : "", d.gpu?.uso, "monitor"], ["Memória", d.ram, "memory"]];
      el.replaceChildren(...rows.filter(([, v]) => v != null).map(([name, v, ic]) => ring(v, name, `${v}%`, ic)));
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

const rate = (b) => (b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB/s` : `${Math.round(b / 1e3)} KB/s`);

const rede = {
  nome: "Rede e discos",
  mount(el) { el.append(h("div", "empty", "Lendo a rede…")); },
  on: {
    pc(d, el) {
      const now = performance.now(), prev = el.prev;
      el.prev = { at: now, bytes: d.bytes };
      const secs = prev ? (now - prev.at) / 1000 : 0;
      const [down, up] = d.bytes.map((v, i) => (secs ? Math.max(0, (v - prev.bytes[i]) / secs) : 0));
      el.replaceChildren(h("div", "net", `↓ ${rate(down)}   ↑ ${rate(up)}`), ...d.discos.map((x) => meter(x.nome, x.pct, `${x.livre} GB livres`)));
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

export default { pc, tarefas, clima, rede, energia };
